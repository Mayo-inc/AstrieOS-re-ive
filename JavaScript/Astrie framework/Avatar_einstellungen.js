// Astrie framework – Avatar: Modell-Einstellungen, wie in VTube Studio.
//
// Gehört zu Avatar.js (lädt mit den Live2D-Bibliotheken) und erweitert AstrieAvatar um:
//   - Physik:     an/aus, Stärke (Haare/Kleidung schwingen mehr oder weniger), Wind
//   - Toggles:    Ausdrücke (.exp3.json / .exp.json) und einzelne Parameter an/aus – mehrere gleichzeitig,
//                 mit Ein-/Ausblenden und Tastenkürzel (Alt+…). Aus VTube-Studio-Ordnern werden die
//                 „ToggleExpression“-Hotkeys übernommen.
//   - Tracking:   Empfindlichkeit für Kopf, Augen, Mund, Glättung, spiegeln; Lip-Sync-Schwelle und -Verstärkung
//   - Aussehen:   Leerlauf-Bewegung, Atmen, Blinzeln; spiegeln, drehen, Deckkraft; Parameter festhalten
//   - Untertitel: Sprache und Anzeige der Live-Untertitel (gilt für alle Modelle, siehe Avatar_untertitel.js)
// Gespeichert pro Modell im Nutzerspeicher („avatarModelle“), Schlüssel = AstrieAvatar.schluessel
// (bib:<id> für eigene Modelle, mod:<mod-id>:<pfad> für das Modell einer Mod).
Object.assign(window.AstrieAvatar, {
    KONFIG: 'avatarModelle',
    UNTERTITEL_KONFIG: 'avatarUntertitel',
    MAX_TOGGLES: 24,
    MAX_FEST: 24,

    standardKonfig() {
        return {
            physik: { an: true, staerke: 1, wind: 0 },
            toggles: [],
            tracking: { kopf: 1, augen: 1, mund: 1, glaettung: 0.5, spiegeln: true },
            lipsync: { schwelle: 6, verstaerkung: 1 },
            bewegung: { idle: true, atmen: true, blinzeln: true },
            aussehen: { spiegeln: false, drehung: 0, deckkraft: 1 },
            parameter: {}
        };
    },

    _alleKonfigs() {
        const alle = window.Nutzerspeicher?.getSetting?.(this.KONFIG, null);
        return alle && typeof alle === 'object' ? alle : {};
    },

    /** Gespeicherte Einstellungen + Standardwerte (eine Ebene tief zusammengeführt). */
    _konfigLesen(schluessel) {
        const std = this.standardKonfig();
        const roh = schluessel ? this._alleKonfigs()[schluessel] : null;
        if (!roh || typeof roh !== 'object') return { ...std, neu: true };
        const k = { ...std };
        ['physik', 'tracking', 'lipsync', 'bewegung', 'aussehen'].forEach(teil => { k[teil] = { ...std[teil], ...(roh[teil] || {}) }; });
        k.toggles = Array.isArray(roh.toggles) ? roh.toggles.slice(0, this.MAX_TOGGLES) : [];
        k.parameter = roh.parameter && typeof roh.parameter === 'object' ? { ...roh.parameter } : {};
        return k;
    },

    _konfigSpeichern() {
        if (!this.schluessel || !this._k) return;
        window.clearTimeout(this._konfigTimer);
        const schluessel = this.schluessel;
        const k = this._k;
        this._konfigTimer = window.setTimeout(() => {
            const alle = this._alleKonfigs();
            const { neu, ...speichern } = k;
            alle[schluessel] = speichern;
            window.Nutzerspeicher?.setSetting?.(this.KONFIG, alle);
        }, 250);
    },

    _konfigLoeschen(schluessel) {
        const alle = this._alleKonfigs();
        if (!(schluessel in alle)) return;
        delete alle[schluessel];
        window.Nutzerspeicher?.setSetting?.(this.KONFIG, alle);
    },

    /** Nach jedem Laden: Einstellungen des Modells holen und ans Modell hängen. */
    async _konfigAnwenden() {
        this._k = this._konfigLesen(this.schluessel);
        if (this._k.neu) {
            // Erstes Mal: Toggles aus VTube Studio übernehmen
            this._vtsToggles.slice(0, this.MAX_TOGGLES).forEach(t => this._k.toggles.push({ id: this._neueId(), name: t.name, art: 'ausdruck', ausdruck: t.ausdruck, an: false, taste: null }));
            delete this._k.neu;
            if (this._k.toggles.length) this._konfigSpeichern();
        }
        this._toggleGewicht = new Map(this._k.toggles.map(t => [t.id, t.an ? 1 : 0]));
        this._ausdruckCache = new Map();
        this._physikEinhaengen();
        this._toggleEinhaengen();
        this._bewegungAnwenden();
        this._tastenBinden();
        this._k.toggles.filter(t => t.an && t.art === 'ausdruck').forEach(t => this._ausdruckLaden(t.ausdruck));
        if (this._panel && !this._panel.hidden) this._panelBauen();
    },

    // ------------------------------------------------------------------ Physik

    _physikEinhaengen() {
        const ph = this.modell?.internalModel?.physics;
        if (!ph || this._legacy || ph._astrie || typeof ph.evaluate !== 'function') return;
        ph._astrie = true;
        const original = ph.evaluate.bind(ph);
        ph.evaluate = (model, dt) => {
            const k = this._k?.physik;
            if (!k) return original(model, dt);
            if (k.an === false) return undefined;
            const opt = ph.getOption?.();
            if (opt?.wind) opt.wind.x = Number(k.wind) || 0;
            const staerke = k.staerke ?? 1;
            if (Math.abs(staerke - 1) < 0.01) return original(model, dt);
            // Physik schreibt Ausgabe-Parameter: nur deren Änderung verstärken/abschwächen
            const p = model.getModel().parameters;
            const werte = p.values;
            const vorher = werte.slice();
            original(model, dt);
            for (let i = 0; i < werte.length; i++) {
                if (werte[i] === vorher[i]) continue;
                werte[i] = Math.max(p.minimumValues[i], Math.min(p.maximumValues[i], vorher[i] + (werte[i] - vorher[i]) * staerke));
            }
            return undefined;
        };
    },

    // ------------------------------------------------------------------ Bewegung: Leerlauf, Atmen, Blinzeln

    _bewegungAnwenden() {
        const im = this.modell?.internalModel;
        if (!im) return;
        const b = this._k.bewegung;
        if (!im._astrieOriginal) {
            im._astrieOriginal = { blinzeln: im.eyeBlink, atmen: im.updateNaturalMovements, idle: im.motionManager?.groups?.idle };
        }
        const o = im._astrieOriginal;
        im.eyeBlink = b.blinzeln ? o.blinzeln : undefined;
        im.updateNaturalMovements = b.atmen ? o.atmen : () => {};
        const mm = im.motionManager;
        if (mm?.groups) {
            const aus = '\u0000keine';
            if (b.idle) mm.groups.idle = o.idle;
            else if (mm.groups.idle !== aus) {
                mm.groups.idle = aus;
                mm.stopAllMotions?.();
            }
        }
    },

    // ------------------------------------------------------------------ Toggles

    /** Toggles wirken direkt nach saveParameters: jedes Bild neu auf die Werte der Bewegung, ohne sich aufzusummieren. */
    _toggleEinhaengen() {
        const core = this.modell?.internalModel?.coreModel;
        const name = this._legacy ? 'saveParam' : 'saveParameters';
        if (!core || typeof core[name] !== 'function' || core._astrieToggles) return;
        core._astrieToggles = true;
        const original = core[name].bind(core);
        core[name] = (...args) => {
            const r = original(...args);
            try { this._togglesAnwenden(); } catch (error) { console.warn('[Avatar] Toggle:', error); }
            return r;
        };
    },

    _wertLesen(id) {
        const core = this.modell.internalModel.coreModel;
        if (this._legacy) return core.getParamFloat(this._grundwerte[id]?.id || id);
        const g = this._grundwerte[id];
        return g ? core.getParameterValueByIndex(g.index) : null;
    },

    _wertSchreiben(id, wert) {
        const core = this.modell.internalModel.coreModel;
        if (this._legacy) { core.setParamFloat(this._grundwerte[id]?.id || id, wert); return; }
        const g = this._grundwerte[id];
        if (g) core.setParameterValueByIndex(g.index, Math.max(g.min, Math.min(g.max, wert)));
    },

    _togglesAnwenden() {
        const toggles = this._k?.toggles;
        if (!toggles?.length || !this.modell) return;
        const jetzt = performance.now();
        const dt = Math.min(0.1, (jetzt - (this._toggleZeit || jetzt)) / 1000);
        this._toggleZeit = jetzt;
        toggles.forEach(t => {
            const ziel = t.an ? 1 : 0;
            let g = this._toggleGewicht.get(t.id) ?? 0;
            const daten = t.art === 'ausdruck' ? this._ausdruckCache.get(t.ausdruck) : null;
            const fade = Math.max(0.05, (t.an ? daten?.rein : daten?.raus) ?? 0.25);
            g = ziel > g ? Math.min(1, g + dt / fade) : Math.max(0, g - dt / fade);
            this._toggleGewicht.set(t.id, g);
            if (g <= 0) return;
            if (t.art === 'parameter') {
                const v = this._wertLesen(t.parameter);
                if (v != null) this._wertSchreiben(t.parameter, v + (t.wert - v) * g);
                return;
            }
            if (!daten || daten === 'laedt') { if (!daten) this._ausdruckLaden(t.ausdruck); return; }
            daten.parameter.forEach(p => {
                const v = this._wertLesen(p.id);
                if (v == null) return;
                if (p.blend === 'mul') this._wertSchreiben(p.id, v * (1 + (p.wert - 1) * g));
                else if (p.blend === 'set') this._wertSchreiben(p.id, v + (p.wert - v) * g);
                else this._wertSchreiben(p.id, v + p.wert * g);
            });
        });
    },

    /** .exp3.json (Cubism 3+) oder .exp.json (Cubism 2) lesen → { parameter: [{ id, wert, blend }], rein, raus } */
    async _ausdruckLaden(name) {
        if (this._ausdruckCache.has(name)) return;
        const blob = this._ausdruckDateien?.[name];
        if (!blob) { this._ausdruckCache.set(name, { parameter: [], rein: 0.25, raus: 0.25 }); return; }
        this._ausdruckCache.set(name, 'laedt');
        const cache = this._ausdruckCache;
        try {
            const j = await this._json(blob);
            let daten;
            if (Array.isArray(j?.Parameters)) {
                daten = {
                    parameter: j.Parameters.slice(0, 200).map(p => ({
                        id: String(p.Id),
                        wert: Number(p.Value) || 0,
                        blend: /^multiply$/i.test(p.Blend) ? 'mul' : /^overwrite$/i.test(p.Blend) ? 'set' : 'add'
                    })),
                    rein: Number.isFinite(j.FadeInTime) ? j.FadeInTime : 0.25,
                    raus: Number.isFinite(j.FadeOutTime) ? j.FadeOutTime : 0.25
                };
            } else {
                // Cubism 2: { params: [{ id, val, def, calc: add | mult | set }], fade_in/fade_out in ms }
                daten = {
                    parameter: (Array.isArray(j?.params) ? j.params : []).slice(0, 200).map(p => {
                        const calc = String(p.calc || 'add');
                        const val = Number(p.val) || 0;
                        if (calc === 'mult') return { id: String(p.id), wert: val / (Number(p.def) || 1), blend: 'mul' };
                        if (calc === 'set') return { id: String(p.id), wert: val, blend: 'set' };
                        return { id: String(p.id), wert: val - (Number(p.def) || 0), blend: 'add' };
                    }),
                    rein: Number.isFinite(j?.fade_in) ? j.fade_in / 1000 : 0.25,
                    raus: Number.isFinite(j?.fade_out) ? j.fade_out / 1000 : 0.25
                };
            }
            if (cache === this._ausdruckCache) cache.set(name, daten);
        } catch {
            if (cache === this._ausdruckCache) cache.set(name, { parameter: [], rein: 0.25, raus: 0.25 });
        }
    },

    /** Toggle per Name oder id schalten (an = true/false, sonst umschalten). → neuer Zustand */
    toggle(nameOderId, an) {
        const t = (this._k?.toggles || []).find(x => x.id === nameOderId) || (this._k?.toggles || []).find(x => x.name === nameOderId)
            || (this._k?.toggles || []).find(x => x.name.toLowerCase() === String(nameOderId).toLowerCase());
        if (!t) throw new Error(`Kein Toggle „${nameOderId}“ (${(this._k?.toggles || []).map(x => x.name).join(', ') || 'keine – in den Modell-Einstellungen anlegen'}).`);
        t.an = an == null ? !t.an : Boolean(an);
        if (t.art === 'ausdruck') this._ausdruckLaden(t.ausdruck);
        this._konfigSpeichern();
        this._panelToggleZeigen?.(t);
        this._melden('avatar.toggle', { name: t.name, an: t.an });
        return t.an;
    },

    // Tastenkürzel für Toggles: wie bei Mods nur mit Alt (Strg/Umschalt dürfen dazu)
    _kombi(event) {
        const taste = /^(Key|Digit|Numpad)([A-Z0-9])$/.exec(event.code || '')?.[2];
        if (!taste || !event.altKey) return null;
        return [event.ctrlKey && 'Strg', 'Alt', event.shiftKey && 'Umschalt', taste].filter(Boolean).join('+');
    },

    _tastenBinden() {
        if (this._tastenGebunden) return;
        this._tastenGebunden = true;
        window.addEventListener('keydown', event => {
            if (this._tasteAufnehmen) {
                // Panel wartet auf ein Kürzel
                if (event.key === 'Escape') { this._tasteAufnehmen(null); event.preventDefault(); return; }
                const kombi = this._kombi(event);
                if (kombi) { event.preventDefault(); event.stopPropagation(); this._tasteAufnehmen(kombi); }
                return;
            }
            if (!this.modell || !this.sichtbar || event.repeat || !event.altKey) return;
            if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
            const kombi = this._kombi(event);
            const treffer = kombi && this._k?.toggles.filter(t => t.taste === kombi);
            if (!treffer?.length) return;
            event.preventDefault();
            treffer.forEach(t => this.toggle(t.id));
        }, true);
    },

    // ------------------------------------------------------------------ Panel

    einstellungenOeffnen(reiter) {
        if (!this.modell) throw new Error('Erst ein Modell wählen – die Einstellungen gehören zum Modell.');
        if (!this._panel) this._panelErstellen();
        if (reiter) this._reiter = reiter;
        this._panelBauen();
        this._panel.hidden = false;
        this._panel.querySelector('.Astrie-avatar-panel-zu')?.focus();
    },

    einstellungenSchliessen() {
        if (this._panel) this._panel.hidden = true;
        this._tasteAufnehmen?.(null);
    },

    _panelErstellen() {
        const panel = document.createElement('section');
        panel.className = 'Astrie-avatar-panel';
        panel.hidden = true;
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Modell-Einstellungen');
        panel.addEventListener('keydown', event => { if (event.key === 'Escape' && !this._tasteAufnehmen) this.einstellungenSchliessen(); });
        document.body.append(panel);
        this._panel = panel;
        this._reiter ||= 'physik';
    },

    REITER: [
        ['physik', 'Physik'],
        ['toggles', 'Toggles'],
        ['tracking', 'Tracking'],
        ['aussehen', 'Aussehen'],
        ['untertitel', 'Untertitel']
    ],

    _panelBauen() {
        const panel = this._panel;
        if (!panel || !this._k) return;
        const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
        panel.replaceChildren();

        const kopf = el('header', 'Astrie-avatar-panel-kopf');
        const titel = el('div', 'Astrie-avatar-panel-titel');
        titel.append(el('b', null, this.format?.name || 'Modell'), el('small', null, `Cubism ${this.format?.cubism || '?'} · ${this.quelle === 'mod' ? `Modell von „${this.besitzer?.name || 'Mod'}“` : 'eigenes Modell'}`));
        const zu = el('button', 'Astrie-avatar-panel-zu', '×');
        zu.type = 'button';
        zu.title = 'Schließen';
        zu.setAttribute('aria-label', 'Schließen');
        zu.addEventListener('click', () => this.einstellungenSchliessen());
        kopf.append(titel, zu);

        const reiter = el('nav', 'Astrie-avatar-panel-reiter');
        reiter.setAttribute('role', 'tablist');
        this.REITER.forEach(([id, name]) => {
            const b = el('button', id === this._reiter ? 'an' : '', name);
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', String(id === this._reiter));
            b.addEventListener('click', () => { this._reiter = id; this._panelBauen(); });
            reiter.append(b);
        });

        const inhalt = el('div', 'Astrie-avatar-panel-inhalt');
        inhalt.setAttribute('role', 'tabpanel');
        const f = this._felder(inhalt, el);
        ({
            physik: () => this._reiterPhysik(f, el, inhalt),
            toggles: () => this._reiterToggles(f, el, inhalt),
            tracking: () => this._reiterTracking(f, el),
            aussehen: () => this._reiterAussehen(f, el, inhalt),
            untertitel: () => this._reiterUntertitel(f, el, inhalt)
        })[this._reiter]?.();

        const fuss = el('footer', 'Astrie-avatar-panel-fuss');
        if (this._reiter !== 'untertitel') {
            const zurueck = el('button', null, 'Alles für dieses Modell zurücksetzen');
            zurueck.type = 'button';
            zurueck.addEventListener('click', async () => {
                const ok = await window.Popup?.confirm?.('Physik, Toggles, Tracking und Aussehen dieses Modells auf Standard zurücksetzen?', { title: 'Modell-Einstellungen', confirmLabel: 'Zurücksetzen' });
                if (!ok) return;
                this._konfigLoeschen(this.schluessel);
                await this._konfigAnwenden();
                this._layout();
                this._panelBauen();
            });
            fuss.append(zurueck);
        }
        if (!this.schluessel) fuss.append(el('small', null, 'Hinweis: Für dieses Modell wird nichts gespeichert.'));
        panel.append(kopf, reiter, inhalt, fuss);
    },

    /** Bausteine für die Reiter: Schalter, Regler, Auswahl, Hinweis. */
    _felder(ziel, el) {
        const zeile = (label, steuer, hilfe) => {
            const z = el('label', 'Astrie-avatar-feld');
            const text = el('span', 'Astrie-avatar-feld-text', label);
            if (hilfe) text.append(el('small', null, hilfe));
            z.append(text, steuer);
            ziel.append(z);
            return z;
        };
        const aendern = (fn, layout) => { fn(); this._konfigSpeichern(); if (layout) this._layout(); };
        return {
            ueberschrift: text => ziel.append(el('h3', null, text)),
            hinweis: text => ziel.append(el('p', 'Astrie-avatar-hinweis', text)),
            schalter: (label, get, set, { hilfe, layout } = {}) => {
                const c = el('input');
                c.type = 'checkbox';
                c.className = 'Astrie-avatar-schalter';
                c.checked = Boolean(get());
                c.addEventListener('change', () => aendern(() => set(c.checked), layout));
                return zeile(label, c, hilfe);
            },
            regler: (label, min, max, schritt, get, set, { format = v => v.toFixed(2), hilfe, layout } = {}) => {
                const box = el('span', 'Astrie-avatar-regler');
                const r = el('input');
                r.type = 'range';
                r.min = min; r.max = max; r.step = schritt;
                r.value = get();
                const wert = el('output', null, format(Number(r.value)));
                r.addEventListener('input', () => { wert.textContent = format(Number(r.value)); aendern(() => set(Number(r.value)), layout); });
                box.append(r, wert);
                return zeile(label, box, hilfe);
            },
            auswahl: (label, optionen, get, set, { hilfe } = {}) => {
                const s = el('select');
                optionen.forEach(([wert, text]) => { const o = el('option', null, text); o.value = wert; s.append(o); });
                s.value = get();
                s.addEventListener('change', () => aendern(() => set(s.value)));
                return zeile(label, s, hilfe);
            }
        };
    },

    _reiterPhysik(f) {
        const k = this._k.physik;
        if (this._legacy) { f.hinweis('Cubism-2-Modelle: Physik lässt sich hier nicht einstellen.'); return; }
        if (!this.modell.internalModel.physics) { f.hinweis('Dieses Modell hat keine Physik-Datei (.physics3.json).'); return; }
        f.schalter('Physik', () => k.an, v => { k.an = v; }, { hilfe: 'Haare, Kleidung, Accessoires schwingen mit' });
        f.regler('Stärke', 0, 2, 0.05, () => k.staerke, v => { k.staerke = v; }, { format: v => `${Math.round(v * 100)} %`, hilfe: 'weniger oder mehr Schwung' });
        f.regler('Wind', -1, 1, 0.05, () => k.wind, v => { k.wind = v; }, { format: v => (Math.abs(v) < 0.01 ? 'kein' : `${v < 0 ? '← ' : ''}${Math.round(Math.abs(v) * 100)} %${v > 0 ? ' →' : ''}`), hilfe: 'weht von der Seite' });
    },

    _reiterToggles(f, el, ziel) {
        const toggles = this._k.toggles;
        const ausdruecke = Object.keys(this._ausdruckDateien || {});
        f.hinweis('Ausdrücke und Parameter an- und ausschalten, auch mehrere gleichzeitig (z. B. Brille, Outfit, Tränen). Tastenkürzel gehen mit Alt.');
        const liste = el('div', 'Astrie-avatar-toggles');
        this._toggleZeilen = new Map();
        toggles.forEach(t => {
            const z = el('div', 'Astrie-avatar-toggle');
            const c = el('input');
            c.type = 'checkbox';
            c.className = 'Astrie-avatar-schalter';
            c.checked = t.an;
            c.setAttribute('aria-label', `${t.name} an/aus`);
            c.addEventListener('change', () => this.toggle(t.id, c.checked));
            const name = el('input', 'Astrie-avatar-toggle-name');
            name.value = t.name;
            name.maxLength = 40;
            name.setAttribute('aria-label', 'Name');
            name.addEventListener('change', () => { t.name = name.value.trim().slice(0, 40) || t.name; this._konfigSpeichern(); });
            const was = el('small', null, t.art === 'ausdruck' ? `Ausdruck: ${t.ausdruck}${ausdruecke.includes(t.ausdruck) ? '' : ' (fehlt)'}` : `${t.parameter} → ${t.wert}`);
            const mitte = el('span', 'Astrie-avatar-toggle-mitte');
            mitte.append(name, was);
            const taste = el('button', 'Astrie-avatar-taste', t.taste || 'Taste…');
            taste.type = 'button';
            taste.title = 'Tastenkürzel festlegen (Alt + Buchstabe/Zahl)';
            taste.addEventListener('click', () => {
                taste.textContent = 'Alt + …';
                taste.classList.add('wartet');
                this._tasteAufnehmen = kombi => {
                    this._tasteAufnehmen = null;
                    taste.classList.remove('wartet');
                    if (kombi) t.taste = kombi === t.taste ? null : kombi;
                    taste.textContent = t.taste || 'Taste…';
                    this._konfigSpeichern();
                };
            });
            const weg = el('button', 'Astrie-avatar-weg', '×');
            weg.type = 'button';
            weg.title = `„${t.name}“ entfernen`;
            weg.setAttribute('aria-label', weg.title);
            weg.addEventListener('click', () => {
                this._k.toggles = this._k.toggles.filter(x => x !== t);
                this._toggleGewicht.delete(t.id);
                this._konfigSpeichern();
                this._panelBauen();
            });
            z.append(c, mitte, taste, weg);
            liste.append(z);
            this._toggleZeilen.set(t.id, c);
        });
        if (!toggles.length) liste.append(el('p', 'Astrie-avatar-hinweis', 'Noch keine Toggles.'));
        ziel.append(liste);

        if (toggles.length >= this.MAX_TOGGLES) return;
        f.ueberschrift('Neuer Toggle');
        const optionen = [['', ausdruecke.length ? 'Ausdruck wählen…' : 'Keine Ausdrücke im Modell'], ...ausdruecke.map(a => [`a:${a}`, `Ausdruck: ${a}`]), ['p:', 'Parameter…']];
        let wahl = '';
        const neu = f.auswahl('Was', optionen, () => wahl, v => { wahl = v; });
        const s = neu.querySelector('select');
        s.addEventListener('change', () => {
            if (s.value.startsWith('a:')) {
                const name = s.value.slice(2);
                this._k.toggles.push({ id: this._neueId(), name: name.slice(0, 40), art: 'ausdruck', ausdruck: name, an: true, taste: null });
                this._toggleGewicht.set(this._k.toggles.at(-1).id, 0);
                this._ausdruckLaden(name);
                this._konfigSpeichern();
                this._panelBauen();
            } else if (s.value === 'p:') {
                this._parameterToggleNeu(f, el, ziel);
            }
        });
    },

    _parameterToggleNeu(f, el, ziel) {
        if (ziel.querySelector('.Astrie-avatar-neu-parameter')) return;
        const box = el('div', 'Astrie-avatar-neu-parameter');
        ziel.append(box);
        const ff = this._felder(box, el);
        const ids = Object.keys(this._grundwerte || {});
        let id = ids[0];
        let wert = this._grundwerte[id]?.max ?? 1;
        let regler = null;
        const neuerRegler = () => {
            regler?.remove();
            const g = this._grundwerte[id];
            wert = g.max;
            regler = ff.regler('Wert, wenn an', g.min, g.max, (g.max - g.min) / 100 || 0.01, () => wert, v => { wert = v; });
        };
        ff.auswahl('Parameter', ids.map(x => [x, this._parameterName(x)]), () => id, v => { id = v; neuerRegler(); });
        neuerRegler();
        const ok = el('button', 'Astrie-avatar-knopf-text', 'Toggle anlegen');
        ok.type = 'button';
        ok.addEventListener('click', () => {
            this._k.toggles.push({ id: this._neueId(), name: this._parameterName(id).slice(0, 40), art: 'parameter', parameter: id, wert, an: true, taste: null });
            this._toggleGewicht.set(this._k.toggles.at(-1).id, 0);
            this._konfigSpeichern();
            this._panelBauen();
        });
        box.append(ok);
    },

    _panelToggleZeigen(t) {
        const c = this._toggleZeilen?.get(t.id);
        if (c && c.isConnected) c.checked = t.an;
    },

    /** Anzeigename aus der .cdi3.json (falls vorhanden), sonst die ID. */
    _parameterName(id) {
        const name = this._anzeigeNamen?.[id];
        return name && name !== id ? `${name} (${id})` : id;
    },

    _reiterTracking(f) {
        const t = this._k.tracking;
        const l = this._k.lipsync;
        const prozent = v => `${Math.round(v * 100)} %`;
        f.ueberschrift('Face-Tracking (Webcam)');
        f.regler('Kopf', 0, 2, 0.05, () => t.kopf, v => { t.kopf = v; }, { format: prozent, hilfe: 'wie stark Drehen, Nicken und Neigen wirken' });
        f.regler('Augen & Blick', 0, 2, 0.05, () => t.augen, v => { t.augen = v; }, { format: prozent });
        f.regler('Mund', 0, 2, 0.05, () => t.mund, v => { t.mund = v; }, { format: prozent, hilfe: 'Mund aus der Kamera' });
        f.regler('Glättung', 0, 1, 0.05, () => t.glaettung, v => { t.glaettung = v; }, { format: v => (v < 0.2 ? 'schnell' : v > 0.8 ? 'sehr weich' : prozent(v)), hilfe: 'weniger Zittern, dafür etwas träger' });
        f.schalter('Wie ein Spiegel', () => t.spiegeln, v => { t.spiegeln = v; }, { hilfe: 'aus: drehst du dich nach rechts, dreht sich der Avatar zu seiner rechten Seite' });
        f.ueberschrift('Lip-Sync (Mikrofon)');
        f.regler('Schwelle', 0, 20, 0.5, () => l.schwelle, v => { l.schwelle = v; }, { format: v => `${v.toFixed(1)} dB`, hilfe: 'höher = Hintergrundgeräusche öffnen den Mund nicht' });
        f.regler('Verstärkung', 0.5, 3, 0.05, () => l.verstaerkung, v => { l.verstaerkung = v; }, { format: prozent, hilfe: 'höher = Mund geht bei leiser Stimme weiter auf' });
    },

    _reiterAussehen(f, el, ziel) {
        const b = this._k.bewegung;
        const a = this._k.aussehen;
        f.ueberschrift('Bewegung');
        f.schalter('Leerlauf-Bewegung', () => b.idle, v => { b.idle = v; this._bewegungAnwenden(); }, { hilfe: 'die „Idle“-Animationen des Modells' });
        f.schalter('Atmen', () => b.atmen, v => { b.atmen = v; this._bewegungAnwenden(); });
        f.schalter('Blinzeln', () => b.blinzeln, v => { b.blinzeln = v; this._bewegungAnwenden(); }, { hilfe: 'mit Face-Tracking blinzelst du selbst' });
        f.ueberschrift('Aussehen');
        f.schalter('Spiegeln', () => a.spiegeln, v => { a.spiegeln = v; }, { layout: true });
        f.regler('Drehung', -30, 30, 1, () => a.drehung, v => { a.drehung = v; }, { format: v => `${v}°`, layout: true });
        f.regler('Deckkraft', 0.2, 1, 0.05, () => a.deckkraft, v => { a.deckkraft = v; }, { format: v => `${Math.round(v * 100)} %`, layout: true });

        f.ueberschrift('Parameter festhalten');
        f.hinweis('Ein Parameter bleibt auf dem Wert des Reglers (z. B. Haarfarbe, Arme, Accessoire). Die Mod kann ihn kurz übersteuern.');
        const fest = this._k.parameter;
        Object.keys(fest).forEach(id => {
            const g = this._grundwerte[id];
            if (!g) return;
            const z = f.regler(this._parameterName(id), g.min, g.max, (g.max - g.min) / 100 || 0.01, () => fest[id], v => { fest[id] = v; });
            const weg = el('button', 'Astrie-avatar-weg', '×');
            weg.type = 'button';
            weg.title = 'Nicht mehr festhalten';
            weg.setAttribute('aria-label', weg.title);
            weg.addEventListener('click', event => { event.preventDefault(); delete fest[id]; this._konfigSpeichern(); this._panelBauen(); });
            z.append(weg);
        });
        const frei = Object.keys(this._grundwerte || {}).filter(id => !(id in fest));
        if (Object.keys(fest).length < this.MAX_FEST && frei.length) {
            const wahl = f.auswahl('Hinzufügen', [['', 'Parameter wählen…'], ...frei.map(id => [id, this._parameterName(id)])], () => '', () => {});
            wahl.querySelector('select').addEventListener('change', event => {
                const id = event.target.value;
                if (!id) return;
                fest[id] = this._wertLesen(id) ?? this._grundwerte[id].std;
                this._konfigSpeichern();
                this._panelBauen();
            });
        }
        if (this._legacy) ziel.append(el('p', 'Astrie-avatar-hinweis', 'Cubism 2: nur die Standard-Parameter (Kopf, Augen, Mund …).'));
    },

    untertitelKonfig() {
        const roh = window.Nutzerspeicher?.getSetting?.(this.UNTERTITEL_KONFIG, null) || {};
        return { sprache: roh.sprache === 'en' ? 'en' : 'de', anzeige: roh.anzeige === 'blase' ? 'blase' : 'unten', name: typeof roh.name === 'string' ? roh.name.slice(0, 40) : 'Du' };
    },

    _reiterUntertitel(f, el, ziel) {
        const k = this.untertitelKonfig();
        const speichern = () => window.Nutzerspeicher?.setSetting?.(this.UNTERTITEL_KONFIG, k);
        f.hinweis('Live-Untertitel: Was du ins Mikrofon sagst, erscheint als Text. Die Spracherkennung läuft nur auf diesem Gerät (Vosk) – kein Ton verlässt AstrieOS. Gilt für alle Modelle.');
        f.auswahl('Sprache', [['de', 'Deutsch'], ['en', 'English']], () => k.sprache, v => { k.sprache = v; speichern(); this._untertitelNeuStarten?.(); }, { hilfe: 'beim ersten Mal ~45 MB Sprachmodell (bleibt danach im Browser)' });
        f.auswahl('Anzeige', [['unten', 'Untertitel unten'], ['blase', 'Sprechblase am Avatar']], () => k.anzeige, v => { k.anzeige = v; speichern(); });
        const name = el('input');
        name.value = k.name;
        name.maxLength = 40;
        name.placeholder = 'ohne Namen';
        name.addEventListener('change', () => { k.name = name.value.trim().slice(0, 40); speichern(); });
        const z = el('label', 'Astrie-avatar-feld');
        const text = el('span', 'Astrie-avatar-feld-text', 'Sprechername');
        text.append(el('small', null, 'steht vor deinem Text'));
        z.append(text, name);
        ziel.append(z);
        if (!this.besitzer?.mikrofon) f.hinweis('Die Mod hat keine Mikrofon-Erlaubnis (Einstellungen → Modding). Ohne sie gehen weder Lip-Sync noch Untertitel.');
    }
});
