// Astrie framework – Spielfenster für Mods.
//
// Eine Mod mit „spiel“ in der mod.json ist ein Spiel: Sie startet erst, wenn man das Fenster öffnet, und endet,
// wenn man es schließt. Hier ist die Seite von AstrieOS: Fenster, Spielfläche, Pause, Ton, Menüs, Eingaben und
// die Ansicht nach einem Absturz. Das Spiel selbst läuft im Mod-Worker (Mod_worker.js → Spielsteuerung).
//
// - Tasten und Finger sieht das Spiel nur von seiner Fläche und nur, solange das Fenster aktiv ist.
// - Anderes Fenster, anderer Tab oder minimiert → das Spiel pausiert von selbst.
// - Menüs beschreibt das Spiel nur (Titel, Text, Knöpfe), gezeichnet werden sie hier – fremder Text nie als HTML.
// - Am Handy verschwindet beim Spielen die Titelleiste, nur ein Pause-Knopf bleibt.
(() => {
    const neu = (tag, klasse, text) => {
        const element = document.createElement(tag);
        if (klasse) element.className = klasse;
        if (text != null) element.textContent = text;
        return element;
    };
    const fremd = element => { element.translate = false; return element; };
    const ZEICHEN = {
        pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
        spielen: 'M8 5v14l11-7z',
        ton: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
        stumm: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 10l5 5M21 10l-5 5'
    };
    const zeichen = name => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const pfad = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.classList.toggle('voll', name === 'pause' || name === 'spielen');
        pfad.setAttribute('d', ZEICHEN[name]);
        svg.append(pfad);
        return svg;
    };
    const istTouch = () => document.documentElement.classList.contains('touch');
    const TON = 'spielTonAus';          // Einstellung: { Mod-ID: true }
    const MAX_PIXEL = 2;                // schärfer als 2× sieht man nicht, es kostet nur
    const GRAFIK_WARTEN_MS = 8000;

    let fensterFokus = true;            // hat der Browser-Tab den Fokus?

    class Spielfenster {
        constructor(eintrag) {
            this.id = eintrag.id;
            this.eintrag = eintrag;
            this.name = eintrag.paket.manifest.name;
            this.masse = eintrag.paket.manifest.spiel;
            this.zustand = 'laedt';     // laedt | gesperrt | bereit | absturz
            this.menue = null;
            this.grafikWeg = false;
            this.aktiv = false;         // zuletzt dem Spiel gemeldet
            this.eingaben = [];
            this.finger = new Map();    // pointerId → kleine Nummer
            this.tasten = new Set();    // Tasten, die das Spiel gerade für gedrückt hält
            this.canvas = null;

            this.wurzel = neu('div', 'Spiel');
            this.flaeche = neu('div', 'Spiel-flaeche');
            this.schicht = neu('div', 'Spiel-schicht');
            this.pauseKnopf = this._knopf('Spiel-pause', 'pause', 'Pause', () => this.pause());
            this.wurzel.append(this.flaeche, this.schicht, this.pauseKnopf);
        }

        /** Fenstergröße: so groß wie gewünscht, aber mit Platz drumherum und im richtigen Seitenverhältnis. */
        oeffnen() {
            const { breite, hoehe } = this.masse;
            const passt = Math.min(1, (innerWidth - 160) / breite, (innerHeight - 260) / hoehe);
            this.win = WindowManager.createWindow({
                id: `spiel:${this.id}`,
                title: this.name,
                icon: AstrieMods.coverUrl(this.id) || '/Res/Bild/Icon/Topbar/modwerkstatt_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
                content: this.wurzel,
                width: Math.round(breite * passt),
                height: Math.round(hoehe * passt)
            });
            if (!this.win) return false;
            this.win.outline.classList.add('Spiel-rahmen');
            this.win.content.classList.add('Spiel-inhalt');
            const leiste = this.win.header.querySelector('.Window-controls');
            this.kopfPause = this._knopf('Window-control Spiel-kopfpause', 'pause', 'Pause', () => (this.menue?.pause ? this._menueKnopf(0) : this.pause()));
            this.tonKnopf = this._knopf('Window-control Spiel-ton', 'ton', 'Ton', () => this._tonUmschalten());
            leiste.prepend(this.kopfPause, this.tonKnopf);
            this._tonZeigen();

            this.beobachter = new ResizeObserver(() => this._groessePlanen());
            this.beobachter.observe(this.wurzel);
            for (const teil of [this.win.outline, this.win.content]) {
                // Klick in die Titelleiste oder den leeren Rand: Die Tasten gehören weiter dem Spiel
                teil.addEventListener('pointerup', event => { if (!event.target.closest('button')) this.fokus(); });
                teil.addEventListener('focusin', () => this.pruefen());
                teil.addEventListener('focusout', () => setTimeout(() => this.pruefen()));
            }
            this.zeigen();
            this.fokus();
            return true;
        }

        _knopf(klasse, symbol, text, aktion) {
            const knopf = neu('button', klasse);
            knopf.type = 'button';
            knopf.append(zeichen(symbol));
            knopf.setAttribute('aria-label', text);
            knopf.title = text;
            knopf.addEventListener('pointerdown', event => event.stopPropagation());
            knopf.addEventListener('mousedown', event => event.preventDefault()); // Fokus bleibt beim Spiel
            knopf.addEventListener('click', event => { event.stopPropagation(); aktion(); });
            return knopf;
        }

        // -------------------------------------------------------------- Spielfläche

        /** Jeder Start braucht ein frisches Canvas, denn abgeben kann man es nur einmal. */
        neueFlaeche() {
            this.zustand = 'laedt';
            this.menue = null;
            this.grafikWeg = false;
            this._allesLos();
            this.canvas = neu('canvas', 'Spiel-canvas');
            this.canvas.tabIndex = 0;
            this.canvas.setAttribute('aria-label', `Spielfläche von ${this.name}`);
            this.flaeche.replaceChildren(this.canvas);
            this._eingabenHoeren(this.canvas);
            const masse = this._messen();
            this._letzteMasse = Object.values(masse).join();
            this.aktiv = this._sollLaufen();
            this.zeigen();
            return { flaeche: this.canvas.transferControlToOffscreen(), masse: { ...masse, aktiv: this.aktiv } };
        }

        /** Wie groß ist die Fläche, und wie viele Spiel-Einheiten sind das? Setzt auch die sichtbare Größe. */
        _messen() {
            const touch = istTouch();
            // Am Handy liegt die Fläche auch unter der Titelleiste: So ändert sich nichts, wenn sie verschwindet.
            const kopf = touch && this.win ? this.win.outline.offsetHeight : 0;
            this.wurzel.style.setProperty('--spiel-kopf', `${kopf}px`);
            const b = Math.max(1, this.wurzel.clientWidth), h = Math.max(1, this.wurzel.clientHeight + kopf);
            const voll = this.masse.flaeche === 'frei' || (this.masse.flaeche === 'handy' && touch);
            let breite = b, hoehe = h, cssB = b, cssH = h;
            if (!voll) {
                ({ breite, hoehe } = this.masse);
                const faktor = Math.min(b / breite, h / hoehe);
                cssB = breite * faktor;
                cssH = hoehe * faktor;
            }
            this.canvas.style.width = `${cssB}px`;
            this.canvas.style.height = `${cssH}px`;
            const dichte = Math.min(devicePixelRatio || 1, MAX_PIXEL);
            this.einheiten = { breite, hoehe };
            return { breite, hoehe, pixelBreite: Math.max(1, Math.round(cssB * dichte)), pixelHoehe: Math.max(1, Math.round(cssH * dichte)) };
        }

        _groessePlanen() {
            if (this._groesseGeplant || !this.canvas || this.win?.minimized) return;
            this._groesseGeplant = true;
            requestAnimationFrame(() => {
                this._groesseGeplant = false;
                if (this.geschlossen || !this.canvas || this.zustand === 'absturz') return;
                const masse = this._messen();
                const schluessel = Object.values(masse).join();
                if (schluessel === this._letzteMasse) return;
                this._letzteMasse = schluessel;
                this.senden({ was: 'groesse', masse });
            });
        }

        // -------------------------------------------------------------- Läuft oder wartet

        senden(daten) {
            this.eintrag.worker?.postMessage({ typ: 'spiel', ...daten });
        }

        _sollLaufen() {
            const { win } = this;
            if (!win || win.minimized || document.hidden || !fensterFokus || WindowManager._activeId !== win.id) return false;
            const wo = document.activeElement;
            return win.outline.contains(wo) || win.content.contains(wo);
        }

        pruefen() {
            if (this.geschlossen || this.zustand === 'absturz') return;
            const soll = this._sollLaufen();
            if (soll === this.aktiv) return;
            this.aktiv = soll;
            if (!soll) this._allesLos();
            this.senden(soll ? { was: 'weiter' } : { was: 'pause', halten: true });
        }

        fokus() {
            if (this.geschlossen) return;
            // Im Menü auf den ersten Knopf: Enter startet, ohne die Maus zu suchen
            const ziel = this.schicht.hidden ? this.canvas : this.schicht.querySelector('button');
            (ziel || this.schicht).focus({ preventScroll: true });
            this.pruefen();
        }

        pause() {
            if (this.zustand !== 'bereit' || this.menue || this.grafikWeg) return;
            this._allesLos();
            this.senden({ was: 'pause' });
        }

        // -------------------------------------------------------------- Nachrichten vom Spiel

        bereit() {
            this.zustand = 'bereit';
            this.zeigen();
            this.fokus();
        }

        vonMod(msg) {
            if (msg.was === 'menue') {
                const m = msg.menue;
                const text = (wert, max) => String(wert ?? '').slice(0, max);
                this.menue = m && typeof m === 'object' ? {
                    titel: text(m.titel, 80), text: text(m.text, 400), pause: m.pause === true,
                    knoepfe: (Array.isArray(m.knoepfe) ? m.knoepfe : []).slice(0, 8).map(k => text(k, 60))
                } : null;
            } else if (msg.was === 'grafik') {
                this.grafikWeg = msg.weg === true;
                clearTimeout(this.grafikTimer);
                if (this.grafikWeg) {
                    this.grafikTimer = setTimeout(() => {
                        if (this.grafikWeg && !this.geschlossen) AstrieMods._absturz(this.eintrag, 'Die Grafik ist nicht zurückgekommen.');
                    }, GRAFIK_WARTEN_MS);
                    this.grafikWarWeg = true;
                    this.senden({ was: 'pause' });
                }
            } else return;
            if (this.zustand !== 'bereit') return; // zeigt bereit()
            this.zeigen();
            if (this.aktiv) this.fokus();
        }

        /** Der Kern darf das Spiel (noch) nicht starten, z. B. fehlt eine andere Mod. Fällt der Grund weg, startet es von selbst. */
        gesperrt(grund) {
            if (this.zustand === 'gesperrt' && this.grund === grund) return;
            this.zustand = 'gesperrt';
            this.grund = grund;
            this.zeigen();
            if (WindowManager._activeId === this.win?.id) this.fokus();
        }

        absturz(grund) {
            this.zustand = 'absturz';
            this.grund = String(grund);
            clearTimeout(this.grafikTimer);
            this.zeigen();
            if (WindowManager._activeId === this.win?.id) this.fokus();
        }

        // -------------------------------------------------------------- Was über der Fläche liegt

        zeigen() {
            const teile = this.zustand === 'laedt' ? this._laedt()
                : this.zustand === 'gesperrt' ? this._gesperrt()
                : this.zustand === 'absturz' ? this._abgestuerzt()
                : this.grafikWeg ? [neu('h2', '', 'Die Grafik ist kurz weg'), neu('p', '', 'AstrieOS holt sie zurück, dein Spiel bleibt stehen.')]
                : this.menue ? this._menue() : null;
            const hatteFokus = this.schicht.contains(document.activeElement);
            this.schicht.hidden = !teile;
            this.schicht.dataset.art = this.zustand;
            this.schicht.tabIndex = -1;
            const kasten = neu('div', 'Spiel-kasten');
            kasten.append(...(teile || []));
            this.schicht.replaceChildren(...(teile ? [kasten] : []));
            const spielt = !teile;
            for (const teil of [this.win?.outline, this.win?.content]) teil?.classList.toggle('Spiel-laeuft', spielt);
            if (this.kopfPause) {
                const pausiert = Boolean(this.menue?.pause);
                this.kopfPause.hidden = !spielt && !pausiert;
                const text = pausiert ? 'Weiterspielen' : 'Pause';
                this.kopfPause.replaceChildren(zeichen(pausiert ? 'spielen' : 'pause'));
                this.kopfPause.title = text;
                this.kopfPause.setAttribute('aria-label', text);
            }
            if (hatteFokus) this.fokus(); // sonst hinge der Fokus am entfernten Knopf und das Spiel pausierte
        }

        _laedt() {
            const bild = AstrieMods.coverUrl(this.id);
            const logo = bild ? Object.assign(neu('img', 'Spiel-logo'), { src: bild, alt: '' }) : fremd(neu('span', 'Spiel-logo', [...this.name][0]));
            const balken = neu('div', 'Spiel-balken');
            balken.setAttribute('role', 'progressbar');
            balken.setAttribute('aria-label', 'Spiel lädt');
            balken.append(neu('i'));
            return [logo, fremd(neu('h2', '', this.name)), balken, neu('p', '', 'Das Spiel startet')];
        }

        _menue() {
            const { menue } = this;
            const teile = [neu('h2', '', menue.titel)];
            if (menue.pause && this.grafikWarWeg) {
                teile.push(neu('p', '', 'Die Grafik war kurz weg. Dein Spiel steht noch.'));
                this.grafikWarWeg = false;
            }
            if (menue.text) teile.push(neu('p', '', menue.text));
            teile.push(this._reihe(menue.knoepfe.map((text, i) => [text, () => this._menueKnopf(i)])));
            return teile;
        }

        _gesperrt() {
            return [
                neu('h2', '', 'Das Spiel kann nicht starten'),
                fremd(neu('p', 'Spiel-grund', this.grund)),
                this._reihe([['Schließen', () => WindowManager.closeWindow(this.win.id)]])
            ];
        }

        _abgestuerzt() {
            const haengt = /reagiert seit/.test(this.grund);
            const log = fremd(neu('pre', 'Spiel-log', AstrieMods._logText(this.eintrag)));
            log.hidden = true;
            log.tabIndex = 0;
            return [
                neu('h2', '', haengt ? 'Das Spiel reagiert nicht mehr' : 'Das Spiel ist abgestürzt'),
                neu('p', '', 'AstrieOS hat es angehalten. Alles andere läuft weiter, gespeicherte Spielstände bleiben erhalten.'),
                ...(haengt ? [] : [fremd(neu('p', 'Spiel-grund', this.grund.slice(0, 300)))]),
                this._reihe([
                    ['Neu starten', () => this._neuStarten()],
                    ['Mod-Log ansehen', () => { log.hidden = !log.hidden; }],
                    ['Schließen', () => WindowManager.closeWindow(this.win.id)]
                ]),
                log
            ];
        }

        _reihe(knoepfe) {
            const reihe = neu('div', 'Spiel-knoepfe');
            reihe.append(...knoepfe.map(([text, aktion]) => {
                const knopf = neu('button', '', text);
                knopf.type = 'button';
                knopf.addEventListener('click', aktion);
                return knopf;
            }));
            return reihe;
        }

        _menueKnopf(nummer) {
            if (!this.menue) return;
            this.menue = null; // ein Doppelklick soll nicht zweimal zählen
            this.zeigen();
            this.fokus();
            this.senden({ was: 'knopf', nummer });
        }

        _neuStarten() {
            this.zustand = 'laedt';
            this.zeigen();
            AstrieMods.neuStarten(this.id);
        }

        // -------------------------------------------------------------- Ton

        _tonUmschalten() {
            const aus = { ...(window.Nutzerspeicher?.getSetting?.(TON, {}) || {}) };
            if (aus[this.id]) delete aus[this.id]; else aus[this.id] = true;
            window.Nutzerspeicher?.setSetting?.(TON, aus);
            if (aus[this.id]) { this.eintrag.toene.forEach(ton => ton.pause()); this.eintrag.toene.clear(); }
            this._tonZeigen();
        }

        _tonZeigen() {
            const aus = AstrieSpiel.stumm(this.id);
            this.tonKnopf.hidden = !this.eintrag.paket.manifest.erlaubnisse.includes('audio');
            this.tonKnopf.replaceChildren(zeichen(aus ? 'stumm' : 'ton'));
            const text = aus ? 'Ton an' : 'Ton aus';
            this.tonKnopf.title = text;
            this.tonKnopf.setAttribute('aria-label', text);
        }

        // -------------------------------------------------------------- Eingaben

        _eingabenHoeren(canvas) {
            const ort = event => {
                const r = canvas.getBoundingClientRect();
                return { x: (event.clientX - r.left) / r.width * this.einheiten.breite, y: (event.clientY - r.top) / r.height * this.einheiten.hoehe };
            };
            const nummer = id => {
                if (!this.finger.has(id)) {
                    const belegt = new Set(this.finger.values());
                    let n = 0;
                    while (belegt.has(n)) n++;
                    this.finger.set(id, n);
                }
                return this.finger.get(id);
            };
            const ende = event => {
                if (!this.finger.has(event.pointerId)) return;
                this._eingabe({ art: 'finger', id: nummer(event.pointerId), ...ort(event), phase: 2 }, true);
                this.finger.delete(event.pointerId);
            };
            canvas.addEventListener('pointerdown', event => {
                if (event.button !== 0) return;
                event.preventDefault();
                canvas.focus({ preventScroll: true });
                try { canvas.setPointerCapture(event.pointerId); } catch {}
                this._eingabe({ art: 'finger', id: nummer(event.pointerId), ...ort(event), phase: 0 }, true);
            });
            canvas.addEventListener('pointermove', event => {
                if (event.pointerType === 'mouse') this._eingabe({ art: 'maus', ...ort(event), da: true });
                if (this.finger.has(event.pointerId)) this._eingabe({ art: 'finger', id: nummer(event.pointerId), ...ort(event), phase: 1 });
            });
            canvas.addEventListener('pointerup', ende);
            canvas.addEventListener('pointercancel', ende);
            canvas.addEventListener('pointerleave', event => {
                if (event.pointerType === 'mouse') this._eingabe({ art: 'maus', x: 0, y: 0, da: false });
            });
            canvas.addEventListener('contextmenu', event => event.preventDefault());
            const taste = event => {
                const an = event.type === 'keydown';
                // Was das Spiel als gedrückt kennt, muss es auch loslassen dürfen, selbst wenn inzwischen Strg gehalten wird
                const losgelassen = !an && this.tasten.delete(event.code);
                if (!an && event.key === 'Meta') { // macOS meldet das Loslassen anderer Tasten nicht, solange ⌘ gehalten wird
                    this.tasten.forEach(code => this._eingabe({ art: 'taste', taste: code, an: false }, true));
                    this.tasten.clear();
                }
                // Kürzel des Systems und des Browsers bleiben, wo sie hingehören
                if (!losgelassen && (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.key) || event.key === 'Tab')) return;
                event.preventDefault();
                event.stopPropagation();
                if (event.repeat) return;
                if (event.key === 'Escape') { if (an) this.pause(); return; }
                if (an) this.tasten.add(event.code);
                else if (!losgelassen) return;
                this._eingabe({ art: 'taste', taste: event.code, an }, true);
            };
            canvas.addEventListener('keydown', taste);
            canvas.addEventListener('keyup', taste);
        }

        /** Bewegungen nur einmal pro Bild schicken, Drücken und Loslassen sofort – in der richtigen Reihenfolge. */
        _eingabe(e, sofort = false) {
            if (!this.aktiv || this.zustand !== 'bereit') return;
            if (!sofort) {
                const alt = this.eingaben.findIndex(x => x.art === e.art && x.id === e.id);
                if (alt >= 0) this.eingaben.splice(alt, 1);
            }
            this.eingaben.push(e);
            if (sofort) return this._eingabenSchicken();
            if (this._eingabeGeplant) return;
            this._eingabeGeplant = true;
            requestAnimationFrame(() => { this._eingabeGeplant = false; this._eingabenSchicken(); });
        }

        _eingabenSchicken() {
            if (!this.eingaben.length) return;
            this.senden({ was: 'eingabe', liste: this.eingaben });
            this.eingaben = [];
        }

        /** Das Spiel lässt bei einer Pause selbst alles los, hier nur die eigene Buchführung. */
        _allesLos() {
            this.eingaben = [];
            this.finger.clear();
            this.tasten.clear();
        }

        ende() {
            this.geschlossen = true;
            clearTimeout(this.grafikTimer);
            this.beobachter?.disconnect();
        }
    }

    const AstrieSpiel = {
        fenster: new Map(),     // Mod-ID → Spielfenster

        offen(id) { return this.fenster.has(id); },

        /** Spiel öffnen oder nach vorne holen. false = geht gerade nicht. */
        oeffnen(id) {
            const eintrag = AstrieMods.mods.get(id);
            if (!eintrag?.paket.manifest.spiel || !eintrag.paket.aktiv || !AstrieMods.darf(eintrag, 'spiel')) return false;
            const da = this.fenster.get(id);
            if (da) {
                if (da.win.minimized) WindowManager.restoreWindow(da.win.id); else WindowManager.focusWindow(da.win.id);
                da.fokus();
                return true;
            }
            // Die Fenstervorlage lädt AstrieOS erst mit dem ersten Fenster – das kann dieses hier sein.
            Promise.all([this._stil(), WindowManager.template || window.AstrieRuntime?.ensureWindowShell()]).then(() => {
                if (this.fenster.has(id)) return;
                const fenster = new Spielfenster(eintrag);
                this.fenster.set(id, fenster);
                if (!fenster.oeffnen()) { this.fenster.delete(id); return; }
                eintrag.abstuerze = 0;
                eintrag.naechsterStart = 0;
                AstrieMods._starten(eintrag);
            }).catch(error => {
                console.error('[Spiel] Fenster konnte nicht geöffnet werden:', error);
                window.Popup?.toast?.('Das Spielfenster konnte nicht geladen werden.', { title: eintrag.paket.manifest.name, type: 'error' });
            });
            return true;
        },

        /** Das Aussehen lädt erst mit dem ersten Spiel. */
        _stil() {
            return this._stilGeladen ||= new Promise(fertig => {
                const link = neu('link');
                link.rel = 'stylesheet';
                link.href = '/ui/Ui_css/Spiel.css';
                link.onload = link.onerror = fertig;
                document.head.append(link);
            });
        },

        /** Zurück-Geste am Handy: Läuft das Spiel gerade, dann nur pausieren (true). */
        zurueck(fensterId) {
            const fenster = [...this.fenster.values()].find(f => f.win?.id === fensterId);
            if (!fenster?.schicht.hidden) return false;
            fenster.pause();
            return true;
        },

        alleSchliessen() { [...this.fenster.values()].forEach(f => WindowManager.closeWindow(f.win.id)); },

        stumm(id) { return Boolean(window.Nutzerspeicher?.getSetting?.(TON, {})?.[id]); },

        // ---------------------------------------------------------------- Vom Mod-Kern

        neueFlaeche(id) {
            const fenster = this.fenster.get(id);
            if (!fenster) throw new Error('Das Spielfenster ist schon zu.');
            return fenster.neueFlaeche();
        },
        bereit(id) { this.fenster.get(id)?.bereit(); },
        gesperrt(id, grund) { this.fenster.get(id)?.gesperrt(grund); },
        absturz(id, grund) { this.fenster.get(id)?.absturz(grund); },
        vonMod(id, msg) { this.fenster.get(id)?.vonMod(msg); },

        /** Worker ist weg. Ausgeschaltet, entfernt oder ersetzt: Dann braucht es auch kein Fenster mehr. */
        beendet(eintrag) {
            const fenster = this.fenster.get(eintrag.id);
            if (fenster && (!eintrag.paket.aktiv || ['entfernt', 'ersetzt'].includes(eintrag.halt))) WindowManager.closeWindow(fenster.win.id);
        },

        _geschlossen(fensterId) {
            for (const [id, fenster] of this.fenster) {
                if (fenster.win?.id !== fensterId) continue;
                fenster.ende();
                this.fenster.delete(id);
                const { eintrag } = fenster;
                if (eintrag.halt === 'spielabsturz' || eintrag.halt === 'startfehler') eintrag.halt = '';
                if (eintrag.worker) AstrieMods._stoppen(eintrag, 'Bereit zum Spielen');
                else AstrieMods._pumpePlanen();
            }
        },

        init() {
            const pruefen = () => this.fenster.forEach(f => f.pruefen());
            window.addEventListener('astrie-window-closed', event => this._geschlossen(event.detail.id));
            window.addEventListener('astrie-window-minimized', pruefen);
            window.addEventListener('astrie-window-focused', event => {
                this.fenster.forEach(f => { if (f.win?.id === event.detail.id && !f.win.content.contains(document.activeElement)) f.fokus(); });
                pruefen();
            });
            document.addEventListener('visibilitychange', pruefen);
            window.addEventListener('blur', () => { fensterFokus = false; pruefen(); });
            window.addEventListener('focus', () => { fensterFokus = true; pruefen(); });
        }
    };

    window.AstrieSpiel = AstrieSpiel;
    AstrieSpiel.init();
})();
