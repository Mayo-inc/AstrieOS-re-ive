/* AstrieOS – „Deine Hintergründe“ (Einstellungen › Display).
 *
 *   Hintergruende.zeichnen()      Galerie, aktiver Hintergrund, Filter, Info-Feld und Speicher neu aufbauen
 *   Hintergruende.info(id)        Angaben zu einem Hintergrund: rechts daneben oder, wenn es eng ist, als Dialog
 *   Hintergruende.vorschaubild(blob, type)   kleines JPEG für die Galerie
 *
 * Einstellen und Löschen macht weiter EinstellungenHintergrund (Einstellungen.js), gespeichert wird im Nutzerspeicher.
 * Größe, Auflösung und „Was läuft davon?“ werden einmal nachgesehen und im Eintrag unter `info` gemerkt:
 *   { v, b, h, geht: [[stand, text, …werte]], wetter, nur, art } – `nur`: Es gibt bloß das Vorschaubild, `art` sagt, was es eigentlich ist.
 * Titel und Dateien sind fremd: nur textContent, nie innerHTML. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const ns = () => window.Nutzerspeicher;
    const E = () => window.EinstellungenHintergrund;
    const el = (tag, klasse, text) => { const n = document.createElement(tag); if (klasse) n.className = klasse; if (text != null) n.textContent = text; return n; };
    const knopf = (klasse, text, fn) => { const k = el('button', klasse, text); k.type = 'button'; k.addEventListener('click', fn); return k; };
    const VERSION = 1;

    /** Arten: Name, Mehrzahl für den Filter, womit es läuft, Erklärung */
    const ARTEN = {
        bild: ['Bild', 'Bilder', 'Direkt im Browser', 'Ein Standbild. Braucht nach dem Laden keine Leistung.'],
        gif: ['GIF', 'GIFs', 'Direkt im Browser', 'Ein bewegtes Bild ohne Ton.'],
        video: ['Video', 'Videos', 'Direkt im Browser', 'Ein Film in Schleife, auf Wunsch mit Ton.'],
        web: ['Web', 'Web', 'Eigener Rahmen', 'Eine kleine Webseite. Reagiert oft auf Maus und Musik. Läuft abgeschottet, ohne Internet.'],
        szene: ['Szene', 'Szenen', 'Astrie-Renderer', 'Ebenen, Partikel, Figuren und Skripte aus Wallpaper Engine. Unser eigener Renderer zeichnet sie.'],
        live2d: ['Live2D', 'Live2D', 'Astrie-Renderer', 'Eine Figur, die dir nachschaut und auf Klicks reagiert.']
    };
    const artVon = w => ARTEN[w.info?.art] ? w.info.art : w.web ? (w.web.szene ? 'szene' : w.web.live2d ? 'live2d' : 'web') : w.type === 'video' ? 'video' : w.type === 'live' ? 'gif' : 'bild';
    const laeuftMit = w => w.info?.nur ? T('Nur Vorschaubild') : T(ARTEN[artVon(w)][2]);
    const zahl = (n, stellen) => n.toLocaleString(window.Sprache?.aktuell || document.documentElement.lang || 'de', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
    const mb = b => b >= 1e9 ? `${zahl(b / 1e9, 1)} GB` : b >= 1e5 ? `${zahl(b / 1e6, b < 1e8 ? 1 : 0)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`;
    const massText = w => w.info?.b ? `${w.info.b} × ${w.info.h}` : ['web', 'live2d'].includes(artVon(w)) ? T('Passt sich an') : '';
    const eigeneDatei = w => String(w.url).startsWith('indexeddb:') ? String(w.url).slice('indexeddb:'.length) : '';

    // ------------------------------------------------------------------ Nachsehen, was in einem Hintergrund steckt

    /** Breite und Höhe aus den ersten Bytes, ohne das Bild zu entpacken → [b, h] oder null */
    async function bildMass(blob) {
        const v = new DataView(await blob.slice(0, 262144).arrayBuffer()), n = v.byteLength;
        if (n < 30) return null;
        if (v.getUint32(0) === 0x89504E47) return [v.getUint32(16), v.getUint32(20)];
        if (v.getUint32(0) === 0x47494638) return [v.getUint16(6, true), v.getUint16(8, true)];
        if (v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
            const art = v.getUint32(12), u24 = p => v.getUint16(p, true) | v.getUint8(p + 2) << 16;
            if (art === 0x56503858) return [u24(24) + 1, u24(27) + 1];
            if (art === 0x56503820) return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
            if (art === 0x5650384C) { const b = v.getUint32(21, true); return [(b & 0x3fff) + 1, (b >> 14 & 0x3fff) + 1]; }
        }
        if (v.getUint16(0) === 0xFFD8) for (let p = 2; p + 9 < n;) {
            if (v.getUint8(p) !== 0xFF) return null;
            const m = v.getUint8(p + 1);
            if (m === 0xFF) { p++; continue; }
            if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return [v.getUint16(p + 7), v.getUint16(p + 5)];
            p += 2 + v.getUint16(p + 2);
        }
        return null;
    }
    const alsJpeg = (quelle, b, h) => {
        const f = Math.min(1, 640 / b), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(b * f)); c.height = Math.max(1, Math.round(h * f));
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(quelle, 0, 0, c.width, c.height);
        return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
    };
    /** Erstes Bild eines Videos → { b, h, bild } */
    function ausVideo(blob) {
        const v = document.createElement('video'), url = URL.createObjectURL(blob);
        v.muted = v.playsInline = true;
        v.preload = 'auto';
        return new Promise((ok, nein) => {
            const uhr = setTimeout(() => nein(new Error('Zeit')), 15000);
            v.onerror = () => { clearTimeout(uhr); nein(new Error('Video')); };
            v.onloadeddata = () => { v.onseeked = async () => { clearTimeout(uhr); ok({ b: v.videoWidth, h: v.videoHeight, bild: await alsJpeg(v, v.videoWidth, v.videoHeight).catch(() => null) }); }; v.currentTime = Math.min(1, (v.duration || 2) / 2); };
            v.src = url;
        }).finally(() => { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); });
    }
    async function vorschaubild(blob, type = 'static') {
        if (type === 'video') return (await ausVideo(blob)).bild;
        const bild = await createImageBitmap(blob);
        try { return await alsJpeg(bild, bild.width, bild.height); } finally { bild.close(); }
    }

    /** Was eine Szene kann, aus SzenenRenderer.pruefen() */
    function ausSzene(u) {
        const geht = [['ja', u.partikel ? 'Ebenen und Partikel' : 'Ebenen']];
        if (u.figuren) geht.push(['ja', 'Bewegliche Figuren mit Knochen']);
        if (u.texte) geht.push(['ja', 'Texte, Uhr und Datum']);
        if (u.skripte) geht.push(['ja', 'Skripte, abgeschottet']);
        if (u.musik) geht.push(['ja', 'Reagiert auf deine Musik']);
        if (u.toene) geht.push(['ja', 'Eigene Töne, wenn der Ton an ist']);
        if (u.fehlt.length) geht.push(['teils', 'Noch ohne: {1}', u.fehlt.slice(0, 5).join(', ')]);
        return { b: u.breite || 0, h: u.hoehe || 0, geht };
    }
    async function ausWeb(paket) {
        let text = '';
        for (const d of paket.dateien || []) if (/\.(m?js|html?)$/i.test(d.pfad) && d.blob.size < 4e6 && text.length < 2e7) text += await d.blob.text();
        const geht = [['ja', 'Animation und Maus']], wetter = /api\.open-meteo\.com|astrieWallpaper[\s\S]{0,40}wetter/.test(text);
        if (paket.eigenschaften?.length) geht.push(['ja', 'Eigene Regler']);
        if (/wallpaperRegisterAudioListener/.test(text)) geht.push(['ja', 'Reagiert auf deine Musik']);
        if (/wallpaperRegisterMediaPropertiesListener/.test(text)) geht.push(['ja', 'Liedtitel und Cover']);
        if (wetter) geht.push(['teils', 'Wetter, wenn Live-Daten an sind']);
        geht.push(['nein', 'Eigenes Internet, absichtlich gesperrt']);
        return { geht, wetter };
    }

    /** Einmal nachsehen und im Eintrag merken */
    async function nachsehen(w) {
        const art = artVon(w), datei = eigeneDatei(w);
        let info = { ...w.info };
        const neu = {};
        try {
            if (info.nur) { const blob = datei && await ns()._loadWallpaperBlob(datei); [info.b, info.h] = blob && await bildMass(blob) || [0, 0]; } else if (art === 'szene') {
                const p = await ns().ladeWebPaket(w.id), inhalt = p && await window.SzenenRenderer.lesen(p.dateien);
                if (inhalt) info = { ...info, ...ausSzene(window.SzenenRenderer.pruefen(inhalt.paket)) };
            } else if (art === 'web') {
                const p = await ns().ladeWebPaket(w.id);
                if (p) info = { ...info, ...await ausWeb(p) };
            } else if (art === 'live2d') info.geht = [['ja', 'Blick folgt der Maus'], ['ja', 'Figur verschieben und vergrößern']];
            else if (datei) {
                const blob = await ns()._loadWallpaperBlob(datei);
                let klein = null;
                if (art === 'video') { const v = await ausVideo(blob); [info.b, info.h, klein] = [v.b, v.h, v.bild]; } else {
                    [info.b, info.h] = await bildMass(blob) || [0, 0];
                    if (art === 'bild' && blob.size > 4e5) klein = await vorschaubild(blob);
                }
                // Die Galerie lud bisher jedes Bild in voller Größe und ließ jedes Video laufen.
                if (klein && (w.thumbnail === w.url || !String(w.thumbnail).startsWith('indexeddb:'))) {
                    await ns()._storeWallpaperBlob(`${w.id}_vorschau`, klein, 'static');
                    neu.thumbnail = `indexeddb:${w.id}_vorschau`;
                }
            }
        } catch (fehler) { console.warn('[Hintergruende]', w.name, fehler); }
        info.v = VERSION;
        ns().merkeWallpaper(w.id, { ...neu, info });
        return { ...w, ...neu, info };
    }
    const gehtListe = w => w.info?.nur ? [['nein', 'Unser Renderer kann ihn noch nicht. Du siehst das Vorschaubild.'], ...(w.info.geht || [])]
        : w.info?.geht || { video: [['ja', 'Video in Schleife'], ['ja', 'Ton, wenn er eingeschaltet ist']], gif: [['ja', 'Bewegtes Bild ohne Ton']] }[artVon(w)] || [['ja', 'Standbild']];
    function leistung(w) {
        const art = artVon(w);
        if (art === 'bild' || w.info?.nur) return T('Keine');
        if (art === 'gif') return T('Gering');
        if (art === 'video') return T('Mittel');
        const s = w.web.stufe;
        return !Number.isInteger(s) ? T('Noch nicht gemessen') : s === 0 ? T('Läuft in voller Schärfe') : T('Läuft vereinfacht, damit es flüssig bleibt');
    }
    const quelleVon = w => w.quelle?.art === 'wallhaven' || /wallhaven/.test(w.url) ? 'Wallhaven' : w.web?.live2d ? T('Eigener Modellordner') : w.web || w.info?.nur || w.nurLokal ? 'Wallpaper Engine' : T('Selbst hochgeladen');

    // ------------------------------------------------------------------ Zeichnen

    let filter = 'alle', ordnung = 'neu', gewaehlt = null, groessen = new Map(), lauf = 0, arbeitet = false;
    const bilder = new Map();           // Adresse der Vorschau → fertige URL
    const wurzel = () => document.querySelector('.Hg');
    const teil = name => wurzel()?.querySelector(`[data-hg="${name}"]`);

    async function vorschauUrl(w) {
        const quelle = w.thumbnail || w.url;
        if (!bilder.has(quelle)) bilder.set(quelle, await ns().resolveWallpaperUrl(quelle).catch(() => ''));
        return bilder.get(quelle);
    }

    const Hintergruende = {
        vorschaubild, bildMass, ausSzene,

        async zeichnen() {
            if (!ns() || !wurzel()) return;
            this._binden();
            if (ns()._wallpaperStorageReady) await ns()._wallpaperStorageReady;
            const nr = ++lauf, liste = ns().ladeWallpaperListe();
            groessen = await ns().wallpaperGroessen().catch(() => new Map());
            if (nr !== lauf || !wurzel()) return;
            if (!liste.some(w => w.id === gewaehlt)) gewaehlt = (liste.find(w => w.isCurrent) || liste[0])?.id || null;
            this._aktiv(liste.find(w => w.isCurrent));
            this._filter(liste);
            await this._karten(liste);
            if (nr !== lauf) return;
            this._speicher(liste);
            this._infoFeld();
            this._live();
            this._nachholen();
        },

        _binden() {
            const w = wurzel();
            if (w.dataset.gebunden) return;
            w.dataset.gebunden = 'true';
            teil('ordnung').addEventListener('change', e => { ordnung = e.target.value; this._karten(ns().ladeWallpaperListe()); });
            teil('erklaeren').addEventListener('click', e => {
                const an = teil('arten').hidden;
                teil('arten').hidden = !an;
                e.currentTarget.setAttribute('aria-expanded', String(an));
                if (an && !teil('arten').childElementCount) teil('arten').append(...Object.values(ARTEN).map(([name, , mit, text]) => { const d = el('div'); d.append(el('b', '', T(name)), el('span', '', T(text)), el('em', '', T(mit))); return d; }));
            });
            teil('aktiv-info').addEventListener('click', () => { const a = ns().ladeWallpaperListe().find(x => x.isCurrent); if (a) this.info(a.id); });
            window.addEventListener('astrie-live-daten', () => { window.WebWallpaper?.liveAuffrischen?.(); if (wurzel()) { this._live(); this._infoFeld(); } });
        },

        async _aktiv(w) {
            const bild = teil('aktiv-bild');
            teil('aktiv-name').textContent = w ? String(w.name || 'Wallpaper') : T('Standard-Hintergrund');
            teil('aktiv-name').translate = !w?.nurLokal;
            teil('aktiv-angaben').textContent = w ? this._angaben(w).join(' · ') : T('Kommt mit AstrieOS');
            teil('aktiv-info').hidden = !w;
            const url = w ? await vorschauUrl(w) : document.querySelector('.Desktop-wallpaper')?.currentSrc || '';
            if (url) bild.src = url;
            bild.hidden = !url;
        },
        _angaben(w) { const b = groessen.get(w.id); return [T(ARTEN[artVon(w)][0]), b && mb(b), massText(w), laeuftMit(w)].filter(Boolean); },

        _filter(liste) {
            const anzahl = {};
            for (const w of liste) anzahl[artVon(w)] = (anzahl[artVon(w)] || 0) + 1;
            if (filter !== 'alle' && !anzahl[filter]) filter = 'alle';
            const feld = teil('filter');
            feld.hidden = Object.keys(anzahl).length < 2;
            feld.replaceChildren(...[['alle', T('Alle'), liste.length], ...Object.keys(ARTEN).filter(a => anzahl[a]).map(a => [a, T(ARTEN[a][1]), anzahl[a]])].map(([id, name, n]) => {
                const k = knopf('Hg-pille', name, () => { filter = id; const l = ns().ladeWallpaperListe(); this._filter(l); this._karten(l); });
                k.append(el('small', '', String(n)));
                k.setAttribute('aria-pressed', String(filter === id));
                return k;
            }));
        },

        async _karten(liste) {
            const raster = teil('raster');
            if (!raster) return;
            if (!liste.length) {
                const leer = el('div', 'Hintergrund-leer');
                leer.append(el('b', '', T('Hier ist noch Platz')), el('span', '', T('Lade ein Bild oder Video hoch, hol dir eins von Wallhaven oder importiere deine Wallpaper aus Wallpaper Engine.')));
                raster.replaceChildren(leer);
                return;
            }
            let zeigen = liste.filter(w => filter === 'alle' || artVon(w) === filter);
            if (ordnung === 'gross') zeigen = [...zeigen].sort((a, b) => (groessen.get(b.id) || 0) - (groessen.get(a.id) || 0));
            if (ordnung === 'name') zeigen = [...zeigen].sort((a, b) => String(a.name).localeCompare(String(b.name)));
            raster.replaceChildren(...zeigen.map(w => this._karte(w)));
        },

        _karte(w) {
            const art = artVon(w), name = String(w.name || 'Wallpaper'), karte = el('article', `Hg-karte${w.isCurrent ? ' aktiv' : ''}`);
            karte.dataset.id = w.id;
            const bild = knopf('Hg-bild', '', () => E().setWallpaper(w.id));
            bild.setAttribute('aria-label', T('„{1}“ als Hintergrund nehmen', name));
            const img = el('img');
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            vorschauUrl(w).then(u => { if (u) img.src = u; });
            bild.append(img);
            const marke = el('span', `Hg-marke art-${art}`, w.isCurrent ? T('{1} · aktiv', T(ARTEN[art][0])) : T(ARTEN[art][0]));
            const i = knopf('Hg-i', '', () => this.info(w.id));
            i.setAttribute('aria-label', T('Info zu „{1}“', name));
            i.append(el('span', '', 'i'));
            const text = el('div', 'Hg-text'), titel = el('b', '', name);
            if (w.nurLokal) titel.translate = false;
            titel.title = name;
            const b = groessen.get(w.id), mit = el('span', `Hg-mit ${w.info?.nur ? 'nur' : `art-${art}`}`, laeuftMit(w));
            text.append(titel, el('small', '', [b ? mb(b) : T('Nicht gespeichert'), massText(w)].filter(Boolean).join(' · ')), mit);
            karte.append(bild, marke, i, text);
            return karte;
        },

        // -------------------------------------------------- Info

        info(id) {
            gewaehlt = id;
            const feld = teil('info');
            if (feld?.offsetParent) {
                this._infoFeld();
                feld.scrollIntoView({ block: 'nearest', behavior: window.Animationen?.ruhig?.() ? 'auto' : 'smooth' });
                return;
            }
            const w = ns().ladeWallpaperListe().find(x => x.id === id), S = window.Sicherung;
            if (!w || !S || S._laeuft) return;
            const d = S._dialog(String(w.name || 'Wallpaper'), quelleVon(w));
            d.huelle.classList.add('Hg-dialog');
            d.titel.querySelector('b').translate = !w.nurLokal;
            const fuellen = x => { if (S._d !== d) return; const { inhalt, knoepfe } = this._infoInhalt(x, () => S._schliessen()); d.inhalt.replaceChildren(inhalt); d.fuss.replaceChildren(...knoepfe); };
            fuellen(w);
            if (w.info?.v !== VERSION) nachsehen(w).then(fuellen);
        },

        async _infoFeld() {
            const feld = teil('info');
            if (!feld) return;
            const w = ns().ladeWallpaperListe().find(x => x.id === gewaehlt);
            feld.hidden = !w;
            wurzel().querySelectorAll('.Hg-karte').forEach(k => k.classList.toggle('gewaehlt', k.dataset.id === gewaehlt));
            if (!w) return;
            const bild = el('img', 'Hg-info-bild'), kopf = el('div', 'Hg-info-kopf'), name = el('b', '', String(w.name || 'Wallpaper'));
            bild.alt = '';
            vorschauUrl(w).then(u => { if (u) bild.src = u; });
            if (w.nurLokal) name.translate = false;
            kopf.append(name, el('span', '', quelleVon(w)));
            const { inhalt, knoepfe } = this._infoInhalt(w), reihe = el('div', 'Hg-info-knoepfe');
            reihe.append(...knoepfe);
            const innen = el('div', 'Hg-info-innen');
            innen.append(kopf, inhalt, reihe);
            feld.replaceChildren(bild, innen);
        },

        _infoInhalt(w, schliessen = () => {}) {
            const art = artVon(w), inhalt = el('div', 'Hg-info'), tafel = el('dl'), b = groessen.get(w.id);
            for (const [name, wert] of [['Art', T(ARTEN[art][0])], ['Größe', b ? mb(b) : T('Nicht gespeichert')], ['Auflösung', massText(w) || T('Wird nachgesehen …')], ['Läuft mit', laeuftMit(w)], ['Leistung', leistung(w)]]) tafel.append(el('dt', '', T(name)), el('dd', '', wert));
            inhalt.append(tafel, el('b', 'Hg-zwischen', T('Was läuft davon?')));
            const liste = el('ul');
            for (const [stand, text, ...werte] of gehtListe(w)) {
                const li = el('li');
                li.append(el('em', stand, T({ ja: 'Läuft', teils: 'Teils', nein: 'Fehlt' }[stand])), el('span', '', T(text, ...werte)));
                liste.append(li);
            }
            inhalt.append(liste);
            if (['web', 'szene'].includes(art) && w.web) inhalt.append(this._liveZeile(w));
            const knoepfe = [knopf('Sg-knopf haupt', w.isCurrent ? T('Ist aktiv') : T('Als Hintergrund'), () => { schliessen(); if (!w.isCurrent) E().setWallpaper(w.id); })];
            knoepfe[0].disabled = Boolean(w.isCurrent);
            if (w.web) knoepfe.push(knopf('Sg-knopf', T('Regler'), () => { schliessen(); window.WebWallpaper?.regler(w.id); }));
            if (w.quelle?.seite) {
                const a = el('a', 'Sg-knopf', T('Seite öffnen'));
                Object.assign(a, { href: w.quelle.seite, target: '_blank', rel: 'noopener noreferrer' });
                knoepfe.push(a);
            }
            knoepfe.push(knopf('Sg-knopf Hg-weg', T('Löschen'), e => { schliessen(); E().deleteWallpaper(w.id, e); }));
            return { inhalt, knoepfe };
        },

        _liveZeile(w) {
            const D = window.LiveDaten, kann = Boolean(w.info?.wetter), an = kann && D?.an && D.ort && w.web.live !== false, zeile = el('div', 'Hg-schalterzeile'), text = el('div');
            text.append(el('b', '', T('Live-Daten')), el('small', '', !kann ? T('Dieser Hintergrund nutzt keine') : !D?.an || !D.ort ? T('Schalte sie erst oben ein') : an ? T('Bekommt das Wetter für {1}', D.ort.name) : T('Bekommt kein Wetter')));
            const s = schalter(an, T('Live-Daten für diesen Hintergrund'), neu => { window.WebWallpaper?.liveErlauben(w.id, neu); this._infoFeld(); });
            s.disabled = !kann || !D?.an || !D.ort;
            zeile.append(text, s);
            return zeile;
        },

        // -------------------------------------------------- Live-Daten

        _live() {
            const feld = teil('live'), D = window.LiveDaten;
            if (!feld || !D) return;
            const text = el('div', 'Hg-live-text');
            text.append(el('b', '', T('Live-Daten')), el('span', '', T('AstrieOS holt das Wetter selbst und reicht es weiter. Wallpaper bekommen dabei nie eigenes Internet.')));
            const teile = [text];
            if (D.an) {
                const form = el('form', 'Hg-ort'), name = el('label', '', T('Ort')), eingabe = el('input'), treffer = el('div', 'Hg-orte'), jetzt = el('span', 'Hg-wetter');
                eingabe.id = 'Hg-ort-feld'; name.htmlFor = eingabe.id; eingabe.autocomplete = 'off'; eingabe.maxLength = 80;
                eingabe.value = D.ort?.name || ''; eingabe.placeholder = T('Deine Stadt');
                const los = el('button', 'Hg-knopf', T('Suchen'));
                los.type = 'submit';
                jetzt.setAttribute('role', 'status');
                form.addEventListener('submit', async e => {
                    e.preventDefault();
                    treffer.replaceChildren();
                    jetzt.textContent = T('Suche …');
                    try {
                        const orte = await D.suchen(eingabe.value);
                        jetzt.textContent = orte.length ? '' : T('Diesen Ort kenne ich nicht.');
                        treffer.replaceChildren(...orte.map(o => knopf('Hg-pille', [o.name, o.wo].filter(Boolean).join(', '), () => D.ortSetzen(o))));
                    } catch (fehler) { jetzt.textContent = fehler.message; }
                });
                form.append(name, eingabe, los, jetzt, treffer);
                teile.push(form);
                if (D.ort) D.wetter().then(w => { if (w) jetzt.textContent = `${w.grad} °C, ${w.text}`; }, () => { jetzt.textContent = T('Das Wetter antwortet gerade nicht.'); });
            }
            teile.push(schalter(D.an, T('Live-Daten'), an => D.setzen(an)));
            feld.replaceChildren(...teile);
        },

        // -------------------------------------------------- Speicher

        _speicher(liste) {
            const feld = teil('speicher'), je = {};
            for (const w of liste) { const b = groessen.get(w.id) || 0; if (b) je[artVon(w)] = (je[artVon(w)] || 0) + b; }
            const summe = Object.values(je).reduce((a, b) => a + b, 0), balken = el('div', 'Hg-balken'), worte = el('div', 'Hg-worte');
            feld.hidden = !summe;
            if (!summe) return;
            for (const [art, b] of Object.entries(je).sort((a, b) => b[1] - a[1])) {
                const s = el('span', `art-${art}`), w = el('span', `art-${art}`, `${T(ARTEN[art][1])} ${mb(b)}`);
                s.style.width = `${b / summe * 100}%`;
                balken.append(s);
                worte.append(w);
            }
            balken.setAttribute('aria-hidden', 'true');
            feld.replaceChildren(el('b', '', T('{1} im Browser belegt', mb(summe))), balken, worte);
        },

        /** Bei älteren Einträgen fehlen Auflösung und Vorschaubild. Eins nach dem anderen nachholen, solange die Seite offen ist. */
        async _nachholen() {
            if (arbeitet) return;
            arbeitet = true;
            try {
                for (;;) {
                    const w = ns().ladeWallpaperListe().find(x => x.info?.v !== VERSION);
                    if (!w || !wurzel()?.offsetParent) return;
                    await new Promise(ok => (window.requestIdleCallback || setTimeout)(ok, { timeout: 2000 }));
                    const neu = await nachsehen(w), karte = wurzel()?.querySelector(`.Hg-karte[data-id="${CSS.escape(w.id)}"]`);
                    karte?.replaceWith(this._karte(neu));
                    if (w.id === gewaehlt) this._infoFeld();
                    if (w.isCurrent) this._aktiv(neu);
                }
            } finally { arbeitet = false; }
        }
    };

    function schalter(an, name, fn) {
        const s = knopf('Hg-schalter', '', () => fn(s.getAttribute('aria-checked') !== 'true'));
        s.setAttribute('role', 'switch');
        s.setAttribute('aria-checked', String(Boolean(an)));
        s.setAttribute('aria-label', name);
        s.append(el('span'));
        return s;
    }

    window.Hintergruende = Hintergruende;
})();
