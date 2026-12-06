/* Wurfphysik: Lose Elemente (z. B. weggeworfene Benachrichtigungen) fallen mit Schwerkraft,
 * lassen sich greifen und werfen, prallen am Rand des Browserfensters und aneinander ab
 * und verschwinden, sobald sie eine Weile still liegen.
 *
 *   Wurfphysik.loslassen(element, { rect, vx, vy, omega, zeiger })
 *
 * Das Element wird an seiner Bildschirmposition (rect) in eine eigene Ebene gehoben.
 * Mit `zeiger` (PointerEvent) bleibt es direkt in der Hand und folgt dem Zeiger weiter.
 *
 * Ist `Wurfphysik.zerbrechlich` an, kann eine Karte bei einem harten Aufprall
 * (ab ZERBRECHEN_TEMPO) mit ZERBRECHEN_CHANCE in Scherben zerspringen.
 * `quelle` (Standard 'benachrichtigung', z. B. 'tab' im Browser) steht in jedem Ereignis.
 * Ereignisse für Erfolge: window 'astrie-wurf' mit detail.art =
 *   'wurf' { tempo } · 'abprall' { anzahl } · 'gefangen' · 'haufen' { anzahl } · 'zerbrochen' */
const Wurfphysik = {
    SCHWERKRAFT: 2600,        // px/s²
    ABPRALL_WAND: 0.62,       // Anteil der Geschwindigkeit nach einem Wandtreffer
    ABPRALL_BODEN: 0.42,
    ABPRALL_KOERPER: 0.18,
    REIBUNG_BODEN: 4.5,       // wie schnell eine liegende Karte ausrollt (1/s)
    LUFT: 0.15,               // Luftwiderstand (1/s)
    MAX_TEMPO: 5200,          // px/s, schneller wirft niemand
    MAX_KOERPER: 14,
    RUHE_MS: 2400,            // so lange bleibt eine ruhende Karte liegen
    MAX_LEBEN_MS: 22000,
    ZERBRECHEN_TEMPO: 2300,   // px/s beim Aufprall
    ZERBRECHEN_CHANCE: 0.2,
    SCHERBEN_MS: 1500,

    zerbrechlich: false,
    scherben: [],
    letzterHaufen: 0,

    koerper: [],
    ebene: null,
    laeuft: false,
    letzteZeit: 0,
    letzterKlang: 0,

    reduziert() {
        return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    },

    loslassen(el, optionen = {}) {
        const rect = optionen.rect || el.getBoundingClientRect();
        const ebene = this._ebene();

        if (this.reduziert()) {
            el.remove();
            optionen.beimEntfernen?.();
            return null;
        }

        while (this.koerper.length >= this.MAX_KOERPER) this._verschwinden(this.koerper[0]);

        const k = {
            el,
            w: rect.width,
            h: rect.height,
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            vx: optionen.vx || 0,
            vy: optionen.vy || 0,
            winkel: optionen.winkel || 0,
            omega: optionen.omega ?? (optionen.vx || 0) * 0.0025,
            gegriffen: null,
            ruheMs: 0,
            lebenMs: 0,
            abpraller: 0,
            zerbricht: null,
            quelle: optionen.quelle || 'benachrichtigung',
            weg: false,
            beimEntfernen: optionen.beimEntfernen
        };

        el.classList.add('Bn-physik-koerper');
        el.style.width = `${k.w}px`;
        el.style.height = `${k.h}px`;
        el.removeAttribute('tabindex');
        el.setAttribute('aria-hidden', 'true');
        el.querySelectorAll('button, a, [tabindex]').forEach(kind => kind.setAttribute('tabindex', '-1'));
        el.addEventListener('pointerdown', event => this._greifen(k, event));
        ebene.append(el);
        this.koerper.push(k);
        this._zeichnen(k);

        if (optionen.zeiger) this._greifen(k, optionen.zeiger, { x: optionen.zeiger.clientX, y: optionen.zeiger.clientY, griffX: optionen.griffX, griffY: optionen.griffY });
        this._starten();
        return k;
    },

    /** Alle Karten sofort ausblenden (z. B. beim Abmelden). */
    leeren() {
        [...this.koerper].forEach(k => this._verschwinden(k));
    },

    // ------------------------------------------------------------------ Greifen & Werfen

    _greifen(k, event, start) {
        if (k.weg || (event.button !== undefined && event.button > 0)) return;
        event.preventDefault?.();
        event.stopPropagation?.();
        // Griffpunkt relativ zur Kartenmitte merken – die Karte hängt dort an der Hand.
        const px = start?.x ?? event.clientX;
        const py = start?.y ?? event.clientY;
        // Aus der Luft gefischt (nicht beim ersten Losreißen aus dem Stapel).
        if (!start && !k.liegt && Math.hypot(k.vx, k.vy) > 700) this._melden('gefangen', { quelle: k.quelle });
        k.gegriffen = {
            id: event.pointerId,
            dx: start?.griffX ?? (px - k.x),
            dy: start?.griffY ?? (py - k.y),
            proben: [{ t: performance.now(), x: px, y: py }]
        };
        k.ruheMs = 0;
        k.lebenMs = 0;
        k.el.classList.add('is-gegriffen');

        const bewegen = e => {
            if (e.pointerId !== k.gegriffen?.id) return;
            const proben = k.gegriffen.proben;
            proben.push({ t: performance.now(), x: e.clientX, y: e.clientY });
            while (proben.length > 2 && proben[proben.length - 1].t - proben[0].t > 90) proben.shift();
            this._starten();
        };
        const loslassen = e => {
            if (e.pointerId !== k.gegriffen?.id) return;
            window.removeEventListener('pointermove', bewegen);
            window.removeEventListener('pointerup', loslassen);
            window.removeEventListener('pointercancel', loslassen);
            const [vx, vy] = this._tempo(k.gegriffen.proben);
            k.vx = vx;
            k.vy = vy;
            // Wer seitlich wirft, bringt die Karte zum Drehen – je weiter außen gegriffen, desto mehr.
            k.omega = Math.max(-14, Math.min(14, (vx * 0.003) + (k.gegriffen.dy * vx - k.gegriffen.dx * vy) * 0.00002));
            k.gegriffen = null;
            k.abpraller = 0;
            k.el.classList.remove('is-gegriffen');
            this._melden('wurf', { tempo: Math.round(Math.hypot(vx, vy)), quelle: k.quelle });
            this._starten();
        };
        window.addEventListener('pointermove', bewegen);
        window.addEventListener('pointerup', loslassen);
        window.addEventListener('pointercancel', loslassen);
        this._starten();
    },

    _tempo(proben) {
        if (proben.length < 2) return [0, 0];
        const a = proben[0];
        const b = proben[proben.length - 1];
        // Kurz stillgehalten vor dem Loslassen = nicht werfen.
        if (performance.now() - b.t > 70) return [0, 0];
        const dt = Math.max(16, b.t - a.t) / 1000;
        let vx = (b.x - a.x) / dt;
        let vy = (b.y - a.y) / dt;
        const tempo = Math.hypot(vx, vy);
        if (tempo > this.MAX_TEMPO) {
            vx *= this.MAX_TEMPO / tempo;
            vy *= this.MAX_TEMPO / tempo;
        }
        return [vx, vy];
    },

    // ------------------------------------------------------------------ Simulation

    // Läuft im Render-Kern (gleicher Frame wie alle anderen Animationen, FPS-Limit gilt, Kosten im Debug-Menü).
    _starten() {
        if (this.laeuft && (!window.RenderKern || RenderKern.isActive('wurfphysik'))) return;
        this.laeuft = true;
        this.letzteZeit = performance.now();
        if (window.RenderKern) RenderKern.run('wurfphysik', zeit => this._schritt(zeit), { priority: 25 });
        else requestAnimationFrame(t => this._schritt(t));
    },

    _schritt(jetzt) {
        if (!this.koerper.length && !this.scherben.length) {
            this.laeuft = false;
            return false;
        }
        const dtGesamt = Math.min(0.05, Math.max(0, (jetzt - this.letzteZeit) / 1000));
        this.letzteZeit = jetzt;

        // Kleine Teilschritte halten schnelle Würfe stabil (kein Durchtunneln der Wände).
        const teile = Math.max(1, Math.ceil(dtGesamt / (1 / 120)));
        const dt = dtGesamt / teile;
        if (this.scherben.length) {
            this._scherbenSchritt(dtGesamt);
            this._scherbenZeichnen();
        }
        for (let i = 0; i < teile; i++) {
            this.koerper.forEach(k => this._bewegen(k, dt));
            this._stoesse();
            this._stoesse();
            this.koerper.forEach(k => this._raender(k, dt));
        }

        for (let i = this.koerper.length - 1; i >= 0; i--) {
            const k = this.koerper[i];
            if (k?.zerbricht && !k.weg) this._zerbrechen(k);
        }
        const liegend = this.koerper.filter(k => k.liegt && !k.weg && k.quelle === 'benachrichtigung').length;
        if (liegend >= 3 && jetzt - this.letzterHaufen > 500) {
            this.letzterHaufen = jetzt;
            this._melden('haufen', { anzahl: liegend });
        }

        // Rückwärts, weil _verschwinden() den Körper aus der Liste nimmt (kein Kopieren der Liste pro Frame).
        for (let i = this.koerper.length - 1; i >= 0; i--) {
            const k = this.koerper[i];
            if (k.weg) continue;
            k.lebenMs += dtGesamt * 1000;
            const ruhig = !k.gegriffen && k.liegt && Math.hypot(k.vx, k.vy) < 40 && Math.abs(k.omega) < 0.5;
            k.ruheMs = ruhig ? k.ruheMs + dtGesamt * 1000 : 0;
            if (k.ruheMs > this.RUHE_MS || (!k.gegriffen && k.lebenMs > this.MAX_LEBEN_MS)) this._verschwinden(k);
            this._zeichnen(k);
        }
        if (!window.RenderKern) requestAnimationFrame(t => this._schritt(t));
        return true;
    },

    _ausdehnung(k) {
        const c = Math.abs(Math.cos(k.winkel));
        const s = Math.abs(Math.sin(k.winkel));
        return [(k.w * c + k.h * s) / 2, (k.w * s + k.h * c) / 2];
    },

    _bewegen(k, dt) {
        k.liegt = false;
        if (k.weg) return;
        if (k.gegriffen) {
            const letzte = k.gegriffen.proben[k.gegriffen.proben.length - 1];
            const zielX = letzte.x - k.gegriffen.dx;
            const zielY = letzte.y - k.gegriffen.dy;
            const [vx, vy] = this._tempo(k.gegriffen.proben);
            k.vx = vx;
            k.vy = vy;
            k.x = zielX;
            k.y = zielY;
            // In der Hand pendelt die Karte leicht in Bewegungsrichtung.
            const zielWinkel = Math.max(-0.5, Math.min(0.5, vx * 0.00022));
            k.winkel += (zielWinkel - k.winkel) * Math.min(1, dt * 14);
            k.omega = 0;
            return;
        }
        k.vy += this.SCHWERKRAFT * dt;
        const luft = Math.max(0, 1 - this.LUFT * dt);
        k.vx *= luft;
        k.vy *= luft;
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        k.winkel += k.omega * dt;
        k.omega *= Math.max(0, 1 - 0.5 * dt);
    },

    _raender(k, dt) {
        if (k.weg || k.gegriffen) return;
        const breite = window.innerWidth;
        const hoehe = window.innerHeight;
        const [hw, hh] = this._ausdehnung(k);

        if (k.x - hw < 0) {
            k.x = hw;
            if (k.vx < 0) this._wand(k, 'x');
        } else if (k.x + hw > breite) {
            k.x = breite - hw;
            if (k.vx > 0) this._wand(k, 'x');
        }
        if (k.y - hh < 0) {
            k.y = hh;
            if (k.vy < 0) this._wand(k, 'y');
        } else if (k.y + hh >= hoehe - 0.5) {
            k.y = hoehe - hh;
            if (k.vy > 0) {
                this._klang(k.vy);
                if (k.vy > 300) this._aufprall(k, Math.hypot(k.vx, k.vy), k.x, k.y + hh);
                k.vy = k.vy > 120 ? -k.vy * this.ABPRALL_BODEN : 0;
                // Aufprall auf einer Ecke dreht die Karte.
                k.omega += Math.sin(2 * k.winkel) * -2.5 + k.vx * 0.002;
            }
            this._aufliegen(k, dt);
        }
    },

    _wand(k, achse) {
        const [hw, hh] = this._ausdehnung(k);
        const tempo = Math.hypot(k.vx, k.vy);
        if (achse === 'x') this._aufprall(k, tempo, k.vx < 0 ? k.x - hw : k.x + hw, k.y);
        else this._aufprall(k, tempo, k.x, k.y - hh);
        if (achse === 'x') {
            this._klang(Math.abs(k.vx));
            k.vx = -k.vx * this.ABPRALL_WAND;
            k.omega = -k.omega * 0.6 + k.vy * 0.0015 * Math.sign(k.vx || 1);
        } else {
            this._klang(Math.abs(k.vy));
            k.vy = -k.vy * this.ABPRALL_WAND;
            k.omega = -k.omega * 0.6;
        }
    },

    /** Auf dem Boden oder einer anderen Karte: ausrollen und flach hinlegen. */
    _aufliegen(k, dt) {
        k.liegt = true;
        k.vx *= Math.max(0, 1 - this.REIBUNG_BODEN * dt);
        const flach = Math.round(k.winkel / Math.PI) * Math.PI;
        k.omega += (flach - k.winkel) * 60 * dt;
        k.omega *= Math.max(0, 1 - 6 * dt);
        if (Math.abs(k.vx) < 4) k.vx = 0;
    },

    /** Karten stoßen sich ab und stapeln sich (vereinfacht über umschließende Rechtecke). */
    _stoesse() {
        const liste = this.koerper;
        for (let i = 0; i < liste.length; i++) {
            const a = liste[i];
            if (a.weg) continue;
            const [ahw, ahh] = this._ausdehnung(a);
            for (let j = i + 1; j < liste.length; j++) {
                const b = liste[j];
                if (b.weg || (a.gegriffen && b.gegriffen)) continue;
                const [bhw, bhh] = this._ausdehnung(b);
                const ueberX = ahw + bhw - Math.abs(a.x - b.x);
                const ueberY = ahh + bhh - Math.abs(a.y - b.y);
                if (ueberX <= 0 || ueberY <= 0) continue;

                // Gegriffene Karten sind „unendlich schwer“: Sie schieben, werden aber nicht geschoben.
                const ma = a.gegriffen ? 0 : 1;
                const mb = b.gegriffen ? 0 : 1;
                const summe = ma + mb;
                if (!summe) continue;

                if (ueberY < ueberX) {
                    const richtung = a.y < b.y ? -1 : 1; // a liegt oben → nach oben schieben
                    a.y += richtung * ueberY * (ma / summe);
                    b.y -= richtung * ueberY * (mb / summe);
                    const relativ = (a.vy - b.vy) * -richtung;
                    const oben = a.y < b.y ? a : b;
                    const unten = oben === a ? b : a;
                    if (relativ > 160) {
                        const impuls = (1 + this.ABPRALL_KOERPER) * relativ / summe;
                        a.vy += richtung * impuls * ma;
                        b.vy -= richtung * impuls * mb;
                        if (relativ > 300) this._klang(relativ * 0.7);
                    } else if (relativ > 0 && !oben.gegriffen) {
                        // Sanfter Kontakt: Die obere Karte liegt einfach auf der unteren.
                        oben.vy = unten.vy;
                    }
                    // Die obere Karte liegt auf: Reibung und flach hinlegen.
                    if (!oben.gegriffen) this._aufliegen(oben, 1 / 120);
                } else {
                    const richtung = a.x < b.x ? -1 : 1;
                    a.x += richtung * ueberX * (ma / summe);
                    b.x -= richtung * ueberX * (mb / summe);
                    const relativ = (a.vx - b.vx) * -richtung;
                    if (relativ > 0) {
                        const impuls = (1 + this.ABPRALL_KOERPER) * relativ / summe;
                        a.vx += richtung * impuls * ma;
                        b.vx -= richtung * impuls * mb;
                        if (relativ > 300) this._klang(relativ * 0.7);
                    }
                }
            }
        }
    },

    _aufprall(k, tempo, x, y) {
        if (k.weg || k.zerbricht || tempo < 250) return;
        k.abpraller += 1;
        if (k.abpraller >= 3) this._melden('abprall', { anzahl: k.abpraller, quelle: k.quelle });
        if (this.zerbrechlich && tempo >= this.ZERBRECHEN_TEMPO && Math.random() < this.ZERBRECHEN_CHANCE) {
            k.zerbricht = { x, y, tempo };
        }
    },

    /**
     * Zerspringt in Scherben: Kopien der Karte, je auf ein Dreieck zugeschnitten (clip-path),
     * fliegen vom Aufprallpunkt weg, fallen, hüpfen kurz am Boden und verblassen.
     */
    _zerbrechen(k) {
        const { x: px, y: py, tempo } = k.zerbricht;
        k.weg = true;
        this.koerper = this.koerper.filter(other => other !== k);
        const ebene = this._ebene();
        const cos = Math.cos(k.winkel);
        const sin = Math.sin(k.winkel);
        // Aufprallpunkt in Kartenkoordinaten (0…w, 0…h)
        const dx = px - k.x;
        const dy = py - k.y;
        const ix = Math.max(4, Math.min(k.w - 4, k.w / 2 + dx * cos + dy * sin));
        const iy = Math.max(4, Math.min(k.h - 4, k.h / 2 - dx * sin + dy * cos));

        // Randpunkte im Uhrzeigersinn, leicht verrauscht – mit dem Aufprallpunkt ergibt das Dreiecks-Fächer.
        const rand = [];
        const proSeite = Math.max(2, Math.round(k.w / 90));
        const seiten = [[0, 0, k.w, 0], [k.w, 0, k.w, k.h], [k.w, k.h, 0, k.h], [0, k.h, 0, 0]];
        seiten.forEach(([x1, y1, x2, y2], seite) => {
            const anzahl = seite % 2 === 0 ? proSeite : 2;
            for (let i = 0; i < anzahl; i++) {
                const t = (i + (i ? (Math.random() - 0.5) * 0.5 : 0)) / anzahl;
                rand.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
            }
        });
        const innen = [ix + (Math.random() - 0.5) * 14, iy + (Math.random() - 0.5) * 10];

        const vorlage = k.el;
        vorlage.classList.remove('is-gegriffen');
        rand.forEach((a, i) => {
            const b = rand[(i + 1) % rand.length];
            const cx = (a[0] + b[0] + innen[0]) / 3;
            const cy = (a[1] + b[1] + innen[1]) / 3;
            const el = vorlage.cloneNode(true);
            el.classList.add('Bn-scherbe');
            el.removeAttribute('data-id');
            el.classList.remove('Bn-physik-koerper');
            el.style.clipPath = `polygon(${a[0]}px ${a[1]}px, ${b[0]}px ${b[1]}px, ${innen[0]}px ${innen[1]}px)`;
            el.style.transformOrigin = `${cx}px ${cy}px`;
            // Weltposition des Scherben-Schwerpunkts
            const ox = cx - k.w / 2;
            const oy = cy - k.h / 2;
            const wx = k.x + ox * cos - oy * sin;
            const wy = k.y + ox * sin + oy * cos;
            const weg = Math.atan2(wy - py, wx - px);
            const wucht = (0.15 + Math.random() * 0.35) * Math.min(tempo, 4000);
            this.scherben.push({
                el, cx, cy, x: wx, y: wy,
                vx: k.vx * 0.25 + Math.cos(weg) * wucht,
                vy: k.vy * 0.25 + Math.sin(weg) * wucht - 200,
                winkel: k.winkel,
                omega: (Math.random() - 0.5) * 22,
                alter: 0
            });
            ebene.append(el);
        });
        vorlage.remove();
        k.beimEntfernen?.();
        this._melden('zerbrochen', { quelle: k.quelle });
        if (typeof Sound !== 'undefined' && Sound?.play) {
            const ton = Math.random() < 0.5 ? 'glass-break-1' : 'glass-break-2';
            try { Sound.play(ton, 0.92 + Math.random() * 0.16); } catch { /* Ton ist nur Beiwerk. */ }
        }
        this._scherbenZeichnen();
    },

    _scherbenSchritt(dt) {
        const hoehe = window.innerHeight;
        const breite = window.innerWidth;
        this.scherben = this.scherben.filter(s => {
            s.alter += dt * 1000;
            s.vy += this.SCHWERKRAFT * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.winkel += s.omega * dt;
            if (s.y > hoehe - 4 && s.vy > 0) {
                s.y = hoehe - 4;
                s.vy *= -0.32;
                s.vx *= 0.6;
                s.omega *= 0.5;
            }
            if ((s.x < 0 && s.vx < 0) || (s.x > breite && s.vx > 0)) s.vx *= -0.5;
            if (s.alter > this.SCHERBEN_MS) {
                s.el.remove();
                return false;
            }
            return true;
        });
    },

    _scherbenZeichnen() {
        this.scherben.forEach(s => {
            s.el.style.transform = `translate3d(${s.x - s.cx}px, ${s.y - s.cy}px, 0) rotate(${s.winkel}rad)`;
            const rest = 1 - Math.max(0, (s.alter - this.SCHERBEN_MS * 0.55) / (this.SCHERBEN_MS * 0.45));
            s.el.style.opacity = String(Math.max(0, rest));
        });
    },

    _melden(art, daten = {}) {
        window.dispatchEvent(new CustomEvent('astrie-wurf', { detail: { art, ...daten } }));
    },

    _klang(tempo) {
        if (tempo < 380) return;
        const jetzt = performance.now();
        if (jetzt - this.letzterKlang < 70) return;
        this.letzterKlang = jetzt;
        if (typeof Sound === 'undefined' || !Sound?.play) return;
        const staerke = Math.min(1, tempo / 3200);
        try {
            Sound.play('notch-tick', 0.7 + staerke * 0.55, (Sound.volume ?? 1) * (0.35 + staerke * 0.65));
        } catch { /* Ton ist nur Beiwerk. */ }
    },

    // Nur schreiben, wenn sich etwas sichtbar geändert hat: Liegende Karten kosten so keinen Stil-Durchgang pro Frame.
    _zeichnen(k) {
        const wert = `translate3d(${(k.x - k.w / 2).toFixed(1)}px, ${(k.y - k.h / 2).toFixed(1)}px, 0) rotate(${k.winkel.toFixed(4)}rad)`;
        if (wert === k.gezeichnet) return;
        k.gezeichnet = wert;
        k.el.style.transform = wert;
    },

    _verschwinden(k) {
        if (k.weg) return;
        k.weg = true;
        this.koerper = this.koerper.filter(other => other !== k);
        k.el.classList.add('is-weg');
        let entfernt = false;
        const entfernen = () => {
            if (entfernt) return;
            entfernt = true;
            k.el.remove();
            k.beimEntfernen?.();
        };
        k.el.addEventListener('transitionend', entfernen, { once: true });
        window.setTimeout(entfernen, 450);
    },

    _ebene() {
        if (!this.ebene?.isConnected) {
            this.ebene = document.createElement('div');
            this.ebene.className = 'Bn-physik';
            this.ebene.setAttribute('aria-hidden', 'true');
            document.body.append(this.ebene);
        }
        return this.ebene;
    }
};

window.Wurfphysik = Wurfphysik;
