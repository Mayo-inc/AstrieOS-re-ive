/* Animationen für das Touch-Design „Expressive“ (Touch_expressive.js) – Federn nach Material 3 Expressive.
 *
 *   Startseite          Teile federn nacheinander herein, App-Symbole wachsen aus einem Kreis in ihre Form
 *   App auf / zu        wächst aus dem Symbol, beim Schließen schrumpft sie dorthin zurück
 *   Schnelleinstellungen, Alle Apps, Einstellungen   Inhalt kommt gestaffelt, Regler füllen sich
 *   Schalter-Kacheln    Form und Farbe gehen weich ineinander über
 *   Lied- und Zahlenwechsel   Titel schiebt sich herein, Zahl hüpft
 *   Hell/Dunkel         das neue Schema öffnet sich als Keks vom Finger aus
 *   Material You        neue Farben blenden weich über (--tm-quelle, Touch_expressive_animation.css)
 *
 * Alles hört auf Einstellungen → Display → Animationen: „Ruhig“ (oder weniger Bewegung im System) = nichts davon,
 * „Verspielt“ = etwas länger. Bewegt werden nur transform, opacity und clip-path, nie das Layout. */
(() => {
    const E = window.TouchExpressive;
    if (!E) return;
    const T = () => window.Touch;
    // Feder-Kurven aus Material 3 Expressive (schnell · normal) und eine ohne Überschwingen für Deckkraft und Farbe
    const FEDER = 'cubic-bezier(.42, 1.67, .21, .9)';
    const WEICH = 'cubic-bezier(.38, 1.21, .22, 1)';
    const RUHE = 'cubic-bezier(.2, .9, .25, 1)';

    const alt = name => {
        const vorher = E[name];
        return function (...rest) { return vorher.apply(this, rest); };
    };
    const vorher = Object.fromEntries(['_heimAnimieren', 'schnellAuf', 'schubladeAuf', '_alleApps', '_qsKachelnBauen', '_jetztLaeuft',
        '_playerZeigen', 'aktualisieren', '_appStarten', '_symbolFuer', '_seiteAnimieren'].map(name => [name, alt(name)]));

    const form = name => getComputedStyle(document.documentElement).getPropertyValue(`--te-${name}`).trim();
    const sichtbar = node => {
        const r = node.getBoundingClientRect();
        return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
    };

    // Wo zuletzt getippt wurde (Startpunkt für Hell/Dunkel)
    const finger = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    document.addEventListener('pointerdown', event => { finger.x = event.clientX; finger.y = event.clientY; }, { capture: true, passive: true });

    /** Keks-Form in Pixeln um einen Punkt (für Übergänge des ganzen Bildschirms). */
    const keks = (x, y, radius) => {
        const punkte = [];
        for (let i = 0; i < 72; i++) {
            const w = i / 72 * Math.PI * 2;
            const r = radius * (1 + 0.06 * Math.cos(9 * w)) / 1.06;
            punkte.push(`${(x + r * Math.sin(w)).toFixed(1)}px ${(y - r * Math.cos(w)).toFixed(1)}px`);
        }
        return `polygon(${punkte.join(', ')})`;
    };

    Object.assign(E, {
        /** Teile nacheinander hereinfedern. von: Anfangswerte, Ende ist immer die normale Lage. */
        _staffeln(teile, von, { dauer = 420, start = 0, schritt = 28, kurve = WEICH, hoechstens = 14 } = {}) {
            const a = this._anim();
            if (!a) return;
            teile.filter(sichtbar).forEach((teil, i) => teil.animate([{ opacity: 0, ...von }, {}],
                { duration: dauer * a.faktor, delay: start + Math.min(i, hoechstens) * schritt, easing: kurve, fill: 'backwards' }));
        },

        /** App-Symbole: aus einem kleinen Kreis in ihre Form wachsen. */
        _symboleAuftreten(icons, start = 0) {
            const a = this._anim();
            if (!a) return;
            const kreis = form('kreis');
            icons.filter(sichtbar).forEach((icon, i) => {
                const wie = { duration: 460 * a.faktor, delay: start + Math.min(i, 16) * 24, easing: FEDER, fill: 'backwards' };
                icon.querySelector('.Tm-ic-bild')?.animate([{ transform: 'scale(.3) rotate(-40deg)', clipPath: kreis }, {}], wie);
                icon.animate([{ opacity: 0 }, { opacity: 1 }], { ...wie, duration: 200, easing: 'linear' });
            });
        },

        // ------------------------------------------------------------------ Startseite

        _heimAnimieren() {
            const a = this._anim();
            if (!a || !this.root || this.root.hidden) return;
            const q = sel => [...this.root.querySelectorAll(sel)];
            this._staffeln(q('.Tm-blick'), { translate: '-28px 0' });
            this._staffeln(q('.Tm-pille'), { translate: '0 28px', scale: '.92' }, { start: 40 });
            this._staffeln(q('.Te-gruppe-knoepfe > button'), { scale: '.6' }, { start: 130, kurve: FEDER, schritt: 40 });
            this._staffeln(q('.Tm-k'), { translate: '0 24px', scale: '.88' }, { start: 100, schritt: 45 });
            q('.Te-k-form').forEach((f, i) => f.animate([{ transform: 'scale(.2) rotate(-90deg)' }, {}],
                { duration: 560 * a.faktor, delay: 190 + i * 60, easing: FEDER, fill: 'backwards' }));
            this._symboleAuftreten(q('.Te-seiten .Tm-ic'), 130);
            this._staffeln(q('.Te-punkte, .Tm-suche, .Tm-av'), { translate: '0 30px' }, { start: 190, schritt: 40 });
            this.root.querySelector('.Tm-hg')?.animate([{ transform: 'scale(1.06)' }, {}], { duration: 520 * a.faktor, easing: RUHE });
        },

        aktualisieren() {
            const zahl = k => k?.querySelector('b')?.textContent;
            const alte = [this.kErfolge, this.kMeldung].map(zahl);
            vorher.aktualisieren.call(this);
            const a = this._anim();
            if (!a || !this.root || this.root.hidden) return;
            [this.kErfolge, this.kMeldung].forEach((k, i) => {
                if (!alte[i] || alte[i] === zahl(k)) return;
                k.querySelector('b').animate([{ scale: '.5', translate: '0 10px' }, {}], { duration: 420 * a.faktor, easing: FEDER });
                k.querySelector('.Te-k-form')?.animate([{ transform: 'rotate(0deg) scale(1.25)' }, { transform: 'rotate(90deg)' }], { duration: 560 * a.faktor, easing: WEICH });
            });
        },

        // ------------------------------------------------------------------ Musik

        _jetztLaeuft() {
            const titel = this.titel?.textContent;
            vorher._jetztLaeuft.call(this);
            const spielt = this.pille.classList.contains('spielt');
            const a = this._anim();
            if (a && titel && titel !== this.titel.textContent) {
                [this.titel, this.unter].forEach((t, i) => t.animate([{ opacity: 0, translate: '26px 0' }, {}], { duration: 420 * a.faktor, delay: i * 50, easing: WEICH, fill: 'backwards' }));
            }
            if (a && this._spielte !== undefined && this._spielte !== spielt) {
                this.pille.querySelector('.Te-coverform').animate([{ scale: '.82' }, {}], { duration: 460 * a.faktor, easing: FEDER });
            }
            this._spielte = spielt;
        },

        _playerZeigen() {
            vorher._playerZeigen.call(this);
            const panel = document.querySelector('.Mediaplayer-placeholder.Open');
            if (!panel || !this._aktiv()) { this._playerOffen = false; return; }
            const mp = window.Mediaplayer;
            const id = mp?.tracks?.[mp.currentIndex]?.id;
            const a = this._anim();
            if (a && !this._playerOffen) {
                // Gerade geöffnet: Cover wächst, der Rest folgt
                panel.querySelector('.Mediaplayer-cover')?.animate([{ scale: '.55', opacity: 0 }, {}], { duration: 620 * a.faktor, easing: WEICH });
                this._staffeln([...panel.querySelectorAll('.Mediaplayer-title-wrap, .Mediaplayer-arthur, .Mediaplayer-playing, .Mediaplayer-maincore-btn')],
                    { translate: '0 26px' }, { start: 80, schritt: 38 });
            } else if (a && this._playerLied !== undefined && this._playerLied !== id) {
                this._staffeln([...panel.querySelectorAll('.Mediaplayer-title-wrap, .Mediaplayer-arthur')], { translate: '34px 0' }, { schritt: 50 });
            }
            this._playerOffen = true;
            this._playerLied = id;
        },

        // ------------------------------------------------------------------ Schnelleinstellungen

        schnellAuf() {
            const war = this.schnell?.classList.contains('ist-offen');
            vorher.schnellAuf.call(this);
            const a = this._anim();
            if (!a || war) return;
            const q = sel => [...this.blatt.querySelectorAll(sel)];
            // Das Blatt fährt gerade noch herein, darum nicht nach Sichtbarkeit filtern
            const los = (teile, von, start, schritt, kurve = WEICH) => teile.slice(0, 12).forEach((t, i) => t.animate([{ opacity: 0, ...von }, {}],
                { duration: 440 * a.faktor, delay: start + i * schritt, easing: kurve, fill: 'backwards' }));
            los(q('.Te-uhr, .Tm-kopf b, .Tm-kopf span'), { translate: '-20px 0' }, 60, 30);
            q('.Tm-zahn').forEach(z => z.animate([{ transform: 'rotate(-160deg) scale(.4)' }, {}], { duration: 640 * a.faktor, delay: 80, easing: WEICH, fill: 'backwards' }));
            q('.Tm-regler').forEach((r, i) => {
                const wie = { duration: 560 * a.faktor, delay: 110 + i * 70, easing: RUHE, fill: 'backwards' };
                const x = parseFloat(getComputedStyle(r, '::after').left) || 0;
                r.querySelector('.Tm-regler-fuell')?.animate([{ clipPath: `inset(0 ${Math.max(0, x - 57)}px 0 0 round 18px)` }, { clipPath: 'inset(0 0 0 0 round 0px)' }], wie);
                r.animate([{ transform: `translateX(${-Math.max(0, x - 52)}px)` }, { transform: 'none' }], { ...wie, pseudoElement: '::after' });
            });
            los(q('.Tm-q'), { scale: '.8' }, 140, 40, FEDER);
            los(q('.Tm-mitt, .Tm-not, .Tm-not-leer'), { translate: '0 22px' }, 230, 45);
        },

        /** Material baut die Kacheln nach jedem Antippen neu – der Übergang an/aus läuft darum von Hand. */
        _qsKachelnBauen() {
            const bild = k => { const s = getComputedStyle(k); return { an: k.classList.contains('an'), backgroundColor: s.backgroundColor, color: s.color, borderRadius: s.borderRadius }; };
            const alte = [...(this.qsKacheln?.children || [])].map(bild);
            vorher._qsKachelnBauen.call(this);
            const a = this._anim();
            if (!a || !this.schnell?.classList.contains('ist-offen')) return;
            [...this.qsKacheln.children].forEach((k, i) => {
                const { an, ...von } = alte[i] || {};
                if (an === undefined || an === k.classList.contains('an')) return;
                const { an: _, ...nach } = bild(k);
                k.animate([von, nach], { duration: 260 * a.faktor, easing: RUHE });
                k.animate([{ scale: '.93' }, {}], { duration: 420 * a.faktor, easing: FEDER });
                k.querySelector('.Tm-q-icon')?.animate([{ transform: 'rotate(-35deg) scale(.6)' }, {}], { duration: 460 * a.faktor, easing: FEDER });
            });
        },

        // ------------------------------------------------------------------ Alle Apps

        schubladeAuf(wie) {
            const war = this.schublade?.classList.contains('ist-offen');
            vorher.schubladeAuf.call(this, wie);
            if (war || this.eingabe.value.trim()) return;
            const a = this._anim();
            if (!a) return;
            this.schublade.querySelectorAll('.Te-filter-knopf').forEach((b, i) => b.animate([{ opacity: 0, scale: '.7' }, {}],
                { duration: 420 * a.faktor, delay: 60 + i * 35, easing: FEDER, fill: 'backwards' }));
            const kreis = form('kreis');
            [...this.schListe.querySelectorAll('.Tm-ic')].slice(0, 20).forEach((icon, i) => icon.querySelector('.Tm-ic-bild')?.animate(
                [{ transform: 'scale(.3) rotate(-40deg)', clipPath: kreis }, {}],
                { duration: 460 * a.faktor, delay: 90 + i * 18, easing: FEDER, fill: 'backwards' }));
        },

        _alleApps() {
            vorher._alleApps.call(this);
            const setzen = this._filterSetzen;
            this._filterSetzen = art => {
                const anders = art !== this._filter;
                setzen(art);
                if (anders) this._symboleAuftreten([...this.schListe.querySelectorAll('.Te-block:not([hidden]) .Tm-ic')]);
            };
        },

        // ------------------------------------------------------------------ Apps

        _symbolFuer(app, rund) {
            const r = vorher._symbolFuer.call(this, app, rund);
            r.dataset.app = app.id;
            return r;
        },

        _appStarten(app, von = null) {
            if (app && !app.modApp) this._letzteApp = app.id;
            vorher._appStarten.call(this, app, von);
        },

        /** Einstellungen: erst der Titel, dann die Zeilen – von der Seite, zu der man blättert. */
        _seiteAnimieren(id) {
            if (!this._aktiv()) return;
            const a = this._anim();
            const seite = document.querySelector('.Einstellungen-placeholder.Open .Os-seite.an');
            if (!a || !seite) return;
            const zurueck = id === 'uebersicht' || T().seiteVonLinks;
            const teile = [...seite.querySelectorAll('.Os-titel, .Os-schnell-knopf, .Te-bereiche-titel, .Os-kachel, .Os-gruppe-titel, .Os-held, .Info-kopf, .Einstellungen-links > .Placeholder-btn, .Osd-karte, .Osd-kachel')];
            this._staffeln(teile, { translate: `${zurueck ? -36 : 36}px 0` }, { dauer: 400, schritt: 24, hoechstens: 10 });
            if (id !== 'uebersicht') return;
            [...seite.querySelectorAll('.Os-blase')].filter(sichtbar).forEach((b, i) => b.animate([{ transform: 'scale(.4) rotate(-60deg)' }, {}],
                { duration: 520 * a.faktor, delay: 90 + Math.min(i, 10) * 30, easing: FEDER, fill: 'backwards' }));
        },

        // ------------------------------------------------------------------ Übergänge des ganzen Bildschirms (Touch.js ruft sie auf)

        _uebergang(klasse, tun, bewegen) {
            const a = this._anim();
            if (!a || !document.startViewTransition || document.hidden || this._laeuft) return false;
            const root = document.documentElement;
            this._laeuft = true;
            root.classList.add(klasse);
            const v = document.startViewTransition(tun);
            v.ready.then(() => bewegen(root, a)).catch(() => {});
            v.finished.catch(() => {}).finally(() => { root.classList.remove(klasse); this._laeuft = false; });
            return true;
        },

        /** Hell/Dunkel: das neue Schema öffnet sich als Keks vom Finger aus. */
        schemaWechseln(tun) {
            const { x, y } = finger;
            const weit = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) * 1.15;
            return this._uebergang('te-schema', tun, (root, a) => root.animate({ clipPath: [keks(x, y, 0), keks(x, y, weit)] },
                { duration: 620 * a.faktor, easing: 'cubic-bezier(.3, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' }));
        },

        /** App schließen: sie schrumpft zu ihrem Symbol (oder nach unten in die Mitte), dahinter steht schon die Startseite.
         *  Ohne startViewTransition: Das rechnet am Anfang und am Ende die Gestaltung der ganzen Oberfläche neu, am Handy je 50 bis 80 ms. */
        appSchliessen(tun) {
            const a = this._anim();
            const oben = T()._oben();
            const app = oben?.win?.outline || oben?.el;
            if (!a || !app || document.hidden || this._laeuft) return false;
            const symbol = [...this.root.querySelectorAll('.Te-seiten .Tm-ic-bild')].find(b => b.dataset.app === this._letzteApp);
            const r = symbol?.getBoundingClientRect();
            const da = r && r.width && r.left >= 0 && r.right <= window.innerWidth;
            const g = app.getBoundingClientRect(), klein = da ? Math.max(0.1, r.width / g.width) : 0.3;
            const x = da ? r.left + r.width / 2 : window.innerWidth / 2;
            const y = da ? r.top + r.height / 2 : window.innerHeight * 0.8;
            // Rahmen und Inhalt schrumpfen zum selben Punkt, jeder von seiner eigenen Mitte aus gerechnet
            const teile = T().appTeile(oben), enden = teile.map(teil => {
                const e = teil.getBoundingClientRect(), cx = e.left + e.width / 2, cy = e.top + e.height / 2;
                return `translate(${x + (cx - g.left - g.width / 2) * klein - cx}px, ${y + (cy - g.top - g.height / 2) * klein - cy}px) scale(${klein})`;
            });
            this._laeuft = true;
            // Liegen noch andere Apps darunter, gehen sie gleich mit weg (Heimbalken)
            const andere = [...T().offeneFenster().flatMap(win => T().appTeile({ win })), ...T().offeneOverlays()].filter(el => !teile.includes(el));
            andere.forEach(el => { el.style.visibility = 'hidden'; });
            document.documentElement.classList.remove('touch-app-offen');
            const wege = teile.map((teil, i) => teil.animate([
                { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
                { opacity: 1, offset: 0.55 },
                { transform: enden[i], opacity: 0 }
            ], { duration: 280 * a.faktor, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'forwards' }));
            wege[0].finished.catch(() => {}).then(() => {
                this._laeuft = false;
                // Wurde inzwischen etwas anderes geöffnet, bleibt das offen.
                const jetzt = T()._oben();
                if ((jetzt?.win?.outline || jetzt?.el) === app) T().ohneAuftritt(tun);
                document.documentElement.classList.toggle('touch-app-offen', T().appOffen());
                andere.forEach(el => el.style.removeProperty('visibility'));
                window.setTimeout(() => wege.forEach(weg => weg.cancel()), 260);         // Player und Einstellungen gleiten beim Zugehen noch selbst weg
            });
            return true;
        }
    });
})();
