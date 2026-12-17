/* Controller – Gamepads (USB oder Bluetooth) steuern AstrieOS.
 *
 * Erkennung: Browser melden einen Controller erst, wenn auf ihm eine Taste gedrückt wurde (Schutz vor
 * Fingerprinting). Dann zeigt AstrieOS seinen Namen („Xbox Wireless Controller“, „DualSense“ …) – vor allem
 * anderen, und je nach Einstellung startet danach der TV-Modus (JavaScript/TV/TV_modus.js).
 * Ob USB oder Bluetooth, verrät die Gamepad-API nicht; beides funktioniert gleich.
 *
 * Steuerung überall (auch ohne TV-Modus):
 *   Steuerkreuz / linker Stick  Fokus bewegen (räumlich: der nächste Knopf in der Richtung)
 *   ◀ ▶ auf einem Regler         Wert ändern
 *   A (✕)                        auswählen / klicken
 *   B (○)                        zurück: Popup, Menü, Einstellungen … schließen, Fenster minimieren
 *   LB / RB                      in den Einstellungen den Bereich wechseln
 *   ≡ (Start/Options/+)          Schnellmenü
 *   rechter Stick                scrollen
 *   Home (PS/Xbox)               TV-Startseite · zweimal: App-Wechsler · halten: Ein/Aus
 *   Ansicht (Share/⧉)            App-Wechsler
 * Tastatur (nur im TV-Modus und nie beim Tippen in ein Textfeld) – dieselben Tasten-Namen wie der Controller:
 *   Pfeile = Steuerkreuz, Enter/Leertaste = A, Esc/Rücktaste = B, Q/E = LB/RB, Bild↑/Bild↓ = LT/RT,
 *   X/Y = X/Y, M = Start, H = Home, W = Home zweimal, P = Home halten. Die Tastenhilfe zeigt dann Tastatur-Tasten.
 * Eigene Ebenen (TV-Ansichten, Bildschirmtastatur) melden sich mit Controller.ebeneAnmelden() an und
 * können Tasten selbst behandeln (taste) und „zurück“ selbst erledigen (zurueck).
 * Ebenen: Gesteuert wird immer die oberste offene Ebene (Popup vor Menü vor Einstellungen vor Fenster …). */
const Controller = {
    TASTEN: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'ANSICHT', 'START', 'LS', 'RS', 'HOCH', 'RUNTER', 'LINKS', 'RECHTS', 'HOME'],
    STICK_SCHWELLE: 0.55,
    WIEDERHOLEN_NACH: 380,
    WIEDERHOLEN_ALLE: 115,
    // Bekannte Hersteller (USB-Vendor-ID) und einzelne Modelle (Vendor-Product)
    HERSTELLER: { '045e': ['Microsoft', 'xbox'], '054c': ['Sony', 'playstation'], '057e': ['Nintendo', 'nintendo'], '28de': ['Valve', 'standard'], '2dc8': ['8BitDo', 'standard'], '046d': ['Logitech', 'standard'], '0f0d': ['HORI', 'standard'], '0e6f': ['PDP', 'standard'], '24c6': ['PowerA', 'xbox'] },
    MODELLE: {
        '054c-05c4': 'DualShock 4', '054c-09cc': 'DualShock 4', '054c-0ce6': 'DualSense', '054c-0df2': 'DualSense Edge',
        '045e-028e': 'Xbox 360 Controller', '045e-02d1': 'Xbox One Controller', '045e-02ea': 'Xbox One Controller', '045e-0b12': 'Xbox Series Controller',
        '045e-0b13': 'Xbox Wireless Controller', '045e-0b20': 'Xbox Wireless Controller', '045e-0b22': 'Xbox Elite Controller',
        '057e-2009': 'Switch Pro Controller', '057e-2006': 'Joy-Con (L)', '057e-2007': 'Joy-Con (R)', '28de-1102': 'Steam Controller', '28de-1205': 'Steam Deck'
    },

    pads: new Map(),      // index → { id, name, hersteller, art, vorher: boolean[] }
    HOME_HALTEN_MS: 650,
    HOME_DOPPELT_MS: 400,
    _eigene: [],          // angemeldete Ebenen: { art, el(), z, taste?(name), zurueck?() }
    fensterTasten: {},    // Fenster-ID → { taste?(name), zurueck?() } (z. B. der Browser)
    _home: null,          // { seit, gehalten }
    _homeTimer: 0,
    _stickZeit: 0,
    analog: null,
    _tastatur: false,     // zuletzt mit der Tastatur gesteuert → Tastenhilfe zeigt Tastatur-Tasten
    TASTATUR: {
        ArrowUp: 'HOCH', ArrowDown: 'RUNTER', ArrowLeft: 'LINKS', ArrowRight: 'RECHTS',
        Enter: 'A', ' ': 'A', Escape: 'B', Backspace: 'B',
        q: 'LB', e: 'RB', PageUp: 'LT', PageDown: 'RT', x: 'X', y: 'Y',
        m: 'START', h: 'HOME', w: 'HOME_DOPPELT', p: 'HOME_HALTEN'
    },         // (gamepad, dt) → true: Sticks/Steuerkreuz gehören gerade jemand anderem (osu!-Cursor)
    _letzteSchleife: 0,
    _frame: 0,
    _richtung: null,      // { name, seit, naechste }
    _fokus: null,

    // ------------------------------------------------------------------ Erkennung

    /** Aus der Gamepad-ID einen lesbaren Namen machen. Firefox: „054c-0ce6-DualSense Wireless Controller“,
     *  Chrome: „DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)“. */
    beschreiben(id) {
        const text = String(id || '');
        let vendor = text.match(/Vendor:\s*([0-9a-f]{4})/i)?.[1] || text.match(/^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i)?.[1] || '';
        let product = text.match(/Product:\s*([0-9a-f]{4})/i)?.[1] || text.match(/^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i)?.[2] || '';
        vendor = vendor.toLowerCase().padStart(4, '0');
        product = product.toLowerCase().padStart(4, '0');
        let name = text.replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '').replace(/\s*\((?:STANDARD GAMEPAD|Vendor)[^)]*\)\s*/gi, '').replace(/\s+/g, ' ').trim();
        // Linux/Firefox hängt oft den vollen Herstellernamen davor („Sony Interactive Entertainment Wireless Controller“)
        name = name.replace(/^(Sony (Interactive|Computer) Entertainment|Microsoft( Corporation)?|Nintendo Co\.?,? Ltd\.?|Valve Software|Logitech,? Inc\.?)\s+/i, '').trim();
        const [hersteller, art] = this.HERSTELLER[vendor] || ['', /xbox|xinput/i.test(text) ? 'xbox' : /dualsense|dualshock|playstation|wireless controller/i.test(text) && vendor === '054c' ? 'playstation' : 'standard'];
        const modell = this.MODELLE[`${vendor}-${product}`];
        // Generische Namen („Wireless Controller“, „Gamepad“) durch das bekannte Modell ersetzen
        if (modell && (!name || /^(wireless controller|controller|gamepad|usb gamepad|xinput.*)$/i.test(name))) name = modell;
        if (!name) name = modell || 'Controller';
        return { name: name.slice(0, 60), hersteller, art, modell: modell || '' };
    },

    /** Namen aller verbundenen Controller (für Einstellungen und TV-Modus). */
    namen() {
        return [...this.pads.values()].map(pad => pad.name);
    },

    _verbunden(gamepad) {
        const info = this.beschreiben(gamepad.id);
        this.pads.set(gamepad.index, { id: gamepad.id, ...info, vorher: gamepad.buttons.map(b => b.pressed) });
        window.dispatchEvent(new CustomEvent('astrie-controller', { detail: { ...info, ereignis: 'verbunden', index: gamepad.index } }));
        this._starten();
    },

    _getrennt(gamepad) {
        const pad = this.pads.get(gamepad.index);
        this.pads.delete(gamepad.index);
        if (pad) window.dispatchEvent(new CustomEvent('astrie-controller', { detail: { ereignis: 'getrennt', index: gamepad.index, name: pad.name, hersteller: pad.hersteller, art: pad.art } }));
        if (!this.pads.size) document.documentElement.classList.remove('controller-aktiv');
    },

    /** Art des zuletzt benutzten Controllers – bestimmt die Tasten-Symbole (A/B, ✕/○ …). */
    art() {
        if (this._tastatur) return 'tastatur';
        const letzter = this.pads.get(this._letzterIndex) || [...this.pads.values()][0];
        return letzter?.art || 'xbox';
    },

    /** Symbol für eine Taste passend zum Controller. */
    symbol(taste) {
        const art = this.art();
        const tabelle = {
            xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', START: '≡', ANSICHT: '⧉', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', HOME: 'Xbox' },
            playstation: { A: '✕', B: '○', X: '□', Y: '△', START: 'Options', ANSICHT: 'Share', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', HOME: 'PS' },
            nintendo: { A: 'B', B: 'A', X: 'Y', Y: 'X', START: '+', ANSICHT: '−', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', HOME: 'Home' },
            standard: { A: 'A', B: 'B', X: 'X', Y: 'Y', START: 'Start', ANSICHT: 'Select', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', HOME: 'Home' },
            tastatur: { A: 'Enter', B: 'Esc', X: 'X', Y: 'Y', START: 'M', ANSICHT: 'W', LB: 'Q', RB: 'E', LT: 'Bild↑', RT: 'Bild↓', HOME: 'H' }
        };
        return (tabelle[art] || tabelle.standard)[taste] || taste;
    },

    // ------------------------------------------------------------------ Abfrage

    _starten() {
        if (!this._frame) this._frame = requestAnimationFrame(t => this._schleife(t));
    },

    _schleife(jetzt) {
        this._frame = 0;
        if (!this.pads.size) return;
        const liste = navigator.getGamepads?.() || [];
        let richtung = null;
        const dt = Math.min(50, jetzt - (this._letzteSchleife || jetzt)) || 16;
        this._letzteSchleife = jetzt;
        for (const gamepad of liste) {
            if (!gamepad || !this.pads.has(gamepad.index)) continue;
            const pad = this.pads.get(gamepad.index);
            // Oberfläche ausgeblendet (Ui_ruhe.js): Der erste Druck holt sie nur zurück
            if (window.UiRuhe?.controller(gamepad)) {
                gamepad.buttons.forEach((knopf, i) => { pad.vorher[i] = knopf.pressed || knopf.value > 0.6; });
                continue;
            }
            gamepad.buttons.forEach((knopf, i) => {
                const gedrueckt = knopf.pressed || knopf.value > 0.6;
                if (i === 16) { this._homeTaste(gedrueckt, pad.vorher[i], jetzt); pad.vorher[i] = gedrueckt; return; }
                if (gedrueckt && !pad.vorher[i]) {
                    this._letzterIndex = gamepad.index;
                    this._eingabe(false);
                    const name = this.TASTEN[i]; // Standard-Belegung (fast alle Controller melden „standard“)
                    if (name && !['HOCH', 'RUNTER', 'LINKS', 'RECHTS'].includes(name)) this._taste(name);
                }
                pad.vorher[i] = gedrueckt;
            });
            if (this.analog?.(gamepad, dt)) continue;
            const b = gamepad.buttons;
            const [x = 0, y = 0] = gamepad.axes;
            if (b[12]?.pressed || y < -this.STICK_SCHWELLE) richtung = 'hoch';
            else if (b[13]?.pressed || y > this.STICK_SCHWELLE) richtung = 'runter';
            else if (b[14]?.pressed || x < -this.STICK_SCHWELLE) richtung = 'links';
            else if (b[15]?.pressed || x > this.STICK_SCHWELLE) richtung = 'rechts';
            if (richtung) { this._letzterIndex = gamepad.index; this._eingabe(false); }
            const [, , rx = 0, ry = 0] = gamepad.axes;
            if (Math.abs(rx) > 0.22 || Math.abs(ry) > 0.22) this._stick(rx, ry, jetzt);
        }
        // Richtung: sofort, dann nach kurzer Pause wiederholen, solange gehalten
        if (richtung) {
            if (this._richtung?.name !== richtung) {
                this._richtung = { name: richtung, naechste: jetzt + this.WIEDERHOLEN_NACH };
                this._benutzt();
                window.dispatchEvent(new CustomEvent('astrie-controller-taste', { detail: { taste: richtung.toUpperCase() } }));
                this.bewegen(richtung);
            } else if (jetzt >= this._richtung.naechste) {
                this._richtung.naechste = jetzt + this.WIEDERHOLEN_ALLE;
                this.bewegen(richtung);
            }
        } else {
            this._richtung = null;
        }
        this._frame = requestAnimationFrame(t => this._schleife(t));
    },

    /** Controller oder Tastatur – wechselt die Art, zeigt die Tastenhilfe die passenden Symbole. */
    _eingabe(tastatur) {
        if (this._tastatur === tastatur) return;
        this._tastatur = tastatur;
        window.dispatchEvent(new CustomEvent('astrie-eingabe', { detail: { art: this.art() } }));
    },

    /** Darf die Tastatur gerade steuern? Nur im TV-Modus oder wenn eine TV-Ebene offen ist. */
    _tastaturErlaubt() {
        return Boolean(window.TVModus?.aktiv || window.TVAnsichten?.offen?.() || window.TVTastatur?.offen?.());
    },

    _tastaturDruck(event) {
        if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || !this._tastaturErlaubt()) return;
        const ziel = event.target instanceof Element ? event.target : null;
        const schluck = () => { event.preventDefault(); event.stopPropagation(); };

        // Bildschirmtastatur offen: die echte Tastatur tippt hinein
        const ts = window.TVTastatur;
        if (ts?.offen?.()) {
            if (event.key === 'Backspace') { schluck(); ts.loeschen(); return; }
            if (event.key === 'Enter') { schluck(); ts.los(); return; }
            if (event.key === 'Escape') { schluck(); ts.schliessen(); return; }
            if (event.key.length === 1) { schluck(); ts.tippen(event.key); return; }
            // Pfeiltasten wandern weiter über die Tasten der Bildschirmtastatur
        }

        // In einem Textfeld gehört die Tastatur dem Feld – nur Esc holt den Fokus zurück in die Navigation
        const tippt = ziel?.matches?.('textarea, [contenteditable=""], [contenteditable="true"], input:not([type="range"], [type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="color"], [type="file"])');
        if (tippt) {
            if (event.key === 'Escape') {
                // Feld bleibt markiert, bekommt aber keinen echten Fokus mehr – sonst gehörten die Pfeile weiter dem Feld
                schluck();
                ziel.blur();
                this._eingabe(true);
                this._benutzt();
                this._fokus?.classList.remove('Ct-fokus');
                this._fokus = ziel;
                ziel.classList.add('Ct-fokus');
            }
            return;
        }

        const name = this.TASTATUR[event.key.length === 1 ? event.key.toLowerCase() : event.key];
        if (!name) return;
        schluck();
        this._eingabe(true);
        this._benutzt();
        const richtung = { HOCH: 'hoch', RUNTER: 'runter', LINKS: 'links', RECHTS: 'rechts' }[name];
        if (richtung) {
            if (!event.repeat) window.dispatchEvent(new CustomEvent('astrie-controller-taste', { detail: { taste: name } }));
            this.bewegen(richtung);
            return;
        }
        if (!event.repeat) this._taste(name);
    },

    /** Home: einmal = Startseite, zweimal = App-Wechsler, gehalten = Ein/Aus. */
    _homeTaste(gedrueckt, vorher, jetzt) {
        if (gedrueckt && !vorher) {
            this._home = { seit: jetzt, gehalten: false };
        } else if (gedrueckt && this._home && !this._home.gehalten && jetzt - this._home.seit >= this.HOME_HALTEN_MS) {
            this._home.gehalten = true;
            window.clearTimeout(this._homeTimer);
            this._homeTimer = 0;
            this._taste('HOME_HALTEN');
        } else if (!gedrueckt && vorher && this._home) {
            const gehalten = this._home.gehalten;
            this._home = null;
            if (gehalten) return;
            if (this._homeTimer) {
                window.clearTimeout(this._homeTimer);
                this._homeTimer = 0;
                this._taste('HOME_DOPPELT');
            } else {
                this._homeTimer = window.setTimeout(() => { this._homeTimer = 0; this._taste('HOME'); }, this.HOME_DOPPELT_MS);
            }
        }
    },

    /** Rechter Stick: scrollen (oder was die oberste Ebene damit macht). */
    _stick(x, y, jetzt) {
        const dt = Math.min(50, jetzt - (this._stickZeit || jetzt)) || 16;
        this._stickZeit = jetzt;
        window.setTimeout(() => { if (performance.now() - this._stickZeit > 120) this._stickZeit = 0; }, 150);
        const oben = this.ebene();
        if (oben.def?.stick?.(x, y, dt)) return;
        const kurve = v => Math.sign(v) * Math.max(0, Math.abs(v) - 0.22) / 0.78;
        const dy = kurve(y) * dt * 1.6;
        const dx = kurve(x) * dt * 1.6;
        const ziel = this._scrollbar(this._fokus?.isConnected && oben.el.contains(this._fokus) ? this._fokus : null, oben.el);
        if (ziel) ziel.scrollBy({ left: dx, top: dy, behavior: 'instant' });
    },

    _scrollbar(start, root) {
        const kann = el => {
            if (!el || el === document.documentElement) return false;
            const stil = getComputedStyle(el);
            return /(auto|scroll)/.test(stil.overflowY + stil.overflowX) && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2);
        };
        for (let el = start; el && el !== document.body; el = el.parentElement) if (kann(el)) return el;
        if (!root) return null;
        if (kann(root)) return root;
        return [...root.querySelectorAll('*')].find(kann) || null;
    },

    /** Eigene Ebene anmelden (TV-Ansichten, Bildschirmtastatur …). */
    ebeneAnmelden(def) {
        this._eigene = this._eigene.filter(d => d.art !== def.art);
        this._eigene.push(def);
    },

    _benutzt() {
        document.documentElement.classList.add('controller-aktiv');
    },

    _taste(name) {
        this._benutzt();
        // Zuerst darf der TV-Modus (Startseite, Schnellmenü, Verbunden-Karte) die Taste haben
        if (window.TVModus?.taste?.(name)) return;
        // Zenit am TV: Y = Zenit-Rad, LB/RB = Arbeitsfläche, X = Kachel-Übersicht … (JavaScript/Zenit/Zenit_tv.js)
        if (window.ZenitTV?.controllerTaste?.(name)) {
            window.dispatchEvent(new CustomEvent('astrie-controller-taste', { detail: { taste: name } }));
            return;
        }
        const oben = this.ebene();
        const fensterTasten = oben.art === 'fenster' ? this.fensterTasten[window.WindowManager?._activeId] : null;
        if (oben.def?.taste?.(name) || fensterTasten?.taste?.(name)) {
            window.dispatchEvent(new CustomEvent('astrie-controller-taste', { detail: { taste: name } }));
            return;
        }
        if (name === 'A') this.aktivieren();
        else if (name === 'B') this.zurueck();
        else if (name === 'LB' || name === 'RB') this._bereich(name === 'RB' ? 1 : -1);
        else if (name === 'START') window.TVModus?.schnellmenueUmschalten?.();
        else if (name === 'HOME') window.TVModus?.startseiteZeigen?.();
        else if (name === 'ANSICHT' || name === 'HOME_DOPPELT') window.TVAnsichten ? window.TVAnsichten.oeffnen('wechsler') : window.TVModus?.startseiteZeigen?.();
        else if (name === 'HOME_HALTEN') window.TVAnsichten ? window.TVAnsichten.oeffnen('einaus') : window.TVModus?.startseiteZeigen?.();
        window.dispatchEvent(new CustomEvent('astrie-controller-taste', { detail: { taste: name } }));
    },

    // ------------------------------------------------------------------ Ebenen

    /** Die oberste offene Ebene: { art, el }. */
    ebene() {
        const sichtbar = el => el && el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
        const kandidaten = [];
        const dazu = (art, el, z = null, def = null) => { if (sichtbar(el)) kandidaten.push({ art, el, def, z: z ?? (parseInt(getComputedStyle(el).zIndex, 10) || 0) }); };
        this._eigene.forEach(def => dazu(def.art, def.el?.(), def.z ?? null, def));
        if (window.Popup?.isOpen) dazu('popup', window.Popup.dialog, 11000000);
        dazu('verbunden', document.querySelector('.Tv-verbunden.ist-offen'), 12000000);
        dazu('menue', document.querySelector('.Mn.ist-offen'));
        dazu('schnellmenue', document.querySelector('.Tv-schnell-huelle.ist-offen'));
        dazu('gretter', document.querySelector('.Gretter-ui:not(.fertig)'));
        dazu('einstellungen', document.querySelector('.Einstellungen-placeholder.Open:not(.Of-im-fenster)'));
        dazu('nutzercenter', document.querySelector('.PLaceholder-nutzercenter.Open'));
        dazu('nutzercenter-orbit', document.querySelector('.On.Open:not(.Of-im-fenster)'));
        dazu('mediaplayer', document.querySelector('.Mediaplayer-placeholder.Open'));
        dazu('benachrichtigungen', document.querySelector('.Bn-panel.Open'));
        const wm = window.WindowManager;
        const fenster = wm?.windows?.[wm._activeId];
        if (fenster && !fenster.minimized) dazu('fenster', fenster.content, parseInt(fenster.content.style.zIndex, 10) || 500000);
        dazu('tv', document.querySelector('.Tv-start.ist-offen'));
        kandidaten.sort((a, b) => b.z - a.z);
        return kandidaten[0] || { art: 'desktop', el: document.body };
    },

    // ------------------------------------------------------------------ Fokus

    _fokussierbar(root) {
        const selektor = 'button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="button"], .Placeholder-btn, .Taskbar-app, .Topbar-btn';
        return [...root.querySelectorAll(selektor)].filter(el => {
            if (el.disabled || el.closest('[inert], [hidden], .Os-weg, .Os-versteckt')) return false;
            if (el.matches('.Placeholder-btn') && el.querySelector('input[type="range"], select')) return false; // der Regler selbst ist das Ziel
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) return false;
            if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) {
                // außerhalb des Bildschirms nur, wenn es in einem scrollbaren Bereich liegt (wird dann hineingescrollt)
                return Boolean(el.closest('.Einstellungen-scroll, .Os-nav, .Tv-reihe, .Tv-schnell, .Mn-innen, .Mn-launcher, [style*="overflow"]'));
            }
            const stil = getComputedStyle(el);
            return stil.visibility !== 'hidden' && stil.display !== 'none' && stil.pointerEvents !== 'none';
        });
    },

    fokussieren(el) {
        if (!el) return;
        this._fokus?.classList.remove('Ct-fokus');
        this._fokus = el;
        el.classList.add('Ct-fokus');
        try { el.focus({ preventScroll: true, focusVisible: true }); } catch { el.focus?.(); }
        el.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: window.Animationen?.ruhig?.() ? 'auto' : 'smooth' });
        window.TVModus?.fokusGeaendert?.(el);
        // Eigenes Ereignis: focusin kommt nicht immer (z. B. wenn das Browserfenster selbst gerade keinen Fokus hat)
        el.dispatchEvent(new CustomEvent('astrie-fokus', { bubbles: true }));
    },

    _aktuell(root) {
        const fokus = document.activeElement;
        if (fokus && fokus !== document.body && root.contains(fokus) && fokus.getClientRects().length) return fokus;
        if (this._fokus?.isConnected && root.contains(this._fokus)) return this._fokus;
        return null;
    },

    /** Räumliche Navigation: nächstes Element in Blickrichtung, quer Versetztes zählt doppelt. */
    bewegen(richtung) {
        const oben = this.ebene();
        // Eigene Ebenen dürfen die Pfeile selbst nehmen (z. B. Studio: gegriffenes Widget verschieben)
        if (oben.def?.bewegen?.(richtung)) return;
        const root = oben.el;
        const aktuell = this._aktuell(root);
        // Regler, Auswahllisten und Auswahl-Zeilen der Einstellungen: ◀ ▶ ändern den Wert
        if (aktuell && (richtung === 'links' || richtung === 'rechts')) {
            // Eigene Auswahl-Zeilen (z. B. TV-Anpassen) legen ihren Schritt selbst fest
            if (typeof aktuell.tvSchritt === 'function') return aktuell.tvSchritt(richtung === 'rechts' ? 1 : -1);
            if (aktuell.matches('input[type="range"]')) return this._regler(aktuell, richtung === 'rechts' ? 1 : -1);
            if (aktuell.matches('select')) return this._auswahl(aktuell, richtung === 'rechts' ? 1 : -1);
            if (aktuell.matches('[data-os-art="wahl"]') && !aktuell.disabled) return this._wahl(aktuell, richtung === 'rechts' ? 1 : -1);
            // Im TV-Modus zeigen Chip-Gruppen (Web-Render, FPS-Limit, Palette) nur den gewählten Chip als ◀ Wert ▶
            if (window.TVModus?.aktiv && aktuell.matches('.Os-chips .Placeholder-f-btn')) return this._chip(aktuell, richtung === 'rechts' ? 1 : -1);
        }
        const kandidaten = this._fokussierbar(root).filter(el => el !== aktuell);
        if (!kandidaten.length) return;
        // TV-Einstellungen: ▶ aus der Bereichsliste springt in die erste Zeile des Bereichs
        if (window.TVModus?.aktiv && richtung === 'rechts' && aktuell?.matches('.Os-nav-knopf')) {
            const erstes = kandidaten.find(el => el.closest('.Os-seite.an'));
            if (erstes) return this.fokussieren(erstes);
        }
        if (!aktuell) return this.fokussieren(this._erstes(root, kandidaten));
        const a = aktuell.getBoundingClientRect();
        const ax = a.left + a.width / 2;
        const ay = a.top + a.height / 2;
        let bestes = null;
        let punkte = Infinity;
        for (const el of kandidaten) {
            if (el.contains(aktuell) || aktuell.contains(el)) continue;
            const r = el.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            let haupt;
            let quer;
            if (richtung === 'rechts') { haupt = r.left - a.right; quer = Math.max(0, Math.max(r.top, a.top) - Math.min(r.bottom, a.bottom)) || 0; if (x <= ax + 1) continue; }
            else if (richtung === 'links') { haupt = a.left - r.right; quer = Math.max(0, Math.max(r.top, a.top) - Math.min(r.bottom, a.bottom)) || 0; if (x >= ax - 1) continue; }
            else if (richtung === 'runter') { haupt = r.top - a.bottom; quer = Math.max(0, Math.max(r.left, a.left) - Math.min(r.right, a.right)) || 0; if (y <= ay + 1) continue; }
            else { haupt = a.top - r.bottom; quer = Math.max(0, Math.max(r.left, a.left) - Math.min(r.right, a.right)) || 0; if (y >= ay - 1) continue; }
            // Überlappen in der Querachse = gleiche Zeile/Spalte → stark bevorzugt
            const wert = Math.max(-40, haupt) + quer * 2.5 + (quer ? 30 : 0);
            if (wert < punkte) { punkte = wert; bestes = el; }
        }
        if (bestes) this.fokussieren(bestes);
        else window.TVModus?.randErreicht?.(richtung);
    },

    _erstes(root, kandidaten) {
        // Bevorzugt: das gewählte/aktive Element der Ebene, sonst oben links
        const bevorzugt = kandidaten.find(el => el.matches('.Ct-start, .ist-gewaehlt, [aria-current="page"]'));
        return bevorzugt || [...kandidaten].sort((x, y) => {
                const a = x.getBoundingClientRect();
                const b = y.getBoundingClientRect();
                return (a.top - b.top) * 2 + (a.left - b.left);
            })[0];
    },

    // Auswahl-Zeilen schalten beim Klick nur vorwärts. Wo die Liste bekannt ist, geht ◀ auch rückwärts.
    RUECKWAERTS: [
        ['#Animationen-stufe', () => window.Animationen && [Animationen.STUFEN, Animationen.stufe(), v => Animationen.setzen(v)]],
        ['#Advent-schnee', () => window.Advent && [Advent.MENGEN, Advent.menge(), v => Advent.mengeSetzen(v)]],
        ['#Menue-stil', () => window.Menue && [Menue.STILE, Menue.stil(), v => Menue.setzen(v)]],
        ['#Intro-stil', () => window.Intro && [Intro.WAHL, Intro.wahl(), v => Intro.setzen(v)]],
        ['#Osu-hitsound-set', () => window.Osu && [Object.keys(Osu.HITSOUND_SETS), Osu.standardSet(), v => Osu.setStandardSet(v)]],
        ['#Osu-standard-skin', () => window.Osu && [Object.keys(Osu.STANDARD_SKINS), Osu.standardSkin(), v => Osu.setStandardSkin(v)]],
        ['#Tv-modus', () => window.TVModus && [TVModus.MODI, TVModus.modus(), v => TVModus.modusSetzen(v)]],
        ['[data-render-quality-label]', () => window.RenderQualitaet && [RenderQualitaet.MODES, RenderQualitaet.mode, v => RenderQualitaet.setMode(v)]]
    ],

    _wahl(zeile, richtung) {
        if (richtung < 0) {
            const eintrag = this.RUECKWAERTS.find(([selektor]) => zeile.matches(selektor) || zeile.querySelector(selektor));
            const daten = eintrag?.[1]();
            if (daten) {
                const [liste, jetzt, setzen] = daten;
                const i = liste.indexOf(jetzt);
                setzen(liste[(i - 1 + liste.length) % liste.length]);
                try { window.Sound?.play?.('default-select'); } catch { /* egal */ }
                return;
            }
        }
        zeile.click(); // vorwärts (bei zwei Werten ist das auch rückwärts)
    },

    _chip(chip, richtung) {
        const liste = [...chip.parentElement.querySelectorAll('.Placeholder-f-btn')].filter(c => !c.disabled && !c.hidden);
        const jetzt = liste.findIndex(c => c.getAttribute('aria-pressed') === 'true');
        const naechster = liste[((jetzt < 0 ? liste.indexOf(chip) : jetzt) + richtung + liste.length) % liste.length];
        if (!naechster) return;
        naechster.click();
        // Der alte Chip wird unsichtbar – Fokus wandert mit, sobald der neue gezeigt wird
        requestAnimationFrame(() => this.fokussieren(naechster.getClientRects().length ? naechster : chip));
    },

    _regler(input, richtung) {
        const min = Number(input.min) || 0;
        const max = Number(input.max) || 100;
        const schritt = Number(input.step) > 0 ? Number(input.step) : 1;
        const sprung = Math.max(schritt, Math.round((max - min) / 40 / schritt) * schritt);
        input.value = String(Math.max(min, Math.min(max, Number(input.value) + richtung * sprung)));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    },

    _auswahl(select, richtung) {
        const i = Math.max(0, Math.min(select.options.length - 1, select.selectedIndex + richtung));
        if (i === select.selectedIndex) return;
        select.selectedIndex = i;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    },

    aktivieren() {
        const { el: root } = this.ebene();
        const aktuell = this._aktuell(root);
        if (!aktuell) return this.bewegen('runter');
        if (aktuell.matches('input[type="range"]')) return;
        if (aktuell.matches('select')) return this._auswahl(aktuell, 1);
        if (aktuell.matches('input[type="checkbox"], input[type="radio"]')) return aktuell.click();
        if (aktuell.matches('input, textarea')) {
            if (window.TVTastatur && !this._tastatur && !aktuell.readOnly && !aktuell.matches('[type="number"], [type="color"], [type="file"], [type="date"], [type="time"]')) return window.TVTastatur.oeffnen(aktuell);
            return aktuell.focus();
        }
        aktuell.click();
    },

    zurueck() {
        const { art, def } = this.ebene();
        const wm = window.WindowManager;
        if (def?.zurueck) {
            def.zurueck();
            window.setTimeout(() => {
                const { el, art: neu } = this.ebene();
                if (neu === 'tv') return window.TVModus?._fokusZurueck?.(); // letzte Kachel der Startseite
                if (!this._aktuell(el)) this.bewegen('runter');
            }, 220);
            return;
        }
        if (art === 'fenster' && this.fensterTasten[wm?._activeId]?.zurueck?.()) return;
        switch (art) {
            case 'popup': window.Popup?._dismiss?.(); break;
            case 'verbunden': window.TVModus?.verbundenZu?.(true); break;
            case 'menue': window.Menue?.schliessen?.(); break;
            case 'schnellmenue': window.TVModus?.schnellmenueZu?.(); break;
            case 'einstellungen': {
                const O = window.Orbit;
                const suche = O?.osSuche;
                const nav = O?.osNavKnoepfe?.[O.osSeiteAktiv];
                const imInhalt = this._fokus?.closest?.('.Einstellungen-scroll');
                if (suche?.value) { suche.value = ''; O._osSuchen(''); }
                else if (imInhalt && nav) { this.fokussieren(nav); return; } // erst zurück in die Bereichsliste
                else window.placeholder_setting?.();
                break;
            }
            case 'nutzercenter': window.placeholder_user?.(); break;
            case 'nutzercenter-orbit': window.Orbit?.nutzercenterSchliessen?.(); break;
            case 'mediaplayer': window.mediaplayer_user?.(); break;
            case 'benachrichtigungen': window.Benachrichtigungen?.panelUmschalten?.(false); break;
            case 'fenster': if (wm?._activeId) wm.minimizeWindow(wm._activeId); break;
            case 'gretter': break; // Sperrbildschirm: B tut nichts
            default: if (window.TVModus?.aktiv) window.TVModus.startseiteZeigen();
        }
        window.setTimeout(() => {
            const { el, art: neu } = this.ebene();
            if (neu === 'tv') return window.TVModus?._fokusZurueck?.(); // letzte Kachel der Startseite
            if (!this._aktuell(el)) this.bewegen('runter');
        }, 220);
    },

    /** LB/RB: in den Einstellungen den Bereich wechseln. */
    _bereich(schritt) {
        const O = window.Orbit;
        const offen = document.querySelector('.Einstellungen-placeholder.Open');
        if (!O?.osNavKnoepfe || !offen) return;
        const ids = Object.keys(O.osNavKnoepfe);
        const i = ids.indexOf(O.osSeiteAktiv);
        O._osSeite(ids[(i + schritt + ids.length) % ids.length]);
        this.fokussieren(O.osNavKnoepfe[O.osSeiteAktiv]);
    },

    // ------------------------------------------------------------------ Start

    init() {
        // Tastatur: Capture-Phase, damit Popups & Co. Enter/Esc nicht doppelt verarbeiten
        window.addEventListener('keydown', event => this._tastaturDruck(event), true);
        if (!('getGamepads' in navigator)) return;
        window.addEventListener('gamepadconnected', event => this._verbunden(event.gamepad));
        window.addEventListener('gamepaddisconnected', event => this._getrennt(event.gamepad));
        // Maus oder Tastatur benutzt → Controller-Fokusring ausblenden
        const weg = () => {
            if (!document.documentElement.classList.contains('controller-aktiv')) return;
            document.documentElement.classList.remove('controller-aktiv');
        };
        window.addEventListener('pointermove', event => { if (event.movementX || event.movementY) weg(); }, { passive: true });
        window.addEventListener('pointerdown', weg, { passive: true });
        // Schon verbundene Controller (z. B. nach Neuladen) übernehmen
        (navigator.getGamepads?.() || []).forEach(gamepad => { if (gamepad) this._verbunden(gamepad); });
    }
};

window.Controller = Controller;
Controller.init();
