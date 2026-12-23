// Tests für das Mod-System. Jeder Eintrag in TESTS wirft einen Fehler, wenn etwas nicht stimmt.
// Starten: python3 Werkzeuge/Test/testen.py
(async () => {
    const M = AstrieMods;
    const angaben = new URLSearchParams(location.search);
    const FREMD = angaben.get('fremd');          // Adresse auf einem anderen Server, die keine Mod erreichen darf

    const warte = ms => new Promise(r => setTimeout(r, ms));
    const bis = async (frage, was, ms = 20000) => {
        const ende = performance.now() + ms;
        while (!frage()) {
            if (performance.now() > ende) throw new Error(`Zeit abgelaufen: ${was}`);
            await warte(20);
        }
    };
    const pruefe = (ok, text) => { if (!ok) throw new Error(text); };
    const texte = e => e.logs.map(l => l.text).join('\n');

    let nummer = 0;
    /** Installiert eine JavaScript-Mod und wartet, bis sie läuft (oder einen Fehler hat). */
    const mod = async (code, erlaubnisse = [], dateien = {}) => {
        const id = `test.mod${++nummer}`;
        const manifest = { id, name: id, version: '1', autor: 'Test', beschreibung: '', sprache: 'js', einstieg: 'mod.js', api: M.API_VERSION, erlaubnisse, braucht: {}, konflikte: [], cover: '' };
        const e = await M._paketSpeichern(manifest, { 'mod.js': new Blob([code], { type: 'text/javascript' }), ...dateien });
        await bis(() => ['laeuft', 'fehler'].includes(e.zustand), `${id} startet`);
        return e;
    };
    const laufendeMod = async (...args) => {
        const e = await mod(...args);
        pruefe(e.zustand === 'laeuft', `Mod startet nicht: ${e.status}`);
        return e;
    };

    /** Watchdog von Hand takten: So lässt sich ein gebremster Hintergrund-Tab in Millisekunden nachstellen. */
    const mitTakt = async arbeit => {
        const { setInterval: echt } = window;
        const grenze = M.WATCHDOG_MS;
        clearInterval(M._pingTimer);
        M._pingTimer = null;
        let takt;
        window.setInterval = fn => { takt = fn; return 0; };
        M._watchdog();
        window.setInterval = echt;
        M._pingTimer = -1;
        try { await arbeit(() => takt()); } finally {
            M.WATCHDOG_MS = grenze;
            M._pingTimer = null;
        }
    };

    const pong = async () => {
        if (!WindowManager.template) {
            const vorlage = document.createElement('div');
            vorlage.innerHTML = await (await fetch('/ui/overlay/window.html')).text();
            WindowManager.init(vorlage.querySelector('template').content);
        }
        return M.mods.get(await M.installieren(await (await fetch('/Res/Mods/pong.zip')).blob()));
    };
    const spielOffen = async e => {
        await bis(() => (e.zustand === 'laeuft' && AstrieSpiel.fenster.get(e.id)?.menue) || e.zustand === 'fehler', 'Spiel ist offen', 60000);
        pruefe(e.zustand === 'laeuft', `Spiel startet nicht: ${e.status}\n${texte(e)}`);
        return AstrieSpiel.fenster.get(e.id);
    };
    /** Was auf der Spielfläche zu sehen ist, verkleinert auf 200 × 120. */
    const spielpixel = f => {
        const c = Object.assign(document.createElement('canvas'), { width: 200, height: 120 });
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(f.canvas, 0, 0, 200, 120);
        return x.getImageData(0, 0, 200, 120).data;
    };
    const spielbild = f => [...new Uint32Array(spielpixel(f).buffer)];

    const TESTS = {
        async 'Watchdog: lange Pause zwischen zwei Takten beendet keine gesunde Mod'() {
            const e = await laufendeMod('');
            await mitTakt(async takt => {
                M.WATCHDOG_MS = 50;
                for (let i = 0; i < 6; i++) {
                    takt();
                    pruefe(e.worker, `nach Takt ${i + 1} beendet: ${e.status}`);
                    await bis(() => e.pingsOffen === 0, 'Antwort auf ping');
                    await warte(80);              // länger als WATCHDOG_MS, wie im versteckten Tab
                }
            });
            pruefe(e.abstuerze === 0, 'Absturz gezählt');
        },

        async 'Watchdog: ein einzelner alter Ping (Standby) beendet die Mod nicht'() {
            const e = await laufendeMod('');
            await mitTakt(async takt => {
                M.WATCHDOG_MS = 50;
                takt();
                e.pingSeit -= 60000;              // Rechner schlief direkt nach dem Ping
                e.pingsOffen = 1;
                takt();
                pruefe(e.worker, `beendet: ${e.status}`);
            });
        },

        async 'Watchdog: Endlosschleife wird beendet und bleibt nach 3 Abstürzen aus'() {
            const alt = [M.PING_MS, M.WATCHDOG_MS];
            clearInterval(M._pingTimer);
            M._pingTimer = null;
            [M.PING_MS, M.WATCHDOG_MS] = [200, 600];
            try {
                // Nicht laufendeMod(): Firefox liefert „bereit“ nicht mehr aus, wenn die Schleife direkt danach beginnt.
                const e = await mod("astrie.on('start', () => { while (true) {} });");
                await bis(() => e.halt === 'abstuerze', '3 Abstürze', 30000);
                pruefe(e.abstuerze === 3 && !e.worker, `Abstürze: ${e.abstuerze}`);
            } finally {
                clearInterval(M._pingTimer);
                M._pingTimer = null;
                [M.PING_MS, M.WATCHDOG_MS] = alt;
            }
        },

        async 'Grenzen: viele Log-Zeilen werden gedrosselt, die Mod läuft weiter'() {
            const e = await laufendeMod("for (let i = 0; i < 5000; i++) astrie.log('Zeile ' + i);");
            await bis(() => /ausgelassen/.test(texte(e)), 'Hinweis auf ausgelassene Zeilen');
            pruefe(e.zustand === 'laeuft', e.status);
            pruefe(e.logs.length <= 62, `${e.logs.length} Zeilen angekommen`);
        },

        async 'Grenzen: Nachrichten-Flut an astrie.log vorbei beendet die Mod'() {
            const e = await mod("setInterval(() => { for (let i = 0; i < 500; i++) self.postMessage({ typ: 'log', text: 'x' }); }, 5);");
            await bis(() => e.abstuerze > 0, 'Mod wird beendet');
            pruefe(/Nachrichten pro Sekunde/.test(texte(e)), texte(e));
        },

        async 'Abschottung: kein Netzwerk, kein Speicher, auch nicht über Umwege'() {
            const e = await laufendeMod(`(async () => {
                const offen = [];
                const namen = (objekt, liste) => liste.forEach(name => {
                    for (let o = objekt; o; o = Object.getPrototypeOf(o)) {
                        const d = Object.getOwnPropertyDescriptor(o, name);
                        if (!d) continue;
                        let wert;
                        try { wert = d.get ? d.get.call(objekt) : d.value; } catch {}
                        if (wert != null) offen.push(name);
                    }
                });
                namen(self, ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'importScripts', 'indexedDB', 'caches',
                    'BroadcastChannel', 'Worker', 'cookieStore', 'webkitRequestFileSystem', 'webkitRequestFileSystemSync', 'Notification', 'FontFace', 'fonts']);
                namen(navigator, ['storage', 'storageBuckets', 'locks', 'serviceWorker', 'usb', 'serial', 'hid']);
                try { await import(${JSON.stringify(FREMD)}); offen.push('import()'); } catch {}
                astrie.log('offen: ' + (offen.join(', ') || 'nichts'));
            })();`);
            await bis(() => /offen:/.test(texte(e)), 'Ergebnis der Mod');
            pruefe(/offen: nichts/.test(texte(e)), texte(e));
        },

        async 'Schalter: Widgets und Instrumente verschwinden sofort und kommen zurück'() {
            const e = await laufendeMod(`(async () => {
                await astrie.widget.zeigen({ titel: 'x' });
                await astrie.klang.instrument({ id: 'a', welle: { form: 'sinus' } });
                astrie.log('fertig');
            })();`, ['widget', 'audio']);
            await bis(() => /fertig/.test(texte(e)), 'Widget und Instrument');
            for (const [schalter, ereignis, liste] of [['widget', 'astrie-mod-widgets', () => M.alleWidgets()], ['audio', 'astrie-klang-instrumente', () => M.klangInstrumente()]]) {
                pruefe(liste().length === 1, `${schalter}: vorher nicht da`);
                let gemeldet = 0;
                const hoeren = () => { gemeldet++; };
                window.addEventListener(ereignis, hoeren);
                M.setSchalter(schalter, false);
                pruefe(liste().length === 0, `${schalter}: noch da`);
                M.setSchalter(schalter, true);
                pruefe(liste().length === 1, `${schalter}: kommt nicht zurück`);
                window.removeEventListener(ereignis, hoeren);
                pruefe(gemeldet === 2, `${schalter}: Anzeige nicht benachrichtigt`);
            }
        },

        async 'Schalter: Hintergrund und laufende Töne enden sofort'() {
            const e = await laufendeMod("astrie.hintergrund.setzen('b.png').then(() => astrie.log('fertig'));", ['hintergrund', 'audio'],
                { 'b.png': new Blob(['x'], { type: 'image/png' }) });
            await bis(() => /fertig/.test(texte(e)), 'Hintergrund');
            pruefe(TestHintergrund.startsWith('blob:'), 'Hintergrund nicht gesetzt');
            let pausiert = false;
            e.toene.add({ pause() { pausiert = true; } });
            M.setSchalter('hintergrund', false);
            M.setSchalter('audio', false);
            pruefe(TestHintergrund === 'eigener', 'Hintergrund der Mod ist noch da');
            pruefe(pausiert && !e.toene.size, 'Ton läuft weiter');
            M.setSchalter('hintergrund', true);
            M.setSchalter('audio', true);
        },

        async 'Neu starten: zweimal schnell hintereinander startet nur einmal'() {
            const e = await laufendeMod("astrie.on('stopp', () => new Promise(() => {}));");   // reagiert nicht aufs Stoppen
            let starts = 0;
            const echt = M._workerStarten;
            M._workerStarten = function (x) { starts++; return echt.call(this, x); };
            try {
                const erster = M.neuStarten(e.id);
                await warte(150);
                await Promise.all([erster, M.neuStarten(e.id)]);
                await bis(() => e.zustand === 'laeuft', 'Mod läuft wieder');
                await warte(500);                 // so lange hätte der zweite Timer noch zugeschlagen
                pruefe(starts === 1 && e.zustand === 'laeuft', `${starts} Starts, ${e.status}`);
            } finally { M._workerStarten = echt; }
        },

        async 'Neu starten und gleich entfernen lässt keinen Worker zurück'() {
            const e = await laufendeMod("astrie.on('stopp', () => new Promise(() => {}));");
            await Promise.all([M.neuStarten(e.id), M.entfernen(e.id)]);
            await warte(50);
            pruefe(!e.worker && !M.mods.has(e.id), 'Worker läuft noch');
        },

        async 'Abstürze verjähren nach langem stabilen Lauf'() {
            const e = await laufendeMod('');
            e.abstuerze = 2;
            M._absturz(e, 'Test');
            pruefe(e.abstuerze === 3 && e.halt === 'abstuerze', 'kurzer Lauf: müsste aus bleiben');
            await M.neuStarten(e.id);
            await bis(() => e.zustand === 'laeuft', 'Mod läuft wieder');
            e.abstuerze = 2;
            e.laeuftSeit -= M.STABIL_MS;
            M._absturz(e, 'Test');
            pruefe(e.abstuerze === 1 && !e.halt, `langer Lauf: ${e.abstuerze} Abstürze`);
        },

        async 'An/Aus und Reihenfolge: gespeichert, ohne das Paket neu zu schreiben'() {
            const a = await laufendeMod(''), b = await laufendeMod('');
            let pakete = 0;
            const echt = M._tx;
            M._tx = function (store, modus, fn) { if (store === 'pakete' && modus === 'readwrite') pakete++; return echt.call(this, store, modus, fn); };
            try {
                await M.setAktiv(a.id, false);
                await M.verschieben(b.id, 0);
            } finally { M._tx = echt; }
            pruefe(pakete === 0, `Paket ${pakete}× geschrieben`);
            const neuLaden = async () => { M.liste().forEach(e => { e.halt = 'entfernt'; M._beenden(e); }); M.mods = new Map(); await M._laden(); };
            await neuLaden();
            pruefe(M.liste().map(e => e.id).join() === [b.id, a.id].join(), 'Reihenfolge verloren');
            pruefe(!M.mods.get(a.id).paket.aktiv && M.mods.get(b.id).paket.aktiv, 'An/Aus verloren');
            // Paket von außen ersetzt (Sicherung): Der alte Zustand darf die Mod nicht wieder einschalten
            await M._schreiben('pakete', { ...M.mods.get(b.id).paket, aktiv: false, aktualisiertAm: Date.now() + 1 });
            await neuLaden();
            pruefe(!M.mods.get(b.id).paket.aktiv, 'importierte Mod ist an');
        },

        async 'Schütteln: Sensor läuft nur, solange eine Mod ihn braucht'() {
            if (!('DeviceMotionEvent' in window)) return;
            const ruck = x => window.dispatchEvent(Object.assign(new Event('devicemotion'), { accelerationIncludingGravity: { x, y: 0, z: 0 } }));
            pruefe(!M._schuettelHorcher, 'Sensor läuft ohne Mod');
            const e = await laufendeMod("astrie.on('geschuettelt', d => astrie.log('Ruck ' + d.staerke));");
            await bis(() => M._schuettelHorcher, 'Sensor geht an');
            await warte(1250 - Math.min(1250, performance.now())); // Sperrzeit von 1,2 s zählt ab Seitenstart
            ruck(0);
            ruck(40);
            await bis(() => /Ruck 40/.test(texte(e)), 'Ereignis kommt an');
            await M.setAktiv(e.id, false);
            pruefe(!M._schuettelHorcher, 'Sensor läuft weiter');
        },

        async 'Spiel: Pong startet erst beim Öffnen, läuft, pausiert und endet mit dem Fenster'() {
            const e = await pong();
            await warte(300);
            pruefe(!e.worker && e.status === 'Bereit zum Spielen', `läuft schon ohne Fenster: ${e.status}`);
            const symbol = M.alleVerknuepfungen().find(v => v.modId === e.id);
            pruefe(symbol && M.verknuepfungOeffnen(e.id, symbol.id), 'kein Symbol zum Starten');
            const f = await spielOffen(e);
            const knopf = text => [...f.schicht.querySelectorAll('button')].find(b => b.textContent === text);
            pruefe(knopf('Gegen Astrie') && knopf('Zu zweit'), `Startmenü fehlt: ${f.schicht.textContent}`);
            knopf('Gegen Astrie').click();
            await bis(() => f.schicht.hidden, 'Menü geht zu');
            await warte(900);
            const a = spielbild(f);
            await warte(400);
            const b = spielbild(f);
            // Firefox für Android zeigt die Fläche, gibt ihre Pixel der Seite aber nicht heraus: dort ohne Bildvergleich
            const blind = new Set(a).size < 2 && /Android.*Firefox/.test(navigator.userAgent);
            pruefe(blind || new Set(a).size > 4, `Spielfläche ist leer (${new Set(a).size} Farben, ${f.canvas.style.width} × ${f.canvas.style.height})`);
            pruefe(blind || a.some((x, i) => x !== b[i]), 'Das Bild steht still');

            // Maus nach oben: Der eigene Schläger (lila, links) folgt
            const r = f.canvas.getBoundingClientRect();
            const maus = y => f.canvas.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', pointerId: 1, clientX: r.left + 50, clientY: r.top + y * r.height, bubbles: true }));
            const schlaeger = () => { if (blind) return -1; const px = spielpixel(f); let s = 0, n = 0; for (let y = 0; y < 120; y++) { const i = (y * 200 + 12) * 4; if (px[i] > 180) { s += y; n++; } } return n ? s / n : -1; };
            maus(0.8); await warte(50); maus(0.2);
            await bis(() => blind || (schlaeger() > 0 && schlaeger() < 40), 'Schläger folgt der Maus nach oben', 5000);
            maus(0.8);
            await bis(() => blind || schlaeger() > 80, 'Schläger folgt der Maus nach unten', 5000);

            // Anderes Fenster nach vorne: pausiert von selbst, und es steht wirklich
            WindowManager.createWindow({ id: 'anderes', title: 'x', content: document.createElement('button') });
            document.activeElement.blur();
            f.pruefen();
            await bis(() => f.menue?.pause, 'Pause beim Verlassen');
            await warte(100);
            const c = spielbild(f);
            await warte(300);
            pruefe(spielbild(f).every((x, i) => x === c[i]), 'läuft trotz Pause weiter');
            M.verknuepfungOeffnen(e.id, symbol.id);
            WindowManager.closeWindow('anderes');
            pruefe(WindowManager._activeId === f.win.id && !f.schicht.hidden, 'kommt nicht nach vorne oder läuft ungefragt weiter');
            knopf('Weiterspielen').click();
            await warte(900);
            pruefe(blind || spielbild(f).some((x, i) => x !== c[i]), 'geht nach der Pause nicht weiter');

            WindowManager.closeWindow(f.win.id);
            await bis(() => !e.worker, 'Worker endet mit dem Fenster');
            await bis(() => e.status === 'Bereit zum Spielen', 'wieder bereit');
            M.setSchalter('spiel', false);
            pruefe(!M.alleVerknuepfungen().length && !AstrieSpiel.oeffnen(e.id), 'Schalter aus: geht trotzdem auf');
            M.setSchalter('spiel', true);
        },

        async 'Spiel: Absturz fragt nach, „Neu starten“ geht, verlorene Grafik kommt zurück'() {
            const e = await pong();
            AstrieSpiel.oeffnen(e.id);
            let f = await spielOffen(e);
            M._absturz(e, 'reagiert seit 6 s nicht (Endlosschleife?)');
            await warte(2000);                    // andere Mods wären jetzt von selbst neu gestartet
            pruefe(!e.worker && /reagiert nicht mehr/.test(f.schicht.textContent), `keine Absturz-Ansicht: ${f.schicht.textContent}`);
            f.schicht.querySelector('button').click();
            f = await spielOffen(e);
            f.vonMod({ was: 'grafik', weg: true });
            pruefe(/Grafik/.test(f.schicht.textContent), 'kein Hinweis auf verlorene Grafik');
            f.vonMod({ was: 'grafik', weg: false });
            pruefe(/Gegen Astrie/.test(f.schicht.textContent), 'Menü kommt nicht zurück');
            await M.entfernen(e.id);
            pruefe(!AstrieSpiel.offen(e.id), 'Fenster bleibt nach dem Entfernen offen');
        },

        async 'Spiel: darf es nicht starten, nennt das Fenster den Grund'() {
            const e = await pong();
            e.paket.manifest.braucht = { 'test.fehlt': '' };
            AstrieSpiel.oeffnen(e.id);
            await bis(() => AstrieSpiel.fenster.get(e.id)?.zustand === 'gesperrt', 'Fenster zeigt die Sperre', 5000);
            const f = AstrieSpiel.fenster.get(e.id);
            pruefe(/test\.fehlt.*nicht installiert/.test(f.schicht.textContent), `Grund fehlt: ${f.schicht.textContent}`);
            e.paket.manifest.braucht = {};       // Grund weg: startet ohne neues Öffnen
            M._pumpe();
            await spielOffen(e);
        },

        async 'Spiel: eine Taste bleibt nicht hängen, wenn beim Loslassen Strg gedrückt ist'() {
            const e = await pong();
            AstrieSpiel.oeffnen(e.id);
            const f = await spielOffen(e);
            f._menueKnopf(0);
            f.aktiv = true;
            const tasten = [];
            const senden = f.senden;
            f.senden = daten => { if (daten.was === 'eingabe') tasten.push(...daten.liste.map(x => `${x.taste} ${x.an ? 'an' : 'aus'}`)); senden.call(f, daten); };
            const druecke = (art, code, key, ctrlKey = false, metaKey = false) =>
                f.canvas.dispatchEvent(new KeyboardEvent(art, { code, key, ctrlKey, metaKey, bubbles: true, cancelable: true }));
            const erwarte = (soll, was) => pruefe(tasten.splice(0).join() === soll.join(), was);
            druecke('keydown', 'KeyW', 'w');
            druecke('keydown', 'ControlLeft', 'Control', true);
            druecke('keyup', 'KeyW', 'w', true);
            druecke('keyup', 'ControlLeft', 'Control');
            erwarte(['KeyW an', 'KeyW aus'], 'mit Strg losgelassen');
            druecke('keydown', 'KeyS', 's', true);
            druecke('keyup', 'KeyS', 's', true);
            erwarte([], 'Kürzel mit Strg kommen beim Spiel an');
            druecke('keydown', 'KeyW', 'w');
            druecke('keydown', 'MetaLeft', 'Meta', false, true);
            druecke('keyup', 'MetaLeft', 'Meta');
            erwarte(['KeyW an', 'KeyW aus'], 'macOS: ⌘ losgelassen');
        },

        async 'Spiel: Größe und Fokus kommen auch nach einem Absturz und ganz am Anfang an'() {
            const e = await pong();
            // Das Fenster wird aktiv, während der Worker die Spielsteuerung noch lädt
            const neueFlaeche = AstrieSpiel.neueFlaeche;
            AstrieSpiel.neueFlaeche = function (id) {
                const f = this.fenster.get(id);
                f._sollLaufen = () => false;
                const flaeche = neueFlaeche.call(this, id);
                f._sollLaufen = () => true;
                setTimeout(() => f.pruefen());
                return flaeche;
            };
            try { AstrieSpiel.oeffnen(e.id); await spielOffen(e); } finally { AstrieSpiel.neueFlaeche = neueFlaeche; }
            const f = AstrieSpiel.fenster.get(e.id);
            f._menueKnopf(0);
            await warte(900);
            const vorher = spielbild(f);
            await warte(400);
            const blind = new Set(vorher).size < 2 && /Android.*Firefox/.test(navigator.userAgent);
            pruefe(blind || spielbild(f).some((x, i) => x !== vorher[i]), 'Spiel steht, obwohl sein Fenster aktiv ist');

            const groesse = async (breite, hoehe) => {
                Object.assign(f.wurzel.style, { width: `${breite}px`, height: `${hoehe}px` });
                await warte(300);
            };
            await groesse(500, 300);
            M._absturz(e, 'Test');
            await groesse(800, 480);
            f._neuStarten();
            await spielOffen(e);
            const gesendet = [];
            const senden = f.senden;
            f.senden = daten => { gesendet.push(daten); senden.call(f, daten); };
            await groesse(500, 300);
            pruefe(gesendet.some(d => d.was === 'groesse'), 'Größe wie vor dem Absturz: Das Spiel erfährt nichts davon');
        },

        async 'Bibliothek merkt sich keine Fehlschläge'() {
            const B = ModBibliothek;
            const vorlage = document.createElement('div');
            vorlage.innerHTML = await (await fetch('/ui/Mods.html')).text();
            const { fetch: echt } = window;
            const gemerkt = localStorage.getItem(B.CACHE_KEY);
            const json = daten => new Response(JSON.stringify(daten));
            let netz = 'gut', dauer = 0, abrufe = 0;
            // Nachgemachtes GitHub und GitLab mit einer Mod: Der Test geht nie ins Netz
            window.fetch = async (url, { signal } = {}) => {
                abrufe++;
                await new Promise((fertig, fehler) => {
                    setTimeout(fertig, dauer);
                    signal?.addEventListener('abort', () => fehler(signal.reason));
                });
                if (netz === 'weg' || (netz === 'ohne mod.json' && url.includes('mod.json'))) throw new TypeError('Failed to fetch');
                if (url.includes('/search/')) return json({ items: [{ full_name: 'a/b', name: 'b', owner: { login: 'a' }, topics: ['astrieos-mod'], html_url: 'https://github.com/a/b', default_branch: 'main', pushed_at: '2026-01-01' }] });
                if (url.includes('/releases/latest')) return json({ tag_name: 'v1', html_url: 'https://github.com/a/b' });
                if (url.includes('mod.json')) return json({ id: 'a.b', name: 'B', version: '1', sprache: 'js' });
                return json([]);
            };
            const auf = () => {
                const fenster = new AbortController();
                const wurzel = document.createElement('div');
                wurzel.append(vorlage.querySelector('#Mod-bibliothek-ui').content.cloneNode(true));
                document.body.append(wurzel);
                B.mount(wurzel, fenster.signal);
                return {
                    fertig: () => bis(() => !B._laedt, 'Bibliothek lädt', 5000),
                    knopf: () => wurzel.querySelector('.Modb-karte .Modb-knopf')?.textContent || wurzel.querySelector('[data-modb-status]').textContent,
                    zu() { fenster.abort(); wurzel.remove(); }
                };
            };
            const leeren = () => { localStorage.removeItem(B.CACHE_KEY); B.repos = []; B._meldungen = {}; };
            const nochmal = async was => {
                const f = auf();
                await f.fertig();
                const text = f.knopf();
                f.zu();
                pruefe(text === 'Installieren', `${was}: ${text}`);
            };
            try {
                for (const schlecht of ['weg', 'ohne mod.json']) {
                    leeren();
                    netz = schlecht;
                    const f = auf();
                    await f.fertig();
                    pruefe(f.knopf() !== 'Installieren', `${schlecht}: Probe greift nicht`);
                    f.zu();
                    netz = 'gut';
                    await nochmal(`Netz war ${schlecht}`);
                }
                abrufe = 0;
                await nochmal('aus dem Speicher');
                pruefe(!abrufe, 'gute Ergebnisse werden nicht mehr gemerkt');

                dauer = 100;
                leeren();
                let f = auf();
                await warte(30);
                f.zu();
                await f.fertig();
                await nochmal('beim Laden geschlossen');
                leeren();
                f = auf();
                await warte(30);
                f.zu();
                await nochmal('geschlossen und sofort wieder geöffnet');
            } finally {
                window.fetch = echt;
                leeren();
                if (gemerkt !== null) localStorage.setItem(B.CACHE_KEY, gemerkt);
            }
        },

        async 'Beispiel-Mods starten in allen Sprachen'() {
            const schlecht = [];
            for (const name of ['hallo-welt', 'hallo-lua', 'hallo-java', 'hallo-cs', 'hallo-cpp', 'beispiel-modpack']) {
                const datei = await (await fetch(`/Res/Mods/${name}.zip`)).blob();
                const id = await M.installieren(datei);
                const teile = M.liste().filter(e => e.id === id || e.paket.modpack?.id === id);
                pruefe(teile.length, `${name}: nichts installiert`);
                for (const e of teile) {
                    await bis(() => e.zustand === 'laeuft' || e.zustand === 'fehler', `${name} startet`, 40000);
                    if (e.zustand !== 'laeuft') schlecht.push(`${name}: ${e.status}`);
                }
                for (const e of teile) await M.entfernen(e.id);
            }
            pruefe(!schlecht.length, schlecht.join('\n'));
        }
    };

    // Zweiter Durchlauf auf einem Server ohne Content-Security-Policy
    const OHNE_CSP = {
        async 'Ohne Schutz-Header startet keine JavaScript-Mod'() {
            const e = await mod("astrie.log('läuft')");
            pruefe(e.zustand === 'fehler' && /schützt Mods nicht/.test(e.status), `${e.zustand}: ${e.status}`);
        }
    };

    const ergebnisse = [];
    const nur = angaben.get('nur') || '';       // ?nur=Spiel: nur Tests, deren Name das enthält
    for (const [name, test] of Object.entries(angaben.has('ohne-csp') ? OHNE_CSP : TESTS)) {
        if (!name.includes(nur)) continue;
        let fehler = null;
        try {
            await M.alleEntfernen();
            await test();
        } catch (error) {
            fehler = error.message || String(error);
        }
        ergebnisse.push({ name, fehler });
        document.getElementById('ausgabe').textContent = ergebnisse.map(e => `${e.fehler ? '✕' : '✓'} ${e.name}${e.fehler ? `\n    ${e.fehler}` : ''}`).join('\n');
    }
    await M.alleEntfernen();
    if (angaben.has('melden')) await fetch(`/__test/ergebnis?lauf=${angaben.get('melden')}`, { method: 'POST', body: JSON.stringify(ergebnisse) });
})();
