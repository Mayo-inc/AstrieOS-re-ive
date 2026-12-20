/* Taskleiste, zweiter Teil – alles, was in jedem neuen Stil gleich funktioniert:
 *  - Animation   sanft · federnd · lupe · welle · aus (Einstellung „taskleistenAnimation“, html[data-tl-anim]).
 *                „Animationen: Ruhig“ und „Bewegung reduzieren“ gewinnen immer.
 *  - Ausblenden  aus · maximiert · immer („taskleistenAblauf“); der Bildschirmrand holt die Leiste zurück
 *  - Apps        anheften, lösen, per Ziehen sortieren („taskleisteApps“: Fenster-IDs in Reihenfolge)
 *  - Rechtsklick-Menü, Kalender an der Uhr, Tooltips, Lautstärke mit dem Mausrad, Strg + Alt + 1–9
 * Aussehen: ui/Ui_css/Taskleiste.css (Abschnitte 8 und 9). */
Object.assign(Taskleiste, {
    ANIMATIONEN: { sanft: 'Sanft', federnd: 'Federnd', lupe: 'Lupe', welle: 'Welle', aus: 'Aus' },
    ABLAUF: { aus: 'Nie', maximiert: 'Bei maximiertem Fenster', immer: 'Immer' },
    WAHL: {
        animation: { key: 'taskleistenAnimation', standard: 'federnd', span: 'Taskleisten-animation', namen: 'ANIMATIONEN' },
        ablauf: { key: 'taskleistenAblauf', standard: 'aus', span: 'Taskleisten-ablauf', namen: 'ABLAUF' }
    },
    STANDARD_APPS: ['einstellungen', 'datein', 'browser', 'musik', 'mod-bibliothek', 'mod-loader'],
    // Menü-ID → Fenster-ID, wo sie sich unterscheiden
    FENSTER_ID: { mediaplayer: 'musik', modbibliothek: 'mod-bibliothek', modloader: 'mod-loader', erfolge: 'erfolgen' },

    pop: null,
    _popAnker: null,
    _tipp: null,
    _weg: false,
    _wegUhr: 0,
    _zug: null,
    _klickSchlucken: false,

    // ------------------------------------------------------------------ Einstellungen

    wahl(art) {
        const w = this.WAHL[art];
        const wert = window.Nutzerspeicher?.getSetting?.(w.key, w.standard);
        return Object.hasOwn(this[w.namen], wert) ? wert : w.standard;
    },

    wahlSetzen(art, wert) {
        const w = this.WAHL[art];
        if (!Object.hasOwn(this[w.namen], wert)) return;
        window.Nutzerspeicher?.setSetting?.(w.key, wert);
        this._extrasAnwenden();
    },

    _extrasAnwenden() {
        document.documentElement.dataset.tlAnim = this.wahl('animation');
        Object.entries(this.WAHL).forEach(([art, w]) => {
            const span = document.getElementById(w.span);
            const name = this[w.namen][this.wahl(art)];
            if (span && span.textContent !== name) span.textContent = name;
        });
        this._lupeAus();
        this._platz();
        this._ablaufPruefen();
    },

    _extrasBinden() {
        Object.entries(this.WAHL).forEach(([art, w]) => {
            const knopf = document.getElementById(w.span)?.closest('button');
            if (!knopf || knopf.dataset.tlBinden) return;
            knopf.dataset.tlBinden = '1';
            knopf.addEventListener('click', () => {
                const werte = Object.keys(this[w.namen]);
                this.wahlSetzen(art, werte[(werte.indexOf(this.wahl(art)) + 1) % werte.length]);
                this._ton('default-select');
            });
        });
        this._extrasAnwenden();
    },

    bewegt() { return this.wahl('animation') !== 'aus' && !window.Animationen?.ruhig?.(); },

    // ------------------------------------------------------------------ Anheften und sortieren

    _alleApps() {
        return (window.Menue?.apps?.() || []).map(app => ({ id: this.FENSTER_ID[app.id] || app.id, name: app.name, icon: app.icon, los: app.los }));
    },

    angeheftet() {
        const liste = window.Nutzerspeicher?.getSetting?.('taskleisteApps', null);
        return Array.isArray(liste) ? [...new Set(liste.filter(id => typeof id === 'string'))] : this.STANDARD_APPS;
    },

    fest() {
        const alle = this._alleApps();
        return this.angeheftet().map(id => alle.find(app => app.id === id)).filter(Boolean);
    },

    anheftbar(id) { return this._alleApps().some(app => app.id === id); },

    anheften(id, an = !this.angeheftet().includes(id)) {
        const rest = this.angeheftet().filter(x => x !== id);
        this._appsSpeichern(an && this.anheftbar(id) ? [...rest, id] : rest);
    },

    _appsSpeichern(liste) {
        window.Nutzerspeicher?.setSetting?.('taskleisteApps', liste);
        // „Lose“ Knöpfe haben keinen Startbefehl: neu bauen
        this.items.forEach(knopf => knopf.remove());
        this.items.clear();
        this.zeichnen();
    },

    _ziehenBinden(nav) {
        nav.addEventListener('pointerdown', event => {
            const knopf = event.target.closest('.Tl-app');
            this._klickSchlucken = false;
            if (event.button !== 0 || !knopf || !this.angeheftet().includes(knopf.dataset.windowId)) return;
            this._zug = { knopf, zeiger: event.pointerId, x: event.clientX, y: event.clientY, los: false };
        });
        nav.addEventListener('pointermove', event => {
            const zug = this._zug;
            if (!zug || event.pointerId !== zug.zeiger) return;
            const senkrecht = this._aktuell === 'schiene';
            const ort = senkrecht ? event.clientY : event.clientX;
            let weg = ort - (senkrecht ? zug.y : zug.x);
            if (!zug.los) {
                if (Math.abs(weg) < 8) return;
                zug.los = true;
                nav.setPointerCapture(zug.zeiger);
                zug.knopf.classList.add('wird-gezogen');
                this._lupeAus();
                this._tippAus();
                window.Fensterleiste?.hidePreview?.(true);
            }
            // Über die Mitte des Nachbarn: Plätze tauschen
            const [start, laenge] = senkrecht ? ['offsetTop', 'offsetHeight'] : ['offsetLeft', 'offsetWidth'];
            const nachbar = weg > 0 ? zug.knopf.nextElementSibling : zug.knopf.previousElementSibling;
            if (nachbar && this.angeheftet().includes(nachbar.dataset.windowId) && Math.abs(weg) > nachbar[laenge] * 0.6) {
                const vorher = zug.knopf[start];
                if (weg > 0) nachbar.after(zug.knopf); else nachbar.before(zug.knopf);
                const sprung = zug.knopf[start] - vorher;
                if (senkrecht) zug.y += sprung; else zug.x += sprung;
                weg -= sprung;
            }
            zug.knopf.style.transform = senkrecht ? `translateY(${weg}px)` : `translateX(${weg}px)`;
        });
        const ende = () => {
            const zug = this._zug;
            this._zug = null;
            if (!zug?.los) return;
            this._klickSchlucken = true;        // das Loslassen ist kein Klick
            window.setTimeout(() => { this._klickSchlucken = false; }, 0);
            zug.knopf.classList.remove('wird-gezogen');
            zug.knopf.style.transform = '';
            const fest = this.angeheftet();
            const neu = [...nav.children].map(k => k.dataset.windowId).filter(id => fest.includes(id));
            window.Nutzerspeicher?.setSetting?.('taskleisteApps', [...neu, ...fest.filter(id => !neu.includes(id))]);
            this.zeichnen();
        };
        nav.addEventListener('pointerup', ende);
        nav.addEventListener('pointercancel', ende);
        nav.addEventListener('click', event => {
            if (!this._klickSchlucken) return;
            event.preventDefault();
            event.stopPropagation();
        }, true);
        nav.addEventListener('dragstart', event => event.preventDefault());
        // Pfeiltasten wandern durch die Apps
        nav.addEventListener('keydown', event => {
            const schritt = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
            if (!schritt) return;
            const alle = [...nav.children];
            const ziel = alle[alle.indexOf(document.activeElement) + schritt];
            if (ziel) { event.preventDefault(); ziel.focus(); }
        });
        this._lupeBinden(nav);
    },

    // ------------------------------------------------------------------ Start und Minimieren

    starten(app, knopf) {
        app.los?.();
        if (app.id === 'einstellungen' || !knopf) return;
        // Bis das Fenster da ist, zeigt der Knopf, dass etwas passiert
        knopf.classList.add('startet');
        window.setTimeout(() => knopf.classList.remove('startet'), 4000);
    },

    /** Ein leichter Rahmen fliegt zwischen Fenster und Knopf. Das Fenster selbst wird nicht verzerrt (teuer bei Videos und Canvas). */
    _flug(id, hin) {
        const win = window.WindowManager?.windows?.[id];
        const knopf = this.knopfFuer(id) || window.Expressive?.knopfFuer?.(id);
        if (!win || !knopf || !this.bewegt() || document.hidden) return;
        const b = knopf.getBoundingClientRect();
        const gross = win.state === 'maximized';
        const links = window.WindowManager.reservedLeft || 0;
        const f = gross ? { x: links, y: 0, w: window.innerWidth - links, h: window.innerHeight - (window.WindowManager.reservedBottom || 0) }
            : { x: win.pos.x, y: win.pos.y, w: win.size.w, h: win.size.h + win.headerHeight };
        const geist = this._el('div', 'Tl-geist');
        geist.append(this._icon(win.icon || this.BILD));
        Object.assign(geist.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` });
        document.body.append(geist);
        const klein = `translate(${b.left + b.width / 2 - f.x - f.w / 2}px, ${b.top + b.height / 2 - f.y - f.h / 2}px) scale(${b.width / f.w}, ${b.height / f.h})`;
        const bilder = [{ transform: 'none', opacity: .85 }, { transform: klein, opacity: .15 }];
        const federnd = this.wahl('animation') === 'federnd';
        const flug = geist.animate(hin ? bilder : bilder.reverse(), { duration: 260, easing: hin ? 'cubic-bezier(.5, 0, .8, .4)' : 'cubic-bezier(.2, .8, .3, 1)' });
        flug.finished.catch(() => {}).then(() => {
            geist.remove();
            if (hin && federnd) knopf.animate([{ scale: 1 }, { scale: 1.14 }, { scale: .96 }, { scale: 1 }], { duration: 280 });
        });
    },

    /** Klasse nur für die Dauer einer Animation. */
    _kurz(node, klasse, ms) {
        node.classList.add(klasse);
        window.setTimeout(() => node.classList.remove(klasse), ms);
    },

    /** Uhrzeit; in „Expressive“ rollt jede Ziffer, die sich ändert, einzeln herein. */
    _zeitSetzen(node, text) {
        text = text.replace(/ /g, '\u00a0');           // Leerzeichen zwischen den Ziffern-Kästchen bleiben so stehen
        if (node.textContent === text) return;
        if (this._aktuell !== 'expressive') { node.textContent = text; return; }
        const vorher = node.textContent;
        node.replaceChildren(...[...text].map((z, i) => this._el('span', vorher && vorher[i] !== z ? 'neu' : '', z)));
    },

    _liedWechsel(node, titel) {
        if (this._aktuell !== 'expressive' || !titel || !node.textContent || node.textContent === titel || !this.bewegt()) return;
        node.animate([{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.38, 1.21, .22, 1)' });
    },

    // ------------------------------------------------------------------ Lupe und Welle

    _lupeBinden(nav) {
        let mitten = null;
        let bild = 0;
        nav.addEventListener('pointerenter', () => { mitten = null; });
        nav.addEventListener('scroll', () => { mitten = null; }, { passive: true });
        nav.addEventListener('pointermove', event => {
            if (event.pointerType !== 'mouse' || this._zug?.los || this.wahl('animation') !== 'lupe' || !this.bewegt()) return;
            const senkrecht = this._aktuell === 'schiene';
            const ort = senkrecht ? event.clientY : event.clientX;
            cancelAnimationFrame(bild);
            bild = requestAnimationFrame(() => {
                if (!nav.matches(':hover')) return;
                if (!mitten || mitten.length !== nav.childElementCount) {
                    mitten = [...nav.children].map(k => {
                        const r = k.querySelector('.Tl-ic').getBoundingClientRect();
                        return [k, senkrecht ? r.top + r.height / 2 : r.left + r.width / 2];
                    });
                }
                mitten.forEach(([k, m]) => k.style.setProperty('--lupe', Math.max(0, 1 - Math.abs(ort - m) / 110).toFixed(2)));
            });
        });
        nav.addEventListener('pointerleave', () => { cancelAnimationFrame(bild); this._lupeAus(); });
    },

    _lupeAus() { this.items.forEach(k => k.style.removeProperty('--lupe')); },

    _tropfen(event) {
        const k = event.target.closest?.('.Tl-k');
        if (!k || event.button !== 0 || this.wahl('animation') !== 'welle' || !this.bewegt()) return;
        const r = k.getBoundingClientRect();
        const huelle = this._el('span', 'Tl-tropfen');
        const ring = this._el('i');
        ring.style.left = `${event.clientX - r.left}px`;
        ring.style.top = `${event.clientY - r.top}px`;
        ring.style.setProperty('--g', `${Math.hypot(r.width, r.height) * 2}px`);
        huelle.append(ring);
        k.append(huelle);
        ring.addEventListener('animationend', () => huelle.remove(), { once: true });
        window.setTimeout(() => huelle.remove(), 900);
    },

    // ------------------------------------------------------------------ Tooltip (wie data-tipp an Fenstern, hier für alle Stile gleich)

    _tippZeigen(knopf, text = knopf.getAttribute('aria-label')) {
        window.clearTimeout(this._tippUhr);
        this._tipp ||= document.body.appendChild(this._el('div', 'Tl-tipp'));
        this._tipp.setAttribute('aria-hidden', 'true');
        this._tipp.textContent = text;
        this._tipp.classList.add('an');
        this._neben(this._tipp, knopf.getBoundingClientRect(), 12);
    },

    _tippAus() {
        window.clearTimeout(this._tippUhr);
        this._tipp?.classList.remove('an');
    },

    /** Neben die Leiste setzen: darüber, bei der Schiene rechts. Bleibt immer im Bild. */
    _neben(node, r, abstand) {
        const w = node.offsetWidth, h = node.offsetHeight;
        const rechts = this._aktuell === 'schiene';
        const x = rechts ? r.right + abstand : r.left + r.width / 2 - w / 2;
        const y = rechts ? r.top + r.height / 2 - h / 2 : r.top - h - abstand;
        node.style.left = `${Math.round(Math.max(8, Math.min(x, window.innerWidth - w - 8)))}px`;
        node.style.top = `${Math.round(Math.max(8, Math.min(y, window.innerHeight - h - 8)))}px`;
    },

    // ------------------------------------------------------------------ Aufklapp-Flächen: Rechtsklick-Menü und Kalender

    _popAuf(klasse, label, inhalt, anker, r = anker.getBoundingClientRect()) {
        this.popZu();
        this._tippAus();
        window.Fensterleiste?.hidePreview?.(true);
        const pop = this._el('div', `Tl-pop ${klasse}`);
        pop.setAttribute('role', klasse === 'Tl-kontext' ? 'menu' : 'dialog');
        pop.setAttribute('aria-label', label);
        pop.append(...inhalt);
        document.body.append(pop);
        this.pop = pop;
        this._popAnker = anker;
        anker.classList.add('ist-auf');
        if (anker.hasAttribute('aria-expanded')) anker.setAttribute('aria-expanded', 'true');
        this._neben(pop, r, 14);
        this._ton('menu-open');
        return pop;
    },

    popZu(fokus = false) {
        if (!this.pop) return;
        this.pop.remove();
        this.pop = null;
        this._popAnker?.classList.remove('ist-auf');
        if (this._popAnker?.hasAttribute('aria-expanded')) this._popAnker.setAttribute('aria-expanded', 'false');
        if (fokus) this._popAnker?.focus({ preventScroll: true });
        this._popAnker = null;
        this._ablaufPruefen();
    },

    _eintrag(text, klick, { klasse = '', an = null } = {}) {
        const b = this._el('button', `Tl-eintrag ${klasse}`, text);
        b.type = 'button';
        b.setAttribute('role', an === null ? 'menuitem' : 'menuitemradio');
        if (an !== null) b.setAttribute('aria-checked', String(an));
        b.addEventListener('click', () => { this.popZu(); klick(); });
        return b;
    },

    _gruppe(titel, namen, jetzt, setzen) {
        const g = this._el('div', 'Tl-gruppe');
        g.setAttribute('role', 'group');
        g.setAttribute('aria-label', titel);
        g.append(this._el('small', '', titel), ...Object.entries(namen).map(([id, name]) => this._eintrag(name, () => setzen(id), { klasse: 'chip', an: id === jetzt })));
        return g;
    },

    _kontext(event) {
        if (!this.sichtbar()) return;
        event.preventDefault();
        const wm = window.WindowManager;
        const knopf = event.target.closest('.Tl-app');
        const teile = [];
        if (knopf) {
            const id = knopf.dataset.windowId;
            const win = wm?.windows?.[id];
            if (win) {
                const vorn = wm._activeId === id && !win.minimized;
                teile.push(this._eintrag(vorn ? 'Minimieren' : 'Nach vorn holen', () => window.Fensterleiste.activate(id)));
                teile.push(this._eintrag(win.state === 'maximized' ? 'Wiederherstellen' : 'Maximieren', () => { if (win.minimized) wm.restoreWindow(id); wm.maximizeWindow(id); }));
                if (Object.values(wm.windows).some(w => w.id !== id && !w.minimized && this.istHier(w.id))) {
                    teile.push(this._eintrag('Andere minimieren', () => Object.keys(wm.windows).forEach(x => { if (x !== id && this.istHier(x)) wm.minimizeWindow(x); })));
                }
                if (this.flaechen.liste.length > 1) {
                    const namen = Object.fromEntries(this.flaechen.liste.map(f => [f.id, this.flaechenName(f.id)]));
                    const gruppe = this._gruppe('Auf Arbeitsfläche schieben', namen, this.flaecheVon(id), ws => this.fensterVerschieben(id, ws));
                    gruppe.querySelectorAll('button').forEach(b => this._eigen(b));
                    teile.push(gruppe);
                }
            } else teile.push(this._eintrag('Öffnen', () => knopf.click()));
            const fest = this.angeheftet().includes(id);
            if (fest || this.anheftbar(id)) teile.push(this._eintrag(fest ? 'Von Taskleiste lösen' : 'An Taskleiste anheften', () => this.anheften(id, !fest)));
            if (win) teile.push(this._eintrag('Schließen', () => wm.closeWindow(id), { klasse: 'weg' }));
        } else {
            const offen = Object.values(wm?.windows || {}).some(w => !w.minimized && this.istHier(w.id));
            if (offen || this._ruhend?.some(id => wm?.windows?.[id] && this.istHier(id))) teile.push(this._eintrag(offen ? 'Desktop zeigen' : 'Fenster zurückholen', () => this.desktopZeigen()));
            teile.push(
                this._gruppe('Taskleisten-Stil', this.NAMEN, this._aktuell, id => this.setzen(id)),
                this._gruppe('Animation', this.ANIMATIONEN, this.wahl('animation'), id => this.wahlSetzen('animation', id)),
                this._gruppe('Ausblenden', this.ABLAUF, this.wahl('ablauf'), id => this.wahlSetzen('ablauf', id)),
                this._eintrag('Standard-Apps wiederherstellen', () => this._appsSpeichern(this.STANDARD_APPS)),
                this._eintrag('Weitere Einstellungen', () => {
                    if (!document.querySelector('.Einstellungen-placeholder.Open')) window.placeholder_setting?.();
                    window.Orbit?._osSeite?.('display');
                })
            );
        }
        const anker = knopf || event.target.closest('.Tl-k') || this.teile.apps;
        // Mit der Maus am Zeiger, mit der Tastatur (Menü-Taste) am Knopf
        const r = anker.getBoundingClientRect();
        const ort = event.clientX || event.clientY ? { left: event.clientX, right: r.right, width: 0, top: r.top, height: this._aktuell === 'schiene' ? (event.clientY - r.top) * 2 : 0 } : r;
        const pop = this._popAuf('Tl-kontext', 'Taskleiste', teile, anker, ort);
        pop.addEventListener('keydown', ev => {
            const schritt = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
            if (!schritt) return;
            ev.preventDefault();
            const alle = [...pop.querySelectorAll('button')];
            alle[(alle.indexOf(document.activeElement) + schritt + alle.length) % alle.length].focus();
        });
        pop.querySelector('button')?.focus({ preventScroll: true });
    },

    _kalender(anker, monat = 0) {
        const locale = window.Sprache?.locale || 'de-DE';
        const heute = new Date();
        const erster = new Date(heute.getFullYear(), heute.getMonth() + monat, 1);
        const kopf = this._el('div', 'Tl-kal-kopf');
        const blaettern = (weg, label) => {
            const b = this._el('button', weg > 0 ? 'vor' : 'zurueck');
            b.type = 'button';
            b.setAttribute('aria-label', label);
            b.append(this._icon(this._e('keyboard_arrow_down')));
            b.addEventListener('click', () => {
                this._kalender(anker, monat + weg);
                this.pop.querySelector(weg > 0 ? '.vor' : '.zurueck').focus({ preventScroll: true });
            });
            return b;
        };
        kopf.append(blaettern(-1, 'Voriger Monat'), this._eigen(this._el('b', '', erster.toLocaleDateString(locale, { month: 'long', year: 'numeric' }))), blaettern(1, 'Nächster Monat'));
        const raster = this._eigen(this._el('div', 'Tl-kal'));
        for (let i = 0; i < 7; i += 1) raster.append(this._el('small', '', new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' })));   // 1.1.2024 war ein Montag
        const start = (erster.getDay() + 6) % 7;
        for (let i = 0; i < 42; i += 1) {
            const tag = new Date(erster.getFullYear(), erster.getMonth(), 1 - start + i);
            raster.append(this._el('span', `${tag.getMonth() === erster.getMonth() ? '' : 'fremd'} ${tag.toDateString() === heute.toDateString() ? 'heute' : ''}`, String(tag.getDate())));
        }
        const datum = this._eigen(this._el('strong', '', heute.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })));
        const teile = [datum, kopf, raster];
        if (monat) {
            const b = this._el('button', 'Tl-eintrag', 'Heute');
            b.type = 'button';
            b.addEventListener('click', () => this._kalender(anker));
            teile.push(b);
        }
        if (this.pop?.classList.contains('Tl-kalender')) {
            this.pop.replaceChildren(...teile);
            this._neben(this.pop, anker.getBoundingClientRect(), 14);
        } else this._popAuf('Tl-kalender', 'Kalender', teile, anker);
    },

    // ------------------------------------------------------------------ Automatisch ausblenden

    _darfWeg() {
        const art = this.wahl('ablauf');
        if (art === 'aus' || !this.sichtbar() || this.pop || this.ueber || this._zug || window.Menue?.offen || this.gross) return false;
        if (this.ui.matches(':hover') || this.ui.querySelector(':focus-visible') || document.querySelector('.Fensterleiste-preview.is-open, .Bn-panel.Open')) return false;
        const wm = window.WindowManager;
        return art === 'immer' || wm?.windows?.[wm._activeId]?.state === 'maximized';
    },

    _wegSetzen(weg) {
        if (this._weg === weg) return;
        this._weg = weg;
        this.ui?.classList.toggle('ist-weg', weg);
        if (weg) this._tippAus();
    },

    _ablaufPruefen() {
        window.clearTimeout(this._wegUhr);
        if (!this.ui) return;
        if (!this._darfWeg()) this._wegSetzen(false);
        if (this.wahl('ablauf') !== 'aus') this._wegUhr = window.setTimeout(() => this._wegSetzen(this._darfWeg()), 700);
    },

    _rand(event) {
        if (!this._weg || event.buttons) return;
        const nah = this._aktuell === 'schiene' ? event.clientX <= 3 : event.clientY >= window.innerHeight - 3;
        if (!nah) return;
        this._wegSetzen(false);
        window.clearTimeout(this._wegUhr);
        this._wegUhr = window.setTimeout(() => this._ablaufPruefen(), 1200);
    },

    // ------------------------------------------------------------------ Start

    _extrasInit() {
        const ui = this.ui;
        ui.addEventListener('contextmenu', event => this._kontext(event));
        ui.addEventListener('pointerdown', event => { this._tippAus(); this._tropfen(event); });
        ui.addEventListener('pointerover', event => {
            const k = event.target.closest('.Tl-k');
            if (!k || event.pointerType === 'touch' || k.contains(event.relatedTarget)) return;
            this._tippAus();
            // Offene Fenster haben schon ihre Vorschau
            if (this.pop || this._zug || window.WindowManager?.windows?.[k.dataset.windowId]) return;
            this._tippUhr = window.setTimeout(() => { if (k.isConnected) this._tippZeigen(k); }, 450);
        });
        ui.addEventListener('pointerout', event => { if (!ui.contains(event.relatedTarget)) this._tippAus(); });
        ui.addEventListener('focusin', event => {
            this._ablaufPruefen();
            const k = event.target.closest('.Tl-k');
            if (k?.matches(':focus-visible') && !window.WindowManager?.windows?.[k.dataset.windowId]) this._tippZeigen(k);
        });
        ui.addEventListener('focusout', () => { this._tippAus(); this._ablaufPruefen(); });
        ui.addEventListener('pointerenter', () => this._ablaufPruefen());
        ui.addEventListener('pointerleave', () => this._ablaufPruefen());
        // Mausrad über der Musik: Lautstärke, in jedem Stil
        ui.addEventListener('wheel', event => {
            const ziel = event.target.closest('.Tl-chip, .Tl-player, .Tl-musik, .Tl-band, .Tl-ring, .Tl-ton, .Tl-panel > .Tl-play');
            if (!ziel || !event.deltaY) return;
            event.preventDefault();
            this._lautSetzen(this._laut() + (event.deltaY < 0 ? 5 : -5));
            this._tippZeigen(ziel, `${window.Sprache?.t?.('Lautstärke') || 'Lautstärke'} ${this._laut()} %`);
            this._tippUhr = window.setTimeout(() => this._tippAus(), 1200);
        }, { passive: false });
        document.addEventListener('pointermove', event => this._rand(event), { passive: true });
        document.addEventListener('pointerdown', event => {
            if (this.pop && !this.pop.contains(event.target) && !this._popAnker?.contains(event.target)) this.popZu();
        }, true);
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && this.pop) { event.stopPropagation(); this.popZu(true); return; }
            // Strg + Alt + 1–9: die App an dieser Stelle (in Orbit sind das die Sternbilder)
            const ziffer = /^Digit([1-9])$/.exec(event.code)?.[1];
            if (!ziffer || !event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey || event.repeat || event.getModifierState?.('AltGraph')) return;
            if (!this.sichtbar() || event.target.closest?.('input, textarea, [contenteditable="true"]') || document.querySelector('.Gretter-ui:not(.fertig)')) return;
            const knopf = this.teile.apps?.children[ziffer - 1];
            if (!knopf) return;
            event.preventDefault();
            knopf.click();
        }, true);
        window.addEventListener('resize', () => { this.popZu(); this._tippAus(); });
        window.addEventListener('astrie-window-minimized', event => this._flug(event.detail?.id, true));
        window.addEventListener('astrie-window-restored', event => this._flug(event.detail?.id, false));
        ['opened', 'closed', 'minimized', 'restored', 'focused', 'state-changed'].forEach(name => window.addEventListener(`astrie-window-${name}`, () => this._ablaufPruefen()));
        ['astrie-desktop-manager', 'astrie-touch', 'astrie-tv-modus'].forEach(name => window.addEventListener(name, () => this.popZu()));
        document.addEventListener('settings-template-ready', () => this._extrasBinden());
        this._extrasBinden();
    }
});
