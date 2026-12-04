/* Orbit – Hilfe: der „in-dev“-Hinweis (mit sehr viel Gelaber) und die Einführungstour.
 * Erweitert window.Orbit (Orbit.js muss vorher geladen sein). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const REPO = 'https://github.com/AstrieOS-modding/AstrieOS-re-ive';
    const WIN_ICON = name => `/Res/Bild/Icon/Window/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };
    const melden = (art, extra = {}) => window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art, ...extra } }));

    // ------------------------------------------------------------------ Gelaber

    const YAP = [
        'Hallo! (｡•̀ᴗ-)✧ Kurz und ehrlich: AstrieOS re-ive ist noch nicht fertig. So richtig nicht fertig.',
        'Und Orbit ist noch frischer. Gerade erst geschlüpft, noch wackelig auf den Beinen, und hat heute zum ersten Mal „Leertaste“ gesagt.',
        'Was heißt das für dich? Dinge können sich ändern, verschwinden, plötzlich glitzern oder an Stellen kaputt sein, an die nicht mal wir gedacht haben.',
        'Wenn etwas komisch aussieht: Das ist kein Bug, das ist ein Feature. … Okay, nein. Wahrscheinlich ein Bug. ( ˘•ω•˘ )',
        'Sternbilder, Tiling, der lebendige Desktop, die Bühne, ein Wecker und sogar Planeten im Gretter sind schon da! Und Fenster fliegen jetzt. Mit Schwung. Wie versprochen. Pinky promise eingelöst. ᕙ(  •̀ ᗜ •́  )ᕗ',
        'Übrigens läuft das hier alles in deinem Browser. Ein ganzes kleines OS. Mit osu!-Beatmaps. Und Benachrichtigungen, die man werfen kann. Wer macht sowas? Wir. Wir machen sowas.',
        'Fun Fact: Der Kern heißt Kern, weil „Leuchtkugel“ zu sehr nach Silvester klang und „Suchknopf“ einfach traurig ist.',
        'Noch ein Fun Fact: Diese Zeilen hat niemand bestellt. Du klickst trotzdem weiter. Respekt.',
        'Du liest das immer noch? Wow. Die meisten haben spätestens bei „Pinky promise“ aufgehört. (⊙_⊙)',
        'Okay, letzte Zeile, ganz ehrlich: Danke fürs Ausprobieren! Ideen oder Bugs? Ab damit ins Repo. ദ്ദി(•̀ ᗜ <)'
    ];
    const LAEUFT = ['Orbit-Leiste & Kern', 'Sternbilder & Tiling', 'Lebendiger Desktop', 'Mediaplayer-Bühne', 'Gretter mit Planeten', 'Schnell-Panel & Wecker', 'Fenster mit Schwung werfen', 'Einstellungen im Orbit-Stil', 'Nutzercenter mit Kontofarbe', 'Einstellungen & Nutzercenter als Fenster', 'Export & Import', 'Mod-Widgets', 'Erfolge als Vollbild-Stern', 'Kern im Takt der Beatmap (mit Kiai-Blitz)', 'Animationen: Ruhig bis Verspielt', 'Einführungstour'];
    const KOMMT = ['Deine Ideen! (ദ്ദി˙ᗜ˙)'];

    Object.assign(Orbit, {
        indev: null,
        indevOffen: false,
        yapIndex: 0,

        indevUmschalten() {
            this.indevOffen ? this.indevSchliessen() : this.indevOeffnen();
        },

        indevOeffnen() {
            if (!this.aktiv) return;
            if (this.offen) this.kernSchliessen();
            if (!this.indev) this._indevBauen();
            this.indevOffen = true;
            this.indev.hidden = false;
            this.leiste?.querySelector('.Orbit-indev')?.setAttribute('aria-expanded', 'true');
            requestAnimationFrame(() => this.indev.classList.add('Open'));
            ton('menu-open');
            this.indev.querySelector('.Orbit-yap-weiter')?.focus({ preventScroll: true });
        },

        indevSchliessen() {
            if (!this.indevOffen) return;
            this.indevOffen = false;
            this.indev.classList.remove('Open');
            this.leiste?.querySelector('.Orbit-indev')?.setAttribute('aria-expanded', 'false');
            window.setTimeout(() => { if (!this.indevOffen) this.indev.hidden = true; }, 200);
            ton('menu-close');
        },

        _indevBauen() {
            const box = el('section', 'Orbit-indev-dialog');
            box.hidden = true;
            box.setAttribute('role', 'dialog');
            box.setAttribute('aria-labelledby', 'Orbit-indev-titel');

            const kopf = el('header', 'Orbit-indev-kopf');
            const titel = el('div');
            titel.append(el('span', 'Orbit-indev-schild', 'IN-DEV'));
            const h = el('h3', '', 'AstrieOS re-ive ist noch in-dev!');
            h.id = 'Orbit-indev-titel';
            const version = document.querySelector('meta[name="astrieos-version"]')?.content || '?';
            titel.append(h, el('small', '', `Version ${version} · Orbit Early Access`));
            const zu = el('button', 'Orbit-indev-zu');
            zu.type = 'button';
            zu.setAttribute('aria-label', 'Schließen');
            const zuBild = el('img');
            zuBild.src = WIN_ICON('close');
            zuBild.alt = '';
            zu.append(zuBild);
            zu.addEventListener('click', () => this.indevSchliessen());
            kopf.append(titel, zu);

            this.yapListe = el('div', 'Orbit-yap');
            this.yapListe.setAttribute('aria-live', 'polite');
            this.yapIndex = 0;
            this._yap(false);
            this._yap(false);

            const status = el('div', 'Orbit-indev-status');
            [['Läuft schon', LAEUFT, 'ja'], ['Kommt noch', KOMMT, 'bald']].forEach(([name, liste, art]) => {
                const spalte = el('div', `Orbit-indev-spalte ${art}`);
                spalte.append(el('h4', '', name));
                liste.forEach(text => spalte.append(el('span', '', text)));
                status.append(spalte);
            });

            const fuss = el('footer', 'Orbit-indev-fuss');
            const weiter = el('button', 'Orbit-knopf haupt Orbit-yap-weiter', 'Weiter yappen …');
            weiter.type = 'button';
            weiter.addEventListener('click', () => this._yap(true));
            const tour = el('button', 'Orbit-knopf', 'Tour starten');
            tour.type = 'button';
            tour.addEventListener('click', () => { this.indevSchliessen(); this.tourStarten(); });
            const repo = el('button', 'Orbit-knopf', 'Repo ansehen');
            repo.type = 'button';
            repo.addEventListener('click', () => { this.indevSchliessen(); window.openBrowser?.(REPO); });
            fuss.append(weiter, tour, repo);

            box.append(kopf, this.yapListe, status, fuss);
            document.body.append(box);
            this.indev = box;

            // Klick daneben oder Esc schließt
            document.addEventListener('pointerdown', event => {
                if (!this.indevOffen || box.contains(event.target) || event.target.closest?.('.Orbit-indev')) return;
                this.indevSchliessen();
            }, true);
            document.addEventListener('keydown', event => {
                if (this.indevOffen && event.key === 'Escape' && !event.defaultPrevented) {
                    event.preventDefault();
                    this.indevSchliessen();
                }
            });
        },

        _yap(mitTon) {
            if (this.yapIndex >= YAP.length) return;
            const zeile = el('p', 'Orbit-yap-zeile', YAP[this.yapIndex]);
            this.yapListe.append(zeile);
            this.yapIndex++;
            if (mitTon) {
                ton('default-select');
                zeile.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
            const knopf = this.indev?.querySelector('.Orbit-yap-weiter') || null;
            if (this.yapIndex >= YAP.length) {
                if (knopf) {
                    knopf.textContent = 'Alles gesagt ✓';
                    knopf.disabled = true;
                }
                melden('yap');
            } else if (knopf && this.yapIndex >= YAP.length - 2) {
                knopf.textContent = 'Noch mehr?! …';
            }
        },

        // ------------------------------------------------------------------ Einführungstour

        TOUR_EINSTELLUNG: 'orbitTourGesehen',
        tour: null,
        tourSchritt: -1,

        _tourPruefen() {
            if (this._tourGeplant || this.tour) return;
            if (window.Nutzerspeicher?.getSetting?.(this.TOUR_EINSTELLUNG, false)) return;
            this._tourGeplant = true;
            const versuchen = () => {
                if (!this.aktiv) { this._tourGeplant = false; return; }
                if (this._gesperrt()) {
                    // Erst nach dem Anmelden
                    window.addEventListener('astrie-session-started', () => window.setTimeout(versuchen, 900), { once: true });
                    return;
                }
                this._tourGeplant = false;
                if (!window.Nutzerspeicher?.getSetting?.(this.TOUR_EINSTELLUNG, false)) this.tourStarten({ willkommen: true });
            };
            window.setTimeout(versuchen, 900);
        },

        _tourSchritte() {
            return [
                {
                    id: 'kern', ziel: '.Orbit-leiste .Orbit-kern', rund: true,
                    klein: 'Der Kern', titel: 'Alles beginnt hier',
                    text: 'Klick auf den leuchtenden Kern – oder drück überall:',
                    tasten: ['Strg', 'Leertaste'],
                    nach: 'Dann einfach tippen: eine App, ein Lied, eine Beatmap oder ein Befehl wie „Material You“.',
                    probier: '✨ Probier\'s aus: Öffne den Kern einmal – die Tour geht danach von selbst weiter.'
                },
                {
                    id: 'apps', ziel: '.Orbit-leiste .Orbit-apps',
                    klein: 'Deine Apps', titel: 'Alles, was du brauchst, unten',
                    punkte: [
                        ['punkt', 'Ein kleiner Punkt: Die App ist offen.'],
                        ['strich', 'Ein leuchtender Strich: Die App ist gerade vorne.'],
                        ['klick', 'Klick auf die vordere App: Sie verschwindet in der Leiste. Nochmal klicken holt sie zurück.']
                    ]
                },
                {
                    id: 'sternbilder', ziel: '.Orbit-leiste .Orbit-sternbilder',
                    klein: 'Sternbilder', titel: 'Mehrere Arbeitsflächen',
                    punkte: [
                        ['klick', 'Klick auf ein Sternbild: dorthin wechseln. Klick auf das aktive: Übersicht über alle.'],
                        ['rechts', 'Ein Fenster an der Titelleiste auf ein Sternbild ziehen – oder mit Schwung draufwerfen: Es zieht dorthin um.'],
                        ['kacheln', 'Der Knopf mit den Kacheln ordnet die Fenster von selbst an (Tiling).'],
                        ['taste', 'Strg + Alt + ←/→ oder 1–9 wechselt, Rechtsklick benennt um.']
                    ]
                },
                {
                    id: 'fenster', ziel: () => this._tourFenster(), vorher: () => this._tourFensterOeffnen(),
                    klein: 'Fenster', titel: 'Jedes Fenster hat drei Knöpfe',
                    knoepfe: [
                        [WIN_ICON('minimize'), 'Minimieren', '– das Fenster wartet unten in der Leiste.'],
                        [WIN_ICON('select_window'), 'Maximieren', '– nimmt den ganzen Platz. Geht auch per Doppelklick auf den Titel.'],
                        [WIN_ICON('close'), 'Schließen', '– weg damit.', 'zu']
                    ],
                    probier: '👆 Fenster lassen sich an der Titelleiste verschieben, unten rechts größer ziehen – und mit Schwung werfen.'
                },
                {
                    id: 'glocke', ziel: '.Orbit-leiste .Orbit-glocke', rund: true,
                    klein: 'Benachrichtigungen', titel: 'Wischen & Werfen',
                    punkte: [
                        ['rechts', 'Nach rechts schieben: ab in den Verlauf, für später.'],
                        ['links', 'Nach links ziehen: losreißen, fallen lassen oder quer durchs Bild werfen.'],
                        ['glocke', 'Die Glocke zeigt, wie viele noch ungelesen sind. Oben im Panel: Kacheln, Lautstärke und Wecker.']
                    ]
                },
                {
                    id: 'indev', ziel: '.Orbit-leiste .Orbit-indev',
                    klein: 'Fast geschafft', titel: 'Orbit ist noch in Entwicklung',
                    text: 'Das orange Schild erinnert daran: Manches fehlt noch oder ändert sich. Klick drauf, wenn du wissen willst, was kommt – und wenn du Zeit für sehr viel Gelaber hast.',
                    nach: 'Die Tour findest du später wieder im Kern: einfach „tour“ tippen.'
                }
            ];
        },

        tourStarten({ willkommen = false } = {}) {
            if (!this.aktiv) return;
            if (this.offen) this.kernSchliessen();
            if (this.indevOffen) this.indevSchliessen();
            this.tourBeenden(false);
            const ebene = el('div', 'Orbit-tour');
            ebene.setAttribute('role', 'dialog');
            ebene.setAttribute('aria-modal', 'true');
            ebene.setAttribute('aria-label', 'Orbit-Einführung');
            this.tourLoch = el('div', 'Orbit-tour-loch');
            this.tourBlase = el('div', 'Orbit-tour-blase');
            ebene.append(el('div', 'Orbit-tour-schleier'), this.tourLoch, this.tourBlase);
            document.body.append(ebene);
            this.tour = ebene;
            this.tourSchritte = this._tourSchritte();
            this._tourLage = () => this._tourPlatzieren();
            window.addEventListener('resize', this._tourLage);
            this._tourKern = event => this._tourKernEreignis(event.detail?.art);
            window.addEventListener('astrie-orbit', this._tourKern);
            this._tourTaste = event => {
                if (!this.tour || this.offen || event.defaultPrevented) return;
                if (event.key === 'Escape') { event.preventDefault(); this.tourBeenden(true); }
                else if (event.key === 'ArrowRight' || (event.key === 'Enter' && !event.target.closest?.('button'))) { event.preventDefault(); this._tourGehe(this.tourSchritt + 1); }
                else if (event.key === 'ArrowLeft') { event.preventDefault(); this._tourGehe(this.tourSchritt - 1); }
            };
            document.addEventListener('keydown', this._tourTaste);
            requestAnimationFrame(() => ebene.classList.add('Open'));
            ton('menu-open');
            if (willkommen) this._tourWillkommen();
            else this._tourGehe(0);
        },

        tourBeenden(gesehen = true) {
            if (!this.tour) return;
            const ebene = this.tour;
            this.tour = null;
            this.tourSchritt = -1;
            window.removeEventListener('resize', this._tourLage);
            window.removeEventListener('astrie-orbit', this._tourKern);
            document.removeEventListener('keydown', this._tourTaste);
            ebene.classList.remove('Open');
            window.setTimeout(() => ebene.remove(), 220);
            if (gesehen) {
                window.Nutzerspeicher?.setSetting?.(this.TOUR_EINSTELLUNG, true);
                ton('menu-close');
            }
        },

        _tourWillkommen() {
            this.tourSchritt = -1;
            this.tour.classList.add('ohne-ziel');
            const blase = this.tourBlase;
            blase.className = 'Orbit-tour-blase Orbit-willkommen';
            blase.replaceChildren();
            blase.append(el('div', 'Orbit-kern Orbit-kern-gross'), el('h2', '', 'Willkommen in Orbit!'),
                el('p', 'Orbit-willkommen-unter', 'Dein neuer Desktop. Eine kurze Tour in 6 Schritten – dauert etwa eine Minute.'));
            const karten = el('div', 'Orbit-willkommen-karten');
            [['Der Kern', 'Strg + Leertaste: Apps, Musik, Beatmaps und Befehle an einem Ort.'],
                ['Sternbilder', 'Mehrere Arbeitsflächen. Fenster einfach hineinziehen – oder von selbst anordnen lassen.'],
                ['Wischen & Werfen', 'Benachrichtigungen nach rechts in den Verlauf, nach links losreißen.'],
                ['In Entwicklung', 'Orbit ist Early Access – manches kommt erst noch.']]
                .forEach(([t, x], i) => {
                    const karte = el('div', 'Orbit-willkommen-karte');
                    karte.append(el('span', 'nr', String(i + 1)), el('b', '', t), el('span', '', x));
                    karten.append(karte);
                });
            const fuss = el('div', 'Orbit-willkommen-fuss');
            const spaeter = el('button', 'Orbit-knopf', 'Überspringen');
            spaeter.type = 'button';
            spaeter.addEventListener('click', () => this.tourBeenden(true));
            const los = el('button', 'Orbit-knopf haupt', 'Tour starten →');
            los.type = 'button';
            los.addEventListener('click', () => this._tourGehe(0));
            fuss.append(spaeter, los);
            blase.append(karten, fuss, el('p', 'Orbit-willkommen-klein', 'Später wieder ansehen: im Kern „tour“ tippen oder über das in-dev-Schild.'));
            this.tourLoch.hidden = true;
            this._tourPlatzieren();
            los.focus({ preventScroll: true });
        },

        async _tourGehe(index) {
            if (!this.tour) return;
            const schritte = this.tourSchritte;
            if (index < 0) return this._tourWillkommen();
            if (index >= schritte.length) {
                melden('tour');
                return this.tourBeenden(true);
            }
            this.tourSchritt = index;
            const schritt = schritte[index];
            if (schritt.vorher) await schritt.vorher();
            if (!this.tour || this.tourSchritt !== index) return;
            this.tour.classList.remove('ohne-ziel');
            this.tourBlase.className = 'Orbit-tour-blase';
            this._tourBlaseFuellen(schritt, index, schritte.length);
            this.tourLoch.hidden = false;
            this.tourLoch.classList.toggle('rund', Boolean(schritt.rund));
            this._tourPlatzieren();
            ton('default-select');
        },

        _tourBlaseFuellen(schritt, index, anzahl) {
            const b = this.tourBlase;
            b.replaceChildren();
            b.append(el('small', '', `Schritt ${index + 1} von ${anzahl} · ${schritt.klein}`), el('h3', '', schritt.titel));
            if (schritt.text) b.append(el('p', '', schritt.text));
            if (schritt.tasten) {
                const tasten = el('div', 'Orbit-tasten');
                schritt.tasten.forEach(t => tasten.append(el('kbd', '', t)));
                b.append(tasten);
            }
            if (schritt.knoepfe) {
                schritt.knoepfe.forEach(([icon, name, rest, art]) => {
                    const zeile = el('div', 'Orbit-tour-knopf');
                    const k = el('span', `Orbit-tour-fk ${art || ''}`);
                    const img = el('img');
                    img.src = icon;
                    img.alt = '';
                    k.append(img);
                    const text = el('span');
                    text.append(el('b', '', name), document.createTextNode(` ${rest}`));
                    zeile.append(k, text);
                    b.append(zeile);
                });
            }
            if (schritt.punkte) {
                const liste = el('ul', 'Orbit-tour-punkte');
                schritt.punkte.forEach(([art, text]) => {
                    const li = el('li', art, text);
                    liste.append(li);
                });
                b.append(liste);
            }
            if (schritt.nach) b.append(el('p', '', schritt.nach));
            if (schritt.probier) b.append(el('div', 'Orbit-tour-probier', schritt.probier));

            const fuss = el('div', 'Orbit-tour-fuss');
            const punkte = el('span', 'Orbit-tour-fortschritt');
            for (let i = 0; i < anzahl; i++) punkte.append(el('i', i === index ? 'an' : (i < index ? 'fertig' : '')));
            const zurueck = el('button', 'Orbit-knopf', index === 0 ? 'Tour beenden' : 'Zurück');
            zurueck.type = 'button';
            zurueck.addEventListener('click', () => (index === 0 ? this.tourBeenden(true) : this._tourGehe(index - 1)));
            const weiter = el('button', 'Orbit-knopf haupt', index === anzahl - 1 ? 'Fertig ✓' : 'Weiter');
            weiter.type = 'button';
            weiter.addEventListener('click', () => this._tourGehe(index + 1));
            fuss.append(punkte, zurueck, weiter);
            b.append(fuss);
            b.append(el('span', 'Orbit-tour-pfeil'));
            weiter.focus({ preventScroll: true });
        },

        _tourZiel() {
            const schritt = this.tourSchritte?.[this.tourSchritt];
            if (!schritt) return null;
            return typeof schritt.ziel === 'function' ? schritt.ziel() : document.querySelector(schritt.ziel);
        },

        _tourPlatzieren() {
            if (!this.tour) return;
            const blase = this.tourBlase;
            const ziel = this.tourSchritt >= 0 ? this._tourZiel() : null;
            if (!ziel) {
                blase.style.left = '50%';
                blase.style.top = '50%';
                blase.style.transform = 'translate(-50%, -50%)';
                blase.dataset.seite = '';
                this.tourLoch.hidden = true;
                return;
            }
            const r = ziel.getBoundingClientRect();
            const rand = this.tourLoch.classList.contains('rund') ? 6 : 5;
            Object.assign(this.tourLoch.style, {
                left: `${r.left - rand}px`, top: `${r.top - rand}px`, width: `${r.width + rand * 2}px`, height: `${r.height + rand * 2}px`
            });
            blase.style.transform = 'none';
            const bb = blase.getBoundingClientRect();
            const oben = r.top + r.height / 2 > window.innerHeight / 2;
            const mitte = r.left + r.width / 2;
            const x = Math.min(Math.max(12, mitte - bb.width / 2), window.innerWidth - bb.width - 12);
            const y = oben ? r.top - bb.height - 22 : r.bottom + 22;
            blase.style.left = `${Math.round(x)}px`;
            blase.style.top = `${Math.round(Math.max(12, Math.min(y, window.innerHeight - bb.height - 12)))}px`;
            blase.dataset.seite = oben ? 'oben' : 'unten';
            blase.style.setProperty('--pfeil-x', `${Math.round(Math.min(Math.max(24, mitte - x), bb.width - 24))}px`);
        },

        _tourFenster() {
            const wm = window.WindowManager;
            const win = wm?.windows?.datein;
            return win && !win.minimized ? win.outline.querySelector('.Window-controls') : null;
        },

        async _tourFensterOeffnen() {
            const wm = window.WindowManager;
            const win = wm?.windows?.datein;
            if (win?.minimized) wm.restoreWindow('datein');
            else if (!win) await window.openDateinWindow?.();
            else wm.focusWindow('datein');
            // warten, bis das Fenster steht (Öffnen-Animation)
            await new Promise(resolve => window.setTimeout(resolve, 280));
        },

        _tourKernEreignis(art) {
            if (!this.tour) return;
            const schritt = this.tourSchritte?.[this.tourSchritt];
            if (art === 'kern-offen') this.tour.classList.add('versteckt');
            if (art === 'kern-zu') {
                this.tour.classList.remove('versteckt');
                if (schritt?.id === 'kern') window.setTimeout(() => this._tourGehe(this.tourSchritt + 1), 220);
            }
        }
    });
})();
