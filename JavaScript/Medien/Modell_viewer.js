/* 3D-Viewer für den Dateimanager: .glb, .gltf, .obj (+ .mtl) und .stl.
 *
 * Zeichnet mit der 3D-Ebene des Astrie frameworks (JavaScript/Astrie framework/Szene3d.js, darunter Three.js).
 * Gehören zu einem Modell weitere Dateien (.bin, Texturen, .mtl), müssen sie im selben Ordner liegen.
 * Bedienung: ziehen = drehen, rechte Maustaste/Shift = verschieben, Mausrad/zwei Finger = zoomen. */
const ModellViewer = {
    SZENE: '/JavaScript/Astrie framework/Szene3d.js',
    STIL: '/ui/Ui_css/Modell-viewer.css',

    /**
     * @param {{ entry, viewer: HTMLElement, windowId: string, geschwister: Array<{name, blob}>,
     *           onClose: (fn: Function) => void, onDownload: Function }} optionen
     */
    async create({ entry, viewer, windowId, geschwister = [], onClose, onDownload }) {
        this._stilLaden();
        const el = (tag, klasse, text) => {
            const node = document.createElement(tag);
            if (klasse) node.className = klasse;
            if (text != null) node.textContent = text;
            return node;
        };
        const knopf = (text, titel, klick) => {
            const b = el('button', 'Mv-knopf', text);
            b.type = 'button';
            b.title = titel;
            b.addEventListener('click', klick);
            return b;
        };

        const root = el('div', 'Mv');
        const canvas = el('canvas', 'Mv-canvas');
        canvas.setAttribute('aria-label', `3D-Ansicht von ${entry.name}`);
        const lade = el('div', 'Mv-lade');
        const ladeText = el('span', null, '3D-Modell wird geladen …');
        lade.append(el('i', 'Mv-kreisel'), ladeText);
        const info = el('div', 'Mv-info');
        info.hidden = true;
        const hinweis = el('div', 'Mv-hinweis', 'Ziehen: drehen · Rechtsklick: verschieben · Mausrad: zoomen');
        const marke = el('div', 'Mv-marke', '3D · Astrie framework');
        const leiste = el('div', 'Mv-leiste');
        leiste.hidden = true;
        root.append(canvas, lade, info, hinweis, marke, leiste);
        viewer.replaceChildren(root);

        const fehler = text => {
            lade.classList.add('ist-fehler');
            lade.querySelector('.Mv-kreisel')?.remove();
            ladeText.textContent = text;
            hinweis.hidden = true;
        };

        if (!window.AstrieSzene3d) {
            try {
                await window.AstrieRuntime.loadScript(this.SZENE);
            } catch {
                return fehler('Die 3D-Ebene konnte nicht geladen werden.');
            }
        }
        if (!AstrieSzene3d.webgl2()) return fehler('Dein Browser hat kein WebGL2 – ohne geht 3D leider nicht.');

        let szene;
        try {
            szene = await AstrieSzene3d.erstellen(canvas);
        } catch (error) {
            console.error('[3D-Viewer] Szene konnte nicht erstellt werden:', error);
            return fehler('Three.js konnte nicht geladen werden. Bist du offline?');
        }
        // Fenster schon zu, während geladen wurde?
        if (!window.WindowManager?.windows?.[windowId]) return szene.freigeben();
        onClose?.(() => szene.freigeben());

        let daten;
        try {
            daten = await szene.modellLaden({ name: entry.name, blob: entry.blob }, geschwister);
        } catch (error) {
            console.error('[3D-Viewer] Modell konnte nicht geladen werden:', error);
            szene.freigeben(); // Kontext sofort zurückgeben, das Fenster zeigt nur noch die Meldung
            return fehler(`„${entry.name}“ konnte nicht geöffnet werden. ${error?.message || ''}`.trim());
        }
        if (szene.freigegeben) return;
        lade.hidden = true;

        // Infos oben links
        const zahl = n => n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mio.` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n.toLocaleString((window.Sprache?.locale || 'de-DE'));
        const teile = [
            `${zahl(daten.dreiecke)} Dreiecke`,
            `${zahl(daten.punkte)} Punkte`,
            daten.materialien ? `${daten.materialien} ${daten.materialien === 1 ? 'Material' : 'Materialien'}` : null,
            daten.texturen ? `${daten.texturen} ${daten.texturen === 1 ? 'Textur' : 'Texturen'}` : null
        ].filter(Boolean);
        info.replaceChildren(el('b', null, entry.name), el('span', null, teile.join(' · ')));
        info.hidden = false;

        // Bedienleiste
        let drehen = false;
        let gitter = false;
        const drehKnopf = knopf('Drehen', 'Langsam von selbst drehen', () => {
            drehen = !drehen;
            szene.automatischDrehen(drehen);
            drehKnopf.setAttribute('aria-pressed', String(drehen));
        });
        drehKnopf.setAttribute('aria-pressed', 'false');
        const gitterKnopf = knopf('Drahtgitter', 'Nur die Kanten zeigen', () => {
            gitter = !gitter;
            szene.drahtgitter(gitter);
            gitterKnopf.setAttribute('aria-pressed', String(gitter));
        });
        gitterKnopf.setAttribute('aria-pressed', 'false');
        leiste.append(
            knopf('Ansicht', 'Kamera zurücksetzen', () => szene.ansichtZuruecksetzen()),
            drehKnopf,
            gitterKnopf
        );

        if (daten.animationen.length) {
            const auswahl = el('select', 'Mv-auswahl');
            auswahl.title = 'Animation';
            daten.animationen.forEach((name, index) => auswahl.append(new Option(name, String(index))));
            let pause = false;
            const pauseKnopf = knopf('Pause', 'Animation anhalten', () => {
                pause = !pause;
                szene.pausieren(pause);
                pauseKnopf.textContent = pause ? 'Abspielen' : 'Pause';
            });
            auswahl.addEventListener('change', () => {
                pause = false;
                pauseKnopf.textContent = 'Pause';
                szene.animation(Number(auswahl.value));
            });
            leiste.append(el('span', 'Mv-trenner'), auswahl, pauseKnopf);
        }

        leiste.append(
            el('span', 'Mv-luecke'),
            knopf('Bild speichern', 'Aktuelle Ansicht als PNG speichern', async () => {
                const blob = await szene.bild();
                if (!blob) return;
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `${entry.name.replace(/\.[^.]+$/, '')}.png`;
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }),
            knopf('Herunterladen', 'Modell-Datei herunterladen', () => onDownload?.())
        );
        leiste.hidden = false;

        // Hinweis verschwindet nach dem ersten Anfassen
        canvas.addEventListener('pointerdown', () => hinweis.classList.add('ist-weg'), { once: true });
        canvas.addEventListener('wheel', () => hinweis.classList.add('ist-weg'), { once: true, passive: true });
        window.dispatchEvent(new CustomEvent('astrie-3d-geoeffnet', { detail: { name: entry.name, ...daten } }));
        return szene;
    },

    _stilLaden() {
        if (document.querySelector('link[data-modell-viewer]')) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = this.STIL;
        link.dataset.modellViewer = 'true';
        document.head.append(link);
    }
};

window.ModellViewer = ModellViewer;
