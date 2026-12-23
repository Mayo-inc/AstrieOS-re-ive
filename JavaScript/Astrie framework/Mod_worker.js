// Astrie framework – Mod-Worker: Hier läuft genau EINE Mod, getrennt vom Rest von AstrieOS.
//
// - Kein Zugriff auf Seite, Fenster, Cookies oder Speicher von AstrieOS (Worker haben kein DOM).
// - Netzwerk, fremde Skripte und Datenbanken werden vor dem Start der Mod gesperrt.
// - Alles, was eine Mod darf, läuft über `astrie.*` → Nachricht an Mod_kern.js → Erlaubnis-Prüfung dort.
// - Hängt die Mod (Endlosschleife), antwortet dieser Worker nicht mehr auf „ping“ und wird vom Kern beendet.
//
// Sprachen: Jede Sprache ist eine „Laufzeit“ in LAUFZEITEN. JavaScript (Referenz), Lua 5.4 (wasmoon),
// Java (mit TeaVM vorab zu JavaScript übersetzt), C# (.NET als WebAssembly) und C++ (die Mod selbst ist ein
// WebAssembly-Modul). Lua und .NET laden nur, wenn eine Mod dieser Sprache startet; C++ braucht keine Engine.
'use strict';

(() => {
    const senden = self.postMessage.bind(self);
    // Vor der Sperre sichern: Laufzeiten (z. B. Lua) laden ihre Engine darüber – Mods selbst nicht.
    const skriptLaden = typeof self.importScripts === 'function' ? self.importScripts.bind(self) : null;

    const offen = new Map();      // Aufruf-ID → { resolve, reject }
    const handler = new Map();    // Ereignisname → Set<Funktion>
    let naechsteId = 1;
    let manifest = null;
    let textDateien = {};
    let gestartet = false;
    let spielFrueh = null;        // Nachrichten vom Spielfenster, solange die Spielsteuerung noch lädt
    let spiel = null;             // nur bei Mods mit „spiel“ in der mod.json (siehe Spielsteuerung)

    // ------------------------------------------------------------------ Abschottung

    const GESPERRT = [
        'fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'WebTransport',
        'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'SharedWorker',
        'RTCPeerConnection', 'RTCDataChannel', 'webkitRTCPeerConnection', 'cookieStore',
        // Dateisystem des Browsers, System-Meldungen an den Grenzen vorbei, Schriften (laden von fremden Servern)
        'webkitRequestFileSystem', 'webkitRequestFileSystemSync', 'webkitResolveLocalFileSystemURL', 'webkitResolveLocalFileSystemSyncURL',
        'Notification', 'FontFace', 'fonts'
    ];
    const NAVIGATOR_GESPERRT = ['storage', 'storageBuckets', 'webkitTemporaryStorage', 'webkitPersistentStorage', 'locks', 'serviceWorker', 'sendBeacon', 'usb', 'serial', 'hid', 'bluetooth'];

    // Überall löschen, auch auf den Prototypen: Nur überdecken reicht nicht, denn über
    // Object.getPrototypeOf(navigator) käme eine Mod sonst an das Original (OPFS, Storage Buckets …).
    function entfernen(objekt, name) {
        for (let ziel = objekt; ziel; ziel = Object.getPrototypeOf(ziel)) {
            if (Object.prototype.hasOwnProperty.call(ziel, name)) {
                try { delete ziel[name]; } catch {}
            }
        }
        try {
            Object.defineProperty(objekt, name, { value: undefined, writable: false, configurable: false });
        } catch {}
    }

    /**
     * import() ist Syntax und lässt sich nicht löschen. Nur der Content-Security-Policy-Header dieser Datei hält es von
     * fremden Servern fern. Probe ohne Netzwerk: Lädt ein data:-Modul, fehlt der Header.
     */
    async function importOffen() {
        try { await import('data:text/javascript,'); return true; } catch { return false; }
    }

    function sperren() {
        for (const name of GESPERRT) entfernen(self, name);
        if (self.navigator) for (const name of NAVIGATOR_GESPERRT) entfernen(self.navigator, name);
    }

    // ------------------------------------------------------------------ Verbindung zum Kern

    function aufruf(methode, ...args) {
        return new Promise((resolve, reject) => {
            const id = naechsteId++;
            offen.set(id, { resolve, reject });
            try {
                senden({ typ: 'aufruf', id, methode, args });
            } catch (error) {
                offen.delete(id);
                reject(new Error(`„${methode}“: Wert kann nicht übertragen werden (${error.message}).`));
            }
        });
    }

    function alsText(wert) {
        if (typeof wert === 'string') return wert;
        if (wert instanceof Error) return `${wert.name}: ${wert.message}`;
        try { return JSON.stringify(wert); } catch { return String(wert); }
    }

    // Höchstens LOG_PRO_S Zeilen pro Sekunde: Jede Zeile kostet die Oberfläche Zeit, eine Flut friert sie ein.
    const LOG_PRO_S = 60;
    const spaeter = self.setTimeout.bind(self);
    const uhr = self.performance.now.bind(self.performance);
    let logSeit = 0, logZahl = 0, logWeg = 0;

    function log(stufe, teile) {
        const jetzt = uhr();
        if (jetzt - logSeit >= 1000) { logSeit = jetzt; logZahl = 0; }
        if (++logZahl > LOG_PRO_S) {
            if (!logWeg++) spaeter(() => {
                senden({ typ: 'log', stufe: 'warn', text: `${logWeg} Log-Zeilen ausgelassen (höchstens ${LOG_PRO_S} pro Sekunde).` });
                logWeg = 0;
            }, 1000);
            return;
        }
        senden({ typ: 'log', stufe, text: teile.map(alsText).join(' ').slice(0, 2000) });
    }

    async function ausloesen(name, daten) {
        const liste = handler.get(name);
        if (!liste) return;
        for (const fn of [...liste]) {
            try {
                await fn(daten);
            } catch (error) {
                melden(error, `Fehler in astrie.on('${name}')`);
            }
        }
    }

    function melden(error, kontext = 'Fehler') {
        // „Error: “ ist nur Rauschen; SyntaxError, TypeError usw. bleiben stehen.
        const text = error instanceof Error ? (error.name === 'Error' ? error.message : `${error.name}: ${error.message}`) : alsText(error);
        senden({ typ: 'fehler', text: `${kontext}: ${text}`.slice(0, 2000), stack: String(error?.stack || '').slice(0, 4000) });
    }

    // ------------------------------------------------------------------ API für Mods

    const astrie = Object.freeze({
        apiVersion: 6,
        get mod() { return manifest ? Object.freeze({ id: manifest.id, name: manifest.name, version: manifest.version }) : null; },

        log: (...teile) => log('info', teile),
        warn: (...teile) => log('warn', teile),
        fehler: (...teile) => log('fehler', teile),

        // astrie.on('kiai', daten => …) – Liste der Ereignisse: siehe MODDING.md
        on(name, fn) {
            if (typeof name !== 'string' || typeof fn !== 'function') throw new TypeError('astrie.on(name, funktion)');
            if (!handler.has(name)) {
                handler.set(name, new Set());
                if (name !== 'start' && name !== 'stopp') senden({ typ: 'abo', name, an: true });
            }
            handler.get(name).add(fn);
            return () => astrie.off(name, fn);
        },
        off(name, fn) {
            const liste = handler.get(name);
            if (!liste) return;
            liste.delete(fn);
            if (!liste.size) {
                handler.delete(name);
                if (name !== 'start' && name !== 'stopp') senden({ typ: 'abo', name, an: false });
            }
        },

        // Textdatei aus dem eigenen Mod-Paket (z. B. Daten-JSON), sofort und ohne Erlaubnis.
        datei(pfad) {
            const text = textDateien[String(pfad).replace(/^\.?\//, '')];
            if (text == null) throw new Error(`Datei „${pfad}“ ist nicht im Mod-Paket.`);
            return text;
        },

        benachrichtigen: (titel, text) => aufruf('benachrichtigen', titel, text),
        toast: (text, typ) => aufruf('toast', text, typ),
        speicher: Object.freeze({
            lesen: schluessel => aufruf('speicher.lesen', schluessel),
            schreiben: (schluessel, wert) => aufruf('speicher.schreiben', schluessel, wert),
            loeschen: schluessel => aufruf('speicher.loeschen', schluessel),
            schluessel: () => aufruf('speicher.schluessel')
        }),
        audio: Object.freeze({
            abspielen: name => aufruf('audio.abspielen', name)
        }),
        hintergrund: Object.freeze({
            setzen: pfad => aufruf('hintergrund.setzen', pfad)
        }),
        // Lebendige Hintergründe (API 5). Eigene: Erlaubnis „hintergrund“. Galerie des Nutzers: Erlaubnis „wallpaper“. Ereignis: astrie.on('wallpaper', …)
        wallpaper: Object.freeze({
            setzen: (pfad, werte) => aufruf('wallpaper.setzen', pfad, werte),
            entfernen: () => aufruf('wallpaper.entfernen'),
            regler: werte => aufruf('wallpaper.regler', werte),
            einstellungen: () => aufruf('wallpaper.einstellungen'),
            info: () => aufruf('wallpaper.info'),
            liste: () => aufruf('wallpaper.liste'),
            waehlen: id => aufruf('wallpaper.waehlen', id),
            naechstes: zufall => aufruf('wallpaper.naechstes', Boolean(zufall))
        }),
        effekt: Object.freeze({
            blitz: (farbe, ms) => aufruf('effekt.blitz', farbe, ms),
            jumpscare: (bild, sound) => aufruf('effekt.jumpscare', bild, sound)
        }),
        untertitel: Object.freeze({
            zeigen: (text, ms, sprecher) => aufruf('untertitel.zeigen', text, ms, sprecher)
        }),
        dateien: Object.freeze({
            liste: () => aufruf('dateien.liste'),
            lesen: id => aufruf('dateien.lesen', id)
        }),
        system: Object.freeze({
            info: () => aufruf('system.info')
        }),
        // Big Screen: astrie.on('tv' | 'controller' | 'controller.taste', …) – siehe MODDING-TV.md
        tv: Object.freeze({
            info: () => aufruf('tv.info')
        }),
        // Handy: astrie.on('touch', …) – siehe MODDING-TOUCH.md
        touch: Object.freeze({
            info: () => aufruf('touch.info')
        }),
        // Tastenkürzel mit Alt (Ereignis „tastenkuerzel“ mit { kombi }) – ohne Erlaubnis, die Mod sieht nur ihre Kürzel
        tastenkuerzel: kombi => aufruf('taste.kuerzel', kombi),
        // Handy vibrieren lassen: ms oder [an, aus, an …]
        geraet: Object.freeze({
            vibrieren: muster => aufruf('geraet.vibrieren', muster)
        }),
        // Erlaubnis „audio“: eigenes Instrument im Klangkasten (Ton aus dem Paket oder Synthesizer-Welle)
        klang: Object.freeze({
            instrument: daten => aufruf('klang.instrument', daten),
            entfernen: id => aufruf('klang.entfernen', id)
        }),
        // Erlaubnis „widget“: Karte auf dem lebendigen Desktop (Orbit). Klicks: astrie.on('widget.knopf', …)
        widget: Object.freeze({
            zeigen: (inhalt, schluessel) => aufruf('widget.zeigen', inhalt, schluessel),
            entfernen: schluessel => aufruf('widget.entfernen', schluessel)
        }),
        // Erlaubnis „avatar“ (+ „kamera“ fürs Face-Tracking): Live2D-Modell über dem Desktop.
        // Ereignisse: avatar.klick ({ bereich }), avatar.tracking/avatar.mikrofon ({ aktiv }), avatar.sichtbar ({ sichtbar }), avatar.modell
        avatar: Object.freeze({
            laden: pfad => aufruf('avatar.laden', pfad),
            entfernen: () => aufruf('avatar.entfernen'),
            zeigen: an => aufruf('avatar.zeigen', an),
            info: () => aufruf('avatar.info'),
            position: wo => aufruf('avatar.position', wo),
            bewegung: (gruppe, index) => aufruf('avatar.bewegung', gruppe, index),
            ausdruck: name => aufruf('avatar.ausdruck', name),
            parameter: (werte, ms) => aufruf('avatar.parameter', werte, ms),
            sprechen: ms => aufruf('avatar.sprechen', ms),
            schauen: (x, y, ms) => aufruf('avatar.schauen', x, y, ms),
            tracking: an => aufruf('avatar.tracking', an),
            mikrofon: an => aufruf('avatar.mikrofon', an),
            untertitel: an => aufruf('avatar.untertitel', an),
            modelle: () => aufruf('avatar.modelle'),
            wechseln: ziel => aufruf('avatar.wechseln', ziel),
            toggle: (name, an) => aufruf('avatar.toggle', name, an)
        }),
        // Erlaubnis „desktop“: Symbole auf dem Desktop. Klick → astrie.on('desktop.verknuepfung', ({ id }) => …)
        desktop: Object.freeze({
            verknuepfung: inhalt => aufruf('desktop.verknuepfung', inhalt),
            entfernen: id => aufruf('desktop.entfernen', id)
        }),
        // Andere Mods: astrie.on('nachricht', ({ von, kanal, daten }) => …), astrie.on('mod.gestartet' | 'mod.gestoppt', …)
        mods: Object.freeze({
            liste: () => aufruf('mods.liste'),
            senden: (kanal, daten, an) => aufruf('mods.senden', kanal, daten, an)
        })
    });

    // ------------------------------------------------------------------ Laufzeiten (Sprachen)

    // vorbereiten(): läuft VOR der Sperre (darf Engine-Dateien laden). ausfuehren(): Mod-Code, nach der Sperre.
    const LAUFZEITEN = {
        js: {
            ausfuehren(code, pfad) {
                // Eigener Funktionsrahmen: `astrie` ist der einzige Zugang nach draußen.
                const fn = new Function('astrie', `"use strict";\n${code}\n//# sourceURL=mod://${manifest.id}/${pfad}`);
                return fn(astrie);
            }
        },
        lua: LuaLaufzeit(),
        java: JavaLaufzeit(),
        cs: DotNetLaufzeit(),
        cpp: CppLaufzeit()
    };

    // ------------------------------------------------------------------ C# (.NET als WebAssembly)

    // Gemeinsame .NET-Laufzeit aus Res/Laufzeit/DotNet (gebaut mit Werkzeuge/AstrieDotNet/bauen.sh).
    // Die Mod ist nur ihre DLL; das SDK (Astrie.Sdk, Namespace AstrieOS) steckt schon in der Laufzeit.
    // Console.Out / Console.Error landen im Mod-Log.
    function DotNetLaufzeit() {
        const BASIS = '/Res/Laufzeit/DotNet/';
        // Stempel von dotnet.js, setzt bauen.sh. Die Datei heißt immer gleich und liegt lange im Browser-Cache: Ohne ihn
        // träfe dieser Code nach einem Update auf die alte Laufzeit.
        const STAND = '47aa4484';
        let host = null;

        // astrie.speicher.lesen → astrie.speicher.lesen(...args)
        const rufen = async (methode, argsJson) => {
            let ziel = astrie;
            let besitzer = null;
            for (const teil of String(methode).split('.')) {
                besitzer = ziel;
                ziel = ziel?.[teil];
            }
            if (typeof ziel !== 'function') throw new Error(`Unbekannte Funktion astrie.${methode}`);
            const wert = await ziel.apply(besitzer, JSON.parse(argsJson));
            return JSON.stringify(wert === undefined ? null : wert);
        };

        return {
            async vorbereiten() {
                const { dotnet } = await import(`${BASIS}dotnet.js?v=${STAND}`);
                const runtime = await dotnet
                    .withModuleConfig({
                        print: text => log('info', [text]),
                        printErr: text => log('fehler', [text])
                    })
                    .create();
                let ereignisse = null;
                runtime.setModuleImports('astrie', {
                    rufen,
                    log: (stufe, text) => log(stufe === 'log' ? 'info' : stufe, [text]),
                    mod: feld => (manifest && manifest[feld] != null ? String(manifest[feld]) : null),
                    datei: pfad => textDateien[String(pfad).replace(/^\.?\//, '')] ?? null,
                    abonnieren: name => astrie.on(name, daten => ereignisse.Ausloesen(name, JSON.stringify(daten ?? null)))
                });
                const config = runtime.getConfig();
                host = (await runtime.getAssemblyExports(config.mainAssemblyName)).Host;
                if (spiel) {
                    runtime.setModuleImports('spiel', spiel.importe);
                    spiel.verbinden((await runtime.getAssemblyExports('Astrie.Spiel.Web')).AstrieOS.Spiele.SpielBruecke);
                }
                ereignisse = (await runtime.getAssemblyExports('Astrie.Sdk')).AstrieOS.Ereignisse;
                await runtime.runMain(config.mainAssemblyName, []);
                if (spiel) await ereignisse.Aufwaermen();
            },
            async ausfuehren(_code, pfad, binaer) {
                // Weitere DLLs im Paket (Bibliotheken der Mod) zuerst laden, dann die Mod selbst starten.
                for (const [name, daten] of Object.entries(binaer)) {
                    if (name !== pfad) host.DllLaden(new Uint8Array(daten));
                }
                await host.ModStarten(new Uint8Array(binaer[pfad]));
            }
        };
    }

    // ------------------------------------------------------------------ Spiele (Astrie.Spiel)

    // Bildtakt, Pause und Eingaben für das Spiel. Das Fenster dazu ist Spiel_fenster.js, gezeichnet wird in
    // Spiel_zeichner.js, das Spiel selbst läuft in C# (SpielBruecke).
    async function Spielsteuerung({ flaeche, masse }) {
        const naechstesBild = self.requestAnimationFrame?.bind(self) || (fn => self.setTimeout(() => fn(uhr()), 16));
        const { erstelleZeichner, schriftLaden } = await import('/JavaScript/Astrie%20framework/Spiel_zeichner.js');
        await schriftLaden();
        let bruecke = null;
        let gehalten = !masse.aktiv;  // Fenster nicht im Vordergrund
        let geplant = false;
        let tot = false;
        let neueMasse = null;

        const anFenster = daten => senden({ typ: 'spiel', ...daten });
        const zeichner = erstelleZeichner(flaeche, weg => {
            anFenster({ was: 'grafik', weg });
            if (!weg) sicher(() => bruecke?.Zeichnen());
        });
        zeichner.groesse(masse.pixelBreite, masse.pixelHoehe, masse.breite);

        // Ein Fehler im Bild käme 60-mal pro Sekunde wieder: Das Spiel ist dann abgestürzt.
        function sicher(arbeit) {
            if (tot) return;
            try { arbeit(); } catch (error) {
                tot = true;
                melden(error, 'Fehler im Spiel');
                senden({ typ: 'absturz', grund: String(error?.message || error).split('\n')[0] });
            }
        }
        function groesseSetzen() {
            const m = neueMasse;
            neueMasse = null;
            zeichner.groesse(m.pixelBreite, m.pixelHoehe, m.breite);
            bruecke.Groesse(m.breite, m.hoehe);
        }
        const laeuft = () => !tot && !gehalten && bruecke.Laeuft();
        function planen() {
            if (geplant || !laeuft()) return;
            geplant = true;
            naechstesBild(zeit => {
                geplant = false;
                if (!laeuft()) return;
                sicher(() => {
                    if (neueMasse) groesseSetzen();
                    bruecke.Bild(zeit);
                });
                planen();
            });
        }

        return {
            importe: {
                ...zeichner.importe,
                menue: (titel, text, knoepfe, pause) => anFenster({ was: 'menue', menue: titel == null ? null : { titel, text, knoepfe: [...knoepfe], pause } })
            },
            verbinden(b) { bruecke = b; bruecke.Vorbereiten(masse.breite, masse.hoehe); },
            los() {
                if (!bruecke.Gestartet()) throw new Error('Das Spiel hat Spielfenster.Starten(…) nicht aufgerufen.');
                sicher(() => {
                    if (neueMasse) groesseSetzen();
                    bruecke.Zeichnen();
                });
                planen();
            },
            nachricht(msg) {
                if (tot) return;
                if (!gestartet) { // .NET lädt noch: nur merken, was beim Start gilt
                    if (msg.was === 'groesse') neueMasse = msg.masse;
                    if (msg.was === 'weiter') gehalten = false;
                    if (msg.was === 'pause' && msg.halten) gehalten = true;
                    return;
                }
                sicher(() => {
                    switch (msg.was) {
                        case 'eingabe':
                            for (const e of msg.liste) {
                                if (e.art === 'taste') bruecke.Taste(e.taste, e.an);
                                else if (e.art === 'maus') bruecke.Maus(e.x, e.y, e.da);
                                else bruecke.Finger(e.id, e.x, e.y, e.phase);
                            }
                            break;
                        case 'groesse':
                            neueMasse = msg.masse;
                            if (laeuft()) break; // kommt mit dem nächsten Bild, sonst flackert es
                            groesseSetzen();
                            bruecke.Zeichnen();
                            break;
                        case 'pause':
                            if (msg.halten) gehalten = true;
                            bruecke.Pause();
                            break;
                        case 'weiter':
                            gehalten = false;
                            break;
                        case 'knopf':
                            bruecke.MenueKnopf(msg.nummer);
                            break;
                    }
                });
                planen();
            }
        };
    }

    // ------------------------------------------------------------------ C++ (WebAssembly, gebaut mit Emscripten)

    // Die Mod ist ein eigenständiges .wasm (Vorlage: Res/Mods/hallo-cpp), keine Engine nötig. Zwei Verbindungen:
    //  - Modul „astrie“: unsere Brücke. Gegenstelle ist sdk/astrie.hpp – ändert sich hier etwas, das alte .wasm-Dateien
    //    nicht mehr verstehen, muss ABI auf beiden Seiten hoch. Texte und JSON gehen als UTF-8 durch den Speicher der
    //    Mod (Puffer aus astrie_puffer; die Mod gibt sie frei).
    //  - Modul „wasi_snapshot_preview1“: das Wenige, was die C++-Standardbibliothek vom System braucht (Ausgabe, Uhr,
    //    Zufall). Dateien gibt es nicht.
    //  - Modul „env“: C++-Exceptions nach Emscriptens klassischem Verfahren (-fexceptions), siehe AUSNAHMEN.
    // WebAssembly sieht nur seinen eigenen Speicher und diese Funktionen, sonst nichts vom Worker.
    function CppLaufzeit() {
        const ABI = 1;
        const STUFEN = ['info', 'warn', 'fehler'];
        const EBADF = 8;
        const encoder = new TextEncoder();
        const decoder = new TextDecoder();
        // Eigene Decoder für stdout/stderr: Ein Umlaut kann auf zwei fd_write-Aufrufe verteilt sein.
        const ausgabeDecoder = { 1: new TextDecoder(), 2: new TextDecoder() };
        const ereignisse = new Map();   // Ereignis-ID → resolve: alle Handler der Mod sind fertig
        const timer = new Map();        // Timer-ID → Handle
        const zeilen = { 1: '', 2: '' }; // angefangene Zeilen von stdout / stderr
        let naechstesEreignis = 1;
        let c = null;                   // Exporte der Mod
        let tot = false;

        // Immer frisch holen: Wächst der Speicher, sind alte Ansichten ungültig.
        const bytes = () => new Uint8Array(c.memory.buffer);
        const sicht = () => new DataView(c.memory.buffer);
        const lesen = (zeiger, laenge) => decoder.decode(bytes().subarray(zeiger >>> 0, (zeiger >>> 0) + (laenge >>> 0)));
        const ablegen = text => {
            const daten = encoder.encode(text);
            const zeiger = c.astrie_puffer(daten.length) >>> 0;
            if (!zeiger) throw new WebAssembly.RuntimeError('Kein Speicher mehr');
            bytes().set(daten, zeiger);
            return [zeiger, daten.length];
        };
        const ablegenMitLaenge = (text, laengeZeiger) => {
            if (text == null) return 0;
            const [zeiger, laenge] = ablegen(text);
            sicht().setUint32(laengeZeiger >>> 0, laenge, true);
            return zeiger;
        };

        const GRUENDE = [
            [/unreachable/i, 'abort() oder fehlgeschlagene Prüfung'],
            [/out of bounds|out-of-bounds/i, 'Zugriff außerhalb des Speichers'],
            [/stack|recursion/i, 'Stapelüberlauf (endlose Rekursion?)'],
            [/divide by zero|division by zero/i, 'Division durch 0'],
            [/indirect call|null function|signature/i, 'Aufruf über einen ungültigen Funktionszeiger']
        ];
        const grund = error => {
            if (error instanceof CppAusnahme) return 'Unbehandelte C++-Exception';
            const text = String(error?.message || error);
            return `${GRUENDE.find(([muster]) => muster.test(text))?.[1] || 'Absturz'} (${text})`;
        };

        // Jeder Einsprung in die Mod. Nach einem Absturz ist ihr Speicher in unbekanntem Zustand: nie wieder
        // hineinrufen, der Kern beendet den Worker und startet die Mod neu (wie bei einer Endlosschleife).
        const hinein = (name, ...args) => {
            if (tot) return undefined;
            try {
                return c[name](...args);
            } catch (error) {
                tot = true;
                ausgabeLeeren();
                const text = grund(error);
                senden({ typ: 'fehler', text: `C++: ${text}`, stack: String(error?.stack || '').slice(0, 4000) });
                if (!gestartet) throw new Error(text);
                senden({ typ: 'absturz', grund: text });
                return undefined;
            }
        };

        function ausgabe(fd, text) {
            const teile = (zeilen[fd] + text).split('\n');
            zeilen[fd] = teile.pop();
            for (const zeile of teile) if (zeile.trim()) log(fd === 2 ? 'fehler' : 'info', [zeile]);
            if (zeilen[fd].length > 2000) { log(fd === 2 ? 'fehler' : 'info', [zeilen[fd]]); zeilen[fd] = ''; }
        }
        function ausgabeLeeren() {
            for (const fd of [1, 2]) if (zeilen[fd].trim()) ausgabe(fd, '\n');
        }

        const BRUECKE = {
            log: (stufe, t, tl) => log(STUFEN[stufe] || 'info', [lesen(t, tl)]),
            rufen(id, m, ml, a, al) {
                const antworten = (ok, wert) => {
                    if (tot) return;
                    const [zeiger, laenge] = ablegen(JSON.stringify(wert ?? null));
                    hinein('astrie_antwort', id, ok ? 1 : 0, zeiger, laenge);
                };
                aufruf(lesen(m, ml), ...JSON.parse(lesen(a, al)))
                    .then(wert => antworten(true, wert), error => antworten(false, error.message));
            },
            abonnieren(n, nl) {
                const name = lesen(n, nl);
                astrie.on(name, daten => new Promise(resolve => {
                    if (tot) { resolve(); return; }
                    const id = naechstesEreignis++;
                    ereignisse.set(id, resolve);
                    hinein('astrie_ereignis', id, ...ablegen(name), ...ablegen(JSON.stringify(daten ?? null)));
                    if (tot) resolve();
                }));
            },
            fertig(id) {
                ereignisse.get(id)?.();
                ereignisse.delete(id);
            },
            timer(id, ms, wiederholen) {
                const takt = Math.max(wiederholen ? 16 : 0, Number(ms) || 0);
                const ausloesen = () => {
                    if (!wiederholen) timer.delete(id);
                    hinein('astrie_timer', id);
                };
                timer.set(id, wiederholen ? setInterval(ausloesen, takt) : setTimeout(ausloesen, takt));
            },
            stoppen(id) {
                clearTimeout(timer.get(id));
                clearInterval(timer.get(id));
                timer.delete(id);
            },
            mod: (f, fl, laenge) => ablegenMitLaenge(astrie.mod[lesen(f, fl)], laenge),
            datei: (p, pl, laenge) => ablegenMitLaenge(textDateien[lesen(p, pl).replace(/^\.?\//, '')], laenge)
        };

        const WASI = {
            fd_write(fd, iovs, anzahl, geschrieben) {
                if (fd !== 1 && fd !== 2) return EBADF;
                const s = sicht();
                let summe = 0;
                for (let i = 0; i < anzahl; i++) {
                    const zeiger = s.getUint32(iovs + i * 8, true);
                    const laenge = s.getUint32(iovs + i * 8 + 4, true);
                    ausgabe(fd, ausgabeDecoder[fd].decode(bytes().subarray(zeiger, zeiger + laenge), { stream: true }));
                    summe += laenge;
                }
                s.setUint32(geschrieben, summe, true);
                return 0;
            },
            fd_read: () => EBADF,
            fd_close: () => EBADF,
            fd_seek: () => EBADF,
            fd_fdstat_get: () => EBADF,
            environ_sizes_get(anzahl, groesse) {
                sicht().setUint32(anzahl, 0, true);
                sicht().setUint32(groesse, 0, true);
                return 0;
            },
            environ_get: () => 0,
            clock_res_get(_uhr, ziel) {
                sicht().setBigUint64(ziel, 1000000n, true);
                return 0;
            },
            clock_time_get(uhr, _genau, ziel) {
                const ms = uhr === 0 ? Date.now() : performance.now();
                sicht().setBigUint64(ziel, BigInt(Math.round(ms * 1e6)), true);
                return 0;
            },
            random_get(ziel, laenge) {
                // getRandomValues nimmt höchstens 64 KB auf einmal
                for (let i = 0; i < laenge; i += 65536) crypto.getRandomValues(bytes().subarray(ziel + i, ziel + Math.min(laenge, i + 65536)));
                return 0;
            },
            sched_yield: () => 0,
            proc_exit(code) { throw new Error(`exit(${code}) aufgerufen`); }
        };

        // C++-Exceptions: `throw` wirft eine CppAusnahme durch WebAssembly hindurch. Aufrufe innerhalb von try laufen
        // über invoke_*, das sie fängt und der Mod per setThrew Bescheid gibt; find_matching_catch sucht den passenden
        // catch-Block. Entspricht src/lib/libexceptions.js aus Emscripten (MIT).
        // Warum nicht die eingebauten WebAssembly-Exceptions (-fwasm-exceptions)? Der Compiler (Emscripten 7.0.5)
        // übersetzt try + co_await in einer Schleife damit falsch: catch wird still übersprungen.
        class CppAusnahme { constructor(zeiger) { this.zeiger = zeiger; } }
        // Felder von __cxa_exception, das direkt vor dem geworfenen Objekt liegt (libc++abi, 32 Bit)
        const KOPF = { groesse: 24, typ: 4, destruktor: 8, gefangen: 12, weitergeworfen: 13, angepasst: 16 };
        const gefangene = [];
        let letzte = null;
        let ungefangen = 0;
        const werfen = zeiger => {
            ungefangen++;
            c.__cxa_increment_exception_refcount(zeiger);
            letzte = new CppAusnahme(zeiger);
            throw letzte;
        };
        const erneut = zeiger => {
            sicht().setUint8(zeiger - KOPF.groesse + KOPF.weitergeworfen, 1);
            sicht().setUint8(zeiger - KOPF.groesse + KOPF.gefangen, 0);
            return werfen(zeiger);
        };
        const passenderCatch = (...typen) => {
            const zeiger = letzte?.zeiger;
            if (!zeiger) { c._emscripten_tempret_set(0); return 0; }
            const kopf = zeiger - KOPF.groesse;
            sicht().setUint32(kopf + KOPF.angepasst, zeiger, true);
            const typ = sicht().getUint32(kopf + KOPF.typ, true);
            let treffer = typ;
            for (const gesucht of typen) {
                if (!gesucht || gesucht === typ) break;
                if (c.__cxa_can_catch(gesucht, typ, kopf + KOPF.angepasst)) { treffer = gesucht; break; }
            }
            c._emscripten_tempret_set(treffer);
            return zeiger;
        };
        const imTry = (index, ...args) => {
            const stapel = c.emscripten_stack_get_current();
            try {
                return c.__indirect_function_table.get(index)(...args);
            } catch (error) {
                if (!(error instanceof CppAusnahme)) throw error; // echter Absturz: nicht fangbar
                c._emscripten_stack_restore(stapel);
                c.setThrew(1, 0);
                return undefined;
            }
        };
        const AUSNAHMEN = {
            __cxa_throw(zeiger, typ, destruktor) {
                const kopf = zeiger - KOPF.groesse;
                sicht().setUint32(kopf + KOPF.angepasst, 0, true);
                sicht().setUint32(kopf + KOPF.typ, typ, true);
                sicht().setUint32(kopf + KOPF.destruktor, destruktor, true);
                werfen(zeiger);
            },
            __cxa_rethrow() {
                if (!gefangene.length) throw new WebAssembly.RuntimeError('unreachable: throw; ohne Exception');
                erneut(gefangene.at(-1));
            },
            __cxa_begin_catch(zeiger) {
                const kopf = zeiger - KOPF.groesse;
                if (!sicht().getUint8(kopf + KOPF.gefangen)) {
                    sicht().setUint8(kopf + KOPF.gefangen, 1);
                    ungefangen--;
                }
                sicht().setUint8(kopf + KOPF.weitergeworfen, 0);
                gefangene.push(zeiger);
                return c.__cxa_get_exception_ptr(zeiger);
            },
            __cxa_end_catch() {
                c.setThrew(0, 0);
                c.__cxa_decrement_exception_refcount(gefangene.pop());
                letzte = null;
            },
            __cxa_uncaught_exceptions: () => ungefangen,
            __cxa_current_primary_exception() {
                const zeiger = gefangene.at(-1) || 0;
                if (zeiger) c.__cxa_increment_exception_refcount(zeiger);
                return zeiger;
            },
            __cxa_rethrow_primary_exception(zeiger) { if (zeiger) erneut(zeiger); },
            __cxa_current_exception_type: () => (gefangene.length ? sicht().getUint32(gefangene.at(-1) - KOPF.groesse + KOPF.typ, true) : 0),
            __resumeException(zeiger) { throw (letzte ??= new CppAusnahme(zeiger)); },
            llvm_eh_typeid_for: typ => typ
        };
        // invoke_* und find_matching_catch_* gibt es je nach Mod in vielen Varianten (Zahl der Parameter).
        const env = name => {
            if (name === 'emscripten_notify_memory_growth') return () => {};
            if (/^invoke_[a-z]+$/.test(name)) return imTry;
            if (/^__cxa_find_matching_catch_\d+$/.test(name)) return passenderCatch;
            return Object.hasOwn(AUSNAHMEN, name) ? AUSNAHMEN[name] : undefined;
        };

        return {
            async ausfuehren(_code, pfad, binaer) {
                let modul;
                try {
                    modul = await WebAssembly.compile(binaer[pfad]);
                } catch (error) {
                    throw new Error(`${pfad} ist kein gültiges WebAssembly oder braucht einen neueren Browser (${error.message}).`);
                }
                const importe = { astrie: BRUECKE, wasi_snapshot_preview1: WASI, env: {} };
                const gebraucht = WebAssembly.Module.imports(modul);
                for (const { module, name } of gebraucht) if (module === 'env' && env(name)) importe.env[name] = env(name);
                const fehlt = gebraucht.filter(i => !Object.hasOwn(importe[i.module] || {}, i.name));
                if (fehlt.length) {
                    throw new Error(`${pfad} braucht Funktionen, die es in AstrieOS nicht gibt: ${fehlt.slice(0, 5).map(i => `${i.module}.${i.name}`).join(', ')}. Siehe MODDING.md → C++.`);
                }
                c = (await WebAssembly.instantiate(modul, importe)).exports;
                if (typeof c.astrie_abi !== 'function') throw new Error(`${pfad} ist keine AstrieOS-Mod (ASTRIE_MOD fehlt). Siehe MODDING.md → C++.`);
                if (typeof c._initialize === 'function') hinein('_initialize');   // globale Objekte
                const abi = hinein('astrie_abi');
                if (abi !== ABI) throw new Error(`${pfad} wurde mit einem anderen SDK gebaut (Version ${abi}, AstrieOS kann ${ABI}). Bitte mit dem aktuellen astrie.hpp neu bauen.`);
                if (!hinein('astrie_start')) throw new Error('ASTRIE_MOD ist mit einer Exception abgebrochen (siehe Log).');
            }
        };
    }

    // ------------------------------------------------------------------ Java (TeaVM)

    // Java-Mods werden beim Bauen mit TeaVM zu JavaScript übersetzt (Vorlage: Res/Mods/hallo-java).
    // Die Ausgabe definiert `main`; das SDK (Paket `astrie`) spricht über @JSBody mit `astrie`.
    // System.out / System.err landen im Mod-Log.
    function JavaLaufzeit() {
        const zeilen = stufe => {
            let puffer = '';
            return text => {
                puffer += String(text);
                let index;
                while ((index = puffer.indexOf('\n')) >= 0) {
                    const zeile = puffer.slice(0, index);
                    puffer = puffer.slice(index + 1);
                    if (zeile.trim()) log(stufe, [zeile]);
                }
                if (puffer.length > 2000) { log(stufe, [puffer]); puffer = ''; }
            };
        };
        // Unbehandelte Java-Exception → lesbarer Fehler („NullPointerException: …“ statt „null“).
        const javaFehler = (main, error) => {
            if (!(error instanceof Error)) return error;
            let name = '';
            try {
                const ausnahme = main.javaException?.(error);
                if (ausnahme) name = String(ausnahme).replace(/@[0-9a-f]+$/i, '').split(/[.$]/).pop();
            } catch {}
            if (!name || name === 'null') name = 'Unbehandelte Java-Exception in main()';
            const text = error.message && error.message !== 'null' ? `${name}: ${error.message}` : name;
            const neu = new Error(text);
            neu.stack = error.stack;
            return neu;
        };
        return {
            ausfuehren(code, pfad) {
                const fn = new Function('astrie', '$rt_putStdoutCustom', '$rt_putStderrCustom',
                    `"use strict";\n${code}\n;return typeof main === 'function' ? main : null;\n//# sourceURL=mod://${manifest.id}/${pfad}`);
                const main = fn(astrie, zeilen('info'), zeilen('fehler'));
                if (!main) throw new Error(`${pfad} ist keine TeaVM-Ausgabe (main fehlt). Siehe MODDING.md → Java.`);
                // main läuft als TeaVM-Thread und kann warten. Fertig ist der Start, wenn main zurückkehrt –
                // oder wenn es wartet (Threads laufen danach weiter wie Timer).
                return new Promise((resolve, reject) => {
                    let fertig = false;
                    main([], ergebnis => {
                        if (fertig) {
                            if (ergebnis instanceof Error) melden(javaFehler(main, ergebnis), 'Fehler in main');
                            return;
                        }
                        fertig = true;
                        ergebnis instanceof Error ? reject(javaFehler(main, ergebnis)) : resolve();
                    });
                    if (!fertig) { fertig = true; resolve(); }
                });
            }
        };
    }

    // ------------------------------------------------------------------ Lua (wasmoon = Lua 5.4 als WebAssembly)

    function LuaLaufzeit() {
        const BASIS = '/Res/Laufzeit/Lua/';
        let engine = null;

        let registry = 0;

        // Eigener Lua-Thread pro Aufruf, damit :await() geht. Verankert in der Registry statt auf dem Stack,
        // sonst verschieben sich die Positionen, wenn mehrere Threads gleichzeitig warten.
        async function inThread(laden, args = []) {
            const global = engine.global;
            const thread = global.newThread();
            const ref = global.lua.luaL_ref(global.address, registry);
            try {
                laden(thread);
                args.forEach(arg => thread.pushValue(arg));
                await thread.run(args.length);
            } finally {
                global.lua.luaL_unref(global.address, registry, ref);
            }
        }

        function rufeLua(name, ...args) {
            return inThread(thread => thread.loadString(`return ${name}(...)`, `=${name}`), args);
        }

        // Alles, was Lua von JavaScript sieht. Die Vorrede (PRELUDE) packt es in lokale Variablen und
        // löscht die globalen Namen, die Mod sieht danach nur noch `astrie`.
        function bruecke() {
            const weiterleiter = new Map();
            const timer = new Map();
            let naechsterTimer = 1;
            return {
                rufen: (methode, ...args) => aufruf(methode, ...args.map(ausLua)).then(zuLua),
                log: (stufe, text) => log(stufe, [String(text)]),
                datei: pfad => astrie.datei(pfad),
                mod: () => zuLua(astrie.mod),
                on(name) {
                    if (weiterleiter.has(name)) return;
                    const fn = daten => rufeLua('__astrie_ausloesen', name, zuLua(daten) ?? {});
                    weiterleiter.set(name, fn);
                    astrie.on(name, fn);
                },
                off(name) {
                    const fn = weiterleiter.get(name);
                    if (fn) astrie.off(name, fn);
                    weiterleiter.delete(name);
                },
                warten: ms => new Promise(resolve => setTimeout(resolve, Math.max(0, Number(ms) || 0))),
                timer(ms, wiederholen) {
                    const id = naechsterTimer++;
                    const takt = Math.max(wiederholen ? 16 : 0, Number(ms) || 0);
                    const ausloesen = () => {
                        if (!wiederholen) timer.delete(id);
                        rufeLua('__astrie_timer', id).catch(error => melden(error, 'Fehler im Timer'));
                    };
                    timer.set(id, wiederholen ? setInterval(ausloesen, takt) : setTimeout(ausloesen, takt));
                    return id;
                },
                timerStoppen(id) {
                    const handle = timer.get(id);
                    clearTimeout(handle);
                    clearInterval(handle);
                    timer.delete(id);
                }
            };
        }

        // wasmoon stürzt bei `null` ab (auch verschachtelt) → überall `undefined` (= nil in Lua).
        function zuLua(wert) {
            if (wert === null) return undefined;
            if (Array.isArray(wert)) return wert.map(zuLua);
            if (typeof wert !== 'object') return wert;
            const objekt = {};
            Object.keys(wert).forEach(k => { if (wert[k] !== null) objekt[k] = zuLua(wert[k]); });
            return objekt;
        }

        // Lua-Tabellen kommen als Objekte an. Tabellen mit Schlüsseln 1..n werden zu Arrays.
        function ausLua(wert) {
            if (Array.isArray(wert)) return wert.map(ausLua);
            if (!wert || typeof wert !== 'object') return wert;
            const keys = Object.keys(wert);
            if (keys.length && keys.every((k, i) => String(i + 1) === k)) return keys.map(k => ausLua(wert[k]));
            const objekt = {};
            keys.forEach(k => { objekt[k] = ausLua(wert[k]); });
            return objekt;
        }

        const PRELUDE = String.raw`
local B = __astrie_bruecke
__astrie_bruecke = nil

-- Abschottung: kein Dateisystem, kein Prozess, kein Bytecode, kein debug.
local _load = load
io, debug, dofile, loadfile, package = nil, nil, nil, nil, nil
string.dump = nil
os = { time = os.time, clock = os.clock, date = os.date, difftime = os.difftime }
load = function(chunk, name, _, env) return _load(chunk, name, 't', env) end

local function text(...)
  local teile = table.pack(...)
  for i = 1, teile.n do teile[i] = tostring(teile[i]) end
  return table.concat(teile, ' ')
end
local function ruf(methode, ...)
  return B.rufen(methode, ...):await()
end

-- require('modul') / require('ordner.modul') lädt modul.lua bzw. ordner/modul.lua aus dem Mod-Paket.
local geladen = {}
function require(name)
  if geladen[name] ~= nil then return geladen[name] end
  local pfad = tostring(name):gsub('%.', '/') .. '.lua'
  local ok, code = pcall(B.datei, pfad)
  if not ok then error("Modul '" .. tostring(name) .. "' nicht gefunden (" .. pfad .. ")", 2) end
  local chunk, fehler = _load(code, '@' .. pfad, 't')
  if not chunk then error(fehler, 2) end
  local wert = chunk(name)
  if wert == nil then wert = true end
  geladen[name] = wert
  return wert
end

local handler, timer = {}, {}
astrie = {
  apiVersion = 6,
  mod = B.mod(),
  log = function(...) B.log('info', text(...)) end,
  warn = function(...) B.log('warn', text(...)) end,
  fehler = function(...) B.log('fehler', text(...)) end,
  datei = function(pfad) return B.datei(pfad) end,
  on = function(name, fn)
    assert(type(name) == 'string' and type(fn) == 'function', 'astrie.on(name, funktion)')
    if not handler[name] then handler[name] = {}; B.on(name) end
    table.insert(handler[name], fn)
    return fn
  end,
  off = function(name, fn)
    local liste = handler[name]
    if not liste then return end
    for i = #liste, 1, -1 do if liste[i] == fn then table.remove(liste, i) end end
    if #liste == 0 then handler[name] = nil; B.off(name) end
  end,
  warten = function(ms) B.warten(ms):await() end,
  nach = function(ms, fn) local id = B.timer(ms, false); timer[id] = fn; return id end,
  alle = function(ms, fn) local id = B.timer(ms, true); timer[id] = fn; return id end,
  stoppen = function(id) timer[id] = nil; B.timerStoppen(id) end,

  benachrichtigen = function(titel, t) return ruf('benachrichtigen', titel, t) end,
  toast = function(t, typ) return ruf('toast', t, typ) end,
  speicher = {
    lesen = function(k) return ruf('speicher.lesen', k) end,
    schreiben = function(k, w) return ruf('speicher.schreiben', k, w) end,
    loeschen = function(k) return ruf('speicher.loeschen', k) end,
    schluessel = function() return ruf('speicher.schluessel') end,
  },
  audio = { abspielen = function(name) return ruf('audio.abspielen', name) end },
  hintergrund = { setzen = function(pfad) return ruf('hintergrund.setzen', pfad) end },
  wallpaper = {
    setzen = function(pfad, werte) return ruf('wallpaper.setzen', pfad, werte) end,
    entfernen = function() return ruf('wallpaper.entfernen') end,
    regler = function(werte) return ruf('wallpaper.regler', werte) end,
    einstellungen = function() return ruf('wallpaper.einstellungen') end,
    info = function() return ruf('wallpaper.info') end,
    liste = function() return ruf('wallpaper.liste') end,
    waehlen = function(id) return ruf('wallpaper.waehlen', id) end,
    naechstes = function(zufall) return ruf('wallpaper.naechstes', zufall or false) end,
  },
  effekt = {
    blitz = function(farbe, ms) return ruf('effekt.blitz', farbe, ms) end,
    jumpscare = function(bild, sound) return ruf('effekt.jumpscare', bild, sound) end,
  },
  untertitel = { zeigen = function(t, ms, sprecher) return ruf('untertitel.zeigen', t, ms, sprecher) end },
  dateien = {
    liste = function() return ruf('dateien.liste') end,
    lesen = function(id) return ruf('dateien.lesen', id) end,
  },
  system = { info = function() return ruf('system.info') end },
  tv = { info = function() return ruf('tv.info') end },
  touch = { info = function() return ruf('touch.info') end },
  tastenkuerzel = function(kombi) return ruf('taste.kuerzel', kombi) end,
  geraet = { vibrieren = function(muster) return ruf('geraet.vibrieren', muster) end },
  klang = {
    instrument = function(daten) return ruf('klang.instrument', daten) end,
    entfernen = function(id) return ruf('klang.entfernen', id) end,
  },
  widget = {
    zeigen = function(inhalt, schluessel) return ruf('widget.zeigen', inhalt, schluessel) end,
    entfernen = function(schluessel) return ruf('widget.entfernen', schluessel) end,
  },
  avatar = {
    laden = function(pfad) return ruf('avatar.laden', pfad) end,
    entfernen = function() return ruf('avatar.entfernen') end,
    zeigen = function(an) return ruf('avatar.zeigen', an) end,
    info = function() return ruf('avatar.info') end,
    position = function(wo) return ruf('avatar.position', wo) end,
    bewegung = function(gruppe, index) return ruf('avatar.bewegung', gruppe, index) end,
    ausdruck = function(name) return ruf('avatar.ausdruck', name) end,
    parameter = function(werte, ms) return ruf('avatar.parameter', werte, ms) end,
    sprechen = function(ms) return ruf('avatar.sprechen', ms) end,
    schauen = function(x, y, ms) return ruf('avatar.schauen', x, y, ms) end,
    tracking = function(an) return ruf('avatar.tracking', an) end,
    mikrofon = function(an) return ruf('avatar.mikrofon', an) end,
    untertitel = function(an) return ruf('avatar.untertitel', an) end,
    modelle = function() return ruf('avatar.modelle') end,
    wechseln = function(ziel) return ruf('avatar.wechseln', ziel) end,
    toggle = function(name, an) return ruf('avatar.toggle', name, an) end,
  },
  desktop = {
    verknuepfung = function(inhalt) return ruf('desktop.verknuepfung', inhalt) end,
    entfernen = function(id) return ruf('desktop.entfernen', id) end,
  },
  mods = {
    liste = function() return ruf('mods.liste') end,
    senden = function(kanal, daten, an) return ruf('mods.senden', kanal, daten, an) end,
  },
}
print = astrie.log

function __astrie_ausloesen(name, daten)
  for _, fn in ipairs(handler[name] or {}) do
    local ok, fehler = pcall(fn, daten)
    if not ok then B.log('fehler', "Fehler in astrie.on('" .. name .. "'): " .. tostring(fehler)) end
  end
end
function __astrie_timer(id)
  local fn = timer[id]
  if not fn then return end
  local ok, fehler = pcall(fn)
  if not ok then B.log('fehler', 'Fehler im Timer: ' .. tostring(fehler)) end
end
`;

        return {
            async vorbereiten() {
                self.setImmediate ??= fn => setTimeout(fn, 0);
                skriptLaden(`${BASIS}wasmoon.js`);
                registry = self.wasmoon.LUA_REGISTRYINDEX;
                const factory = new self.wasmoon.LuaFactory(`${BASIS}glue.wasm`);
                // enableProxy: false → JS-Objekte werden zu Lua-Tabellen kopiert statt als Proxy durchgereicht.
                engine = await factory.createEngine({ enableProxy: false });
                engine.global.set('__astrie_bruecke', bruecke());
                await engine.doString(PRELUDE);
                delete self.wasmoon;
            },
            ausfuehren(code, pfad) {
                return inThread(thread => thread.loadString(code, `@${pfad}`));
            }
        };
    }

    async function starten(daten) {
        manifest = daten.manifest;
        if (daten.spiel) spielFrueh = [];
        textDateien = daten.dateien || {};
        const laufzeit = LAUFZEITEN[manifest.sprache];
        if (!laufzeit) throw new Error(`Sprache „${manifest.sprache}“ wird noch nicht unterstützt.`);
        const binaer = daten.binaer || {};
        const code = textDateien[manifest.einstieg];
        if (code == null && !binaer[manifest.einstieg]) throw new Error(`Einstiegsdatei „${manifest.einstieg}“ fehlt.`);
        // Lua und C++ kommen an import() nicht heran, die anderen Sprachen schon.
        if (!['lua', 'cpp'].includes(manifest.sprache) && await importOffen()) {
            throw new Error('Dieser Server schützt Mods nicht (Content-Security-Policy fehlt). Seite neu laden – hilft das nicht, AstrieOS mit Werkzeuge/Server/astrie_server.py starten.');
        }
        if (daten.spiel) {
            spiel = await Spielsteuerung(daten.spiel);
            spielFrueh.forEach(spiel.nachricht);
        }
        await laufzeit.vorbereiten?.();
        sperren();
        await laufzeit.ausfuehren(code, manifest.einstieg, binaer);
        gestartet = true;
        spiel?.los();
        senden({ typ: 'bereit' });
        await ausloesen('start', {});
    }

    // ------------------------------------------------------------------ Nachrichten vom Kern

    // addEventListener statt self.onmessage: Ist onmessage gesetzt, hält sich die .NET-Laufzeit für einen
    // eigenen Hilfs-Thread und dotnet.create() wartet endlos.
    self.addEventListener('message', async event => {
        const msg = event.data || {};
        switch (msg.typ) {
            case 'ping':
                senden({ typ: 'pong', zeit: msg.zeit });
                break;
            case 'start':
                if (gestartet || manifest) return;
                try {
                    await starten(msg);
                } catch (error) {
                    melden(error, 'Start fehlgeschlagen');
                    senden({ typ: 'startfehler' });
                }
                break;
            case 'antwort': {
                const wartend = offen.get(msg.id);
                if (!wartend) return;
                offen.delete(msg.id);
                if (msg.ok) wartend.resolve(msg.wert);
                else wartend.reject(new Error(msg.fehler || 'Unbekannter Fehler'));
                break;
            }
            case 'ereignis':
                await ausloesen(msg.name, msg.daten);
                break;
            case 'spiel':
                if (spiel) spiel.nachricht(msg);
                else spielFrueh?.push(msg);
                break;
            case 'stopp':
                await ausloesen('stopp', {});
                senden({ typ: 'gestoppt' });
                break;
        }
    });

    self.addEventListener('error', event => {
        event.preventDefault();
        melden(event.error || event.message, 'Unbehandelter Fehler');
    });
    self.addEventListener('unhandledrejection', event => {
        event.preventDefault();
        melden(event.reason, 'Unbehandelter Promise-Fehler');
    });
})();
