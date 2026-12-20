/* Expressive – die Oberfläche des Systems: Anmeldung und Sperrbildschirm, Lautstärke, Rechtsklick auf Dateien,
 * Form des Profilbilds im Nutzercenter. Aussehen (auch von Dialogen, Mitteilungen, Erfolgen, Neuigkeiten, Laden und
 * Wallpaper-Einstellungen): ui/Ui_css/Expressive_system.css.
 *
 * Die Anmeldung ist Expressive, sobald dort „Expressive“ als Desktop gewählt ist. Formular und Prüfung bleiben die von
 * Gretter.js, das Formular wird nur umgehängt (wie in Orbit_gretter.js). */
(() => {
    'use strict';

    const X = window.Expressive;
    if (!X) return;
    const { _t: T, _el: el, _eigen: eigen, _ton: ton } = X;
    const TL = () => window.Taskleiste;
    const FORMEN = { keks: 'Keks', klee: 'Klee', blume: 'Blume', sonne: 'Sonne', kreis: 'Kreis' };

    // ------------------------------------------------------------------ Lautstärke

    Object.assign(X, {
        /** Kurz zeigen, wie laut es ist. Solange die Maus darauf liegt oder geregelt wird, bleibt es stehen. */
        lautZeigen() {
            if (!this.aktiv || this.blatt?.art === 'schnell' || document.querySelector('.Einstellungen-placeholder.Open, .Gretter-ui:not(.fertig)')) return;
            const wert = TL()._laut();
            let n = this._lautNode;
            if (!n) {
                n = this._lautNode = el('section', 'Xd Xd-laut');
                n.setAttribute('aria-label', T('Gesamtlautstärke'));
                const regler = this._regler('laut-kurz', 'Gesamtlautstärke', wert, 0, 100, v => { this._lautSelbst = true; TL()._lautSetzen(v); this._lautSelbst = false; n.lastChild.textContent = String(v); this._lautWeg(); });
                n.append(this._form('', 'sonne', 'p', TL()._e('volume_up')), regler, eigen(el('b')));
                n.addEventListener('pointerenter', () => window.clearTimeout(this._lautUhr));
                n.addEventListener('pointerleave', () => this._lautWeg());
                document.body.append(n);
            }
            const regler = n.querySelector('input');
            regler.value = String(wert);
            regler.style.setProperty('--v', String(wert / 100));
            n.lastChild.textContent = String(wert);
            this.teile.status?.classList.toggle('ist-stumm', wert === 0);
            this._lautWeg();
        },

        _lautWeg() {
            window.clearTimeout(this._lautUhr);
            this._lautUhr = window.setTimeout(() => { this._lautNode?.remove(); this._lautNode = null; }, 1800);
        }
    });

    window.addEventListener('astrie-volume-change', event => { if (event.detail?.key === 'musicVolume' && !X._lautSelbst) X.lautZeigen(); });
    // Mausrad über der Uhr: leiser und lauter
    document.addEventListener('wheel', event => {
        if (!X.aktiv || !event.deltaY || !event.target.closest?.('.Xd-status, .Xd-laut')) return;
        event.preventDefault();
        TL()._lautSetzen(TL()._laut() + (event.deltaY < 0 ? 5 : -5));
    }, { passive: false });

    // ------------------------------------------------------------------ Liste der Mitteilungen schließen: X, Klick daneben, Esc

    const bn = window.Benachrichtigungen;
    if (bn?.panelUmschalten) {
        const umschalten = bn.panelUmschalten;
        bn.panelUmschalten = function (offen) {
            const r = umschalten.call(this, offen), panel = document.querySelector('.Bn-panel');
            if (!X.aktiv || !panel?.classList.contains('Open')) return r;
            let zu = panel.querySelector('.Xd-bn-zu');
            if (!zu) {
                zu = el('button', 'Xd-bn-zu', '×');
                zu.type = 'button';
                zu.title = T('Schließen');
                zu.setAttribute('aria-label', T('Schließen'));
                zu.addEventListener('click', () => { this.panelUmschalten(false); X.teile.status?.focus({ preventScroll: true }); });
                panel.querySelector('.Bn-panel-kopf').append(zu);
            }
            zu.focus({ preventScroll: true });
            return r;
        };
        document.addEventListener('pointerdown', event => {
            // Geworfene Karten und Dialoge gehören noch dazu
            if (X.aktiv && bn.panelOffen() && !event.target.closest?.('.Bn-panel, .Bn-physik, .popup-system')) bn.panelUmschalten(false);
        }, true);
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && X.aktiv && bn.panelOffen() && !document.querySelector('.popup-backdrop:not([hidden])')) bn.panelUmschalten(false);
        });
    }

    // ------------------------------------------------------------------ Rechtsklick auf eine Datei

    // Die Knöpfe der Zeile (Dateimanager.js) mit Text und Symbol statt nur einem Zeichen
    const ZEICHEN = {
        '↶': ['Wiederherstellen', () => TL()._e('dashboard')], '↓': ['Herunterladen', () => '/Res/Bild/Icon/Datein/Folder/download_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'],
        '✎': ['Umbenennen', () => TL()._e('edit_square')], '🔓': ['Privat machen', () => TL()._t('person')], '🔐': ['Nicht mehr privat', () => TL()._t('person')], '×': ['Löschen', () => TL()._e('delete')]
    };
    document.addEventListener('contextmenu', event => {
        const zeile = X.aktiv && event.target.closest?.('.Datein-row:not(.Datein-up)');
        if (!zeile) return;
        const knoepfe = [...zeile.querySelectorAll('.Datein-action')], papierkorb = knoepfe.some(k => k.textContent === '↶');
        const kopf = el('div', 'Xd-kontext-kopf'), text = eigen(el('span')), bild = zeile.querySelector('.Datein-item-icon img');
        text.append(el('b', '', zeile.querySelector('.Datein-item-name').textContent), el('small', '', zeile.querySelector('.Datein-item-meta').textContent));
        kopf.append(X._form('', 'blume', 'te2', bild?.getAttribute('src') || TL()._e('description')), text);
        X.menueAuf(event, [
            !papierkorb && ['Öffnen', () => zeile.querySelector('.Datein-open').click(), 'haupt', TL()._t('folder')],
            ...knoepfe.map(k => { const z = ZEICHEN[k.textContent]; return z && [z[0], () => k.click(), k.textContent === '×' ? 'weg' : '', z[1]()]; })
        ], kopf);
    });

    // ------------------------------------------------------------------ Nutzercenter: Form des Profilbilds

    const bildform = () => {
        const form = window.Orbit?.nc?.querySelector('.On-form');
        if (!form || !X.aktiv) return;
        let feld = form.querySelector('.Xd-bildform');
        if (!feld) {
            feld = el('div', 'On-feld Xd Xd-bildform');
            form.querySelector('.On-zwei').after(feld);
        }
        const gewaehlt = X.werte().bildform, gruppe = el('div', 'Xd-formwahl');
        gruppe.setAttribute('role', 'group');
        gruppe.setAttribute('aria-label', T('Form deines Bildes'));
        Object.entries(FORMEN).forEach(([id, name]) => {
            const b = X._knopf('Xd-form', T(name), '', () => { X.setzen({ bildform: id }); bildform(); feld.querySelector(`[data-form="${id}"]`)?.focus({ preventScroll: true }); });
            b.dataset.form = id;
            b.dataset.fl = id === gewaehlt ? 'p' : 'pc';
            b.setAttribute('aria-pressed', String(id === gewaehlt));
            gruppe.append(b);
        });
        feld.replaceChildren(el('span', 'On-label', T('Form deines Bildes')), gruppe);
    };
    if (window.Orbit?.nutzercenterOeffnen) {
        const oeffnen = Orbit.nutzercenterOeffnen;
        Orbit.nutzercenterOeffnen = function (...args) {
            const r = oeffnen.apply(this, args);
            bildform();
            return r;
        };
    }

    // ------------------------------------------------------------------ Anmeldung und Sperrbildschirm

    if (typeof GretterManager === 'undefined') return;
    const G = GretterManager;
    const STANDARD_BILD = '/Res/Bild/Logo/AddText_07-03-07.27.32.png';
    const REIHE = ['keks', 'klee', 'blume', 'sonne', 'kreis'];

    const XG = {
        node: null,
        gesperrt: false,          // true: nur Uhr und Lied, ein Klick führt zur Anmeldung

        gewaehlt() { return G.selectedDesktop === 'expressive' && !X._blockiert(); },
        sichtbar() { return Boolean(this.node && this.gewaehlt() && G.root?.isConnected && !G.ausgeblendet()); },

        anwenden() {
            const root = G.root;
            if (!root) return;
            const an = this.gewaehlt(), form = root.querySelector('[data-gretter-login-form]');
            if (an && !this.node) this.bauen(root);
            root.classList.toggle('xd-gretter', an);
            root.classList.toggle('xd-ton', an);
            if (an) {
                const w = X.werte();
                root.classList.toggle('xd-dunkel', w.dunkel);
                // Material You kennt die Anmeldung schon, darum gilt „Automatisch“ auch hier
                const my = document.documentElement.classList.contains('material-you-enabled');
                root.style.setProperty('--xd-quelle', w.farbe === 'auto' ? (my ? 'var(--material-you-primary)' : X.TON.lila) : X.TON[w.farbe]);
                root.classList.toggle('mit-bild', X.hg?.an === false);
                if (form && form.parentElement !== this.platz) this.platz.append(form);
                this.zeichnen();
            } else {
                root.classList.remove('xd-dunkel');
                if (form && this.platz && form.parentElement === this.platz) root.querySelector('.Gretter-dropdown')?.before(form);
            }
        },

        bauen(root) {
            const n = this.node = el('div', 'Xd Xg');
            const formen = el('div', 'Xg-formen');
            formen.setAttribute('aria-hidden', 'true');
            ['keks', 'blume', 'klee'].forEach(f => { const i = el('i'); i.dataset.form = f; formen.append(i); });

            // Gesperrt
            const s = this.sperre = el('button', 'Xg-sperre');
            s.type = 'button';
            s.setAttribute('aria-label', T('Entsperren'));
            this.zeitGross = eigen(el('strong'));
            this.datumGross = eigen(el('span', 'Xg-datum'));
            this.lied = el('span', 'Xg-lied');
            this.liedText = eigen(el('span'));
            this.lied.append(X._form('', 'keks', 'te2', TL()._t('music_note_2')), this.liedText);
            s.append(this.zeitGross, this.datumGross, this.lied, el('span', 'Xg-tipp', T('Klick oder Taste zum Entsperren')));
            s.addEventListener('click', () => this.wecken());

            // Anmelden
            const a = this.anmelden = el('div', 'Xg-anmelden');
            const uhr = el('div', 'Xg-uhr');
            this.zeit = eigen(el('h1'));
            this.datum = eigen(el('p', 'Xg-datum'));
            uhr.append(this.zeit, this.datum);
            const karte = el('section', 'Xg-karte');
            karte.setAttribute('aria-label', T('Anmelden'));
            this.konten = el('div', 'Xg-konten');
            this.konten.setAttribute('role', 'group');
            this.konten.setAttribute('aria-label', T('Konten'));
            this.platz = el('div', 'Xg-form');
            this.desktops = el('div', 'Xd-gruppe');
            this.desktops.setAttribute('role', 'group');
            this.desktops.setAttribute('aria-label', T('Desktop-Manager'));
            karte.append(el('h2', '', T('Wer ist da?')), this.konten, this.desktops, this.platz);
            a.append(uhr, karte);
            n.append(formen, s, a);
            root.querySelector('.Gretter-content').append(n);

            // Gesperrt wird über die Klasse „fertig“ (Menue.js, Orbit_nutzercenter.js). Erster Start: gleich anmelden.
            let warFertig = G.ausgeblendet();
            new MutationObserver(() => {
                const fertig = G.ausgeblendet();
                if (fertig === warFertig) return;
                warFertig = fertig;
                if (fertig || !this.gewaehlt()) return;
                this.gesperrt = !root.querySelector('[data-gretter-menu="accounts"]')?.classList.contains('Open');
                this.anwenden();
            }).observe(root, { attributes: true, attributeFilter: ['class'] });
            document.addEventListener('keydown', event => {
                if (!this.gesperrt || !this.sichtbar() || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
                event.preventDefault();
                event.stopPropagation();
                this.wecken();
            }, true);
        },

        wecken() {
            this.gesperrt = false;
            ton('menu-open');
            this.zeichnen();
            this.fokus();
        },

        fokus() {
            const input = G.root.querySelector('.Input-passwort');
            (this.mitPasswort ? input : G.root.querySelector('.Gretter-login'))?.focus({ preventScroll: true });
        },

        uhr() {
            if (!this.node) return;
            const jetzt = new Date(), locale = window.Sprache?.locale || 'de-DE', zeit = { hour: '2-digit', minute: '2-digit' };
            const setzen = (node, text) => { if (node.textContent !== text) node.textContent = text; };
            const teile = new Intl.DateTimeFormat(locale, zeit).formatToParts(jetzt), finde = art => teile.find(p => p.type === art)?.value.padStart(2, '0') || '';
            setzen(this.zeitGross, `${finde('hour')}:${finde('minute')}`);
            const gross = `${finde('hour')}\n${finde('minute')}`;
            if (this.zeit.dataset.zeit !== gross) {
                this.zeit.dataset.zeit = gross;
                this.zeit.setAttribute('aria-label', `${finde('hour')}:${finde('minute')}`);
                this.zeit.replaceChildren(...gross.split('\n').map(z => el('span', '', z)));
            }
            const datum = jetzt.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
            setzen(this.datum, datum);
            setzen(this.datumGross, datum);
            const lied = this.gesperrt ? X._lied() : null;
            this.lied.hidden = !lied;
            if (lied && this.liedText.dataset.t !== `${lied.titel}|${lied.kuenstler}`) {
                this.liedText.dataset.t = `${lied.titel}|${lied.kuenstler}`;
                this.liedText.replaceChildren(el('b', '', lied.titel), el('small', '', lied.kuenstler));
            }
        },

        zeichnen() {
            if (!this.node || !this.gewaehlt()) return;
            this.sperre.hidden = !this.gesperrt;
            this.anmelden.hidden = this.gesperrt;
            const konten = window.Nutzerspeicher?.getAlleKonten?.() || [];
            const hatteFokus = this.konten.contains(document.activeElement);
            this.konten.replaceChildren(...konten.map((konto, i) => {
                const an = konto.id === G.selectedAccountId, name = konto.username || 'Gast!', b = el('button');
                b.type = 'button';
                b.setAttribute('aria-pressed', String(an));
                const bild = el('span', 'Xg-bild');
                bild.dataset.form = REIHE[i % REIHE.length];
                const img = el('img');
                img.alt = '';
                img.src = konto.profilbildUrl || STANDARD_BILD;
                bild.append(img);
                b.append(bild, eigen(el('b', '', name)));
                b.addEventListener('click', () => {
                    if (!an) {
                        G.selectedAccountId = konto.id;
                        G.root.querySelector('[data-gretter-error]').textContent = '';
                        G.root.querySelector('.Input-passwort').value = '';
                        ton('default-select');
                        G.renderAccounts();
                    }
                    if (this.gewaehlt()) this.fokus();          // das Konto kann einen anderen Desktop mitbringen
                });
                return b;
            }));
            if (hatteFokus) this.konten.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
            this.mitPasswort = Boolean(konten.find(k => k.id === G.selectedAccountId)?.passwordHash);
            this.platz.classList.toggle('ohne', !this.mitPasswort);
            if (!this.desktops.firstChild) {
                [['expressive', 'Expressive'], ['re-ive', 'Re-ive!'], ['orbit', 'Orbit']].forEach(([id, name]) => {
                    const b = X._knopf('', '', '', () => G.waehleDesktop(id));
                    b.textContent = name;
                    b.setAttribute('aria-pressed', String(id === 'expressive'));
                    this.desktops.append(b);
                });
            }
            this.uhr();
        },

        /** Nach dem Anmelden: das Bild des Kontos groß, kurz und ohne etwas aufzuhalten. */
        willkommen() {
            if (!this.node || window.Animationen?.ruhig?.()) return;
            const konto = window.Nutzerspeicher?.getAktivesKonto?.() || {}, n = el('div', 'Xd Xg-hallo'), img = el('img');
            n.setAttribute('aria-hidden', 'true');
            img.alt = '';
            img.src = konto.profilbildUrl || STANDARD_BILD;
            n.append(img, eigen(el('b', '', T('Hallo, {1}', konto.username || 'Gast!'))));
            document.body.append(n);
            n.addEventListener('animationend', event => { if (event.target === n) n.remove(); });
        }
    };

    ['renderAccounts', 'updateClock'].forEach(name => {
        const alt = G[name];
        G[name] = function (...args) { const r = alt.apply(this, args); name === 'updateClock' ? XG.gewaehlt() && XG.uhr() : XG.zeichnen(); return r; };
    });
    const waehleDesktop = G.waehleDesktop;
    G.waehleDesktop = function (id) { waehleDesktop.call(this, id); XG.anwenden(); };
    window.addEventListener('astrie-touch', () => window.setTimeout(() => XG.anwenden(), 0));
    window.addEventListener('astrie-session-started', () => window.setTimeout(() => { if (X.aktiv) XG.willkommen(); }, 0));
    window.ExpressiveGretter = XG;
    XG.anwenden();
    // Farbe und Hintergrund stehen erst fest, wenn Expressive geladen ist
    document.addEventListener('DOMContentLoaded', () => window.setTimeout(() => XG.anwenden(), 0), { once: true });
})();
