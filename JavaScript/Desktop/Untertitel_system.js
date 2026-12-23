// Untertitel: Gesprochenes und Geräusche werden zu Text (unten in der Mitte, über der Taskbar).
//
// Untertitel.zeigen('Hallo!', { sprecher: 'Astrie', dauer: 3000 })   → Sprache / Text von Mods
// Untertitel.geraeusch('Benachrichtigung')                             → „♪ Benachrichtigung“ (nur im Modus „Alles“)
//
// Modi (Einstellungen → Audio → Untertitel): aus | sprache („Sprache & Mods“) | alles (zusätzlich Geräusche).
// Mods zeigen Untertitel über astrie.untertitel.zeigen (Erlaubnis „untertitel“, siehe Mod_kern.js).
const Untertitel = {
    MODI: ['aus', 'sprache', 'alles'],
    LABELS: { aus: 'Aus', sprache: 'Sprache & Mods', alles: 'Alles (auch Geräusche)' },
    STANDARD: 'sprache',
    MAX_ZEILEN: 3,

    // Systemtöne, die im Modus „Alles“ beschrieben werden. Hover-/Klick-Ticks bewusst nicht (zu viele).
    GERAEUSCHE: {
        'notification-default': 'Benachrichtigung',
        'notification-done': 'Erfolgston',
        'notification-error': 'Fehlerton',
        'notification-cancel': 'Abbruchton',
        'achievement': 'Erfolgs-Fanfare',
        'glass-break-1': 'Glas zerbricht',
        'glass-break-2': 'Glas zerbricht',
        'menu-open': 'Menü öffnet sich',
        'menu-close': 'Menü schließt sich'
    },

    zeilen: [],
    _id: 0,
    _gebunden: false,

    init() {
        this._wrapSound();
        window.addEventListener('astrie-kiai', event => {
            if (event.detail?.type === 'start') this.geraeusch('Kiai-Time!', { dauer: 2200 });
        });
        this._bindEinstellungen();
        document.addEventListener('settings-template-ready', () => this._bindEinstellungen());
    },

    get modus() {
        const wert = window.Nutzerspeicher?.getSetting?.('untertitelModus', this.STANDARD);
        return this.MODI.includes(wert) ? wert : this.STANDARD;
    },

    set modus(wert) {
        if (!this.MODI.includes(wert)) return;
        window.Nutzerspeicher?.setSetting?.('untertitelModus', wert);
        if (wert === 'aus') this.leeren();
        this._renderEinstellungen();
    },

    // Gibt die ID der Zeile zurück (oder null, wenn Untertitel aus sind).
    zeigen(text, { sprecher = '', dauer = 3000, art = 'sprache', quelle = 'system' } = {}) {
        const modus = this.modus;
        if (modus === 'aus' || (art === 'geraeusch' && modus !== 'alles')) return null;
        text = String(text ?? '').trim().slice(0, 200);
        if (!text) return null;
        const ebene = this._ebene();
        if (!ebene) return null;

        // Gleicher Sprecher, gleicher Text kurz hintereinander: nur verlängern statt doppelt zeigen.
        const gleich = this.zeilen.find(z => z.text === text && z.sprecher === sprecher && z.art === art);
        if (gleich) {
            this._timer(gleich, dauer);
            return gleich.id;
        }

        const zeile = { id: ++this._id, text, sprecher: String(sprecher || '').slice(0, 40), art, quelle, element: null, timer: 0 };
        const element = document.createElement('p');
        element.className = 'Untertitel-zeile';
        element.dataset.art = art;
        if (art === 'geraeusch') {
            element.textContent = `♪ ${text}`;
        } else {
            if (zeile.sprecher) {
                const name = document.createElement('strong');
                name.className = 'Untertitel-sprecher';
                name.textContent = `${zeile.sprecher}: `;
                element.append(name);
            }
            element.append(document.createTextNode(text));
        }
        zeile.element = element;
        ebene.content.append(element);
        this.zeilen.push(zeile);
        while (this.zeilen.length > this.MAX_ZEILEN) this.ausblenden(this.zeilen[0].id, true);
        this._offen();
        this._timer(zeile, dauer);
        return zeile.id;
    },

    /** Text einer sichtbaren Zeile ersetzen (z. B. Live-Untertitel, die mitschreiben). → false, wenn sie schon weg ist. */
    aktualisieren(id, text, dauer = 3000) {
        const zeile = this.zeilen.find(z => z.id === id);
        text = String(text ?? '').trim().slice(-200);
        if (!zeile || !text || !zeile.element?.isConnected) return false;
        zeile.text = text;
        const knoten = [...zeile.element.childNodes].reverse().find(n => n.nodeType === Node.TEXT_NODE);
        if (knoten) knoten.textContent = zeile.art === 'geraeusch' ? `♪ ${text}` : text;
        this._timer(zeile, dauer);
        return true;
    },

    /** Liedtext (Lyrics.js): { text, danach, stil } oder null (stil: Lyrics.stil, für Effekte auch von, dauer, worte, zeit). Eigene Fläche über den anderen Zeilen, eigener Schalter.
     *  Nicht vorgelesen: Ein Screenreader würde sonst über die Musik reden. Zum Nachlesen gibt es das Lyrics-Fenster. */
    lyrics(x) {
        const ebene = this._ebene();
        if (!ebene) return;
        let feld = ebene.ui.querySelector('.Untertitel-lyrics');
        if (!x) {
            const zu = () => { feld.hidden = true; this._offen(); };
            if (feld && !feld.hidden && !window.LyricsEffekte?.weg(feld, zu)) zu();
            return;
        }
        if (!feld) {
            feld = document.createElement('div');
            feld.className = 'Untertitel-lyrics';
            feld.setAttribute('aria-hidden', 'true');
            feld.translate = false;
            feld.append(document.createElement('p'), document.createElement('p'));
            ebene.ui.prepend(feld);
        }
        const war = feld.hidden;
        this.lyricsMalen(feld, x);
        if (war || !ebene.ui.classList.contains('Open')) this._offen();
    },
    /** Eine Zeile in ihr Feld schreiben, auch für die Vorschau im Lyrics-Fenster */
    lyricsMalen(feld, x) {
        this.lyricsStil(feld, x.stil);
        feld.hidden = false;                       // Effekte messen den Platz der Zeile
        if (window.LyricsEffekte?.malen(feld, x)) return;
        const [jetzt, danach] = feld.children;
        if (jetzt.textContent !== x.text) {
            jetzt.textContent = x.text;
            jetzt.style.animation = 'none';
            void jetzt.offsetWidth;                // Einblenden neu starten
            jetzt.style.animation = '';
        }
        if (danach.textContent !== (x.danach || '')) danach.textContent = x.danach || '';
    },
    /** Aussehen der Liedtexte, auch für die Vorschau im Lyrics-Fenster */
    lyricsStil(feld, stil) {
        const s = stil || {}, d = feld.dataset, eigene = /^#[0-9a-f]{6}$/i.test(s.farbe || '');
        for (const [name, wert] of Object.entries({ groesse: s.groesse || 'm', ort: s.ort || 'unten', schrift: s.schrift || 'normal', kasten: s.kasten || 'ohne', bewegung: s.bewegung || 'hoch' })) if (d[name] !== wert) d[name] = wert;
        // Aufgehellt: Im hellen Touch-Design ist der Akzent dunkel und wäre auf dunklem Grund kaum zu lesen.
        const farbe = eigene ? s.farbe : s.farbe === 'akzent' ? 'color-mix(in srgb, var(--astrie-akzent, #cfa8f5) 45%, #fff)' : '';
        // Zu einer dunklen Schrift gehört ein heller Schatten, sonst ist sie auf nichts zu lesen.
        const [r, g, b] = eigene ? [1, 3, 5].map(i => parseInt(s.farbe.slice(i, i + 2), 16)) : [255, 255, 255], hell = r * 0.3 + g * 0.59 + b * 0.11 > 110;
        if (d.farbe !== (s.farbe || '')) { d.farbe = s.farbe || ''; feld.style.setProperty('--lt-farbe', farbe || '#fff'); feld.style.setProperty('--lt-grund', hell ? '0 0 0' : '255 255 255'); }
        window.LyricsEffekte?.aussehen(feld, s);
    },
    _offen() {
        const ebene = this._ebene(), lied = ebene?.ui.querySelector('.Untertitel-lyrics');
        ebene?.ui.classList.toggle('Open', this.zeilen.length > 0 || Boolean(lied && !lied.hidden));
        if (ebene) ebene.content.hidden = !this.zeilen.length;
    },

    geraeusch(beschreibung, optionen = {}) {
        return this.zeigen(beschreibung, { dauer: 1800, ...optionen, art: 'geraeusch' });
    },

    ausblenden(id, sofort = false) {
        const index = this.zeilen.findIndex(z => z.id === id);
        if (index < 0) return;
        const [zeile] = this.zeilen.splice(index, 1);
        window.clearTimeout(zeile.timer);
        if (sofort) zeile.element.remove();
        else {
            zeile.element.classList.add('is-leaving');
            window.setTimeout(() => zeile.element.remove(), 200);
        }
        if (!this.zeilen.length) this._offen();
    },

    leeren() {
        [...this.zeilen].forEach(z => this.ausblenden(z.id, true));
    },

    _timer(zeile, dauer) {
        window.clearTimeout(zeile.timer);
        const ms = Math.max(500, Math.min(15000, Number(dauer) || 3000));
        zeile.timer = window.setTimeout(() => this.ausblenden(zeile.id), ms);
    },

    _ebene() {
        const ui = document.querySelector('.Untertitel-ui');
        const content = ui?.querySelector('.Untertitel-content');
        return ui && content ? { ui, content } : null;
    },

    // Systemtöne → Geräusch-Untertitel, ohne Soundeffekt.js umzubauen.
    _wrapSound() {
        if (typeof Sound === 'undefined' || Sound._untertitel) return;
        const play = Sound.play.bind(Sound);
        Sound._untertitel = true;
        Sound.play = (name, ...rest) => {
            const ergebnis = play(name, ...rest);
            const beschreibung = this.GERAEUSCHE[name];
            if (beschreibung) this.geraeusch(beschreibung);
            return ergebnis;
        };
    },

    _bindEinstellungen() {
        const knopf = document.querySelector('[data-untertitel-modus]');
        if (knopf && !knopf.dataset.bound) {
            knopf.dataset.bound = 'true';
            knopf.addEventListener('click', () => {
                const modi = this.MODI;
                this.modus = modi[(modi.indexOf(this.modus) + 1) % modi.length];
                if (this.modus !== 'aus') this.zeigen(`Untertitel: ${this.LABELS[this.modus]}`, { sprecher: 'AstrieOS', dauer: 1800 });
            });
        }
        const test = document.querySelector('[data-untertitel-test]');
        if (test && !test.dataset.bound) {
            test.dataset.bound = 'true';
            test.addEventListener('click', () => {
                this.zeigen('So sehen Untertitel aus.', { sprecher: 'AstrieOS', dauer: 3500 });
                window.setTimeout(() => this.geraeusch('Beispiel-Geräusch'), 500);
            });
        }
        this._renderEinstellungen();
    },

    _renderEinstellungen() {
        const span = document.getElementById('Untertitel-modus');
        if (span) span.textContent = this.LABELS[this.modus];
        document.querySelector('[data-untertitel-modus]')?.setAttribute('aria-pressed', String(this.modus !== 'aus'));
    }
};

window.Untertitel = Untertitel;
Untertitel.init();
