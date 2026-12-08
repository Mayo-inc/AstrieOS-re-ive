/* Orbit – Gretter (Sperrbildschirm) im Orbit-Stil.
 *
 * Ist im Gretter „Orbit [in-dev]“ als Desktop-Manager gewählt (oder war es beim letzten Mal),
 * kreisen die Konten als Planeten um einen leuchtenden Kern. Das gewählte Konto steht groß vorne,
 * darunter Name und Passwortfeld. Klick auf einen Planeten oder ←/→ wechselt das Konto,
 * Klick auf den Kern startet die Sitzung. Der klassische Gretter bleibt für „Re-ive!“ unverändert.
 * Das Passwortfeld ist dasselbe Formular wie im klassischen Gretter (wird nur umgehängt). */
(() => {
    if (typeof GretterManager === 'undefined') return;
    const G = GretterManager;
    const STANDARD_BILD = '/Res/Bild/Logo/AddText_07-03-07.27.32.png';
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const reduziert = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const OrbitGretter = {
        og: null,
        planeten: new Map(), // Konto-ID → Element
        drehung: 0,          // aktueller Versatz (Grad), gleitet zur Zielstellung
        laeuft: false,

        istOrbit() {
            return G.selectedDesktop === 'orbit';
        },

        anwenden() {
            const root = G.root;
            if (!root) return;
            const an = this.istOrbit();
            if (an && !this.og) this.bauen(root);
            root.classList.toggle('orbit-gretter', an);
            const form = root.querySelector('[data-gretter-login-form]');
            if (form && this.og) {
                if (an && form.parentElement !== this.ogLogin) this.ogLogin.append(form);
                if (!an && form.parentElement === this.ogLogin) root.querySelector('.Gretter-dropdown')?.before(form);
            }
            if (an) {
                this.rendern();
                this.starten();
            } else {
                const input = root.querySelector('.Input-passwort');
                if (input) input.placeholder = 'Passwort eingeben';
            }
        },

        bauen(root) {
            const og = el('div', 'Og');
            const uhr = el('div', 'Og-uhr');
            this.ogZeit = el('b');
            this.ogDatum = el('span');
            uhr.append(this.ogZeit, this.ogDatum);

            const system = el('div', 'Og-system');
            const kern = el('button', 'Og-kern');
            kern.type = 'button';
            kern.setAttribute('aria-label', 'Sitzung starten');
            kern.title = 'Starten!?!?!';
            kern.addEventListener('click', () => root.querySelector('[data-gretter-login-form]')?.requestSubmit());
            this.ogPlaneten = el('div', 'Og-planeten');
            this.ogPlaneten.setAttribute('role', 'listbox');
            this.ogPlaneten.setAttribute('aria-label', 'Konten');
            system.append(el('div', 'Og-bahn b2'), el('div', 'Og-bahn'), kern, this.ogPlaneten);

            this.ogLogin = el('div', 'Og-login');
            this.ogName = el('div', 'Og-name');
            this.ogLogin.append(this.ogName);

            const links = el('div', 'Og-ecke links');
            this.ogDesktop = el('button', 'Og-chip');
            this.ogDesktop.type = 'button';
            this.ogDesktop.addEventListener('click', () => {
                G.waehleDesktop(this.istOrbit() ? 're-ive' : 'orbit');
            });
            links.append(this.ogDesktop);
            const rechts = el('div', 'Og-ecke rechts');
            this.ogMeldungen = el('span', 'Og-chip');
            rechts.append(this.ogMeldungen);
            const hinweis = el('div', 'Og-hinweis', 'Konten kreisen um den Kern · ← → oder Klick zum Wechseln');

            og.append(uhr, system, this.ogLogin, links, rechts, hinweis);
            root.querySelector('.Gretter-content')?.append(og);
            this.og = og;

            document.addEventListener('keydown', event => {
                if (!this.sichtbar() || event.defaultPrevented) return;
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                const input = root.querySelector('.Input-passwort');
                if (event.target === input && input.value) return;
                event.preventDefault();
                this.wechseln(event.key === 'ArrowRight' ? 1 : -1);
            });
        },

        sichtbar() {
            const root = G.root;
            return Boolean(this.og && this.istOrbit() && root?.isConnected && !root.classList.contains('fertig'));
        },

        konten() {
            return typeof Nutzerspeicher !== 'undefined' ? Nutzerspeicher.getAlleKonten() : [];
        },

        wechseln(schritt) {
            const konten = this.konten();
            if (konten.length < 2) return;
            const i = konten.findIndex(k => k.id === G.selectedAccountId);
            this.waehlen(konten[(i + schritt + konten.length) % konten.length].id);
        },

        waehlen(id) {
            if (id === G.selectedAccountId) return;
            G.selectedAccountId = id;
            const root = G.root;
            const fehler = root.querySelector('[data-gretter-error]');
            if (fehler) fehler.textContent = '';
            const input = root.querySelector('.Input-passwort');
            if (input) input.value = '';
            if (typeof Sound !== 'undefined') Sound.play('default-select');
            G.renderAccounts();
            input?.focus({ preventScroll: true });
        },

        rendern() {
            if (!this.og) return;
            const konten = this.konten();
            const aktivId = typeof Nutzerspeicher !== 'undefined' ? Nutzerspeicher.getAktiveKontoId() : null;
            const gewaehlt = konten.find(k => k.id === G.selectedAccountId) || konten[0];

            // Planeten anlegen / entfernen
            const ids = new Set(konten.map(k => k.id));
            this.planeten.forEach((knopf, id) => { if (!ids.has(id)) { knopf.remove(); this.planeten.delete(id); } });
            konten.forEach(konto => {
                let knopf = this.planeten.get(konto.id);
                if (!knopf) {
                    knopf = el('button', 'Og-planet');
                    knopf.type = 'button';
                    knopf.setAttribute('role', 'option');
                    const av = el('span', 'Og-av');
                    av.append(el('img'));
                    knopf.append(av, el('small'));
                    knopf.addEventListener('click', () => this.waehlen(konto.id));
                    this.ogPlaneten.append(knopf);
                    this.planeten.set(konto.id, knopf);
                }
                const img = knopf.querySelector('img');
                const bild = konto.profilbildUrl || STANDARD_BILD;
                if (img.getAttribute('src') !== bild) img.src = bild;
                img.alt = '';
                img.onerror = () => { img.onerror = null; img.src = STANDARD_BILD; };
                knopf.querySelector('small').textContent = konto.username || 'Gast!';
                const an = konto.id === gewaehlt?.id;
                knopf.classList.toggle('an', an);
                knopf.setAttribute('aria-selected', String(an));
                knopf.setAttribute('aria-label', `${konto.username || 'Gast!'}${an ? ' (gewählt)' : ''}`);
            });

            // Name + Zeile darunter
            this.ogName.replaceChildren();
            const name = el('b', '', gewaehlt?.username || 'Gast!');
            name.dataset.lauftext = 'immer';
            const status = typeof UserStatus !== 'undefined' ? UserStatus.snapshot?.() : null;
            const teile = [
                gewaehlt?.passwordHash ? 'Mit Passwort' : 'Ohne Passwort – einfach starten',
                gewaehlt?.id === aktivId ? 'zuletzt aktiv' : '',
                status ? `${status.unlockedCount} von ${status.totalCount} Erfolgen` : ''
            ].filter(Boolean);
            this.ogName.append(name, el('span', '', teile.join(' · ')));
            const input = G.root.querySelector('.Input-passwort');
            if (input) input.placeholder = gewaehlt?.passwordHash ? 'Passwort eingeben' : 'Kein Passwort nötig';

            this.ogDesktop.textContent = `Desktop: ${this.istOrbit() ? 'Orbit [in-dev]' : 'Re-ive!'} – wechseln`;
            const ungelesen = window.Benachrichtigungen?.ungelesen?.() || 0;
            this.ogMeldungen.hidden = !ungelesen;
            this.ogMeldungen.textContent = ungelesen === 1 ? '1 neue Benachrichtigung' : `${ungelesen} neue Benachrichtigungen`;
        },

        /** Planeten-Bewegung: gewähltes Konto gleitet nach vorne, alle schweben leicht. */
        starten() {
            if (this.laeuft) return;
            this.laeuft = true;
            const schritt = zeitpunkt => {
                if (!this.sichtbar()) { this.laeuft = false; return; }
                this.uhr();
                this.stellen(zeitpunkt / 1000);
                requestAnimationFrame(schritt);
            };
            requestAnimationFrame(schritt);
        },

        uhr() {
            const jetzt = new Date();
            const sek = jetzt.getSeconds();
            if (sek === this._sek) return;
            this._sek = sek;
            this.ogZeit.textContent = jetzt.toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' });
            this.ogDatum.textContent = jetzt.toLocaleDateString((window.Sprache?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
            if (sek % 5 === 0) this.rendern();
        },

        stellen(t) {
            const konten = this.konten();
            const n = konten.length;
            if (!n) return;
            const s = Math.max(0, konten.findIndex(k => k.id === G.selectedAccountId));
            const schritt = 360 / n;
            // Ziel: gewähltes Konto unten (90°). Weich dorthin gleiten (kürzester Weg).
            const ziel = -s * schritt;
            let diff = ((ziel - this.drehung) % 360 + 540) % 360 - 180;
            this.drehung += reduziert() ? diff : diff * 0.12;
            const box = this.ogPlaneten.getBoundingClientRect();
            const rx = box.width / 2;
            const ry = box.height / 2;
            konten.forEach((konto, i) => {
                const knopf = this.planeten.get(konto.id);
                if (!knopf) return;
                const schweben = reduziert() ? 0 : Math.sin(t * 0.35 + i * 1.7) * 5;
                const winkel = ((90 + i * schritt + this.drehung + (i === s ? 0 : schweben)) * Math.PI) / 180;
                const x = rx + Math.cos(winkel) * rx;
                const y = ry + Math.sin(winkel) * ry;
                const vorne = (Math.sin(winkel) + 1) / 2; // 0 hinten … 1 vorne
                knopf.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${(0.72 + vorne * 0.34).toFixed(3)})`;
                knopf.style.zIndex = String(vorne > 0.5 ? 3 : 1);
                knopf.style.opacity = String((0.45 + vorne * 0.55).toFixed(2));
            });
        }
    };

    // In den Gretter einhängen
    const renderAccounts = G.renderAccounts;
    G.renderAccounts = function () {
        renderAccounts.call(this);
        if (OrbitGretter.istOrbit()) OrbitGretter.rendern();
    };
    const waehleDesktop = G.waehleDesktop;
    G.waehleDesktop = function (id) {
        waehleDesktop.call(this, id);
        OrbitGretter.anwenden();
    };
    window.OrbitGretter = OrbitGretter;
})();
