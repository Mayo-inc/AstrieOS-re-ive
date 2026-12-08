/* Astrie Browser – osu! Beatmaps (astrie://osu und astrie://osu/<set-id>).
 *
 * Suche über osu.direct (CORS erlaubt), Cover und Hörproben direkt von osu! (assets.ppy.sh, b.ppy.sh),
 * Download der .osz von osu.direct oder catboy.best, danach Import in den Mediaplayer.
 *
 * Aufbau der Seite:
 *  - Entdecken (ohne Suchbegriff und Filter): Schnellfilter und Reihen („Weil du … installiert hast“,
 *    Merkliste, Neu gerankt, Featured Artists, Storyboards).
 *  - Liste: Filter-Seitenleiste (am Handy als Blatt von unten), aktive Filter als Chips, Sortierung,
 *    Raster oder kompakte Liste mit Mehrfachauswahl, Tastatur (↑↓ Leertaste Enter D M X /).
 *  - Detail: „Was steckt drin“ (Dateien der .osz laut osu.direct), Featured-Artist-Karte, Download
 *    mit/ohne Video, mehr vom Mapper/Künstler und ähnliche Beatmaps (eigene Suche: Sterne ± 0,5,
 *    BPM ± 15, gleiche Sprache, nur Ranked/Loved – /similar von osu.direct liefert fast nur Graveyard).
 *  - Downloads laufen über eine Warteschlange (2 gleichzeitig) mit eigenem Panel im Browser.
 *
 * Filter gehen als osu.direct-Filtersyntax in q: „text [video = true AND track_id > 0]“.
 * „Eigener Skin“ kann osu.direct nicht filtern: dafür wird /api/s/<id>/content pro Map geprüft.
 *
 * Wird von Browser.js eingebaut (Reihenfolge der Skripte egal, siehe Ende). */
(() => {
    // Ganze Sätze übersetzen (Sprache.t); ohne Sprache nur {1} … einsetzen
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const ICONS = {
        herz: 'm12 21l-1.45-1.3q-2.525-2.275-4.175-3.925T3.75 12.812T2.388 10.4T2 8.15Q2 5.8 3.575 4.225T7.5 2.65q1.3 0 2.475.55T12 4.75q.85-1 2.025-1.55t2.475-.55q2.35 0 3.925 1.575T22 8.15q0 1.15-.387 2.25t-1.363 2.412t-2.625 2.963T13.45 19.7z',
        herzLeer: 'm12 21l-1.45-1.3q-2.525-2.275-4.175-3.925T3.75 12.812T2.388 10.4T2 8.15Q2 5.8 3.575 4.225T7.5 2.65q1.3 0 2.475.55T12 4.75q.85-1 2.025-1.55t2.475-.55q2.35 0 3.925 1.575T22 8.15q0 1.15-.387 2.25t-1.363 2.412t-2.625 2.963T13.45 19.7zm0-2.7q2.4-2.15 3.95-3.687t2.45-2.675t1.25-2.026T20 8.15q0-1.5-1-2.5t-2.5-1q-1.175 0-2.175.662T12.95 7h-1.9q-.375-1.025-1.375-1.687T7.5 4.65q-1.5 0-2.5 1t-1 2.5q0 .875.35 1.763t1.25 2.025t2.45 2.675T12 18.3',
        teilen: 'M17 22q-1.25 0-2.125-.875T14 19q0-.15.075-.7L7.05 14.2q-.4.375-.925.588T5 15q-1.25 0-2.125-.875T2 12t.875-2.125T5 9q.6 0 1.125.213t.925.587l7.025-4.1q-.05-.175-.062-.337T14 5q0-1.25.875-2.125T17 2t2.125.875T20 5t-.875 2.125T17 8q-.6 0-1.125-.213T14.95 7.2l-7.025 4.1q.05.175.063.338T8 12t-.012.363t-.063.337l7.025 4.1q.4-.375.925-.587T17 16q1.25 0 2.125.875T20 19t-.875 2.125T17 22',
        funkeln: 'M19 9l-1.25-2.75L15 5l2.75-1.25L19 1l1.25 2.75L23 5l-2.75 1.25zm0 14l-1.25-2.75L15 19l2.75-1.25L19 15l1.25 2.75L23 19l-2.75 1.25zM9 20l-2.5-5.5L1 12l5.5-2.5L9 4l2.5 5.5L17 12l-5.5 2.5z',
        pinsel: 'M6 21q-1.125 0-2.225-.55T2 19q.65 0 1.325-.513T4 17q0-1.25.875-2.125T7 14t2.125.875T10 17q0 1.65-1.175 2.825T6 21m5.75-6L9 12.25l8.95-8.95q.275-.275.688-.288t.712.288l1.35 1.35q.3.3.3.7t-.3.7z',
        note: 'M10 21q-1.65 0-2.825-1.175T6 17t1.175-2.825T10 13q.575 0 1.063.138t.937.412V3h6v4h-4v10q0 1.65-1.175 2.825T10 21',
        ton: 'M14 20.725v-2.05q2.25-.65 3.625-2.5t1.375-4.2t-1.375-4.2T14 5.275v-2.05q3.1.7 5.05 3.138T21 11.975t-1.95 5.613T14 20.725M3 15V9h4l5-5v16l-5-5zm11 1V7.95q1.175.55 1.838 1.65T16.5 12q0 1.275-.663 2.363T14 16',
        bildIcon: 'M5 21q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h14q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm1-4h12l-3.75-5l-3 4L9 13z',
        filter: 'M10 18v-2h4v2zm-4-5v-2h12v2zM3 8V6h18v2z',
        sortieren: 'M3 18v-2h6v2zm0-5v-2h12v2zm0-5V6h18v2z',
        raster: 'M3 11V3h8v8zm0 10v-8h8v8zm10-10V3h8v8zm0 10v-8h8v8z',
        liste: 'M3 19v-4h18v4zm0-5.5v-3h18v3zM3 9V5h18v4z',
        haken: 'm9.55 18l-5.7-5.7l1.425-1.425L9.55 15.15l9.175-9.175L20.15 7.4z',
        runter: 'm12 15.4l-6-6L7.4 8l4.6 4.6L16.6 8L18 9.4z',
        links: 'M14 18l-6-6l6-6l1.4 1.4l-4.6 4.6l4.6 4.6z',
        rechts: 'M12.6 12L8 7.4L9.4 6l6 6l-6 6L8 16.6z',
        wuerfel: 'M7.5 18q.625 0 1.063-.437T9 16.5t-.437-1.062T7.5 15t-1.062.438T6 16.5t.438 1.063T7.5 18m0-9q.625 0 1.063-.437T9 7.5t-.437-1.062T7.5 6t-1.062.438T6 7.5t.438 1.063T7.5 9m4.5 4.5q.625 0 1.063-.437T13.5 12t-.437-1.062T12 10.5t-1.062.438T10.5 12t.438 1.063T12 13.5m4.5 4.5q.625 0 1.063-.437T18 16.5t-.437-1.062T16.5 15t-1.062.438T15 16.5t.438 1.063T16.5 18m0-9q.625 0 1.063-.437T18 7.5t-.437-1.062T16.5 6t-1.062.438T15 7.5t.438 1.063T16.5 9M5 21q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h14q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21z',
        blitz: 'm8 22l1-7H4l9-13h2l-1 8h6L10 22z',
        uhr: 'm15.3 16.7l1.4-1.4l-3.7-3.7V7h-2v5.4zM12 22q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22',
        spross: 'M11 21v-6.925q-1.575-.025-3.012-.637T5.45 11.7T3.725 9.163T3.1 6.15V4.075h2q1.55 0 2.975.588T10.6 6.4q.65.65 1.087 1.425t.738 1.625q.15-.2.325-.387t.375-.388q1.1-1.1 2.525-1.687T18.625 6.4h2v2.075q0 1.575-.6 3.013t-1.725 2.537q-1.1 1.1-2.525 1.675T12.75 16.3H13V21z',
        kirsche: 'M12 22q-1.875 0-3.187-1.312T7.5 17.5q0-.425.075-.837T7.8 15.85q-1.825-.3-3.062-1.713T3.5 10.85q0-2.05 1.475-3.512T8.5 5.825q.05 0 .113.013T8.725 5.85q.525-1.725 1.988-2.788T14 2q2.275 0 3.888 1.613T19.5 7.5q0 .925-.288 1.788t-.837 1.587q1.025.6 1.575 1.6t.55 2.15q0 1.75-1.237 3.012T16.25 19.05q-.225.125-.437.238t-.438.237Q14.725 20.75 13.912 21.375T12 22',
        tasten: 'M4 19q-.825 0-1.412-.587T2 17V7q0-.825.588-1.412T4 5h16q.825 0 1.413.588T22 7v10q0 .825-.587 1.413T20 19zm4-3h8v-2H8zm-3-3h2v-2H5zm3 0h2v-2H8zm3 0h2v-2h-2zm3 0h2v-2h-2zm3 0h2v-2h-2zM5 10h2V8H5zm3 0h2V8H8zm3 0h2V8h-2zm3 0h2V8h-2zm3 0h2V8h-2z',
        kompass: 'm6.5 17.5l7.5-3.5l3.5-7.5L10 10zm4.375-4.375Q10.5 12.75 10.5 12t.375-1.125T12 10.5t1.125.375T13.5 12t-.375 1.125T12 13.5t-1.125-.375M12 22q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22'
    };

    const teil = (neu, svg) => ({
        OSU: {
            SUCHE: 'https://osu.direct/api/v2/search',
            INHALT: id => `https://osu.direct/api/s/${id}/content`,
            // Ohne Video packen die Mirrors die Map neu (dauert beim ersten Mal ein paar Sekunden).
            DOWNLOADS: [
                (id, ohneVideo) => `https://osu.direct/api/d/${id}${ohneVideo ? '?noVideo=1' : ''}`,
                (id, ohneVideo) => `https://catboy.best/d/${id}${ohneVideo ? 'n' : ''}`
            ],
            SETS: [id => `https://catboy.best/api/v2/s/${id}`, id => `https://osu.direct/api/v2/s/${id}`],
            GENRES: { 1: 'Nicht angegeben', 2: 'Videospiel', 3: 'Anime', 4: 'Rock', 5: 'Pop', 6: 'Andere', 7: 'Neuheit', 9: 'Hip-Hop', 10: 'Elektronisch', 11: 'Metal', 12: 'Klassik', 13: 'Folk', 14: 'Jazz' },
            SPRACHEN: { 1: 'Nicht angegeben', 2: 'Englisch', 3: 'Japanisch', 4: 'Chinesisch', 5: 'Instrumental', 6: 'Koreanisch', 7: 'Französisch', 8: 'Deutsch', 9: 'Schwedisch', 10: 'Spanisch', 11: 'Italienisch', 12: 'Russisch', 13: 'Polnisch', 14: 'Andere' },
            MODI: { osu: 'osu!', taiko: 'osu!taiko', fruits: 'osu!catch', mania: 'osu!mania' },
            MODUS_KURZ: { osu: 'osu!', taiko: 'taiko', fruits: 'catch', mania: 'mania' },
            MODUS_ID: { osu: 0, taiko: 1, fruits: 2, mania: 3 },
            PRO_SEITE: 24,
            SKIN_SEITE: 30,
            MAX_BYTES: 200 * 1024 * 1024,
            GLEICHZEITIG: 2,
            STATUS: [
                { wert: 'ranked', text: 'Ranked', ids: '1,2' },
                { wert: 'loved', text: 'Loved', ids: '4' },
                { wert: 'qualified', text: 'Qualified', ids: '3' },
                { wert: 'pending', text: 'Pending', ids: '0,-1' },
                { wert: 'graveyard', text: 'Graveyard', ids: '-2' }
            ],
            EXTRAS: [
                { wert: 'video', text: 'Video', icon: 'video', filter: 'video = true' },
                { wert: 'sb', text: 'Storyboard', icon: 'funkeln', filter: 'storyboard = true' },
                { wert: 'skin', text: 'Eigener Skin', icon: 'pinsel', klein: 'wird pro Map nachgeprüft' },
                { wert: 'fa', text: 'Featured Artist', icon: 'note', klein: 'offiziell lizenzierte Musik', filter: 'track_id > 0' },
                { wert: 'spot', text: 'Spotlight', icon: 'sternVoll', filter: 'spotlight = true' }
            ],
            SORTIERUNG: [
                { wert: '', text: 'Relevanz' },
                { wert: 'neu', text: 'Neu gerankt', api: 'ranked_date:desc' },
                { wert: 'beliebt', text: 'Beliebt', api: 'favourite_count:desc' },
                { wert: 'gespielt', text: 'Meist gespielt', api: 'play_count:desc' },
                { wert: 'eingereicht', text: 'Neu eingereicht', api: 'submitted_date:desc' },
                { wert: 'schwer', text: 'Schwerste zuerst', api: 'beatmaps.difficulty_rating:desc' },
                { wert: 'bpm', text: 'Schnellste zuerst', api: 'bpm:desc' },
                { wert: 'titel', text: 'Titel A–Z', api: 'title:asc' }
            ],
            BPM: [['', 'beliebig'], ['-120', 'unter 120'], ['120-160', '120–160'], ['160-200', '160–200'], ['200-', '200+']],
            LAENGE: [['', 'beliebig'], ['-90', 'unter 1:30'], ['-120', 'unter 2:00'], ['120-240', '2–4 min'], ['-300', 'bis 5:00'], ['300-', 'über 5 min']],
            SCHNELL: [
                { text: 'Neu gerankt', icon: 'funkeln', url: 'astrie://osu?status=ranked&sort=neu' },
                { text: 'Featured Artists', icon: 'note', url: 'astrie://osu?extra=fa&status=ranked&sort=neu' },
                { text: 'Schnell · 200+ BPM', icon: 'blitz', url: 'astrie://osu?bpm=200-&status=ranked,loved&sort=beliebt' },
                { text: 'Kurz · unter 2 min', icon: 'uhr', url: 'astrie://osu?laenge=-120&status=ranked,loved&sort=beliebt' },
                { text: 'Für Anfänger · ★ unter 2', icon: 'spross', url: 'astrie://osu?sterne=0-2&status=ranked&sort=beliebt' },
                { text: 'Mit Video', icon: 'video', url: 'astrie://osu?extra=video&status=ranked&sort=neu' },
                { text: 'Storyboards', icon: 'funkeln', url: 'astrie://osu?extra=sb&status=ranked,loved&sort=beliebt' },
                { text: 'Anime', icon: 'kirsche', url: 'astrie://osu?genre=3&status=ranked&sort=beliebt' },
                { text: 'Zufällige Map', icon: 'wuerfel', zufall: true }
            ],
            // Sterne → Farbe wie in osu! (Stützpunkte, dazwischen linear)
            FARBEN: [[0, '#4290fb'], [1.25, '#4fc0ff'], [2, '#4fffd5'], [2.5, '#7cff4f'], [3.3, '#f6f05c'], [4.2, '#ff8068'], [4.9, '#ff4e6f'], [5.8, '#c645b8'], [6.7, '#6563de'], [7.7, '#18158e'], [9, '#000000']]
        },
        osuCache: new Map(),
        osuSets: new Map(),
        osuInhalte: new Map(),
        osuLaeuft: new Map(),
        osuSchlange: [],
        osuSammel: null,
        vorschau: null,

        // ------------------------------------------------------------ Zustand ↔ Adresse

        _osuZustand(p) {
            const liste = name => (p.get(name) || '').split(',').map(s => s.trim()).filter(Boolean);
            const alt = { 1: 'ranked', 4: 'loved', 3: 'qualified' }; // alte Adressen: status=1
            const status = liste('status').map(s => alt[s] || s).filter(s => this.OSU.STATUS.some(x => x.wert === s));
            const modiRoh = p.get('modi');
            const modi = modiRoh === 'alle' ? [] : modiRoh ? liste('modi').filter(m => m in this.OSU.MODUS_ID) : ['osu'];
            const [a, b] = (p.get('sterne') || '').split('-');
            const zahl = (wert, standard) => wert === undefined || wert === '' || Number.isNaN(Number(wert)) ? standard : Math.max(0, Math.min(10, Number(wert)));
            return {
                q: (p.get('q') || '').slice(0, 200),
                status,
                modi,
                extras: liste('extra').filter(e => this.OSU.EXTRAS.some(x => x.wert === e)),
                sterne: [zahl(a, 0), zahl(b, 10)],
                bpm: /^\d{0,3}-\d{0,3}$/.test(p.get('bpm') || '') && p.get('bpm') !== '-' ? p.get('bpm') : '',
                laenge: /^\d{0,4}-\d{0,4}$/.test(p.get('laenge') || '') && p.get('laenge') !== '-' ? p.get('laenge') : '',
                genre: this.OSU.GENRES[p.get('genre')] ? p.get('genre') : '',
                sprache: this.OSU.SPRACHEN[p.get('sprache')] ? p.get('sprache') : '',
                sort: this.OSU.SORTIERUNG.some(s => s.wert === p.get('sort')) ? p.get('sort') : '',
                ohneInstallierte: p.get('ohne') === 'installierte',
                merkliste: p.get('merk') === '1',
                alle: p.get('alle') === '1',
                offset: 0,
                fertig: false
            };
        },

        _osuUrl(z) {
            const p = new URLSearchParams();
            if (z.q) p.set('q', z.q);
            if (z.status.length) p.set('status', z.status.join(','));
            if (!(z.modi.length === 1 && z.modi[0] === 'osu')) p.set('modi', z.modi.length ? z.modi.join(',') : 'alle');
            if (z.extras.length) p.set('extra', z.extras.join(','));
            if (z.sterne[0] > 0 || z.sterne[1] < 10) p.set('sterne', `${z.sterne[0] > 0 ? z.sterne[0] : ''}-${z.sterne[1] < 10 ? z.sterne[1] : ''}`);
            if (z.bpm) p.set('bpm', z.bpm);
            if (z.laenge) p.set('laenge', z.laenge);
            if (z.genre) p.set('genre', z.genre);
            if (z.sprache) p.set('sprache', z.sprache);
            if (z.sort) p.set('sort', z.sort);
            if (z.ohneInstallierte) p.set('ohne', 'installierte');
            if (z.merkliste) p.set('merk', '1');
            if (z.alle && !this._osuFilterAktiv({ ...z, alle: false })) p.set('alle', '1');
            const text = p.toString().replace(/%2C/gi, ',');
            return `astrie://osu${text ? `?${text}` : ''}`;
        },

        _osuFilterAktiv(z) {
            return Boolean(z.q || z.status.length || !(z.modi.length === 1 && z.modi[0] === 'osu') || z.extras.length || z.sterne[0] > 0 || z.sterne[1] < 10
                || z.bpm || z.laenge || z.genre || z.sprache || z.sort || z.ohneInstallierte || z.merkliste || z.alle);
        },

        /** Die aktiven Filter als Chips (Text + wie man ihn wieder los wird). */
        _osuAktiveFilter(z) {
            const chips = [];
            z.status.forEach(s => chips.push({ text: this.OSU.STATUS.find(x => x.wert === s).text, weg: () => { z.status = z.status.filter(x => x !== s); } }));
            if (!(z.modi.length === 1 && z.modi[0] === 'osu')) {
                chips.push({ text: z.modi.length ? z.modi.map(m => this.OSU.MODUS_KURZ[m]).join(' + ') : 'Alle Modi', weg: () => { z.modi = ['osu']; } });
            }
            z.extras.forEach(e => {
                const extra = this.OSU.EXTRAS.find(x => x.wert === e);
                chips.push({ text: extra.text, icon: extra.icon, weg: () => { z.extras = z.extras.filter(x => x !== e); } });
            });
            if (z.sterne[0] > 0 || z.sterne[1] < 10) {
                const [a, b] = z.sterne.map(s => s.toLocaleString((window.Sprache?.locale || 'de-DE'), { minimumFractionDigits: 1 }));
                chips.push({ text: z.sterne[1] >= 10 ? `★ ab ${a}` : z.sterne[0] <= 0 ? `★ bis ${b}` : `★ ${a}–${b}`, weg: () => { z.sterne = [0, 10]; } });
            }
            if (z.bpm) chips.push({ text: `BPM ${this._osuBereichText(this.OSU.BPM, z.bpm, x => x)}`, weg: () => { z.bpm = ''; } });
            if (z.laenge) chips.push({ text: this._osuBereichText(this.OSU.LAENGE, z.laenge, x => this._osuZeit(x)), weg: () => { z.laenge = ''; } });
            if (z.genre) chips.push({ text: this.OSU.GENRES[z.genre], weg: () => { z.genre = ''; } });
            if (z.sprache) chips.push({ text: this.OSU.SPRACHEN[z.sprache], weg: () => { z.sprache = ''; } });
            if (z.ohneInstallierte) chips.push({ text: 'ohne Installierte', weg: () => { z.ohneInstallierte = false; } });
            if (z.merkliste) chips.push({ text: 'Merkliste', icon: 'herz', weg: () => { z.merkliste = false; } });
            return chips;
        },

        _osuBereichText(vorlagen, wert, format) {
            const vorlage = vorlagen.find(([w]) => w === wert);
            if (vorlage) return vorlage[1];
            const [a, b] = wert.split('-').map(x => x === '' ? null : Number(x));
            return a !== null && b !== null ? `${format(a)}–${format(b)}` : a !== null ? `ab ${format(a)}` : `bis ${format(b)}`;
        },

        // ------------------------------------------------------------ Seite astrie://osu

        async _osuSeite(parameter, seite, signal) {
            const z = this._osuZustand(parameter);
            const installiert = await this._osuInstalliert();
            const wurzel = neu('div', 'Osu-wurzel');
            seite.append(wurzel);
            const tab = this.tabs.find(t => t.abbruch?.signal === signal) || this._tab();

            // Kopf
            const kopf = neu('header', 'Br-seitenkopf Osu-kopf');
            const titelZeile = neu('div', 'Osu-titelzeile');
            const logo = neu('a', 'Osu-logo');
            logo.href = '#';
            logo.dataset.brHref = 'astrie://osu';
            logo.title = 'Entdecken';
            logo.append(svg('osu'));
            const titelText = neu('div');
            titelText.append(neu('p', 'Br-quelle', 'Beatmaps über osu.direct'), neu('h1', '', 'osu! Beatmaps'));
            titelZeile.append(logo, titelText);

            const oben = neu('div', 'Osu-oben');
            const suche = neu('form', 'Br-grosssuche Osu-suche');
            const feld = neu('input');
            feld.type = 'search';
            feld.enterKeyHint = 'search';
            feld.placeholder = 'Titel, Künstler, Mapper oder Tags …';
            feld.value = z.q;
            feld.setAttribute('aria-label', 'Beatmaps durchsuchen');
            feld.dataset.osuSuche = '';
            const kbd = neu('span', 'Osu-kbd');
            kbd.append(neu('kbd', '', 'Strg'), neu('kbd', '', 'K'));
            suche.append(svg('suche'), feld, kbd);
            oben.append(suche);
            kopf.append(titelZeile, oben);
            wurzel.append(kopf);

            // Filter → neuer Verlaufseintrag (Zurück nimmt ihn wieder weg). Tippen → Eintrag ersetzen.
            const umschalten = url => this.navigieren(tab, url);
            const tippen = matchMedia('(pointer: coarse)').matches ? null : 650; // am Handy erst mit „Suchen“ auf der Tastatur
            let warten = null;
            const absenden = () => {
                window.clearTimeout(warten);
                const q = feld.value.trim();
                if (q === z.q) return;
                this._osuTippFokus = document.activeElement === feld;
                tab.eintraege[tab.index] = this._osuUrl({ ...z, q, offset: 0 });
                this._laden(tab);
            };
            feld.addEventListener('input', () => {
                this._osuEingabe = feld.value;
                window.clearTimeout(warten);
                // Erst suchen, wenn kurz nicht getippt wurde – schont den kostenlosen Mirror.
                if (tippen) warten = window.setTimeout(absenden, tippen);
            });
            suche.addEventListener('submit', event => { event.preventDefault(); this._osuTippFokus = false; absenden(); feld.blur(); });
            signal.addEventListener('abort', () => window.clearTimeout(warten), { once: true });
            this._osuTastatur(wurzel, signal);
            const weiterTippen = this._osuTippFokus;
            this._osuTippFokus = false;
            if (weiterTippen && typeof this._osuEingabe === 'string') {
                // Während gesucht wurde, weitergetippt? Dann den neueren Text behalten und gleich wieder suchen.
                feld.value = this._osuEingabe;
                if (feld.value.trim() !== z.q && tippen) warten = window.setTimeout(absenden, tippen);
            }
            window.setTimeout(() => {
                if (!feld.isConnected || this.el.adresse.matches(':focus') || (!weiterTippen && !tippen)) return;
                feld.focus({ preventScroll: true });
                feld.setSelectionRange(feld.value.length, feld.value.length);
            }, 0);

            const titel = z.merkliste ? 'Merkliste – osu!' : z.q ? `${z.q} – osu! Beatmaps` : 'osu! Beatmaps';
            if (!this._osuFilterAktiv(z)) {
                this._osuEntdecken(wurzel, installiert, signal, umschalten);
                this._osuUntenNav(wurzel, 'entdecken', feld);
                return { titel, modus: 'osu' };
            }
            await this._osuListe(wurzel, oben, z, installiert, signal, tab, umschalten);
            this._osuUntenNav(wurzel, z.merkliste ? 'merkliste' : 'suche', feld);
            return { titel, modus: 'osu' };
        },

        /** Leiste unten am Handy: Entdecken · Suche · Merkliste · Downloads. */
        _osuUntenNav(wurzel, aktiv, feld) {
            const nav = neu('nav', 'Osu-unten-nav');
            [
                ['entdecken', 'Entdecken', 'kompass', () => this.navigieren(this._tab(), 'astrie://osu')],
                ['suche', 'Suche', 'suche', () => { feld.focus(); feld.scrollIntoView({ block: 'center', behavior: 'smooth' }); }],
                ['merkliste', 'Merkliste', 'herz', () => this.navigieren(this._tab(), 'astrie://osu?merk=1&modi=alle')],
                ['downloads', 'Downloads', 'download', () => this._osuSchlangeZeigen(true)]
            ].forEach(([id, text, icon, los]) => {
                const knopf = neu('button', 'Osu-unten-knopf');
                knopf.type = 'button';
                if (id === aktiv) knopf.setAttribute('aria-current', 'page');
                knopf.append(svg(icon), neu('span', '', text));
                knopf.addEventListener('click', los);
                nav.append(knopf);
            });
            wurzel.append(nav);
        },

        // ------------------------------------------------------------ Entdecken

        _osuEntdecken(wurzel, installiert, signal, umschalten) {
            const schnell = neu('div', 'Osu-schnell');
            this.OSU.SCHNELL.forEach(eintrag => {
                const chip = neu('button', 'Osu-schnell-chip');
                chip.type = 'button';
                chip.append(svg(eintrag.icon), neu('span', '', eintrag.text));
                chip.addEventListener('click', () => eintrag.zufall ? this._osuZufall(chip) : umschalten(eintrag.url));
                schnell.append(chip);
            });
            const alle = neu('a', 'Osu-schnell-chip is-leise', 'Alle Beatmaps ›');
            alle.href = '#';
            alle.dataset.brHref = 'astrie://osu?alle=1';
            schnell.append(alle);
            wurzel.append(schnell);

            const reihe = (titel, klein, icon, farbe, alleUrl) => {
                const block = neu('section', 'Osu-reihe-block');
                const kopf = neu('div', 'Osu-reihe-kopf');
                const sym = neu('span', 'Osu-reihe-sym');
                sym.style.background = farbe;
                sym.append(svg(icon));
                const text = neu('div', 'Osu-reihe-text');
                text.append(neu('h2', '', titel), neu('span', '', klein));
                const pfeile = neu('div', 'Osu-reihe-pfeile');
                const reiheEl = neu('div', 'Osu-reihe');
                [['links', -1, 'Zurück'], ['rechts', 1, 'Weiter']].forEach(([icon2, richtung, name]) => {
                    const p = neu('button', 'Osu-rund');
                    p.type = 'button';
                    p.setAttribute('aria-label', name);
                    p.append(svg(icon2));
                    p.addEventListener('click', () => reiheEl.scrollBy({ left: richtung * reiheEl.clientWidth * 0.85, behavior: 'smooth' }));
                    pfeile.append(p);
                });
                kopf.append(sym, text, pfeile);
                if (alleUrl) {
                    const link = neu('a', 'Osu-alle-link', 'Alle zeigen ›');
                    link.href = '#';
                    link.dataset.brHref = alleUrl;
                    kopf.append(link);
                }
                const status = neu('p', 'Osu-status', 'Lädt …');
                block.append(kopf, status, reiheEl);
                wurzel.append(block);
                return {
                    titel: text.querySelector('h2'),
                    fuellen: (sets, grund) => {
                        status.textContent = sets.length ? '' : 'Gerade nichts gefunden.';
                        sets.forEach(set => reiheEl.append(this._osuKarte(set, installiert, { klein: true, grund: grund?.(set) })));
                        if (!sets.length && !alleUrl) block.remove();
                    },
                    fehler: f => { if (!signal.aborted) status.textContent = navigator.onLine ? `osu.direct antwortet gerade nicht (${f.message}).` : 'Du bist offline.'; },
                    weg: () => block.remove()
                };
            };
            const suchReihe = async (r, z) => {
                try { r.fuellen(await this._osuSuchen({ ...this._osuZustand(new URLSearchParams()), ...z }, signal, 12)); } catch (f) { r.fehler(f); }
            };

            // 1. Weil du … installiert hast
            const zuletzt = [...(this._lesen('osuInstalliert', []) || [])].filter(Number.isInteger);
            if (zuletzt.length) {
                const r = reihe('Weil du etwas installiert hast', 'ähnliche Sterne, BPM und Länge', 'funkeln', 'var(--osu-pink)');
                (async () => {
                    try {
                        const id = zuletzt[zuletzt.length - 1 - Math.floor(Math.random() * Math.min(5, zuletzt.length))];
                        const basis = await this._osuSetLaden(id, signal);
                        if (!basis) return r.weg();
                        r.titel.textContent = `Weil du „${basis.titel}“ installiert hast`;
                        const { sets } = await this._osuAehnlich(basis, signal);
                        r.fuellen(sets.filter(s => !installiert.has(s.id)), s => s.grund);
                    } catch (f) { r.fehler(f); }
                })();
            }
            // 2. Merkliste
            const merk = this._osuMerkliste();
            if (merk.length) reihe('Deine Merkliste', (merk.length === 1 ? T('1 Map gemerkt') : T('{1} Maps gemerkt', merk.length)), 'herz', 'rgb(255 102 170 / 0.5)', 'astrie://osu?merk=1&modi=alle').fuellen(merk.slice(0, 12));
            // 3.–5.
            suchReihe(reihe('Neu gerankt', 'frisch in osu! gerankt', 'funkeln', 'linear-gradient(135deg, #b3ff66, #4fc070)', 'astrie://osu?status=ranked&sort=neu'), { status: ['ranked'], sort: 'neu' });
            suchReihe(reihe('Featured Artists', 'neu gerankt, offiziell lizenzierte Musik', 'note', 'linear-gradient(135deg, #ff8a3d, #ff5f6d)', 'astrie://osu?extra=fa&status=ranked&sort=neu'), { status: ['ranked'], extras: ['fa'], sort: 'neu' });
            suchReihe(reihe('Storyboard-Perlen', 'die beliebtesten Maps mit Storyboard', 'funkeln', 'rgb(120 80 255 / 0.85)', 'astrie://osu?extra=sb&status=ranked,loved&sort=beliebt'), { status: ['ranked', 'loved'], extras: ['sb'], sort: 'beliebt' });
        },

        async _osuZufall(knopf) {
            knopf.disabled = true;
            try {
                const z = { ...this._osuZustand(new URLSearchParams()), status: ['ranked', 'loved'], sort: 'beliebt' };
                const sets = await this._osuSuchen(z, this.signal, 1, Math.floor(Math.random() * 4000));
                if (sets[0]) this.navigieren(this._tab(), `astrie://osu/${sets[0].id}`);
            } catch (fehler) {
                window.Popup?.alert?.(`osu.direct antwortet gerade nicht (${fehler.message}).`, { title: 'Zufällige Map', type: 'error' });
            } finally {
                knopf.disabled = false;
            }
        },

        // ------------------------------------------------------------ Liste mit Filtern

        async _osuListe(wurzel, oben, z, installiert, signal, tab, umschalten) {
            const ansicht = () => this._lesen('osuAnsicht', 'raster') === 'liste' ? 'liste' : 'raster';
            const anwenden = () => umschalten(this._osuUrl(z));
            let verzoegert = null;
            const baldAnwenden = () => { window.clearTimeout(verzoegert); verzoegert = window.setTimeout(anwenden, 450); };
            signal.addEventListener('abort', () => window.clearTimeout(verzoegert), { once: true });

            // Sortieren + Ansicht neben der Suche
            const sortWahl = neu('label', 'Osu-wahl');
            const sortSelect = neu('select');
            sortSelect.setAttribute('aria-label', 'Sortieren');
            this.OSU.SORTIERUNG.forEach(s => sortSelect.append(new Option(s.text, s.wert, false, s.wert === z.sort)));
            sortSelect.addEventListener('change', () => { z.sort = sortSelect.value; anwenden(); });
            sortWahl.append(svg('sortieren'), neu('small', '', 'Sortieren:'), sortSelect, svg('runter'));
            const ansichtKnopf = neu('div', 'Osu-ansicht');
            ansichtKnopf.setAttribute('role', 'radiogroup');
            ansichtKnopf.setAttribute('aria-label', 'Ansicht');
            [['raster', 'Raster'], ['liste', 'Kompakte Liste']].forEach(([wert, name]) => {
                const k = neu('button');
                k.type = 'button';
                k.setAttribute('role', 'radio');
                k.setAttribute('aria-label', name);
                k.title = name;
                k.setAttribute('aria-checked', String(ansicht() === wert));
                k.append(svg(wert));
                k.addEventListener('click', () => {
                    if (ansicht() === wert) return;
                    this._speichern('osuAnsicht', wert);
                    anwenden();
                });
                ansichtKnopf.append(k);
            });
            oben.append(sortWahl, ansichtKnopf);

            // Seitenleiste (am Handy: Blatt von unten)
            const koerper = neu('div', 'Osu-koerper');
            const leiste = this._osuSeitenleiste(z, anwenden, baldAnwenden, signal);
            const haupt = neu('div', 'Osu-haupt');
            koerper.append(leiste, haupt);
            wurzel.append(koerper);

            // Aktive Filter
            const aktiveZeile = neu('div', 'Osu-aktive');
            const filterKnopf = neu('button', 'Osu-chip Osu-filter-knopf');
            filterKnopf.type = 'button';
            const aktive = this._osuAktiveFilter(z);
            filterKnopf.append(svg('filter'), document.createTextNode(aktive.length ? `Filter · ${aktive.length}` : 'Filter'));
            filterKnopf.setAttribute('aria-checked', String(aktive.length > 0));
            filterKnopf.addEventListener('click', () => leiste.oeffnen());
            aktiveZeile.append(filterKnopf);
            aktive.forEach(chip => {
                const c = neu('button', 'Osu-chip is-aktiv');
                c.type = 'button';
                c.title = 'Filter entfernen';
                if (chip.icon) c.append(svg(chip.icon));
                c.append(document.createTextNode(chip.text), svg('zu', 'Osu-chip-x'));
                c.addEventListener('click', () => { chip.weg(); anwenden(); });
                aktiveZeile.append(c);
            });
            if (aktive.length > 1 || (aktive.length && z.q)) {
                const reset = neu('button', 'Osu-zuruecksetzen', 'Alle zurücksetzen');
                reset.type = 'button';
                reset.addEventListener('click', () => umschalten(z.q ? this._osuUrl({ ...this._osuZustand(new URLSearchParams()), q: z.q }) : 'astrie://osu?alle=1'));
                aktiveZeile.append(reset);
            }
            haupt.append(aktiveZeile);

            const status = neu('p', 'Osu-status');
            status.setAttribute('role', 'status');
            const istListe = ansicht() === 'liste';
            const auswahl = new Set();
            const behaelter = neu('div', istListe ? 'Osu-liste' : 'Osu-raster');
            if (istListe) {
                const kopfzeile = neu('div', 'Osu-zeile Osu-kopfzeile');
                const sortText = this.OSU.SORTIERUNG.find(s => s.wert === z.sort)?.text || 'Relevanz';
                ['', '', 'Titel · Künstler · Mapper', 'Status & Extras', 'Schwierigkeiten', 'Sterne', 'Länge', 'BPM', 'Favoriten', `${sortText} ↓`]
                    .forEach((t, i) => kopfzeile.append(neu('span', i === 9 ? 'is-sortiert' : '', t)));
                kopfzeile.setAttribute('aria-hidden', 'true');
                haupt.append(status, kopfzeile, behaelter);
            } else {
                haupt.append(status, behaelter);
            }
            const mehr = neu('button', 'Br-knopf-text Osu-mehr', 'Mehr laden');
            mehr.type = 'button';
            mehr.hidden = true;
            haupt.append(mehr);

            // Mehrfachauswahl (Liste)
            const wahlLeiste = neu('div', 'Osu-auswahl-leiste');
            wahlLeiste.hidden = true;
            const wahlText = neu('b');
            const alleLaden = neu('button', 'Br-knopf-text is-primaer Osu-laden');
            alleLaden.type = 'button';
            alleLaden.append(svg('download'), document.createTextNode('Alle herunterladen'));
            const alleMerken = neu('button', 'Br-knopf-text');
            alleMerken.type = 'button';
            alleMerken.append(svg('herz'), document.createTextNode('Merken'));
            const aufheben = neu('button', 'Br-knopf-text is-leer', 'Auswahl aufheben');
            aufheben.type = 'button';
            wahlLeiste.append(wahlText, alleLaden, alleMerken, aufheben);
            haupt.append(wahlLeiste);
            const sets = new Map();
            const wahlZeigen = () => {
                wahlLeiste.hidden = auswahl.size === 0;
                wahlText.textContent = `${auswahl.size} ausgewählt`;
                behaelter.querySelectorAll('.Osu-zeile[data-osu-set]').forEach(zeile => {
                    const an = auswahl.has(Number(zeile.dataset.osuSet));
                    zeile.classList.toggle('is-gewaehlt', an);
                    zeile.querySelector('.Osu-haken')?.setAttribute('aria-checked', String(an));
                });
            };
            const waehlen = id => { auswahl.has(id) ? auswahl.delete(id) : auswahl.add(id); wahlZeigen(); };
            alleLaden.addEventListener('click', () => {
                [...auswahl].map(id => sets.get(id)).filter(s => s && !installiert.has(s.id)).forEach(s => this._osuEinreihen(s, installiert));
                auswahl.clear();
                wahlZeigen();
            });
            alleMerken.addEventListener('click', () => {
                [...auswahl].map(id => sets.get(id)).filter(Boolean).forEach(s => { if (!this._osuGemerkt(s.id)) this._osuMerken(s); });
                auswahl.clear();
                wahlZeigen();
            });
            aufheben.addEventListener('click', () => { auswahl.clear(); wahlZeigen(); });
            wurzel.osuWaehlen = waehlen;

            if (!matchMedia('(pointer: coarse)').matches) {
                const tasten = neu('div', 'Osu-tasten');
                [['↑ ↓', 'wählen'], ['Leertaste', 'Hörprobe'], ['Enter', 'Details'], ['D', 'herunterladen'], ['M', 'merken'], ...(istListe ? [['X', 'auswählen']] : []), ['/', 'suchen']]
                    .forEach(([taste, text]) => {
                        const t = neu('span');
                        taste.split(' ').forEach(k => t.append(neu('kbd', '', k)));
                        t.append(document.createTextNode(text));
                        tasten.append(t);
                    });
                wurzel.append(tasten);
            }

            // Laden
            let anfrage = 0;
            const zeigen = liste => {
                liste.forEach(set => {
                    sets.set(set.id, set);
                    behaelter.append(istListe ? this._osuZeile(set, installiert, waehlen) : this._osuKarte(set, installiert));
                });
            };
            const laden = async () => {
                const nummer = ++anfrage;
                mehr.disabled = true;
                const skin = z.extras.includes('skin');
                status.textContent = z.offset ? 'Lädt weitere …' : 'Sucht …';
                try {
                    if (z.merkliste) {
                        const liste = this._osuMerkliste().filter(s => this._osuPasst(s, z, installiert));
                        zeigen(liste);
                        z.fertig = true;
                    } else {
                        const menge = skin ? this.OSU.SKIN_SEITE : this.OSU.PRO_SEITE;
                        let liste = await this._osuSuchen(z, signal, menge, z.offset);
                        if (nummer !== anfrage || signal.aborted) return;
                        z.offset += menge;
                        z.fertig = liste.length < menge;
                        if (z.ohneInstallierte) liste = liste.filter(s => !installiert.has(s.id));
                        if (skin) {
                            let geprueft = 0;
                            const treffer = [];
                            status.textContent = `Prüft ${liste.length} Maps auf eigenen Skin …`;
                            await this._osuParallel(liste, 6, async set => {
                                const inhalt = await this._osuInhalt(set.id, signal).catch(() => null);
                                geprueft++;
                                if (inhalt?.skin) { treffer.push(set); zeigen([set]); }
                                if (nummer === anfrage) status.textContent = `Prüft Maps auf eigenen Skin … ${geprueft}/${liste.length}`;
                            });
                            if (nummer !== anfrage || signal.aborted) return;
                            if (!treffer.length && !z.fertig) status.textContent = `In diesen ${liste.length} Maps hat keine einen eigenen Skin. „Mehr laden“ prüft die nächsten.`;
                        } else {
                            zeigen(liste);
                        }
                    }
                    mehr.hidden = z.fertig;
                    if (!(window.Sprache ? Sprache.roh(status) : status.textContent).startsWith('In diesen')) status.textContent = behaelter.querySelector('[data-osu-set]') ? '' : z.merkliste ? 'Deine Merkliste ist leer – tippe auf das Herz einer Map, um sie zu merken.' : 'Keine Beatmaps gefunden.';
                } catch (fehler) {
                    if (signal.aborted || nummer !== anfrage) return;
                    status.textContent = navigator.onLine ? `osu.direct antwortet gerade nicht (${fehler.message}).` : 'Du bist offline.';
                } finally {
                    if (nummer === anfrage) mehr.disabled = false;
                }
            };
            mehr.addEventListener('click', laden);
            // Automatisch nachladen, wenn „Mehr laden“ in Sicht kommt (nicht im Skin-Modus: der prüft viele Maps).
            if ('IntersectionObserver' in window && !z.extras.includes('skin')) {
                const beobachter = new IntersectionObserver(eintraege => {
                    if (eintraege.some(e => e.isIntersecting) && !mehr.hidden && !mehr.disabled) laden();
                }, { root: wurzel.closest('.Br-seite'), rootMargin: '400px' });
                beobachter.observe(mehr);
                signal.addEventListener('abort', () => beobachter.disconnect(), { once: true });
            }
            // Der Skin-Filter prüft viele Maps einzeln: Seite gleich zeigen, Treffer kommen nach und nach.
            const erstesLaden = laden();
            if (!z.extras.includes('skin')) await erstesLaden;
        },

        _osuSeitenleiste(z, sofort, sofortBald, signal) {
            const leiste = neu('aside', 'Osu-seitenleiste');
            // Als Blatt (Handy/schmal) erst mit „Ergebnisse zeigen“ suchen, sonst sofort.
            let offen = false;
            let geaendert = false;
            const anwenden = () => { if (offen) geaendert = true; else sofort(); };
            const baldAnwenden = () => { if (offen) geaendert = true; else sofortBald(); };
            leiste.setAttribute('aria-label', 'Filter');
            const blattKopf = neu('div', 'Osu-blatt-kopf');
            blattKopf.append(neu('span', 'Osu-blatt-griff'), neu('h3', '', 'Filter'));
            const reset = neu('button', 'Osu-zuruecksetzen', 'Zurücksetzen');
            reset.type = 'button';
            reset.addEventListener('click', () => {
                Object.assign(z, this._osuZustand(new URLSearchParams()), { q: z.q, alle: true });
                offen = false;
                sofort();
            });
            blattKopf.append(reset);
            leiste.append(blattKopf);
            const abschnitt = text => leiste.append(neu('h4', '', text));

            abschnitt('Status');
            const status = neu('div', 'Osu-chips');
            this.OSU.STATUS.forEach(s => {
                const c = neu('button', 'Osu-chip', s.text);
                c.type = 'button';
                c.setAttribute('aria-pressed', String(z.status.includes(s.wert)));
                c.addEventListener('click', () => {
                    z.status = z.status.includes(s.wert) ? z.status.filter(x => x !== s.wert) : [...z.status, s.wert];
                    c.setAttribute('aria-pressed', String(z.status.includes(s.wert)));
                    anwenden();
                });
                status.append(c);
            });
            leiste.append(status);

            abschnitt('Modus');
            const modi = neu('div', 'Osu-modi');
            Object.keys(this.OSU.MODUS_ID).forEach(m => {
                const c = neu('button', 'Osu-modus', this.OSU.MODUS_KURZ[m]);
                c.type = 'button';
                c.title = this.OSU.MODI[m];
                c.setAttribute('aria-pressed', String(z.modi.length === 0 || z.modi.includes(m)));
                c.addEventListener('click', () => {
                    const alle = z.modi.length ? z.modi : Object.keys(this.OSU.MODUS_ID);
                    const neuModi = alle.includes(m) ? alle.filter(x => x !== m) : [...alle, m];
                    z.modi = neuModi.length === 4 || !neuModi.length ? (neuModi.length ? [] : ['osu']) : neuModi;
                    modi.querySelectorAll('.Osu-modus').forEach((k, i) => k.setAttribute('aria-pressed', String(z.modi.length === 0 || z.modi.includes(Object.keys(this.OSU.MODUS_ID)[i]))));
                    anwenden();
                });
                modi.append(c);
            });
            leiste.append(modi);

            abschnitt('Extras');
            this.OSU.EXTRAS.forEach(extra => {
                const zeile = neu('label', `Osu-schalter-zeile is-${extra.wert}`);
                const sym = neu('span', 'Osu-sym');
                sym.append(svg(extra.icon));
                const text = neu('span', 'Osu-schalter-text', extra.text);
                if (extra.klein) text.append(neu('small', '', extra.klein));
                const box = neu('input', 'Osu-schalter');
                box.type = 'checkbox';
                box.role = 'switch';
                box.checked = z.extras.includes(extra.wert);
                box.addEventListener('change', () => {
                    z.extras = box.checked ? [...z.extras, extra.wert] : z.extras.filter(x => x !== extra.wert);
                    anwenden();
                });
                zeile.append(sym, text, box);
                leiste.append(zeile);
            });

            abschnitt('Sterne');
            const regler = neu('div', 'Osu-regler');
            const werte = neu('div', 'Osu-regler-werte');
            const [vonEl, bisEl] = [neu('span'), neu('span')];
            werte.append(vonEl, bisEl);
            const von = neu('input');
            const bis = neu('input');
            [von, bis].forEach((r, i) => {
                r.type = 'range';
                r.min = '0';
                r.max = '10';
                r.step = '0.5';
                r.value = String(z.sterne[i]);
                r.setAttribute('aria-label', i ? 'Sterne bis' : 'Sterne ab');
            });
            const zeichnen = () => {
                const a = Number(von.value);
                const b = Number(bis.value);
                const fmt = s => s.toLocaleString((window.Sprache?.locale || 'de-DE'), { minimumFractionDigits: 1 });
                vonEl.replaceChildren(document.createTextNode(a > 0 ? 'ab ' : ''), neu('b', '', `★ ${fmt(a)}`));
                bisEl.replaceChildren(neu('b', '', b >= 10 ? '10+' : `★ ${fmt(b)}`));
                regler.style.setProperty('--von', String(a / 10));
                regler.style.setProperty('--bis', String(b / 10));
            };
            const regelnGeaendert = event => {
                let a = Number(von.value);
                let b = Number(bis.value);
                if (a > b) { if (event.target === von) b = a; else a = b; von.value = String(a); bis.value = String(b); }
                z.sterne = [a, b];
                zeichnen();
                baldAnwenden();
            };
            von.addEventListener('input', regelnGeaendert);
            bis.addEventListener('input', regelnGeaendert);
            regler.append(neu('span', 'Osu-regler-spur'), neu('span', 'Osu-regler-aktiv'), von, bis);
            zeichnen();
            leiste.append(regler, werte);

            const auswahl = (name, optionen, wert, setzen, format) => {
                const zeile = neu('label', 'Osu-auswahl');
                const select = neu('select');
                if (wert && !optionen.some(([w]) => w === wert)) optionen = [...optionen, [wert, this._osuBereichText(optionen, wert, format)]];
                optionen.forEach(([w, t]) => select.append(new Option(t, w, false, w === wert)));
                select.addEventListener('change', () => { setzen(select.value); anwenden(); });
                zeile.append(neu('span', '', name), select, svg('runter'));
                leiste.append(zeile);
            };
            abschnitt('BPM · Länge');
            auswahl('BPM', this.OSU.BPM, z.bpm, w => { z.bpm = w; }, x => x);
            auswahl('Länge', this.OSU.LAENGE, z.laenge, w => { z.laenge = w; }, x => this._osuZeit(x));
            abschnitt('Genre · Sprache');
            auswahl('Genre', [['', 'Alle'], ...Object.entries(this.OSU.GENRES).filter(([k]) => k !== '1')], z.genre, w => { z.genre = w; });
            auswahl('Sprache', [['', 'Alle'], ...Object.entries(this.OSU.SPRACHEN).filter(([k]) => k !== '1')], z.sprache, w => { z.sprache = w; });

            abschnitt('Bei mir');
            [['ohneInstallierte', 'Installierte ausblenden', 'haken'], ['merkliste', 'Nur Merkliste', 'herz']].forEach(([schluessel, text, icon]) => {
                const zeile = neu('label', `Osu-schalter-zeile is-${schluessel}`);
                const sym = neu('span', 'Osu-sym');
                sym.append(svg(icon));
                const box = neu('input', 'Osu-schalter');
                box.type = 'checkbox';
                box.role = 'switch';
                box.checked = z[schluessel];
                box.addEventListener('change', () => { z[schluessel] = box.checked; anwenden(); });
                zeile.append(sym, neu('span', 'Osu-schalter-text', text), box);
                leiste.append(zeile);
            });

            const zeigenKnopf = neu('button', 'Br-knopf-text is-primaer Osu-blatt-zeigen', 'Ergebnisse zeigen');
            zeigenKnopf.type = 'button';
            leiste.append(zeigenKnopf);
            const schleier = neu('div', 'Osu-schleier');
            const platz = neu('span');
            platz.hidden = true;
            const zu = () => {
                offen = false;
                leiste.classList.remove('is-offen');
                schleier.classList.remove('is-offen');
                schleier.remove();
                if (platz.isConnected) platz.replaceWith(leiste);
            };
            zeigenKnopf.addEventListener('click', () => { const warGeaendert = geaendert; zu(); geaendert = false; if (warGeaendert) sofort(); });
            schleier.addEventListener('click', () => { const warGeaendert = geaendert; zu(); geaendert = false; if (warGeaendert) sofort(); });
            leiste.addEventListener('keydown', event => { if (event.key === 'Escape' && offen) { event.stopPropagation(); schleier.click(); } });
            signal.addEventListener('abort', zu, { once: true });
            leiste.oeffnen = () => {
                const inhalt = this.el?.inhalt;
                if (!inhalt || offen || !leiste.isConnected) return;
                offen = true;
                leiste.replaceWith(platz);
                inhalt.append(schleier, leiste);
                leiste.classList.add('is-offen');
                schleier.classList.add('is-offen');
                if (!matchMedia('(pointer: coarse)').matches) leiste.querySelector('button, input')?.focus({ preventScroll: true });
            };
            return leiste;
        },

        /** Für die Merkliste (lokal): grob dieselben Filter wie die Suche. */
        _osuPasst(set, z, installiert) {
            const text = z.q.toLowerCase();
            if (text && ![set.titel, set.titelLatein, set.kuenstler, set.kuenstlerLatein, set.mapper, set.quelle, ...(set.tags || [])].some(t => String(t || '').toLowerCase().includes(text))) return false;
            if (z.status.length && !z.status.some(s => s === set.status || (s === 'ranked' && set.status === 'approved') || (s === 'pending' && set.status === 'wip'))) return false;
            if (z.modi.length && !set.diffs.some(d => z.modi.includes(d.modus))) return false;
            if (z.extras.includes('video') && !set.video) return false;
            if (z.extras.includes('sb') && !set.storyboard) return false;
            if (z.extras.includes('fa') && !set.fa) return false;
            if (z.extras.includes('spot') && !set.spotlight) return false;
            if (z.extras.includes('skin') && !this.osuInhalte.get(set.id)?.wert?.skin) return false;
            if ((z.sterne[0] > 0 || z.sterne[1] < 10) && !set.diffs.some(d => d.sterne >= z.sterne[0] && (z.sterne[1] >= 10 || d.sterne <= z.sterne[1]))) return false;
            const bereich = (wert, text) => { const [a, b] = text.split('-'); return (!a || wert >= Number(a)) && (!b || wert <= Number(b)); };
            if (z.bpm && !bereich(set.bpm, z.bpm)) return false;
            if (z.laenge && !bereich(Math.max(0, ...set.diffs.map(d => d.laenge)), z.laenge)) return false;
            if (z.genre && set.genreId !== Number(z.genre)) return false;
            if (z.sprache && set.spracheId !== Number(z.sprache)) return false;
            if (z.ohneInstallierte && installiert.has(set.id)) return false;
            return true;
        },

        // ------------------------------------------------------------ Suche & Daten

        _osuFilterText(z) {
            const f = [];
            z.extras.forEach(e => { const filter = this.OSU.EXTRAS.find(x => x.wert === e)?.filter; if (filter) f.push(filter); });
            if (z.sterne[0] > 0) f.push(`beatmaps.difficulty_rating >= ${z.sterne[0]}`);
            if (z.sterne[1] < 10) f.push(`beatmaps.difficulty_rating <= ${z.sterne[1]}`);
            const bereich = (feld, text) => {
                const [a, b] = text.split('-');
                if (a) f.push(`${feld} >= ${Number(a)}`);
                if (b) f.push(`${feld} <= ${Number(b)}`);
            };
            if (z.bpm) bereich('bpm', z.bpm);
            if (z.laenge) bereich('beatmaps.total_length', z.laenge);
            if (z.genre) f.push(`genre_id = ${Number(z.genre)}`);
            if (z.sprache) f.push(`language_id = ${Number(z.sprache)}`);
            if (z.extraFilter) f.push(...z.extraFilter);
            return f.length ? `[${f.join(' AND ')}]` : '';
        },

        async _osuSuchen(z, signal, menge = this.OSU.PRO_SEITE, offset = z.offset || 0) {
            // Eckige Klammern aus dem Suchtext nehmen – die gehören der Filtersyntax.
            const text = z.q.replace(/[[\]]/g, ' ').trim();
            const q = [text, this._osuFilterText(z)].filter(Boolean).join(' ');
            const p = new URLSearchParams({ amount: String(menge), offset: String(offset) });
            if (q) p.set('q', q);
            if (z.status.length) p.set('status', z.status.map(s => this.OSU.STATUS.find(x => x.wert === s).ids).join(','));
            if (z.modi.length) p.set('mode', z.modi.map(m => this.OSU.MODUS_ID[m]).join(','));
            const sortierung = this.OSU.SORTIERUNG.find(s => s.wert === z.sort)?.api;
            if (sortierung) p.set('sort', sortierung);
            const url = `${this.OSU.SUCHE}?${p}`;
            const gemerkt = this.osuCache.get(url);
            if (gemerkt && Date.now() - gemerkt.zeit < 5 * 60 * 1000) return gemerkt.sets;
            const antwort = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
            if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
            const daten = await antwort.json();
            const sets = (Array.isArray(daten) ? daten : [])
                .filter(set => set && Number.isInteger(set.id) && !set.nsfw)
                .map(set => this._osuModell(set));
            sets.forEach(set => this.osuSets.set(set.id, set));
            this.osuCache.set(url, { zeit: Date.now(), sets });
            if (this.osuCache.size > 60) this.osuCache.delete(this.osuCache.keys().next().value);
            return sets;
        },

        /** Rohdaten der Mirror-API (osu!-API-v2-Format) → was Karte, Detailseite und Download brauchen. */
        _osuModell(set) {
            const text = (wert, max) => String(wert || '').slice(0, max);
            return {
                id: set.id,
                titel: text(set.title_unicode || set.title, 200),
                titelLatein: text(set.title, 200),
                kuenstler: text(set.artist_unicode || set.artist, 200),
                kuenstlerLatein: text(set.artist, 200),
                mapper: text(set.creator, 60),
                mapperId: Number(set.user_id) || 0,
                status: text(set.status, 20),
                cover: set.covers?.['card@2x'] || set.covers?.card || '',
                grossCover: set.covers?.['cover@2x'] || set.covers?.cover || '',
                listenCover: set.covers?.['list@2x'] || set.covers?.list || '',
                vorschau: set.preview_url ? String(set.preview_url).replace(/^\/\//, 'https://') : `https://b.ppy.sh/preview/${set.id}.mp3`,
                bpm: Number(set.bpm) || 0,
                favoriten: Number(set.favourite_count) || 0,
                plays: Number(set.play_count) || 0,
                video: Boolean(set.video),
                storyboard: Boolean(set.storyboard),
                fa: Number(set.track_id) || 0,
                spotlight: Boolean(set.spotlight),
                quelle: text(set.source, 200),
                tags: text(set.tags, 1000).split(/\s+/).filter(Boolean).slice(0, 40),
                eingereicht: set.submitted_date || '',
                gerankt: set.ranked_date || '',
                aktualisiert: set.last_updated || '',
                genreId: Number(set.genre_id) || 0,
                spracheId: Number(set.language_id) || 0,
                genre: this.OSU.GENRES[set.genre_id] || '',
                sprache: this.OSU.SPRACHEN[set.language_id] || '',
                beschreibung: typeof set.description === 'object' ? String(set.description?.description || '') : '',
                diffs: (set.beatmaps || [])
                    .map(b => ({
                        id: Number(b.id) || 0,
                        name: text(b.version, 120),
                        sterne: Number(b.difficulty_rating) || 0,
                        modus: text(b.mode || 'osu', 10),
                        laenge: Number(b.total_length) || 0,
                        bpm: Number(b.bpm) || 0,
                        cs: Number(b.cs) || 0,
                        ar: Number(b.ar) || 0,
                        od: Number(b.accuracy) || 0,
                        hp: Number(b.drain) || 0,
                        kreise: Number(b.count_circles) || 0,
                        slider: Number(b.count_sliders) || 0,
                        spinner: Number(b.count_spinners) || 0,
                        combo: Number(b.max_combo) || 0,
                        plays: Number(b.playcount) || 0
                    }))
                    .sort((a, b) => a.sterne - b.sterne)
            };
        },

        /** Set laden: osu.direct (aktuelle Sterne, Featured Artist) und catboy.best (Beschreibung) parallel, zusammengeführt. */
        async _osuSetLaden(id, signal) {
            const bekannt = this.osuSets.get(id);
            if (bekannt?.voll) return bekannt;
            const holen = async quelle => {
                const antwort = await fetch(quelle(id), { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
                if (antwort.status === 404) return null;
                if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
                const daten = await antwort.json();
                if (!daten || daten.id !== id) throw new Error('Unerwartete Antwort');
                return daten;
            };
            const [catboy, direkt] = await Promise.allSettled(this.OSU.SETS.map(holen));
            if (signal?.aborted) throw new DOMException('Abgebrochen', 'AbortError');
            const roh = [direkt, catboy].filter(e => e.status === 'fulfilled' && e.value).map(e => e.value);
            if (!roh.length) {
                if ([direkt, catboy].every(e => e.status === 'fulfilled')) return null; // beide: gibt es nicht
                throw new Error('Kein Mirror erreichbar.');
            }
            const basis = { ...roh[0] };
            const beschreibung = roh.find(r => typeof r.description === 'object' && r.description?.description);
            if (beschreibung) basis.description = beschreibung.description;
            basis.track_id ??= roh.find(r => r.track_id)?.track_id;
            const set = this._osuModell(basis);
            set.voll = true;
            this.osuSets.set(id, set);
            return set;
        },

        /** Dateien der .osz laut osu.direct: Video, Storyboard, Skin, Hitsounds … mit Größen. */
        _osuInhalt(id, signal) {
            const gemerkt = this.osuInhalte.get(id);
            if (gemerkt) return gemerkt.promise;
            const promise = (async () => {
                const antwort = await fetch(this.OSU.INHALT(id), { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
                if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
                const daten = await antwort.json();
                const typen = {};
                (Array.isArray(daten) ? daten : []).forEach(datei => {
                    const typ = String(datei?.type || 'andere');
                    typen[typ] ||= { anzahl: 0, bytes: 0 };
                    typen[typ].anzahl++;
                    typen[typ].bytes += Number(datei?.size) || 0;
                });
                const gesamt = Object.values(typen).reduce((summe, t) => summe + t.bytes, 0);
                const wert = { typen, gesamt, ohneVideo: gesamt - (typen.video?.bytes || 0), skin: (typen['skin-assets']?.anzahl || 0) > 0 };
                this.osuInhalte.get(id).wert = wert;
                if (wert.skin) this._osuSkinMarkieren(id);
                return wert;
            })();
            this.osuInhalte.set(id, { promise });
            promise.catch(() => this.osuInhalte.delete(id));
            if (this.osuInhalte.size > 400) this.osuInhalte.delete(this.osuInhalte.keys().next().value);
            return promise;
        },

        async _osuParallel(liste, anzahl, fn) {
            let i = 0;
            const arbeiter = async () => { while (i < liste.length) await fn(liste[i++]); };
            await Promise.all(Array.from({ length: Math.min(anzahl, liste.length) }, arbeiter));
        },

        /** Ähnliche Maps: Sterne ± 0,5 und BPM ± 15 der schwersten Diff, gleiche Sprache, nur Ranked/Loved. */
        async _osuAehnlich(set, signal, menge = 8) {
            const modus = set.diffs.some(d => d.modus === 'osu') ? 'osu' : set.diffs[0]?.modus || 'osu';
            const diffs = set.diffs.filter(d => d.modus === modus);
            const ziel = diffs[diffs.length - 1]?.sterne || 0;
            const bpm = Math.round(set.bpm);
            const runden = x => Math.round(x * 10) / 10;
            const sterne = [runden(Math.max(0, ziel - 0.5)), runden(ziel + 0.5)];
            const basis = { ...this._osuZustand(new URLSearchParams()), modi: [modus], status: ['ranked', 'loved'], sort: 'beliebt' };
            const filter = [`beatmaps.difficulty_rating >= ${sterne[0]}`, `beatmaps.difficulty_rating <= ${sterne[1]}`];
            if (bpm) filter.push(`bpm >= ${bpm - 15}`, `bpm <= ${bpm + 15}`);
            const mitSprache = set.spracheId > 1 && set.spracheId !== 14;
            const holen = async sprache => this._osuSuchen({ ...basis, extraFilter: [...filter, ...(sprache ? [`language_id = ${set.spracheId}`] : [])] }, signal, 24, 0);
            let liste = await holen(mitSprache);
            if (mitSprache && liste.length < 6) liste = [...liste, ...await holen(false)];
            const gesehen = new Set([`${set.kuenstlerLatein}|${set.titelLatein}`.toLowerCase()]);
            const sets = [];
            for (const s of liste) {
                const schluessel = `${s.kuenstlerLatein}|${s.titelLatein}`.toLowerCase();
                if (s.id === set.id || gesehen.has(schluessel)) continue;
                gesehen.add(schluessel);
                const naechste = s.diffs.filter(d => d.modus === modus).sort((a, b) => Math.abs(a.sterne - ziel) - Math.abs(b.sterne - ziel))[0];
                sets.push({ ...s, grund: naechste ? `„${naechste.name}“ ★ ${naechste.sterne.toFixed(1)}` : '' });
                if (sets.length >= menge) break;
            }
            const url = this._osuUrl({ ...basis, sterne, bpm: bpm ? `${bpm - 15}-${bpm + 15}` : '', sprache: mitSprache ? String(set.spracheId) : '' });
            return { sets, ziel, bpm, sprache: mitSprache ? set.sprache : '', url };
        },

        // ------------------------------------------------------------ Detailseite (astrie://osu/<id>)

        async _osuDetail(id, seite, signal) {
            const set = await this._osuSetLaden(id, signal);
            if (!set) {
                seite.append(this._hinweisKarte('Map nicht gefunden', `Ein Beatmap-Set mit der Nummer ${id} gibt es nicht (mehr).`, [
                    { text: 'Zur Suche', primaer: true, run: () => this.navigieren(this._tab(), 'astrie://osu') }
                ]));
                return { titel: 'Nicht gefunden', modus: 'osu' };
            }
            const installiert = await this._osuInstalliert();
            const wurzel = neu('div', 'Osu-wurzel');
            const detail = neu('article', 'Osu-detail');
            detail.dataset.osuSet = String(set.id);
            detail.dataset.status = set.status;
            wurzel.append(detail);
            seite.append(wurzel);
            const inhaltPromise = this._osuInhalt(set.id, signal).catch(() => null);

            const zurueck = neu('button', 'Osu-zurueck');
            zurueck.type = 'button';
            zurueck.append(svg('links'), document.createTextNode('Zurück'));
            zurueck.addEventListener('click', () => {
                const tab = this._tab();
                if (tab?.index > 0) this.zurueck(); else this.navigieren(tab, 'astrie://osu');
            });

            // Kopf mit großem Cover
            const held = neu('header', 'Osu-held');
            const bild = set.grossCover ? this._bild(set.grossCover) : null;
            if (bild) {
                bild.className = 'Osu-held-bild';
                held.append(bild);
            }
            if (set.fa) {
                const fa = neu('div', 'Osu-fa-karte');
                const blase = neu('span', 'Osu-fa-blase');
                blase.append(svg('note'));
                const text = neu('div');
                text.append(neu('b', '', 'Featured Artist'), neu('small', '', 'Offiziell lizenzierte Musik – darf auch in Videos und Streams laufen.'));
                fa.append(blase, text);
                held.append(fa);
            }
            const heldText = neu('div', 'Osu-held-text');
            const badges = this._osuBadges(set, true);
            heldText.append(badges, neu('h1', 'Osu-held-titel', set.titel), neu('p', 'Osu-held-kuenstler', set.kuenstler));
            if (set.titelLatein && set.titelLatein !== set.titel) heldText.append(neu('p', 'Osu-held-latein', `${set.kuenstlerLatein} – ${set.titelLatein}`));
            const mapper = neu('p', 'Osu-held-mapper');
            mapper.append(document.createTextNode('Map von '));
            const mapperLink = neu('a', '', set.mapper);
            mapperLink.href = '#';
            mapperLink.dataset.brHref = `astrie://osu?q=${encodeURIComponent(set.mapper)}&modi=alle&sort=beliebt`;
            mapperLink.title = `Alle Maps von ${set.mapper}`;
            mapper.append(mapperLink);
            const datum = iso => iso ? new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { month: 'long', year: 'numeric' }).format(Date.parse(iso)) : '';
            if (set.gerankt) mapper.append(document.createTextNode(` · ${T(set.status === 'loved' ? 'Loved seit {1}' : 'gerankt {1}', datum(set.gerankt))}`));
            heldText.append(mapper);

            // Aktionen
            const aktionen = neu('div', 'Osu-detail-aktionen');
            const split = neu('div', 'Osu-split');
            const laden = neu('button', 'Br-knopf-text is-primaer Osu-laden');
            laden.type = 'button';
            const pfeil = neu('button', 'Br-knopf-text is-primaer Osu-split-pfeil');
            pfeil.type = 'button';
            pfeil.setAttribute('aria-label', 'Download-Art wählen');
            pfeil.setAttribute('aria-haspopup', 'menu');
            pfeil.append(svg('runter'));
            pfeil.hidden = !set.video;
            split.append(laden, pfeil);
            const hoeren = neu('button', 'Br-knopf-text Osu-hoeren');
            hoeren.type = 'button';
            hoeren.dataset.osuPlay = 'text';
            hoeren.append(svg('play'), neu('span', '', 'Hörprobe'));
            const merken = this._osuMerkKnopf(set, true);
            const teilen = neu('button', 'Br-knopf-text');
            teilen.type = 'button';
            teilen.append(svg('teilen'), document.createTextNode('Teilen'));
            teilen.addEventListener('click', () => this._osuTeilen(set));
            const osuLink = neu('a', 'Br-knopf-text', 'Auf osu! ansehen ↗');
            osuLink.href = `https://osu.ppy.sh/beatmapsets/${set.id}`;
            osuLink.dataset.brExtern = osuLink.href;
            aktionen.append(split, hoeren, merken, teilen, osuLink);
            heldText.append(aktionen);
            held.append(heldText);
            const balken = neu('span', 'Osu-vorschau-balken is-detail');

            let inhalt = null;
            const mb = bytes => `${(bytes / 1048576).toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: 1, minimumFractionDigits: bytes < 10485760 ? 1 : 0 })} MB`;
            const ohneVideoBevorzugt = () => this._lesen('osuOhneVideo', false) === true;
            const unten = neu('div', 'Osu-unten-laden');
            const untenKnopf = neu('button', 'Br-knopf-text is-primaer Osu-laden');
            untenKnopf.type = 'button';
            unten.append(untenKnopf);
            detail.knopfSetzen = () => {
                const laeuft = this.osuLaeuft.get(set.id);
                const da = installiert.has(set.id);
                const ohne = set.video && ohneVideoBevorzugt();
                const groesse = inhalt ? ` · ${mb(ohne ? inhalt.ohneVideo : inhalt.gesamt)}` : '';
                const text = laeuft || (da ? 'Abspielen' : `${T('Herunterladen')}${set.video && ohne ? ` ${T('· ohne Video')}` : ''}${groesse}`);
                [laden, untenKnopf].forEach(k => {
                    k.replaceChildren(svg(da ? 'play' : 'download'), document.createTextNode(text));
                    k.disabled = Boolean(laeuft);
                });
                pfeil.hidden = !set.video || da;
                pfeil.disabled = Boolean(laeuft);
                detail.classList.toggle('is-installiert', da);
            };
            detail.knopfSetzen();
            const losLaden = async ohneVideo => {
                if (installiert.has(set.id) && await this._osuAbspielen(set.id)) return;
                installiert.delete(set.id);
                this._osuEinreihen(set, installiert, { ohneVideo });
            };
            laden.addEventListener('click', () => losLaden(set.video && ohneVideoBevorzugt()));
            untenKnopf.addEventListener('click', () => losLaden(set.video && ohneVideoBevorzugt()));
            pfeil.addEventListener('click', event => { event.stopPropagation(); this._osuDownloadMenue(pfeil, inhalt, mb, losLaden, () => detail.knopfSetzen()); });
            hoeren.addEventListener('click', () => this._vorschau(set, detail));

            // Was steckt drin + Schwierigkeiten | Mehr vom Mapper / Künstler
            const zwei = neu('div', 'Osu-zwei');
            const links = neu('div', 'Osu-spalte');
            const rechts = neu('div', 'Osu-spalte');
            zwei.append(links, rechts);
            const drinTitel = neu('h2', 'Osu-abschnitt', 'Was steckt drin');
            const drin = neu('div', 'Osu-drin');
            drin.append(neu('p', 'Osu-status', 'Schaut in die .osz …'));
            links.append(drinTitel, drin);

            const modi = [...new Set(set.diffs.map(d => d.modus))];
            const diffsTitel = neu('h2', 'Osu-abschnitt');
            diffsTitel.append(document.createTextNode('Schwierigkeiten'), neu('span', 'Osu-abschnitt-rechts', `${modi.map(m => this.OSU.MODI[m] || m).join(' · ')} · ${set.diffs.length}`));
            const diffs = neu('div', 'Osu-diff-liste');
            set.diffs.forEach((d, i) => {
                const zeile = neu('div', 'Osu-diff-zeile');
                if (i === set.diffs.length - 1) zeile.classList.add('is-schwerste');
                zeile.style.setProperty('--farbe', this._sternFarbe(d.sterne));
                const sterne = neu('span', 'Osu-stern-pille', `★ ${d.sterne.toFixed(2)}`);
                if (d.sterne > 6.5) sterne.classList.add('is-dunkel');
                const name = neu('div', 'Osu-diff-name');
                name.append(neu('strong', '', d.name), neu('span', '', [
                    modi.length > 1 ? this.OSU.MODI[d.modus] || d.modus : '',
                    d.laenge ? this._osuZeit(d.laenge) : '',
                    d.combo ? `${d.combo}x Combo` : '',
                    (d.kreise + d.slider + d.spinner) ? `${d.kreise} Kreise · ${d.slider} Slider · ${d.spinner} Spinner` : ''
                ].filter(Boolean).join(' · ')));
                const werte = neu('div', 'Osu-werte');
                [['CS', d.cs], ['AR', d.ar], ['OD', d.od], ['HP', d.hp]].forEach(([kurz, wert]) => {
                    const wertEl = neu('div', 'Osu-wert');
                    wertEl.style.setProperty('--anteil', String(Math.min(1, wert / 10)));
                    wertEl.title = `${{ CS: 'Kreisgröße', AR: 'Annäherungsrate', OD: 'Genauigkeit', HP: 'HP-Abzug' }[kurz]}: ${wert}`;
                    wertEl.append(neu('span', 'Osu-wert-name', kurz), neu('span', 'Osu-wert-balken'), neu('span', 'Osu-wert-zahl', String(Math.round(wert * 10) / 10)));
                    werte.append(wertEl);
                });
                zeile.append(sterne, name, werte);
                diffs.append(zeile);
            });
            links.append(diffsTitel, diffs);

            const miniBlock = (titel, url) => {
                const kopf = neu('h2', 'Osu-abschnitt');
                kopf.append(document.createTextNode(titel));
                const alle = neu('a', 'Osu-alle-link', 'Alle ›');
                alle.href = '#';
                alle.dataset.brHref = url;
                kopf.append(alle);
                const liste = neu('div', 'Osu-mini-liste');
                liste.append(neu('p', 'Osu-status', 'Lädt …'));
                rechts.append(kopf, liste);
                return liste;
            };
            const mapperListe = miniBlock(`Mehr von ${set.mapper}`, `astrie://osu?q=${encodeURIComponent(set.mapper)}&modi=alle&sort=beliebt`);
            const kuenstlerListe = miniBlock(`Mehr von ${set.kuenstlerLatein || set.kuenstler}`, `astrie://osu?q=${encodeURIComponent(set.kuenstlerLatein || set.kuenstler)}&modi=alle&status=ranked,loved&sort=beliebt`);

            // Ähnliche Beatmaps
            const aehnlichKopf = neu('h2', 'Osu-abschnitt');
            aehnlichKopf.append(document.createTextNode('Ähnliche Beatmaps'));
            const aehnlichInfo = neu('span', 'Osu-abschnitt-info');
            const aehnlichAlle = neu('a', 'Osu-alle-link', 'Mehr ähnliche ›');
            aehnlichAlle.href = '#';
            aehnlichAlle.hidden = true;
            aehnlichKopf.append(aehnlichInfo, aehnlichAlle);
            const aehnlich = neu('div', 'Osu-raster is-vier');
            const aehnlichStatus = neu('p', 'Osu-status', 'Sucht ähnliche Maps …');

            // Infos
            const laenge = Math.max(0, ...set.diffs.map(d => d.laenge));
            const datumKurz = iso => iso ? new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { dateStyle: 'medium' }).format(Date.parse(iso)) : '';
            const fakten = neu('dl', 'Osu-fakten-gross');
            [
                ['Länge', laenge ? this._osuZeit(laenge) : ''],
                ['BPM', set.bpm ? String(Math.round(set.bpm)) : ''],
                ['Gespielt', set.plays ? set.plays.toLocaleString((window.Sprache?.locale || 'de-DE')) : ''],
                ['Favoriten', set.favoriten.toLocaleString((window.Sprache?.locale || 'de-DE'))],
                ['Genre', set.genre],
                ['Sprache', set.sprache],
                ['Eingereicht', datumKurz(set.eingereicht)],
                [set.status === 'loved' ? 'Loved seit' : 'Gerankt', datumKurz(set.gerankt)],
                ['Aktualisiert', datumKurz(set.aktualisiert)],
                ['Quelle', set.quelle]
            ].filter(([, wert]) => wert).forEach(([name, wert]) => {
                const paar = neu('div');
                paar.append(neu('dt', '', name), neu('dd', '', wert));
                fakten.append(paar);
            });

            detail.append(zurueck, held, balken, zwei, aehnlichKopf, aehnlichStatus, aehnlich, neu('h2', 'Osu-abschnitt', 'Infos'), fakten);

            // Beschreibung (von catboy.best, als HTML → gesäubert)
            if (set.beschreibung.trim()) {
                const html = new DOMParser().parseFromString(set.beschreibung, 'text/html');
                const text = neu('div', 'Br-lesen Osu-beschreibung');
                text.append(this._saeubern(html.body, { basis: `https://osu.ppy.sh/beatmapsets/${set.id}`, art: 'osu' }));
                if (text.textContent.trim()) detail.append(neu('h2', 'Osu-abschnitt', 'Beschreibung'), text);
            }
            // Tags → Suche
            if (set.tags.length) {
                const tags = neu('div', 'Osu-tags');
                set.tags.forEach(tag => {
                    const chip = neu('a', 'Osu-chip', tag);
                    chip.href = '#';
                    chip.dataset.brHref = `astrie://osu?q=${encodeURIComponent(tag)}`;
                    tags.append(chip);
                });
                detail.append(neu('h2', 'Osu-abschnitt', 'Tags'), tags);
            }
            if (set.storyboard) {
                detail.append(neu('p', 'Br-hinweis', 'Diese Map hat ein Storyboard. Es läuft im Mediaplayer, wenn unter Einstellungen → osu! „Beatmap-Storyboard“ an ist.'));
            }
            detail.append(unten);

            // Nachladen: Inhalt, Mapper, Künstler, Ähnliche
            inhaltPromise.then(wert => {
                if (signal.aborted) return;
                inhalt = wert;
                detail.knopfSetzen();
                drin.replaceChildren(...this._osuDrinKacheln(set, wert, mb));
            });
            const miniFuellen = (liste, sets) => {
                liste.replaceChildren();
                if (!sets.length) return liste.append(neu('p', 'Osu-status', 'Keine weiteren Maps gefunden.'));
                sets.slice(0, 3).forEach(s => liste.append(this._osuMini(s)));
            };
            const basis = this._osuZustand(new URLSearchParams());
            this._osuSuchen({ ...basis, modi: [], sort: 'beliebt', extraFilter: [`user_id = ${set.mapperId}`] }, signal, 8, 0)
                .then(sets => miniFuellen(mapperListe, sets.filter(s => s.id !== set.id)))
                .catch(() => miniFuellen(mapperListe, []));
            this._osuSuchen({ ...basis, q: set.kuenstlerLatein || set.kuenstler, modi: [], status: ['ranked', 'loved'], sort: 'beliebt' }, signal, 12, 0)
                .then(sets => {
                    const gesehen = new Set([set.titelLatein.toLowerCase()]);
                    miniFuellen(kuenstlerListe, sets.filter(s => {
                        const t = s.titelLatein.toLowerCase();
                        if (s.id === set.id || gesehen.has(t) || s.kuenstlerLatein.toLowerCase() !== set.kuenstlerLatein.toLowerCase()) return false;
                        gesehen.add(t);
                        return true;
                    }));
                })
                .catch(() => miniFuellen(kuenstlerListe, []));
            this._osuAehnlich(set, signal, 8).then(ergebnis => {
                aehnlichStatus.textContent = ergebnis.sets.length ? '' : 'Keine ähnlichen Ranked- oder Loved-Maps gefunden.';
                aehnlichInfo.textContent = ` · ★ ${ergebnis.ziel.toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: 1 })} ± 0,5${ergebnis.bpm ? `, ${ergebnis.bpm} BPM ± 15` : ''}${ergebnis.sprache ? `, ${ergebnis.sprache}` : ''}`;
                aehnlichAlle.dataset.brHref = ergebnis.url;
                aehnlichAlle.hidden = !ergebnis.sets.length;
                ergebnis.sets.forEach(s => aehnlich.append(this._osuKarte(s, installiert, { grund: s.grund })));
            }).catch(fehler => {
                if (!signal.aborted) aehnlichStatus.textContent = `Ähnliche Maps gerade nicht erreichbar (${fehler.message}).`;
            });

            return { titel: `${set.kuenstler} – ${set.titel}`, modus: 'osu', icon: set.cover || null };
        },

        _osuDrinKacheln(set, inhalt, mb) {
            const t = inhalt?.typen || {};
            const anzahl = (typ, eins, viele) => { const n = t[typ]?.anzahl || 0; return n === 1 ? T(eins) : T(viele, n); };
            const kacheln = [
                ['video', 'video', 'Video', t.video ? mb(t.video.bytes) : 'keins', !t.video && !set.video],
                ['sb', 'funkeln', 'Storyboard', t['storyboard-assets'] ? anzahl('storyboard-assets', '1 Bild', '{1} Bilder') : (t.storyboard || set.storyboard) ? 'Skript in der .osb' : 'keins', !t.storyboard && !t['storyboard-assets'] && !set.storyboard],
                ['skin', 'pinsel', 'Eigener Skin', t['skin-assets'] ? T('{1} · Hitcircle, Cursor …', anzahl('skin-assets', '1 Element', '{1} Elemente')) : 'keiner', !t['skin-assets']],
                ['hitsound', 'ton', 'Eigene Hitsounds', t.hitsound ? anzahl('hitsound', '1 Datei', '{1} Dateien') : 'keine', !t.hitsound],
                ['audio', 'note', 'Audio', [t.audio ? mb(t.audio.bytes) : '', set.bpm ? `${Math.round(set.bpm)} BPM` : ''].filter(Boolean).join(' · ') || '–', false],
                ['hintergrund', 'bildIcon', 'Hintergrund', t.background ? `${anzahl('background', '1 Bild', '{1} Bilder')} · ${mb(t.background.bytes)}` : 'keiner', !t.background]
            ];
            if (!inhalt) return [neu('p', 'Osu-status', 'osu.direct kennt den Inhalt dieser Map gerade nicht.')];
            return kacheln.map(([art, icon, titel, klein, aus]) => {
                const k = neu('div', `Osu-kachel is-${art}${aus ? ' is-aus' : ''}`);
                const sym = neu('span', 'Osu-sym');
                sym.append(svg(icon));
                const text = neu('div');
                text.append(neu('b', '', titel), neu('small', '', klein));
                k.append(sym, text);
                return k;
            });
        },

        _osuDownloadMenue(anker, inhalt, mb, losLaden, geaendert) {
            document.querySelector('.Osu-menue')?.remove();
            const menue = neu('div', 'Osu-menue');
            menue.setAttribute('role', 'menu');
            const immer = { an: false };
            const eintrag = (icon, text, klein, los) => {
                const k = neu('button', 'Osu-menue-eintrag');
                k.type = 'button';
                k.setAttribute('role', 'menuitem');
                k.append(svg(icon), neu('span', '', text), neu('small', '', klein));
                k.addEventListener('click', () => { schliessen(); los(); });
                menue.append(k);
                return k;
            };
            const wahl = ohneVideo => {
                if (immer.an) { this._speichern('osuOhneVideo', ohneVideo); geaendert(); }
                losLaden(ohneVideo);
            };
            eintrag('video', 'Mit Video', inhalt ? mb(inhalt.gesamt) : '', () => wahl(false));
            eintrag('note', 'Ohne Video', inhalt ? mb(inhalt.ohneVideo) : 'kleiner', () => wahl(true));
            const immerKnopf = neu('button', 'Osu-menue-eintrag is-haken');
            immerKnopf.type = 'button';
            immerKnopf.setAttribute('role', 'menuitemcheckbox');
            immerKnopf.setAttribute('aria-checked', 'false');
            immerKnopf.append(svg('haken'), neu('span', '', 'Immer so herunterladen'));
            immerKnopf.addEventListener('click', event => {
                event.stopPropagation();
                immer.an = !immer.an;
                immerKnopf.setAttribute('aria-checked', String(immer.an));
            });
            menue.append(immerKnopf);
            const rahmen = anker.closest('.Osu-wurzel') || document.body;
            rahmen.append(menue);
            const a = anker.closest('.Osu-split').getBoundingClientRect();
            const r = rahmen.getBoundingClientRect();
            menue.style.left = `${Math.max(0, a.left - r.left)}px`;
            menue.style.top = `${a.bottom - r.top + 6}px`;
            const schliessen = () => { menue.remove(); document.removeEventListener('pointerdown', aussen, true); document.removeEventListener('keydown', taste, true); };
            const aussen = event => { if (!menue.contains(event.target)) schliessen(); };
            const taste = event => { if (event.key === 'Escape') { event.stopPropagation(); schliessen(); anker.focus(); } };
            document.addEventListener('pointerdown', aussen, true);
            document.addEventListener('keydown', taste, true);
            menue.querySelector('button')?.focus();
        },

        // ------------------------------------------------------------ Karten, Zeilen, Mini

        _osuBadges(set, statisch = false) {
            const badges = neu('div', `Osu-badges${statisch ? ' is-statisch' : ''}`);
            badges.append(neu('span', 'Osu-badge is-status', set.status || 'unbekannt'));
            const badge = (klasse, icon, text, titel) => {
                const b = neu('span', `Osu-badge ${klasse}`);
                b.title = titel;
                b.append(svg(icon), document.createTextNode(text));
                badges.append(b);
            };
            if (set.fa) badge('is-fa', 'note', 'FA', 'Featured Artist: offiziell lizenzierte Musik');
            if (set.video) badge('is-video', 'video', 'Video', 'Mit Hintergrundvideo');
            if (set.storyboard) badge('is-sb', 'funkeln', 'SB', 'Mit Storyboard');
            if (this.osuInhalte.get(set.id)?.wert?.skin) badge('is-skin', 'pinsel', 'Skin', 'Bringt einen eigenen Skin mit');
            return badges;
        },

        _osuSkinMarkieren(id) {
            document.querySelectorAll(`[data-osu-set="${id}"] .Osu-badges`).forEach(badges => {
                if (badges.querySelector('.is-skin')) return;
                const b = neu('span', 'Osu-badge is-skin');
                b.title = 'Bringt einen eigenen Skin mit';
                b.append(svg('pinsel'), document.createTextNode('Skin'));
                badges.append(b);
            });
        },

        _osuMerkKnopf(set, mitText = false) {
            const knopf = neu('button', mitText ? 'Br-knopf-text Osu-merken' : 'Osu-rund Osu-merken');
            knopf.type = 'button';
            knopf.dataset.osuMerken = String(set.id);
            const setzen = () => {
                const an = this._osuGemerkt(set.id);
                knopf.setAttribute('aria-pressed', String(an));
                knopf.title = an ? 'Von der Merkliste nehmen' : 'Merken';
                knopf.setAttribute('aria-label', knopf.title);
                knopf.replaceChildren(svg(an ? 'herz' : 'herzLeer'), ...(mitText ? [document.createTextNode(an ? 'Gemerkt' : 'Merken')] : []));
            };
            knopf.merkSetzen = setzen;
            setzen();
            knopf.addEventListener('click', event => { event.stopPropagation(); this._osuMerken(set); });
            return knopf;
        },

        _osuSterneText(set) {
            const sterne = set.diffs.map(d => d.sterne);
            if (!sterne.length) return '';
            const a = Math.min(...sterne).toFixed(1);
            const b = Math.max(...sterne).toFixed(1);
            return a === b ? `★ ${a}` : `★ ${a}–${b}`;
        },

        _osuZeit(sekunden) {
            return `${Math.floor(sekunden / 60)}:${String(sekunden % 60).padStart(2, '0')}`;
        },

        _osuDiffPunkte(set, max = 14) {
            const diffs = neu('div', 'Osu-diffs');
            set.diffs.slice(0, max).forEach(d => {
                const punkt = neu('span', 'Osu-diff');
                punkt.style.setProperty('--farbe', this._sternFarbe(d.sterne));
                punkt.title = `${d.name} · ★ ${d.sterne.toFixed(2)}${d.modus !== 'osu' ? ` · ${d.modus}` : ''}`;
                diffs.append(punkt);
            });
            if (set.diffs.length > max) diffs.append(neu('span', 'Osu-diff-mehr', `+${set.diffs.length - max}`));
            return diffs;
        },

        _osuKarte(set, installiert, { klein = false, grund = '' } = {}) {
            const karte = neu('article', `Osu-karte${klein ? ' is-klein' : ''}`);
            karte.dataset.status = set.status;
            karte.dataset.set = String(set.id);
            karte.dataset.osuSet = String(set.id);
            karte.dataset.osuFokus = '';
            karte.tabIndex = -1;
            karte.osuSet = set;

            const cover = neu('div', 'Osu-cover');
            const bild = set.cover ? this._bild(set.cover) : null;
            if (bild) cover.append(bild);
            cover.addEventListener('click', event => {
                if (event.target.closest('button')) return;
                this.navigieren(this._tab(), `astrie://osu/${set.id}`);
            });
            const vorhoeren = neu('button', 'Osu-vorhoeren');
            vorhoeren.type = 'button';
            vorhoeren.dataset.osuPlay = '';
            vorhoeren.setAttribute('aria-label', `„${set.titel}“ vorhören`);
            vorhoeren.append(svg('play'));
            vorhoeren.addEventListener('click', () => this._vorschau(set, karte));
            const ecke = neu('div', 'Osu-ecke');
            ecke.append(this._osuMerkKnopf(set));
            cover.append(vorhoeren, this._osuBadges(set), ecke, neu('span', 'Osu-vorschau-balken'));

            const info = neu('div', 'Osu-info');
            const titel = neu('a', 'Osu-titel', set.titel);
            titel.href = '#';
            titel.dataset.brHref = `astrie://osu/${set.id}`;
            titel.title = set.titel;
            const mapperZeile = neu('p', 'Osu-mapper', `Map von ${set.mapper}`);
            if (grund) mapperZeile.append(document.createTextNode(' · '), neu('span', 'Osu-grund', grund));
            info.append(titel, neu('p', 'Osu-kuenstler', set.kuenstler), mapperZeile, this._osuDiffPunkte(set));

            const laenge = Math.max(0, ...set.diffs.map(d => d.laenge));
            const fakten = neu('div', 'Osu-fakten');
            [this._osuSterneText(set), laenge ? this._osuZeit(laenge) : null, set.bpm ? `${Math.round(set.bpm)} BPM` : null, `♥ ${this._kurzZahl(set.favoriten)}`]
                .filter(Boolean).forEach(text => fakten.append(neu('span', '', text)));
            info.append(fakten);

            const laden = neu('button', 'Br-knopf-text is-primaer Osu-laden');
            laden.type = 'button';
            const rundLaden = neu('button', 'Osu-rund is-primaer Osu-laden-rund');
            rundLaden.type = 'button';
            if (!klein) {
                const aktionen = neu('div', 'Osu-aktionen');
                const teilen = neu('button', 'Br-knopf-text');
                teilen.type = 'button';
                teilen.append(svg('teilen'), document.createTextNode('Teilen'));
                teilen.addEventListener('click', () => this._osuTeilen(set));
                aktionen.append(laden, teilen);
                info.append(aktionen);
            }
            karte.append(cover, info, rundLaden);

            const knopfSetzen = () => {
                const laeuft = this.osuLaeuft.get(set.id);
                const da = installiert.has(set.id);
                laden.replaceChildren(svg(da ? 'play' : 'download'), document.createTextNode(laeuft || (da ? 'Abspielen' : 'Herunterladen')));
                laden.disabled = Boolean(laeuft);
                rundLaden.replaceChildren(laeuft ? neu('span', 'Osu-rund-text', laeuft.replace(' …', '').slice(0, 5)) : svg(da ? 'play' : 'download'));
                rundLaden.disabled = Boolean(laeuft);
                rundLaden.setAttribute('aria-label', da ? 'Abspielen' : 'Herunterladen');
                karte.classList.toggle('is-installiert', da);
            };
            karte.knopfSetzen = knopfSetzen;
            karte.osuLaden = () => this._osuLadenOderSpielen(set, installiert);
            knopfSetzen();
            laden.addEventListener('click', karte.osuLaden);
            rundLaden.addEventListener('click', karte.osuLaden);
            return karte;
        },

        async _osuLadenOderSpielen(set, installiert) {
            if (this.osuLaeuft.has(set.id)) return;
            if (installiert.has(set.id)) {
                if (await this._osuAbspielen(set.id)) return;
                installiert.delete(set.id); // nicht mehr in der Bibliothek
            }
            this._osuEinreihen(set, installiert, { ohneVideo: set.video && this._lesen('osuOhneVideo', false) === true });
        },

        /** Kompakte Listenzeile. */
        _osuZeile(set, installiert, waehlen) {
            const zeile = neu('div', 'Osu-zeile');
            zeile.dataset.status = set.status;
            zeile.dataset.osuSet = String(set.id);
            zeile.dataset.osuFokus = '';
            zeile.tabIndex = -1;
            zeile.osuSet = set;

            const wahl = neu('button', 'Osu-haken');
            wahl.type = 'button';
            wahl.setAttribute('role', 'checkbox');
            wahl.setAttribute('aria-checked', 'false');
            wahl.setAttribute('aria-label', `„${set.titel}“ auswählen`);
            wahl.append(svg('haken'));
            wahl.addEventListener('click', () => waehlen(set.id));

            const bildKnopf = neu('button', 'Osu-zeile-bild');
            bildKnopf.type = 'button';
            bildKnopf.dataset.osuPlay = '';
            bildKnopf.setAttribute('aria-label', `„${set.titel}“ vorhören`);
            const bild = (set.listenCover || set.cover) ? this._bild(set.listenCover || set.cover) : null;
            if (bild) bildKnopf.append(bild);
            bildKnopf.append(svg('play'), neu('span', 'Osu-vorschau-balken'));
            bildKnopf.addEventListener('click', () => this._vorschau(set, zeile));

            const text = neu('div', 'Osu-zeile-text');
            const titel = neu('a', 'Osu-zeile-titel', set.titel);
            titel.href = '#';
            titel.dataset.brHref = `astrie://osu/${set.id}`;
            titel.title = set.titel;
            const unter = neu('span', 'Osu-zeile-unter', set.kuenstler);
            unter.append(neu('span', 'Osu-zeile-mapper', ` · ${set.mapper}`));
            text.append(titel, unter);

            const laenge = Math.max(0, ...set.diffs.map(d => d.laenge));
            const aktion = neu('div', 'Osu-zeile-aktion');
            const laden = neu('button', 'Osu-rund is-primaer Osu-laden-rund');
            laden.type = 'button';
            aktion.append(this._osuMerkKnopf(set), laden);
            zeile.append(wahl, bildKnopf, text, this._osuBadges(set), this._osuDiffPunkte(set, 9),
                neu('span', 'Osu-zahl', this._osuSterneText(set)), neu('span', 'Osu-zahl', laenge ? this._osuZeit(laenge) : ''),
                neu('span', 'Osu-zahl', set.bpm ? `${Math.round(set.bpm)} BPM` : ''), neu('span', 'Osu-zahl', `♥ ${this._kurzZahl(set.favoriten)}`), aktion);

            zeile.knopfSetzen = () => {
                const laeuft = this.osuLaeuft.get(set.id);
                const da = installiert.has(set.id);
                laden.replaceChildren(laeuft ? neu('span', 'Osu-rund-text', laeuft.replace(' …', '').slice(0, 5)) : svg(da ? 'play' : 'download'));
                laden.disabled = Boolean(laeuft);
                laden.title = da ? 'Abspielen' : 'Herunterladen';
                laden.setAttribute('aria-label', laden.title);
                zeile.classList.toggle('is-installiert', da);
            };
            zeile.osuLaden = () => this._osuLadenOderSpielen(set, installiert);
            zeile.osuWaehlen = () => waehlen(set.id);
            zeile.knopfSetzen();
            laden.addEventListener('click', zeile.osuLaden);
            zeile.addEventListener('dblclick', event => { if (!event.target.closest('button, a')) this.navigieren(this._tab(), `astrie://osu/${set.id}`); });
            return zeile;
        },

        /** Kleine Zeile (Mehr vom Mapper/Künstler). */
        _osuMini(set) {
            const mini = neu('a', 'Osu-mini');
            mini.href = '#';
            mini.dataset.brHref = `astrie://osu/${set.id}`;
            mini.dataset.osuSet = String(set.id);
            const bild = (set.listenCover || set.cover) ? this._bild(set.listenCover || set.cover) : null;
            const rahmen = neu('span', 'Osu-mini-bild');
            if (bild) rahmen.append(bild);
            const text = neu('span', 'Osu-mini-text');
            text.append(neu('span', 'Osu-mini-titel', set.titel), neu('span', 'Osu-mini-unter', `${set.kuenstler} · ${this._osuSterneText(set)}`));
            mini.append(rahmen, text);
            return mini;
        },

        _osuKartenAktualisieren(id) {
            document.querySelectorAll(`[data-osu-set="${id}"]`).forEach(k => k.knopfSetzen?.());
        },

        // ------------------------------------------------------------ Merkliste & Teilen

        _osuMerkliste() {
            const liste = this._lesen('osuMerkliste', []);
            return Array.isArray(liste) ? liste.filter(s => s && Number.isInteger(s.id) && Array.isArray(s.diffs)) : [];
        },

        _osuGemerkt(id) {
            return this._osuMerkliste().some(s => s.id === id);
        },

        _osuMerken(set) {
            const liste = this._osuMerkliste();
            const da = liste.some(s => s.id === set.id);
            const kurz = ({ beschreibung, tags, ...rest }) => ({ ...rest, tags: (tags || []).slice(0, 12), diffs: rest.diffs.slice(0, 24) });
            const neueListe = da ? liste.filter(s => s.id !== set.id) : [kurz(set), ...liste].slice(0, 300);
            this._speichern('osuMerkliste', neueListe);
            document.querySelectorAll(`[data-osu-merken="${set.id}"]`).forEach(k => k.merkSetzen?.());
        },

        async _osuTeilen(set) {
            const url = `https://osu.ppy.sh/beatmapsets/${set.id}`;
            const text = `${set.kuenstler} – ${set.titel} (Map von ${set.mapper})`;
            if (navigator.share && matchMedia('(pointer: coarse)').matches) {
                try { await navigator.share({ title: text, url }); return; } catch (fehler) { if (fehler?.name === 'AbortError') return; }
            }
            try {
                await navigator.clipboard.writeText(`${text}\n${url}`);
                window.Benachrichtigungen?.zeigen({ titel: 'Link kopiert', text: url, quelle: 'osu! Beatmaps', icon: set.cover, cover: true, ton: false, dauer: 4000 });
            } catch {
                window.Popup?.alert?.(url, { title: 'Link zur Map' });
            }
        },

        // ------------------------------------------------------------ Tastatur

        _osuTastatur(wurzel, signal) {
            wurzel.addEventListener('keydown', event => {
                const ziel = event.target;
                const imFeld = ziel.matches?.('input, select, textarea');
                const suche = wurzel.querySelector('[data-osu-suche]');
                if ((event.key === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !imFeld)) {
                    event.preventDefault();
                    suche?.focus();
                    suche?.select();
                    return;
                }
                if (imFeld) {
                    if (event.key === 'ArrowDown' && ziel === suche) {
                        event.preventDefault();
                        this._osuFokus(wurzel, wurzel.querySelector('[data-osu-fokus]'));
                    }
                    return;
                }
                if (event.ctrlKey || event.metaKey || event.altKey) return;
                const elemente = [...wurzel.querySelectorAll('.Osu-raster [data-osu-fokus], .Osu-liste [data-osu-fokus]')];
                const aktuell = ziel.closest?.('[data-osu-fokus]');
                const index = elemente.indexOf(aktuell);
                const raster = aktuell?.parentElement?.classList.contains('Osu-raster');
                const spalten = raster ? getComputedStyle(aktuell.parentElement).gridTemplateColumns.split(' ').length : 1;
                const gehe = schritt => {
                    event.preventDefault();
                    const neuIndex = index < 0 ? 0 : Math.max(0, Math.min(elemente.length - 1, index + schritt));
                    this._osuFokus(wurzel, elemente[neuIndex]);
                };
                switch (event.key) {
                    case 'ArrowDown': return gehe(spalten);
                    case 'ArrowUp': return index - spalten < 0 && index >= 0 ? (event.preventDefault(), suche?.focus()) : gehe(-spalten);
                    case 'ArrowRight': return raster ? gehe(1) : undefined;
                    case 'ArrowLeft': return raster ? gehe(-1) : undefined;
                }
                if (!aktuell?.osuSet || ziel.closest('a, button') && ziel !== aktuell) return;
                const set = aktuell.osuSet;
                const taste = event.key.toLowerCase();
                if (event.key === ' ') { event.preventDefault(); this._vorschau(set, aktuell); }
                else if (event.key === 'Enter') { event.preventDefault(); this.navigieren(this._tab(), `astrie://osu/${set.id}`); }
                else if (taste === 'd') { event.preventDefault(); aktuell.osuLaden?.(); }
                else if (taste === 'm') { event.preventDefault(); this._osuMerken(set); }
                else if (taste === 'x') { event.preventDefault(); aktuell.osuWaehlen?.(); }
            }, { signal });
        },

        _osuFokus(wurzel, el) {
            if (!el) return;
            wurzel.querySelectorAll('[data-osu-fokus][tabindex="0"]').forEach(x => { x.tabIndex = -1; });
            el.tabIndex = 0;
            el.focus({ preventScroll: true });
            el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        },

        // ------------------------------------------------------------ Download-Warteschlange

        _osuEinreihen(set, installiert, { ohneVideo = false } = {}) {
            if (this.osuLaeuft.has(set.id) || this.osuSchlange.some(e => e.set.id === set.id && !['fertig', 'fehler'].includes(e.zustand))) return;
            // Fertige Einträge aus einer früheren Runde weg, sobald eine neue beginnt.
            if (this.osuSchlange.every(e => ['fertig', 'fehler'].includes(e.zustand))) {
                this.osuSchlange = [];
                this.osuSammel = null;
            }
            const eintrag = { set, installiert, ohneVideo, zustand: 'wartet', text: 'in der Warteschlange', anteil: 0 };
            this.osuSchlange.push(eintrag);
            this.osuLaeuft.set(set.id, 'Wartet …');
            this._osuKartenAktualisieren(set.id);
            this._osuSchlangeZeigen();
            // Erst nach dem aktuellen Klick starten: „Alle herunterladen“ reiht so alle ein, bevor die erste Meldung entsteht.
            if (!this._osuStartGeplant) {
                this._osuStartGeplant = true;
                window.setTimeout(() => { this._osuStartGeplant = false; this._osuSchlangeWeiter(); }, 0);
            }
        },

        _osuSchlangeWeiter() {
            const aktiv = this.osuSchlange.filter(e => ['laedt', 'packt', 'import'].includes(e.zustand)).length;
            const naechste = this.osuSchlange.filter(e => e.zustand === 'wartet').slice(0, Math.max(0, this.OSU.GLEICHZEITIG - aktiv));
            naechste.forEach(e => this._osuHerunterladen(e).finally(() => this._osuSchlangeWeiter()));
            if (!naechste.length && !aktiv) this._osuSchlangeFertig();
        },

        _osuSchlangeFertig() {
            const gesamt = this.osuSchlange.length;
            if (!gesamt) return;
            const ok = this.osuSchlange.filter(e => e.zustand === 'fertig').length;
            if (this.osuSammel && window.Benachrichtigungen) {
                window.Benachrichtigungen.aktualisieren(this.osuSammel, {
                    fertig: true,
                    typ: ok === gesamt ? 'erfolg' : 'fehler',
                    titel: ok === gesamt ? `${ok} Beatmaps installiert` : `${ok} von ${gesamt} Beatmaps installiert`,
                    text: ok === gesamt ? 'Alle sind jetzt im Mediaplayer.' : 'Bei den anderen hat der Download nicht geklappt.',
                    fortschritt: null,
                    fortschrittText: '',
                    dauer: 8000
                });
                this.osuSammel = null;
            }
            window.clearTimeout(this._osuSchlangeTimer);
            this._osuSchlangeTimer = window.setTimeout(() => {
                if (this.osuSchlange.every(e => ['fertig', 'fehler'].includes(e.zustand))) document.querySelector('.Osu-schlange')?.classList.remove('is-offen');
            }, 9000);
        },

        _osuSchlangeZeigen(oeffnen = false) {
            const inhalt = this.el?.inhalt;
            if (!inhalt?.isConnected) return;
            let panel = inhalt.querySelector(':scope > .Osu-schlange');
            if (!panel) {
                panel = neu('section', 'Osu-schlange');
                panel.setAttribute('aria-label', 'Downloads');
                const kopf = neu('header', 'Osu-schlange-kopf');
                const zu = neu('button', 'Osu-rund');
                zu.type = 'button';
                zu.setAttribute('aria-label', 'Downloads ausblenden');
                zu.append(svg('zu'));
                zu.addEventListener('click', () => panel.classList.remove('is-offen'));
                kopf.append(svg('download'), neu('b', '', 'Downloads'), neu('small'), zu);
                panel.append(kopf, neu('div', 'Osu-schlange-liste'));
                inhalt.append(panel);
            }
            const liste = panel.querySelector('.Osu-schlange-liste');
            const laufend = this.osuSchlange.filter(e => !['fertig', 'fehler'].includes(e.zustand)).length;
            const ohne = this.osuSchlange.some(e => e.ohneVideo);
            panel.querySelector('small').textContent = this.osuSchlange.length
                ? `${this.osuSchlange.length - laufend} von ${this.osuSchlange.length}${ohne ? ' · ohne Video' : ''}`
                : 'nichts in der Warteschlange';
            liste.replaceChildren(...this.osuSchlange.map(e => {
                const zeile = neu('div', `Osu-dl is-${e.zustand}`);
                zeile.dataset.osuSet = String(e.set.id);
                const bild = (e.set.listenCover || e.set.cover) ? this._bild(e.set.listenCover || e.set.cover) : null;
                const rahmen = neu('span', 'Osu-dl-bild');
                if (bild) rahmen.append(bild);
                const rechts = {
                    wartet: 'wartet', laedt: `${Math.round(e.anteil * 100)} %`, packt: 'packt …', import: 'importiert …', fertig: '✓ installiert', fehler: 'fehlgeschlagen'
                }[e.zustand];
                const balken = neu('span', 'Osu-dl-balken');
                balken.style.setProperty('--anteil', String(e.zustand === 'fertig' ? 1 : e.anteil || 0));
                zeile.append(rahmen, neu('span', 'Osu-dl-titel', e.set.titel), neu('span', 'Osu-dl-rechts', rechts), balken, neu('small', '', e.text));
                if (e.zustand === 'fertig') {
                    zeile.classList.add('is-klickbar');
                    zeile.title = 'Abspielen';
                    zeile.addEventListener('click', () => this._osuAbspielen(e.set.id));
                }
                return zeile;
            }));
            if (!this.osuSchlange.length) liste.append(neu('p', 'Osu-status', 'Hier erscheinen deine Beatmap-Downloads.'));
            if (oeffnen || this.osuSchlange.some(e => e.zustand !== 'fertig' && e.zustand !== 'fehler')) panel.classList.add('is-offen');
        },

        async _osuHerunterladen(eintrag) {
            const { set, installiert, ohneVideo } = eintrag;
            const bn = window.Benachrichtigungen;
            const mb = zahl => (zahl / 1048576).toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: 1 });
            const setzen = (zustand, text, anteil = eintrag.anteil, kurz = null) => {
                Object.assign(eintrag, { zustand, text, anteil });
                if (kurz) this.osuLaeuft.set(set.id, kurz);
                this._osuKartenAktualisieren(set.id);
                this._osuSchlangeZeigen();
            };
            // Ein Download: eigene Meldung mit Fortschritt. Mehrere: eine Sammelmeldung.
            const mehrere = this.osuSchlange.length > 1;
            let meldung = null;
            if (mehrere) {
                const fertig = this.osuSchlange.filter(e => ['fertig', 'fehler'].includes(e.zustand)).length;
                const daten = { titel: `${this.osuSchlange.length} Beatmaps werden geladen …`, text: `${fertig} von ${this.osuSchlange.length} fertig`, quelle: 'osu! Beatmaps', fortschritt: fertig / this.osuSchlange.length, ton: false };
                if (this.osuSammel) bn?.aktualisieren(this.osuSammel, daten); else this.osuSammel = bn?.zeigen(daten) || null;
            } else {
                meldung = bn?.zeigen({
                    titel: `${set.titel} wird geladen …`,
                    text: `${set.kuenstler} · Map von ${set.mapper}${ohneVideo ? ' · ohne Video' : ''}`,
                    quelle: 'osu! Beatmaps',
                    icon: set.cover,
                    cover: true,
                    fortschritt: 'unbestimmt',
                    ton: false
                });
            }
            try {
                let datei = null;
                let letzterFehler = null;
                setzen(ohneVideo ? 'packt' : 'laedt', ohneVideo ? 'packt ohne Video neu … (dauert beim ersten Mal)' : 'verbindet …', 0, 'Lädt …');
                if (ohneVideo) bn?.aktualisieren(meldung, { fortschrittText: 'Ohne Video wird gepackt …' });
                for (const quelle of this.OSU.DOWNLOADS) {
                    const host = new URL(quelle(set.id, ohneVideo)).hostname;
                    try {
                        const start = performance.now();
                        datei = await this._osuDatei(quelle(set.id, ohneVideo), set, (geladen, gesamt) => {
                            const anteil = gesamt ? geladen / gesamt : 0;
                            const tempo = geladen / Math.max(0.2, (performance.now() - start) / 1000);
                            setzen('laedt', `${host} · ${mb(geladen)}${gesamt ? ` von ${mb(gesamt)}` : ''} MB · ${mb(tempo)} MB/s`, anteil,
                                gesamt ? `${Math.round(anteil * 100)} %` : `${mb(geladen)} MB`);
                            bn?.aktualisieren(meldung, gesamt
                                ? { fortschritt: anteil, fortschrittText: `${mb(geladen)} von ${mb(gesamt)} MB` }
                                : { fortschritt: 'unbestimmt', fortschrittText: `${mb(geladen)} MB` });
                        });
                        break;
                    } catch (fehler) {
                        letzterFehler = fehler;
                        setzen(eintrag.zustand, `${host} klappt nicht – versucht den nächsten Mirror …`);
                        console.warn('[Browser] Beatmap-Mirror fehlgeschlagen, versuche den nächsten:', fehler);
                    }
                }
                if (!datei) throw letzterFehler || new Error('Kein Mirror erreichbar.');

                setzen('import', 'in den Mediaplayer …', 1, 'Importiert …');
                bn?.aktualisieren(meldung, { titel: `${set.titel} wird importiert …`, fortschritt: 'unbestimmt', fortschrittText: '' });
                const index = await this._inMediaplayer(datei);
                if (index < 0) throw new Error('Der Mediaplayer konnte die .osz nicht lesen.');

                installiert.add(set.id);
                this._osuInstalliertMerken(set.id);
                this.osuLaeuft.delete(set.id);
                setzen('fertig', 'im Mediaplayer · Kategorie osu!', 1);
                bn?.aktualisieren(meldung, {
                    fertig: true,
                    typ: 'erfolg',
                    titel: 'Beatmap installiert',
                    text: `${set.kuenstler} – ${set.titel}`,
                    fortschrittText: 'In der Bibliothek',
                    aktionen: [{ text: 'Abspielen', primaer: true, run: () => this._osuAbspielen(set.id) }],
                    dauer: 8000
                });
            } catch (fehler) {
                console.warn('[Browser] Beatmap-Download fehlgeschlagen:', fehler);
                this.osuLaeuft.delete(set.id);
                setzen('fehler', fehler.message, 0);
                if (meldung) {
                    bn.aktualisieren(meldung, { fertig: true, typ: 'fehler', titel: 'Download fehlgeschlagen', text: `${set.titel}: ${fehler.message}`, fortschritt: null, dauer: 9000 });
                } else if (!mehrere) {
                    window.Popup?.alert?.(fehler.message, { title: 'Download fehlgeschlagen', type: 'error' });
                }
            } finally {
                this.osuLaeuft.delete(set.id);
                this._osuKartenAktualisieren(set.id);
                if (this.osuSammel && bn) {
                    const fertig = this.osuSchlange.filter(e => ['fertig', 'fehler'].includes(e.zustand)).length;
                    bn.aktualisieren(this.osuSammel, { text: `${fertig} von ${this.osuSchlange.length} fertig`, fortschritt: fertig / this.osuSchlange.length });
                }
            }
        },

        async _osuDatei(url, set, beiFortschritt) {
            const antwort = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(180000) });
            const typ = antwort.headers.get('content-type') || '';
            if (!antwort.ok) throw new Error(antwort.status === 404 ? 'Map nicht gefunden' : `HTTP ${antwort.status}`);
            if (/json|html|text/.test(typ)) throw new Error('Keine .osz-Datei erhalten');
            const gesamt = Number(antwort.headers.get('content-length')) || 0;
            if (gesamt > this.OSU.MAX_BYTES) throw new Error('Die Map ist größer als 200 MB');
            const teile = [];
            let geladen = 0;
            if (antwort.body) {
                const leser = antwort.body.getReader();
                let letzte = 0;
                for (;;) {
                    const { done, value } = await leser.read();
                    if (done) break;
                    geladen += value.byteLength;
                    if (geladen > this.OSU.MAX_BYTES) {
                        leser.cancel().catch(() => {});
                        throw new Error('Die Map ist größer als 200 MB');
                    }
                    teile.push(value);
                    if (performance.now() - letzte > 150) {
                        letzte = performance.now();
                        beiFortschritt(geladen, gesamt);
                    }
                }
            } else {
                teile.push(new Uint8Array(await antwort.arrayBuffer()));
            }
            const blob = new Blob(teile, { type: 'application/x-osu-beatmap-archive' });
            const anfang = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
            if (anfang[0] !== 0x50 || anfang[1] !== 0x4b) throw new Error('Die Datei ist keine gültige .osz');
            const name = `${set.id} ${set.kuenstler} - ${set.titel}`.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 120);
            return new File([blob], `${name}.osz`, { type: 'application/x-osu-beatmap-archive' });
        },

        /** .osz in den Mediaplayer importieren. Gibt den Index des neuen Titels zurück (oder -1). */
        async _inMediaplayer(datei) {
            const player = await this._mediaplayer();
            if (!player) return -1;
            const vorher = player.tracks.length;
            await player.importFiles([datei], { leise: true });
            const index = player.tracks.length > vorher ? vorher : -1;
            const setId = Number(datei.name.match(/^(\d+)\s/)?.[1]) || 0;
            if (index >= 0 && setId) {
                // Zuordnung Titel → Set merken (BeatmapSetID fehlt in manchen .osu-Dateien).
                const zuordnung = { ...(this._lesen('osuTracks', {}) || {}) };
                zuordnung[player.tracks[index].id] = setId;
                this._speichern('osuTracks', zuordnung);
            }
            return index;
        },

        async _mediaplayer() {
            if (!window.AstrieRuntime) return null;
            await window.AstrieRuntime.loadScript('/JavaScript/Medien/Mediaplayer.js');
            // Der Mediaplayer startet erst mit seinem Panel. Fehlt es, kurz laden und gleich wieder schließen.
            if (!document.querySelector('.Mediaplayer-placeholder')) {
                const panel = await window.AstrieRuntime.open('musikplayer');
                (panel?.classList ? panel : document.querySelector('.Mediaplayer-placeholder'))?.classList.remove('Open');
            }
            const player = window.Mediaplayer;
            if (!player) return null;
            await player.libraryReady;
            return player;
        },

        async _osuAbspielen(setId) {
            const player = await this._mediaplayer();
            const index = player?.tracks.findIndex(t => t.type === 'osu' && this._osuSetVonTrack(t) === setId) ?? -1;
            if (index < 0) return false;
            player.select(index, true);
            return true;
        },

        _osuSetVonTrack(track) {
            const zuordnung = this._lesen('osuTracks', {}) || {};
            return Number(zuordnung[track?.id]) || Number(track?.beatmap?.beatmapSetId) || 0;
        },

        /** Welche Sets schon in der Bibliothek sind: aus dem Mediaplayer, sonst aus der gemerkten Liste. */
        async _osuInstalliert() {
            const gemerkt = new Set((this._lesen('osuInstalliert', []) || []).filter(Number.isInteger));
            const player = window.Mediaplayer;
            if (player?.libraryReady) {
                try {
                    await player.libraryReady;
                    const ausBibliothek = new Set(player.tracks.map(t => this._osuSetVonTrack(t)).filter(Boolean));
                    // Reihenfolge der gemerkten Liste behalten (neueste zuletzt) – „Weil du … installiert hast“ nutzt sie.
                    const reihenfolge = [...gemerkt].filter(id => ausBibliothek.has(id));
                    ausBibliothek.forEach(id => { if (!gemerkt.has(id)) reihenfolge.unshift(id); });
                    this._speichern('osuInstalliert', reihenfolge.slice(-500));
                    return ausBibliothek;
                } catch { /* gemerkte Liste reicht */ }
            }
            return gemerkt;
        },

        _osuInstalliertMerken(id) {
            const liste = (this._lesen('osuInstalliert', []) || []).filter(x => Number.isInteger(x) && x !== id);
            liste.push(id);
            this._speichern('osuInstalliert', liste.slice(-500));
        },

        // ------------------------------------------------------------ Hörprobe

        // Ein gemeinsames Audio, pausiert solange den Mediaplayer.
        _vorschau(set, karte) {
            const laufend = this.vorschau;
            this._vorschauStopp();
            if (laufend?.set === set.id) return;
            const audio = new Audio(set.vorschau);
            const lautstaerke = Number(window.Nutzerspeicher?.getSetting?.('musicVolume', 60)) / 100;
            audio.volume = Math.max(0, Math.min(1, (Number.isFinite(lautstaerke) ? lautstaerke : 0.6) * 0.55));
            const player = window.Mediaplayer;
            const musikLief = Boolean(player?.audio && !player.audio.paused);
            if (musikLief) player.audio.pause();
            this.vorschau = { set: set.id, audio, karte, musikLief };
            this._vorschauKnopf(karte, true);
            const balken = karte.querySelector('.Osu-vorschau-balken');
            audio.addEventListener('timeupdate', () => {
                if (balken && audio.duration) balken.style.setProperty('--anteil', String(audio.currentTime / audio.duration));
            });
            audio.addEventListener('ended', () => this._vorschauStopp());
            audio.addEventListener('error', () => this._vorschauStopp());
            audio.play().catch(() => this._vorschauStopp());
        },

        _vorschauKnopf(karte, an) {
            karte.classList.toggle('is-vorschau', an);
            karte.querySelectorAll('[data-osu-play]').forEach(knopf => {
                knopf.querySelector('svg')?.replaceWith(svg(an ? 'pause' : 'play'));
                const text = knopf.querySelector('span:not(.Osu-vorschau-balken)');
                if (knopf.dataset.osuPlay === 'text' && text) text.textContent = an ? 'Pause' : 'Hörprobe';
            });
        },

        _vorschauStopp() {
            const v = this.vorschau;
            if (!v) return;
            this.vorschau = null;
            v.audio.pause();
            v.audio.removeAttribute('src');
            this._vorschauKnopf(v.karte, false);
            v.karte.querySelector('.Osu-vorschau-balken')?.style.removeProperty('--anteil');
            if (v.musikLief) window.Mediaplayer?.audio?.play().catch(() => {});
        },

        _sternFarbe(sterne) {
            const punkte = this.OSU.FARBEN;
            if (sterne <= punkte[0][0]) return punkte[0][1];
            for (let i = 1; i < punkte.length; i++) {
                const [s1, f1] = punkte[i];
                const [s0, f0] = punkte[i - 1];
                if (sterne <= s1) {
                    const t = (sterne - s0) / (s1 - s0);
                    const a = parseInt(f0.slice(1), 16);
                    const b = parseInt(f1.slice(1), 16);
                    const kanal = verschiebung => Math.round(((a >> verschiebung) & 255) + ((((b >> verschiebung) & 255) - ((a >> verschiebung) & 255)) * t));
                    return `rgb(${kanal(16)} ${kanal(8)} ${kanal(0)})`;
                }
            }
            return punkte[punkte.length - 1][1];
        },

        _kurzZahl(zahl) {
            return new Intl.NumberFormat((window.Sprache?.locale || 'de-DE'), { notation: 'compact', maximumFractionDigits: 1 }).format(zahl);
        }
    });

    const einbauen = browser => {
        const { neu, svg, ICONS: alle } = browser.hilfen;
        Object.assign(alle, ICONS);
        Object.assign(browser, teil(neu, svg));
    };
    if (window.AstrieBrowser?.hilfen) einbauen(window.AstrieBrowser);
    else window.AstrieBrowserOsu = einbauen;
})();
