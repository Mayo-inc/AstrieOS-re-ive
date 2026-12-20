/* Hintergrund von Expressive: live gezeichnet aus Formen, Muster, Konfetti oder Wellen, dazu der Editor.
 *
 * Alles liegt auf einer einzigen Zeichenfläche in .Desktop-hintergrund (über dem normalen Wallpaper, das dann ruht).
 * Gezeichnet wird mit höchstens 30 Bildern pro Sekunde und nur, wenn sich etwas bewegt. Pause: Fenster füllt alles,
 * Tab versteckt, „Animationen: Ruhig“ oder „Bewegung reduzieren“ (dann steht das Bild).
 * Die Anordnung kommt aus einer gespeicherten Saatzahl: dieselben Werte ergeben immer dasselbe Bild.
 *
 * Gespeichert: „expressiveHintergrund“ (Werte) und „expressiveHintergruende“ (eigene, höchstens 8).
 * Beide gehören zum Aussehen und gehen mit „Setup teilen“ mit, darum prüft hgSauber jeden Wert. */
(() => {
    'use strict';
    const X = window.Expressive;
    if (!X) return;
    const { _t: T, _el: el, _eigen: eigen, _ton: ton } = X;
    const NS = () => window.Nutzerspeicher;
    const FORM = { keks: [9, .06, 0], klee: [4, .16, Math.PI], blume: [6, .1, 0], sonne: [12, .07, 0], kreis: [1, 0, 0] };
    const NAMEN = { keks: 'Keks', klee: 'Klee', blume: 'Blume', sonne: 'Sonne', kreis: 'Kreis' };
    const MOTIVE = ['Formen', 'Muster', 'Konfetti', 'Wellen'], STAERKEN = ['Zart', 'Normal', 'Kräftig'];
    const START = { an: true, motiv: 'Formen', formen: ['keks', 'blume', 'klee'], anzahl: 3, groesse: 7, tempo: 3, staerke: 'Normal', folgt: true, tanzt: false, saat: 7 };
    const MAX_EIGENE = 8;

    const zahl = (wert, min, max, standard) => (Number.isFinite(Number(wert)) && wert !== null && wert !== '' ? Math.min(max, Math.max(min, Math.round(Number(wert)))) : standard);
    // Kleiner Zufall mit Saat (mulberry32)
    const zufall = a => () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pfade = {};
    const pfad = name => {
        if (pfade[name]) return pfade[name];
        const [n, a, d] = FORM[name], p = new Path2D();
        for (let i = 0; i < 120; i += 1) {
            const w = i / 120 * Math.PI * 2, r = .5 * (1 + a * Math.cos(n * w + d)) / (1 + a);
            p[i ? 'lineTo' : 'moveTo'](r * Math.sin(w), -r * Math.cos(w));
        }
        p.closePath();
        return (pfade[name] = p);
    };

    Object.assign(X, {
        hg: { ...START },
        _hgIst: [],             // was gerade gezeichnet ist, gleitet zu _hgSoll
        _hgSoll: [],
        _hgWellen: [],
        _hgMaus: { x: 0, y: 0, zx: 0, zy: 0 },
        _hgWinkel: 0,
        _hgPuls: 0,

        hgSauber(g) {
            g = g && typeof g === 'object' ? g : {};
            const formen = Array.isArray(g.formen) ? [...new Set(g.formen.filter(f => Object.hasOwn(FORM, f)))] : [];
            return {
                an: g.an !== false,
                motiv: MOTIVE.includes(g.motiv) ? g.motiv : START.motiv,
                formen: formen.length ? formen : [...START.formen],
                anzahl: zahl(g.anzahl, 1, 10, START.anzahl), groesse: zahl(g.groesse, 1, 10, START.groesse), tempo: zahl(g.tempo, 0, 10, START.tempo),
                staerke: STAERKEN.includes(g.staerke) ? g.staerke : START.staerke,
                folgt: g.folgt !== false, tanzt: g.tanzt === true,
                saat: zahl(g.saat, 1, 999999, START.saat)
            };
        },

        hgLaden() {
            this.hg = this.hgSauber(NS()?.getSetting?.('expressiveHintergrund', null));
            this._hgPlanen();
        },

        hgSetzen(neu, { blatt = true } = {}) {
            this.hg = this.hgSauber({ ...this.hg, ...neu });
            NS()?.setSetting?.('expressiveHintergrund', this.hg);
            this._hgPlanen();
            if (blatt) this._blattNeu();
        },

        hgEigene() {
            const liste = NS()?.getSetting?.('expressiveHintergruende', []);
            return (Array.isArray(liste) ? liste : []).slice(0, MAX_EIGENE).map(x => this.hgSauber(x));
        },

        // ------------------------------------------------------------------ Zeichenfläche

        hgBauen() {
            const huelle = this._hgHuelle = el('div', 'Xd-hg');
            huelle.setAttribute('aria-hidden', 'true');
            this._hgFlaeche = el('canvas');
            // Farben aus dem CSS lesen (Material You, hell/dunkel): je Rolle ein unsichtbares Feld
            this._hgProben = Object.fromEntries(['bg', 'bg2', 'bg3', 'pc', 'te'].map(k => { const n = el('i'); n.dataset.probe = k; return [k, n]; }));
            huelle.append(this._hgFlaeche, ...Object.values(this._hgProben));
            document.querySelector('.Desktop-hintergrund')?.append(huelle);
            this._hgCtx = this._hgFlaeche.getContext('2d', { alpha: false });
            document.addEventListener('pointermove', event => {
                if (!this.aktiv || !this.hg.folgt || event.pointerType === 'touch') return;
                this._hgMaus.zx = (event.clientX / window.innerWidth - .5) * 2;
                this._hgMaus.zy = (event.clientY / window.innerHeight - .5) * 2;
                if (!this._hgLaeuft) this.hgPruefen();
            }, { passive: true });
            document.addEventListener('visibilitychange', () => this.hgPruefen());
            window.addEventListener('astrie-animationen', () => this.hgPruefen());
            this.hgGroesse();
            this.hgLaden();
        },

        hgGroesse() {
            const c = this._hgFlaeche;
            if (!c) return;
            const dichte = Math.min(1.5, window.devicePixelRatio || 1), b = Math.round(window.innerWidth * dichte), h = Math.round(window.innerHeight * dichte);
            if (c.width !== b || c.height !== h) { c.width = b; c.height = h; }
            this._hgDichte = dichte;
            this._hgPlanen();
        },

        hgFarben() {
            if (!this._hgProben || !this.aktiv) return;
            const neu = Object.fromEntries(Object.entries(this._hgProben).map(([k, n]) => [k, getComputedStyle(n).color]));
            if (JSON.stringify(neu) === JSON.stringify(this._hgFarbe)) return;
            this._hgFarbe = neu;
            this.hgPruefen(true);
        },

        // Material You läuft bei „Echtzeitfarben“ von selbst weiter: einmal pro Sekunde nachsehen
        hgTakt() { if (this._hgSichtbar()) this.hgFarben(); },

        _hgSichtbar() { return this.aktiv && this.hg.an && !document.hidden; },

        /** Ziel-Plätze aus den Werten rechnen. */
        _hgPlanen() {
            if (!this._hgHuelle) return;
            const s = this.hg, w = window.innerWidth, h = window.innerHeight, k = Math.max(w / 1440, h / 810), z = zufall(s.saat * 7919), soll = [];
            const teil = (x, y, g, i, tief) => soll.push({ x, y, g, form: s.formen[i % s.formen.length], farbe: i % 2, tief: tief * k, start: z() * Math.PI * 2, dreh: (i % 2 ? -1 : 1) * (.5 + z() * .8) });
            if (s.motiv === 'Formen') {
                const n = s.anzahl + 1;
                for (let i = 0; i < n; i += 1) teil((i + .15 + z() * .7) / n * w, z() * h, (200 + s.groesse * 65) * (.7 + z() * .6) * k, i, 18 + z() * 40);
            } else if (s.motiv === 'Muster') {
                const spalten = 5 + s.anzahl, b = w / spalten;
                for (let y = 0; y < Math.ceil(h / b); y += 1) for (let x = 0; x < spalten; x += 1) teil((x + .5) * b, (y + .5) * b, b * (.25 + s.groesse * .07), x + y, 12);
            } else if (s.motiv === 'Konfetti') {
                for (let i = 0; i < s.anzahl * 11; i += 1) teil(z() * w, z() * h, (14 + s.groesse * 7) * (.5 + z()) * k, i, 10 + z() * 60);
            }
            this._hgSoll = soll;
            const n = s.anzahl + 2;
            this._hgWellen = s.motiv !== 'Wellen' ? [] : Array.from({ length: n }, (_, i) => ({
                y: (i + .5) / n * h, hub: (20 + z() * 45) * k, lang: (300 + z() * 320) * k, dick: h / n * (.15 + s.groesse * .07), farbe: i % 2, start: z() * 6, lauf: (i % 2 ? -1 : 1) * (.6 + z() * .8)
            }));
            // Neue Teile wachsen an ihrem Platz, überzählige schrumpfen weg
            soll.forEach((t, i) => { this._hgIst[i] ||= { x: t.x, y: t.y, g: 0, winkel: t.start }; });
            this._hgUnruhig = true;
            this.hgPruefen(true);
        },

        _hgRuhig() { return Boolean(window.Animationen?.ruhig?.()); },

        /** Schleife starten, wenn es etwas zu zeigen gibt. `neu`: mindestens ein Bild zeichnen. */
        hgPruefen(neu = false) {
            if (!this._hgHuelle) return;
            const da = this.aktiv && this.hg.an;
            document.body.classList.toggle('xd-formen', da);
            if (!this._hgSichtbar()) { window.RenderKern?.stop('expressive-hintergrund'); this._hgLaeuft = false; return; }
            if (neu) this._hgNeu = true;
            if (this._hgLaeuft) return;
            if (!this._hgNeu && !this._hgBewegt()) return;
            this._hgLaeuft = true;
            this._hgZeit = 0;
            window.RenderKern.run('expressive-hintergrund', zeit => this._hgBild(zeit), { priority: 72 });
        },

        _hgSpielt() {
            const mp = window.Mediaplayer;
            return Boolean(this.hg.tanzt && mp?.audio && !mp.audio.paused && mp.tracks?.[mp.currentIndex]);
        },

        _hgBewegt() {
            if (this._hgUnruhig) return true;
            if (this._hgRuhig() || this.voll) return false;
            const m = this._hgMaus, zx = this.hg.folgt ? m.zx : 0, zy = this.hg.folgt ? m.zy : 0;
            return this.hg.tempo > 0 || this._hgSpielt() || this._hgPuls > .01 || Math.abs(m.x - zx) + Math.abs(m.y - zy) > .004;
        },

        _hgBild(zeit) {
            if (!this._hgSichtbar()) { this._hgLaeuft = false; return false; }
            const dt = this._hgZeit ? zeit - this._hgZeit : 33;
            if (dt < 31) return true;                    // höchstens ~30 Bilder pro Sekunde
            this._hgZeit = zeit;
            const s = this.hg, ruhig = this._hgRuhig(), f = Math.min(4, dt / 33), weich = ruhig ? 1 : 1 - Math.pow(.86, f), m = this._hgMaus;
            m.x += ((s.folgt && !ruhig ? m.zx : 0) - m.x) * (ruhig ? 1 : 1 - Math.pow(.9, f));
            m.y += ((s.folgt && !ruhig ? m.zy : 0) - m.y) * (ruhig ? 1 : 1 - Math.pow(.9, f));
            const zx = s.folgt && !ruhig ? m.zx : 0, zy = s.folgt && !ruhig ? m.zy : 0;
            if (Math.abs(m.x - zx) + Math.abs(m.y - zy) <= .004) { m.x = zx; m.y = zy; }
            if (!ruhig && !this.voll) this._hgWinkel += s.tempo * .00045 * 33 * f;
            this._hgPulsen(zeit, f, ruhig);

            const c = this._hgCtx, d = this._hgDichte, F = this._hgFarbe || {}, farben = s.staerke === 'Kräftig' ? [F.pc, F.te] : [F.bg2, F.bg3];
            c.setTransform(1, 0, 0, 1, 0, 0);
            c.globalAlpha = 1;
            c.fillStyle = F.bg;
            c.fillRect(0, 0, c.canvas.width, c.canvas.height);
            c.globalAlpha = s.staerke === 'Zart' ? .5 : 1;

            let unruhig = false;
            // Ohne Bewegung gilt die Anordnung selbst: Drehung läuft auf null zurück
            if (!s.tempo && this._hgWinkel) {
                this._hgWinkel = Math.abs(this._hgWinkel) < .002 ? 0 : this._hgWinkel * (1 - weich);
                if (this._hgWinkel) unruhig = true;
            }
            const hub = 1 + this._hgPuls * .12;
            this._hgIst.forEach((t, i) => {
                const z = this._hgSoll[i];
                t.x += ((z?.x ?? t.x) - t.x) * weich;
                t.y += ((z?.y ?? t.y) - t.y) * weich;
                t.g += ((z?.g ?? 0) - t.g) * weich;
                if (Math.abs((z?.g ?? 0) - t.g) > .6 || z && Math.abs(z.x - t.x) + Math.abs(z.y - t.y) > .6) unruhig = true;
                else Object.assign(t, { x: z?.x ?? t.x, y: z?.y ?? t.y, g: z?.g ?? 0 });        // genau ankommen: gleiche Werte, gleiches Bild
                if (z) Object.assign(t, { form: z.form, farbe: z.farbe, tief: z.tief, start: z.start, dreh: z.dreh });
                if (t.g < .5 || !t.form) return;
                const w = t.start + this._hgWinkel * t.dreh, g = t.g * hub * d;
                c.setTransform(Math.cos(w) * g, Math.sin(w) * g, -Math.sin(w) * g, Math.cos(w) * g, (t.x - m.x * t.tief) * d, (t.y - m.y * t.tief) * d);
                c.fillStyle = farben[t.farbe];
                c.fill(pfad(t.form));
            });
            if (!unruhig) this._hgIst.length = Math.min(this._hgIst.length, this._hgSoll.length);
            if (this._hgWellen.length) this._hgWellenMalen(c, d, farben, m, hub);
            this._hgUnruhig = unruhig;
            this._hgNeu = false;
            if (this._hgBewegt()) return true;
            this._hgLaeuft = false;
            return false;
        },

        _hgWellenMalen(c, d, farben, m, hub) {
            c.setTransform(d, 0, 0, d, 0, 0);
            c.lineCap = 'round';
            c.lineJoin = 'round';
            const breite = window.innerWidth;
            this._hgWellen.forEach(l => {
                c.strokeStyle = farben[l.farbe];
                c.lineWidth = l.dick;
                c.beginPath();
                const phase = l.start + this._hgWinkel * 2 * l.lauf + m.x * .3, y = l.y - m.y * 16;
                for (let x = -60; x <= breite + 60; x += 14) c.lineTo(x, y + Math.sin(x / l.lang * Math.PI * 2 + phase) * l.hub * hub);
                c.stroke();
            });
        },

        // Takt aus Orbit_takt.js: bei Beatmaps genau im BPM, sonst nach dem Bass
        _hgPulsen(zeit, f, ruhig) {
            const O = window.OrbitTakt, mp = window.Mediaplayer;
            let ziel = 0;
            if (!ruhig && this._hgSpielt() && O) {
                try { ziel = O._puls(mp.tracks[mp.currentIndex], O._zeit(mp.audio, zeit), O._spektrum(), f * 2).puls || 0; } catch { ziel = 0; }
            }
            this._hgPuls = ruhig ? 0 : Math.max(ziel, this._hgPuls * Math.pow(.8, f));
        },

        // ------------------------------------------------------------------ Editor

        _hgGruppe(key, name, werte, jetzt, setzen) {
            const g = el('div', 'Xd-gruppe');
            g.setAttribute('role', 'group');
            g.setAttribute('aria-label', T(name));
            werte.forEach(([wert, text]) => {
                const b = this._knopf('', '', '', () => setzen(wert));
                b.textContent = T(text);
                b.dataset.key = `${key}-${wert}`;
                b.setAttribute('aria-pressed', String(wert === jetzt));
                g.append(b);
            });
            return g;
        },

        hgBlatt() {
            const s = this.hg, teile = [];
            teile.push(el('h2', '', T('Hintergrund')));
            teile.push(this._hgGruppe('quelle', 'Quelle', [[true, 'Formen'], [false, 'Mein Wallpaper']], s.an, an => this.hgSetzen({ an })));
            if (!s.an) {
                const p = el('p', '', T('Jetzt siehst du dein normales Wallpaper. Bilder, Videos und Live-Wallpaper wählst du in den Einstellungen.'));
                const b = this._knopf('Xd-pille', '', TL_icon('image'), () => { this.blattZu(true); if (!document.querySelector('.Einstellungen-placeholder.Open')) window.placeholder_setting?.(); window.Orbit?._osSeite?.('desktop'); });
                b.append(el('span', '', T('Wallpaper wählen')));
                teile.push(p, b, this._farbwahl());
                return teile;
            }
            teile.push(this._hgGruppe('motiv', 'Motiv', MOTIVE.map(m => [m, m]), s.motiv, motiv => this.hgSetzen({ motiv })));
            if (s.motiv !== 'Wellen') {
                const g = el('div', 'Xd-formwahl');
                g.setAttribute('role', 'group');
                g.setAttribute('aria-label', T('Formen'));
                Object.entries(NAMEN).forEach(([id, name]) => {
                    const an = s.formen.includes(id), b = this._knopf('Xd-form', T(name), '', () => {
                        const neu = an ? s.formen.filter(x => x !== id) : [...s.formen, id];
                        if (neu.length) this.hgSetzen({ formen: neu });        // eine Form bleibt immer
                    });
                    b.dataset.form = id;
                    b.dataset.fl = an ? 'p' : 's3';
                    b.dataset.key = `form-${id}`;
                    b.setAttribute('aria-pressed', String(an));
                    g.append(b);
                });
                teile.push(g);
            }
            [['anzahl', 'Anzahl', 1], ['groesse', 'Größe', 1], ['tempo', 'Bewegung', 0]].forEach(([key, name, min]) => {
                const z = el('label', 'Xd-zeile');
                z.append(el('span', '', T(name)), this._regler(key, name, s[key], min, 10, wert => this.hgSetzen({ [key]: wert }, { blatt: false })));
                teile.push(z);
            });
            teile.push(this._hgGruppe('staerke', 'Stärke', STAERKEN.map(x => [x, x]), s.staerke, staerke => this.hgSetzen({ staerke })), this._farbwahl());
            const schalter = el('div', 'Xd-gruppe eng');
            [['folgt', 'Folgt der Maus', s.folgt, () => this.hgSetzen({ folgt: !s.folgt })], ['tanzt', 'Tanzt zur Musik', s.tanzt, () => this.hgSetzen({ tanzt: !s.tanzt })], ['dunkel', 'Dunkel', this.werte().dunkel, () => this.setzen({ dunkel: !this.werte().dunkel })]].forEach(([key, name, an, los]) => {
                const b = this._knopf('', '', '', los);
                b.textContent = T(name);
                b.dataset.key = key;
                b.setAttribute('aria-pressed', String(an));
                schalter.append(b);
            });
            teile.push(schalter);

            const eigene = this.hgEigene(), leiste = el('div', 'Xd-eigene');
            eigene.forEach((e, i) => {
                const huelle = el('span');
                const b = this._knopf('', T('Eigener Hintergrund {1}', i + 1), '', () => this.hgSetzen({ ...e, an: true }));
                b.append(this._hgBildchen(e));
                const weg = this._knopf('weg', T('Eigenen Hintergrund {1} löschen', i + 1), '', () => { NS()?.setSetting?.('expressiveHintergruende', eigene.filter((_, j) => j !== i)); this._blattNeu(); });
                weg.textContent = '×';
                huelle.append(b, weg);
                leiste.append(huelle);
            });
            if (eigene.length < MAX_EIGENE) {
                const b = this._knopf('neu', T('Diesen Hintergrund speichern'), '', () => {
                    if (eigene.some(e => JSON.stringify(e) === JSON.stringify(this.hg))) return;
                    NS()?.setSetting?.('expressiveHintergruende', [...eigene, this.hg]);
                    ton('default-select');
                    this._blattNeu();
                });
                b.textContent = '+';
                b.dataset.key = 'speichern';
                leiste.append(b);
            }
            teile.push(leiste);

            const ende = el('div', 'Xd-knoepfe');
            const wuerfeln = this._knopf('Xd-pille voll', '', '', () => { this.hgSetzen({ saat: 1 + Math.floor(Math.random() * 999999) }); ton('default-select'); });
            wuerfeln.append(el('span', '', T('Neu würfeln')));
            wuerfeln.dataset.key = 'wuerfeln';
            const zurueck = this._knopf('Xd-pille', '', '', () => this.hgSetzen({ ...START, formen: [...START.formen] }));
            zurueck.append(el('span', '', T('Standard')));
            zurueck.dataset.key = 'standard';
            ende.append(wuerfeln, zurueck);
            teile.push(ende);
            return teile;
        },

        /** Der aktuelle Hintergrund klein, für die Arbeitsflächen. Null, wenn das Wallpaper zu sehen ist. */
        hgKlein(breite) {
            return this.aktiv && this.hg.an && this._hgFarbe ? this._hgBildchen(this.hg, breite, Math.round(breite * window.innerHeight / window.innerWidth)) : null;
        },

        /** Kleines Standbild eines gespeicherten Hintergrunds: derselbe Zeichner auf einer kleinen Fläche. */
        _hgBildchen(werte, B = 144, H = 90) {
            const c = el('canvas');
            c.width = B;
            c.height = H;
            const merk = { hg: this.hg, ctx: this._hgCtx, dichte: this._hgDichte, ist: this._hgIst, soll: this._hgSoll, wellen: this._hgWellen, unruhig: this._hgUnruhig };
            const F = this._hgFarbe || {}, g = c.getContext('2d'), d = Math.max(B / window.innerWidth, H / window.innerHeight);
            this.hg = werte;
            this._hgIst = [];
            this._hgNurRechnen = true;
            this._hgPlanen();
            const farben = werte.staerke === 'Kräftig' ? [F.pc, F.te] : [F.bg2, F.bg3];
            g.fillStyle = F.bg;
            g.fillRect(0, 0, B, H);
            g.globalAlpha = werte.staerke === 'Zart' ? .5 : 1;
            this._hgSoll.forEach(t => {
                const w = t.start, r = t.g * d;
                g.setTransform(Math.cos(w) * r, Math.sin(w) * r, -Math.sin(w) * r, Math.cos(w) * r, t.x * d, t.y * d);
                g.fillStyle = farben[t.farbe];
                g.fill(pfad(t.form));
            });
            if (this._hgWellen.length) this._hgWellenMalen(g, d, farben, { x: 0, y: 0 }, 1);
            this._hgNurRechnen = false;
            Object.assign(this, { hg: merk.hg, _hgIst: merk.ist, _hgSoll: merk.soll, _hgWellen: merk.wellen, _hgUnruhig: merk.unruhig });
            return c;
        }
    });

    const TL_icon = () => window.Taskleiste._e('palette');
    // Beim Rechnen der kleinen Bilder darf die große Fläche nicht anspringen
    const pruefen = X.hgPruefen;
    X.hgPruefen = function (neu) { if (!this._hgNurRechnen) pruefen.call(this, neu); };
})();
