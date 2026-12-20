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
    for (const [name, test] of Object.entries(angaben.has('ohne-csp') ? OHNE_CSP : TESTS)) {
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
