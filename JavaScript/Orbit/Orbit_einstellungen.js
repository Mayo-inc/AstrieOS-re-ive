/* Einstellungen – das Layout für beide Desktops (Re-ive! und Orbit). Aussehen: ui/Ui_css/Einstellungen.css.
 *
 * Baut die vorhandene Einstellungen-Seite (ui/Einstellungen.html) um, ohne ihre Logik anzufassen:
 * Die echten Elemente werden nur in Seiten (<section class="Os-seite">) verschoben – IDs, Klicks und Regler
 * bleiben, wie sie sind. Große Abschnitte werden an ihren Gruppen-Titeln in eigene Seiten geteilt (TEILEN).
 *
 * Eigene Elemente sind Custom-Tags (<os-text> …), weil andere Skripte in diesen Knöpfen das erste <span> suchen.
 *
 * Aufbau: Seitenleiste (Suche, Seiten, Konto, Erfolge), Schalter statt „an/aus“-Text, Auswahlgruppen als Chips.
 * Erste Seite ist die Übersicht: Schnellschalter, Kacheln mit den aktuellen Werten jeder Seite, zuletzt geändert.
 * Die Suche geht über alle Seiten und zeigt die echten Zeilen – Schalter und Regler funktionieren direkt im Treffer.
 * In Orbit kommt jede Einstellung zusätzlich in den Kern (Gruppe „Einstellungen“): Schalter direkt umschalten,
 * Regler mit ← → direkt im Kern ändern, alles andere springt an die richtige Stelle.
 * Hängt an window.Orbit (Orbit.js muss vorher geladen sein), gilt aber auch im klassischen Desktop. */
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
    // Deutscher Originaltext, auch wenn die Oberfläche übersetzt ist (siehe System/Sprache.js) – zum Vergleichen.
    const roh = node => (node ? (window.Sprache ? Sprache.roh(node) : node.textContent) : '');

    const nie = () => false;
    // Reihenfolge = Seitenleiste und Suchtreffer. `finden` erkennt den Anfang einer Seite im alten HTML;
    // Seiten mit `nie` entstehen erst durch TEILEN. `farbe` ist die Kachel der Übersicht.
    const SEITEN = [
        { id: 'uebersicht', name: 'Übersicht', icon: ICON('EInstellungen', 'dashboard'), info: 'Alles auf einen Blick – tippe auf einen Bereich oder suche links.',
          finden: nie },
        { id: 'allgemein', name: 'Allgemein', icon: ICON('Topbar', 'settings'), info: 'Updates, Änderungsprotokoll, Sprache und Uhr.', farbe: ['#a0a3b8', '#5c5f78'],
          finden: n => n.id === 'Settings_main' },
        { id: 'benachrichtigungen', name: 'Benachrichtigungen', icon: ICON('Topbar', 'notifications'), info: 'Meldungen, Nicht stören und wie Erfolge auftauchen.', farbe: ['#ff9d8a', '#d9503a'],
          finden: nie },
        { id: 'display', name: 'Display', icon: ICON('EInstellungen', 'monitor'), info: 'Web-Render, Grafikqualität, Animationen und Bildrate.', farbe: ['#5fb8ff', '#2f6fe0'],
          finden: n => n.id === 'Settings_display' },
        { id: 'ladebildschirm', name: 'Ladebildschirm', icon: ICON('EInstellungen', 'monitor'), info: 'Die unnötige Intro-Animation: Mayo-inc präsentiert das neue AstrieOS-Logo.', farbe: ['#9d93ff', '#796EFF'],
          finden: nie },
        { id: 'materialyou', name: 'Material You', icon: ICON('EInstellungen', 'palette'), info: 'Farben für Leisten, Fenster und Orbit – aus deinem Hintergrund oder dem Cover.', farbe: ['#e0a0ff', '#9b55d8'],
          finden: nie },
        { id: 'desktop', name: 'Desktop', icon: ICON('EInstellungen', 'desktop_windows'), info: 'Desktop-Manager, Menü-Stil, Hintergrund und Orbit.', farbe: ['#8b6cf0', '#5d3fc4'],
          finden: nie },
        { id: 'kuerzel', name: 'Tastenkürzel', icon: ICON('EInstellungen', 'keyboard'), info: 'Alle Kürzel, Vorlagen für dein System und welche wirklich ankommen.', farbe: ['#c9a0ff', '#7b4fd0'],
          finden: n => n.id === 'Settings_kuerzel' },
        { id: 'audio', name: 'Audio', icon: ICON('EInstellungen', 'volume_up'), info: 'Lautstärken und Untertitel.', farbe: ['#ff7eb6', '#d23f86'],
          finden: n => n.id === 'Settings_audio' },
        { id: 'musik', name: 'Musik & Visualizer', icon: ICON('Topbar', 'music_note_2'), info: 'Crossfade, Musik im Hintergrund und der Visualizer.', farbe: ['#f0c0ff', '#b46ee0'],
          finden: nie },
        { id: 'osu', name: 'osu!', icon: '/Res/Bild/Icon/Window/file_osu.svg', info: 'Beatmap-Effekte, Kiai-Time, Hit-Circles und Skins.', abzeichen: 'Experiment', farbe: ['#ff9ecb', '#c2407f'],
          finden: n => n.tagName === 'P' && /osu! misc/i.test(roh(n)) },
        { id: 'modding', name: 'Modding', icon: ICON('Topbar', 'handyman'), info: 'Was Mods dürfen – und deine installierten Mods.', farbe: ['#6fe0b0', '#2fa57a'],
          finden: n => n.classList?.contains('Einstellungen-header') && /modding/i.test(roh(n)) },
        { id: 'daten', name: 'Konto & Daten', icon: ICON('EInstellungen', 'account_box'), info: 'Sicherung als .astrie-Datei exportieren und importieren.', farbe: ['#ffb86b', '#e0782f'],
          finden: nie },
        { id: 'tv', name: 'Controller & TV', icon: ICON('EInstellungen', 'sports_esports'), info: 'TV-Modus, verbundene Controller und Lesbarkeit auf großen Bildschirmen.', farbe: ['#b6e36b', '#6ea52f'],
          finden: n => n.id === 'Settings_tv' },
        { id: 'touch', name: 'Touch & Handy', icon: ICON('EInstellungen', 'smartphone'), info: 'Die Touch-Oberfläche für Handys: an/aus und welches Design.', farbe: ['#ffa3c4', '#d9467e'],
          finden: n => n.id === 'Settings_touch' },
        { id: 'info', name: 'Über AstrieOS', icon: ICON('EInstellungen', 'info'), info: 'Version, Gerät, Grafik, Speicher und Browser auf einen Blick.', farbe: ['#9fb4ff', '#4f63d8'],
          finden: n => n.id === 'Settings_info' },
        { id: 'debug', name: 'Debug', icon: ICON('EInstellungen', 'bug_report'), info: 'Werkzeuge zum Mithelfen, Versionen und die gefährliche Zone.', farbe: ['#7ad7e8', '#3a8fb0'],
          finden: n => n.id === 'Settings_debug' }
    ];
    // Gruppen, die aus einer großen Seite eine eigene werden: [von, Gruppen-Titel, nach]
    const TEILEN = [
        ['allgemein', /^daten$/i, 'daten'],
        ['allgemein', /^benachrichtigungen$/i, 'benachrichtigungen'],
        ['display', /^ladebildschirm$/i, 'ladebildschirm'],
        ['display', /^material you$/i, 'materialyou'],
        ['display', /^desktop$/i, 'desktop'],
        ['audio', /^musikplayer$/i, 'musik']
    ];
    // Was die Kacheln der Übersicht zeigen: [Selektor in der Zeile, Kurzname (leer = nur der Wert)]
    const ZUSAMMENFASSUNG = {
        allgemein: [['#Nutzersprache', ''], ['#Nutzerzeitzone', '']],
        benachrichtigungen: [['#Bn-schalter-musik', 'Jetzt läuft'], ['#Bn-schalter-stille', 'Nicht stören'], ['#Bn-schalter-erfolg', 'Erfolge']],
        display: [['#data-render-main', ''], ['[data-render-quality-label]', ''], ['#Animationen-stufe', 'Animationen']],
        ladebildschirm: [['#Intro-stil', 'Intro'], ['#Intro-ton', 'Ton']],
        materialyou: [['#Materialyou', ''], ['#Materialyou-color', 'Quelle'], ['#Palette-name', '']],
        desktop: [['#Orbit-schalter', ''], ['#Menue-stil', 'Menü']],
        audio: [['#Volume', 'Gesamt'], ['#Volume-effekt', 'Effekte'], ['#Untertitel-modus', 'Untertitel'], ['#Lyrics-status', 'Lyrics']],
        musik: [['[data-crossfade-toggle]', 'Crossfade'], ['[data-visualizer-toggle]', 'Visualizer']],
        osu: [['[data-osu-setting="enabled"]', 'osu!'], ['[data-osu-setting="starFountains"]', 'Sternfontänen']],
        modding: [['#Modding-lights', 'Blitzlicht'], ['#Modding-spook', 'Jumpscare']],
        tv: [['#Tv-modus', 'TV-Modus'], ['#Tv-controller', '']],
        touch: [['#Touch-modus', 'Touch'], ['#Touch-design', ''], ['#Touch-schema', '']],
        daten: [],
        kuerzel: [],
        info: [['#Info-version', ''], ['#Info-geraet', '']],
        debug: []
    };
    // Schnellschalter oben in der Übersicht (klicken die echte Zeile)
    const SCHNELL = [
        ['#Bn-schalter-stille', 'Nicht stören', ICON('Topbar', 'notifications')],
        ['#Materialyou-toggle', 'Material You', ICON('EInstellungen', 'palette')],
        ['[data-visualizer-toggle]', 'Visualizer', ICON('Topbar', 'music_note_2')],
        ['[data-osu-setting="enabled"]', 'osu! Funktion', '/Res/Bild/Icon/Window/file_osu.svg']
    ];
    const ZULETZT = 'einstellungenZuletzt';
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
        ['[data-lyrics-schalter]', 'Text zum laufenden Lied, im Takt. Titel, Künstler und Länge gehen dafür an LRCLIB.'],
        ['[data-osu-setting="enabled"]', 'Schaltet die osu!-Funktionen frei.'],
        ['[data-osu-setting="autoEffects"]', 'Video, Storyboard und Co. automatisch, wenn eine Map sie hat.'],
        ['[data-osu-setting="storyboard"]', 'Spielt das Storyboard einer Map über dem Cover.'],
        ['[data-osu-setting="starFountains"]', 'Sternfontänen während der Kiai-Time.'],
        ['[data-osu-setting="sterneTanzen"]', 'Bei jedem Schlag hüpfen die Sterne aus ihrer Bahn.'],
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
        osSeiteAktiv: 'uebersicht',

        // ------------------------------------------------------------------ Aufbau (einmal, gilt für beide Desktops)

        _osAufbauen() {
            const root = document.querySelector('.Einstellungen-placeholder');
            const inhalt = root?.querySelector('.PLaceholder-content');
            const scroll = root?.querySelector('.Einstellungen-scroll');
            if (!scroll || scroll.dataset.osGebaut) return;
            scroll.dataset.osGebaut = 'ja';
            this.osRoot = root;
            this.osScroll = scroll;
            scroll.addEventListener('scroll', () => { this._osGescrollt = true; }, { passive: true });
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

            // 1b) Große Seiten an ihren Gruppen-Titeln teilen, Übersicht vorn, alles in SEITEN-Reihenfolge
            const gruppenTitel = node => node.tagName === 'P' && !node.className;
            TEILEN.forEach(([von, titel, nach]) => {
                const quelle = this.osSeiten[von];
                const start = quelle && [...quelle.children].find(n => gruppenTitel(n) && titel.test(roh(n).trim()));
                const def = SEITEN.find(s => s.id === nach);
                if (!start || !def || this.osSeiten[nach]) return;
                const neu = el('section', 'Os-seite');
                neu.dataset.seite = nach;
                const kopf = el('div', 'Os-titel');
                kopf.append(el('h2', '', def.name), el('p', '', def.info));
                neu.append(kopf);
                let node = start;
                while (node) {
                    const naechster = node.nextElementSibling;
                    neu.append(node);
                    if (!naechster || gruppenTitel(naechster)) break;
                    node = naechster;
                }
                start.classList.add('Os-alt-titel'); // der Seitentitel ersetzt ihn
                this.osSeiten[nach] = neu;
            });
            this.osSeiten.uebersicht = this._osUebersichtBauen();
            SEITEN.forEach(def => { if (this.osSeiten[def.id]) scroll.append(this.osSeiten[def.id]); });
            this._osZuletztBinden(scroll);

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
                abschnitt.querySelectorAll('.Placeholder-btn:not(.osu-skin-select)').forEach(zeile => this._osZeile(zeile, id));
                abschnitt.querySelectorAll('.Einstellungen-links').forEach(links => {
                    const sichtbar = [...links.children].filter(k => !k.classList.contains('Os-versteckt') && !k.hidden && k.tagName !== 'INPUT');
                    links.classList.toggle('Os-leer-links', !sichtbar.length);
                });
            });
            this.osSeiten.materialyou?.querySelector('.Os-titel')?.after(this._osHeldBauen());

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

            // Beim Öffnen: Suche leeren, Seite zeigen, Übersicht/Vorschau auffrischen
            new MutationObserver(() => {
                const offen = root.classList.contains('Open');
                if (offen && !this._osWarOffen) this._osGeoeffnet();
                this._osWarOffen = offen;
            }).observe(root, { attributes: true, attributeFilter: ['class'] });
            root.addEventListener('keydown', event => {
                if (!root.classList.contains('Open')) return;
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
            // „eigen“ zuerst: Diese Zeilen bringen Name und Wert selbst mit (auch wenn ein Regler darin steckt)
            if (zeile.matches('.Settings-debug-toggle, .Settings-version-check, .Materialyou-live-interval')) art = 'eigen';
            else if (zeile.querySelector('input[type="range"]')) art = 'regler';
            else if (zeile.querySelector('select')) art = 'auswahl';
            else if (zeile.classList.contains('Info-zeile')) art = 'info'; // nur lesen (Über AstrieOS)
            else if (span) art = /^(an|aus)$/i.test(roh(span).trim()) ? 'schalter' : 'wahl';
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
            if (art === 'wahl' || art === 'regler' || art === 'info') wert = zeile.appendChild(el('os-wert', 'Os-wert'));
            if (art === 'aktion') zeile.append(el('os-pfeil', 'Os-pfeil', '›'));

            const sync = () => {
                const t = span?.textContent.trim() ?? '';
                const r = roh(span).trim();
                const an = /^an$/i.test(r) || (art === 'schalter' && zeile.getAttribute('aria-pressed') === 'true' && !/^aus$/i.test(r));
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

        // ------------------------------------------------------------------ Übersicht (Startseite)

        _osUebersichtBauen() {
            const seite = el('section', 'Os-seite Os-uebersicht');
            seite.dataset.seite = 'uebersicht';
            const def = SEITEN[0];
            const titel = el('div', 'Os-titel');
            titel.append(el('h2', '', def.name), el('p', '', def.info));
            this.osSchnell = el('div', 'Os-schnell');
            this.osKacheln = el('div', 'Os-kacheln');
            this.osZuletztListe = el('div', 'Os-zuletzt');
            this.osZuletztTitel = el('p', 'Os-gruppe-titel Os-zuletzt-titel', 'Zuletzt geändert');
            seite.append(titel, this.osSchnell, this.osKacheln, this.osZuletztTitel, this.osZuletztListe);
            return seite;
        },

        _osZeileZu(selektor) {
            const ziel = this.osScroll?.querySelector(selektor);
            return ziel?.closest('[data-os-art]') || null;
        },

        _osWert(zeile, selektor) {
            if (!zeile) return '';
            if (zeile.dataset.osArt === 'schalter') return zeile.dataset.osAn === 'true' ? 'an' : 'aus';
            const ziel = zeile.querySelector(selektor);
            const span = ziel?.tagName === 'SPAN' ? ziel : zeile.querySelector(':scope > p > span');
            return (span?.textContent || zeile.querySelector('select')?.selectedOptions?.[0]?.textContent || '').replace(/\s+/g, ' ').trim();
        },

        _osUebersichtAuffrischen() {
            if (!this.osKacheln) return;
            // Schnellschalter
            this.osSchnell.replaceChildren(...SCHNELL.map(([selektor, name, icon]) => {
                const zeile = this._osZeileZu(selektor);
                const knopf = el('button', 'Os-schnell-knopf');
                knopf.type = 'button';
                const bild = el('img');
                bild.src = icon;
                bild.alt = '';
                knopf.append(bild, el('span', '', name));
                knopf.setAttribute('aria-pressed', String(zeile?.dataset.osAn === 'true'));
                knopf.disabled = !zeile || zeile.disabled;
                knopf.addEventListener('click', () => {
                    zeile?.click();
                    window.setTimeout(() => knopf.setAttribute('aria-pressed', String(zeile?.dataset.osAn === 'true')), 60);
                });
                return knopf;
            }));
            // Kacheln mit den aktuellen Werten
            this.osKacheln.replaceChildren(...SEITEN.filter(def => def.id !== 'uebersicht' && this.osSeiten[def.id]).map(def => {
                const kachel = el('button', 'Os-kachel');
                kachel.type = 'button';
                kachel.dataset.bereich = def.id;
                const blase = el('span', 'Os-blase');
                if (def.farbe) blase.style.background = `linear-gradient(135deg, ${def.farbe[0]}, ${def.farbe[1]})`;
                const bild = el('img');
                bild.src = def.icon;
                bild.alt = '';
                blase.append(bild);
                const werte = (ZUSAMMENFASSUNG[def.id] || []).map(([selektor, kurz]) => {
                    const wert = this._osWert(this._osZeileZu(selektor), selektor);
                    const tr = x => (window.Sprache ? Sprache.t(x) : x);
                    return wert ? (kurz ? `${tr(kurz)} ${tr(wert)}` : tr(wert)) : '';
                }).filter(Boolean);
                const kopf = el('span', 'Os-kachel-kopf');
                kopf.append(blase);
                if (def.abzeichen) kopf.append(el('em', '', def.abzeichen));
                kachel.append(kopf, el('b', '', def.name), el('small', '', werte.length ? werte.join(' · ') : def.info));
                kachel.addEventListener('click', () => this._osSeite(def.id));
                return kachel;
            }));
            document.dispatchEvent(new CustomEvent('astrie-einstellungen-uebersicht')); // Touch-Design „Expressive“ gruppiert die Bereiche
            // Zuletzt geändert
            const liste = this._osZuletzt().slice(0, 5);
            this.osZuletztTitel.hidden = !liste.length;
            this.osZuletztListe.replaceChildren(...liste.map(eintrag => {
                let zeile = [...(this.osScroll?.querySelectorAll('[data-os-art]') || [])]
                    .find(z => z.dataset.osLabel === eintrag.label && z.dataset.osSeite === eintrag.seite);
                let wert = zeile ? this._osWert(zeile, ':scope > p > span') : '';
                if (!zeile) {
                    // Auswahl als Chips (Web-Render, FPS-Limit, Palette): zum Titel springen, gewählten Chip zeigen
                    const kopf = [...(this.osSeiten[eintrag.seite]?.querySelectorAll('.Os-chips-titel') || [])]
                        .find(k => k.querySelector('b')?.textContent === eintrag.label);
                    zeile = kopf || null;
                    wert = kopf?.nextElementSibling?.querySelector('[aria-pressed="true"]')?.textContent.replace(/\s+/g, ' ').trim() || '';
                }
                const def = SEITEN.find(s => s.id === eintrag.seite);
                const knopf = el('button', 'Os-zuletzt-knopf');
                knopf.type = 'button';
                const bild = el('img');
                bild.src = def?.icon || ICON('Topbar', 'settings');
                bild.alt = '';
                const text = el('span');
                text.append(el('b', '', eintrag.label), el('small', '', wert ? `${def?.name || 'Einstellungen'} · ${wert}` : def?.name || 'Einstellungen'));
                knopf.append(bild, text, el('em', '', this._osWann(eintrag.zeit)));
                knopf.disabled = !zeile;
                knopf.addEventListener('click', () => zeile && this.einstellungZeigen(zeile));
                return knopf;
            }));
        },

        _osWann(zeit) {
            const min = Math.round((Date.now() - zeit) / 60000);
            if (min < 1) return 'gerade eben';
            if (min < 60) return `vor ${min} Min.`;
            const std = Math.round(min / 60);
            return std < 24 ? `vor ${std} Std.` : `vor ${Math.round(std / 24)} T.`;
        },

        _osZuletzt() {
            const liste = window.Nutzerspeicher?.getSetting?.(ZULETZT, []);
            return Array.isArray(liste) ? liste.filter(e => e && e.label) : [];
        },

        // Jede Änderung merken (Klick auf Schalter/Wahl, Regler und Auswahllisten) – für „Zuletzt geändert“
        _osZuletztBinden(scroll) {
            const merken = zeile => {
                const label = zeile?.dataset.osLabel;
                if (!label || zeile.dataset.osArt === 'aktion' || zeile.dataset.osArt === 'eigen') return;
                const liste = this._osZuletzt().filter(e => !(e.label === label && e.seite === zeile.dataset.osSeite));
                liste.unshift({ label, seite: zeile.dataset.osSeite, zeit: Date.now() });
                window.Nutzerspeicher?.setSetting?.(ZULETZT, liste.slice(0, 8));
            };
            scroll.addEventListener('click', event => {
                const zeile = event.target.closest('[data-os-art]');
                if (zeile && !event.target.closest('input, select, .Aw')) merken(zeile);
                const chip = event.target.closest('.Os-chips .Placeholder-f-btn');
                if (chip) {
                    const titel = chip.closest('.Os-chips')?.previousElementSibling?.querySelector('b')?.textContent;
                    const seite = chip.closest('.Os-seite')?.dataset.seite;
                    if (titel) {
                        const liste = this._osZuletzt().filter(e => !(e.label === titel && e.seite === seite));
                        liste.unshift({ label: titel, seite, zeit: Date.now() });
                        window.Nutzerspeicher?.setSetting?.(ZULETZT, liste.slice(0, 8));
                    }
                }
            });
            scroll.addEventListener('change', event => merken(event.target.closest('[data-os-art]')));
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
            if (id === 'materialyou') this._osHeldAuffrischen();
            if (id === 'uebersicht') this._osUebersichtAuffrischen();
            // Nur wenn gescrollt wurde: scrollTop rechnet das ganze Layout aus, auch wenn es schon 0 ist
            if (this.osScroll && this._osGescrollt) { this.osScroll.scrollTop = 0; this._osGescrollt = false; }
            if (!leise) ton('default-select');
            document.dispatchEvent(new CustomEvent('astrie-einstellungen-seite', { detail: { id } }));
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
                const feld = zeile.querySelector('.Aw-knopf, input, select:not(.Aw-quelle)');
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
        if (Orbit.osSeiteAktiv !== 'materialyou' || !Orbit.osRoot?.classList.contains('Open')) return;
        window.clearTimeout(heldTimer);
        heldTimer = window.setTimeout(() => Orbit._osHeldAuffrischen(), 250);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
})();
