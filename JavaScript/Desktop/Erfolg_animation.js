/**
 * Erfolg-Animation – die „völlig unnötige“ Vollbild-Feier für freigeschaltete Erfolge.
 * Einstellung: Allgemein → Benachrichtigungen → „Erfolge zeigen als: Vollbild“ (Standard: Meldung).
 *
 * Zwei Stile, je nach Desktop-Manager:
 *  - Re-ive!: schlichte Karte, ein paar Formen im Hintergrund schweben und springen im Takt.
 *  - Orbit:   ein neuer Stern entsteht, drei Monde gehen in Umlaufbahn, der Fortschritt läuft als Bogen,
 *             am Ende fliegt alles in dein Konto in der Leiste. Kein Blitzen, nur weiche Übergänge.
 *
 * Alles läuft im Takt der osu!-Medaille (medal-get.mp3): Schlag 0,24 s, drei Schläge 0,72 / 0,83 / 0,92 s,
 * Anschwellen 1,63 s. Die Uhr startet, wenn der Ton wirklich spielt (wie Benachrichtigungen._takt).
 *
 * Fällt auf die Meldung zurück bei: Nicht stören, „Bewegung reduzieren“, Vollbild (Spiel/Video), verstecktem Tab.
 * Nur Text-DOM, nie innerHTML mit Erfolgstexten.
 */
const ErfolgAnimation = {
    DAUER: 4600,
    schlange: [],
    offen: null,

    /** Darf jetzt gefeiert werden? */
    moeglich() {
        const bn = window.Benachrichtigungen;
        const werte = bn?.einstellungen?.() || {};
        if (!werte.erfolgVollbild || werte.nichtStoeren) return false;
        if (document.visibilityState === 'hidden' || document.fullscreenElement) return false;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
        if (window.Animationen?.ruhig?.()) return false; // Animationen „Ruhig“
        return Boolean(document.body);
    },

    /** Zeigt einen Erfolg (kommen mehrere auf einmal, nacheinander). Gibt true zurück, wenn er angenommen wurde. */
    zeigen(erfolg = {}) {
        if (this.schlange.length >= 6) return false; // Bei einer Flut lieber still in den Verlauf
        this.schlange.push({
            titel: String(erfolg.titel || 'Erfolg').slice(0, 120),
            text: String(erfolg.text || '').slice(0, 300),
            kategorie: String(erfolg.kategorie || '').slice(0, 40),
            geschafft: Math.max(0, Number(erfolg.geschafft) || 0),
            gesamt: Math.max(0, Number(erfolg.gesamt) || 0)
        });
        if (!this.offen) this._naechster();
        return true;
    },

    /** Vorschau beim Umschalten in den Einstellungen. */
    vorschau() {
        const stand = window.UserStatus?.snapshot?.();
        const gesamt = stand?.totalCount || 0;
        const geschafft = Math.min(gesamt, (stand?.unlockedCount || 0) + 1);
        this.zeigen({
            titel: 'So sieht’s aus!',
            text: 'Vorschau – echte Erfolge erscheinen genauso. Klick oder Esc schließt.',
            kategorie: 'Vorschau',
            geschafft: gesamt ? geschafft : 7,
            gesamt: gesamt || 12
        });
    },

    // ------------------------------------------------------------------ Ablauf

    _naechster() {
        const erfolg = this.schlange.shift();
        if (!erfolg) { this.offen = null; return; }
        const orbit = document.body.classList.contains('is-orbit');
        const ebene = orbit ? this._orbit(erfolg) : this._reive(erfolg);
        ebene.classList.add('Ea', orbit ? 'Ea-orbit' : 'Ea-reive');
        ebene.classList.toggle('Ea-xd', !orbit && Boolean(window.Expressive?.aktiv));          // ui/Ui_css/Expressive_system.css
        ebene.setAttribute('role', 'status');
        ebene.setAttribute('aria-live', 'polite');
        ebene.tabIndex = -1;
        if (erfolg.gesamt) {
            const von = Math.max(0, erfolg.geschafft - 1) / erfolg.gesamt;
            const wert = Math.min(1, erfolg.geschafft / erfolg.gesamt);
            ebene.style.setProperty('--ea-von', String(von));
            ebene.style.setProperty('--ea-wert', String(wert));
            // Für den Bogen (stroke-dashoffset kann in Firefox kein calc() ohne Einheit)
            ebene.style.setProperty('--ea-rest-von', String(1 - von));
            ebene.style.setProperty('--ea-rest', String(1 - wert));
        }
        document.body.append(ebene);

        const zustand = { ebene, orbit, zu: false, timer: 0 };
        this.offen = zustand;
        const schliessen = () => this._schliessen(zustand);
        ebene.addEventListener('pointerdown', event => { event.preventDefault(); schliessen(); });
        zustand.taste = event => {
            if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                schliessen();
            }
        };
        document.addEventListener('keydown', zustand.taste, true);

        // Takt: startet mit dem Ton, ohne Ton nach kurzer Zeit trotzdem.
        const audio = window.Benachrichtigungen?._ton?.('achievement') || null;
        zustand.audio = audio;
        let los = false;
        const starten = () => {
            if (los || zustand.zu) return;
            los = true;
            const versatz = audio && !audio.paused ? Math.min(0.6, audio.currentTime || 0) : 0;
            ebene.style.setProperty('--ea-takt', `${-versatz}s`);
            ebene.classList.add('los');
            zustand.timer = window.setTimeout(schliessen, this.DAUER - versatz * 1000);
        };
        if (audio && !audio.paused && audio.currentTime > 0) starten();
        else audio?.addEventListener('playing', starten, { once: true });
        window.setTimeout(starten, audio ? 650 : 30);
        window.requestAnimationFrame(() => ebene.classList.add('da'));
    },

    _schliessen(zustand) {
        if (zustand.zu) return;
        zustand.zu = true;
        window.clearTimeout(zustand.timer);
        document.removeEventListener('keydown', zustand.taste, true);
        const { ebene } = zustand;
        // Orbit: Der Stern fliegt in dein Konto unten in der Leiste.
        const konto = zustand.orbit ? document.querySelector('.Orbit-konto') : null;
        const kern = ebene.querySelector('.Ea-kern');
        if (konto && kern) {
            const a = kern.getBoundingClientRect();
            const b = konto.getBoundingClientRect();
            if (a.width && b.width) {
                ebene.style.setProperty('--ea-flug-x', `${b.left + b.width / 2 - (a.left + a.width / 2)}px`);
                ebene.style.setProperty('--ea-flug-y', `${b.top + b.height / 2 - (a.top + a.height / 2)}px`);
                ebene.classList.add('fliegt');
                window.setTimeout(() => {
                    konto.classList.add('Ea-angekommen');
                    window.setTimeout(() => konto.classList.remove('Ea-angekommen'), 700);
                }, 520);
            }
        }
        ebene.classList.add('weg');
        // Kommt noch einer, klingt die Medaille gleich neu – die alte also schneller ausblenden.
        if (this.schlange.length && zustand.audio) window.Sound?.ausblenden?.(zustand.audio, 0, 250);
        window.setTimeout(() => {
            ebene.remove();
            this._naechster();
        }, 640);
    },

    // ------------------------------------------------------------------ Bausteine

    _el(tag, klasse = '', text = '') {
        const el = document.createElement(tag);
        if (klasse) el.className = klasse;
        if (text) el.textContent = text;
        return el;
    },

    _svg(tag, attribute = {}) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
        Object.entries(attribute).forEach(([k, v]) => el.setAttribute(k, String(v)));
        return el;
    },

    _pokal() {
        const svg = this._svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
        svg.append(this._svg('path', {
            fill: 'currentColor',
            d: 'M7 21v-2h4v-3.1q-1.225-.275-2.187-1.037T7.4 12.95q-1.875-.225-3.137-1.637T3 8V7q0-.825.588-1.412T5 5h2V3h10v2h2q.825 0 1.413.588T21 7v1q0 1.9-1.263 3.313T16.6 12.95q-.45 1.15-1.412 1.913T13 15.9V19h4v2zm0-10.2V7H5v1q0 .95.55 1.713T7 10.8m10 0q.9-.325 1.45-1.088T19 8V7h-2z'
        }));
        return svg;
    },

    _stand(erfolg) {
        return erfolg.gesamt ? `${erfolg.geschafft} von ${erfolg.gesamt} Erfolgen` : '';
    },

    /** Re-ive!: schlichte Karte, Formen im Hintergrund. */
    _reive(erfolg) {
        const ebene = this._el('div');
        const formen = this._el('div', 'Ea-formen');
        formen.setAttribute('aria-hidden', 'true');
        // Feste Plätze, damit es aufgeräumt bleibt: Kreis, Ring, Quadrat, Plus …
        const PLAETZE = [
            ['kreis', 14, 22, 1.0], ['ring', 82, 18, 1.2], ['quadrat', 22, 74, 0.8], ['plus', 76, 72, 0.9],
            ['ring', 40, 12, 0.6], ['kreis', 88, 46, 0.7], ['quadrat', 8, 48, 0.6], ['plus', 58, 86, 0.7]
        ];
        PLAETZE.forEach(([form, x, y, groesse], i) => {
            const f = this._el('i', `Ea-form ${form}`);
            f.style.setProperty('--x', `${x}%`);
            f.style.setProperty('--y', `${y}%`);
            f.style.setProperty('--g', String(groesse));
            f.style.setProperty('--i', String(i));
            formen.append(f);
        });

        const karte = this._el('div', 'Ea-karte');
        const symbol = this._el('div', 'Ea-symbol Ea-kern');
        symbol.append(this._pokal());
        for (let i = 0; i < 3; i++) symbol.append(this._el('i', 'Ea-welle'));
        const kopf = this._el('p', 'Ea-kopf', erfolg.kategorie && erfolg.kategorie !== 'Vorschau' ? `Erfolg freigeschaltet · ${erfolg.kategorie}` : 'Erfolg freigeschaltet');
        const titel = this._el('h2', 'Ea-titel', erfolg.titel);
        karte.append(symbol, kopf, titel);
        if (erfolg.text) karte.append(this._el('p', 'Ea-text', erfolg.text));
        if (erfolg.gesamt) {
            const fortschritt = this._el('div', 'Ea-fortschritt');
            const balken = this._el('div', 'Ea-balken');
            balken.append(this._el('span'));
            fortschritt.append(balken, this._el('span', 'Ea-stand', this._stand(erfolg)));
            karte.append(fortschritt);
        }
        karte.append(this._el('p', 'Ea-hinweis', 'Klicken zum Schließen'));
        ebene.append(formen, karte);
        return ebene;
    },

    /** Orbit: ein neuer Stern mit drei Monden. */
    _orbit(erfolg) {
        const ebene = this._el('div');
        const himmel = this._el('div', 'Ea-himmel');
        himmel.setAttribute('aria-hidden', 'true');
        // Sterne fliegen von außen heran und bleiben dann ruhig funkelnd stehen.
        for (let i = 0; i < 46; i++) {
            const stern = this._el('i', 'Ea-stern');
            const winkel = (i * 137.508) * Math.PI / 180; // goldener Winkel → gleichmäßig verteilt
            const abstand = 26 + ((i * 53) % 60);
            stern.style.setProperty('--x', `${50 + Math.cos(winkel) * abstand * 0.9}vw`);
            stern.style.setProperty('--y', `${50 + Math.sin(winkel) * abstand * 0.7}vh`);
            stern.style.setProperty('--d', `${(i % 7) * 0.4}s`);
            stern.style.setProperty('--s', String(0.5 + (i % 4) * 0.3));
            himmel.append(stern);
        }

        const system = this._el('div', 'Ea-system');
        const R = 120;
        const svg = this._svg('svg', { viewBox: '-170 -170 340 340', 'aria-hidden': 'true', class: 'Ea-bahnen' });
        svg.append(
            this._svg('circle', { class: 'Ea-bahn b1', r: 62, pathLength: 1 }),
            this._svg('circle', { class: 'Ea-bahn b2', r: 92, pathLength: 1 }),
            this._svg('circle', { class: 'Ea-bahn b3', r: R, pathLength: 1 }),
            this._svg('circle', { class: 'Ea-bogen-grund', r: 150 }),
            this._svg('circle', { class: 'Ea-bogen', r: 150, pathLength: 1 })
        );
        // Sternbild-Linien vom Kern nach außen (zeichnen sich beim Anschwellen)
        const linien = this._svg('g', { class: 'Ea-linien' });
        [[-150, -40], [-96, -128], [118, -112], [156, 30], [70, 140]].forEach(([x, y]) => {
            linien.append(this._svg('line', { x1: 0, y1: 0, x2: x, y2: y, pathLength: 1 }));
            linien.append(this._svg('circle', { cx: x, cy: y, r: 2.4 }));
        });
        svg.prepend(linien);

        const kern = this._el('div', 'Ea-kern');
        kern.append(this._pokal());
        system.append(svg, kern);
        // Drei Monde – einer pro Schlag
        [62, 92, R].forEach((r, i) => {
            const bahn = this._el('div', `Ea-mondbahn m${i + 1}`);
            bahn.style.setProperty('--r', `${r}px`);
            bahn.append(this._el('i', 'Ea-mond'));
            system.append(bahn);
        });

        const text = this._el('div', 'Ea-schrift');
        const kopf = this._el('p', 'Ea-kopf');
        kopf.append(this._el('span', '', 'Erfolg freigeschaltet'));
        if (erfolg.gesamt) kopf.append(this._el('b', '', `${erfolg.geschafft} / ${erfolg.gesamt}`));
        const titel = this._el('h2', 'Ea-titel');
        titel.setAttribute('aria-label', erfolg.titel);
        // Buchstaben steigen einzeln auf (als Text-Knoten, nie als HTML)
        [...erfolg.titel].forEach((zeichen, i) => {
            const b = this._el('span', '', zeichen === ' ' ? ' ' : zeichen);
            b.setAttribute('aria-hidden', 'true');
            b.style.setProperty('--i', String(Math.min(i, 40)));
            titel.append(b);
        });
        text.append(kopf, titel);
        if (erfolg.text) text.append(this._el('p', 'Ea-text', erfolg.text));
        text.append(this._el('p', 'Ea-hinweis', 'Klick oder Esc – der Stern fliegt in dein Konto'));

        ebene.append(himmel, system, text);
        return ebene;
    }
};

window.ErfolgAnimation = ErfolgAnimation;

// Vorschau, wenn man in den Einstellungen auf „Vollbild“ umschaltet (nur durch dich, nicht beim Start).
(() => {
    const pruefen = event => {
        if (!event.target?.closest?.('[data-bn-schalter="erfolgVollbild"]')) return;
        if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
        // Der Schalter selbst hat schon umgeschaltet (sein Listener sitzt am Knopf, dieser am Dokument).
        if (window.Benachrichtigungen?.einstellungen?.().erfolgVollbild && ErfolgAnimation.moeglich()) {
            window.setTimeout(() => ErfolgAnimation.vorschau(), 260);
        }
    };
    document.addEventListener('click', pruefen);
    document.addEventListener('keydown', pruefen);
})();
