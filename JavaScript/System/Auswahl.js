/* Auswahl – jedes <select> in AstrieOS bekommt das neue Aufklapp-Menü (wie Einstellungen → Display, Osd-* in ui/Ui_css/Einstellungen.css).
 *
 * Das echte <select> bleibt unsichtbar im DOM und ist die Quelle der Wahrheit: Apps lesen weiter select.value, hören auf
 * „change“ und füllen Optionen wie bisher. Daneben sitzt ein Knopf (.Aw-knopf, bekommt die Klassen des <select> mit),
 * die Liste wird beim Öffnen in eine Ebene direkt unter <body> gelegt – so schneidet kein Fenster sie ab.
 *  - Desktop: klappt unter oder über dem Knopf auf, je nachdem wo Platz ist, scrollt wenn sie zu lang ist.
 *  - Schmal/Handy: genauso am Knopf (früher ein Blatt von unten – das wurde zu hoch), Zeilen etwas größer für den Finger.
 *  - Tastatur: Pfeile, Pos1/Ende, Anfangsbuchstaben, Enter/Leertaste, Escape/Tab.
 * Farben kommen aus --osd-* (Desktop: dunkles Glas, Touch: Touch-Farben --tm-… und --ts-…), die Ebene übernimmt sie vom Knopf.
 * Ausnahme: <select multiple>, <select size="…">, oder data-aw="aus". */
(() => {
    if (window.Auswahl) return;
    const SCHMAL = window.matchMedia('(max-width: 760px)');
    const PFEIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    const HAKEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const VARS = ['--osd-a', '--osd-ona', '--osd-t', '--osd-t2', '--osd-f1', '--osd-f2', '--osd-f3', '--osd-r', '--osd-wahl', '--osd-onwahl',
        '--osd-menue', '--osd-menue-rand', '--osd-menue-schatten', '--osd-schleier', '--osd-unten'];
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play?.(name); };
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const sauber = text => String(text || '').replace(/\s+/g, ' ').trim().replace(/:$/, '').trim();

    const daten = new WeakMap(); // select → { huelle, knopf, wert, auffrischen }
    const A = {
        offen: null, // { select, ebene, liste, fokus }

        verbessern(select) {
            if (!(select instanceof HTMLSelectElement) || select.multiple || select.size > 1 || select.dataset.aw === 'aus') return;
            if (daten.has(select)) return;
            // Kopie eines schon verbesserten <select> (cloneNode): alten, toten Knopf weg und neu bauen
            if (select.classList.contains('Aw-quelle') && select.nextElementSibling?.classList.contains('Aw')) select.nextElementSibling.remove();

            const huelle = el('span', 'Osd-dd Osd-dd-pille Aw');
            const knopf = el('button', `Osd-pille Aw-knopf ${select.className}`.trim());
            knopf.type = 'button';
            knopf.setAttribute('aria-haspopup', 'listbox');
            knopf.setAttribute('aria-expanded', 'false');
            const wert = el('span', 'Aw-wert');
            const pfeil = el('span', 'Osd-pfeil');
            pfeil.innerHTML = PFEIL;
            knopf.append(wert, pfeil);
            huelle.append(knopf);
            select.classList.add('Aw-quelle');
            select.after(huelle);

            const auffrischen = () => {
                const opt = select.selectedOptions?.[0];
                const text = opt ? (opt.label || opt.textContent).trim() : '';
                if (wert.textContent !== text) wert.textContent = text;
                const titel = this.titel(select);
                knopf.setAttribute('aria-label', titel ? `${titel}: ${text}` : text);
                knopf.disabled = select.disabled;
                huelle.hidden = select.hidden;
                if (this.offen?.select === select) this._zeichnen();
            };
            daten.set(select, { huelle, knopf, wert, auffrischen });

            // Wert auch mitbekommen, wenn eine App select.value = … setzt (ohne Ereignis)
            for (const name of ['value', 'selectedIndex']) {
                const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, name);
                Object.defineProperty(select, name, {
                    configurable: true,
                    get() { return d.get.call(this); },
                    set(v) { d.set.call(this, v); auffrischen(); }
                });
            }
            select.addEventListener('change', auffrischen);
            select.addEventListener('input', auffrischen);
            new MutationObserver(auffrischen).observe(select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'selected', 'label'] });

            knopf.addEventListener('click', event => {
                if (this.offen?.select === select) this.zu();
                else this.auf(select, event.detail === 0);
            });
            knopf.addEventListener('keydown', event => {
                if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && this.offen?.select !== select) {
                    event.preventDefault();
                    this.auf(select, true);
                }
            });
            auffrischen();
        },

        /** Titel fürs Blatt: aria-label, sonst das <label> (ohne den Wert), sonst title. */
        titel(select) {
            if (select.getAttribute('aria-label')) return sauber(select.getAttribute('aria-label'));
            const label = select.closest('label') || (select.id && document.querySelector(`label[for="${CSS.escape(select.id)}"]`));
            if (label) {
                const text = [...label.childNodes].filter(n => n.nodeType === Node.TEXT_NODE || (n.nodeType === 1 && !n.matches('select, .Aw, img'))).map(n => n.textContent).join(' ');
                if (sauber(text)) return sauber(text);
            }
            return sauber(select.title);
        },

        auf(select, perTastatur = false) {
            this.zu();
            const info = daten.get(select);
            if (!info || select.disabled) return;
            const ebene = el('div', 'Aw-ebene');
            const schleier = el('div', 'Aw-schleier');
            const liste = el('div', 'Osd-liste Aw-liste');
            liste.setAttribute('role', 'listbox');
            liste.setAttribute('aria-label', this.titel(select));
            ebene.append(schleier, liste);
            // Farben und Schrift vom Knopf übernehmen (Einstellungen, Touch-Design, Sticker …)
            const stil = getComputedStyle(info.huelle);
            VARS.forEach(name => { const v = stil.getPropertyValue(name); if (v) ebene.style.setProperty(name, v); });
            ebene.style.fontFamily = stil.fontFamily;
            schleier.addEventListener('click', () => this.zu(true));
            document.body.append(ebene);

            this.offen = { select, ebene, liste, knopf: info.knopf };
            info.knopf.setAttribute('aria-expanded', 'true');
            info.knopf.classList.add('offen');
            info.huelle.classList.add('offen');
            this._zeichnen();
            this._platzieren();
            liste.addEventListener('keydown', event => this._taste(event));
            ton('menu-open');

            const ziel = liste.querySelector('[aria-selected="true"]') || liste.querySelector('[role="option"]:not(:disabled)');
            if (ziel) liste.scrollTop = Math.max(0, ziel.offsetTop - (liste.clientHeight - ziel.offsetHeight) / 2);
            if (perTastatur) ziel?.focus({ preventScroll: true });

            // Schließen: daneben tippen, scrollen (nicht in der Liste), Größe ändern, Escape, Knopf verschwindet
            const weg = event => {
                if (!liste.contains(event.target) && !info.knopf.contains(event.target)) this.zu();
            };
            const scroll = event => { if (!liste.contains(event.target)) this.zu(); };
            const esc = event => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopImmediatePropagation();
                this.zu(true);
            };
            const groesse = () => this.zu();
            const waechter = window.setInterval(() => { if (!info.knopf.isConnected || info.huelle.hidden) this.zu(); }, 400);
            document.addEventListener('pointerdown', weg, true);
            window.addEventListener('scroll', scroll, true);
            window.addEventListener('keydown', esc, true);
            window.addEventListener('resize', groesse);
            this.offen.aufraeumen = () => {
                document.removeEventListener('pointerdown', weg, true);
                window.removeEventListener('scroll', scroll, true);
                window.removeEventListener('keydown', esc, true);
                window.removeEventListener('resize', groesse);
                window.clearInterval(waechter);
            };
        },

        zu(fokusZurueck = false) {
            const o = this.offen;
            if (!o) return;
            this.offen = null;
            o.aufraeumen?.();
            o.ebene.remove();
            const info = daten.get(o.select);
            if (info) {
                info.knopf.setAttribute('aria-expanded', 'false');
                info.knopf.classList.remove('offen');
                info.huelle.classList.remove('offen');
                if (fokusZurueck || o.ebene.contains(document.activeElement) || !document.activeElement || document.activeElement === document.body) info.knopf.focus({ preventScroll: true });
            }
            ton('menu-close');
        },

        waehlen(select, index) {
            if (select.selectedIndex !== index) {
                select.selectedIndex = index;
                select.dispatchEvent(new Event('input', { bubbles: true }));
                select.dispatchEvent(new Event('change', { bubbles: true }));
            }
            this.zu(true);
        },

        _zeichnen() {
            const o = this.offen;
            if (!o) return;
            const { select, liste } = o;
            const fokusIndex = document.activeElement?.closest?.('.Aw-liste') === liste ? document.activeElement.dataset.index : null;
            const kopf = el('div', 'Osd-liste-kopf', this.titel(select));
            kopf.setAttribute('aria-hidden', 'true');
            const teile = [kopf];
            let gruppe = null;
            [...select.options].forEach((option, index) => {
                if (option.hidden) return;
                const og = option.parentElement?.tagName === 'OPTGROUP' ? option.parentElement : null;
                if (og && og !== gruppe) teile.push(el('div', 'Aw-gruppe', og.label));
                gruppe = og;
                const an = index === select.selectedIndex;
                const knopf = el('button', 'Osd-opt');
                knopf.type = 'button';
                knopf.dataset.index = String(index);
                knopf.setAttribute('role', 'option');
                knopf.setAttribute('aria-selected', String(an));
                knopf.disabled = option.disabled || Boolean(og?.disabled);
                const text = el('span', 'Osd-opt-text');
                text.append(el('b', '', (option.label || option.textContent).trim()));
                const info = option.dataset.info || option.title;
                if (info) text.append(el('small', '', info));
                knopf.append(text);
                if (an) { const h = el('span', 'Osd-haken'); h.innerHTML = HAKEN; knopf.append(h); }
                knopf.addEventListener('click', () => this.waehlen(select, index));
                teile.push(knopf);
            });
            liste.replaceChildren(...teile);
            if (fokusIndex != null) liste.querySelector(`[data-index="${fokusIndex}"]`)?.focus({ preventScroll: true });
        },

        _platzieren() {
            const o = this.offen;
            if (!o) return;
            const { liste, knopf } = o;
            o.ebene.classList.toggle('schmal', SCHMAL.matches);
            const k = knopf.getBoundingClientRect();
            const breite = Math.min(window.innerWidth - 16, Math.max(k.width, 260));
            // rechte Hälfte: an der rechten Knopfkante ausrichten (wie im Mockup), sonst an der linken
            const wunsch = k.left + k.width / 2 > window.innerWidth / 2 ? k.right - breite : k.left;
            const links = Math.max(8, Math.min(wunsch, window.innerWidth - breite - 8));
            const unten = window.innerHeight - k.bottom - 14;
            const oben = k.top - 14;
            const hoehe = liste.scrollHeight;
            const nachOben = unten < Math.min(hoehe, 240) && oben > unten;
            liste.classList.toggle('nach-oben', nachOben);
            Object.assign(liste.style, {
                left: `${Math.round(links)}px`,
                width: `${Math.round(breite)}px`,
                top: nachOben ? 'auto' : `${Math.round(k.bottom + 6)}px`,
                bottom: nachOben ? `${Math.round(window.innerHeight - k.top + 6)}px` : 'auto',
                maxHeight: `${Math.max(140, Math.min(SCHMAL.matches ? Math.round(window.innerHeight * 0.5) : 420, Math.round(nachOben ? oben : unten)))}px`
            });
        },

        _suche: '',
        _sucheZeit: 0,
        _taste(event) {
            const o = this.offen;
            if (!o) return;
            const opts = [...o.liste.querySelectorAll('[role="option"]:not(:disabled)')];
            const i = opts.indexOf(document.activeElement);
            const schritt = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (schritt) {
                event.preventDefault();
                opts[i < 0 ? 0 : Math.max(0, Math.min(opts.length - 1, i + schritt))]?.focus();
            } else if (event.key === 'Home' || event.key === 'End') {
                event.preventDefault();
                opts[event.key === 'Home' ? 0 : opts.length - 1]?.focus();
            } else if (event.key === 'Tab') {
                this.zu(true);
            } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
                // Schnellsuche: Anfangsbuchstaben tippen springt zur passenden Option
                const jetzt = Date.now();
                this._suche = (jetzt - this._sucheZeit < 700 ? this._suche : '') + event.key.toLowerCase();
                this._sucheZeit = jetzt;
                const name = b => (b.querySelector('b')?.textContent || '').toLowerCase();
                const ab = this._suche.length === 1 ? i + 1 : Math.max(0, i);
                const treffer = [...opts.slice(ab), ...opts.slice(0, ab)].find(b => name(b).startsWith(this._suche));
                if (treffer) { event.preventDefault(); treffer.focus(); }
            }
        },

        /** Alle <select> in einem Teilbaum verbessern (läuft automatisch für neue Elemente). */
        alle(wurzel = document) {
            if (wurzel.nodeType !== 1 && wurzel.nodeType !== 9) return;
            if (wurzel.tagName === 'SELECT') this.verbessern(wurzel);
            else wurzel.querySelectorAll?.('select').forEach(s => this.verbessern(s));
        }
    };

    window.Auswahl = A;
    SCHMAL.addEventListener?.('change', () => A.zu());
    const start = () => {
        A.alle(document);
        new MutationObserver(eintraege => {
            for (const e of eintraege) for (const n of e.addedNodes) if (n.nodeType === 1 && (n.tagName === 'SELECT' || n.firstElementChild)) A.alle(n);
        }).observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
