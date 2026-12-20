/* Besondere Zeiten im Jahr – der gemeinsame Unterbau für Advent.js, Halloween.js und Sommer.js.
 *
 * Jede Zeit ist freiwillig (Standard: aus), steht unter Einstellungen → Desktop und läuft nur in ihrem Zeitraum.
 * Einmal pro Jahr fragt eine Meldung, ob man sie einschalten möchte.
 * Alles liegt in einer Ebene `.Saison` (ui/Ui_css/Saison.css) hinter den Fenstern und gehört für Ui_ruhe.js zum Bild.
 * Takt: eine RenderKern-Aufgabe. Pause, wenn der Tab versteckt ist oder etwas den ganzen Bildschirm verdeckt.
 * „Ruhig“ (Animationen) oder weniger Bewegung im System: alles steht still.
 *
 *   window.Halloween = Saison.neu({ name: 'Halloween', schluessel: 'halloween', teile: ['nebel', …], frage: { titel, text },
 *       zeit(heute) → null oder { jahr, … },  bauen(),  anpassen(zeit),  messen(),  bild(zeit, dt, gerade) });
 *
 * Zeilen in ui/Einstellungen.html: `<Name>-an` (Hauptschalter) und `<Name>-<teil>`, jeweils ein <span> in einem .Placeholder-btn.
 * Testen an einem anderen Tag: ?tag=2026-10-31 oder mit Uhrzeit ?tag=2026-07-10T22 */
(() => {
    const el = (tag, klasse, text) => {
        const n = document.createElement(tag);
        if (klasse) n.className = klasse;
        if (text) n.textContent = text;
        return n;
    };
    const t = (text, ...werte) => (window.Sprache?.t ? Sprache.t(text, ...werte) : text.replace(/\{(\d)\}/g, (_, i) => werte[i - 1]));
    const lesen = (name, sonst) => window.Nutzerspeicher?.getSetting?.(name, sonst) ?? sonst;
    const setzen = (name, wert) => window.Nutzerspeicher?.setSetting?.(name, wert);
    const test = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d))?$/.exec(new URLSearchParams(location.search).get('tag') || '');

    const basis = {
        teile: [],
        fenster: false,

        // ------------------------------------------------------------------ Kalender

        jetzt() {
            const d = new Date();
            return test ? new Date(+test[1], +test[2] - 1, +test[3], test[4] === undefined ? d.getHours() : +test[4], d.getMinutes()) : d;
        },
        heute() { const d = this.jetzt(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); },
        /** Ändert sich dieser Wert, wird neu angepasst (Sommer.js hängt Tag und Nacht an). */
        abschnitt() { return String(this.heute().getTime()); },

        // ------------------------------------------------------------------ Einstellungen

        an() { return lesen(this.schluessel, false) === true; },
        teil(name) { return lesen(`${this.schluessel}Teile`, {})?.[name] !== false; },
        anSetzen(an) {
            setzen(this.schluessel, Boolean(an));
            if (an) setzen(`${this.schluessel}Gefragt`, this.zeit(this.heute())?.jahr ?? 0);
            this.anwenden();
        },
        teilSetzen(name, an) {
            setzen(`${this.schluessel}Teile`, { ...lesen(`${this.schluessel}Teile`, {}), [name]: Boolean(an) });
            this.anwenden();
        },

        _zeile(id) { return document.getElementById(`${this.name}-${id}`)?.closest('.Placeholder-btn'); },
        /** Eine Zeile beschriften. Alles außer dem Hauptschalter ist nur zu sehen, wenn die Zeit an ist. */
        zeileZeigen(id, wert) {
            const span = document.getElementById(`${this.name}-${id}`), zeile = this._zeile(id);
            if (!zeile) return;
            if (span.textContent !== wert) span.textContent = wert;
            if (id !== 'an') zeile.hidden = !this.an();
            if (wert === 'an' || wert === 'aus') zeile.setAttribute('aria-pressed', String(wert === 'an'));
        },
        zeileBinden(id, los) {
            const zeile = this._zeile(id);
            if (!zeile || zeile.dataset.saisonBinden) return;
            zeile.dataset.saisonBinden = '1';
            zeile.addEventListener('click', () => { los(); this.ton(); });
        },
        _zeigen() {
            this.zeileZeigen('an', this.an() ? 'an' : 'aus');
            for (const name of this.teile) this.zeileZeigen(name, this.teil(name) ? 'an' : 'aus');
        },
        _binden() {
            this.zeileBinden('an', () => this.anSetzen(!this.an()));
            for (const name of this.teile) this.zeileBinden(name, () => this.teilSetzen(name, !this.teil(name)));
            this._zeigen();
        },
        ton() { try { window.Sound?.play?.('default-select'); } catch { /* nur Beiwerk */ } },

        // ------------------------------------------------------------------ Auf- und abbauen

        anwenden() {
            this._zeigen();
            const zeit = this.zeit(this.heute());
            if (!this.an() || !zeit) return this._abbauen();
            this.ruhig = Boolean(window.Animationen?.ruhig?.());
            if (!this.ebene) {
                this.ebene = el('div', `Saison ${this.name}`);
                document.body.append(this.ebene);
                this.bauen();
                this._uhr = window.setInterval(() => this._nachsehen(), 1000);
            }
            this.ebene.classList.toggle('ist-ruhig', this.ruhig);
            this._abschnitt = this.abschnitt();
            this.anpassen(zeit);
            this._messen();
            this._los();
        },

        _abbauen() {
            if (!this.ebene) return;
            window.RenderKern?.stop(this.schluessel);
            window.clearInterval(this._uhr);
            this.ebene.remove();
            this.ebene = null;
            this.abbauen?.();
        },

        _messen() {
            if (!this.ebene) return;
            const html = document.documentElement.classList;
            this.b = window.innerWidth;
            this.h = window.innerHeight;
            this.touch = html.contains('touch');
            this.wenig = html.contains('quality-leistung');
            this.sparsam = html.contains('quality-ausgewogen');
            this.s = this.wenig ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
            this.messen();
        },

        /** Neue Zeichenfläche in der Ebene */
        flaeche(klasse) {
            const c = el('canvas', klasse);
            c.setAttribute('aria-hidden', 'true');
            this.ebene.append(c);
            return c;
        },
        /** Zeichenfläche auf Größe bringen (CSS-Pixel), gibt den Stift zurück */
        stift(c, b, h, s = this.s) {
            const pb = Math.max(1, Math.round(b * s)), ph = Math.max(1, Math.round(h * s));
            if (c.width !== pb || c.height !== ph) { c.width = pb; c.height = ph; }
            return c.getContext('2d');
        },
        /** Kleines Vorlagenbild, das nur einmal gemalt wird */
        vorlage(groesse, los) {
            const c = el('canvas');
            c.width = c.height = groesse;
            los(c.getContext('2d'), groesse);
            return c;
        },
        /** Weicher Lichtpunkt */
        glut(farbe, kern = 0.25) {
            return this.vorlage(64, g => {
                const v = g.createRadialGradient(32, 32, 1, 32, 32, 32);
                v.addColorStop(0, farbe);
                v.addColorStop(kern, `${farbe}88`);
                v.addColorStop(1, `${farbe}00`);
                g.fillStyle = v;
                g.fillRect(0, 0, 64, 64);
            });
        },

        /** Figur unten rechts mit Unterschrift. los(event) bei Klick, Enter oder Leertaste auf `ziel`. */
        figur(klasse, svg, ziel, los) {
            const f = el('div', `Saison-figur ${klasse}`);
            f.innerHTML = `${svg}<p><b></b><small></small></p>`;
            const tun = event => {
                const knopf = event.target.closest?.(ziel);
                if (!knopf || (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                los(knopf);
            };
            f.addEventListener('click', tun);
            f.addEventListener('keydown', tun);
            this.ebene.append(f);
            return f;
        },
        beschriften(f, titel, unter = '') {
            f.querySelector('b').textContent = titel;
            f.querySelector('small').textContent = unter;
        },

        // ------------------------------------------------------------------ Takt

        _los() {
            if (!this.ebene || this._verdeckt()) return;
            if (this.ruhig || !this.bewegt()) { window.RenderKern?.stop(this.schluessel); return; }
            if (window.RenderKern && !RenderKern.isActive(this.schluessel)) RenderKern.run(this.schluessel, zeit => this._bild(zeit), { priority: 70 });
        },
        /** Gibt es etwas zu bewegen? */
        bewegt() { return true; },

        /** Liegt etwas über dem ganzen Bildschirm? Dann lohnt sich das Malen nicht. */
        _verdeckt() {
            if (document.fullscreenElement || document.documentElement.classList.contains('touch-app-offen')) return true;
            return Boolean(document.querySelector('.Window-content.maximized.Open:not(.minimized)')) && !window.UiRuhe?.ruht;
        },

        _nachsehen() {
            if (this.abschnitt() !== this._abschnitt) return this.anwenden();
            this._kantenSuchen();
            if (this._verdeckt()) window.RenderKern?.stop(this.schluessel);
            else this._los();
        },

        /** Höchstens 30-mal pro Sekunde, `gerade` ist jedes zweite Mal wahr: Jede Änderung hinter einem Fenster lässt den
         *  Browser dessen Unschärfe neu rechnen. CSS-Animationen in der Ebene würden das jedes Bild auslösen.
         *  In „Ausgewogen“ mit offenen Fenstern reichen 20. */
        _bild(zeit) {
            if (!this.ebene) return false;
            const weit = zeit - (this._bildZeit || 0);
            if (weit < (this.sparsam && this.fenster ? 48 : 30)) return true;
            this._bildZeit = zeit;
            this._gerade = !this._gerade;
            this.bild(zeit, Math.min(0.05, weit / 1000), this._gerade);
            return true;
        },

        // ------------------------------------------------------------------ Kanten: Fenster und Leisten

        /** Alles, worauf etwas liegen oder sitzen kann */
        kantenNodes() {
            const html = document.documentElement.classList;
            return window.UiRuhe?.ruht || html.contains('touch') || html.contains('tv-modus') ? [] :
                [...document.querySelectorAll('.Window-outline.Open:not(.minimized, .maximized, .tl-weg, .orbit-weg), .Taskbar-content, .Topbar-content, .Orbit-leiste:not([hidden]), .is-expressive .Xd-dock')].filter(n => n.getClientRects().length);
        },
        _kantenSuchen() {
            if (!this.ebene) return;
            const da = this.kantenNodes();
            this.fenster = da.some(node => node.matches('.Window-outline'));
            this.kantenNeu?.(da);
        },
        /** Zufälliger Platz auf einer Kante mit genug Luft darüber, oder null */
        platz(luft, breite) {
            const orte = this.kantenNodes().map(node => ({ node, r: node.getBoundingClientRect() }))
                .filter(({ r }) => r.top > luft && r.top < this.h && r.width > breite * 2);
            if (!orte.length) return null;
            const { node, r } = orte[Math.floor(Math.random() * orte.length)];
            const weg = 16 + breite / 2 + Math.random() * (r.width - 32 - breite);
            return { node, weg, x: r.left + weg, y: r.top, bewegt: false };
        },
        /** Platz nachmessen. `bewegt` = jemand zieht oder schließt das Fenster. */
        platzMessen(p) {
            const r = p.node.getBoundingClientRect(), x = r.left + p.weg;
            const leiste = !p.node.matches('.Window-outline');
            if (!p.node.isConnected || !r.width || window.UiRuhe?.ruht || (!leiste && !p.node.matches('.Open:not(.minimized, .maximized)'))
                || Math.abs(r.top - p.y) > 1.5 || (!leiste && Math.abs(x - p.x) > 1.5)) p.bewegt = true;
            else if (!leiste) p.x = x;
        },

        // ------------------------------------------------------------------ Einmal pro Jahr fragen

        _fragen() {
            const zeit = this.zeit(this.heute()), gefragt = `${this.schluessel}Gefragt`;
            if (!zeit || this.an() || lesen(gefragt, 0) === zeit.jahr || !window.Benachrichtigungen) return;
            const gretter = document.querySelector('.Gretter-ui:not(.fertig)');
            if (document.hidden || (gretter?.getClientRects().length && getComputedStyle(gretter).visibility !== 'hidden')) { window.setTimeout(() => this._fragen(), 5000); return; }
            setzen(gefragt, zeit.jahr);
            Benachrichtigungen.zeigen({ ...this.frage, dauer: 14_000, aktionen: [{ text: 'Einschalten', primaer: true, run: () => this.anSetzen(true) }] });
        },

        _init() {
            document.addEventListener('settings-template-ready', () => this._binden());
            window.addEventListener('pointermove', event => {
                if (!this.ebene) return;
                const zeit = performance.now(), alt = this.maus, dt = alt ? Math.max(8, zeit - alt.zeit) / 1000 : 1;
                this.maus = { x: event.clientX, y: event.clientY, vx: alt ? (event.clientX - alt.x) / dt : 0, vy: alt ? (event.clientY - alt.y) / dt : 0, zeit };
            }, { passive: true });
            document.documentElement.addEventListener('pointerleave', () => { this.maus = null; });
            let uhr = 0;
            const spaeter = () => { window.clearTimeout(uhr); uhr = window.setTimeout(() => this._messen(), 150); };
            ['resize', 'astrie-quality-change', 'astrie-orbit', 'astrie-touch', 'astrie-tv-modus'].forEach(typ => window.addEventListener(typ, spaeter));
            ['astrie-animationen', 'astrie-account-changed', 'storage'].forEach(typ => window.addEventListener(typ, () => this.anwenden()));
            window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => this.anwenden());
            window.addEventListener('astrie-ui-ruhe', () => this._kantenSuchen());
            this._binden();
            const start = () => { this.anwenden(); window.setTimeout(() => this._fragen(), 6000); };
            window.RenderKern?.nachStart ? RenderKern.nachStart(start) : start();
        },

        mausAbstand(x, y) { return this.maus ? Math.hypot(this.maus.x - x, this.maus.y - y) : Infinity; }
    };

    window.Saison = {
        el, t, lesen, setzen,
        neu(def) {
            const saison = Object.assign(Object.create(basis), def);
            saison._init();
            return saison;
        }
    };
})();
