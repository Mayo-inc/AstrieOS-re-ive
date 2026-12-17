/* AstrieOS – Astrie Wallpaper: ein Live2D-Modellordner als lebendiges Wallpaper, ganz ohne project.json.
 *
 *   Live2DWallpaper.finden(dateien)     [{ pfad, blob }] → Modelle darin: [{ pfad, name, geht, … }] (für den Import)
 *   Live2DWallpaper.vorbereiten(…)      Modell → { einstieg, live2d, dateien, eigenschaften } zum Speichern
 *   Live2DWallpaper.laufzeit(kante)     Seite und Bibliotheken, die Web_wallpaper.js beim Start dazulegt
 *
 * Das Wallpaper läuft wie jedes andere in Web_wallpaper.js: abgeschottet, mit Pause, FPS-Stufen, Reglern, Touch und Big Screen.
 * Gespeichert wird nur das Modell. Seite und Bibliotheken (Res/Lib/live2d) kommen bei jedem Start frisch dazu.
 * Dateien aufbereiten (Umlaute, fehlende Einstellungen, VTube-Studio-Ordner) kann der Avatar schon, darum macht er es hier mit.
 *
 * Nur Cubism 3 bis 5 (.model3.json oder .moc3). Cubism 2 braucht eine Laufzeit, die AstrieOS nicht mitliefern darf (siehe Avatar.js). */
(() => {
    const LIB = '/Res/Lib/live2d/';
    const SKRIPTE = ['live2dcubismcore.min.js', 'pixi.min.js', 'live2d-engine-cubism.min.js'];
    const SEITE = 'astrie-live2d.html';
    const MODELL = 'modell.model3.json';
    const MAX_MODELLE = 30;

    let laden = null;
    /** Avatar.js ohne seine Bibliotheken und ohne einen Avatar zu zeigen */
    function avatar() {
        if (window.AstrieAvatar) return Promise.resolve(window.AstrieAvatar);
        return laden ||= new Promise((ok, fehler) => {
            const s = document.createElement('script');
            s.src = '/JavaScript/Astrie%20framework/Avatar.js';
            s.onload = () => ok(window.AstrieAvatar);
            s.onerror = () => { laden = null; fehler(new Error('Avatar.js')); };
            document.head.append(s);
        });
    }

    const ordnerVon = pfad => pfad.slice(0, pfad.lastIndexOf('/') + 1);
    const stamm = pfad => pfad.split('/').pop().replace(/\.(model3\.json|model\.json|moc3|moc)$/i, '');

    /** Welche Modelle liegen in den Dateien? Eine .moc3 ohne .model3.json im selben Ordner zählt auch. */
    function finden(dateien) {
        const von = re => dateien.filter(d => re.test(d.pfad)).map(d => d.pfad);
        const modelle = von(/\.model3\.json$/i), belegt = new Set(modelle.map(ordnerVon));
        for (const p of von(/\.moc3$/i)) if (![...belegt].some(o => p.startsWith(o))) { modelle.push(p); belegt.add(ordnerVon(p)); }
        const alt = von(/\.moc$/i).filter(p => ![...belegt].some(o => p.startsWith(o)));
        const eintrag = (pfad, geht) => ({ pfad, geht, name: stamm(pfad) || pfad.split('/').at(-2) || 'Live2D' });
        return [...modelle.map(p => eintrag(p, true)), ...alt.map(p => eintrag(p, false))].slice(0, MAX_MODELLE);
    }

    const regler = () => [
        { name: 'astrie_groesse', art: 'slider', text: 'Größe', wert: 100, min: 20, max: 400, schritt: 1, ordnung: 1 },
        { name: 'astrie_x', art: 'slider', text: 'Position waagerecht', wert: 50, min: 0, max: 100, schritt: 0.1, ordnung: 2 },
        { name: 'astrie_y', art: 'slider', text: 'Position senkrecht', wert: 50, min: 0, max: 100, schritt: 0.1, ordnung: 3 },
        { name: 'astrie_ziehen', art: 'bool', text: 'Mit der Maus verschieben', wert: true, ordnung: 4 },
        { name: 'astrie_blick', art: 'bool', text: 'Blick folgt der Maus', wert: true, ordnung: 5 },
        { name: 'astrie_mund', art: 'bool', text: 'Mund bewegt sich zur Musik', wert: false, ordnung: 6 },
        { name: 'astrie_farbe', art: 'color', text: 'Hintergrundfarbe', wert: '0.16 0.12 0.24', ordnung: 7 },
        { name: 'astrie_bild', art: 'file', dateiart: 'bild', text: 'Hintergrundbild', wert: '', ordnung: 8 }
    ];

    /** Wirft mit einer lesbaren Meldung, wenn Dateien fehlen oder das Modell kaputt ist. */
    async function vorbereiten(dateien, pfad) {
        const v = await (await avatar())._vorbereiten(dateien, pfad);
        return {
            einstieg: SEITE, live2d: true, eigenschaften: regler(),
            dateien: [{ pfad: MODELL, blob: new Blob([JSON.stringify(v.einstellungen)], { type: 'application/json' }) }, ...v.files]
        };
    }

    // ================================================================== Im iframe: benutzt nichts von außen

    async function seite({ kante, modell }) {
        const PIXI = window.PIXI, werte = { astrie_groesse: 100, astrie_x: 50, astrie_y: 50, astrie_ziehen: true, astrie_blick: true };
        const hinten = document.getElementById('bild');
        let figur = null, maus = null, zug = null, mund = 0, mundZiel = 0, bildNr = 0;

        const ort = () => [werte.astrie_x / 100 * innerWidth, werte.astrie_y / 100 * innerHeight];
        function stellen() {
            if (!figur) return;
            const im = figur.internalModel, g = innerHeight / im.originalHeight * werte.astrie_groesse / 100;
            figur.scale.set(g);
            figur.position.set(...ort());
        }
        async function hintergrund(pfad) {
            const nr = ++bildNr;
            if (!pfad) { hinten.removeAttribute('src'); hinten.hidden = true; return; }
            hinten.src = pfad;
            await hinten.decode().catch(() => {});
            if (nr === bildNr) hinten.hidden = !hinten.naturalWidth;
        }
        // Vor dem ersten await anmelden: Regler können jederzeit kommen.
        window.wallpaperPropertyListener = {
            applyUserProperties(p) {
                for (const [k, v] of Object.entries(p)) {
                    if (werte[k] === v.value) continue;
                    werte[k] = v.value;
                    if (k === 'astrie_farbe') document.body.style.background = `rgb(${String(v.value).split(' ').map(x => Math.round(Number(x) * 255)).join(' ')})`;
                    else if (k === 'astrie_bild') hintergrund(v.value);
                    else if (k === 'astrie_blick' && !v.value) figur?.internalModel.focusController.focus(0, 0);
                }
                stellen();
            }
        };
        window.wallpaperPropertyListener.applyUserProperties(window.astrieWerte || {});

        PIXI.extensions.add(PIXI.live2d.Live2DPlugin);
        const app = new PIXI.Application();
        await app.init({ canvas: document.getElementById('figur'), preference: 'webgl', backgroundAlpha: 0, antialias: kante, autoDensity: true, resolution: Math.min(2, devicePixelRatio || 1), resizeTo: window });

        const lesen = async pfad => (await fetch(pfad)).blob();
        const einstellungen = JSON.parse(await (await lesen(modell)).text());
        const pfade = new Set();
        (function sammeln(x) { if (typeof x === 'string') { if (/^m\/\d+\./.test(x)) pfade.add(x); } else if (x && typeof x === 'object') Object.values(x).forEach(sammeln); })(einstellungen.FileReferences);
        const datei = (inhalt, pfad) => {
            const f = new File([inhalt], pfad.split('/').pop(), { type: inhalt.type });
            Object.defineProperty(f, 'webkitRelativePath', { value: pfad });
            return f;
        };
        const files = [datei(await lesen(modell), modell), ...await Promise.all([...pfade].map(async p => datei(await lesen(p), p)))];
        figur = await PIXI.live2d.Live2DModel.from(files, { autoHitTest: false, autoFocus: false, autoUpdate: true });
        figur.anchor.set(0.5, 0.5);
        app.stage.addChild(figur);
        stellen();
        window.addEventListener('resize', () => requestAnimationFrame(stellen));

        // ---------------------------------------- Maus: ansehen, verschieben, antippen
        const beruehrt = e => figur.getBounds().containsPoint(e.clientX, e.clientY);
        function antippen(e) {
            const gruppen = Object.entries(einstellungen.FileReferences.Motions || {}).filter(([n, l]) => l.length && !/^idle/i.test(n)).map(([n]) => n);
            const treffer = figur.hitTest(e.clientX, e.clientY).map(x => x.toLowerCase());
            const passend = gruppen.filter(g => treffer.some(t => g.toLowerCase().includes(t)));
            const wahl = passend.length ? passend : gruppen;
            if (wahl.length) figur.motion(wahl[Math.floor(Math.random() * wahl.length)], undefined, 3);
            if (einstellungen.FileReferences.Expressions?.length) figur.expression();
        }
        window.addEventListener('pointerdown', e => { if (beruehrt(e)) zug = { x: e.clientX, y: e.clientY, ort: ort(), weit: false }; });
        window.addEventListener('pointermove', e => {
            maus = e;
            if (werte.astrie_blick) figur.focus(e.clientX, e.clientY);
            if (!zug) return;
            const dx = e.clientX - zug.x, dy = e.clientY - zug.y;
            zug.weit ||= Math.hypot(dx, dy) > 6;
            if (!zug.weit || !werte.astrie_ziehen) return;
            const anteil = (w, g) => Math.round(Math.max(0, Math.min(100, w / g * 100)) * 10) / 10;
            werte.astrie_x = anteil(zug.ort[0] + dx, innerWidth);
            werte.astrie_y = anteil(zug.ort[1] + dy, innerHeight);
            stellen();
        });
        window.addEventListener('pointerup', e => {
            const z = zug;
            zug = null;
            if (z?.weit && werte.astrie_ziehen) window.astrieMerken?.({ astrie_x: werte.astrie_x, astrie_y: werte.astrie_y });
            else if (z && !z.weit) antippen(e);
        });

        // ---------------------------------------- Mund zur Musik: Stimmen liegen etwa zwischen 300 und 3000 Hz
        window.wallpaperRegisterAudioListener(w => {
            let s = 0;
            for (let i = 24; i < 48; i++) s += w[i] + w[64 + i];
            mundZiel = Math.min(1, s / 48 * 6);
        });
        const core = figur.internalModel.coreModel, p = core.getModel().parameters;
        const ids = figur.internalModel.motionManager.lipSyncIds, namen = (ids?.length ? ids : ['ParamMouthOpenY']).map(String);
        const stellenMund = p.ids.map((id, i) => namen.includes(id) ? i : -1).filter(i => i >= 0);
        const mundStellen = stellenMund.length ? stellenMund : [p.ids.indexOf('ParamMouthOpenY')].filter(i => i >= 0);
        figur.internalModel.on('afterMotionUpdate', () => {
            if (!werte.astrie_mund) return;
            mund += (mundZiel - mund) * 0.4;
            for (const i of mundStellen) core.setParameterValueByIndex(i, p.minimumValues[i] + (p.maximumValues[i] - p.minimumValues[i]) * mund);
        });

        // ---------------------------------------- Vorschaubild für Galerie und Login, einmal nach den ersten Bildern
        if (window.astrieVorschau) setTimeout(() => requestAnimationFrame(() => {
            const c = document.createElement('canvas'), g = c.getContext('2d'), f = Math.min(1, 1280 / innerWidth);
            c.width = Math.round(innerWidth * f);
            c.height = Math.round(innerHeight * f);
            g.fillStyle = getComputedStyle(document.body).backgroundColor;
            g.fillRect(0, 0, c.width, c.height);
            if (!hinten.hidden) {
                const m = Math.max(c.width / hinten.naturalWidth, c.height / hinten.naturalHeight), b = hinten.naturalWidth * m, h = hinten.naturalHeight * m;
                g.drawImage(hinten, (c.width - b) / 2, (c.height - h) / 2, b, h);
            }
            app.render();           // im selben Moment lesen, danach ist der Puffer wieder leer
            g.drawImage(app.canvas, 0, 0, c.width, c.height);
            c.toBlob(b => b && window.astrieVorschau(b), 'image/jpeg', 0.9);
        }), 1500);
    }

    // ================================================================== Seite zusammenbauen

    async function laufzeit(kante) {
        const A = await avatar();
        const skripte = await Promise.all(SKRIPTE.map(async name => {
            const antwort = await fetch(LIB + name);
            if (!antwort.ok) throw new Error(`${name}: ${antwort.status}`);
            return { pfad: `astrie-lib/${name}`, blob: await antwort.blob() };
        }));
        const sicher = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
        const marke = i => `<script src="astrie-lib/${SKRIPTE[i]}"></script>`;
        // Core 6 braucht dieselbe Anpassung wie beim Avatar, und zwar bevor die Engine ihn benutzt
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:#291f3d}#bild,#figur{position:fixed;inset:0;width:100%;height:100%}#bild{object-fit:cover}[hidden]{display:none}</style></head><body><img id="bild" alt="" hidden><canvas id="figur"></canvas>${marke(0)}<script>${sicher(`({ ${A._core6Anpassen} })._core6Anpassen();`)}</script>${marke(1)}${marke(2)}<script>${sicher(`window.astrieBereit = (${seite})(${JSON.stringify({ kante, modell: MODELL })});\nwindow.astrieBereit.catch(() => {});`)}</script></body></html>`;
        return [...skripte, { pfad: SEITE, blob: new Blob([html], { type: 'text/html' }) }];
    }

    window.Live2DWallpaper = { finden, vorbereiten, laufzeit, regler };
})();
