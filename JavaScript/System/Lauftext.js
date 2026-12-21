/* Lauftext: Zu lange einzeilige Titel laufen langsam hin und her (wie der Mediaplayer-Titel),
 * statt mit „…“ abgeschnitten zu werden.
 *
 * Regeln unten in REGELN: Selektor → Modus
 *   'immer'  läuft dauernd (Jetzt läuft, Gerade aktiv, Fenster-Player …)
 *   'hover'  läuft nur, solange der Zeiger auf dem Bereich (Zeile, Karte, Tab) ist –
 *            in Listen mit vielen Einträgen wäre dauerndes Laufen zu unruhig.
 * Eigene Elemente: data-lauftext="immer" | "hover" (optional data-lauftext-bereich="<Selektor>").
 *
 * Neue oder geänderte Texte werden automatisch erkannt (MutationObserver), Größenänderungen
 * per ResizeObserver. Nur überlaufende Texte werden angefasst: Dann kommt der Text in ein
 * inneres <span>, das per CSS-Animation wandert. Passt er wieder, wird das rückgängig gemacht.
 * Bei „weniger Bewegung“ bleibt alles beim normalen Abschneiden mit „…“. */
(() => {
    const REGELN = [
        // dauernd
        { sel: '.Bn-karte[data-typ="musik"] .Bn-titel, .Bn-karte[data-typ="musik"] .Bn-text', modus: 'immer' },
        { sel: '.Bn-aktiv-titel, .Bn-aktiv-detail', modus: 'immer' },
        { sel: '.Fp-title, .Fp-top-title', modus: 'immer' },
        { sel: '.Mediaplayer-btn[aria-current="true"] .Mediaplayer-btn-title', modus: 'immer' },
        { sel: '.Fensterleiste-preview-title', modus: 'immer' },
        // Nutzernamen: Topbar, Sperrbildschirm, aktives Konto, Konto-Wechsel, Erfolge-Profil
        { sel: '.Nutzerui > p, .Gretter-btn > p, .Placeholder-user-btn.aktiv > p, .Account-switch-copy strong, .Achievement-profile-identity h1', modus: 'immer' },
        // osu! Beatmaps: lange Titel, Künstler und Mapper laufen von selbst (auch am Handy ohne Zeiger)
        { sel: '.Osu-titel, .Osu-kuenstler, .Osu-mapper, .Osu-zeile-titel, .Osu-zeile-unter, .Osu-mini-titel, .Osu-mini-unter, .Osu-dl-titel, .Osu-diff-name strong', modus: 'immer' },
        { sel: '[data-lauftext="immer"]', modus: 'immer' },
        // beim Drüberfahren
        { sel: '.Gretter-dropdown-btn > span', modus: 'hover', bereich: '.Gretter-dropdown-btn' },
        { sel: '.Placeholder-user-btn > p', modus: 'hover', bereich: '.Placeholder-user-btn' },
        { sel: '.Mediaplayer-btn-title, .Mediaplayer-btn-artour', modus: 'hover', bereich: '.Mediaplayer-btn' },

        { sel: '.Br-zeile-titel, .Br-zeile-unter', modus: 'hover', bereich: '.Br-zeile' },
        { sel: '.Br-tab-titel', modus: 'hover', bereich: '.Br-tab' },
        { sel: '.Br-kachel-titel', modus: 'hover', bereich: '.Br-kachel' },
        { sel: '.Datein-item-name', modus: 'hover', bereich: '.Datein-row' },
        { sel: '.Modl-info strong', modus: 'hover', bereich: '.Modl-zeile' },
        { sel: '.Window-title-bold', modus: 'hover', bereich: '.Window-header' },
        { sel: '[data-lauftext="hover"]', modus: 'hover', bereich: '[data-lauftext-bereich]' }
    ];
    const ALLE = REGELN.map(r => r.sel).join(', ');
    const TEMPO = 32; // px pro Sekunde

    const Lauftext = {
        beobachtet: new WeakSet(),
        wartend: new Set(),
        geplant: false,
        resize: null,

        reduziert() {
            return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        },

        start() {
            if (this.gestartet || !document.body) return;
            this.gestartet = true;
            this.resize = typeof ResizeObserver === 'function'
                ? new ResizeObserver(eintraege => eintraege.forEach(e => this.vormerken(e.target)))
                : null;
            new MutationObserver(aenderungen => {
                for (const a of aenderungen) {
                    const ziel = a.target.nodeType === Node.ELEMENT_NODE ? a.target : a.target.parentElement;
                    // Text eines beobachteten Elements geändert (auch im inneren <span>)
                    const treffer = ziel?.closest?.(ALLE);
                    if (treffer) this.vormerken(treffer);
                    // Attribute wie aria-current/data-typ können die Regel ändern
                    if (a.type === 'attributes' && ziel?.querySelectorAll) ziel.querySelectorAll(ALLE).forEach(el => this.vormerken(el));
                    a.addedNodes?.forEach(knoten => {
                        if (knoten.nodeType !== Node.ELEMENT_NODE) return;
                        if (knoten.matches(ALLE)) this.vormerken(knoten);
                        knoten.querySelectorAll(ALLE).forEach(el => this.vormerken(el));
                    });
                }
            }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-current', 'data-typ', 'data-lauftext'] });
            document.querySelectorAll(ALLE).forEach(el => this.vormerken(el));

            // Hover-Modus: Laufen starten/stoppen, wenn der Zeiger einen Bereich betritt/verlässt.
            document.addEventListener('pointerover', event => this._hover(event, true), { passive: true });
            document.addEventListener('pointerout', event => this._hover(event, false), { passive: true });
            document.addEventListener('focusin', event => this._hover(event, true));
            document.addEventListener('focusout', event => this._hover(event, false));
            window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => {
                document.querySelectorAll(ALLE).forEach(el => this.vormerken(el));
            });
        },

        /** Element (oder alle passenden darin) neu prüfen – gebündelt, gleich nach dem nächsten Bild. Vorher würde das Messen eine App beim Öffnen aufhalten. */
        vormerken(el) {
            if (!el?.isConnected) return;
            // Hover-Texte erst messen, wenn der Zeiger kommt (_hover). Vorab kostet das in langen Listen jede Zeile ein
            // Layout: Ein Ordner mit 500 Dateien brauchte am Handy dafür rund 250 ms. Läuft er schon, neu messen.
            if (!el.classList.contains('is-lauftext') && this.regel(el)?.modus === 'hover') return;
            this.wartend.add(el);
            if (this.geplant) return;
            this.geplant = true;
            requestAnimationFrame(() => window.setTimeout(() => {
                this.geplant = false;
                const liste = [...this.wartend];
                this.wartend.clear();
                // Erst alle messen, dann ändern: Abwechselnd rechnet der Browser nach jedem Text alles neu.
                liste.map(element => [element, this.messen(element)]).forEach(([element, weite]) => this.pruefen(element, weite));
            }, 0));
        },

        regel(el) {
            return REGELN.find(r => el.matches(r.sel));
        },

        /** Wie viel passt nicht hinein? null = gerade versteckt */
        messen(el) {
            if (!el.isConnected || !this.regel(el)) return null;
            const sichtbar = el.clientWidth;
            return sichtbar ? (this._innen(el) || el).scrollWidth - sichtbar : null;
        },
        _innen: el => el.firstElementChild?.classList.contains('Lauftext-innen') && el.childNodes.length === 1 ? el.firstElementChild : null,

        pruefen(el, weite = this.messen(el)) {
            if (!el.isConnected) return;
            const regel = this.regel(el);
            if (!regel) return this._auspacken(el);
            if (this.resize && !this.beobachtet.has(el)) {
                this.beobachtet.add(el);
                this.resize.observe(el);
            }
            const innen = this._innen(el);
            if (weite === null) return; // versteckt – ResizeObserver meldet sich, sobald es sichtbar wird
            if (weite <= 3 || this.reduziert()) return this._auspacken(el);

            let span = innen;
            if (!span) {
                // Text in ein inneres <span> packen (nur jetzt, wo er wirklich überläuft).
                if (el.querySelector('.Lauftext-innen')) this._auspacken(el);
                span = document.createElement('span');
                span.className = 'Lauftext-innen';
                span.append(...el.childNodes);
                el.append(span);
            }
            el.classList.add('is-lauftext');
            el.classList.toggle('lauftext-hover', regel.modus === 'hover');
            el.style.setProperty('--lauf-weite', `${Math.ceil(weite + 6)}px`);
            el.style.setProperty('--lauf-dauer', `${Math.max(3, (weite + 6) / TEMPO + 1.6).toFixed(1)}s`);
        },

        _auspacken(el) {
            if (!el.classList.contains('is-lauftext') && !el.querySelector(':scope > .Lauftext-innen')) return;
            const span = el.querySelector(':scope > .Lauftext-innen');
            if (span) span.replaceWith(...span.childNodes);
            el.classList.remove('is-lauftext', 'lauftext-hover', 'is-laufend');
            el.style.removeProperty('--lauf-weite');
            el.style.removeProperty('--lauf-dauer');
        },

        _hover(event, an) {
            const start = event.target?.closest?.('*');
            if (!start) return;
            // Bereich verlassen, aber noch darin (Wechsel zwischen Kindern) → nichts tun.
            if (!an && event.relatedTarget && start.closest(this._bereichSelektor())?.contains(event.relatedTarget)) return;
            const bereich = start.closest(this._bereichSelektor()) || (start.matches('.lauftext-hover') ? start.parentElement : null);
            if (!bereich) return;
            // Jetzt erst messen, ob die Texte darin überhaupt zu lang sind (siehe vormerken)
            if (an) [bereich, ...bereich.querySelectorAll(ALLE)].forEach(el => { if (el.matches(ALLE) && this.regel(el)?.modus === 'hover') this.pruefen(el); });
            bereich.querySelectorAll('.is-lauftext.lauftext-hover').forEach(el => el.classList.toggle('is-laufend', an));
            if (bereich.matches('.is-lauftext.lauftext-hover')) bereich.classList.toggle('is-laufend', an);
        },

        _bereichSelektor() {
            return this._bereich ||= [...new Set(REGELN.filter(r => r.modus === 'hover').map(r => r.bereich || '[data-lauftext-bereich]'))].join(', ');
        }
    };

    window.Lauftext = Lauftext;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Lauftext.start(), { once: true });
    else Lauftext.start();
})();
