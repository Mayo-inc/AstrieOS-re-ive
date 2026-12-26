/* AstrieOS – Szenen aus Wallpaper Engine in der Android-App: Die App zeichnet selbst (Engine: SzenenBild.cs), die Skripte der Szene laufen
 * in einer JavaScript-Maschine ohne Browser (Hülle: SkriptLauf.cs, Jint). Diese Datei sitzt dazwischen: Sie gibt der Laufzeit
 * (Szenen_skripte.js, unverändert) die Umgebung, die sonst Szenen_renderer.js liefert, und meldet nur, was sich geändert hat.
 *
 *   window.SzenenNativ(daten, wirt, standard, werte)  → { start(), bild(dt), regler(json), maus(art, x, y, sx, sy), medien(art, json), klang(werte), tonFertig(nr), willKlang }
 *   daten: JSON aus rezept() (Szenen_renderer.js, `skript`); standard, werte: Regler als JSON { Name: Wert }, unverstellt und verstellte
 *   wirt:  { text(json) → 'Nummer Breite Höhe', ablage(text), melden(text) }
 *
 * Auch Szenen ohne Skripte laufen hier durch: Dann zählt nur start() und danach regler().
 * start(), bild() und regler() liefern eine Liste als JSON, oder '' wenn sich nichts geändert hat:
 *   ['k', farbe, blick, auge, leuchten, ausschnitt, ganz]                                 Kamera und Einstellungen der Szene
 *   ['o', nr, eltern, x, y, sx, sy, winkel, sichtbar, alpha, hell, r, g, b, tx, ty, breite, höhe, versatzX, versatzY, eigeneFarbe]
 *   ['w', nr, effekt, durchgang, name, [werte]]   ['s', nr, schalter]   ['l', nr, wirkungslos]   ['t', nr, bild]   ['b', nr, einzelbild]
 *   ['f', nr, [[film, bild | null, läuft, tempo, menge, sichtbar, dazu]]]   ['p', nr, menge, rate, tempo, leben, größe, alpha, r, g, b]
 *   ['P', nr, befehl, zahl]   ['n', nr, vorlage]   ['x', nr]   ['r', [nr …]]   ['nein', warum]
 *   ['R', regler, [werte]]   ['neu', warum]: diese Stellung der Regler steht nicht im Rezept
 *   ['T', nr, soll laufen, laut, neustart, art, von, bis, [dateien]]
 * Was rechnerisch auch im Renderer steht (wert, vektor, ketteRechnen, ausrichtung, textJetzt, Bewegt.schritt, wirkungslos), muss gleich bleiben. */
(() => {
    'use strict';
    const G = globalThis;
    G.window ??= G;
    /** Was die Laufzeit vom Browser braucht. Wecker laufen mit der Zeit der Szene. */
    const wecker = new Map();
    let weckerNr = 0, weckerZeit = 0;
    G.setTimeout ??= (fn, ms) => { wecker.set(++weckerNr, { fn, wann: weckerZeit + (Number(ms) || 0) / 1000 }); return weckerNr; };
    G.clearTimeout ??= nr => { wecker.delete(nr); };
    G.performance ??= { now: () => Date.now() };
    G.matchMedia ??= frage => ({ matches: /coarse/.test(frage) });

    G.SzenenNativ = function (daten, wirt, standard = '{}', werte = '{}') {
        const d = JSON.parse(daten);
        // Den Ausschnitt hat die Szene beim ersten Mal selbst gefunden: Er gilt, bis ihn jemand verstellt
        const lage = d.einstellungen._astrie_lage;
        Object.assign(d.einstellungen, JSON.parse(standard), lage !== undefined && { _astrie_lage: lage }, JSON.parse(werte));
        const { einstellungen, infos, vorlagen, figuren, halter, gross, mitte, pixelMass } = d, allgemein = d.allgemein || {};
        const TAU = Math.PI * 2;
        const objekte = d.objekte.slice(0, 2000), nummern = new Map(), nachId = new Map(objekte.map(o => [o?.id, o]));
        objekte.forEach((o, i) => { if (o && typeof o === 'object') nummern.set(o, i + 1); });
        const nr = o => nummern.get(o) || 0;

        // -------------------------------------------------- Werte lesen, wie im Renderer

        function wert(w) {
            if (!w || typeof w !== 'object' || Array.isArray(w)) return w;
            if (w.user != null) {
                const name = typeof w.user === 'object' ? w.user.name : w.user;
                if (Object.hasOwn(einstellungen, name)) {
                    const e = einstellungen[name];
                    return typeof w.user === 'object' && w.user.condition != null ? String(e) === String(w.user.condition) : e;
                }
            }
            return wert(w.value);
        }
        const zahl = (w, sonst) => { const n = Number(w = wert(w)); return w == null || w === '' || !Number.isFinite(n) ? sonst : n; };
        const zerlegt = new Map();
        function zahlenAus(text) {
            let t = zerlegt.get(text);
            if (!t) { if (zerlegt.size > 3000) zerlegt.clear(); zerlegt.set(text, t = text.trim().split(/\s+/).map(Number)); }
            return t;
        }
        function vektor(w, sonst) {
            w = wert(w);
            const t = Array.isArray(w) ? w : typeof w === 'number' ? [w] : typeof w === 'string' ? zahlenAus(w) : [];
            return sonst.map((s, i) => Number.isFinite(t[i]) ? t[i] : t.length === 1 && Number.isFinite(t[0]) ? t[0] : s);
        }
        const sichtbar = w => { const s = wert(w); return s == null || s === true || s === 1 || s === 'true'; };

        function mal(a, b) {
            const aus = new Array(9);
            for (let s = 0; s < 9; s += 3) for (let z = 0; z < 3; z++) aus[s + z] = a[z] * b[s] + a[z + 3] * b[s + 1] + a[z + 6] * b[s + 2];
            return aus;
        }
        function lokal(o) {
            const [x, y] = vektor(o.origin, [0, 0, 0]), [sx, sy] = vektor(o.scale, [1, 1, 1]), w = vektor(o.angles, [0, 0, 0])[2];
            const c = Math.cos(w), s = Math.sin(w);
            return [c * sx, s * sx, 0, -s * sy, c * sy, 0, x, y, 1];
        }
        function matrix(o) {
            const kette = [];
            for (let x = o, n = 0; x && n < 32; x = nachId.get(x.parent), n++) kette.unshift(x);
            let m = null;
            for (const x of kette) {
                const h = m && x.attachment != null && halter[nr(x)];        // Knochen bewegen sich nur in der App: Hier zählt, wo sie beim Rezept standen
                if (h) m = mal(m, h.jetzt);
                m = m ? mal(m, lokal(x)) : lokal(x);
            }
            return m;
        }
        const info = o => infos[nr(o)] || vorlagen[o.image] || {};
        const istText = o => o.text != null && typeof o.image !== 'string';
        const texte = new Map();
        function groesseVon(o) {
            if (istText(o)) { const t = texte.get(o); return t ? [t.b, t.h] : [1, 1]; }
            const m = typeof o.image === 'string' && o.size == null ? info(o).mass : null;
            return vektor(o.size, m || (/composelayer|projectlayer|fullscreenlayer/.test(o.image) ? gross : [0, 0]));
        }
        function ausrichtung(o, b, h) {
            const a = typeof o.image === 'string' ? String(wert(o.alignment) || '') : '';
            return [/left/.test(a) ? b / 2 : /right/.test(a) ? -b / 2 : 0, /bottom/.test(a) ? h / 2 : /top/.test(a) ? -h / 2 : 0];
        }
        const effektName = datei => String(datei || '').split('/').slice(-2)[0].replace(/_+$/, '');
        const effektSchalter = o => (o.effects || []).map(e => e && sichtbar(e.visible) ? 1 : 0).join('');
        function wirkungslos(e) {
            if (!e || !sichtbar(e.visible)) return true;
            const w = e.passes?.[0]?.constantshadervalues || {}, c = e.passes?.[0]?.combos || {}, art = effektName(e.file);
            return art === 'tint' && w.alpha != null && zahl(w.alpha, 1) === 0 || art === 'blend' && !(c.NUMBLENDTEXTURES > 1) && !c.WRITEALPHA && w.multiply != null && zahl(w.multiply, 1) === 0;
        }

        // -------------------------------------------------- Was hat sich geändert?

        let aus = [];
        const schmutzig = new Map();            // Objekt → Arten
        let kamera = true, ordnung = true, gestartet = false;
        const merken = (o, art) => { if (!nr(o)) return; const a = schmutzig.get(o); if (a) a.add(art); else schmutzig.set(o, new Set([art])); };
        const zuletzt = new Map();              // Schlüssel → was die App schon weiß
        const neu = (schluessel, w) => { const t = typeof w === 'string' ? w : JSON.stringify(w); if (zuletzt.get(schluessel) === t) return false; zuletzt.set(schluessel, t); return true; };

        function textMalen(o) {
            const i = info(o).text, punkt = zahl(o.pointsize, 32), text = String(wert(o.text) ?? '').slice(0, 5000), leer = !text.trim();
            const seite = { left: -1, right: 1 }[wert(o.horizontalalign)] || 0, senkrecht = { bottom: -1, top: 1 }[wert(o.verticalalign)] || 0;
            const [rand, randH] = vektor(o.padding, [0, 0]).map(x => Math.max(0, x)), deckend = Boolean(wert(o.opaquebackground));
            const auftrag = {
                text, schrift: String(wert(o.font) || ''), px: i ? i.px * punkt / i.punkt : punkt * 300 / 72, rand, randH, breite: o.limitwidth ? zahl(o.maxwidth, 0) : 0, zeilen: o.limitrows ? Math.max(1, zahl(o.maxrows, 1)) : 200, seite,
                deckend, grund: deckend ? vektor(o.backgroundcolor, [0, 0, 0]) : [0, 0, 0], farbe: deckend ? vektor(o.color, [1, 1, 1]) : [1, 1, 1], fein: pixelMass * Math.abs(vektor(o.scale, [1, 1])[0])
            };
            const json = JSON.stringify(auftrag), alt = texte.get(o);
            if (alt?.json === json) return;
            if (leer) { texte.set(o, { json, b: alt?.b || 1, h: alt?.h || 1, versatz: alt?.versatz || [0, 0], deckend }); aus.push(['t', nr(o), 0]); return; }
            const [bild, b, h] = wirt.text(json).split(' ').map(Number);
            texte.set(o, { json, b, h, versatz: [-seite * b / 2, -senkrecht * h / 2], deckend });
            aus.push(['t', nr(o), bild]);
        }
        function zustand(o) {
            const [x, y] = vektor(o.origin, [0, 0, 0]), [sx, sy] = vektor(o.scale, [1, 1, 1]), t = istText(o) ? texte.get(o) : null;
            const [b, h] = t ? [t.b, t.h] : vektor(o.size, info(o).mass || [1, 1]), eltern = nr(nachId.get(o.parent));
            const w = ['o', nr(o), eltern, x, y, sx, sy, vektor(o.angles, [0, 0, 0])[2], sichtbar(o.visible), zahl(o.alpha, 1), zahl(o.brightness, 1), ...vektor(o.color, [1, 1, 1]), ...vektor(o.parallaxDepth, [1, 1]), b, h, ...(t ? t.versatz : ausrichtung(o, b, h)), Boolean(t?.deckend)];
            if (neu(`o${w[1]}`, w)) aus.push(w);
        }
        function werteSenden(o) {
            const n = nr(o);
            (o.effects || []).forEach((e, ei) => (e?.passes || []).forEach((p, pi) => {
                for (const k in p?.constantshadervalues) {
                    const w = wert(p.constantshadervalues[k]), l = typeof w === 'number' ? [w] : typeof w === 'boolean' ? [Number(w)] : Array.isArray(w) ? w : typeof w === 'string' ? zahlenAus(w) : [];
                    if (l.length && l.length <= 4 && l.every(Number.isFinite) && neu(`w${n}|${ei}|${pi}|${k}`, l)) aus.push(['w', n, ei, pi, k, l]);
                }
            }));
        }
        function einstellungenSenden() {
            const g = allgemein, auge = objekte.find(o => o?.camera && sichtbar(o.visible));
            const w = ['k', vektor(g.clearcolor, [0, 0, 0]), wert(g.cameraparallax) === true ? zahl(g.cameraparallaxamount, 0.5) * zahl(g.cameraparallaxmouseinfluence, 0.5) * 0.1 : 0,
                auge ? [...vektor(auge.origin, [0, 0]), Math.max(0.05, zahl(auge.zoom, 1))] : [0, 0, 1], sichtbar(g.bloom ?? false) && zahl(g.bloomstrength, 2) > 0 ? [zahl(g.bloomthreshold, 0.65), zahl(g.bloomstrength, 2)] : null,
                Math.max(0, Math.min(100, zahl(einstellungen._astrie_lage, 50))) / 50 - 1, einstellungen._astrie_anpassen === 'ganz'];
            if (neu('k', w)) aus.push(w);
            for (const n of d.reglerDirekt) {
                const e = einstellungen[n], l = typeof e === 'number' ? [e] : typeof e === 'boolean' ? [Number(e)] : typeof e === 'string' ? zahlenAus(e) : [];
                if (l.length && l.every(Number.isFinite) && neu(`R${n}`, l)) aus.push(['R', n, l]);
            }
        }
        /** Ein Ton ist gewollt, wenn er von selbst läuft oder ein Skript ihn startet. Ob man ihn hört, entscheidet die App. */
        function tonSenden(o) {
            const t = tonVon(o), art = wert(o.playbackmode) || 'loop', von = art === 'random' ? Math.max(0, zahl(o.mintime, 0)) : 0;
            const w = ['T', nr(o), t.an && !t.gespielt && sichtbar(o.visible), Math.max(0, Math.min(1, zahl(o.volume, 1))), t.neustart, art, von, art === 'random' ? Math.max(von, zahl(o.maxtime, von)) : 0, [o.sound].flat().filter(n => typeof n === 'string')];
            if (neu(`T${w[1]}`, w)) aus.push(w);
        }
        function teilchenSenden(o) {
            const f = n => zahl(o.instanceoverride?.[n], 1), w = ['p', nr(o), f('count'), f('rate'), f('speed'), f('lifetime'), f('size'), f('alpha'), ...vektor(o.instanceoverride?.colorn ?? '1 1 1', [1, 1, 1])];
            if (neu(`p${w[1]}`, w)) aus.push(w);
        }
        function sammeln() {
            if (ordnung) {
                ordnung = false;
                const r = objekte.map(nr).filter(Boolean);
                if (neu('r', r)) aus.push(['r', r]);
                for (const o of objekte) if (o && nr(o)) merken(o, 'lage');          // der Elternteil kann gewechselt haben
            }
            for (const [o, arten] of schmutzig) {
                const alles = arten.has('alles');
                if (istText(o) && (alles || arten.has('text') || arten.has('textneu') || arten.has('farbe') && texte.get(o)?.deckend)) textMalen(o);
                if (o.sound) { tonSenden(o); continue; }
                zustand(o);
                if (o.effects?.length) {
                    if (alles || arten.has('werte') || arten.has('neubau')) werteSenden(o);
                    if (alles || arten.has('schalter')) { const s = effektSchalter(o); if (neu(`s${nr(o)}`, s)) aus.push(infos[nr(o)] || nr(o) > 100000 ? ['s', nr(o), s] : /1/.test(s) && gestartet ? ['neu', 'Ebene fehlt'] : ['s', nr(o), s]); }
                    if (info(o).gruppe) { const l = o.effects.every(wirkungslos); if (neu(`l${nr(o)}`, String(l))) aus.push(['l', nr(o), l]); }
                }
                if (o.particle && (alles || arten.has('partikel'))) teilchenSenden(o);
            }
            schmutzig.clear();
            if (kamera) { kamera = false; einstellungenSenden(); }
            for (const o of figurenObjekte) figurSenden(o);
            gestartet = true;
            if (!aus.length) return '';
            const text = JSON.stringify(aus);
            aus = [];
            return text;
        }

        // -------------------------------------------------- Knochen-Figuren: Gezeichnet und gemischt wird in der App, hier laufen nur die Uhren

        const figurenObjekte = objekte.filter(o => o && figuren[nr(o)]), uhren = new Map();
        /** Uhr einer Animations-Ebene. angefasst: Ein Skript hält sie in der Hand, dann zählt sie hier genau mit. */
        function uhr(o, a) {
            let z = uhren.get(a);
            if (!z) {
                const film = (figuren[nr(o)] || []).find(f => f.id === Number(wert(a.animation))) || null;
                uhren.set(a, z = { o, a, film, frame: 0, vor: -1, laeuft: true, enden: [], angefasst: Boolean(film?.ereignisse.length), gesprungen: false });
            }
            return z;
        }
        function uhrSchritt(z, dt) {
            const { film: f, a } = z;
            if (!f || !z.angefasst || !sichtbar(a.visible)) return;
            if (z.neu) { z.neu = false; z.gesprungen = true; }
            if (!z.laeuft) return;
            const n = f.bilder;
            let weiter = z.frame + dt * f.fps * zahl(a.rate, 1) * (z.rueck ? -1 : 1), melden = [[z.vor, weiter]];
            if (weiter >= n || weiter < 0) {
                if (f.modus === 'loop') { weiter = (weiter % n + n) % n; melden = [[z.vor, n], [-1, weiter]]; z.gesprungen = true; }      // bei jeder Runde neu abgleichen
                else if (f.modus === 'mirror') { z.rueck = weiter >= n; weiter = Math.max(0, Math.min(n, weiter >= n ? 2 * n - weiter : -weiter)); z.gesprungen = true; }
                else { weiter = Math.max(0, Math.min(n, weiter)); z.laeuft = false; }
                z.enden.splice(0).forEach(fn => fn());
            }
            if (z.neu) { z.neu = false; z.gesprungen = true; return; }        // Ein Skript hat sie am Ende selbst neu gestellt.
            z.frame = z.vor = weiter;
            for (const x of f.ereignisse) if (melden.some(([von, bis]) => x.frame > von && x.frame <= bis)) lauf.animEreignis(z.o, x);
        }
        function figurSenden(o) {
            const liste = (o.animationlayers || []).filter(Boolean).map(a => uhr(o, a)), n = nr(o);
            const kennung = liste.map(z => [z.film?.id, z.angefasst, z.laeuft, zahl(z.a.rate, 1), zahl(z.a.blend, 1), sichtbar(z.a.visible)].join(',')).join(';');
            const sprung = liste.some(z => z.gesprungen);
            if (!neu(`f${n}`, kennung) && !sprung) return;
            aus.push(['f', n, liste.map(z => [z.film?.id ?? 0, z.angefasst ? z.frame : null, z.laeuft, zahl(z.a.rate, 1), zahl(z.a.blend, 1), sichtbar(z.a.visible), wert(z.a.additive) === true, Boolean(z.rueck)])]);
            for (const z of liste) z.gesprungen = false;
        }

        // -------------------------------------------------- Umgebung der Laufzeit

        const folgen = new Map(), toene = new Map(), systeme = new Map();
        function tonVon(o) {
            if (!toene.has(o)) toene.set(o, {
                an: wert(o.startsilent) !== true, gespielt: false, neustart: 0, auffrischen() { merken(o, 'ton'); },
                play() { if (this.gespielt || this.an && wert(o.playbackmode) === 'single') { this.gespielt = false; this.neustart++; } this.an = true; merken(o, 'ton'); },
                pause() { this.an = false; merken(o, 'ton'); }, stop() { if (this.an || this.gespielt) this.neustart++; this.an = this.gespielt = false; merken(o, 'ton'); }, isPlaying() { return this.an && !this.gespielt; }
            });
            return toene.get(o);
        }
        const umgebung = {
            objekte, wert, vektor, einstellungen, gross, allgemein, matrix, groesseVon, ablage: d.ablage, ablageMerken: text => wirt.ablage(text), sprache: () => d.sprache,
            umsortiert() { ordnung = true; },
            geaendert(o, art) {
                if (!o || art === 'kamera') { kamera = true; if (o) merken(o, 'lage'); return; }
                if (art) merken(o, art);
            },
            ebeneNeu(o, stelle) {
                objekte.splice(stelle, 0, o);
                nachId.set(o.id, o);
                nummern.set(o, 100000 - o.id);
                ordnung = true;
                if (o.sound) { merken(o, 'alles'); return; }
                const vorlage = String(o.image || o.particle || (o.text != null ? 'text' : ''));
                aus.push(['n', nr(o), vorlage]);
                merken(o, 'alles');
            },
            ebeneWeg(o) {
                objekte.splice(objekte.indexOf(o), 1);
                nachId.delete(o.id);
                schmutzig.delete(o);
                aus.push(['x', nr(o)]);
                for (const k of 'owslpf') zuletzt.delete(k + nr(o));
                texte.delete(o);
                nummern.delete(o);
                ordnung = true;
            },
            figurEbene(o, a) { if (!figuren[nr(o)]) return null; const z = uhr(o, a); if (!z.film) return null; z.angefasst = z.gesprungen = true; return z; },
            figur: () => null, schirmFaktor: () => 1, kameraLesen: () => null, kameraSetzen: () => false, film: () => null,
            tonVon: o => o.sound ? tonVon(o) : null,
            partikelVon(o) {
                if (!o.particle) return null;
                if (!systeme.has(o)) {
                    const befehl = (b, n = 0) => aus.push(['P', nr(o), b, n]);
                    systeme.set(o, { an: true, play() { this.an = true; befehl('play'); }, pause() { this.an = false; befehl('pause'); }, stop() { this.an = false; befehl('stop'); }, isPlaying() { return this.an; }, emitParticles(n) { befehl('emit', n); } });
                }
                return systeme.get(o);
            },
            bildfolge(o) {
                if (folgen.has(o)) return folgen.get(o).sicht;
                const g = typeof o.image === 'string' && info(o).gif;
                if (!g) return null;
                const n = g.bis.length, stelle = t => { const i = g.bis.findIndex(b => t < b); return i < 0 ? n - 1 : i; };
                const f = { zeit: 0, nr: 0, laeuft: true };
                const hin = i => { if (i === f.nr) return; f.nr = i; aus.push(['b', nr(o), i]); };
                f.schritt = dt => { if (!f.laeuft) return; f.zeit = ((f.zeit + dt * f.sicht.rate) % g.dauer + g.dauer) % g.dauer; hin(stelle(f.zeit)); };
                f.sicht = {
                    frameCount: n, duration: g.dauer, rate: 1, play() { f.laeuft = true; }, pause() { f.laeuft = false; }, stop() { f.laeuft = false; f.zeit = 0; hin(0); }, isPlaying: () => f.laeuft,
                    getFrame: () => f.nr, setFrame(i) { i = Math.max(0, Math.min(n - 1, Math.floor(Number(i)) || 0)); f.zeit = i ? g.bis[i - 1] : 0; hin(i); }, join() {}
                };
                folgen.set(o, f);
                aus.push(['b', nr(o), 0]);
                return f.sicht;
            },
            weltZuLokal(o, x, y) {
                const [b, h] = groesseVon(o), m = matrix(o), det = m[0] * m[4] - m[1] * m[3];
                if (!(b > 0 && h > 0) || Math.abs(det) < 1e-12) return null;
                const dx = x - m[6], dy = y - m[7], [vx, vy] = istText(o) ? texte.get(o)?.versatz || [0, 0] : ausrichtung(o, b, h);
                const lx = (m[4] * dx - m[3] * dy) / det, ly = (m[0] * dy - m[1] * dx) / det;
                return Math.abs(lx - vx) <= b / 2 && Math.abs(ly - vy) <= h / 2 ? [lx, ly] : null;
            }
        };
        let zeit = 0;
        G.console = { log() {}, info() {}, debug() {}, warn: (...t) => wirt.melden(t.map(x => String(x?.message ?? x)).join(' ').slice(0, 300)), error: (...t) => wirt.melden(t.map(x => String(x?.message ?? x)).join(' ').slice(0, 300)) };
        const lauf = window.SzenenSkripte({ effektName }, umgebung);

        return {
            start() {
                // Erst die Texte messen: Skripte fragen beim Anfangen schon nach ihrer Größe
                for (const o of objekte) if (o && istText(o)) textMalen(o);
                lauf.los();
                for (const o of objekte) if (o && typeof o === 'object') merken(o, 'alles');
                return sammeln();
            },
            bild(dt) {
                zeit += dt;
                weckerZeit += dt;
                for (const [n, w] of [...wecker]) if (weckerZeit >= w.wann && wecker.delete(n)) w.fn();
                lauf.bild(dt);
                for (const f of folgen.values()) f.schritt(dt);
                for (const z of uhren.values()) uhrSchritt(z, dt);
                return sammeln();
            },
            /** Verstellte Regler { Name: { value } } */
            regler(json) {
                const anders = [];
                for (const [k, v] of Object.entries(JSON.parse(json))) if (einstellungen[k] !== v?.value) { einstellungen[k] = v?.value; anders.push(k); }
                if (!anders.length) return '';
                aus.push(['regler']);
                const fest = anders.find(n => d.starr.includes(n));
                if (fest) aus.push(['neu', fest]);
                lauf.regler(anders);
                kamera = true;
                for (const o of objekte) if (o && typeof o === 'object') merken(o, 'alles');
                return sammeln();
            },
            /** Ein einmaliger Ton ist durch */
            tonFertig(n) { for (const [o, t] of toene) if (nr(o) === n) t.gespielt = true; },
            maus: (art, x, y, sx, sy) => { lauf.maus(art, x, y, [sx, sy]); },
            medien: (art, json) => { lauf.medien(art, JSON.parse(json)); },
            klang: werte => { lauf.klang(werte); },
            willKlang: () => lauf.willKlang(),
            willMedien: () => ['mediaStatusChanged', 'mediaPropertiesChanged', 'mediaThumbnailChanged', 'mediaPlaybackChanged', 'mediaTimelineChanged'].some(n => lauf.hoert(n)),
            anzahl: () => lauf.anzahl
        };
    };
})();
