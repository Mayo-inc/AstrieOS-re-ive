/* AstrieOS – Astrie Wallpaper: Wallpaper-Ordner aus Wallpaper Engine importieren (Plan: WALLPAPER-ENGINE.md).
 *
 *   WallpaperImport.oeffnen()          Dialog: Ordner, ZIP oder Video hineinziehen → prüfen → importieren
 *   WallpaperImport.finden(dateien)    [{ pfad, blob }] → erkannte Wallpaper (ohne Oberfläche, speichert nichts)
 *
 *   Video → Live-Hintergrund · Web → abgeschottet (Web_wallpaper.js) · Szene → eigener Renderer (Szenen_renderer.js) · Live2D-Ordner (ohne project.json) → Live2D_wallpaper.js · Anwendung → geht nie
 *
 * Alles aus project.json ist fremde Eingabe: gekürzt, geprüft, nur als Text angezeigt, Pfade bleiben im Ordner.
 * Importiertes bekommt `nurLokal`: „Setup teilen“, „Zusammen gestalten“ und geteilte Sicherungen lassen es weg. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const MAX_DATEIEN = 20000;
    const MAX_ZIP = 8 * 1024 ** 3;         // entpackt
    const MAX_JSON = 2 * 1024 ** 2;
    const MAX_VORSCHAU = 30 * 1024 ** 2;
    const MAX_WEB_DATEIEN = 5000;
    const MAX_WEB = 1024 ** 3;
    const PRUEFZEIT_MS = 10000;
    const VIDEO = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv' };
    const BILD = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
    const ART_NAME = { video: 'Video', web: 'Web', scene: 'Szene', application: 'Anwendung', live2d: 'Live2D' };

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const mb = b => b >= 1e9 ? `${(b / 1e9).toFixed(2).replace('.', ',')} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;
    const endung = pfad => /\.([a-z0-9]+)$/i.exec(pfad)?.[1].toLowerCase() || '';
    const text = (wert, max) => typeof wert === 'string' ? wert.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';

    /** Pfad vereinheitlichen. null = ungültig (leer, absolut, Laufwerk oder mit „..“). */
    function pfadPruefen(roh) {
        if (typeof roh !== 'string' || roh.length > 1000 || roh.includes('\0')) return null;
        const pfad = roh.replace(/\\/g, '/');
        if (pfad.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(pfad)) return null;
        const teile = pfad.split('/').filter(t => t && t !== '.');
        return !teile.length || teile.includes('..') ? null : teile.join('/');
    }

    // ------------------------------------------------------------------ Erkennen

    async function projektLesen(ordner, projekt, nachPfad) {
        const w = { name: ordner.split('/').pop() || T('Mein Wallpaper'), art: '', status: 'fehler', grund: '', datei: null, vorschau: null };
        let daten;
        try {
            if (projekt.blob.size > MAX_JSON) throw new Error();
            daten = JSON.parse((await projekt.blob.text()).replace(/^﻿/, ''));
            if (!daten || typeof daten !== 'object' || Array.isArray(daten)) throw new Error();
        } catch {
            w.grund = T('Die project.json ist beschädigt.');
            return w;
        }
        // Windows unterscheidet Groß- und Kleinschreibung nicht – darum beim Suchen auch nicht.
        const holen = roh => {
            const pfad = pfadPruefen(roh);
            return pfad ? nachPfad.get(`${ordner ? `${ordner}/` : ''}${pfad}`.toLowerCase()) || null : null;
        };
        w.name = text(daten.title, 80) || w.name;
        // Welche Nummer im Workshop? Steht meist in der project.json, sonst heißt der Ordner so.
        w.workshop = /^\d{6,20}$/.test(String(daten.workshopid ?? '')) ? String(daten.workshopid) : ordner.split('/').reverse().find(t => /^\d{6,20}$/.test(t)) || '';
        w.art = text(daten.type, 30).toLowerCase();
        if (!w.art && VIDEO[endung(text(daten.file, 1000))]) w.art = 'video';

        // Steht keins in der project.json, liegt trotzdem oft eins im Ordner.
        const bild = holen(daten.preview) || Object.keys(BILD).map(e => holen(`preview.${e}`) || holen(`vorschau.${e}`)).find(Boolean);
        const bildTyp = bild && BILD[endung(bild.pfad)];
        if (bildTyp && bild.blob.size <= MAX_VORSCHAU) w.vorschau = new Blob([bild.blob], { type: bildTyp });

        if (w.art === 'video') {
            if (typeof daten.file !== 'string' || !daten.file.trim()) { w.grund = T('In der project.json steht keine Videodatei.'); return w; }
            if (!pfadPruefen(daten.file)) { w.grund = T('Der Pfad zur Videodatei ist nicht erlaubt.'); return w; }
            const video = holen(daten.file);
            if (!video) { w.grund = T('Die Datei „{1}“ fehlt im Ordner.', text(daten.file, 80)); return w; }
            return videoSetzen(w, video);
        }
        if (w.art === 'web') return await webSetzen(w, daten, ordner, nachPfad, holen);
        if (w.art === 'scene') {
            const fehlt = await szeneSetzen(w, daten, ordner, nachPfad);
            if (w.status === 'bereit') return w;
            if (w.vorschau) w.status = 'standbild';
            w.grund = w.vorschau
                ? T('Diese Szene kann unser Renderer noch nicht ({1}). Wir nehmen das Vorschaubild.', fehlt)
                : T('Diese Art läuft noch nicht, und ein Vorschaubild fehlt.');
            return w;
        }
        w.grund = w.art === 'application' ? T('Windows-Programme laufen nicht im Browser.') : T('Diese Wallpaper-Art kennt AstrieOS nicht.');
        return w;
    }

    /** Dateien eines Wallpapers, Pfade ab seinem Ordner */
    function dateienVon(ordner, nachPfad) {
        const ab = ordner ? ordner.length + 1 : 0;
        return [...nachPfad.values()].filter(d => !ordner || d.pfad.toLowerCase().startsWith(`${ordner.toLowerCase()}/`)).map(d => ({ pfad: d.pfad.slice(ab), blob: d.blob }));
    }

    async function szeneSetzen(w, daten, ordner, nachPfad) {
        const R = window.SzenenRenderer;
        if (!R || !window.WebWallpaper) return T('nicht geladen');
        const alle = dateienVon(ordner, nachPfad);
        if (alle.reduce((s, d) => s + d.blob.size, 0) > MAX_WEB) return T('zu groß');
        let inhalt, urteil;
        try {
            inhalt = await R.lesen(alle);
            if (!inhalt) return T('scene.pkg fehlt');
            urteil = R.pruefen(inhalt.paket);
        } catch (fehler) { return fehler?.message || T('beschädigt'); }
        w.urteil = urteil;
        if (!urteil.geht) return urteil.fehlt.slice(0, 4).map(x => T(x)).join(', ') || T('keine Bilder');
        const dateien = alle.filter(d => inhalt.lose ? inhalt.lose.includes(d.pfad) : d.pfad === inhalt.datei);
        w.groesse = dateien.reduce((s, d) => s + d.blob.size, 0);
        w.web = { einstieg: '', szene: { datei: inhalt.datei, lose: inhalt.lose }, dateien, eigenschaften: [...R.regler(urteil.hochkant), ...window.WebWallpaper.eigenschaften(daten.general).filter(e => e.name !== 'schemecolor' || urteil.farbschema)] };
        w.status = 'bereit';
        w.grund = urteil.fehlt.length ? T('Läuft mit unserem Renderer. Noch ohne: {1}.', urteil.fehlt.slice(0, 5).map(x => T(x)).join(', ')) : T('Läuft mit unserem eigenen Renderer.');
        return '';
    }

    async function webSetzen(w, daten, ordner, nachPfad, holen) {
        const einstieg = holen(daten.file || 'index.html');
        if (!einstieg || !/\.html?$/i.test(einstieg.pfad)) {
            w.grund = T('Die Datei „{1}“ fehlt im Ordner.', text(daten.file, 80) || 'index.html');
            return w;
        }
        const ab = ordner ? ordner.length + 1 : 0;
        const dateien = dateienVon(ordner, nachPfad);
        w.groesse = dateien.reduce((s, d) => s + d.blob.size, 0);
        if (dateien.length > MAX_WEB_DATEIEN || w.groesse > MAX_WEB) { w.grund = T('Dieses Wallpaper ist zu groß.'); return w; }
        w.web = { einstieg: einstieg.pfad.slice(ab), dateien, eigenschaften: window.WebWallpaper?.eigenschaften(daten.general) || [] };
        w.status = 'bereit';
        w.grund = T('Läuft abgeschottet und ohne Internet. Musik und Regler kommen mit.');
        // Bibliotheken von bekannten Verteilern holt erst der Klick auf „Importieren“
        const netz = await window.WallpaperNetz?.suchen(dateien).catch(() => null);
        if (netz?.adressen.length) {
            w.netz = netz.adressen;
            w.grund += ` ${T('Beim Import holt AstrieOS dafür einmal Dateien von {1}.', netz.hosts.slice(0, 4).join(', '))}`;
        }
        return w;
    }

    /** Ordner mit einem Live2D-Modell, ohne project.json */
    async function live2dSetzen(m, dateien) {
        const w = { name: text(m.name, 80) || 'Live2D', art: 'live2d', status: 'fehler', grund: '', datei: null, vorschau: null };
        if (!m.geht) { w.grund = T('Das ist ein altes Cubism-2-Modell (.moc). Als Wallpaper gehen nur Modelle ab Cubism 3.'); return w; }
        try {
            w.web = await window.Live2DWallpaper.vorbereiten(dateien, m.pfad);
        } catch (fehler) {
            w.grund = text(fehler?.message, 300) || T('beschädigt');
            return w;
        }
        w.groesse = w.web.dateien.reduce((s, d) => s + d.blob.size, 0);
        if (w.groesse > MAX_WEB) { w.web = null; w.grund = T('Dieses Wallpaper ist zu groß.'); return w; }
        w.status = 'bereit';
        w.grund = T('Live2D-Modell: folgt der Maus, lässt sich antippen und verschieben.');
        return w;
    }

    /** Ohne Vorschaubild: ein schlichtes Ersatzbild, damit Farben, Login und Galerie etwas haben. */
    async function ersatzbild() {
        const c = el('canvas');
        c.width = 640;
        c.height = 360;
        const g = c.getContext('2d');
        const verlauf = g.createLinearGradient(0, 0, 640, 360);
        verlauf.addColorStop(0, '#3b2a55');
        verlauf.addColorStop(1, '#120c1c');
        g.fillStyle = verlauf;
        g.fillRect(0, 0, 640, 360);
        return new Promise((ok, fehler) => c.toBlob(b => b ? ok(b) : fehler(new Error('toBlob')), 'image/png'));
    }

    function videoSetzen(w, { pfad, blob }) {
        const typ = VIDEO[endung(pfad)];
        if (!typ || !blob.size) { w.grund = blob.size ? T('Dieses Videoformat kennt AstrieOS nicht.') : T('Die Videodatei ist leer.'); return w; }
        w.datei = new Blob([blob], { type: typ });
        w.status = 'bereit';
        w.grund = T('Läuft sofort als Live-Hintergrund, mit Ton auf Wunsch.');
        return w;
    }

    async function finden(dateien) {
        const nachPfad = new Map();
        const ordnerListe = [];
        for (const d of dateien) {
            const pfad = pfadPruefen(d.pfad);
            if (!pfad || /(^|\/)__MACOSX\//.test(pfad)) continue;
            nachPfad.set(pfad.toLowerCase(), { pfad, blob: d.blob });
            if (/(^|\/)project\.json$/i.test(pfad)) ordnerListe.push(pfad.slice(0, -'project.json'.length).replace(/\/$/, ''));
        }
        // Eine project.json innerhalb eines Wallpapers gehört zu dessen Dateien und ist kein eigenes.
        const darin = (pfad, ordner) => !ordner || pfad.toLowerCase().startsWith(`${ordner.toLowerCase()}/`);
        const wurzeln = [];
        for (const o of ordnerListe.sort((a, b) => a.length - b.length)) if (!wurzeln.some(w => darin(o, w))) wurzeln.push(o);
        const gefunden = [];
        for (const o of wurzeln.sort()) gefunden.push(await projektLesen(o, nachPfad.get(`${o ? `${o}/` : ''}project.json`.toLowerCase()), nachPfad));
        const frei = [...nachPfad.values()].filter(d => !wurzeln.some(w => darin(d.pfad, w)));
        for (const m of window.Live2DWallpaper?.finden(frei) || []) gefunden.push(await live2dSetzen(m, frei));
        for (const d of nachPfad.values()) {
            if (!VIDEO[endung(d.pfad)] || wurzeln.some(w => darin(d.pfad, w))) continue;
            const name = text(d.pfad.split('/').pop().replace(/\.[^.]+$/, ''), 80) || T('Mein Wallpaper');
            gefunden.push(videoSetzen({ name, art: 'video', status: 'fehler', grund: '', datei: null, vorschau: null }, d));
        }
        return gefunden;
    }

    /** Kann dieser Browser das Video zeigen? Lieber jetzt eine klare Meldung als später ein schwarzes Bild. */
    function videoPruefen(blob) {
        return new Promise(fertig => {
            const url = URL.createObjectURL(blob);
            const video = document.createElement('video');
            let uhr = 0;
            const ende = ok => {
                window.clearTimeout(uhr);
                video.onloadeddata = video.onerror = null;
                video.removeAttribute('src');
                video.load();
                URL.revokeObjectURL(url);
                fertig(ok);
            };
            uhr = window.setTimeout(() => ende(false), PRUEFZEIT_MS);
            video.muted = true;
            video.preload = 'auto';
            video.onloadeddata = () => ende(video.videoWidth > 0);
            video.onerror = () => ende(false);
            video.src = url;
        });
    }

    // ------------------------------------------------------------------ Dateien einsammeln

    /** FileSystemEntry (Drag & Drop) → [{ pfad, blob }] */
    async function eintraegeLesen(eintraege) {
        const aus = [];
        const lesen = async (eintrag, praefix) => {
            if (aus.length >= MAX_DATEIEN) throw new Error(T('Das sind zu viele Dateien (höchstens {1}).', MAX_DATEIEN));
            if (eintrag.isFile) {
                aus.push({ pfad: praefix + eintrag.name, blob: await new Promise((ok, fehler) => eintrag.file(ok, fehler)) });
            } else if (eintrag.isDirectory) {
                const leser = eintrag.createReader();
                for (;;) {
                    const teil = await new Promise((ok, fehler) => leser.readEntries(ok, fehler));
                    if (!teil.length) break;
                    for (const kind of teil) await lesen(kind, `${praefix}${eintrag.name}/`);
                }
            }
        };
        for (const e of eintraege) await lesen(e, '');
        return aus;
    }

    async function zipsAuspacken(dateien) {
        if (dateien.length > MAX_DATEIEN) throw new Error(T('Das sind zu viele Dateien (höchstens {1}).', MAX_DATEIEN));
        const aus = [];
        for (const d of dateien) {
            // Nur ZIPs, die direkt gewählt wurden. Eine ZIP in einem Ordner gehört zu dessen Wallpaper.
            if (!/\.zip$/i.test(d.pfad) || d.pfad.includes('/')) { aus.push(d); continue; }
            if (!window.AstrieMods?._zipLesen) throw new Error(T('ZIP-Dateien können gerade nicht gelesen werden.'));
            const name = d.pfad.slice(0, -4);
            for (const e of await AstrieMods._zipLesen(d.blob, MAX_ZIP)) {
                const innen = pfadPruefen(e.name);
                if (innen) aus.push({ pfad: `${name}/${innen}`, blob: e.blob });
            }
            if (aus.length > MAX_DATEIEN) throw new Error(T('Das sind zu viele Dateien (höchstens {1}).', MAX_DATEIEN));
        }
        return aus;
    }

    /**
     * Ein Wallpaper aus finden() in die Galerie legen, ohne es einzustellen → der neue Eintrag, null = abgebrochen.
     * netz: false lädt nichts nach (die Android-App sperrt das Internet hier); fehlt(hosts) meldet, was nicht kam.
     */
    async function speichern(w, { abgebrochen = () => false, fehlt = () => {}, netz = true } = {}) {
        const standbild = w.status === 'standbild' || Boolean(w.web);
        if (w.netz && !w.web.netz && netz) {
            const n = await window.WallpaperNetz.holen(w.web.dateien, w.netz, { abgebrochen });
            if (abgebrochen()) return null;
            w.web = { ...w.web, netz: n.netz, dateien: [...w.web.dateien, ...n.dateien] };
            if (n.fehlt.length) fehlt(n.fehlt);
        }
        const bild = w.vorschau || (w.web ? await ersatzbild() : null);
        return window.Nutzerspeicher.importiereWallpaper({
            name: w.name,
            blob: standbild ? bild : w.datei,
            type: !standbild ? 'video' : bild.type === 'image/gif' ? 'live' : 'static',
            vorschau: standbild ? null : w.vorschau,
            web: w.web,
            // Läuft es nicht, soll die Galerie das auch sagen.
            info: w.status === 'standbild' ? { nur: true, ...(w.art === 'scene' ? { art: 'szene' } : w.art === 'web' ? { art: 'web' } : {}), geht: w.urteil?.fehlt?.length ? [['teils', 'Noch ohne: {1}', w.urteil.fehlt.slice(0, 5).join(', ')]] : [] } : null
        });
    }

    // ------------------------------------------------------------------ Dialog

    function oeffnen() {
        const S = window.Sicherung;
        const N = window.Nutzerspeicher;
        if (!S || !N || S._laeuft) return;
        const d = S._dialog(T('Aus Wallpaper Engine importieren'), T('Videos, Web-Wallpaper und einfache Szenen laufen sofort'));
        d.huelle.classList.add('Wi');
        let gefunden = [];
        let lauf = 0;                       // nur die zuletzt gewählten Dateien zählen
        let urls = [];
        const offen = () => S._d === d;
        const urlsWeg = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };

        const ablage = el('button', 'Wi-ablage');
        ablage.type = 'button';
        ablage.append(el('b', '', T('Ordner hierher ziehen')), el('span', '', T('Wallpaper-Ordner mit project.json, Live2D-Modell, ZIP oder ein einzelnes Video')));
        const waehlen = el('div', 'Wi-waehlen');
        const liste = el('ul', 'Wi-liste');
        liste.setAttribute('aria-live', 'polite');
        const hilfe = el('details', 'Sg-nicht');
        hilfe.append(el('summary', '', T('Wo liegt der Ordner?')),
            el('p', '', T('Wallpaper in Steam abonnieren, dann in Wallpaper Engine per Rechtsklick „Im Explorer öffnen“. Er liegt hier:')),
            el('code', 'Wi-pfad', 'steamapps/workshop/content/431960/…'));
        const recht = el('div', 'Sg-hinweis');
        recht.append(el('p', '', T('Importierte Wallpaper gehören ihren Erstellern. Sie bleiben in diesem Browser und gehen bei „Setup teilen“ nicht mit.')));
        const summe = el('span', 'Sg-summe');
        const los = S._knopf(T('Importieren'), 'haupt', () => importieren());
        d.fuss.append(summe, S._knopf(T('Abbrechen'), 'leise', () => S._abbrechenOderSchliessen()), los);

        const dialogOeffnen = ordner => {
            const input = el('input');
            input.type = 'file';
            if (ordner) input.webkitdirectory = true;
            else { input.multiple = true; input.accept = '.zip,video/*,.mkv,.wmv,.avi'; }
            input.addEventListener('change', () => {
                const dateien = [...input.files].map(f => ({ pfad: f.webkitRelativePath || f.name, blob: f }));
                if (dateien.length) pruefen(async () => dateien);
            });
            input.click();
        };
        ablage.addEventListener('click', () => dialogOeffnen(true));
        waehlen.append(S._knopf(T('Ordner wählen'), 'klein', () => dialogOeffnen(true)), S._knopf(T('ZIP oder Video wählen'), 'klein', () => dialogOeffnen(false)));
        const aktivBox = el('label', 'Ws-aktiv'), aktivieren = el('input');
        aktivieren.type = 'checkbox';
        aktivieren.checked = true;
        aktivBox.append(aktivieren, el('span', '', T('Nach dem Import gleich als Hintergrund nehmen')));
        aktivBox.hidden = true;
        d.inhalt.append(ablage, waehlen, liste, aktivBox, hilfe, recht);
        let inKarte = false;                // das gesuchte Wallpaper steht schon oben beim Workshop-Link
        const ws = window.WallpaperWorkshop?.ansicht({
            mb, ablage, waehlen, knopf: (...a) => S._knopf(...a), zipWaehlen: () => dialogOeffnen(false),
            geaendert: () => { if (!ws) return; hilfe.hidden = !ws.hilfeNoetig(); if (!gefunden.length) summe.textContent = ws.summe(); }
        });
        if (ws) d.inhalt.prepend(ws.element);

        // Im ganzen Dialog annehmen: Neben die Fläche gezogen würde der Browser die Datei sonst öffnen.
        d.huelle.addEventListener('dragover', e => {
            e.preventDefault();
            e.stopPropagation();
            if (!S._laeuft) ablage.classList.add('drueber');
        });
        d.huelle.addEventListener('dragleave', e => { if (!d.huelle.contains(e.relatedTarget)) ablage.classList.remove('drueber'); });
        d.huelle.addEventListener('drop', e => {
            e.preventDefault();
            e.stopPropagation();
            ablage.classList.remove('drueber');
            if (S._laeuft) return;
            // Muss sofort passieren: Nach dem Ereignis ist dataTransfer leer.
            const eintraege = [...(e.dataTransfer?.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
            const dateien = [...(e.dataTransfer?.files || [])].map(f => ({ pfad: f.name, blob: f }));
            const link = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '';
            if (!eintraege.length && !dateien.length && ws?.link(link.split('\n')[0])) return;
            if (eintraege.length) pruefen(() => eintraegeLesen(eintraege));
            else if (dateien.length) pruefen(async () => dateien);
        });

        async function pruefen(holen) {
            const meiner = ++lauf;
            const aktuell = () => meiner === lauf && offen();
            gefunden = [];
            inKarte = false;
            zeichnen(T('Wird geprüft …'));
            try {
                const neu = await finden(await zipsAuspacken(await holen()));
                for (const w of neu) {
                    if (!aktuell()) return;
                    if (w.datei && w.status === 'bereit' && !await videoPruefen(w.datei)) {
                        w.status = w.vorschau ? 'standbild' : 'fehler';
                        w.grund = w.vorschau ? T('Dein Browser kann dieses Video nicht abspielen. Wir nehmen das Vorschaubild.') : T('Dein Browser kann dieses Video nicht abspielen (meist H.265). Wandle es in WebM um.');
                    }
                }
                if (!aktuell()) return;
                gefunden = neu;
                inKarte = Boolean(ws?.eintraege(neu));
                zeichnen(neu.length ? '' : T('Kein Wallpaper gefunden. Im Ordner muss eine project.json, ein Live2D-Modell oder ein Video liegen.'));
            } catch (fehler) {
                if (aktuell()) zeichnen(fehler?.message || T('Die Dateien konnten nicht gelesen werden.'));
            }
        }

        function zeichnen(meldung) {
            urlsWeg();
            liste.replaceChildren();
            for (const w of gefunden) {
                const zeile = el('li', `Wi-eintrag ${w.status}`);
                const bild = el('span', 'Wi-bild');
                if (w.vorschau) {
                    const img = el('img');
                    const url = URL.createObjectURL(w.vorschau);
                    urls.push(url);
                    img.alt = '';
                    img.src = url;
                    bild.append(img);
                }
                const info = el('div', 'Wi-info');
                const name = el('b');
                const titel = el('span', 'Wi-name', w.name);
                titel.translate = false;           // Titel gehören dem Ersteller
                name.append(titel, ' ', el('i', '', T(ART_NAME[w.art] || 'Unbekannt')));
                info.append(name, el('span', '', w.status === 'bereit' ? `${w.grund} (${mb(w.web ? w.groesse : w.datei.size)})` : w.grund));
                zeile.append(bild, info, el('em', '', w.status === 'bereit' ? T('Bereit') : w.status === 'standbild' ? T('Nur Standbild') : T('Geht nicht')));
                liste.append(zeile);
            }
            const zahl = s => gefunden.filter(w => w.status === s).length;
            const gut = zahl('bereit') + zahl('standbild');
            summe.textContent = meldung || (gefunden.length ? T('{1} vollständig, {2} als Standbild, {3} übersprungen', zahl('bereit'), zahl('standbild'), zahl('fehler')) : '');
            liste.hidden = inKarte;
            aktivBox.hidden = gefunden.length !== 1 || !gut;
            if (!summe.textContent && ws) summe.textContent = ws.summe();
            los.disabled = !gut;
            los.textContent = gut ? T('{1} importieren', gut) : T('Importieren');
        }

        async function importieren() {
            const auswahl = gefunden.filter(w => w.status !== 'fehler');
            if (!auswahl.length || S._laeuft) return;
            lauf++;
            urlsWeg();
            S._laeuft = true;
            const signal = S._signal = { abgebrochen: false };
            const ids = [];
            const fehler = [];
            try {
                const f = S._fortschritt(T('Wird importiert …'));
                for (const [i, w] of auswahl.entries()) {
                    if (signal.abgebrochen) break;
                    f.setzen(i / auswahl.length, w.name);
                    try {
                        const eintrag = await speichern(w, { abgebrochen: () => signal.abgebrochen, fehlt: hosts => fehler.push(T('„{1}“: Von {2} kamen nicht alle Dateien. Vielleicht fehlt etwas im Bild.', w.name, hosts.join(', '))) });
                        if (!eintrag) break;
                        ids.push(eintrag.id);
                    } catch (e) {
                        console.error('[Wallpaper_import]', e);
                        fehler.push(e?.name === 'QuotaExceededError' ? T('„{1}“: Im Browser ist nicht genug Speicherplatz frei.', w.name) : T('„{1}“ konnte nicht gespeichert werden.', w.name));
                    }
                }
                // Ein einzelnes Wallpaper will man gleich sehen. Bei mehreren wählt man selbst in der Galerie.
                if (auswahl.length === 1 && ids.length === 1 && aktivieren.checked && !await N.setzeWallpaperAlsAktiv(ids[0])) fehler.push(T('Hintergrund konnte nicht geladen oder gespeichert werden.'));
            } finally {
                S._laeuft = false;
                if (offen()) S._schliessen();
            }
            const E = window.EinstellungenHintergrund || (typeof EinstellungenHintergrund !== 'undefined' ? EinstellungenHintergrund : null);
            E?._renderWallpaperListe();
            if (ids.length) E?._showSuccess(ids.length === 1 ? T('1 Wallpaper importiert!') : T('{1} Wallpaper importiert!', ids.length));
            if (fehler.length) E?._showError(fehler.slice(0, 3).join(' '));
        }

        zeichnen('');
        ablage.focus();
    }

    window.WallpaperImport = { oeffnen, finden, zipsAuspacken, speichern, pfadPruefen, ersatzbild };
})();
