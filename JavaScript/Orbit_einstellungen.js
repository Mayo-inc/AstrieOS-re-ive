/* Orbit – Einstellungen im Orbit-Stil.
 *
 * Baut die vorhandene Einstellungen-Seite (ui/Einstellungen.html) um, ohne ihre Logik anzufassen:
 * Die echten Elemente werden nur in Seiten (<section class="Os-seite">) verschoben – IDs, Klicks und Regler
 * bleiben, wie sie sind. Im klassischen Desktop sind die Seiten `display: contents`, dort ändert sich nichts.
 *
 * Eigene Elemente sind Custom-Tags (<os-text> …), weil andere Skripte in diesen Knöpfen das erste <span> suchen.
 *
 * In Orbit: Fenster mit Seitenleiste (Suche, Seiten, Konto, Erfolge), Schalter statt „an/aus“-Text,
 * Auswahlgruppen als Chips, Material-You-Vorschau oben in „Display“, Suche über alle Seiten.
 * Dazu kommt jede Einstellung in den Kern (Gruppe „Einstellungen“): Schalter direkt umschalten,
 * Regler mit ← → direkt im Kern ändern, alles andere springt an die richtige Stelle.
 * Erweitert window.Orbit (Orbit.js muss vorher geladen sein). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const normal = text => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
    const ICON = (ordner, name) => `/Res/Bild/Icon/${ordner}/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };

    const SEITEN = [
        { id: 'allgemein', name: 'Allgemein', icon: ICON('Topbar', 'settings'), info: 'Updates, Sprache, Uhr und Benachrichtigungen.',
          finden: n => n.id === 'Settings_main' },
        { id: 'display', name: 'Display', icon: ICON('EInstellungen', 'monitor'), info: 'Material You, Grafik und dein Desktop – Änderungen siehst du sofort.',
          finden: n => n.id === 'Settings_display' },
        { id: 'osu', name: 'osu! misc', icon: ICON('Topbar', 'music_note_2'), info: 'Beatmap-Effekte, Kiai-Time, Hit-Circles und Skins.', abzeichen: 'Experiment',
          finden: n => n.tagName === 'P' && /osu! misc/i.test(n.textContent) },
        { id: 'audio', name: 'Audio', icon: ICON('EInstellungen', 'volume_up'), info: 'Lautstärken, Untertitel, Crossfade und Visualizer.',
          finden: n => n.id === 'Settings_audio' },
        { id: 'modding', name: 'Modding', icon: ICON('Topbar', 'handyman'), info: 'Was Mods dürfen – und deine installierten Mods.',
          finden: n => n.classList?.contains('Einstellungen-header') && /modding/i.test(n.textContent) },
        { id: 'debug', name: 'Debug', icon: ICON('EInstellungen', 'bug_report'), info: 'Werkzeuge zum Mithelfen, Versionen und die gefährliche Zone.',
          finden: n => n.id === 'Settings_debug' }
    ];
    // Kurze Erklärungen für Zeilen ohne eigenen Tooltip
    const INFO = [
        ['[data-render-quality]', 'Automatisch passt sich an die FPS an.'],
        ['[data-fps-show]', 'Zeigt die Bilder pro Sekunde in der Ecke.'],
        ['#Materialyou-toggle', 'Farben für Leisten, Fenster und Orbit aus dem Hintergrund.'],
        ['#Materialyou-source-toggle', 'Woher die Farben kommen: Hintergrund oder Cover-Art.'],
        ['#Materialyou-live-toggle', 'Farben folgen laufend einem Live-Hintergrund.'],
        ['[data-crossfade-toggle]', 'Lieder gehen weich ineinander über.'],
        ['[data-inactive-effect-toggle]', 'Wie Musik klingt, wenn du das Fenster verlässt.'],
        ['[data-visualizer-toggle]', 'Balken, die zur Musik tanzen.'],
        ['[data-untertitel-modus]', 'Was als Untertitel erscheint.'],
        ['[data-osu-setting="enabled"]', 'Schaltet die osu!-Funktionen frei.'],
        ['[data-osu-setting="autoEffects"]', 'Video, Storyboard und Co. automatisch, wenn eine Map sie hat.'],
        ['[data-osu-setting="storyboard"]', 'Spielt das Storyboard einer Map über dem Cover.'],
        ['[data-osu-setting="starFountains"]', 'Sternfontänen während der Kiai-Time.'],
        ['[data-osu-setting="kiaiFlash"]', 'Kurzes Aufblitzen zu Beginn der Kiai-Time.'],
        ['[data-osu-setting="wallpaper-override"]', 'Das Hintergrundbild der Map wird zum Desktop.'],
        ['#hintergrund-blur-silder-id', 'Unschärfe hinter Fenstern, Panels und Leiste.'],
        ['#hintergrund-tracking-silder-id', 'Wie stark der Hintergrund der Maus folgt.'],
        ['#Musik-volume-id', 'Für alles: Musik, Videos und Effekte.'],
        ['#Musik-involume-id', 'Wenn du in einem anderen Fenster oder Tab bist.'],
        ['#Modding-lights', 'Mods dürfen den Bildschirm aufblitzen lassen.'],
        ['#Modding-spook', 'Mods dürfen dich erschrecken. Du wurdest gewarnt.']
    ];
    // Aufklapp-Listen, die in Orbit immer offen als Chips dastehen (Öffner-Zeile fällt weg)
    const CHIPS = [
        { gruppe: '.Einstellungen-render-display', oeffner: '[onclick="open_Renderlist()"]', titel: 'Web-Render', info: 'Astrie framework nutzt die GPU für Kiai-Effekte.' },
        { gruppe: '.Einstellungen-fps-limit-display', oeffner: '[data-fps-limit-toggle]', titel: 'FPS-Limit', info: 'VSync folgt deinem Bildschirm.' },
        { gruppe: '.Einstellungen-farbe-display', oeffner: '#Palette-toggle', titel: 'Matugen-Palette', info: 'Wie Material You die Farben mischt.' }
    ];

    Object.assign(Orbit, {
        osSeiteAktiv: 'allgemein',

        // ------------------------------------------------------------------ Aufbau (einmal, gilt für beide Desktops)

        _osAufbauen() {
            const root = document.querySelector('.Einstellungen-placeholder');
            const inhalt = root?.querySelector('.PLaceholder-content');
            const scroll = root?.querySelector('.Einstellungen-scroll');
            if (!scroll || scroll.dataset.osGebaut) return;
            scroll.dataset.osGebaut = 'ja';
            this.osRoot = root;
            this.osScroll = scroll;
            this.osSeiten = {};

            // 1) Seiten: echte Elemente in Abschnitte verschieben
            let seite = null;
            [...scroll.children].forEach(node => {
                const def = SEITEN.find(s => s.finden(node));
                if (def) {
                    seite = el('section', 'Os-seite');
                    seite.dataset.seite = def.id;
                    const titel = el('div', 'Os-titel');
                    titel.append(el('h2', '', def.name), el('p', '', def.info));
                    seite.append(titel);
                    if (def.id === 'osu') node.classList.add('Os-alt-titel');
                    scroll.insertBefore(seite, node);
                    this.osSeiten[def.id] = seite;
                }
                if (seite) seite.append(node);
            });

            // 2) Gruppen-Titel, Chip-Gruppen, Zeilen
            Object.entries(this.osSeiten).forEach(([id, abschnitt]) => {
                let gruppe = '';
                [...abschnitt.children].forEach(node => {
                    if (node.tagName === 'P' && !node.className) {
                        node.classList.add('Os-gruppe-titel');
                        gruppe = node.textContent.trim();
                    }
                    node.dataset.osGruppe = gruppe;
                });
                CHIPS.forEach(c => {
                    const liste = abschnitt.querySelector(c.gruppe);
                    if (!liste || liste.dataset.osChips) return;
                    liste.dataset.osChips = 'ja';
                    liste.classList.add('Os-chips');
                    const kopf = el('div', 'Os-chips-titel');
                    kopf.append(el('b', '', c.titel), el('small', '', c.info));
                    liste.before(kopf);
                    liste.dataset.osText = `${c.titel} ${c.info} ${liste.textContent}`;
                    abschnitt.querySelector(c.oeffner)?.classList.add('Os-versteckt');
                });
                abschnitt.querySelectorAll('.Placeholder-btn').forEach(zeile => this._osZeile(zeile, id));
                abschnitt.querySelectorAll('.Einstellungen-links').forEach(links => {
                    const sichtbar = [...links.children].filter(k => !k.classList.contains('Os-versteckt') && !k.hidden && k.tagName !== 'INPUT');
                    links.classList.toggle('Os-leer-links', !sichtbar.length);
                });
            });
            this.osSeiten.display?.querySelector('.Os-titel')?.after(this._osHeldBauen());

            // 3) Kopf und Seitenleiste (nur in Orbit sichtbar)
            const kopf = el('div', 'Os-kopf');
            const zahnrad = el('img');
            zahnrad.src = ICON('Topbar', 'settings');
            zahnrad.alt = '';
            kopf.append(zahnrad, el('b', '', 'Einstellungen'), el('span', '', '（￣□￣；）'));
            inhalt.prepend(kopf);
            inhalt.insertBefore(this._osNavBauen(), scroll);
            this.osLeer = el('div', 'Os-leer');
            this.osLeer.append(el('b', '', 'Nichts gefunden (｡•́︿•̀｡)'), el('span', '', 'Im Kern (Strg + Leertaste) findest du noch mehr – Apps, Musik und Befehle.'));
            scroll.append(this.osLeer);

            // Öffnen in Orbit: Suche leeren, Seite zeigen, Vorschau auffrischen
            new MutationObserver(() => {
                const offen = root.classList.contains('Open');
                if (offen && !this._osWarOffen && this.aktiv) this._osGeoeffnet();
                this._osWarOffen = offen;
            }).observe(root, { attributes: true, attributeFilter: ['class'] });
            root.addEventListener('keydown', event => {
                if (!this.aktiv || !root.classList.contains('Open')) return;
                if (event.key === '/' && !event.target.closest('input, textarea, select')) {
                    event.preventDefault();
                    this.osSuche.focus();
                }
            });
            this._osSeite(this.osSeiteAktiv, { leise: true });
        },

        _osZeile(zeile, seite) {
            if (zeile.dataset.osArt) return;
            const span = zeile.querySelector(':scope > p > span');
            let art;
            if (zeile.querySelector('input[type="range"]')) art = 'regler';
            else if (zeile.querySelector('select')) art = 'auswahl';
            else if (zeile.matches('.Settings-debug-toggle, .Settings-version-check, .Materialyou-live-interval')) art = 'eigen';
            else if (span) art = /^(an|aus)$/i.test(span.textContent.trim()) ? 'schalter' : 'wahl';
            else art = 'aktion';
            zeile.dataset.osArt = art;
            zeile.dataset.osSeite = seite;

            const p = zeile.querySelector(':scope > p');
            let label = zeile.querySelector('.Materialyou-live-interval-heading label')?.textContent || '';
            if (!label && p) label = [...p.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join(' ');
            label ||= '';
            if (!label && art === 'auswahl') label = [...zeile.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join(' ');
            if (!label) label = zeile.querySelector('strong')?.textContent || zeile.textContent;
            label = label.replace(/\s+/g, ' ').trim().replace(/:$/, '').trim();
            const info = zeile.title || INFO.find(([sel]) => zeile.matches(sel) || zeile.querySelector(sel))?.[1] || '';
            zeile.dataset.osLabel = label;

            if (art !== 'eigen' && art !== 'auswahl') {
                const text = el('os-text', 'Os-text');
                text.append(el('b', '', label));
                if (info) text.append(el('small', '', info));
                zeile.prepend(text);
            }
            let wert = null;
            if (art === 'schalter') zeile.append(el('os-schalter', 'Os-schalter'));
            if (art === 'wahl' || art === 'regler') wert = zeile.appendChild(el('os-wert', 'Os-wert'));
            if (art === 'aktion') zeile.append(el('os-pfeil', 'Os-pfeil', '›'));

            const sync = () => {
                const t = span?.textContent.trim() ?? '';
                const an = /^an$/i.test(t) || (art === 'schalter' && zeile.getAttribute('aria-pressed') === 'true' && !/^aus$/i.test(t));
                if (zeile.dataset.osAn !== String(an)) zeile.dataset.osAn = String(an);
                if (wert && wert.textContent !== t) wert.textContent = t;
                const text = normal(`${label} ${info} ${t} ${zeile.dataset.osGruppe || zeile.closest('[data-os-gruppe]')?.dataset.osGruppe || ''} ${SEITEN.find(s => s.id === seite)?.name}`);
                if (zeile.dataset.osText !== text) zeile.dataset.osText = text;
            };
            sync();
            new MutationObserver(sync).observe(zeile, { subtree: true, characterData: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'disabled'] });
        },

        _osNavBauen() {
            const nav = el('nav', 'Os-nav');
            nav.setAttribute('aria-label', 'Einstellungen-Seiten');
            const suche = el('label', 'Os-suche');
            const lupe = el('img');
            lupe.src = ICON('Topbar', 'search');
            lupe.alt = '';
            this.osSuche = el('input');
            this.osSuche.type = 'search';
            this.osSuche.placeholder = 'Einstellungen durchsuchen';
            this.osSuche.setAttribute('aria-label', 'Einstellungen durchsuchen');
            this.osSuche.addEventListener('input', () => this._osSuchen(this.osSuche.value));
            this.osSuche.addEventListener('keydown', event => {
                if (event.key === 'Escape' && this.osSuche.value) {
                    event.preventDefault();
                    event.stopPropagation();
                    this.osSuche.value = '';
                    this._osSuchen('');
                }
            });
            suche.append(lupe, this.osSuche);
            nav.append(suche);

            this.osNavKnoepfe = {};
            SEITEN.forEach(def => {
                if (!this.osSeiten[def.id]) return;
                const knopf = el('button', 'Os-nav-knopf');
                knopf.type = 'button';
                const img = el('img');
                img.src = def.icon;
                img.alt = '';
                knopf.append(img, el('span', '', def.name));
                if (def.abzeichen) knopf.append(el('small', '', def.abzeichen));
                knopf.addEventListener('click', () => this._osSeite(def.id));
                this.osNavKnoepfe[def.id] = knopf;
                nav.append(knopf);
            });
            nav.append(el('hr'));
            [['Konto', ICON('Topbar', 'person'), () => window.placeholder_user?.()],
             ['Erfolge', ICON('Topbar', 'trophy'), () => window.openwindow_trophy?.()]].forEach(([name, icon, los]) => {
                const knopf = el('button', 'Os-nav-knopf extern');
                knopf.type = 'button';
                const img = el('img');
                img.src = icon;
                img.alt = '';
                knopf.append(img, el('span', '', name), el('em', '', '↗'));
                knopf.addEventListener('click', () => {
                    // Als Fenster bleiben die Einstellungen offen – das neue Fenster kachelt sich daneben
                    if (!this.alsFenster?.('einstellungen')) window.placeholder_setting?.();
                    window.setTimeout(los, 60);
                });
                nav.append(knopf);
            });
            const tipp = el('div', 'Os-tipp');
            tipp.append(el('b', '', 'Tipp: Jede Einstellung ist auch im Kern'));
            const zeile = el('span');
            zeile.innerHTML = '<kbd>Strg</kbd> + <kbd>Leertaste</kbd> → „blur“ tippen → mit <kbd>←</kbd> <kbd>→</kbd> direkt den Regler ändern.';
            tipp.append(zeile);
            nav.append(tipp);
            return nav;
        },

        // ------------------------------------------------------------------ Material-You-Vorschau (Display)

        _osHeldBauen() {
            const held = el('div', 'Os-held');
            this.osVorschau = el('div', 'Os-vorschau');
            this.osVorschauBild = el('img');
            this.osVorschauBild.alt = '';
            const fenster = el('i', 'Os-mini-fenster');
            const leiste = el('i', 'Os-mini-leiste');
            this.osVorschau.append(this.osVorschauBild, fenster, leiste);
            const rechts = el('div', 'Os-held-text');
            this.osHeldTitel = el('b');
            this.osFarben = el('div', 'Os-farben');
            this.osHeldInfo = el('small');
            rechts.append(this.osHeldTitel, this.osFarben, this.osHeldInfo);
            held.append(this.osVorschau, rechts);
            return held;
        },

        _osHeldAuffrischen() {
            if (!this.osVorschau) return;
            const bild = document.querySelector('.Desktop-wallpaper');
            const video = document.querySelector('.Desktop-video-wallpaper');
            let quelle = '';
            if (video && video.style.display !== 'none' && video.readyState >= 2) {
                try {
                    const c = document.createElement('canvas');
                    c.width = 480;
                    c.height = Math.round(480 * (video.videoHeight / Math.max(1, video.videoWidth)));
                    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
                    quelle = c.toDataURL('image/jpeg', 0.8);
                } catch { quelle = ''; }
            }
            quelle ||= bild?.currentSrc || bild?.src || '';
            if (quelle && this.osVorschauBild.src !== quelle) this.osVorschauBild.src = quelle;
            this.osVorschauBild.hidden = !quelle;

            const an = Boolean(window.Nutzerspeicher?.getSetting?.('materialYouEnabled', false));
            const stil = getComputedStyle(document.documentElement);
            const farben = ['primary', 'secondary', 'tertiary', 'primary-container', 'surface-variant', 'light']
                .map(n => stil.getPropertyValue(`--material-you-${n}`).trim()).filter(Boolean);
            this.osFarben.replaceChildren(...(farben.length ? farben : ['#bd82eb', '#ff7ac6', '#7aa2ff', '#3a2a6a', '#2a2236', '#e8d6ff'])
                .map(f => { const i = el('i'); i.style.background = f; return i; }));
            this.osFarben.classList.toggle('aus', !an);
            const palette = window.Nutzerspeicher?.getSetting?.('materialYouPaletteName', 'Farbenfroh') || 'Farbenfroh';
            this.osHeldTitel.textContent = an ? 'Material You · aus dem Hintergrund' : 'Material You ist aus';
            this.osHeldInfo.textContent = an ? `Palette „${palette}“ – Leisten, Fenster und Orbit tragen diese Farben.` : 'Schalte es unten ein, dann färbt sich alles passend zu deinem Hintergrund.';
        },

        // ------------------------------------------------------------------ Seiten, Öffnen, Suche

        _osGeoeffnet() {
            if (this.osSuche?.value) {
                this.osSuche.value = '';
                this._osSuchen('');
            }
            this._osSeite(this.osSeiteAktiv, { leise: true });
        },

        _osSeite(id, { leise = false } = {}) {
            if (!this.osSeiten?.[id]) id = 'allgemein';
            this.osSeiteAktiv = id;
            Object.entries(this.osSeiten).forEach(([sid, abschnitt]) => abschnitt.classList.toggle('an', sid === id));
            Object.entries(this.osNavKnoepfe || {}).forEach(([sid, knopf]) => {
                knopf.classList.toggle('an', sid === id);
                if (sid === id) knopf.setAttribute('aria-current', 'page');
                else knopf.removeAttribute('aria-current');
            });
            if (this.osSuche?.value) {
                this.osSuche.value = '';
                this._osSuchen('');
            }
            if (this.osScroll && this.aktiv) this.osScroll.scrollTop = 0;
            if (id === 'display') this._osHeldAuffrischen();
            if (!leise) ton('default-select');
        },

        _osSuchen(anfrage) {
            const q = normal(anfrage).trim();
            const scroll = this.osScroll;
            if (!scroll) return;
            scroll.classList.toggle('Os-sucht', Boolean(q));
            this.osRoot?.querySelector('.Os-nav')?.classList.toggle('Os-sucht', Boolean(q));
            scroll.querySelectorAll('.Os-weg').forEach(n => n.classList.remove('Os-weg'));
            Object.values(this.osSeiten).forEach(s => s.classList.remove('Os-fund'));
            this.osLeer.classList.remove('an');
            if (!q) return;
            let gesamt = 0;
            const passt = text => q.split(/\s+/).every(wort => text.includes(wort));
            Object.values(this.osSeiten).forEach(abschnitt => {
                let treffer = 0;
                abschnitt.querySelectorAll('[data-os-art]').forEach(zeile => {
                    const ja = !zeile.classList.contains('Os-versteckt') && passt(zeile.dataset.osText || '');
                    zeile.classList.toggle('Os-weg', !ja);
                    if (ja) treffer += 1;
                });
                abschnitt.querySelectorAll('.Os-chips').forEach(liste => {
                    const ja = passt(normal(liste.dataset.osText));
                    liste.classList.toggle('Os-weg', !ja);
                    liste.previousElementSibling?.classList.toggle('Os-weg', !ja);
                    if (ja) treffer += 1;
                });
                // Blöcke ohne Zeilen (Skins, Mod-Liste, Hintergründe …) nur bei passendem Text
                abschnitt.querySelectorAll(':scope > .osu-skin-overview, :scope > .Mod-liste, :scope > .Settings-update-card, :scope > .sehrcooles-turlol, :scope > .Einstellungen-hintergrund-display, :scope > .Einstellungen-ui-platform-display, :scope > .Os-held').forEach(block => {
                    const ja = passt(normal(block.textContent)) && block.textContent.trim().length > 0;
                    block.classList.toggle('Os-weg', !ja);
                    if (ja) treffer += 1;
                });
                abschnitt.querySelectorAll('.Einstellungen-links').forEach(links => {
                    const sichtbar = [...links.children].some(k => k.dataset?.osArt && !k.classList.contains('Os-weg') && !k.classList.contains('Os-versteckt'));
                    links.classList.toggle('Os-weg', !sichtbar);
                });
                // Gruppen-Titel ohne sichtbare Einträge darunter ausblenden
                let titel = null;
                let inhalt = false;
                const abschliessen = () => { if (titel) titel.classList.toggle('Os-weg', !inhalt); };
                [...abschnitt.children].forEach(node => {
                    if (node.classList.contains('Os-gruppe-titel')) {
                        abschliessen();
                        titel = node;
                        inhalt = false;
                    } else if (!node.classList.contains('Os-titel') && !node.classList.contains('Os-weg') && !node.classList.contains('Os-leer-links')
                        && (node.matches('.Einstellungen-links, .Os-chips, .Os-held, .osu-skin-overview, .Mod-liste') || node.dataset?.osArt)) {
                        inhalt = true;
                    }
                });
                abschliessen();
                abschnitt.classList.toggle('Os-fund', treffer > 0);
                gesamt += treffer;
            });
            this.osLeer.classList.toggle('an', !gesamt);
            scroll.scrollTop = 0;
        },

        /** Einstellungen öffnen und eine Zeile zeigen (aus dem Kern). */
        einstellungZeigen(zeile) {
            const root = this.osRoot;
            if (!root || !zeile) return;
            if (!this.fensterOeffnen?.('einstellungen') && !root.classList.contains('Open')) window.placeholder_setting?.();
            this._osSeite(zeile.dataset.osSeite || zeile.closest('.Os-seite')?.dataset.seite, { leise: true });
            window.setTimeout(() => {
                zeile.scrollIntoView({ block: 'center', behavior: 'smooth' });
                zeile.classList.remove('Os-blitz');
                void zeile.offsetWidth;
                zeile.classList.add('Os-blitz');
                const feld = zeile.querySelector('input, select');
                (feld || zeile).focus?.({ preventScroll: true });
            }, 120);
        },

        // ------------------------------------------------------------------ Kern

        /** Alle Einstellungen als Kern-Treffer (Gruppe „Einstellungen“). */
        _einstellungTreffer() {
            if (!this.osSeiten) return [];
            const liste = [];
            const seiteName = id => SEITEN.find(s => s.id === id)?.name || 'Einstellungen';
            const seiteIcon = id => SEITEN.find(s => s.id === id)?.icon || ICON('Topbar', 'settings');
            this.osScroll.querySelectorAll('[data-os-art]').forEach(zeile => {
                const art = zeile.dataset.osArt;
                const seite = zeile.dataset.osSeite;
                const label = zeile.dataset.osLabel;
                if (!label || art === 'eigen' || zeile.closest('.Os-versteckt') || zeile.classList.contains('Os-versteckt')) return;
                const basis = { titel: label, unter: `Einstellungen · ${seiteName(seite)}`, icon: seiteIcon(seite), worte: `${zeile.dataset.osText} einstellung einstellungen` };
                const wert = zeile.querySelector(':scope > p > span')?.textContent.trim() || '';
                if (art === 'schalter') {
                    liste.push({ ...basis, wert: zeile.dataset.osAn === 'true' ? 'an' : 'aus', los: () => zeile.click() });
                } else if (art === 'regler') {
                    const input = zeile.querySelector('input[type="range"]');
                    if (!input || input.disabled) return;
                    liste.push({
                        ...basis, wert,
                        regler: {
                            min: Number(input.min) || 0, max: Number(input.max) || 100, schritt: Math.max(Number(input.step) || 1, Math.round(((Number(input.max) || 100) - (Number(input.min) || 0)) / 40)),
                            wert: () => Number(input.value),
                            setzen: v => {
                                input.value = String(v);
                                input.dispatchEvent(new Event('input', { bubbles: true }));
                                input.dispatchEvent(new Event('change', { bubbles: true }));
                            },
                            text: () => zeile.querySelector(':scope > p > span')?.textContent.trim() || input.value
                        },
                        los: () => this.einstellungZeigen(zeile)
                    });
                } else {
                    liste.push({ ...basis, wert: art === 'wahl' ? wert : '', los: () => (art === 'aktion' ? zeile.click() : this.einstellungZeigen(zeile)) });
                }
            });
            // Chips: jede Option einzeln („fps 60“, „palette dominant“)
            this.osScroll.querySelectorAll('.Os-chips').forEach(gruppe => {
                const titel = gruppe.previousElementSibling?.querySelector('b')?.textContent || '';
                const seite = gruppe.closest('.Os-seite')?.dataset.seite;
                gruppe.querySelectorAll('button').forEach(knopf => {
                    const name = knopf.textContent.replace(/\s+/g, ' ').trim();
                    // „fps 60“, „palette dominant“, „render astrie“ – erstes oder letztes Wort des Titels + Option
                    const teile = titel.split(/[-\s]+/);
                    liste.push({
                        titel: `${titel}: ${name}`, unter: `Einstellungen · ${seiteName(seite)}`, icon: seiteIcon(seite),
                        worte: normal(`${titel} ${name} | ${teile[0]} ${name} | ${teile[teile.length - 1]} ${name} | einstellung`), wert: knopf.getAttribute('aria-pressed') === 'true' ? 'an' : '',
                        los: () => knopf.click()
                    });
                });
            });
            return liste;
        }
    });

    // ------------------------------------------------------------------ Einhängen

    const bauen = () => Orbit._osAufbauen();
    if (document.querySelector('.Einstellungen-scroll')) bauen();
    document.addEventListener('settings-template-ready', () => window.setTimeout(bauen, 0));

    const anwenden = Orbit.anwenden;
    Orbit.anwenden = function (modus) {
        anwenden.call(this, modus);
        if (this.aktiv && this.osSeiten) this._osSeite(this.osSeiteAktiv, { leise: true });
    };
    // Material You geändert → Vorschau auffrischen
    let heldTimer = 0;
    new MutationObserver(() => {
        if (Orbit.osSeiteAktiv !== 'display' || !Orbit.osRoot?.classList.contains('Open')) return;
        window.clearTimeout(heldTimer);
        heldTimer = window.setTimeout(() => Orbit._osHeldAuffrischen(), 250);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
})();
