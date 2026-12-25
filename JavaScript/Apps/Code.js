/* Astrie Code – IDE für Mods, mit JetBrains-Bedienung in Material-You-Farben.
 * Vorlage: Mockup „Design 3 + 2 · Astrie Code“ (Dezember 2026): schwebende Inseln (Projekt, Editor, Ausgabe),
 * Run-Widget oben rechts, Inlay-Hinweise, Statusleiste. Der Editor selbst steckt in Code_editor.js.
 *
 * Projekte sind Ordner in deinen Dateien (Datein, standardmäßig ~/Projekte) – dieselben, die die Konsole sieht.
 * Ausführen:   Projekt mit mod.json → läuft sofort als Test-Mod „…-dev“ in AstrieOS (Log live unten); Speichern lädt neu
 *              (Hot-Reload). Einzelne .lua-Datei ohne Projekt → Lua 5.4 ohne API (wie `lua` in der Konsole).
 *              Java, C# und C++ lassen sich nicht im Browser übersetzen: Ausgeführt wird die gebaute mod.js, .dll bzw. .wasm.
 *              „Als Bau-Projekt exportieren“ packt Projekt + Gradle, .csproj bzw. bauen.sh in ein ZIP zum Bauen auf dem PC;
 *              „Gebaute Datei einlesen“ holt mod.js/.dll/.wasm (oder das Paket-ZIP) zurück – läuft die Mod, lädt sie neu.
 * Terminal:    Die echte Konsole als Tab unten (Konsole.js eingebettet), startet im Projektordner.
 * Prüfen:      Lua-Syntax (echte Lua-Engine), JavaScript-Syntax, JSON, mod.json wie beim Installieren,
 *              fehlende Erlaubnisse, unbenutzte locals. Hinweise am Zeilenende: Ereignis-Felder, Millisekunden in Sekunden.
 * Tasten:      Strg+S speichern · Strg+Enter ausführen · Strg+F suchen/ersetzen · Strg+P Datei · Strg+Umschalt+F im Projekt
 *              Umschalt zweimal = überall suchen · Strg zweimal = Aktionen (wie „Run Anything“).
 *              Keine Alt-, Super- oder F-Tasten (die nimmt oft der echte Fenster-Manager).
 * Handy:       Code groß, Ausführen/Probleme/Mod-Log/Dateien in einem Blatt unten, Zusatztasten über der Tastatur. */
(() => {
    'use strict';

    const T = (text, ...werte) => window.Sprache?.t?.(text, ...werte) ?? werte.reduce((t, w, i) => t.replaceAll(`{${i + 1}}`, w), text);
    const Ed = () => window.CodeEditor;
    const FS = () => window.KonsoleShell.FS;
    const EINSTELLUNG = 'code';
    const PROJEKT_ORDNER = 'Projekte';
    const MAX_DATEI = 2 * 1024 * 1024;
    const MAX_TABS = 16;
    const MAX_AUSGABE = 2000;
    const DOPPEL_MS = 380;
    const IGNORIEREN = /(^|\/)(\.git|\.gradle|build|bin|obj|node_modules)(\/|$)/;
    const TEXT_ENDUNG = /\.(lua|js|mjs|cjs|java|cs|csproj|sln|cpp|cc|cxx|hpp|h|json|md|markdown|txt|kts|gradle|properties|xml|html?|css|svg|gitignore|ya?ml|toml|ini|cfg|bat|sh|csv|astrie)$|(^|\/)(gradlew|README|LICENSE|\.gitignore)$/i;
    const VORLAGE = { lua: '/Res/Mods/hallo-lua.zip', js: '/Res/Mods/hallo-welt.zip', java: '/Res/Mods/hallo-java.zip', cs: '/Res/Mods/hallo-cs.zip', cpp: '/Res/Mods/hallo-cpp.zip' };
    /** Sprachen mit Astrie-API (Vorschläge und Prüfungen) */
    const API_SPRACHEN = ['lua', 'js', 'java', 'cs', 'cpp'];
    const MOD_SPRACHE = { lua: 'Lua', js: 'JavaScript', java: 'Java', cs: 'C#', cpp: 'C++' };
    const API_DOKU = '/JavaScript/Astrie framework/MODDING.md';
    /** Bausatz zum Selberbauen (Java/C#/C++): Dateien aus den offiziellen Vorlagen, die nicht im Projekt liegen */
    const BAUSATZ = {
        java: {
            basis: '/Res/Mods/hallo-java/',
            dateien: ['build.gradle.kts', 'settings.gradle.kts', 'gradlew', 'gradlew.bat', 'gradle/wrapper/gradle-wrapper.jar', 'gradle/wrapper/gradle-wrapper.properties'],
            gitignore: 'build/\n.gradle/\n.kotlin/\n',
            sdk: ['src/main/java/astrie/Astrie.java', 'src/main/java/astrie/AstrieFehler.java', 'src/main/java/astrie/Json.java', 'src/main/java/astrie/Wert.java'],
            befehl: 'sh gradlew modPaket',
            ergebnis: 'build/mod-paket/{1}.zip',
            braucht: 'JDK 21'
        },
        cs: {
            basis: '/Res/Mods/hallo-cs/',
            dateien: ['HalloCs.csproj', 'lib/Astrie.Sdk.dll', 'lib/Astrie.Sdk.xml'],
            gitignore: 'bin/\nobj/\n',
            sdk: [],
            befehl: 'dotnet build -c Release',
            ergebnis: 'bin/mod-paket/{1}.zip',
            braucht: '.NET 10 SDK'
        },
        cpp: {
            basis: '/Res/Mods/hallo-cpp/',
            dateien: ['bauen.sh'],
            gitignore: 'build/\n',
            sdk: ['sdk/astrie.hpp'],
            befehl: 'bash bauen.sh',
            ergebnis: 'build/mod-paket/{1}.zip',
            braucht: 'Emscripten / Podman / Docker'
        }
    };

    // ------------------------------------------------------------------ Astrie API (für Vorschläge und Prüfungen)

    /** [Pfad, Art, Info, Erlaubnis] – wie in MODDING.md → „API (astrie)“ */
    const API = [
        ['log', 'fn', '(text)'], ['warn', 'fn', '(text)'], ['fehler', 'fn', '(text)'], ['mod', 'eig', '{ id, name, version }'],
        ['datei', 'fn', '(pfad) → Text aus dem Paket'], ['on', 'fn', '(ereignis, funktion)'],
        ['toast', 'fn', '(text, art) · info|success|warning|error'], ['benachrichtigen', 'fn', '(titel, text)'],
        ['speicher', 'ns', 'pro Mod, max. 1 MB'], ['speicher.schreiben', 'fn', '(schluessel, wert)'], ['speicher.lesen', 'fn', '(schluessel)'],
        ['speicher.loeschen', 'fn', '(schluessel)'], ['speicher.schluessel', 'fn', '() → Liste'],
        ['audio', 'ns', '', 'audio'], ['audio.abspielen', 'fn', '(sound | datei)', 'audio'],
        ['hintergrund', 'ns', '', 'hintergrund'], ['hintergrund.setzen', 'fn', '(bild)', 'hintergrund'],
        ['wallpaper', 'ns', 'API 5'], ['wallpaper.setzen', 'fn', '(ordner | video, werte)', 'hintergrund'], ['wallpaper.entfernen', 'fn', '()'],
        ['wallpaper.regler', 'fn', '({ name: wert })', 'hintergrund'], ['wallpaper.einstellungen', 'fn', '()', 'hintergrund'], ['wallpaper.info', 'fn', '() → { art, name, eigenes, live, … }'],
        ['wallpaper.liste', 'fn', '() → [{ id, name, art, aktiv }]', 'wallpaper'], ['wallpaper.waehlen', 'fn', '(id)', 'wallpaper'], ['wallpaper.naechstes', 'fn', '(zufall)', 'wallpaper'],
        ['effekt', 'ns', ''], ['effekt.blitz', 'fn', '(farbe, ms) · 80–1500 ms', 'blitzlicht'], ['effekt.jumpscare', 'fn', '(bild, ton) · max. 1 / 30 s', 'jumpscare'],
        ['untertitel', 'ns', '', 'untertitel'], ['untertitel.zeigen', 'fn', '(text, ms, sprecher)', 'untertitel'],
        ['dateien', 'ns', '', 'dateien'], ['dateien.liste', 'fn', '() → [{ id, name, … }]', 'dateien'], ['dateien.lesen', 'fn', '(id) → Text', 'dateien'],
        ['system', 'ns', ''], ['system.info', 'fn', '() → { astrieVersion, uhrzeit, … }'],
        ['tastenkuerzel', 'fn', "('Alt+K') · max. 4"], ['geraet', 'ns', ''], ['geraet.vibrieren', 'fn', '(muster)'],
        ['tv', 'ns', ''], ['tv.info', 'fn', '()'], ['touch', 'ns', ''], ['touch.info', 'fn', '() · API 4'],
        ['mods', 'ns', ''], ['mods.liste', 'fn', '()'], ['mods.senden', 'fn', '(kanal, daten, ziel)'],
        ['klang', 'ns', '', 'audio'], ['klang.instrument', 'fn', '({ id, name, datei })', 'audio'], ['klang.entfernen', 'fn', '(id)', 'audio'],
        ['widget', 'ns', '', 'widget'], ['widget.zeigen', 'fn', '({ titel, zahl, … }) · max. 3', 'widget'], ['widget.entfernen', 'fn', '(schluessel)', 'widget'],
        ['avatar', 'ns', '', 'avatar'], ['avatar.laden', 'fn', '(modell.model3.json)', 'avatar'],
        ['desktop', 'ns', '', 'desktop'], ['desktop.verknuepfung', 'fn', '({ id, name, bild })', 'desktop'],
        ['warten', 'fn', '(ms) · ohne AstrieOS zu blockieren'], ['alle', 'fn', '(ms, funktion) → id'], ['nach', 'fn', '(ms, funktion) → id'], ['stoppen', 'fn', '(id)']
    ];
    const FELDER = {
        start: '', stopp: 'max. 0,4 s', kiai: 'type, style, count, complete', titel: 'titel, kuenstler, beatmap', erfolg: 'name, beschreibung',
        geschuettelt: 'staerke', tastenkuerzel: 'kombi', 'fenster.geoeffnet': 'id, title', 'fenster.geschlossen': 'id', 'fenster.fokus': 'id',
        'fenster.minimiert': 'id', inaktiv: 'inactive', hintergrund: 'type', wallpaper: 'art, name, eigenes, live, pausiert, fps', konto: '', tv: 'aktiv', controller: 'ereignis, name, art',
        'controller.taste': 'taste', touch: 'aktiv, design', nachricht: 'von, kanal, daten', 'mod.gestartet': 'id, name', 'mod.gestoppt': 'id, name',
        'widget.knopf': 'widget, knopf', 'desktop.verknuepfung': 'id'
    };
    const EREIGNIS_ERLAUBNIS = { 'controller.taste': 'controller' };
    const MANIFEST_FELDER = ['id', 'name', 'version', 'autor', 'beschreibung', 'sprache', 'einstieg', 'erlaubnisse', 'braucht', 'konflikte', 'api', 'cover'];

    const gross = w => w.charAt(0).toUpperCase() + w.slice(1);
    /** API-Name je Sprache: Lua/JS astrie.speicher.lesen · Java Astrie.Speicher.lesen · C# Astrie.Speicher.Lesen · C++ astrie::speicher::lesen */
    const apiName = (pfad, sprache, art) => {
        const teile = pfad.split('.');
        if (sprache === 'cs') return teile.map(gross).join('.');
        if (sprache === 'cpp') return teile.join('::');
        if (sprache === 'java') return teile.map((t, i) => (i < teile.length - 1 || art === 'ns' ? gross(t) : t)).join('.');
        return pfad;
    };

    // ------------------------------------------------------------------ Kleinkram

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const knopf = (klasse, text) => {
        const b = el('button', klasse, text);
        b.type = 'button';
        return b;
    };
    const klemmen = (x, a, b) => Math.min(b, Math.max(a, x));
    const melden = (titel, text, typ = 'info') => window.Benachrichtigungen?.zeigen?.({ titel: T(titel), text: T(text), typ, quelle: 'Astrie Code', dauer: 5000 });
    const slug = t => String(t).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'mod';
    const zeitText = ms => new Date(ms).toLocaleTimeString(window.Sprache?.aktuell?.() || undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const MIME = { lua: 'text/x-lua', js: 'text/javascript', json: 'application/json', md: 'text/markdown', java: 'text/x-java', cs: 'text/x-csharp', cpp: 'text/x-c++src', cc: 'text/x-c++src', cxx: 'text/x-c++src', hpp: 'text/x-c++hdr', h: 'text/x-c++hdr', wasm: 'application/wasm', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', dll: 'application/octet-stream', jar: 'application/java-archive', zip: 'application/zip' };
    const mimeFuer = name => MIME[String(name).split('.').pop().toLowerCase()] || (TEXT_ENDUNG.test(name) ? 'text/plain' : 'application/octet-stream');
    const istText = (name, blob) => TEXT_ENDUNG.test(name) || /^text\/|json|javascript|xml/.test(blob?.type || '');
    const GLYPHE = { lua: ['◆', 'g-lua'], js: ['JS', 'g-js'], java: ['♨', 'g-java'], cs: ['#', 'g-cs'], cpp: ['C+', 'g-cpp'], json: ['{}', 'g-json'], md: ['M↓', 'g-md'] };
    const glyphe = name => {
        const sprache = Ed().spracheFuer(name);
        if (GLYPHE[sprache]) return GLYPHE[sprache];
        if (/\.(png|jpe?g|webp|gif|svg)$/i.test(name)) return ['▣', 'g-bild'];
        if (/\.(mp3|ogg|wav)$/i.test(name)) return ['♪', 'g-ton'];
        if (/\.(dll|jar|wasm|zip)$/i.test(name)) return ['⬢', 'g-bin'];
        return ['≡', 'g-text'];
    };

    /** Zeilenanfänge → Index in { zeile (1-basiert), spalte (0-basiert) } */
    const zeilenIndex = text => {
        const starts = [0];
        for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
        return index => {
            let lo = 0, hi = starts.length - 1;
            while (lo < hi) {
                const mid = (lo + hi + 1) >> 1;
                if (starts[mid] <= index) lo = mid; else hi = mid - 1;
            }
            return { zeile: lo + 1, spalte: index - starts[lo] };
        };
    };

    // ------------------------------------------------------------------ Dateien

    const Dateien = {
        dm: () => FS().dm(),

        async ordner(alle, parentId, name) {
            const dm = await this.dm();
            let e = alle.find(x => x.parentId === parentId && x.name === name);
            if (e) {
                if (e.kind !== 'folder') throw new Error(`${name}: ${T('ist eine Datei')}`);
                return e;
            }
            e = { id: dm.id(), accountId: dm.accountId(), parentId, name, kind: 'folder', size: 0, modifiedAt: Date.now(), trashedAt: null };
            await dm.write(e);
            alle.push(e);
            return e;
        },

        async datei(alle, parentId, name, inhalt) {
            const dm = await this.dm();
            const blob = inhalt instanceof Blob ? new Blob([inhalt], { type: inhalt.type || mimeFuer(name) }) : new Blob([String(inhalt)], { type: mimeFuer(name) });
            let e = alle.find(x => x.parentId === parentId && x.name === name);
            if (e?.kind === 'folder') throw new Error(`${name}: ${T('ist ein Ordner')}`);
            if (!e) {
                e = { id: dm.id(), accountId: dm.accountId(), parentId, name, kind: 'file', trashedAt: null };
                alle.push(e);
            }
            Object.assign(e, { blob, size: blob.size, mime: blob.type, modifiedAt: Date.now() });
            await dm.write(e);
            return e;
        },

        /** „a/b/c.lua“ unter wurzelId anlegen (Ordner dazwischen auch) */
        async pfad(alle, wurzelId, pfad, inhalt) {
            const teile = pfad.split('/').filter(Boolean);
            let parentId = wurzelId;
            for (const t of teile.slice(0, -1)) parentId = (await this.ordner(alle, parentId, t)).id;
            return this.datei(alle, parentId, teile[teile.length - 1], inhalt);
        },

        /** Alle Dateien unter einem Ordner: [{ e, pfad }] */
        unter(alle, wurzelId) {
            const kinder = new Map();
            alle.forEach(e => {
                if (!kinder.has(e.parentId)) kinder.set(e.parentId, []);
                kinder.get(e.parentId).push(e);
            });
            const aus = [];
            const gehen = (id, vor, tiefe) => {
                if (tiefe > 24) return;
                (kinder.get(id) || []).forEach(e => {
                    const pfad = vor ? `${vor}/${e.name}` : e.name;
                    if (e.kind === 'folder') gehen(e.id, pfad, tiefe + 1);
                    else aus.push({ e, pfad });
                });
            };
            gehen(wurzelId, '', 0);
            return { dateien: aus, kinder };
        },

        /** Pfad (relativ zum Projekt) eines Eintrags – oder null, wenn er nicht im Projekt liegt */
        relativ(alle, e, wurzelId) {
            const teile = [e.name];
            let p = e.parentId;
            for (let i = 0; i < 32 && p !== wurzelId; i++) {
                if (p == null) return null;
                const eltern = alle.find(x => x.id === p);
                if (!eltern) return null;
                teile.unshift(eltern.name);
                p = eltern.parentId;
            }
            return teile.join('/');
        },

        /** Absoluter Pfad als Namen ab ~ */
        segs(alle, e) {
            const teile = [e.name];
            let p = e.parentId;
            for (let i = 0; i < 40 && p != null; i++) {
                const eltern = alle.find(x => x.id === p);
                if (!eltern) break;
                teile.unshift(eltern.name);
                p = eltern.parentId;
            }
            return teile;
        }
    };

    // ------------------------------------------------------------------ App

    const Code = {
        instanz: null,

        /** Für Code_nativ.js (die Hülle zeichnet selbst, braucht aber dieselben Daten) */
        nativ: { API, FELDER, MANIFEST_FELDER, MOD_SPRACHE, API_SPRACHEN, API_DOKU, BAUSATZ, IGNORIEREN, PROJEKT_ORDNER, apiName, istText, Dateien, FS },

        async mount(root, signal, params = {}) {
            const app = root.querySelector('.Ac');
            if (!app) return undefined;
            if (!window.KonsoleShell) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Konsole_befehle.js');
            if (!window.CodeEditor) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Code_editor.js');
            const q = name => app.querySelector(`[data-ac="${name}"]`);
            const gespeichert = window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, null) || {};
            const s = {
                app, q, signal,
                schrift: klemmen(Number(gespeichert.schrift) || 14, 10, 28),
                zuletzt: Array.isArray(gespeichert.zuletzt) ? gespeichert.zuletzt.filter(Array.isArray).slice(0, 8) : [],
                offenProProjekt: gespeichert.offen && typeof gespeichert.offen === 'object' ? gespeichert.offen : {},
                projekt: null, manifest: null,
                tabs: [], aktiv: null,
                offeneOrdner: new Set(),
                unten: 'lauf', untenZu: false,
                lauf: null, ausgabe: 0,
                handy: false,
                pruefer: null, prueferWartet: new Map(), prueferNr: 1,
                modifikator: { taste: null, zeit: 0, sauber: false }
            };
            app._code = s; // zum Nachsehen in den DevTools
            this.instanz = s;

            app.style.setProperty('--ac-schrift', `${s.schrift}px`);
            this._binden(s);
            this._tastenBauen(s);

            const groesse = new ResizeObserver(() => this._groesse(s));
            groesse.observe(app);
            const modLogTimer = setInterval(() => { if (s.unten === 'modlog' && !this._verdeckt(s)) this._modLog(s); }, 1500);
            const aufraeumen = () => this._altlastenWeg(s);
            window.addEventListener('astrie-account-changed', () => this._kontoGewechselt(s), { signal });
            signal.addEventListener('abort', () => {
                groesse.disconnect();
                clearInterval(modLogTimer);
                s.tabs.forEach(tab => { if (tab.geaendert) this._speichern(s, tab, true); });
                this._stoppen(s, true);
                s.pruefer?.terminate();
                this._einstellungSpeichern(s);
                if (this.instanz === s) this.instanz = null;
            });

            this._groesse(s);
            await aufraeumen();
            const ziel = params?.pfad || null;
            if (ziel) await this.pfadOeffnen(ziel);
            else if (Array.isArray(gespeichert.projekt)) await this._projektSetzen(s, gespeichert.projekt, { still: true });
            this._willkommen(s);
            this._statusZeichnen(s);
            return undefined;
        },

        _verdeckt(s) {
            return !s.app.isConnected || document.hidden || window.WindowManager?.windows?.code?.minimized;
        },

        _einstellungSpeichern(s) {
            const offen = { ...s.offenProProjekt };
            if (s.projekt) {
                offen[s.projekt.segs.join('/')] = {
                    dateien: s.tabs.filter(t => t.pfad && !t.virtuell).map(t => t.pfad).slice(0, MAX_TABS),
                    aktiv: s.aktiv?.pfad || null
                };
            }
            const schluessel = Object.keys(offen).slice(-12);
            s.offenProProjekt = Object.fromEntries(schluessel.map(k => [k, offen[k]]));
            window.Nutzerspeicher?.setSetting?.(EINSTELLUNG, {
                schrift: s.schrift,
                projekt: s.projekt?.segs || null,
                zuletzt: s.zuletzt,
                offen: s.offenProProjekt
            });
        },

        _kontoGewechselt(s) {
            [...s.tabs].forEach(t => this.tabSchliessen(s, t, true));
            this._stoppen(s, true);
            s.projekt = null;
            s.manifest = null;
            const g = window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, null) || {};
            s.zuletzt = Array.isArray(g.zuletzt) ? g.zuletzt : [];
            s.offenProProjekt = g.offen || {};
            this._baumZeichnen(s);
            this._willkommen(s);
            this._statusZeichnen(s);
        },

        // ------------------------------------------------------------------ Bedienung

        _binden(s) {
            const { q, signal, app } = s;
            const o = { signal };
            q('projekt').addEventListener('click', () => this._projektMenue(s), o);
            q('start').addEventListener('click', () => this.ausfuehren(s), o);
            q('stopp').addEventListener('click', () => this._stoppen(s), o);
            q('h-start').addEventListener('click', () => this.ausfuehren(s), o);
            q('h-stopp').addEventListener('click', () => this._stoppen(s), o);
            q('suche').addEventListener('click', () => this.palette(s, 'alles'), o);
            q('mehr').addEventListener('click', () => this._mehrMenue(s), o);
            q('ziel').addEventListener('click', () => this._zielErklaeren(s), o);
            q('neue-datei').addEventListener('click', () => this.neueDatei(s), o);
            q('baum-neu-laden').addEventListener('click', () => this._baumZeichnen(s), o);
            q('w-projekt').addEventListener('click', () => { s.app.classList.toggle('ohne-baum'); q('w-projekt').classList.toggle('an', !s.app.classList.contains('ohne-baum')); }, o);
            q('w-suche').addEventListener('click', () => this.palette(s, 'text'), o);
            q('w-probleme').addEventListener('click', () => this._untenZeigen(s, 'probleme'), o);
            q('w-api').addEventListener('click', () => this.apiHilfe(s), o);
            q('w-konsole').addEventListener('click', () => this.inKonsole(s), o);
            q('w-neu').addEventListener('click', () => this.neuesProjekt(s), o);
            q('w-oeffnen').addEventListener('click', () => this._projektMenue(s, q('w-oeffnen')), o);
            q('w-beispiel').addEventListener('click', () => this.beispiel(s), o);
            q('status-probleme').addEventListener('click', () => this._untenZeigen(s, 'probleme'), o);
            q('unten-leeren').addEventListener('click', () => {
                if (s.unten === 'lauf') { q('lauf').replaceChildren(); s.ausgabe = 0; }
            }, o);
            q('unten-klappen').addEventListener('click', () => this._untenKlappen(s, !s.untenZu), o);
            q('unten-tabs').addEventListener('click', event => {
                const b = event.target.closest('[data-unten]');
                if (!b) return;
                if (s.handy && s.unten === b.dataset.unten && !s.untenZu) this._untenKlappen(s, true);
                else this._untenZeigen(s, b.dataset.unten);
            }, o);
            q('lauf').addEventListener('click', event => this._ortKlick(s, event), o);
            q('modlog').addEventListener('click', event => this._ortKlick(s, event), o);

            // Suchen und Ersetzen in der Datei
            const finden = q('finden-ein');
            const suchen = rueckwaerts => {
                const r = s.aktiv?.editor?.suchen(finden.value, { rueckwaerts });
                q('finden-zahl').textContent = finden.value ? (r?.anzahl ? `${r.anzahl} ${T(r.anzahl === 1 ? 'Treffer' : 'Treffer')}` : T('Keine Treffer')) : '';
                finden.focus();
            };
            finden.addEventListener('input', () => {
                const r = s.aktiv?.editor?.suchen(finden.value, {});
                q('finden-zahl').textContent = finden.value ? (r?.anzahl ? `${r.anzahl} ${T('Treffer')}` : T('Keine Treffer')) : '';
                finden.focus();
            }, o);
            finden.addEventListener('keydown', event => {
                if (event.key === 'Enter') { event.preventDefault(); suchen(event.shiftKey); }
                if (event.key === 'Escape') { event.preventDefault(); this._findenZu(s); }
            }, o);
            q('ersetzen-ein').addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); this._findenZu(s); } }, o);
            q('finden-hoch').addEventListener('click', () => suchen(true), o);
            q('finden-runter').addEventListener('click', () => suchen(false), o);
            q('finden-zu').addEventListener('click', () => this._findenZu(s), o);
            q('ersetzen-alle').addEventListener('click', () => {
                const n = s.aktiv?.editor?.ersetzenAlle(finden.value, q('ersetzen-ein').value) || 0;
                q('finden-zahl').textContent = `${n} ${T('ersetzt')}`;
            }, o);

            // Tastenkürzel (Capture, damit der Editor sie nicht zuerst schluckt)
            app.addEventListener('keydown', event => this._taste(s, event), { signal, capture: true });
            app.addEventListener('keyup', event => this._tasteLos(s, event), { signal, capture: true });
            app.addEventListener('focusin', event => this._tastenZeigen(s, event.target), o);
            app.addEventListener('focusout', () => setTimeout(() => this._tastenZeigen(s, document.activeElement), 60), o);
        },

        _taste(s, event) {
            const strg = event.ctrlKey || event.metaKey;
            const m = s.modifikator;
            if (event.target?.closest?.('.Ks')) { m.sauber = false; m.taste = null; return; } // Terminal: Strg zweimal = Konsolen-Menü
            if (event.key === 'Shift' || event.key === 'Control') {
                if (!event.repeat) { m.gedrueckt = event.key; m.sauber = true; }
            } else {
                m.sauber = false;
                m.taste = null;
            }
            if (!s.q('schicht').hidden) {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this._schichtZu(s); }
                return;
            }
            const k = event.key.toLowerCase();
            if (strg && !event.altKey) {
                if (k === 's') { event.preventDefault(); event.stopPropagation(); this.alleSpeichern(s, true); return; }
                if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); this.ausfuehren(s); return; }
                if (k === 'f' && event.shiftKey) { event.preventDefault(); event.stopPropagation(); this.palette(s, 'text'); return; }
                if (k === 'f') { event.preventDefault(); event.stopPropagation(); this._findenAuf(s, false); return; }
                if (k === 'h') { event.preventDefault(); event.stopPropagation(); this._findenAuf(s, true); return; }
                if (k === 'p' || (k === 'n' && event.shiftKey)) { event.preventDefault(); event.stopPropagation(); this.palette(s, 'dateien'); return; }
                if (k === '+' || k === '=') { event.preventDefault(); this.schriftAendern(s, 1); return; }
                if (k === '-') { event.preventDefault(); this.schriftAendern(s, -1); return; }
            }
            if (event.key === 'Escape' && !s.q('finden').hidden) { event.preventDefault(); this._findenZu(s); }
        },

        /** Umschalt zweimal = überall suchen, Strg zweimal = Aktionen */
        _tasteLos(s, event) {
            const m = s.modifikator;
            if (event.target?.closest?.('.Ks')) return;
            if ((event.key !== 'Shift' && event.key !== 'Control') || !m.sauber || m.gedrueckt !== event.key) return;
            const jetzt = performance.now();
            if (m.taste === event.key && jetzt - m.zeit < DOPPEL_MS) {
                m.taste = null;
                if (s.q('schicht').hidden) this.palette(s, event.key === 'Shift' ? 'alles' : 'aktionen');
                return;
            }
            m.taste = event.key;
            m.zeit = jetzt;
        },

        schriftAendern(s, richtung) {
            s.schrift = klemmen(s.schrift + richtung, 10, 28);
            s.app.style.setProperty('--ac-schrift', `${s.schrift}px`);
            s.tabs.forEach(t => t.editor?.schrift(s.schrift));
            this._einstellungSpeichern(s);
        },

        _findenAuf(s, ersetzen) {
            if (!s.aktiv?.editor) return;
            const f = s.q('finden');
            f.hidden = false;
            f.classList.toggle('mit-ersetzen', ersetzen || f.classList.contains('mit-ersetzen'));
            const ta = s.aktiv.editor.ta;
            const markiert = ta.value.slice(ta.selectionStart, ta.selectionEnd);
            if (markiert && !markiert.includes('\n')) s.q('finden-ein').value = markiert;
            s.q('finden-ein').focus();
            s.q('finden-ein').select();
        },

        _findenZu(s) {
            s.q('finden').hidden = true;
            s.q('finden').classList.remove('mit-ersetzen');
            s.aktiv?.editor?.fokus();
        },

        // ------------------------------------------------------------------ Größe & Handy

        _groesse(s) {
            const breite = s.app.getBoundingClientRect().width;
            const handy = Boolean(window.Touch?.aktiv) || (breite > 0 && breite < 640);
            if (handy === s.handy) return;
            s.handy = handy;
            s.app.classList.toggle('handy', handy);
            if (handy) this._untenKlappen(s, true);
            else this._untenKlappen(s, false);
            if (!handy && s.unten === 'dateien') this._untenZeigen(s, 'lauf');
            this._baumZeichnen(s);
            this._tastenZeigen(s, document.activeElement);
        },

        _tastenBauen(s) {
            const leiste = s.q('tasten');
            const tasten = [['⇥', '\t'], ['{', '{'], ['}', '}'], ['(', '('], [')', ')'], ['"', '"'], ["'", "'"], ['=', '='], ['.', '.'], [':', ':'],
                ['←', 'links'], ['→', 'rechts'], ['↑', 'hoch'], ['↓', 'runter'], ['…', 'vorschlag']];
            tasten.forEach(([text, was]) => {
                const k = knopf('Ac-zt', text);
                k.addEventListener('pointerdown', event => event.preventDefault(), { signal: s.signal }); // Tastatur bleibt offen
                k.addEventListener('click', () => {
                    const ed = s.aktiv?.editor;
                    if (!ed) return;
                    if (['links', 'rechts', 'hoch', 'runter'].includes(was)) ed.bewegen(was);
                    else if (was === 'vorschlag') ed.vorschlaegeZeigen();
                    else ed.einfuegen(was);
                }, { signal: s.signal });
                leiste.append(k);
            });
        },

        _tastenZeigen(s, ziel) {
            const imEditor = Boolean(ziel?.classList?.contains('Ce-ein')) && !ziel.readOnly;
            s.q('tasten').hidden = !(s.handy && imEditor);
        },

        // ------------------------------------------------------------------ Projekte

        async _projektSetzen(s, segs, { still = false, oeffnen = true } = {}) {
            let knoten = null;
            try { knoten = await FS().finden(segs); } catch { knoten = null; }
            if (!knoten || knoten.art !== 'ordner') {
                if (!still) melden('Projekt nicht gefunden', `${FS().text(segs)} gibt es nicht mehr.`, 'fehler');
                s.zuletzt = s.zuletzt.filter(z => z.join('/') !== segs.join('/'));
                this._einstellungSpeichern(s);
                return false;
            }
            if (s.projekt && s.projekt.id !== knoten.e.id) {
                this._einstellungSpeichern(s);
                await this._stoppen(s, true);
                [...s.tabs].forEach(t => this.tabSchliessen(s, t, true));
            }
            s.projekt = { segs: [...segs], id: knoten.e.id, name: segs[segs.length - 1] };
            s.offeneOrdner = new Set([knoten.e.id]);
            s.zuletzt = [segs, ...s.zuletzt.filter(z => z.join('/') !== segs.join('/'))].slice(0, 8);
            await this._manifestLesen(s);
            await this._baumZeichnen(s);
            if (oeffnen) {
                const merk = s.offenProProjekt[segs.join('/')];
                const alle = await FS().alle();
                const { dateien } = Dateien.unter(alle, s.projekt.id);
                const finde = pfad => dateien.find(d => d.pfad === pfad);
                let liste = merk?.dateien?.length ? merk.dateien : [];
                if (!liste.length) {
                    // Java/C#/C++: den Quelltext zeigen, nicht die gebaute mod.js/.dll/.wasm
                    const sprache = s.manifest?.sprache;
                    const quelle = BAUSATZ[sprache]
                        ? dateien.filter(d => new RegExp(`\\.${sprache}$`, 'i').test(d.pfad) && !IGNORIEREN.test(d.pfad))
                            .sort((a, b) => /\/astrie\//.test(a.pfad) - /\/astrie\//.test(b.pfad))[0] // eigener Code vor dem SDK
                        : null;
                    liste = [quelle?.pfad || s.manifest?.einstieg || 'main.lua'];
                }
                for (const pfad of liste) {
                    const d = finde(pfad);
                    if (d) await this.dateiOeffnen(s, d.e, { still: true });
                }
                if (!s.tabs.length) {
                    const irgendwas = dateien.find(d => /\.(lua|js|java|cs|cpp|md)$/i.test(d.pfad) && !IGNORIEREN.test(d.pfad)) || finde('mod.json');
                    if (irgendwas) await this.dateiOeffnen(s, irgendwas.e, { still: true });
                }
                if (merk?.aktiv) {
                    const tab = s.tabs.find(t => t.pfad === merk.aktiv);
                    if (tab) this.tabWaehlen(s, tab);
                }
            }
            this._einstellungSpeichern(s);
            this._kopfZeichnen(s);
            this._willkommen(s);
            this._titel(s);
            return true;
        },

        async _manifestLesen(s) {
            s.manifest = null;
            if (!s.projekt) return;
            const alle = await FS().alle();
            const e = alle.find(x => x.parentId === s.projekt.id && x.name === 'mod.json' && x.kind === 'file');
            const offen = s.tabs.find(t => t.e?.id === e?.id);
            try {
                const text = offen ? offen.editor.text : e ? await e.blob.text() : null;
                s.manifest = text ? JSON.parse(text) : null;
            } catch {
                s.manifest = s.manifest || null;
            }
            this._kopfZeichnen(s);
        },

        async _projektOrdner() {
            const alle = await FS().alle();
            const ordner = await Dateien.ordner(alle, null, PROJEKT_ORDNER);
            return { alle, ordner };
        },

        async _projektMenue(s, anker = s.q('projekt')) {
            let projekte = [];
            try {
                const { alle, ordner } = await this._projektOrdner();
                projekte = alle.filter(e => e.parentId === ordner.id && e.kind === 'folder')
                    .sort((a, b) => (b.modifiedAt || 0) - (a.modifiedAt || 0))
                    .map(e => [PROJEKT_ORDNER, e.name]);
            } catch (fehler) {
                melden('Projekte konnten nicht geladen werden', fehler.message || String(fehler), 'fehler');
            }
            const gesehen = new Set();
            const liste = [...s.zuletzt, ...projekte].filter(segs => {
                const k = segs.join('/');
                if (gesehen.has(k)) return false;
                gesehen.add(k);
                return true;
            }).slice(0, 12);
            this.menue(s, anker, [
                ...liste.map(segs => ({
                    text: segs[segs.length - 1], info: FS().text(segs), glyphe: 'AC',
                    an: s.projekt?.segs.join('/') === segs.join('/'),
                    los: () => this._projektSetzen(s, segs)
                })),
                liste.length ? '-' : null,
                { text: 'Neues Projekt …', glyphe: '＋', los: () => this.neuesProjekt(s) },
                { text: 'Ordner als Projekt öffnen …', glyphe: '▸', los: () => this._ordnerOeffnenDialog(s) },
                { text: 'Beispiel: Sternregen', glyphe: '✦', los: () => this.beispiel(s) },
                s.projekt ? { text: 'Projekt schließen', glyphe: '✕', los: () => this.projektSchliessen(s) } : null
            ].filter(Boolean));
        },

        async projektSchliessen(s) {
            this._einstellungSpeichern(s);
            await this._stoppen(s, true);
            [...s.tabs].forEach(t => this.tabSchliessen(s, t, true));
            s.projekt = null;
            s.manifest = null;
            this._einstellungSpeichern(s);
            this._baumZeichnen(s);
            this._kopfZeichnen(s);
            this._willkommen(s);
            this._titel(s);
        },

        async _ordnerOeffnenDialog(s) {
            const werte = await this.dialog(s, {
                titel: 'Ordner als Projekt öffnen',
                text: 'Pfad wie in der Konsole, z. B. ~/Projekte/meine-mod',
                felder: [{ name: 'pfad', wert: '~/', platzhalter: '~/Projekte/meine-mod' }],
                ok: 'Öffnen'
            });
            if (!werte) return;
            const segs = FS().normal([], werte.pfad.trim());
            if (!segs.length) return;
            await this._projektSetzen(s, segs);
        },

        async neuesProjekt(s, vorgabe = {}) {
            const konto = window.Nutzerspeicher?.getAktivesKonto?.();
            const autor = konto?.username && konto.username !== 'Gast!' ? konto.username : '';
            const werte = await this.dialog(s, {
                titel: 'Neues Projekt',
                text: 'Startet mit der offiziellen Vorlage – läuft sofort mit ▶.',
                felder: [
                    { name: 'name', label: 'Name', wert: vorgabe.name || '', platzhalter: 'Meine Mod' },
                    { name: 'sprache', label: 'Sprache', wahl: Object.entries(MOD_SPRACHE).map(([wert, text]) => ({ wert, text })), wert: vorgabe.sprache || 'lua' }
                ],
                hinweis: werte => {
                    const id = `${slug(autor || 'ich')}.${slug(werte.name || 'mod')}`;
                    const extra = werte.sprache === 'java' ? T(' · Bauen mit ./gradlew modPaket (JDK 21) auf dem PC')
                        : werte.sprache === 'cs' ? T(' · Bauen mit dotnet build (.NET 10) auf dem PC')
                        : werte.sprache === 'cpp' ? T(' · Bauen mit bash bauen.sh auf dem PC') : '';
                    return `~/${PROJEKT_ORDNER}/${(werte.name || '…').replace(/\//g, '-')} · id: ${id}${extra}`;
                },
                ok: 'Erstellen'
            });
            if (!werte?.name?.trim()) return;
            try {
                await this._projektAnlegen(s, werte.name.trim(), werte.sprache, autor);
            } catch (fehler) {
                melden('Projekt nicht erstellt', fehler.message || String(fehler), 'fehler');
            }
        },

        async _projektAnlegen(s, name, sprache, autor, dateienEigene = null) {
            const ordnerName = name.replace(/[\\/]/g, '-').slice(0, 80);
            const { alle, ordner } = await this._projektOrdner();
            if (alle.some(e => e.parentId === ordner.id && e.name.toLowerCase() === ordnerName.toLowerCase())) {
                throw new Error(T(`„${ordnerName}“ gibt es in ~/${PROJEKT_ORDNER} schon.`));
            }
            const wurzel = await Dateien.ordner(alle, ordner.id, ordnerName);
            let dateien = dateienEigene;
            if (!dateien) {
                const antwort = await fetch(VORLAGE[sprache] || VORLAGE.lua);
                if (!antwort.ok) throw new Error(T('Die Vorlage konnte nicht geladen werden.'));
                const eintraege = (await window.AstrieMods._zipLesen(await antwort.blob()))
                    .filter(e => !e.name.endsWith('/') && !/(^|\/)(__MACOSX|\.DS_Store)/.test(e.name));
                const manifest = eintraege.find(e => /(^|\/)mod\.json$/i.test(e.name) && e.name.split('/').length <= 2);
                const praefix = manifest ? manifest.name.slice(0, -'mod.json'.length) : '';
                dateien = Object.fromEntries(eintraege.filter(e => e.name.startsWith(praefix)).map(e => [e.name.slice(praefix.length), e.blob]));
                if (dateien['mod.json']) {
                    const roh = JSON.parse(await dateien['mod.json'].text());
                    roh.id = `${slug(autor || 'ich')}.${slug(name)}`.slice(0, 64);
                    roh.name = name.slice(0, 60);
                    roh.version = '0.1.0';
                    roh.autor = autor || T('Ich');
                    roh.api = 4;
                    dateien['mod.json'] = JSON.stringify(roh, null, 4) + '\n';
                }
            }
            for (const [pfad, inhalt] of Object.entries(dateien)) await Dateien.pfad(alle, wurzel.id, pfad, inhalt);
            await FS().geaendert();
            await this._projektSetzen(s, [PROJEKT_ORDNER, ordnerName]);
            melden('Projekt erstellt', `${ordnerName} liegt in ~/${PROJEKT_ORDNER}. ▶ startet die Mod.`, 'erfolg');
        },

        async beispiel(s) {
            const konto = window.Nutzerspeicher?.getAktivesKonto?.();
            const autor = konto?.username && konto.username !== 'Gast!' ? konto.username : '';
            const { alle, ordner } = await this._projektOrdner();
            let name = 'Sternregen';
            for (let n = 2; alle.some(e => e.parentId === ordner.id && e.name === name); n++) name = `Sternregen ${n}`;
            const manifest = {
                id: `${slug(autor || 'ich')}.${slug(name)}`, name, version: '0.1.0', autor: autor || 'Astrie Code',
                beschreibung: 'Bei jedem Kiai fällt ein kleiner Sternenregen aus Untertiteln.',
                sprache: 'lua', einstieg: 'main.lua', erlaubnisse: ['untertitel'], api: 4
            };
            const main = `-- Sternregen: Bei jedem Kiai fällt ein kleiner Sternenregen
local STERNE = { '✦', '✧', '⋆', '✩', '★' }
local sterne = require('sterne')
local zaehler = 0

astrie.on('start', function()
  astrie.toast('Sternregen ist bereit – starte einen Song mit Kiai!', 'info')
end)

astrie.on('kiai', function(takt)
  if takt.type ~= 'start' then return end
  zaehler = zaehler + 1
  local reihe = sterne.reihe(STERNE, 7)
  astrie.untertitel.zeigen(reihe .. '   Kiai Nr. ' .. zaehler, 1333)
  print('[kiai] ' .. zaehler .. ' Sternenregen')
end)

astrie.on('titel', function(song)
  zaehler = 0
  print('Neuer Song: ' .. (song.titel or '?'))
end)
`;
            const sterneLua = `-- Hilfsfunktionen (geladen mit require('sterne'))
local M = {}

function M.reihe(sterne, anzahl)
  local teile = {}
  for i = 1, anzahl do
    teile[i] = sterne[math.random(#sterne)]
  end
  return table.concat(teile, ' ')
end

return M
`;
            const liesmich = `# ${name}

Eine kleine Lua-Mod für AstrieOS, erstellt mit Astrie Code.

- **▶** (oder Strg+Enter) startet sie als Test-Mod. Danach einen osu!-Song mit Kiai-Time abspielen.
- Speichern lädt die Mod sofort neu (Hot-Reload).
- \`⋮ → In AstrieOS installieren\` macht daraus eine echte Mod im Mod Loader.

Die ganze API: Umschalt zweimal → „API-Hilfe“.
`;
            try {
                await this._projektAnlegen(s, name, 'lua', autor, {
                    'mod.json': JSON.stringify(manifest, null, 4) + '\n', 'main.lua': main, 'sterne.lua': sterneLua, 'README.md': liesmich
                });
            } catch (fehler) {
                melden('Beispiel nicht erstellt', fehler.message || String(fehler), 'fehler');
            }
        },

        /** Von außen (Konsole: code pfad, Dateimanager): Datei oder Ordner öffnen */
        async pfadOeffnen(pfad) {
            const s = this.instanz;
            if (!s) return;
            const segs = Array.isArray(pfad) ? pfad : FS().normal([], String(pfad));
            const knoten = await FS().finden(segs).catch(() => null);
            if (!knoten) { melden('Nicht gefunden', `${FS().text(segs)} gibt es nicht.`, 'fehler'); return; }
            if (knoten.art === 'ordner') {
                // Ordner in einem Projekt (mit mod.json weiter oben)? Sonst wird der Ordner selbst das Projekt.
                const projekt = await this._projektVon(segs, true);
                await this._projektSetzen(s, projekt || segs);
                return;
            }
            if (knoten.art !== 'datei') { melden('Kann nicht geöffnet werden', `${FS().text(segs)}`, 'fehler'); return; }
            const projekt = await this._projektVon(segs.slice(0, -1), true);
            if (projekt && projekt.join('/') !== s.projekt?.segs.join('/')) await this._projektSetzen(s, projekt, { oeffnen: false });
            else if (!s.projekt) {
                const ordner = segs.slice(0, -1);
                if (ordner.length) await this._projektSetzen(s, ordner, { oeffnen: false });
            }
            const tab = await this.dateiOeffnen(s, knoten.e);
            tab?.editor?.fokus();
        },

        /** Nächster Ordner nach oben, der eine mod.json hat */
        async _projektVon(segs, auchSelbst) {
            const alle = await FS().alle();
            for (let n = segs.length; n > 0; n--) {
                if (!auchSelbst && n === segs.length) continue;
                const k = await FS().finden(segs.slice(0, n), alle);
                if (k?.art === 'ordner' && alle.some(e => e.parentId === k.e.id && e.name === 'mod.json')) return segs.slice(0, n);
            }
            return null;
        },

        // ------------------------------------------------------------------ Baum

        async _baumZeichnen(s) {
            const ziel = s.handy ? s.q('handy-dateien') : s.q('baum-liste');
            const anderes = s.handy ? s.q('baum-liste') : s.q('handy-dateien');
            anderes.replaceChildren();
            s.q('baum-titel').textContent = s.projekt ? s.projekt.name : T('Projekt');
            if (!s.projekt) {
                const leer = el('div', 'Ac-leer', T('Noch kein Projekt offen.'));
                const neu = knopf('Ac-knopf voll', T('Neues Projekt'));
                neu.addEventListener('click', () => this.neuesProjekt(s));
                ziel.replaceChildren(leer, neu);
                return;
            }
            let alle;
            try { alle = await FS().alle(); } catch (fehler) { ziel.replaceChildren(el('div', 'Ac-leer', fehler.message)); return; }
            if (!alle.some(e => e.id === s.projekt.id)) {
                ziel.replaceChildren(el('div', 'Ac-leer', T('Der Projektordner ist weg (Papierkorb?).')));
                return;
            }
            const { kinder } = Dateien.unter(alle, s.projekt.id);
            const zeilen = [];
            const sortiert = liste => [...liste].sort((a, b) => Number(b.kind === 'folder') - Number(a.kind === 'folder') || a.name.localeCompare(b.name));
            const kopf = this._baumZeile(s, { id: s.projekt.id, name: s.projekt.name, kind: 'folder' }, 0, true);
            zeilen.push(kopf);
            const gehen = (id, tiefe) => {
                if (tiefe > 20) return;
                sortiert(kinder.get(id) || []).forEach(e => {
                    zeilen.push(this._baumZeile(s, e, tiefe));
                    if (e.kind === 'folder' && s.offeneOrdner.has(e.id)) gehen(e.id, tiefe + 1);
                });
            };
            if (s.offeneOrdner.has(s.projekt.id)) gehen(s.projekt.id, 1);
            ziel.replaceChildren(...zeilen);
        },

        _baumZeile(s, e, tiefe, wurzel = false) {
            const z = el('div', `Ac-b${e.kind === 'folder' ? ' ordner' : ''}${s.aktiv?.e?.id === e.id ? ' an' : ''}${wurzel ? ' wurzel' : ''}`);
            z.setAttribute('role', 'treeitem');
            z.tabIndex = -1;
            z.dataset.id = e.id;
            z.style.setProperty('--tiefe', tiefe);
            if (e.kind === 'folder') {
                const offen = s.offeneOrdner.has(e.id);
                z.setAttribute('aria-expanded', String(offen));
                const g = el('i', 'Ac-b-g g-ordner', wurzel ? 'AC' : '');
                if (!wurzel) g.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H10l2 2h6.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>';
                z.append(el('i', 'Ac-b-pfeil', offen ? '▾' : '▸'), g);
            } else {
                const [g, k] = glyphe(e.name);
                z.append(el('i', 'Ac-b-pfeil', ''), el('i', `Ac-b-g ${k}`, g));
            }
            z.append(el('span', 'Ac-b-name', e.name));
            const tab = s.tabs.find(t => t.e?.id === e.id);
            if (tab?.diagnosen?.some(d => d.stufe === 'fehler')) z.classList.add('fehler');
            else if (tab?.diagnosen?.length) z.classList.add('warn');
            z.addEventListener('click', async () => {
                if (e.kind === 'folder') {
                    if (s.offeneOrdner.has(e.id)) s.offeneOrdner.delete(e.id); else s.offeneOrdner.add(e.id);
                    this._baumZeichnen(s);
                } else {
                    const alle = await FS().alle();
                    const frisch = alle.find(x => x.id === e.id);
                    if (frisch) await this.dateiOeffnen(s, frisch);
                    if (s.handy) this._untenKlappen(s, true);
                }
            });
            z.addEventListener('contextmenu', event => {
                event.preventDefault();
                this._baumMenue(s, e, z, wurzel);
            });
            return z;
        },

        _baumMenue(s, e, anker, wurzel) {
            const ordnerId = e.kind === 'folder' ? e.id : e.parentId;
            this.menue(s, anker, [
                { text: 'Neue Datei …', glyphe: '＋', los: () => this.neueDatei(s, ordnerId) },
                { text: 'Neuer Ordner …', glyphe: '▰', los: () => this.neuerOrdner(s, ordnerId) },
                wurzel ? null : { text: 'Umbenennen …', glyphe: '✎', los: () => this.umbenennen(s, e) },
                wurzel ? null : { text: 'In den Papierkorb', glyphe: '🗑', gefahr: true, los: () => this.loeschen(s, e) },
                '-',
                { text: 'Im Terminal öffnen', glyphe: '›_', los: () => this.inKonsole(s, ordnerId) }
            ].filter(Boolean));
        },

        async _ordnerSegs(s, ordnerId) {
            const alle = await FS().alle();
            const ordner = alle.find(e => e.id === ordnerId);
            return { alle, segs: ordner ? Dateien.segs(alle, ordner) : s.projekt?.segs || [] };
        },

        async neueDatei(s, ordnerId = s.projekt?.id) {
            if (!s.projekt) { this.neuesProjekt(s); return; }
            const sprache = s.manifest?.sprache || 'lua';
            const werte = await this.dialog(s, {
                titel: 'Neue Datei',
                text: 'Unterordner gehen mit „/“, z. B. lib/hilfe.lua',
                felder: [{ name: 'name', wert: '', platzhalter: sprache === 'cs' ? 'Hilfe.cs' : sprache === 'java' ? 'Hilfe.java' : `hilfe.${sprache === 'js' ? 'js' : sprache === 'cpp' ? 'cpp' : 'lua'}` }],
                ok: 'Anlegen'
            });
            const name = werte?.name?.trim().replace(/^\/+/, '');
            if (!name) return;
            try {
                const alle = await FS().alle();
                const teile = name.split('/').filter(Boolean);
                if (teile.some(t => t === '..' || t === '.')) throw new Error(T('Ungültiger Name.'));
                let parentId = ordnerId;
                for (const t of teile.slice(0, -1)) parentId = (await Dateien.ordner(alle, parentId, t)).id;
                const letzter = teile[teile.length - 1];
                if (alle.some(x => x.parentId === parentId && x.name === letzter)) throw new Error(T(`„${letzter}“ gibt es schon.`));
                const e = await Dateien.datei(alle, parentId, letzter, this._neuerInhalt(letzter));
                s.offeneOrdner.add(parentId);
                await FS().geaendert();
                await this._baumZeichnen(s);
                const tab = await this.dateiOeffnen(s, e);
                tab?.editor?.fokus();
            } catch (fehler) {
                melden('Datei nicht angelegt', fehler.message || String(fehler), 'fehler');
            }
        },

        _neuerInhalt(name) {
            const basis = name.replace(/\.[^.]+$/, '');
            const sprache = Ed().spracheFuer(name);
            if (sprache === 'lua') return `-- ${basis}\nlocal M = {}\n\nreturn M\n`;
            if (sprache === 'java') return `public class ${basis.replace(/\W/g, '') || 'Klasse'} {\n}\n`;
            if (sprache === 'cs') return `namespace MeineMod;\n\npublic static class ${basis.replace(/\W/g, '') || 'Klasse'}\n{\n}\n`;
            if (sprache === 'cpp') return /\.(hpp|h)$/i.test(name) ? '#pragma once\n\n' : '#include "astrie.hpp"\n\n';
            if (sprache === 'json') return '{\n}\n';
            if (sprache === 'md') return `# ${basis}\n`;
            return '';
        },

        async neuerOrdner(s, ordnerId = s.projekt?.id) {
            const werte = await this.dialog(s, { titel: 'Neuer Ordner', felder: [{ name: 'name', wert: '', platzhalter: 'lib' }], ok: 'Anlegen' });
            const name = werte?.name?.trim().replace(/[\\/]/g, '-');
            if (!name) return;
            try {
                const alle = await FS().alle();
                if (alle.some(x => x.parentId === ordnerId && x.name === name)) throw new Error(T(`„${name}“ gibt es schon.`));
                const e = await Dateien.ordner(alle, ordnerId, name);
                s.offeneOrdner.add(ordnerId);
                s.offeneOrdner.add(e.id);
                await FS().geaendert();
                this._baumZeichnen(s);
            } catch (fehler) {
                melden('Ordner nicht angelegt', fehler.message || String(fehler), 'fehler');
            }
        },

        async umbenennen(s, e) {
            const werte = await this.dialog(s, { titel: 'Umbenennen', felder: [{ name: 'name', wert: e.name }], ok: 'Umbenennen' });
            const name = werte?.name?.trim().replace(/[\\/]/g, '-');
            if (!name || name === e.name) return;
            try {
                const alle = await FS().alle();
                if (alle.some(x => x.parentId === e.parentId && x.name === name && x.id !== e.id)) throw new Error(T(`„${name}“ gibt es schon.`));
                const frisch = alle.find(x => x.id === e.id);
                if (!frisch) return;
                frisch.name = name.slice(0, 180);
                frisch.modifiedAt = Date.now();
                await (await Dateien.dm()).write(frisch);
                const tab = s.tabs.find(t => t.e?.id === e.id);
                if (tab) {
                    tab.e = frisch;
                    tab.name = frisch.name;
                    tab.pfad = Dateien.relativ(alle, frisch, s.projekt?.id);
                    const neu = Ed().spracheFuer(frisch.name);
                    if (tab.editor && neu !== tab.sprache) { tab.sprache = neu; tab.editor.sprache = neu; }
                }
                if (e.kind === 'folder') s.tabs.forEach(t => { if (t.e) t.pfad = Dateien.relativ(alle, t.e, s.projekt?.id); });
                await FS().geaendert();
                this._baumZeichnen(s);
                this._tabsZeichnen(s);
                this._statusZeichnen(s);
            } catch (fehler) {
                melden('Nicht umbenannt', fehler.message || String(fehler), 'fehler');
            }
        },

        async loeschen(s, e, { gefragt = false } = {}) {
            const ok = gefragt || await (window.Popup?.confirm?.(T(`„${e.name}“ in den Papierkorb legen?`), { title: T('In den Papierkorb'), confirmLabel: T('In den Papierkorb') }) ?? window.confirm(e.name));
            if (!ok) return;
            try {
                const dm = await Dateien.dm();
                const alle = await FS().alle();
                const frisch = alle.find(x => x.id === e.id);
                if (!frisch) return;
                frisch.trashedAt = Date.now();
                await dm.write(frisch);
                const weg = new Set([e.id]);
                if (e.kind === 'folder') Dateien.unter(alle, e.id).dateien.forEach(d => weg.add(d.e.id));
                s.tabs.filter(t => weg.has(t.e?.id)).forEach(t => this.tabSchliessen(s, t, true));
                await FS().geaendert();
                this._baumZeichnen(s);
            } catch (fehler) {
                melden('Nicht gelöscht', fehler.message || String(fehler), 'fehler');
            }
        },

        // ------------------------------------------------------------------ Tabs & Editor

        async dateiOeffnen(s, e, { still = false } = {}) {
            const da = s.tabs.find(t => t.e?.id === e.id);
            if (da) { this.tabWaehlen(s, da); return da; }
            if (s.tabs.length >= MAX_TABS) {
                const alt = s.tabs.find(t => t !== s.aktiv && !t.geaendert);
                if (alt) this.tabSchliessen(s, alt, true);
            }
            const alle = await FS().alle();
            const pfad = s.projekt ? Dateien.relativ(alle, e, s.projekt.id) : null;
            const tab = { e, name: e.name, pfad, segs: Dateien.segs(alle, e), sprache: Ed().spracheFuer(e.name), diagnosen: [], geaendert: false };
            let text = '';
            if (!istText(e.name, e.blob)) {
                tab.binaer = true;
                text = T(`Diese Datei ist keine Textdatei (${Math.ceil((e.size || 0) / 1024)} KB).`) + (/\.(dll|js)$/i.test(e.name) ? `\n\n${T('Sie entsteht beim Bauen und wird beim Ausführen mitgenommen.')}` : '');
                tab.sprache = 'text';
            } else if ((e.size || 0) > MAX_DATEI) {
                tab.binaer = true;
                text = T('Die Datei ist zu groß für den Editor (über 2 MB).');
                tab.sprache = 'text';
            } else {
                try { text = await e.blob.text(); } catch { text = ''; }
            }
            tab.gespeichert = text;
            this._editorBauen(s, tab, text, tab.binaer);
            s.tabs.push(tab);
            this.tabWaehlen(s, tab);
            if (!tab.binaer) this._pruefenPlanen(s, tab, 50);
            if (!still) this._einstellungSpeichern(s);
            return tab;
        },

        _editorBauen(s, tab, text, nurLesen) {
            tab.editor = Ed().erstellen({
                sprache: tab.sprache, text, schrift: s.schrift, nurLesen, signal: s.signal,
                beiAenderung: () => this._geaendert(s, tab),
                beiCursor: c => { if (s.aktiv === tab) s.q('position').textContent = `${c.zeile}:${c.spalte}`; },
                vorschlaege: ctx => this._vorschlaege(s, ctx)
            });
            tab.editor.el.hidden = true;
            s.q('editoren').append(tab.editor.el);
        },

        /** Nur zum Lesen, ohne Datei (API-Hilfe) */
        virtuellerTab(s, name, text, sprache = 'md') {
            const da = s.tabs.find(t => t.virtuell && t.name === name);
            if (da) { this.tabWaehlen(s, da); return da; }
            const tab = { e: null, name, pfad: null, sprache, diagnosen: [], geaendert: false, virtuell: true, binaer: true, gespeichert: text };
            this._editorBauen(s, tab, text, true);
            s.tabs.push(tab);
            this.tabWaehlen(s, tab);
            return tab;
        },

        tabWaehlen(s, tab) {
            s.aktiv = tab;
            s.tabs.forEach(t => { t.editor.el.hidden = t !== tab; });
            this._tabsZeichnen(s);
            this._willkommen(s);
            this._statusZeichnen(s);
            this._titel(s);
            this._baumMarkieren(s);
            const c = tab.editor.cursor();
            s.q('position').textContent = `${c.zeile}:${c.spalte}`;
            if (!s.handy) requestAnimationFrame(() => tab.editor.fokus());
        },

        _baumMarkieren(s) {
            const ziel = s.handy ? s.q('handy-dateien') : s.q('baum-liste');
            ziel.querySelectorAll('.Ac-b').forEach(z => z.classList.toggle('an', Boolean(s.aktiv?.e) && z.dataset.id === s.aktiv.e.id));
        },

        tabSchliessen(s, tab, still = false) {
            if (tab.geaendert) this._speichern(s, tab, true);
            clearTimeout(tab.speicherTimer);
            clearTimeout(tab.pruefTimer);
            const i = s.tabs.indexOf(tab);
            if (i < 0) return;
            s.tabs.splice(i, 1);
            tab.editor.el.remove();
            if (s.aktiv === tab) {
                s.aktiv = null;
                const naechster = s.tabs[i] || s.tabs[i - 1];
                if (naechster) this.tabWaehlen(s, naechster);
            }
            this._tabsZeichnen(s);
            this._willkommen(s);
            this._statusZeichnen(s);
            this._problemeZeichnen(s);
            this._titel(s);
            if (!still) this._einstellungSpeichern(s);
        },

        _tabsZeichnen(s) {
            const leiste = s.q('tabs');
            leiste.replaceChildren(...s.tabs.map(tab => {
                const t = knopf(`Ac-tab${tab === s.aktiv ? ' an' : ''}${tab.geaendert ? ' geaendert' : ''}`);
                t.setAttribute('role', 'tab');
                t.title = tab.virtuell ? tab.name : FS().text(tab.segs || []);
                const [g, k] = glyphe(tab.name);
                const fehler = tab.diagnosen.some(d => d.stufe === 'fehler');
                t.append(el('i', `Ac-b-g ${k}`, tab.virtuell ? '★' : g), el('span', `Ac-tab-name${fehler ? ' fehler' : ''}`, tab.name));
                const zu = el('i', 'Ac-tab-zu', '✕');
                zu.setAttribute('aria-label', T('Schließen'));
                zu.addEventListener('click', event => { event.stopPropagation(); this.tabSchliessen(s, tab); });
                t.append(zu);
                t.addEventListener('click', () => this.tabWaehlen(s, tab));
                t.addEventListener('auxclick', event => { if (event.button === 1) this.tabSchliessen(s, tab); });
                return t;
            }));
            leiste.querySelector('.an')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
            s.q('handy-titel').textContent = s.aktiv?.name || s.projekt?.name || '';
        },

        _willkommen(s) {
            const leer = !s.tabs.length;
            s.q('willkommen').hidden = !leer;
            s.q('editoren').hidden = leer;
            if (leer) s.q('finden').hidden = true;
            if (!leer) return;
            const zuletzt = s.q('zuletzt');
            zuletzt.replaceChildren();
            if (s.zuletzt.length) {
                zuletzt.append(el('b', '', T('Zuletzt')));
                s.zuletzt.slice(0, 5).forEach(segs => {
                    const k = knopf('Ac-zuletzt-eintrag');
                    k.append(el('i', 'Ac-logo', 'AC'), el('span', '', segs[segs.length - 1]), el('small', '', FS().text(segs)));
                    k.addEventListener('click', () => this._projektSetzen(s, segs));
                    zuletzt.append(k);
                });
            }
        },

        _geaendert(s, tab) {
            if (tab.binaer) return;
            const vorher = tab.geaendert;
            tab.geaendert = tab.editor.text !== tab.gespeichert;
            if (vorher !== tab.geaendert) this._tabsZeichnen(s);
            this._statusZeichnen(s);
            clearTimeout(tab.speicherTimer);
            // Wie in JetBrains-IDEs: speichert von selbst, kurz nachdem man aufhört zu tippen
            if (tab.geaendert) tab.speicherTimer = setTimeout(() => this._speichern(s, tab), 900);
            this._pruefenPlanen(s, tab, 450);
            if (tab.name === 'mod.json' && tab.pfad === 'mod.json') {
                try { s.manifest = JSON.parse(tab.editor.text); this._kopfZeichnen(s); } catch { /* beim Tippen oft kaputt */ }
            }
        },

        async _speichern(s, tab, still = false) {
            if (!tab.e || tab.binaer || tab.virtuell) return false;
            clearTimeout(tab.speicherTimer);
            const text = tab.editor.text;
            if (text === tab.gespeichert) { tab.geaendert = false; return true; }
            try {
                const neu = await FS().schreiben({ parentId: tab.e.parentId, name: tab.e.name }, text);
                tab.e = neu;
                tab.gespeichert = text;
                tab.geaendert = tab.editor.text !== text;
                if (!still) {
                    this._tabsZeichnen(s);
                    this._statusZeichnen(s);
                    FS().geaendert();
                    // Hot-Reload: laufende Test-Mod mit dem neuen Code neu starten
                    if (s.lauf?.art === 'mod') {
                        clearTimeout(s.hotReload);
                        s.hotReload = setTimeout(() => this.ausfuehren(s, { hotReload: true }), 350);
                    }
                }
                return true;
            } catch (fehler) {
                if (!still) melden('Nicht gespeichert', fehler.message || String(fehler), 'fehler');
                return false;
            }
        },

        async alleSpeichern(s, sichtbar = false) {
            const offen = s.tabs.filter(t => t.geaendert);
            for (const t of offen) await this._speichern(s, t, true);
            if (offen.length) {
                FS().geaendert();
                this._tabsZeichnen(s);
                if (s.lauf?.art === 'mod' && sichtbar) this.ausfuehren(s, { hotReload: true });
            }
            this._statusZeichnen(s, sichtbar ? T('Gespeichert') : null);
        },

        // ------------------------------------------------------------------ Kopf, Status, Titel

        _kopfZeichnen(s) {
            s.q('projekt-name').textContent = s.projekt?.name || T('Kein Projekt');
            const art = s.q('art');
            const sprache = s.manifest?.sprache;
            art.hidden = !sprache;
            art.textContent = sprache ? `${MOD_SPRACHE[sprache] || sprache}-Mod · API ${s.manifest.api ?? 1}` : '';
            const lauf = s.lauf;
            s.q('start').classList.toggle('laeuft', Boolean(lauf));
            s.q('start').title = T(lauf ? 'Neu starten (Strg+Enter)' : 'Ausführen (Strg+Enter)');
            s.q('stopp').disabled = !lauf;
            s.q('h-stopp').disabled = !lauf;
            s.q('h-start').textContent = lauf ? `↻ ${T('Neu starten')}` : `▶ ${T('Ausführen')}`;
            s.q('ziel-text').textContent = T(this._ziel(s) === 'mod' ? 'Test-Mod in AstrieOS' : this._ziel(s) === 'lua' ? 'Lua ohne API' : 'Nichts zum Ausführen');
        },

        _ziel(s) {
            if (s.projekt && s.manifest) return 'mod';
            if (s.aktiv?.sprache === 'lua' && !s.aktiv.binaer) return 'lua';
            return null;
        },

        _statusZeichnen(s, meldung = null) {
            const tab = s.aktiv;
            s.q('pfad').textContent = tab ? (tab.virtuell ? tab.name : [s.projekt?.name, ...(tab.pfad ? tab.pfad.split('/') : [tab.name])].filter(Boolean).join(' › ')) : (s.projekt?.name || '');
            const fehler = s.tabs.reduce((n, t) => n + t.diagnosen.filter(d => d.stufe === 'fehler').length, 0);
            const warn = s.tabs.reduce((n, t) => n + t.diagnosen.filter(d => d.stufe !== 'fehler').length, 0);
            const p = s.q('status-probleme');
            p.textContent = fehler || warn ? `${fehler ? `⨯ ${fehler}` : ''}${fehler && warn ? '  ' : ''}${warn ? `⚠ ${warn}` : ''}` : '✓';
            p.className = `Ac-status-knopf${fehler ? ' fehler' : warn ? ' warn' : ' ok'}`;
            s.q('probleme-zahl').textContent = fehler + warn ? String(fehler + warn) : '';
            const sp = tab?.sprache;
            const name = { lua: 'Lua 5.4', js: 'JavaScript', java: 'Java · TeaVM', cs: 'C# · .NET 10', cpp: 'C++ · WebAssembly', json: 'JSON', md: 'Markdown', text: 'Text' }[sp] || '';
            s.q('sprache').textContent = tab ? `${name}${API_SPRACHEN.includes(sp) ? ' · API 4' : ''}` : '';
            const status = s.q('speicher-status');
            if (meldung) {
                status.textContent = meldung;
                clearTimeout(s.statusTimer);
                s.statusTimer = setTimeout(() => this._statusZeichnen(s), 1600);
            } else status.textContent = tab && !tab.binaer ? T(tab.geaendert ? 'Ungespeichert' : 'Gespeichert') : tab?.binaer && !tab.virtuell ? T('Nur lesen') : '';
            this._kopfZeichnen(s);
        },

        _titel(s) {
            const header = window.WindowManager?.windows?.code?.header;
            const span = [...(header?.querySelectorAll('span') || [])].find(x => /^Astrie Code/.test(window.Sprache ? Sprache.roh(x) : x.textContent));
            if (!span) return;
            span.setAttribute('translate', 'no');
            span.textContent = window.Touch?.aktiv || !s.projekt ? 'Astrie Code' : `Astrie Code · ${s.projekt.name}`;
        },

        // ------------------------------------------------------------------ Unten (Ausführen, Probleme, Mod-Log)

        _untenZeigen(s, seite) {
            s.unten = seite;
            s.q('unten-tabs').querySelectorAll('[data-unten]').forEach(b => b.classList.toggle('an', b.dataset.unten === seite));
            s.app.querySelectorAll('[data-unten-seite]').forEach(x => { x.hidden = x.dataset.untenSeite !== seite; });
            s.q('unten-leeren').hidden = seite !== 'lauf';
            this._untenKlappen(s, false);
            if (seite === 'probleme') this._problemeZeichnen(s);
            if (seite === 'modlog') this._modLog(s);
            if (seite === 'dateien') this._baumZeichnen(s);
            s.q('unten').classList.toggle('terminal', seite === 'terminal');
            if (seite === 'terminal') this._terminal(s);
        },

        // ------------------------------------------------------------------ Terminal (die echte Konsole, unten eingebettet)

        async _terminal(s) {
            if (s.terminal) {
                const b = s.terminal.ks?.aktiv?.aktiv;
                if (b && !s.handy) b.ein.focus({ preventScroll: true });
                return s.terminal.bereit;
            }
            const halter = s.q('terminal');
            const ende = new AbortController();
            s.signal.addEventListener('abort', () => ende.abort(), { once: true });
            s.terminal = { ende, ks: null };
            s.terminal.bereit = (async () => {
                const rt = window.AstrieRuntime;
                const [vorlage] = await Promise.all([
                    rt.loadTemplate('/ui/Konsole.html', 'Konsole-ui'),
                    rt.loadStyle('/ui/Ui_css/Konsole.css'),
                    window.Konsole ? null : rt.loadScript('/JavaScript/Apps/Konsole.js')
                ]);
                halter.replaceChildren(vorlage);
                await window.Konsole.mount(halter, ende.signal, {
                    get cwd() { return s.projekt?.segs || null; },
                    leer: () => this._untenZeigen(s, 'lauf'),
                    titel: b => {
                        const name = b?.laeuft ? b.titel : FS().text(b?.sitzung.cwd || []).split('/').pop() || '~';
                        s.q('terminal-tab').textContent = `${T('Terminal')} · ${name}`;
                    }
                });
                s.terminal.ks = halter.querySelector('.Ks')?._konsole || null;
                return s.terminal.ks;
            })().catch(fehler => {
                s.terminal = null;
                halter.textContent = `${T('Terminal konnte nicht starten')}: ${fehler.message || fehler}`;
                return null;
            });
            return s.terminal.bereit;
        },

        /** Befehl im Terminal unten eintippen und abschicken (wie von Hand) */
        async imTerminal(s, befehl) {
            this._untenZeigen(s, 'terminal');
            const ks = await this._terminal(s);
            const b = ks?.aktiv?.aktiv;
            if (!b?.ein) return;
            if (b.laeuft) { window.Konsole.neuerBereich(ks, ks.aktiv, b); return this.imTerminal(s, befehl); }
            b.ein.value = befehl;
            b.ein.dispatchEvent(new Event('input'));
            b.ein.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            if (!s.handy) b.ein.focus({ preventScroll: true });
        },

        _untenKlappen(s, zu) {
            s.untenZu = zu;
            s.q('unten').classList.toggle('zu', zu);
            s.q('unten-klappen').textContent = zu ? '▴' : '▾';
        },

        /** Zeile in „Ausführen“: Text mit klickbaren Stellen wie main.lua:12 */
        _ausgabe(s, text, stufe = '') {
            const box = s.q('lauf');
            const unten = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
            const z = el('div', `Ac-z${stufe ? ` ${stufe}` : ''}`);
            this._mitOrten(z, String(text));
            box.append(z);
            s.ausgabe++;
            while (s.ausgabe > MAX_AUSGABE) { box.firstChild?.remove(); s.ausgabe--; }
            if (unten) box.scrollTop = box.scrollHeight;
        },

        _mitOrten(ziel, text) {
            const re = /([\w./-]+\.(?:lua|js|json|java|cs|cpp|hpp)):(\d+)(?::(\d+))?/g;
            let pos = 0;
            let m;
            while ((m = re.exec(text))) {
                if (m.index > pos) ziel.append(text.slice(pos, m.index));
                const a = el('a', 'Ac-ort', m[0]);
                a.dataset.datei = m[1].replace(/^mod:\/\/[^/]+\//, '');
                a.dataset.zeile = m[2];
                ziel.append(a);
                pos = re.lastIndex;
            }
            if (pos < text.length) ziel.append(text.slice(pos));
        },

        async _ortKlick(s, event) {
            const a = event.target.closest('.Ac-ort');
            if (!a || !s.projekt) return;
            const alle = await FS().alle();
            const { dateien } = Dateien.unter(alle, s.projekt.id);
            const name = a.dataset.datei;
            const d = dateien.find(x => x.pfad === name) || dateien.find(x => x.pfad.endsWith(`/${name}`) || x.e.name === name.split('/').pop());
            if (!d) return;
            const tab = await this.dateiOeffnen(s, d.e);
            tab?.editor.springen(Number(a.dataset.zeile) || 1, 1);
        },

        _problemeZeichnen(s) {
            const box = s.q('probleme');
            const zeilen = [];
            s.tabs.forEach(tab => tab.diagnosen.forEach(d => {
                const z = knopf(`Ac-problem ${d.stufe === 'fehler' ? 'fehler' : 'warn'}`);
                z.append(el('i', '', d.stufe === 'fehler' ? '⨯' : '⚠'), el('span', '', d.text), el('small', '', `${tab.pfad || tab.name}${d.zeile ? `:${d.zeile}` : ''}`));
                z.addEventListener('click', () => {
                    this.tabWaehlen(s, tab);
                    if (d.zeile) tab.editor.springen(d.zeile, (d.von ?? 0) + 1);
                    if (s.handy) this._untenKlappen(s, true);
                });
                zeilen.push(z);
            }));
            box.replaceChildren(...(zeilen.length ? zeilen : [el('div', 'Ac-leer', T('Keine Probleme in den offenen Dateien.'))]));
        },

        _modLog(s) {
            const box = s.q('modlog');
            const mods = window.AstrieMods?.liste?.() || [];
            const zeilen = [];
            mods.forEach(m => (m.logs || []).forEach(l => zeilen.push({ ...l, id: m.id })));
            zeilen.sort((a, b) => a.zeit - b.zeit);
            const unten = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
            box.replaceChildren(...(zeilen.length ? zeilen.slice(-400).map(l => {
                const z = el('div', `Ac-z ${l.stufe === 'fehler' ? 'fehler' : l.stufe === 'warn' ? 'warn' : ''}`);
                z.append(el('span', 'Ac-leise', `${zeitText(l.zeit)}  `), el('span', 'Ac-akzent', `${l.id}  `));
                this._mitOrten(z, l.text);
                return z;
            }) : [el('div', 'Ac-leer', T('Noch keine Meldungen von Mods.'))]));
            if (unten) box.scrollTop = box.scrollHeight;
        },

        // ------------------------------------------------------------------ Ausführen

        async ausfuehren(s, { hotReload = false } = {}) {
            if (!hotReload) await this.alleSpeichern(s);
            const ziel = this._ziel(s);
            if (!hotReload) this._untenZeigen(s, 'lauf');
            if (ziel === 'mod') return this._modStarten(s, hotReload);
            if (ziel === 'lua') return this._luaStarten(s);
            this._ausgabe(s, T(s.aktiv?.sprache === 'js' ? 'JavaScript läuft hier nur als Mod: Lege ein Projekt mit mod.json an (Neues Projekt).' : 'Nichts zum Ausführen. Öffne ein Projekt mit mod.json oder eine .lua-Datei.'), 'warn');
            return undefined;
        },

        async _modStarten(s, hotReload) {
            const mods = window.AstrieMods;
            if (!mods?._paketSpeichern) { this._ausgabe(s, T('Das Mod-Framework ist nicht geladen.'), 'fehler'); return; }
            const t0 = performance.now();
            try {
                await mods.init();
                const alle = await FS().alle();
                const { dateien: liste } = Dateien.unter(alle, s.projekt.id);
                const dateien = {};
                liste.forEach(d => { if (!IGNORIEREN.test(d.pfad) && d.e.blob) dateien[d.pfad] = d.e.blob; });
                if (!dateien['mod.json']) throw new Error(T('Im Projekt fehlt die Datei mod.json.'));
                let roh;
                try { roh = JSON.parse(await dateien['mod.json'].text()); } catch (fehler) { throw new Error(`mod.json: ${fehler.message}`); }
                mods._pruefeManifest(roh, dateien); // Fehler genau wie beim echten Installieren
                const devId = `${String(roh.id).toLowerCase().slice(0, 59)}-dev`;
                const manifest = mods._pruefeManifest({ ...roh, id: devId, name: `${roh.name} (Astrie Code)`.slice(0, 60) }, dateien);
                if (s.lauf?.art === 'lua') this._stoppen(s, true);
                if (!hotReload) {
                    s.q('lauf').replaceChildren();
                    s.ausgabe = 0;
                    this._ausgabe(s, `▶ ${roh.name} · ${MOD_SPRACHE[manifest.sprache] || manifest.sprache} · ${manifest.einstieg} · ${Object.keys(dateien).length} ${T('Dateien')}`, 'kopf');
                } else this._ausgabe(s, `↻ ${T('Hot-Reload')} · ${zeitText(Date.now())}`, 'kopf');
                if (s.lauf?.modId && s.lauf.modId !== manifest.id) await mods.entfernen(s.lauf.modId);
                clearInterval(s.lauf?.timer);
                await mods._paketSpeichern(manifest, dateien);
                mods._renderAlle?.();
                s.lauf = { art: 'mod', modId: manifest.id, t0, gemeldet: false, letztes: null, timer: 0, name: roh.name };
                s.lauf.timer = setInterval(() => this._modBeobachten(s), 250);
                this._modBeobachten(s);
            } catch (fehler) {
                this._ausgabe(s, `⨯ ${fehler.message || fehler}`, 'fehler');
                if (!hotReload) await this._stoppen(s, true);
            }
            this._laufZeichnen(s);
        },

        _modBeobachten(s) {
            const lauf = s.lauf;
            if (!lauf || lauf.art !== 'mod') return;
            const eintrag = window.AstrieMods?.mods?.get(lauf.modId);
            if (!eintrag) { this._ausgabe(s, T('Die Test-Mod wurde beendet.'), 'leise'); this._stoppen(s, true); return; }
            const logs = eintrag.logs || [];
            let ab = lauf.letztes ? logs.indexOf(lauf.letztes) + 1 : 0;
            if (lauf.letztes && ab === 0) ab = 0;
            logs.slice(ab).forEach(l => this._ausgabe(s, l.text, l.stufe === 'fehler' ? 'fehler' : l.stufe === 'warn' ? 'warn' : ''));
            if (logs.length) lauf.letztes = logs[logs.length - 1];
            if (eintrag.zustand === 'laeuft' && !lauf.gemeldet) {
                lauf.gemeldet = true;
                this._ausgabe(s, `✓ ${T('läuft in AstrieOS')} · ${Math.round(performance.now() - lauf.t0)} ms`, 'ok');
            }
            if (lauf.zustand !== eintrag.zustand) {
                lauf.zustand = eintrag.zustand;
                const status = String(eintrag.status || '');
                // steht meist schon als Log-Zeile da („Start fehlgeschlagen: …“) – nicht doppelt zeigen
                const schonImLog = status && logs.some(l => l.text === status);
                if (eintrag.zustand === 'fehler' && !schonImLog) this._ausgabe(s, `⨯ ${status || T('Fehler')}`, 'fehler');
                else if ((eintrag.zustand === 'wartet' || eintrag.zustand === 'aus') && !schonImLog && !/^Startet/i.test(status)) this._ausgabe(s, `… ${status || eintrag.zustand}`, 'warn');
                this._laufZeichnen(s);
            }
        },

        _laufZeichnen(s) {
            const punkt = s.q('lauf-punkt');
            const z = s.lauf ? (s.lauf.art === 'lua' ? 'laeuft' : window.AstrieMods?.mods?.get(s.lauf.modId)?.zustand) : '';
            punkt.className = `Ac-lauf-punkt ${z === 'laeuft' ? 'laeuft' : z === 'fehler' ? 'fehler' : s.lauf ? 'wartet' : ''}`;
            s.q('lauf-titel').textContent = s.lauf ? (s.lauf.name || T('Ausführen')) : T('Ausführen');
            this._kopfZeichnen(s);
        },

        async _luaStarten(s) {
            const tab = s.aktiv;
            if (s.lauf) await this._stoppen(s, true);
            s.q('lauf').replaceChildren();
            s.ausgabe = 0;
            this._ausgabe(s, `▶ lua ${tab.name} · ${T('Lua 5.4 ohne Astrie-API')}`, 'kopf');
            const worker = new Worker('/JavaScript/Apps/Konsole_lua.js');
            const t0 = performance.now();
            s.lauf = { art: 'lua', worker, name: tab.name };
            this._laufZeichnen(s);
            worker.onmessage = event => {
                const d = event.data || {};
                if (s.lauf?.worker !== worker) return;
                if (d.art === 'bereit') worker.postMessage({ id: 1, code: tab.editor.text, name: tab.name });
                else if (d.art === 'aus') this._ausgabe(s, d.text);
                else if (d.art === 'fertig') {
                    if (d.fehler) this._ausgabe(s, `⨯ ${d.fehler}`, 'fehler');
                    else this._ausgabe(s, `✓ ${T('fertig')} · ${Math.round(performance.now() - t0)} ms`, 'ok');
                    this._stoppen(s, true);
                }
            };
            worker.onerror = event => {
                this._ausgabe(s, `⨯ ${event.message || T('Lua konnte nicht starten')}`, 'fehler');
                this._stoppen(s, true);
            };
        },

        async _stoppen(s, still = false) {
            const lauf = s.lauf;
            if (!lauf) return;
            s.lauf = null;
            clearTimeout(s.hotReload);
            clearInterval(lauf.timer);
            if (lauf.art === 'lua') {
                lauf.worker.terminate();
                if (!still) this._ausgabe(s, `■ ${T('gestoppt')}`, 'leise');
            } else if (lauf.art === 'mod') {
                try { await window.AstrieMods?.entfernen?.(lauf.modId); } catch { /* schon weg */ }
                if (!still) this._ausgabe(s, `■ ${T('Test-Mod gestoppt')}`, 'leise');
            }
            if (s.app.isConnected) this._laufZeichnen(s);
        },

        /** Test-Mods von einem früheren Fenster (Absturz, Neuladen) aufräumen */
        async _altlastenWeg(s) {
            const mods = window.AstrieMods;
            if (!mods?.init) return;
            try {
                await mods.init();
                const laeuft = new Set([...document.querySelectorAll('.Ac')].map(a => a._code?.lauf?.modId).filter(Boolean));
                if (window.AstrieCodeNativ?.s?.lauf?.modId) laeuft.add(window.AstrieCodeNativ.s.lauf.modId);
                [...mods.mods.entries()]
                    .filter(([id, e]) => /-dev$/.test(id) && /\(Astrie Code\)$/.test(e.paket?.manifest?.name || '') && !laeuft.has(id))
                    .forEach(([id]) => mods.entfernen(id));
            } catch { /* Mods nicht da */ }
        },

        _zielErklaeren(s) {
            const z = this._ziel(s);
            this.menue(s, s.q('ziel'), [
                { text: 'Test-Mod in AstrieOS', info: 'Projekt mit mod.json · läuft als „…-dev“, Speichern lädt neu', an: z === 'mod', aus: z !== 'mod' },
                { text: 'Lua ohne API', info: 'Einzelne .lua-Datei ohne Projekt, wie lua in der Konsole', an: z === 'lua', aus: z !== 'lua' },
                '-',
                { text: 'In AstrieOS installieren', glyphe: '⬇', aus: !s.manifest, los: () => this.installieren(s) }
            ]);
        },

        // ------------------------------------------------------------------ Installieren & Teilen

        async _paketBlob(s) {
            if (!window.ModwerkstattBloecke) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Modwerkstatt_bloecke.js');
            const alle = await FS().alle();
            const { dateien } = Dateien.unter(alle, s.projekt.id);
            const inhalt = {};
            for (const d of dateien) {
                if (IGNORIEREN.test(d.pfad) || !d.e.blob) continue;
                inhalt[d.pfad] = new Uint8Array(await d.e.blob.arrayBuffer());
            }
            if (!inhalt['mod.json']) throw new Error(T('Im Projekt fehlt die Datei mod.json.'));
            return window.ModwerkstattBloecke.zip(inhalt);
        },

        async installieren(s) {
            if (!s.projekt) return;
            try {
                await this.alleSpeichern(s);
                const blob = await this._paketBlob(s);
                const datei = new File([blob], `${slug(s.projekt.name)}.astriemod`, { type: 'application/zip' });
                const id = await window.AstrieMods.installieren(datei, { quelle: null });
                if (id) melden('Mod installiert', `${s.manifest?.name || s.projekt.name} läuft jetzt – an- und ausschalten im Mod Loader.`, 'erfolg');
            } catch (fehler) {
                melden('Nicht installiert', fehler.message || String(fehler), 'fehler');
            }
        },

        async exportieren(s) {
            if (!s.projekt) return;
            try {
                await this.alleSpeichern(s);
                const url = URL.createObjectURL(await this._paketBlob(s));
                const a = el('a');
                a.href = url;
                a.download = `${slug(s.projekt.name)}.astriemod`;
                document.body.append(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
            } catch (fehler) {
                melden('Nicht exportiert', fehler.message || String(fehler), 'fehler');
            }
        },

        /** Terminal unten öffnen, im Projekt- oder angeklickten Ordner */
        async inKonsole(s, ordnerId = null) {
            let segs = s.projekt?.segs || [];
            if (ordnerId) segs = (await this._ordnerSegs(s, ordnerId)).segs;
            const ks = await this._terminal(s);
            const b = ks?.aktiv?.aktiv;
            const hier = b && FS().text(b.sitzung.cwd) === FS().text(segs);
            if (!segs.length || hier) return this._untenZeigen(s, 'terminal');
            const pfad = FS().text(segs).replace(/([\s'"\\|;&>$*?])/g, '\\$1');
            return this.imTerminal(s, `cd ${pfad}`);
        },

        // ------------------------------------------------------------------ Java/C#/C++: selbst bauen

        /** Projekt + Gradle/.csproj/bauen.sh als ZIP – entpacken, auf dem PC bauen, fertig */
        async bauProjektExport(s) {
            const sprache = s.manifest?.sprache;
            const satz = BAUSATZ[sprache];
            if (!s.projekt || !satz) return;
            try {
                await this.alleSpeichern(s);
                if (!window.ModwerkstattBloecke) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Modwerkstatt_bloecke.js');
                const name = slug(s.projekt.name) || 'meine-mod';
                const { dateien } = Dateien.unter(await FS().alle(), s.projekt.id);
                const inhalt = {};
                for (const d of dateien) {
                    if (IGNORIEREN.test(d.pfad) || !d.e.blob) continue;
                    inhalt[d.pfad] = new Uint8Array(await d.e.blob.arrayBuffer());
                }
                const laden = async pfad => {
                    const antwort = await fetch(satz.basis + pfad);
                    if (!antwort.ok) throw new Error(`${pfad}: ${antwort.status}`);
                    return new Uint8Array(await antwort.arrayBuffer());
                };
                const text = u8 => new TextDecoder().decode(u8);
                for (const pfad of [...satz.dateien, ...satz.sdk]) {
                    if (satz.sdk.includes(pfad) && inhalt[pfad]) continue; // SDK im Projekt bleibt, wie es ist
                    inhalt[pfad] = await laden(pfad);
                }
                if (sprache === 'java') {
                    const haupt = this._javaHauptklasse(inhalt);
                    inhalt['build.gradle.kts'] = text(inhalt['build.gradle.kts']).replace(/mainClass = "[^"]*"/, `mainClass = "${haupt}"`);
                    inhalt['settings.gradle.kts'] = text(inhalt['settings.gradle.kts']).replace(/rootProject\.name = "[^"]*"/, `rootProject.name = "${name}"`);
                } else if (sprache === 'cs') {
                    const assembly = String(s.manifest.einstieg || 'Mod.dll').replace(/\.dll$/i, '');
                    let csproj = text(inhalt['HalloCs.csproj'])
                        .replace(/<AssemblyName>[^<]*</, `<AssemblyName>${assembly}<`)
                        .replace(/<ModPaketName>[^<]*</, `<ModPaketName>${name}<`);
                    // Quellen liegen schon in src/ – im Paket nicht als src/src/ ablegen
                    if (Object.keys(inhalt).filter(p => /\.cs$/i.test(p)).every(p => p.startsWith('src/'))) csproj = csproj.replace(`'$(ModStaging)src/%(RecursiveDir)`, `'$(ModStaging)%(RecursiveDir)`);
                    delete inhalt['HalloCs.csproj'];
                    inhalt[`${assembly}.csproj`] = csproj;
                } else {
                    // Paket heißt wie das Projekt, egal in welchen Ordner das ZIP entpackt wird
                    inhalt['bauen.sh'] = text(inhalt['bauen.sh']).replace('$(basename "$PWD")', () => name);
                }
                inhalt['.gitignore'] ||= satz.gitignore;
                const ergebnis = satz.ergebnis.replace('{1}', name);
                inhalt['BAUEN.md'] = [
                    `# ${s.manifest.name || s.projekt.name}`,
                    '',
                    T('Exportiert aus Astrie Code. Zum Bauen brauchst du {1} auf dem PC.', satz.braucht),
                    '',
                    '```sh',
                    satz.befehl,
                    '```',
                    '',
                    `- \`${s.manifest.einstieg}\`: ${T('die gebaute Mod – in Astrie Code mit „Gebaute Datei einlesen“ zurückholen')}`,
                    `- \`${ergebnis}\`: ${T('fertiges Paket – in AstrieOS unter Mod Loader → Mod installieren')}`,
                    '',
                    T('Bearbeiten geht in jeder IDE (IntelliJ IDEA, Rider, VS Code …) oder weiter in Astrie Code.')
                ].join('\n') + '\n';
                const url = URL.createObjectURL(window.ModwerkstattBloecke.zip(inhalt));
                const a = el('a');
                a.href = url;
                a.download = `${name}-${sprache}.zip`;
                document.body.append(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
                this._ausgabe(s, `⇪ ${a.download} · ${T('entpacken und bauen mit')} ${satz.befehl}`, 'kopf');
                this._untenZeigen(s, 'lauf');
            } catch (fehler) {
                melden('Nicht exportiert', fehler.message || String(fehler), 'fehler');
            }
        },

        /** Klasse mit main() finden (ohne das SDK in astrie/) → „paket.Klasse“ */
        _javaHauptklasse(inhalt) {
            const dec = new TextDecoder();
            for (const [pfad, u8] of Object.entries(inhalt)) {
                if (!/\.java$/i.test(pfad) || /\/astrie\/[^/]+$/.test(pfad)) continue;
                const code = dec.decode(u8);
                if (!/static\s+void\s+main\s*\(/.test(code)) continue;
                const paket = code.match(/^\s*package\s+([\w.]+)\s*;/m)?.[1];
                const klasse = pfad.split('/').pop().replace(/\.java$/i, '');
                return paket ? `${paket}.${klasse}` : klasse;
            }
            return 'hallo.HalloJava';
        },

        /** Die auf dem PC gebaute mod.js / .dll / .wasm (oder das ganze Paket-ZIP) zurück ins Projekt holen */
        gebautEinlesen(s) {
            const einstieg = s.manifest?.einstieg;
            if (!s.projekt || !einstieg) return;
            const wahl = el('input');
            wahl.type = 'file';
            wahl.accept = `.${einstieg.split('.').pop()},.zip,.astriemod`;
            wahl.addEventListener('change', () => { if (wahl.files?.[0]) this._gebautUebernehmen(s, wahl.files[0]); }, { once: true });
            wahl.click();
        },

        async _gebautUebernehmen(s, datei) {
            const einstieg = s.manifest?.einstieg;
            if (!s.projekt || !einstieg) return;
            try {
                let blob = datei;
                if (/\.(zip|astriemod)$/i.test(datei.name)) {
                    const eintraege = await window.AstrieMods._zipLesen(datei);
                    const treffer = eintraege.find(e => e.name === einstieg) || eintraege.find(e => e.name.split('/').pop() === einstieg);
                    if (!treffer) throw new Error(T('Im ZIP fehlt {1}.', einstieg));
                    blob = treffer.blob;
                }
                await Dateien.pfad(await FS().alle(), s.projekt.id, einstieg, blob);
                await FS().geaendert();
                await this._baumZeichnen(s);
                const tab = s.tabs.find(t => t.pfad === einstieg);
                if (tab) this.tabSchliessen(s, tab, true);
                this._ausgabe(s, `⤓ ${einstieg} · ${Math.round(blob.size / 1024)} KB · ${T('eingelesen')}`, 'kopf');
                this._untenZeigen(s, 'lauf');
                if (s.lauf) this.ausfuehren(s, { hotReload: true });
            } catch (fehler) {
                melden('Nicht eingelesen', fehler.message || String(fehler), 'fehler');
            }
        },

        async apiHilfe(s) {
            try {
                const antwort = await fetch(API_DOKU);
                if (!antwort.ok) throw new Error(String(antwort.status));
                this.virtuellerTab(s, 'Astrie API 4', await antwort.text(), 'md');
            } catch (fehler) {
                melden('API-Hilfe nicht geladen', fehler.message || String(fehler), 'fehler');
            }
        },

        _mehrMenue(s) {
            const p = Boolean(s.projekt);
            this.menue(s, s.q('mehr'), [
                { text: 'Neue Datei …', glyphe: '＋', aus: !p, los: () => this.neueDatei(s) },
                { text: 'Neuer Ordner …', glyphe: '▰', aus: !p, los: () => this.neuerOrdner(s) },
                { text: 'Alles speichern', info: 'Strg+S', glyphe: '⤓', los: () => this.alleSpeichern(s, true) },
                '-',
                { text: 'In AstrieOS installieren', glyphe: '⬇', aus: !s.manifest, los: () => this.installieren(s) },
                { text: 'Als .astriemod exportieren', glyphe: '⇪', aus: !s.manifest, los: () => this.exportieren(s) },
                ...(BAUSATZ[s.manifest?.sprache] ? [
                    { text: 'Als Bau-Projekt exportieren (ZIP)', info: BAUSATZ[s.manifest.sprache].braucht, glyphe: '⇪', los: () => this.bauProjektExport(s) },
                    { text: 'Gebaute Datei einlesen …', info: s.manifest.einstieg, glyphe: '⤓', los: () => this.gebautEinlesen(s) }
                ] : []),
                '-',
                { text: 'Suchen und Ersetzen', info: 'Strg+F', glyphe: '⌕', aus: !s.aktiv, los: () => this._findenAuf(s, true) },
                { text: 'Im Projekt suchen', info: 'Strg+Umschalt+F', glyphe: '⌕', aus: !p, los: () => this.palette(s, 'text') },
                { text: 'API-Hilfe', glyphe: '★', los: () => this.apiHilfe(s) },
                { text: 'Terminal', glyphe: '›_', los: () => this.inKonsole(s) },
                '-',
                { text: `${T('Schrift größer')} (${s.schrift + 1} px)`, glyphe: 'A+', bleibt: true, los: () => this.schriftAendern(s, 1) },
                { text: `${T('Schrift kleiner')} (${s.schrift - 1} px)`, glyphe: 'A−', bleibt: true, los: () => this.schriftAendern(s, -1) }
            ]);
        },

        // ------------------------------------------------------------------ Prüfen (Probleme + Hinweise)

        _pruefenPlanen(s, tab, ms) {
            clearTimeout(tab.pruefTimer);
            tab.pruefTimer = setTimeout(() => this._pruefen(s, tab), ms);
        },

        _luaSyntax(s, code, name) {
            if (!s.pruefer) {
                s.pruefer = new Worker('/JavaScript/Apps/Konsole_lua.js');
                s.pruefer.onmessage = event => {
                    const d = event.data || {};
                    if (d.art !== 'pruefung') return;
                    s.prueferWartet.get(d.id)?.(d.fehler || null);
                    s.prueferWartet.delete(d.id);
                };
                s.pruefer.onerror = () => { s.prueferWartet.forEach(f => f(null)); s.prueferWartet.clear(); };
            }
            const id = s.prueferNr++;
            return new Promise(fertig => {
                s.prueferWartet.set(id, fertig);
                s.pruefer.postMessage({ id, pruefen: code, name });
                setTimeout(() => { if (s.prueferWartet.has(id)) { s.prueferWartet.delete(id); fertig(null); } }, 8000);
            });
        },

        async _pruefen(s, tab) {
            if (!tab.editor || tab.binaer || !s.tabs.includes(tab)) return;
            const text = tab.editor.text;
            const d = [];
            const h = [];
            const ort = zeilenIndex(text);
            const sprache = tab.sprache;

            if (sprache === 'lua') {
                const fehler = await this._luaSyntax(s, text, tab.name);
                if (fehler) {
                    const m = String(fehler).match(/:(\d+):\s*([\s\S]*)$/);
                    d.push({ zeile: m ? Number(m[1]) : 1, stufe: 'fehler', text: (m ? m[2] : String(fehler)).trim() });
                }
                // unbenutzte locals (ohne Kommentare und Strings gezählt)
                const nurCode = Ed().tokens(text, 'lua').map(([typ, t]) => (typ === 'kom' || typ === 'str' ? t.replace(/[^\n]/g, ' ') : t)).join('');
                const re = /\blocal\s+(function\s+)?([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)/g;
                let m;
                while ((m = re.exec(nurCode))) {
                    let pos = m.index + m[0].length - m[2].length;
                    m[2].split(',').forEach(teil => {
                        const name = teil.trim();
                        const start = pos + teil.indexOf(name);
                        pos += teil.length + 1;
                        if (!name || name === '_' || name.startsWith('_')) return;
                        const anzahl = (nurCode.match(new RegExp(`(?<![\\w.:])${name}\\b`, 'g')) || []).length;
                        if (anzahl <= 1) {
                            const o = ort(start);
                            d.push({ zeile: o.zeile, von: o.spalte, bis: o.spalte + name.length, stufe: 'warn', text: T(`„${name}“ wird nicht benutzt`) });
                            h.push({ zeile: o.zeile, text: `⚠ ${T('unbenutzt')}`, art: 'warn' });
                        }
                    });
                }
            } else if (sprache === 'js') {
                try {
                    // nur übersetzen, nie ausführen – so wie der Mod-Worker die Datei lädt
                    // eslint-disable-next-line no-new-func
                    new Function('astrie', `"use strict";\n${text}`);
                } catch (fehler) {
                    if (fehler instanceof SyntaxError) {
                        const zeile = Number(fehler.lineNumber) > 3 ? Number(fehler.lineNumber) - 3 : null;
                        d.push({ zeile, stufe: 'fehler', text: fehler.message });
                    }
                }
            } else if (sprache === 'json') {
                let roh = null;
                try {
                    roh = JSON.parse(text);
                } catch (fehler) {
                    const msg = String(fehler.message);
                    let zeile = null;
                    const lz = msg.match(/line (\d+)/i);
                    const pz = msg.match(/position (\d+)/i);
                    if (lz) zeile = Number(lz[1]);
                    else if (pz) zeile = ort(Number(pz[1])).zeile;
                    d.push({ zeile, stufe: 'fehler', text: msg.replace(/^JSON\.parse:\s*/, '') });
                }
                if (roh && tab.pfad === 'mod.json' && s.projekt) {
                    try {
                        const alle = await FS().alle();
                        const dateien = Object.fromEntries(Dateien.unter(alle, s.projekt.id).dateien.map(x => [x.pfad, x.e.blob || new Blob([])]));
                        await window.AstrieMods?.init?.();
                        window.AstrieMods?._pruefeManifest?.(roh, dateien);
                    } catch (fehler) {
                        const msg = String(fehler.message || fehler).replace(/^mod\.json:\s*/, '');
                        const feld = msg.match(/„([a-z]+)“/);
                        let zeile = 1;
                        if (feld) {
                            const i = text.indexOf(`"${feld[1]}"`);
                            if (i >= 0) zeile = ort(i).zeile;
                        }
                        d.push({ zeile, stufe: 'fehler', text: msg });
                    }
                }
            }

            // Astrie-API: fehlende Erlaubnisse, Hinweise am Zeilenende
            if (API_SPRACHEN.includes(sprache)) {
                const nurCode = Ed().tokens(text, sprache).map(([typ, t]) => (typ === 'kom' ? t.replace(/[^\n]/g, ' ') : t)).join('');
                const erlaubt = new Set(Array.isArray(s.manifest?.erlaubnisse) ? s.manifest.erlaubnisse : []);
                const imProjekt = Boolean(s.projekt && s.manifest && tab.pfad);
                const gemeldet = new Set();
                API.filter(a => a[3] && a[1] === 'fn').forEach(([pfad, , , erlaubnis]) => {
                    if (!imProjekt || erlaubt.has(erlaubnis)) return;
                    const re = new RegExp(`\\b[aA]strie(?:\\.|::)${pfad.split('.').map(t => `[${t[0].toLowerCase()}${t[0].toUpperCase()}]${t.slice(1)}`).join('(?:\\.|::)')}\\b`, 'g');
                    let m;
                    while ((m = re.exec(nurCode))) {
                        const o = ort(m.index);
                        d.push({ zeile: o.zeile, von: o.spalte, bis: o.spalte + m[0].length, stufe: 'warn', text: T(`Braucht die Erlaubnis „${erlaubnis}“ in mod.json`) });
                        gemeldet.add(erlaubnis);
                    }
                });
                const evRe = /\b[oO]n\s*\(\s*(['"])([\w.]+)\1/g;
                let m;
                while ((m = evRe.exec(nurCode))) {
                    const name = m[2];
                    const o = ort(m.index);
                    if (name in FELDER) {
                        if (FELDER[name]) h.push({ zeile: o.zeile, text: `${name}: ${FELDER[name]}` });
                        const erl = EREIGNIS_ERLAUBNIS[name];
                        if (erl && imProjekt && !erlaubt.has(erl)) d.push({ zeile: o.zeile, von: o.spalte, bis: o.spalte + m[0].length, stufe: 'warn', text: T(`Braucht die Erlaubnis „${erl}“ in mod.json`) });
                    } else if (/^[a-z]/.test(name)) {
                        d.push({ zeile: o.zeile, von: o.spalte + m[0].indexOf(name), bis: o.spalte + m[0].indexOf(name) + name.length, stufe: 'warn', text: T(`Unbekanntes Ereignis „${name}“`) });
                    }
                }
                const zeitRe = /\b[aA]strie(?:\.|::)(?:nach|alle|warten|Nach|Alle|Warten)\s*\(\s*(\d+)/g;
                while ((m = zeitRe.exec(nurCode))) {
                    const ms = Number(m[1]);
                    if (ms >= 1000) h.push({ zeile: ort(m.index).zeile, text: `= ${(ms / 1000).toLocaleString(window.Sprache?.aktuell?.() || undefined, { maximumFractionDigits: 2 })} s` });
                }
                const msRe = /\b[aA]strie(?:\.|::)[uU]ntertitel(?:\.|::)[zZ]eigen\s*\([^,\n]*,\s*(\d+)/g;
                while ((m = msRe.exec(nurCode))) {
                    const ms = Number(m[1]);
                    if (ms >= 1000) h.push({ zeile: ort(m.index).zeile, text: `= ${(ms / 1000).toLocaleString(window.Sprache?.aktuell?.() || undefined, { maximumFractionDigits: 2 })} s` });
                }
            }

            if (!s.tabs.includes(tab) || tab.editor.text !== text) return; // inzwischen weitergetippt
            tab.diagnosen = d;
            tab.editor.diagnosen(d.filter(x => x.zeile));
            tab.editor.hinweise(h);
            this._tabsZeichnen(s);
            this._statusZeichnen(s);
            if (s.unten === 'probleme') this._problemeZeichnen(s);
            this._baumMarkierenProbleme(s);
        },

        _baumMarkierenProbleme(s) {
            const ziel = s.handy ? s.q('handy-dateien') : s.q('baum-liste');
            ziel.querySelectorAll('.Ac-b:not(.ordner)').forEach(z => {
                const tab = s.tabs.find(t => t.e?.id === z.dataset.id);
                z.classList.toggle('fehler', Boolean(tab?.diagnosen.some(d => d.stufe === 'fehler')));
                z.classList.toggle('warn', Boolean(tab?.diagnosen.length) && !tab.diagnosen.some(d => d.stufe === 'fehler'));
            });
        },

        // ------------------------------------------------------------------ Vorschläge

        _vorschlaege(s, { sprache, zeileVor, text, pos }) {
            const markieren = liste => { liste.kontext = true; return liste; };
            if (sprache === 'json') {
                const davor = text.slice(0, pos);
                if (/"sprache"\s*:\s*"[\w]*$/.test(davor)) return markieren(Object.entries(MOD_SPRACHE).map(([w, n]) => ({ label: w, art: 'wert', info: n })));
                const e = davor.lastIndexOf('"erlaubnisse"');
                if (e >= 0 && davor.lastIndexOf(']') < e && /"[\w]*$/.test(davor)) {
                    const erl = window.AstrieMods?.ERLAUBNISSE || {};
                    return markieren(Object.entries(erl).map(([w, x]) => ({ label: w, art: 'wert', info: x.name })));
                }
                if (/^\s*"[\w]*$/.test(zeileVor + (davor.match(/[\w]*$/)?.[0] || '')) || /^\s*"$/.test(zeileVor)) {
                    return markieren(MANIFEST_FELDER.map(f => ({ label: f, art: 'eig', info: 'mod.json' })));
                }
                return [];
            }
            if (!API_SPRACHEN.includes(sprache)) return [];
            if (/\b[oO]n\s*\(\s*['"]$/.test(zeileVor)) {
                return markieren(Object.entries(FELDER).map(([name, felder]) => ({ label: name, art: 'ev', info: felder })));
            }
            const api = zeileVor.match(sprache === 'cpp' ? /\b(astrie)((?:::\w+)*)::$/ : /\b([aA]strie)((?:\.\w+)*)\.$/);
            const trenner = sprache === 'cpp' ? '::' : '.';
            if (api) {
                const eltern = api[2].replaceAll('::', '.').slice(1).toLowerCase();
                return markieren(API.filter(([pfad]) => pfad.split('.').slice(0, -1).join('.') === eltern).map(([pfad, art, info]) => {
                    const name = apiName(pfad, sprache, art).split(trenner).pop();
                    return { label: name, art, info, einsetzen: art === 'ns' ? `${name}${trenner}` : undefined };
                }));
            }
            const woerter = new Set();
            const re = /[A-Za-z_][\w]{2,}/g;
            let m;
            const stueck = text.length > 200_000 ? text.slice(0, 200_000) : text;
            while ((m = re.exec(stueck)) && woerter.size < 1500) woerter.add(m[0]);
            if (/[.:]$/.test(zeileVor)) return [...woerter].map(w => ({ label: w, art: 'wort' }));
            const kw = [...(Ed().DEF[sprache]?.kw || [])].map(w => ({ label: w, art: 'kw' }));
            const astrie = { label: sprache === 'java' || sprache === 'cs' ? 'Astrie' : 'astrie', art: 'ns', info: 'Astrie API 4', einsetzen: `${sprache === 'java' || sprache === 'cs' ? 'Astrie' : 'astrie'}${trenner}` };
            const extra = sprache === 'lua' ? ['print', 'pairs', 'ipairs', 'tostring', 'tonumber', 'require', 'pcall', 'math', 'string', 'table', 'type', 'select', 'error', 'assert'].map(w => ({ label: w, art: 'fn' })) : [];
            return [astrie, ...kw, ...extra, ...[...woerter].map(w => ({ label: w, art: 'wort' }))];
        },

        // ------------------------------------------------------------------ Überall suchen (Umschalt zweimal)

        aktionen(s) {
            const p = Boolean(s.projekt);
            return [
                { text: 'Ausführen', info: 'Strg+Enter', los: () => this.ausfuehren(s), aus: !this._ziel(s) },
                { text: 'Stoppen', los: () => this._stoppen(s), aus: !s.lauf },
                { text: 'Neue Datei', los: () => this.neueDatei(s), aus: !p },
                { text: 'Neuer Ordner', los: () => this.neuerOrdner(s), aus: !p },
                { text: 'Neues Projekt', los: () => this.neuesProjekt(s) },
                { text: 'Projekt öffnen', los: () => this._projektMenue(s) },
                { text: 'Beispiel: Sternregen', los: () => this.beispiel(s) },
                { text: 'Alles speichern', info: 'Strg+S', los: () => this.alleSpeichern(s, true) },
                { text: 'Suchen und Ersetzen', info: 'Strg+F', los: () => this._findenAuf(s, true), aus: !s.aktiv },
                { text: 'In AstrieOS installieren', los: () => this.installieren(s), aus: !s.manifest },
                { text: 'Als .astriemod exportieren', los: () => this.exportieren(s), aus: !s.manifest },
                { text: 'Als Bau-Projekt exportieren (ZIP)', los: () => this.bauProjektExport(s), aus: !BAUSATZ[s.manifest?.sprache] },
                { text: 'Gebaute Datei einlesen …', los: () => this.gebautEinlesen(s), aus: !BAUSATZ[s.manifest?.sprache] },
                { text: 'Terminal', los: () => this.inKonsole(s) },
                { text: 'API-Hilfe', los: () => this.apiHilfe(s) },
                { text: 'Schrift größer', los: () => this.schriftAendern(s, 1) },
                { text: 'Schrift kleiner', los: () => this.schriftAendern(s, -1) },
                { text: 'Zeile kommentieren', info: 'Strg+/', los: () => s.aktiv?.editor?.kommentieren(), aus: !s.aktiv },
                { text: 'Projekt schließen', los: () => this.projektSchliessen(s), aus: !p }
            ].filter(a => !a.aus);
        },

        async palette(s, modus = 'alles') {
            const schicht = this._schichtAuf(s, 'palette');
            const karte = el('div', 'Ac-palette');
            karte.setAttribute('role', 'dialog');
            const reiter = el('div', 'Ac-palette-reiter');
            const MODI = [['alles', 'Alles'], ['dateien', 'Dateien'], ['text', 'Text'], ['aktionen', 'Aktionen']];
            const eingabe = el('input');
            eingabe.type = 'search';
            eingabe.spellcheck = false;
            eingabe.placeholder = T({ alles: 'Dateien, Text und Aktionen suchen', dateien: 'Datei suchen', text: 'Im Projekt suchen', aktionen: 'Aktion suchen' }[modus]);
            const liste = el('div', 'Ac-palette-liste');
            liste.setAttribute('translate', 'no');
            const fuss = el('div', 'Ac-palette-fuss', T('↑↓ wählen · Enter öffnen · Esc schließt · Umschalt zweimal = hier'));
            karte.append(reiter, eingabe, liste, fuss);
            schicht.append(karte);
            let auswahl = 0;
            let treffer = [];
            let texte = null;
            let nr = 0;

            const laden = async () => {
                if (!s.projekt) return [];
                const alle = await FS().alle();
                return Dateien.unter(alle, s.projekt.id).dateien.filter(d => !IGNORIEREN.test(d.pfad));
            };
            let dateiListe = await laden();

            const zeichnen = () => {
                liste.replaceChildren(...treffer.map((t, i) => {
                    if (t.kopf) return el('div', 'Ac-palette-kopf', T(t.kopf));
                    const z = knopf(`Ac-palette-z${i === auswahl ? ' an' : ''}`);
                    const [g, k] = t.glyphe || ['›', 'g-text'];
                    z.append(el('i', `Ac-b-g ${k}`, g), el('span', '', t.text));
                    if (t.info) z.append(el('small', '', t.info));
                    z.addEventListener('click', () => { auswahl = i; nehmen(); });
                    z.addEventListener('pointermove', () => { if (auswahl !== i) { auswahl = i; zeichnen(); } });
                    return z;
                }));
                liste.querySelector('.an')?.scrollIntoView?.({ block: 'nearest' });
            };

            const passt = (text, b) => {
                if (!b) return 1;
                const l = text.toLowerCase();
                if (l.startsWith(b)) return 3;
                if (l.includes(b)) return 2;
                let i = 0;
                for (const ch of l) if (ch === b[i]) i++;
                return i === b.length ? 1 : 0;
            };

            const suchen = async () => {
                const meinNr = ++nr;
                const b = eingabe.value.trim().toLowerCase();
                const aus = [];
                if (modus === 'alles' || modus === 'dateien') {
                    const d = dateiListe.map(x => ({ x, p: Math.max(passt(x.e.name, b) * 2, passt(x.pfad, b)) })).filter(y => y.p)
                        .sort((a, c) => c.p - a.p || a.x.pfad.length - c.x.pfad.length).slice(0, modus === 'dateien' ? 60 : 12);
                    if (d.length) aus.push({ kopf: 'Dateien' }, ...d.map(({ x }) => ({ text: x.e.name, info: x.pfad, glyphe: glyphe(x.e.name), los: () => this.dateiOeffnen(s, x.e) })));
                }
                if (modus === 'alles' || modus === 'aktionen') {
                    const a = this.aktionen(s).filter(x => passt(T(x.text), b)).slice(0, modus === 'aktionen' ? 40 : 6);
                    if (a.length) aus.push({ kopf: 'Aktionen' }, ...a.map(x => ({ text: T(x.text), info: x.info, glyphe: ['›', 'g-aktion'], los: x.los })));
                }
                if ((modus === 'alles' && b.length >= 3) || (modus === 'text' && b.length >= 2)) {
                    if (!texte) {
                        texte = [];
                        for (const d of dateiListe) {
                            if (!istText(d.e.name, d.e.blob) || (d.e.size || 0) > 512 * 1024) continue;
                            const offen = s.tabs.find(t => t.e?.id === d.e.id);
                            try { texte.push({ d, text: offen ? offen.editor.text : await d.e.blob.text() }); } catch { /* kaputt */ }
                        }
                    }
                    if (meinNr !== nr) return;
                    const t = [];
                    for (const { d, text } of texte) {
                        const zeilen = text.split('\n');
                        for (let i = 0; i < zeilen.length && t.length < 80; i++) {
                            const spalte = zeilen[i].toLowerCase().indexOf(b);
                            if (spalte >= 0) t.push({ text: zeilen[i].trim().slice(0, 120), info: `${d.pfad}:${i + 1}`, glyphe: glyphe(d.e.name), los: async () => { const tab = await this.dateiOeffnen(s, d.e); tab?.editor.springen(i + 1, spalte + 1); } });
                        }
                    }
                    if (t.length) aus.push({ kopf: 'Im Text' }, ...t.slice(0, modus === 'text' ? 80 : 15));
                }
                if (meinNr !== nr) return;
                if (!aus.length) aus.push({ kopf: s.projekt || modus === 'aktionen' ? 'Nichts gefunden' : 'Kein Projekt offen' });
                treffer = aus;
                auswahl = treffer.findIndex(x => !x.kopf);
                zeichnen();
            };

            const nehmen = () => {
                const t = treffer[auswahl];
                if (!t || t.kopf) return;
                this._schichtZu(s);
                t.los?.();
            };

            const modusSetzen = m => {
                modus = m;
                reiter.querySelectorAll('button').forEach(b => b.classList.toggle('an', b.dataset.modus === m));
                eingabe.placeholder = T({ alles: 'Dateien, Text und Aktionen suchen', dateien: 'Datei suchen', text: 'Im Projekt suchen', aktionen: 'Aktion suchen' }[m]);
                suchen();
                eingabe.focus();
            };
            MODI.forEach(([m, name]) => {
                const b = knopf('', T(name));
                b.dataset.modus = m;
                b.addEventListener('click', () => modusSetzen(m));
                reiter.append(b);
            });

            eingabe.addEventListener('input', () => suchen());
            eingabe.addEventListener('keydown', event => {
                const n = treffer.length;
                const schritt = r => {
                    if (!n) return;
                    let i = auswahl;
                    for (let k = 0; k < n; k++) {
                        i = (i + r + n) % n;
                        if (!treffer[i].kopf) break;
                    }
                    auswahl = i;
                    zeichnen();
                };
                if (event.key === 'ArrowDown') { event.preventDefault(); schritt(1); }
                else if (event.key === 'ArrowUp') { event.preventDefault(); schritt(-1); }
                else if (event.key === 'Enter') { event.preventDefault(); nehmen(); }
                else if (event.key === 'Tab') {
                    event.preventDefault();
                    const i = MODI.findIndex(([m]) => m === modus);
                    modusSetzen(MODI[(i + (event.shiftKey ? -1 : 1) + MODI.length) % MODI.length][0]);
                }
            });
            modusSetzen(modus);
        },

        // ------------------------------------------------------------------ Schicht: Menüs und Dialoge

        _schichtAuf(s, art) {
            const schicht = s.q('schicht');
            schicht.replaceChildren();
            schicht.className = `Ac-schicht ${art}`;
            schicht.hidden = false;
            schicht.onpointerdown = event => { if (event.target === schicht) { event.preventDefault(); this._schichtZu(s); } };
            return schicht;
        },

        _schichtZu(s) {
            const schicht = s.q('schicht');
            if (schicht.hidden) return;
            schicht.hidden = true;
            schicht.replaceChildren();
            s.schichtFertig?.(null);
            s.schichtFertig = null;
            if (!s.handy) s.aktiv?.editor?.fokus();
        },

        /** Menü unter einem Knopf. Einträge: { text, info, glyphe, an, aus, gefahr, bleibt, los } oder '-' */
        menue(s, anker, eintraege) {
            const schicht = this._schichtAuf(s, 'menue');
            const karte = el('div', 'Ac-menue');
            karte.setAttribute('role', 'menu');
            eintraege.forEach(e => {
                if (e === '-') { karte.append(el('hr')); return; }
                const z = knopf(`Ac-menue-z${e.an ? ' an' : ''}${e.gefahr ? ' gefahr' : ''}`);
                z.setAttribute('role', 'menuitem');
                z.disabled = Boolean(e.aus) || !e.los;
                z.append(el('i', 'Ac-menue-g', e.glyphe || (e.an ? '●' : '')), el('span', '', T(e.text)));
                if (e.info) z.append(el('small', '', T(e.info)));
                z.addEventListener('click', () => {
                    if (!e.bleibt) this._schichtZu(s);
                    e.los?.();
                    if (e.bleibt) this._mehrMenue(s);
                });
                karte.append(z);
            });
            schicht.append(karte);
            const box = s.app.getBoundingClientRect();
            const r = anker.getBoundingClientRect();
            const breite = Math.min(320, box.width - 16);
            karte.style.width = `${breite}px`;
            karte.style.left = `${klemmen(r.left - box.left, 8, box.width - breite - 8)}px`;
            karte.style.top = `${klemmen(r.bottom - box.top + 6, 8, box.height - 60)}px`;
            requestAnimationFrame(() => {
                const k = karte.getBoundingClientRect();
                if (k.bottom > box.bottom - 8) karte.style.top = `${Math.max(8, r.top - box.top - k.height - 6)}px`;
                karte.querySelector('button:not(:disabled)')?.focus();
            });
            karte.addEventListener('keydown', event => {
                const knoepfe = [...karte.querySelectorAll('button:not(:disabled)')];
                const i = knoepfe.indexOf(document.activeElement);
                if (event.key === 'ArrowDown') { event.preventDefault(); knoepfe[(i + 1) % knoepfe.length]?.focus(); }
                if (event.key === 'ArrowUp') { event.preventDefault(); knoepfe[(i - 1 + knoepfe.length) % knoepfe.length]?.focus(); }
            });
        },

        /** Dialog mit Feldern → Promise mit { name: wert } oder null */
        dialog(s, { titel, text = '', felder = [], ok = 'OK', hinweis = null }) {
            const schicht = this._schichtAuf(s, 'dialog');
            const karte = el('form', 'Ac-dialog');
            karte.setAttribute('role', 'dialog');
            karte.append(el('h3', '', T(titel)));
            if (text) karte.append(el('p', '', T(text)));
            const werte = {};
            const hinweisEl = el('p', 'Ac-dialog-hinweis');
            hinweisEl.setAttribute('translate', 'no');
            const neuHinweis = () => { if (hinweis) hinweisEl.textContent = hinweis(werte); };
            felder.forEach(f => {
                werte[f.name] = f.wert ?? '';
                const feld = el('label', 'Ac-feld');
                if (f.label) feld.append(el('span', '', T(f.label)));
                if (f.wahl) {
                    const gruppe = el('div', 'Ac-wahl');
                    f.wahl.forEach(w => {
                        const b = knopf(werte[f.name] === w.wert ? 'an' : '', w.text);
                        b.addEventListener('click', () => {
                            werte[f.name] = w.wert;
                            gruppe.querySelectorAll('button').forEach(x => x.classList.toggle('an', x === b));
                            neuHinweis();
                        });
                        gruppe.append(b);
                    });
                    feld.append(gruppe);
                } else {
                    const ein = el('input');
                    ein.value = f.wert ?? '';
                    ein.placeholder = f.platzhalter || '';
                    ein.spellcheck = false;
                    ein.autocapitalize = 'off';
                    ein.addEventListener('input', () => { werte[f.name] = ein.value; neuHinweis(); });
                    feld.append(ein);
                }
                karte.append(feld);
            });
            if (hinweis) karte.append(hinweisEl);
            neuHinweis();
            const knoepfe = el('div', 'Ac-dialog-knoepfe');
            const abbrechen = knopf('Ac-knopf', T('Abbrechen'));
            const okKnopf = el('button', 'Ac-knopf voll', T(ok));
            okKnopf.type = 'submit';
            knoepfe.append(abbrechen, okKnopf);
            karte.append(knoepfe);
            schicht.append(karte);
            requestAnimationFrame(() => {
                const ein = karte.querySelector('input');
                ein?.focus();
                if (ein && ein.value.endsWith('/')) ein.setSelectionRange(ein.value.length, ein.value.length);
                else ein?.select();
            });
            return new Promise(fertig => {
                s.schichtFertig = fertig;
                abbrechen.addEventListener('click', () => this._schichtZu(s));
                karte.addEventListener('submit', event => {
                    event.preventDefault();
                    s.schichtFertig = null;
                    this._schichtZu(s);
                    fertig({ ...werte });
                });
            });
        }
    };

    window.AstrieCode = Code;
})();
