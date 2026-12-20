/* Einstellungen → Display im Material-You-Design (Mockup „Re-ive! Einstellungen“, Design 1). Aussehen: ui/Ui_css/Einstellungen.css (Osd-*).
 *
 * Oben drei Kacheln zum Aufklappen (Grafikqualität, Fps limit, Desktop-Manager), darunter zwei Spalten:
 *  - links die Karten „Material you“ (Schalter, Farbquelle, Matugen-Palette) und „Desktop“ (Taskleisten- und Menü-Stil mit Vorschauen,
 *    Hintergründe, Hintergrund blur),
 *  - rechts eine Live-Vorschau des Desktops (Menü / Fenster / Nur Desktop) und „Auf dem ganzen Desktop ansehen“.
 * Alles schaltet die echten Einstellungen (RenderQualitaet, FPS-Knöpfe, Orbit.setModus, Nutzerspeicher, Menue) –
 * die alten Zeilen bleiben auf ihren Seiten und zeigen dasselbe.
 * Dazu: Kopfzeile „Re-ive! · Seite“, Strg + , öffnet die Einstellungen, Regler zeigen ihren Füllstand (--osd-p). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };
    const speicher = () => window.Nutzerspeicher;
    const tr = text => (window.Sprache?.t ? Sprache.t(text) : text);
    const PFEIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    const HAKEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

    const QUALI = [
        ['auto', 'Automatisch', 'Passt sich an die FPS an'],
        ['schoen', 'Schön', 'Volle Unschärfe und alle Effekte'],
        ['ausgewogen', 'Ausgewogen', 'Halbe Unschärfe'],
        ['leistung', 'Leistung', 'Ohne Unschärfe, am schnellsten']
    ];
    const FPS = [['0', 'VSync', 'So schnell wie dein Bildschirm'], ['30', '30 FPS'], ['60', '60 FPS'], ['75', '75 FPS'], ['120', '120 FPS'], ['144', '144 FPS'], ['165', '165 FPS'], ['240', '240 FPS']];
    const MANAGER = [['re-ive', 'Re-ive!', 'Klassisch mit Topbar und Taskleiste'], ['expressive', 'Expressive', 'Große Uhr, Formen, Fenster ordnen sich selbst'], ['orbit', 'Orbit', 'Neue Leiste mit Kern-Suche, in Entwicklung'], ['zenit', 'Zenit', 'Kacheln wie Hyprland, alles per Tastatur']];
    const QUELLE = [['wallpaper', 'Hintergrund', 'Farbe aus deinem Hintergrundbild'], ['cover', 'Cover-Art', 'Farbe vom Cover des laufenden Songs']];
    const PALETTEN = ['Farbenfroh', 'Dominant', 'Am Hellsten', 'Am Dunkelsten', 'Am meisten gesättigten', 'Am wenigsten gesättigten', 'Am lebendigsten'];
    const MENUES = [['start', 'Startmenü', 'Suche und angeheftete Apps'], ['launcher', 'Vollbild-Launcher', 'Große Symbole, Kategorien'],
        ['leiste', 'Seitenleiste', 'Konto, Musik, Schalter'], ['faecher', 'Fächer', 'Apps im Halbkreis']];
    const TASKLEISTEN = [['insel', 'Insel', 'Schwebt, mit Player zum Ausklappen'], ['expressive', 'Expressive', 'Formen und große Uhr'],
        ['sticker', 'Sticker', 'Bunte Aufkleber am Rand'], ['schiene', 'Schiene', 'Senkrecht am linken Rand'],
        ['leiste', 'Leiste', 'Volle Breite mit Fenstertiteln'], ['klassisch', 'Klassisch', 'Wie früher, mit Topbar']];
    const HG = '/Res/Bild/Hintergrund/';
    const HINTERGRUENDE = [
        ['AstrieOS-offziellgrund.png', 'Planet'], ['dylan-taylor-833xr3nsO64-unsplash.jpg', 'Berge'], ['gabriel-hohenstein-b-eLowQv5vU-unsplash.jpg', 'Scheune'],
        ['astrie-hintergrund.png', 'Lila'], ['Astrie-hintergrund-blau.png', 'Blau']
    ].map(([datei, name]) => ({ id: `std:${datei}`, url: HG + datei, name }));
    const SICHTEN = [['menue', 'Menü'], ['fenster', 'Fenster'], ['leer', 'Nur Desktop']];

    const D = {
        offen: '',
        ansicht: 'menue',
        dds: [],
        nutzerHg: [],

        // ------------------------------------------------------------------ Aufklapp-Liste (Kachel oder Pille)

        /** def: { id, art: 'kachel'|'pille', titel, optionen: () => [{ id, name, info, punkte, mini }], wert: () => id, setzen, spalten, gross } */
        dropdown(def) {
            const huelle = el('div', `Osd-dd Osd-dd-${def.art}`);
            const knopf = el('button', def.art === 'kachel' ? 'Osd-kachel' : 'Osd-pille');
            knopf.type = 'button';
            knopf.setAttribute('aria-haspopup', 'listbox');
            knopf.setAttribute('aria-expanded', 'false');
            const liste = el('div', `Osd-liste${def.spalten === 2 ? ' zwei' : ''}${def.gross ? ' gross' : ''}`);
            liste.setAttribute('role', 'listbox');
            liste.setAttribute('aria-label', tr(def.titel));
            liste.hidden = true;
            // Schleier: nur sichtbar, wenn die Liste als Blatt von unten kommt (schmal/Handy)
            const schleier = el('div', 'Osd-schleier');
            schleier.addEventListener('click', () => this.zu(true));
            huelle.append(knopf, schleier, liste);
            // Per Tastatur geöffnet (Enter/Leertaste → detail 0): gleich die gewählte Option fokussieren
            knopf.addEventListener('click', event => this.umschalten(def.id, event.detail === 0));
            knopf.addEventListener('keydown', event => {
                if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && this.offen !== def.id) { event.preventDefault(); this.umschalten(def.id, true); }
            });
            let suche = '';
            let sucheZeit = 0;
            liste.addEventListener('keydown', event => {
                const opts = [...liste.querySelectorAll('[role="option"]')];
                const i = opts.indexOf(document.activeElement);
                const schritt = { ArrowDown: def.spalten === 2 ? 2 : 1, ArrowUp: def.spalten === 2 ? -2 : -1, ArrowRight: 1, ArrowLeft: -1 }[event.key];
                if (schritt) {
                    event.preventDefault();
                    opts[Math.max(0, Math.min(opts.length - 1, i + schritt))]?.focus();
                } else if (event.key === 'Home' || event.key === 'End') {
                    event.preventDefault();
                    opts[event.key === 'Home' ? 0 : opts.length - 1]?.focus();
                } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && event.key !== ' ') {
                    // Schnellsuche: Anfangsbuchstaben tippen springt zur passenden Option
                    const jetzt = Date.now();
                    suche = (jetzt - sucheZeit < 700 ? suche : '') + event.key.toLowerCase();
                    sucheZeit = jetzt;
                    const name = o => (o.querySelector('b')?.textContent || '').toLowerCase();
                    const ab = suche.length === 1 ? i + 1 : i;
                    const treffer = [...opts.slice(ab), ...opts.slice(0, ab)].find(o => name(o).startsWith(suche));
                    if (treffer) { event.preventDefault(); treffer.focus(); }
                } else if (event.key === 'Escape' || event.key === 'Tab') {
                    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); }
                    this.zu(true);
                }
            });
            const dd = { def, huelle, knopf, liste };
            this.dds.push(dd);
            return dd;
        },

        _ddZeichnen(dd) {
            const { def, knopf, liste } = dd;
            const opts = def.optionen();
            const wert = def.wert();
            const aktiv = opts.find(o => o.id === wert) || opts[0];
            const offen = this.offen === def.id;
            knopf.setAttribute('aria-expanded', String(offen));
            knopf.classList.toggle('offen', offen);
            dd.huelle.classList.toggle('offen', offen);
            if (def.art === 'kachel') {
                const text = el('span', 'Osd-kachel-text');
                text.append(el('small', '', tr(def.titel)), el('b', '', tr(def.anzeige?.() || aktiv?.name || '')));
                const rund = el('span', 'Osd-rund');
                rund.innerHTML = PFEIL;
                knopf.replaceChildren(text, rund);
            } else {
                const teile = [];
                if (aktiv?.punkte) { const p = el('span', 'Osd-punkt'); p.style.background = aktiv.punkte; teile.push(p); }
                teile.push(el('span', 'Osd-pille-text', tr(aktiv?.name || '')));
                const pfeil = el('span', 'Osd-pfeil');
                pfeil.innerHTML = PFEIL;
                teile.push(pfeil);
                knopf.replaceChildren(...teile);
                knopf.setAttribute('aria-label', `${tr(def.titel)}: ${tr(aktiv?.name || '')}`);
            }
            liste.hidden = !offen;
            if (!offen) { liste.replaceChildren(); liste.classList.remove('nach-oben'); return; }
            const kopf = el('div', 'Osd-liste-kopf', tr(def.titel));
            kopf.setAttribute('aria-hidden', 'true');
            liste.replaceChildren(kopf, ...opts.map(o => {
                const an = o.id === wert;
                const opt = el('button', `Osd-opt${o.mini ? ' mit-mini' : ''}${o.breit ? ' breit' : ''}`);
                opt.type = 'button';
                opt.setAttribute('role', 'option');
                opt.setAttribute('aria-selected', String(an));
                if (o.mini) opt.append(o.mini());
                if (o.punkte) { const p = el('span', 'Osd-punkt gross'); p.style.background = o.punkte; opt.append(p); }
                const text = el('span', 'Osd-opt-text');
                text.append(el('b', '', tr(o.name)));
                if (o.info) text.append(el('small', '', tr(o.info)));
                opt.append(text);
                if (an && !o.mini) { const h = el('span', 'Osd-haken'); h.innerHTML = HAKEN; opt.append(h); }
                opt.addEventListener('click', () => {
                    this.zu();
                    if (!an) { def.setzen(o.id); ton('default-select'); }
                    knopf.focus({ preventScroll: true });
                    window.setTimeout(() => this.auffrischen(), 80);
                });
                return opt;
            }));
        },

        umschalten(id, fokus = false) {
            this.offen = this.offen === id ? '' : id;
            ton(this.offen ? 'menu-open' : 'menu-close');
            this.dds.forEach(dd => this._ddZeichnen(dd));
            const dd = this.offen && this.dds.find(d => d.def.id === id);
            if (!dd) return;
            this._platzieren(dd);
            const ziel = dd.liste.querySelector('[aria-selected="true"]') || dd.liste.querySelector('[role="option"]');
            // Gewählte Option sichtbar machen – nur in der Liste scrollen, nie die Seite dahinter
            if (ziel) dd.liste.scrollTop = Math.max(0, ziel.offsetTop - (dd.liste.clientHeight - ziel.offsetHeight) / 2);
            if (fokus) ziel?.focus({ preventScroll: true });
        },

        // Am Desktop: dorthin aufklappen, wo im Einstellungen-Fenster mehr Platz ist, und nur so hoch wie Platz da ist.
        // Schmal/Handy kommt die Liste per CSS als Blatt von unten (dann nichts messen).
        _platzieren(dd) {
            const { liste, knopf } = dd;
            liste.classList.remove('nach-oben');
            liste.style.removeProperty('--osd-max');
            if (getComputedStyle(liste).position === 'fixed') return;
            const rahmen = (Orbit.osScroll || document.documentElement).getBoundingClientRect();
            const k = knopf.getBoundingClientRect();
            const unten = Math.min(rahmen.bottom, window.innerHeight) - k.bottom - 16;
            const oben = k.top - Math.max(rahmen.top, 0) - 16;
            const hoehe = liste.scrollHeight;
            const nachOben = unten < Math.min(hoehe, 280) && oben > unten;
            liste.classList.toggle('nach-oben', nachOben);
            liste.style.setProperty('--osd-max', `${Math.max(160, Math.round(nachOben ? oben : unten))}px`);
        },

        zu(fokusZurueck = false) {
            if (!this.offen) return;
            const dd = this.dds.find(d => d.def.id === this.offen);
            this.offen = '';
            this.dds.forEach(d => this._ddZeichnen(d));
            if (fokusZurueck) dd?.knopf.focus({ preventScroll: true });
        },

        // ------------------------------------------------------------------ Mini-Desktop (Vorschau)

        mini(stil, ansicht, gross = false, leiste = window.Taskleiste?.stil() || 'klassisch') {
            const m = el('span', `Osd-mini${gross ? ' gross' : ''}`);
            m.dataset.stil = stil;
            m.dataset.ansicht = ansicht;
            m.dataset.leiste = leiste;
            if (speicher()?.laden().materialYouEnabled) m.dataset.my = 'an';
            m.setAttribute('aria-hidden', 'true');
            const bild = el('img');
            bild.alt = '';
            bild.decoding = 'async';
            bild.src = this.hintergrundUrl();
            const fenster = el('i', 'Osd-m-fenster');
            fenster.append(el('i', 'Osd-m-fenster-kopf'), el('i', 'Osd-m-fenster-nav'), el('i', 'Osd-m-fenster-inhalt'));
            const menue = el('i', 'Osd-m-menue');
            if (stil === 'faecher') {
                for (let i = 0; i < 7; i += 1) {
                    const punkt = el('i', 'Osd-m-fach');
                    const w = (-90 + i * 15) * Math.PI / 180;
                    punkt.style.left = `${50 + Math.cos(w) * 46}%`;
                    punkt.style.top = `${50 + Math.sin(w) * 46}%`;
                    menue.append(punkt);
                }
            }
            m.append(bild, el('i', 'Osd-m-top'), fenster, menue, el('i', 'Osd-m-task'));
            return m;
        },

        hintergrundUrl() {
            const bild = document.querySelector('.Desktop-wallpaper');
            return bild?.currentSrc || bild?.src || HINTERGRUENDE[1].url;
        },

        // ------------------------------------------------------------------ Aufbau

        bauen() {
            const seite = Orbit.osSeiten?.display;
            if (!seite || seite.querySelector('.Osd')) return;
            this.seite = seite;
            const box = el('div', 'Osd');
            this.box = box;

            // Kacheln
            const kacheln = el('div', 'Osd-kacheln');
            const q = window.RenderQualitaet;
            kacheln.append(
                this.dropdown({ id: 'quali', art: 'kachel', titel: 'Grafikqualität',
                    optionen: () => QUALI.map(([id, name, info]) => ({ id, name, info })),
                    wert: () => q?.mode || 'auto',
                    anzeige: () => (q ? (q.mode === 'auto' ? q.LABELS[q.level] : q.LABELS[q.mode]) : 'Automatisch'),
                    setzen: id => q?.setMode(id) }).huelle,
                this.dropdown({ id: 'fps', art: 'kachel', titel: 'Fps limit', spalten: 2,
                    optionen: () => FPS.map(([id, name, info]) => ({ id, name, info, breit: id === '0' || id === '240' })),
                    wert: () => document.querySelector('[data-fps-limit][aria-pressed="true"]')?.dataset.fpsLimit || '0',
                    setzen: id => document.querySelector(`[data-fps-limit="${id}"]`)?.click() }).huelle,
                this.dropdown({ id: 'manager', art: 'kachel', titel: 'Desktop-Manager',
                    optionen: () => MANAGER.map(([id, name, info]) => ({ id, name, info })),
                    wert: () => Orbit.modus?.() || 're-ive',
                    setzen: id => Orbit.setModus?.(id) }).huelle
            );

            // Linke Spalte: Karten
            const links = el('div', 'Osd-links');
            const karte = (titel, ...zeilen) => {
                const k = el('section', 'Osd-karte');
                k.append(el('h3', '', tr(titel)), ...zeilen);
                return k;
            };
            const zeile = (label, ...rechts) => {
                const z = el('div', 'Osd-zeile');
                z.append(el('span', 'Osd-label', tr(label)), ...rechts);
                return z;
            };
            this.mySchalter = el('button', 'Osd-schalter');
            this.mySchalter.type = 'button';
            this.mySchalter.setAttribute('role', 'switch');
            this.mySchalter.setAttribute('aria-label', 'Material You');
            this.mySchalter.addEventListener('click', () => {
                const sp = speicher();
                if (!sp) return;
                sp.setMaterialYouEnabled(!sp.laden().materialYouEnabled);
                ton('default-select');
                window.setTimeout(() => this.auffrischen(), 120);
            });
            const palPunkte = name => {
                const sp = speicher();
                const p = sp?._createMaterialYouPalette?.(sp.laden().materialYouColor || sp.MATERIAL_YOU_DEFAULT, name);
                return p ? `conic-gradient(${p.accent} 0 50%, ${p.dark} 0)` : '';
            };
            const quelle = this.dropdown({ id: 'quelle', art: 'pille', titel: 'Farbe synchronisieren',
                optionen: () => QUELLE.map(([id, name, info]) => ({ id, name, info })),
                wert: () => (speicher()?.laden().materialYouSource === 'cover' ? 'cover' : 'wallpaper'),
                setzen: id => speicher()?.setMaterialYouSource(id) });
            const palette = this.dropdown({ id: 'palette', art: 'pille', titel: 'Matugen Palette', spalten: 2, gross: true,
                optionen: () => PALETTEN.map(n => ({ id: n, name: n, punkte: palPunkte(n) })),
                wert: () => speicher()?.laden().materialYouPaletteName || 'Farbenfroh',
                setzen: id => speicher()?.setMaterialYouPalette(id) });
            const menue = this.dropdown({ id: 'menue', art: 'pille', titel: 'Menü-Stil', spalten: 2, gross: true,
                optionen: () => MENUES.map(([id, name, info]) => ({ id, name, info, mini: () => this.mini(id, 'menue') })),
                wert: () => window.Menue?.stil() || 'start',
                setzen: id => { window.Menue?.setzen(id); this.ansicht = 'menue'; } });

            const taskleiste = this.dropdown({ id: 'taskleiste', art: 'pille', titel: 'Taskleisten-Stil', spalten: 2, gross: true,
                optionen: () => TASKLEISTEN.map(([id, name, info]) => ({ id, name, info, mini: () => this.mini('start', 'leer', false, id) })),
                wert: () => window.Taskleiste?.stil() || 'insel',
                setzen: id => { window.Taskleiste?.setzen(id); this.ansicht = 'leer'; } });
            const TL = window.Taskleiste;
            const TL_INFO = { sanft: 'Ruhig und weich', federnd: 'Knöpfe federn und hüpfen', lupe: 'Symbole wachsen unter der Maus', welle: 'Ein Tropfen beim Klicken', maximiert: 'Nur wenn ein Fenster alles füllt', immer: 'Der Bildschirmrand holt sie zurück' };
            const tlWahl = (art, titel, namen) => this.dropdown({ id: `tl-${art}`, art: 'pille', titel,
                optionen: () => Object.entries(namen).map(([id, name]) => ({ id, name, info: TL_INFO[id] })),
                wert: () => TL?.wahl(art),
                setzen: id => TL?.wahlSetzen(art, id) }).huelle;

            const ruheZeile = el('div', 'Osd-zeile Osd-regler-zeile Osd-ruhe');
            const ruheLabel = el('label', 'Osd-label', tr('Oberfläche ausblenden'));
            ruheLabel.htmlFor = 'Osd-ruhe';
            this.ruhe = el('input', 'Osd-regler');
            this.ruhe.type = 'range';
            this.ruhe.id = 'Osd-ruhe';
            this.ruhe.min = '0';
            this.ruhe.step = '1';
            this.ruheWert = el('output', 'Osd-wert');
            this.ruheWert.htmlFor = 'Osd-ruhe';
            this.ruhe.addEventListener('input', () => {
                window.UiRuhe?.zeitSetzen(UiRuhe.ZEITEN[Number(this.ruhe.value)]);
                this._ruheZeigen();
            });
            ruheZeile.append(ruheLabel, this.ruheWert, this.ruhe);
            this.ruheDauerZeile = el('div', 'Osd-zeile Osd-regler-zeile Osd-ruhe');
            const dauerLabel = el('label', 'Osd-label', tr('Ausblenden dauert'));
            dauerLabel.htmlFor = 'Osd-ruhe-dauer';
            this.ruheDauer = el('input', 'Osd-regler');
            this.ruheDauer.type = 'range';
            this.ruheDauer.id = 'Osd-ruhe-dauer';
            this.ruheDauer.min = '0';
            this.ruheDauer.step = '1';
            this.ruheDauerWert = el('output', 'Osd-wert');
            this.ruheDauerWert.htmlFor = 'Osd-ruhe-dauer';
            this.ruheDauer.addEventListener('input', () => {
                window.UiRuhe?.dauerSetzen(UiRuhe.DAUERN[Number(this.ruheDauer.value)]);
                this._ruheZeigen();
            });
            this.ruheDauerZeile.append(dauerLabel, this.ruheDauerWert, this.ruheDauer);
            this.ruheFenster = el('button', 'Osd-schalter');
            this.ruheFenster.type = 'button';
            this.ruheFenster.setAttribute('role', 'switch');
            this.ruheFenster.setAttribute('aria-label', tr('Auch mit offenen Fenstern ausblenden'));
            this.ruheFenster.addEventListener('click', () => {
                window.UiRuhe?.mitFensternSetzen(!UiRuhe.mitFenstern());
                ton('default-select');
                this.auffrischen();
            });
            this.ruheFensterZeile = zeile('Auch mit offenen Fenstern ausblenden', this.ruheFenster);

            this.hgLeiste = el('div', 'Osd-hg');
            const blurZeile = el('div', 'Osd-zeile Osd-regler-zeile');
            const blurLabel = el('label', 'Osd-label', tr('Hintergrund blur'));
            blurLabel.htmlFor = 'Osd-blur';
            this.blur = el('input', 'Osd-regler');
            this.blur.type = 'range';
            this.blur.id = 'Osd-blur';
            this.blur.min = '0';
            this.blur.max = '100';
            this.blurWert = el('output', 'Osd-wert');
            this.blurWert.htmlFor = 'Osd-blur';
            this.blur.addEventListener('input', () => {
                const echt = document.getElementById('hintergrund-blur-silder-id');
                if (echt) {
                    echt.value = this.blur.value;
                    echt.dispatchEvent(new Event('input', { bubbles: true }));
                }
                this.blurWert.textContent = `${this.blur.value}px`;
                fuellen(this.blur);
                if (this.ansicht !== 'fenster') { this.ansicht = 'fenster'; this._sichtenZeichnen(); }
                this._vorschauZeichnen();
            });
            this.blur.addEventListener('change', () => document.getElementById('hintergrund-blur-silder-id')?.dispatchEvent(new Event('change', { bubbles: true })));
            blurZeile.append(blurLabel, this.blur, this.blurWert);

            links.append(
                karte('Material you', zeile('Material You', this.mySchalter), zeile('Farbe synchronisieren', quelle.huelle), zeile('Matugen Palette', palette.huelle)),
                karte('Desktop', zeile('Taskleisten-Stil', taskleiste.huelle), zeile('Taskleisten-Animation', tlWahl('animation', 'Taskleisten-Animation', TL?.ANIMATIONEN || {})),
                    zeile('Taskleiste ausblenden', tlWahl('ablauf', 'Taskleiste ausblenden', TL?.ABLAUF || {})), zeile('Menü-Stil', menue.huelle), zeile('Dein Hintergrund', this.hgLeiste), blurZeile,
                    ruheZeile, this.ruheDauerZeile, this.ruheFensterZeile)
            );

            // Rechte Spalte: Vorschau
            const rechts = el('div', 'Osd-rechts');
            this.vorschau = el('div', 'Osd-vorschau');
            this.orbitHinweis = el('div', 'Osd-orbit-hinweis');
            this.orbitHinweis.append(el('b', '', tr('Orbit ist noch in Entwicklung')), el('span', '', tr('Die Vorschau zeigt den klassischen Desktop.')));
            this.sichten = el('div', 'Osd-sichten');
            this.sichten.setAttribute('role', 'group');
            this.sichten.setAttribute('aria-label', tr('Was die Vorschau zeigt'));
            this.ansehen = el('button', 'Osd-ansehen', tr('Auf dem ganzen Desktop ansehen'));
            this.ansehen.type = 'button';
            this.ansehen.addEventListener('click', () => this.ganzerDesktop());
            rechts.append(this.vorschau, this.sichten, this.ansehen);

            const spalten = el('div', 'Osd-spalten');
            spalten.append(links, rechts);
            box.append(kacheln, spalten);
            seite.querySelector('.Os-titel')?.after(box);
            box.dataset.osText = 'grafikqualitat fps limit desktop-manager material you farbe palette taskleiste taskleisten-stil insel sticker schiene menu-stil hintergrund blur vorschau oberflache ausblenden ruhe maus fenster';

            // Klick daneben oder Escape schließt eine offene Liste
            document.addEventListener('pointerdown', event => {
                if (this.offen && !event.target.closest?.('.Osd-dd.offen')) this.zu();
            }, true);
            // Scrollen oder Größe ändern schließt eine aufgeklappte Liste (am Desktop hängt sie am Knopf)
            const zuBeimScrollen = () => {
                const liste = this.offen && this.dds.find(d => d.def.id === this.offen)?.liste;
                if (liste && getComputedStyle(liste).position !== 'fixed') this.zu();
            };
            Orbit.osScroll?.addEventListener('scroll', zuBeimScrollen, { passive: true });
            window.addEventListener('resize', zuBeimScrollen);
            Orbit.osRoot?.addEventListener('keydown', event => {
                if (event.key === 'Escape' && this.offen) { event.preventDefault(); event.stopPropagation(); this.zu(true); }
            }, true);
            this.auffrischen();
        },

        _sichtenZeichnen() {
            this.sichten.replaceChildren(...SICHTEN.map(([id, name]) => {
                const k = el('button', 'Osd-sicht', tr(name));
                k.type = 'button';
                k.setAttribute('aria-pressed', String(id === this.ansicht));
                k.addEventListener('click', () => { this.ansicht = id; ton('default-select'); this._sichtenZeichnen(); this._vorschauZeichnen(); });
                return k;
            }));
        },

        _vorschauZeichnen() {
            const blur = Number(this.blur?.value || 18);
            const mini = this.mini(window.Menue?.stil() || 'start', this.ansicht, true);
            // Fensterunschärfe in der Vorschau maßstabsgetreu (Vorschau ≈ 30 % der echten Größe)
            mini.style.setProperty('--osd-blur', `${Math.round(blur * 0.3 * 10) / 10}px`);
            this.vorschau.replaceChildren(mini, this.orbitHinweis);
            this.orbitHinweis.hidden = (Orbit.modus?.() || 're-ive') !== 'orbit';
        },

        async _hintergruendeZeichnen() {
            const aktuell = this.hintergrundUrl();
            const sp = speicher();
            let eigene = [];
            try {
                if (sp?._wallpaperStorageReady) await sp._wallpaperStorageReady;
                const liste = (sp?.ladeWallpaperListe?.() || []).filter(w => w.type !== 'video').slice(-3);
                eigene = await Promise.all(liste.map(async w => ({
                    id: w.id, name: w.name || 'Dein Hintergrund', eigen: true, aktiv: Boolean(w.isCurrent),
                    url: await sp.resolveWallpaperUrl(w.thumbnail || w.url).catch(() => '')
                })));
            } catch { eigene = []; }
            const eigenAktiv = eigene.some(w => w.aktiv);
            const alle = [...HINTERGRUENDE.map(h => ({ ...h, aktiv: !eigenAktiv && decodeURI(aktuell).endsWith(h.url) })), ...eigene.filter(w => w.url)];
            this.hgLeiste.replaceChildren(...alle.map(h => {
                const k = el('button', 'Osd-hg-knopf');
                k.type = 'button';
                k.setAttribute('aria-pressed', String(h.aktiv));
                k.setAttribute('aria-label', `${tr('Hintergrund')} ${h.name}`);
                k.title = h.name;
                const img = el('img');
                img.alt = '';
                img.loading = 'lazy';
                img.decoding = 'async';
                img.src = h.url;
                k.append(img);
                k.addEventListener('click', async () => {
                    if (h.aktiv) return;
                    ton('default-select');
                    if (h.eigen) await window.EinstellungenHintergrund?.setWallpaper(h.id);
                    else { sp?.hintergrundSpeichern(h.url, 'static'); sp?.ladeHintergrund(h.url, 'static'); }
                    window.setTimeout(() => this.auffrischen(), 400);
                });
                return k;
            }), (() => {
                const mehr = el('button', 'Osd-hg-knopf Osd-hg-mehr', '+');
                mehr.type = 'button';
                mehr.setAttribute('aria-label', tr('Mehr Hintergründe'));
                mehr.title = tr('Mehr Hintergründe');
                mehr.addEventListener('click', () => Orbit._osSeite('desktop'));
                return mehr;
            })());
        },

        _ruheZeigen() {
            const R = window.UiRuhe;
            if (!R) return;
            R.reglerZeigen(this.ruhe);
            fuellen(this.ruhe);
            this.ruheWert.textContent = tr(R.NAMEN[R.zeit()]);
            this.ruheFenster.setAttribute('aria-checked', String(R.mitFenstern()));
            R.dauerZeigen(this.ruheDauer);
            fuellen(this.ruheDauer);
            this.ruheDauerWert.textContent = tr(R.dauerName());
            this.ruheDauerZeile.hidden = this.ruheFensterZeile.hidden = R.zeit() === 'aus';
        },

        auffrischen() {
            if (!this.box) return;
            this.dds.forEach(dd => this._ddZeichnen(dd));
            const an = Boolean(speicher()?.laden().materialYouEnabled);
            this.mySchalter.setAttribute('aria-checked', String(an));
            this._ruheZeigen();
            const echt = document.getElementById('hintergrund-blur-silder-id');
            if (echt && document.activeElement !== this.blur) this.blur.value = echt.value;
            this.blurWert.textContent = `${this.blur.value}px`;
            fuellen(this.blur);
            this._sichtenZeichnen();
            this._vorschauZeichnen();
            this._hintergruendeZeichnen();
        },

        // „Auf dem ganzen Desktop ansehen“: Menü → Einstellungen zu, Menü auf; sonst kurz den Desktop zeigen
        ganzerDesktop() {
            const root = Orbit.osRoot;
            if (this.ansicht === 'menue' && window.Menue && !document.body.classList.contains('is-orbit')) {
                if (root?.classList.contains('Open') && !root.classList.contains('Of-im-fenster')) window.placeholder_setting?.();
                window.setTimeout(() => Menue.oeffnen(), 220);
                return;
            }
            if (!root) return;
            root.classList.add('Osd-blick');
            if (this.ansicht === 'fenster') root.classList.add('Osd-blick-fenster');
            ton('menu-close');
            const zurueck = event => {
                if (event?.type === 'keydown' && !['Escape', 'Enter', ' '].includes(event.key)) return;
                event?.preventDefault?.();
                root.classList.remove('Osd-blick', 'Osd-blick-fenster');
                document.removeEventListener('pointerdown', zurueck, true);
                document.removeEventListener('keydown', zurueck, true);
                ton('menu-open');
            };
            window.setTimeout(() => {
                document.addEventListener('pointerdown', zurueck, true);
                document.addEventListener('keydown', zurueck, true);
            }, 50);
        }
    };

    // ------------------------------------------------------------------ Regler: Füllstand für das neue Design

    function fuellen(input) {
        const min = Number(input.min) || 0;
        const max = Number(input.max) || 100;
        const p = max > min ? (Number(input.value) - min) / (max - min) : 0;
        input.style.setProperty('--osd-p', String(Math.max(0, Math.min(1, p))));
    }
    const alleFuellen = () => Orbit.osScroll?.querySelectorAll('input[type="range"]').forEach(fuellen);
    document.addEventListener('input', event => {
        if (event.target?.matches?.('.Einstellungen-placeholder input[type="range"]')) fuellen(event.target);
    }, true);

    // ------------------------------------------------------------------ Kopfzeile „Re-ive! · Seite“

    const kopfZeigen = id => {
        const span = Orbit.osRoot?.querySelector('.Os-kopf span');
        if (!span) return;
        const name = Orbit.osNavKnoepfe?.[id]?.querySelector('span')?.textContent || '';
        const desktop = { orbit: 'Orbit', zenit: 'Zenit', expressive: 'Expressive' }[Orbit.modus?.()] || 'Re-ive!';
        span.textContent = name ? `${desktop} · ${name}` : desktop;
    };

    // ------------------------------------------------------------------ Einhängen

    const start = () => {
        if (!Orbit.osSeiten) return;
        D.bauen();
        // Tipp unten in der Seitenleiste: im klassischen Desktop die Tastenkombination
        const nav = Orbit.osRoot?.querySelector('.Os-nav');
        if (nav && !nav.querySelector('.Osd-tipp')) {
            const tipp = el('div', 'Os-tipp Osd-tipp');
            tipp.append(el('b', '', tr('Tipp')));
            const z = el('span');
            z.innerHTML = '<kbd>Strg</kbd> + <kbd>,</kbd> öffnet die Einstellungen von überall.';
            tipp.append(z);
            nav.append(tipp);
        }
        kopfZeigen(Orbit.osSeiteAktiv);
        alleFuellen();
        new MutationObserver(alleFuellen).observe(Orbit.osScroll, { subtree: true, characterData: true, childList: true });
    };
    if (Orbit.osSeiten) start();
    document.addEventListener('settings-template-ready', () => window.setTimeout(start, 20));
    document.addEventListener('astrie-einstellungen-seite', event => {
        if (!D.box) start();
        kopfZeigen(event.detail?.id);
        D.zu();
        if (event.detail?.id === 'display') D.auffrischen();
        alleFuellen();
    });
    const leise = () => { if (Orbit.osSeiteAktiv === 'display' && Orbit.osRoot?.classList.contains('Open')) D.auffrischen(); };
    window.addEventListener('astrie-material-you', () => window.setTimeout(leise, 150));
    window.addEventListener('astrie-quality-change', leise);

    // Strg + , öffnet die Einstellungen (in Orbit als Fenster)
    document.addEventListener('keydown', event => {
        if (!(event.ctrlKey || event.metaKey) || event.key !== ',' || event.altKey || event.shiftKey) return;
        if (Orbit._gesperrt?.() || event.target?.closest?.('input, textarea, [contenteditable="true"]')) return;
        event.preventDefault();
        const root = document.querySelector('.Einstellungen-placeholder');
        if (Orbit.fensterOeffnen?.('einstellungen')) return;
        if (!root?.classList.contains('Open')) window.placeholder_setting?.();
    });

    window.EinstellungenDisplay = D;
})();
