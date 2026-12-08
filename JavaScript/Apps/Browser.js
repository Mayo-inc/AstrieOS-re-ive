/* Astrie Browser
 *
 * Ein Browser im AstrieOS-Fenster. Weil viele große Seiten das Einbetten verbieten
 * (X-Frame-Options / frame-ancestors), zeigt er jede Adresse auf dem besten möglichen Weg:
 *   astrie://…              eigene Seiten (Start, Suche, Verlauf, Lesezeichen)
 *   *.wikipedia.org/wiki/…  Lesemodus über die Wikipedia-REST-API (CORS erlaubt), im AstrieOS-Design
 *   github.com/<o>/<r>      README im Lesemodus über die GitHub-API
 *   YouTube                 als einbettbares Video (youtube-nocookie.com)
 *   bekannte Blockierer     Ersatzkarte mit „Im echten Tab öffnen“
 *   alles andere            eingebettet (iframe, sandbox), mit Hinweisleiste
 *
 * Fremdes HTML (Wikipedia, GitHub) wird nie direkt eingesetzt, sondern Element für Element
 * über eine Erlaubt-Liste nachgebaut (_saeubern): keine Skripte, Styles, Event-Handler.
 *
 * Tabs: ziehen = umsortieren, nach unten ziehen = losreißen und wegwerfen (Wurfphysik).
 *
 * astrie://osu – osu! Beatmaps (Suche, Filter, Entdecken, Detail, Downloads): eigenes Modul Browser_osu.js. */
(() => {
    const ICONS = {
        plus: 'M11 13H5v-2h6V5h2v6h6v2h-6v6h-2z',
        zurueck: 'm7.825 13l5.6 5.6L12 20l-8-8l8-8l1.425 1.4l-5.6 5.6H20v2z',
        vor: 'M16.175 13H4v-2h12.175l-5.6-5.6L12 4l8 8l-8 8l-1.425-1.4z',
        neuladen: 'M12 20q-3.35 0-5.675-2.325T4 12t2.325-5.675T12 4q1.725 0 3.3.712T18 6.75V4h2v7h-7V9h4.2q-.8-1.4-2.187-2.2T12 6Q9.5 6 7.75 7.75T6 12t1.75 4.25T12 18q1.925 0 3.475-1.1T17.65 14h2.1q-.7 2.65-2.85 4.325T12 20',
        start: 'M4 21V9l8-6l8 6v12h-6v-7h-4v7z',
        stern: 'm8.85 16.825l3.15-1.9l3.15 1.925l-.825-3.6l2.775-2.4l-3.65-.325l-1.45-3.4l-1.45 3.375l-3.65.325l2.775 2.425zM5.825 21l1.625-7.025L2 9.25l7.2-.625L12 2l2.8 6.625l7.2.625l-5.45 4.725L18.175 21L12 17.275zM12 12.25',
        sternVoll: 'm5.825 21l1.625-7.025L2 9.25l7.2-.625L12 2l2.8 6.625l7.2.625l-5.45 4.725L18.175 21L12 17.275z',
        extern: 'M5 21q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h7v2H5v14h14v-7h2v7q0 .825-.587 1.413T19 21zm4.7-5.3l-1.4-1.4L17.6 5H14V3h7v7h-2V6.4z',
        suche: 'M19.6 21l-6.3-6.3q-.75.6-1.725.95T9.5 16q-2.725 0-4.612-1.888T3 9.5t1.888-4.612T9.5 3t4.613 1.888T16 9.5q0 1.1-.35 2.075T14.7 13.3l6.3 6.3zM9.5 14q1.875 0 3.188-1.312T14 9.5t-1.312-3.187T9.5 5T6.313 6.313T5 9.5t1.313 3.188T9.5 14',
        buch: 'M6.5 20q-1.45 0-2.475-1.025T3 16.5v-9q0-1.45 1.025-2.475T6.5 4H21v12.5q-.625 0-1.062.438T19.5 18t.438 1.063T21 19.5V20zm0-2h12.025q-.15-.35-.238-.725T18.2 16.5q0-.4.088-.775t.237-.725H6.5q-.65 0-1.075.438T5 16.5q0 .65.425 1.075T6.5 18',
        welt: 'M12 22q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22m0-2.05q.65-.9 1.125-1.875T13.9 16h-3.8q.3 1.1.775 2.075T12 19.95m-2.6-.4q-.45-.825-.787-1.713T8.05 16H5.1q.725 1.25 1.813 2.175T9.4 19.55m5.2 0q1.4-.45 2.488-1.375T18.9 16h-2.95q-.225.95-.562 1.838T14.6 19.55M4.25 14h3.4q-.075-.5-.112-.987T7.5 12t.038-1.012T7.65 10h-3.4q-.125.5-.187.988T4 12t.063 1.013t.187.987m5.4 0h4.7q.075-.5.113-.987T14.5 12t-.037-1.012T14.35 10h-4.7q-.075.5-.112.988T9.5 12t.038 1.013t.112.987m6.7 0h3.4q.125-.5.188-.987T20 12t-.062-1.012T19.75 10h-3.4q.075.5.113.988T16.5 12t-.038 1.013t-.112.987m-.4-6h2.95q-.725-1.25-1.812-2.175T14.6 4.45q.45.825.788 1.713T15.95 8M10.1 8h3.8q-.3-1.1-.775-2.075T12 4.05q-.65.9-1.125 1.875T10.1 8m-5 0h2.95q.225-.95.563-1.838T9.4 4.45Q8 4.9 6.912 5.825T5.1 8',
        video: 'm9.5 16.5l7-4.5l-7-4.5zM4 20q-.825 0-1.412-.587T2 18V6q0-.825.588-1.412T4 4h16q.825 0 1.413.588T22 6v12q0 .825-.587 1.413T20 20z',
        astrie: 'M12 22q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2q.4 0 .8.025t.8.075q-.6.85-.95 1.85t-.35 2.05q0 2.75 1.938 4.688T18.925 12.6q1.05 0 2.038-.337t1.837-.938q.05.4.075.788T22.9 12.9q-.2 1.95-1.012 3.663t-2.175 3.024T16.55 21.4T12 22',
        osu: 'M12 22q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22m0-2q3.35 0 5.675-2.325T20 12t-2.325-5.675T12 4T6.325 6.325T4 12t2.325 5.675T12 20m0-3q-2.075 0-3.537-1.463T7 12t1.463-3.537T12 7t3.538 1.463T17 12t-1.463 3.538T12 17',
        play: 'M8 19V5l11 7z',
        pause: 'M14 19V5h4v14zm-8 0V5h4v14z',
        download: 'M12 16l-5-5l1.4-1.45l2.6 2.6V4h2v8.15l2.6-2.6L17 11zm-6 4q-.825 0-1.412-.587T4 18v-3h2v3h12v-3h2v3q0 .825-.587 1.413T18 20z',
        zu: 'M6.4 19L5 17.6l5.6-5.6L5 6.4L6.4 5l5.6 5.6L17.6 5L19 6.4L13.4 12l5.6 5.6l-1.4 1.4l-5.6-5.6z'
    };

    const svg = (name, klasse = '') => {
        const ns = 'http://www.w3.org/2000/svg';
        const el = document.createElementNS(ns, 'svg');
        el.setAttribute('viewBox', '0 0 24 24');
        el.setAttribute('aria-hidden', 'true');
        if (klasse) el.setAttribute('class', klasse);
        const pfad = document.createElementNS(ns, 'path');
        pfad.setAttribute('d', ICONS[name] || ICONS.welt);
        pfad.setAttribute('fill', 'currentColor');
        el.append(pfad);
        return el;
    };

    const neu = (tag, klasse, text) => {
        const el = document.createElement(tag);
        if (klasse) el.className = klasse;
        if (text !== undefined) el.textContent = text;
        return el;
    };

    // Seiten, die das Einbetten nachweislich verbieten: gleich die Ersatzkarte zeigen statt einer weißen Fläche.
    const BLOCKIERT = [
        'google.', 'youtube.com', 'github.com', 'gitlab.com', 'reddit.com', 'x.com', 'twitter.com', 'facebook.com',
        'instagram.com', 'tiktok.com', 'amazon.', 'twitch.tv', 'discord.com', 'stackoverflow.com', 'stackexchange.com',
        'osu.ppy.sh', 'netflix.com', 'linkedin.com', 'microsoft.com', 'live.com', 'apple.com', 'duckduckgo.com',
        'bing.com', 'spotify.com', 'chatgpt.com', 'openai.com', 'claude.ai', 'anthropic.com', 'pinterest.', 'ebay.',
        'paypal.com', 'wikipedia.org', 'wikimedia.org', 'netlify.com', 'whatsapp.com', 'telegram.org', 'yahoo.com',
        'tumblr.com', 'steamcommunity.com', 'store.steampowered.com', 'roblox.com', 'notion.so', 'figma.com'
    ];

    const STANDARD_LESEZEICHEN = [
        { titel: 'Wikipedia', url: 'https://de.wikipedia.org/wiki/Wikipedia:Hauptseite' },
        { titel: 'AstrieOS auf GitHub', url: 'https://github.com/AstrieOS-modding/AstrieOS-re-ive' },
        { titel: 'osu! (Wikipedia)', url: 'https://de.wikipedia.org/wiki/Osu!' },
        { titel: 'osu!', url: 'https://osu.ppy.sh/' }
    ];

    // Erlaubte Elemente und Attribute für fremdes HTML im Lesemodus.
    const ERLAUBT = new Set([
        'p', 'a', 'b', 'i', 'strong', 'em', 'u', 's', 'small', 'sup', 'sub', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
        'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'pre', 'code', 'kbd', 'table', 'caption', 'thead', 'tbody',
        'tfoot', 'tr', 'th', 'td', 'figure', 'figcaption', 'img', 'section', 'div', 'span', 'abbr', 'cite', 'q', 'mark',
        'time', 'del', 'ins', 'details', 'summary', 'picture'
    ]);
    const WEGLASSEN = new Set([
        'script', 'style', 'link', 'meta', 'iframe', 'frame', 'object', 'embed', 'form', 'input', 'button', 'select',
        'textarea', 'noscript', 'template', 'svg', 'math', 'audio', 'video', 'source', 'base', 'title', 'head', 'canvas'
    ]);
    const WEGLASSEN_SELEKTOR = [
        '.mw-editsection', '.navbox', '.navbox-styles', '.noprint', '.mw-empty-elt', '.sistersitebox', '.metadata',
        '[role="navigation"]', '.mw-jump-link', '.catlinks', '.printfooter', '.ambox', '.anchor-link', '.octicon'
    ].join(',');

    const AstrieBrowser = {
        MAX_TABS: 12,
        MAX_VERLAUF: 200,
        MAX_LESEZEICHEN: 40,
        WIKI_SPRACHE: 'de',

        root: null,
        signal: null,
        tabs: [],
        aktiv: null,
        folge: 0,
        wartend: [],

        // ------------------------------------------------------------ Start

        mount(root, signal) {
            this.root = root.querySelector('.Br') || root;
            this.signal = signal;
            this.tabs = [];
            this.aktiv = null;
            const $ = sel => this.root.querySelector(sel);
            this.el = {
                tabs: $('[data-br-tabs]'),
                inhalt: $('[data-br-inhalt]'),
                form: $('[data-br-form]'),
                adresse: $('[data-br-adresse]'),
                modus: $('[data-br-modus]'),
                laden: $('[data-br-laden]'),
                zurueck: $('[data-br-zurueck]'),
                vor: $('[data-br-vor]'),
                neuladen: $('[data-br-neuladen]'),
                start: $('[data-br-start]'),
                stern: $('[data-br-stern]'),
                extern: $('[data-br-extern]'),
                neu: $('[data-br-neu]')
            };
            this.root.querySelectorAll('[data-br-icon]').forEach(knopf => knopf.append(svg(knopf.dataset.brIcon)));

            const an = (el, typ, fn) => el?.addEventListener(typ, fn, { signal });
            an(this.el.neu, 'click', () => this.neuerTab('astrie://start'));
            an(this.el.zurueck, 'click', () => this.zurueck());
            an(this.el.vor, 'click', () => this.vor());
            an(this.el.neuladen, 'click', () => this.neuladen());
            an(this.el.start, 'click', () => this.navigieren(this._tab(), 'astrie://start'));
            an(this.el.stern, 'click', () => this._sternUmschalten());
            an(this.el.extern, 'click', () => this._extern(this._url()));
            an(this.el.form, 'submit', event => {
                event.preventDefault();
                const text = this.el.adresse.value.trim();
                if (!text) return;
                this.el.adresse.blur();
                this.navigieren(this._tab(), text);
            });
            an(this.el.adresse, 'focus', () => this.el.adresse.select());
            an(this.el.adresse, 'keydown', event => {
                if (event.key === 'Escape') {
                    this.el.adresse.value = this._anzeigeUrl(this._url());
                    this.el.adresse.blur();
                }
            });
            // Links im Lesemodus und auf eigenen Seiten
            an(this.el.inhalt, 'click', event => this._linkKlick(event));
            an(this.el.inhalt, 'auxclick', event => { if (event.button === 1) this._linkKlick(event); });

            signal.addEventListener('abort', () => {
                this._tabsSpeichern();
                this.tabs.forEach(tab => tab.abbruch?.abort());
                this._vorschauStopp();
                this.tabs = [];
                this.root = null;
            }, { once: true });

            this._wiederherstellen();
            const wartend = this.wartend.splice(0);
            wartend.forEach(url => this.neuerTab(url));
            if (!this.tabs.length) this.neuerTab('astrie://start');
        },

        /** Von außen (z. B. openBrowser(url)): Adresse in einem neuen Tab öffnen. */
        oeffnenUrl(url) {
            if (!this.root) {
                this.wartend.push(url);
                return;
            }
            // Am Handy keinen Tab-Stapel aufbauen: dieselbe Adresse ist schon offen → dorthin wechseln.
            if (window.Touch?.aktiv) {
                const ziel = this._aufloesen(url);
                const offen = this.tabs.find(t => t.eintraege[t.index] === ziel);
                if (offen) return this.aktivieren(offen.id);
            }
            this.neuerTab(url);
        },

        // ------------------------------------------------------------ Tabs

        neuerTab(eingabe = 'astrie://start', { aktivieren = true, verlauf = null } = {}) {
            if (!this.root) return null;
            if (this.tabs.length >= this.MAX_TABS) {
                window.Benachrichtigungen?.zeigen({ titel: 'Zu viele Tabs', text: `Mehr als ${this.MAX_TABS} Tabs passen nicht in den Astrie Browser.`, typ: 'warnung', quelle: 'Browser', verlauf: false });
                return null;
            }
            const tab = {
                id: `tab-${++this.folge}`,
                eintraege: verlauf?.eintraege?.length ? verlauf.eintraege.slice(-30) : [this._aufloesen(eingabe)],
                index: 0,
                titel: 'Neuer Tab',
                icon: null,
                modus: '',
                laedt: false,
                abbruch: null,
                seite: neu('div', 'Br-seite'),
                el: null
            };
            tab.index = verlauf ? Math.min(Math.max(0, verlauf.index ?? tab.eintraege.length - 1), tab.eintraege.length - 1) : 0;
            tab.seite.hidden = true;
            tab.seite.setAttribute('role', 'tabpanel');
            this.el.inhalt.append(tab.seite);

            const aktuelleStelle = this.tabs.findIndex(t => t.id === this.aktiv);
            this.tabs.splice(aktuelleStelle >= 0 ? aktuelleStelle + 1 : this.tabs.length, 0, tab);
            tab.el = this._tabElement(tab);
            this._tabsRendern();
            if (aktivieren) this.aktivieren(tab.id);
            this._laden(tab);
            return tab;
        },

        schliessenTab(id) {
            const stelle = this.tabs.findIndex(t => t.id === id);
            if (stelle < 0) return;
            const [tab] = this.tabs.splice(stelle, 1);
            tab.abbruch?.abort();
            tab.seite.remove();
            tab.el.remove();
            if (!this.tabs.length) {
                this.neuerTab('astrie://start');
                return;
            }
            if (this.aktiv === id) this.aktivieren(this.tabs[Math.min(stelle, this.tabs.length - 1)].id);
            this._tabsSpeichern();
        },

        aktivieren(id) {
            this.aktiv = id;
            this.tabs.forEach(tab => {
                const an = tab.id === id;
                tab.seite.hidden = !an;
                tab.el.classList.toggle('is-aktiv', an);
                tab.el.setAttribute('aria-selected', String(an));
                tab.el.tabIndex = an ? 0 : -1;
            });
            this._ui();
            this._tabsSpeichern();
        },

        _tab() {
            return this.tabs.find(t => t.id === this.aktiv) || this.tabs[0];
        },

        _url(tab = this._tab()) {
            return tab?.eintraege[tab.index] || 'astrie://start';
        },

        _tabElement(tab) {
            const el = neu('div', 'Br-tab');
            el.setAttribute('role', 'tab');
            el.dataset.tab = tab.id;
            el.append(neu('span', 'Br-tab-icon'), neu('span', 'Br-tab-titel', tab.titel));
            const zu = neu('button', 'Br-tab-zu');
            zu.type = 'button';
            zu.setAttribute('aria-label', 'Tab schließen');
            zu.append(svg('zu'));
            el.append(zu);

            zu.addEventListener('click', event => {
                event.stopPropagation();
                this.schliessenTab(tab.id);
            });
            el.addEventListener('auxclick', event => {
                if (event.button === 1) {
                    event.preventDefault();
                    this.schliessenTab(tab.id);
                }
            });
            el.addEventListener('keydown', event => {
                if (event.key === 'Delete') this.schliessenTab(tab.id);
                if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                    const stelle = this.tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : -1);
                    const ziel = this.tabs[(stelle + this.tabs.length) % this.tabs.length];
                    this.aktivieren(ziel.id);
                    ziel.el.focus();
                }
            });
            this._tabZiehen(tab, el);
            return el;
        },

        /** Tab ziehen: waagerecht umsortieren, nach unten losreißen und wegwerfen. */
        _tabZiehen(tab, el) {
            el.addEventListener('pointerdown', start => {
                if (start.button !== 0 || start.target.closest('.Br-tab-zu')) return;
                // Finger: Wischen über die Tabs scrollt die Leiste – kein Umsortieren, kein Losreißen.
                if (start.pointerType === 'touch') return;
                this.aktivieren(tab.id);
                const x0 = start.clientX;
                const y0 = start.clientY;
                let aktiv = false;
                let fertig = false;
                const nachbarn = () => this.tabs.filter(t => t !== tab).map(t => {
                    const r = t.el.getBoundingClientRect();
                    return { t, mitte: r.left + r.width / 2 };
                });

                const aufraeumen = () => {
                    fertig = true;
                    window.removeEventListener('pointermove', bewegen);
                    window.removeEventListener('pointerup', ende);
                    window.removeEventListener('pointercancel', ende);
                    el.classList.remove('is-gezogen');
                    el.style.transform = '';
                };
                const bewegen = event => {
                    if (event.pointerId !== start.pointerId || fertig) return;
                    const dx = event.clientX - x0;
                    const dy = event.clientY - y0;
                    if (!aktiv) {
                        if (Math.hypot(dx, dy) < 6) return;
                        aktiv = true;
                        el.classList.add('is-gezogen');
                    }
                    if (dy > 34 && window.Wurfphysik && !(Wurfphysik.reduziert?.())) {
                        // Losreißen: eine Kopie des Tabs fliegt, der echte Tab schließt sich.
                        const rect = el.getBoundingClientRect();
                        aufraeumen();
                        const kopie = el.cloneNode(true);
                        kopie.classList.add('Br-tab-los');
                        kopie.classList.remove('is-gezogen');
                        kopie.removeAttribute('data-tab');
                        Wurfphysik.loslassen(kopie, {
                            rect,
                            zeiger: event,
                            quelle: 'tab',
                            griffX: event.clientX - (rect.left + rect.width / 2),
                            griffY: event.clientY - (rect.top + rect.height / 2)
                        });
                        this.schliessenTab(tab.id);
                        if (typeof Sound !== 'undefined') Sound.play('notification-cancel');
                        return;
                    }
                    el.style.transform = `translate(${dx}px, ${Math.max(0, dy) * 0.4}px)`;
                };
                const ende = event => {
                    if (event.pointerId !== start.pointerId || fertig) return;
                    const dx = event.clientX - x0;
                    aufraeumen();
                    if (!aktiv) return;
                    // Neue Position: hinter allen Tabs, deren Mitte links vom Zeiger liegt.
                    const meineMitte = el.getBoundingClientRect().left + el.offsetWidth / 2 + dx;
                    const davor = nachbarn().filter(n => n.mitte < meineMitte).length;
                    this.tabs = this.tabs.filter(t => t !== tab);
                    this.tabs.splice(davor, 0, tab);
                    this._tabsRendern();
                    this._tabsSpeichern();
                };
                window.addEventListener('pointermove', bewegen);
                window.addEventListener('pointerup', ende);
                window.addEventListener('pointercancel', ende);
            });
            el.addEventListener('click', () => this.aktivieren(tab.id));
        },

        _tabsRendern() {
            this.el.tabs.replaceChildren(...this.tabs.map(tab => tab.el));
            this.tabs.forEach(tab => this._tabAktualisieren(tab));
            this.el.neu.disabled = this.tabs.length >= this.MAX_TABS;
        },

        _tabAktualisieren(tab) {
            const icon = tab.el.querySelector('.Br-tab-icon');
            icon.replaceChildren(tab.laedt ? neu('span', 'Br-kreisel') : this._icon(tab.icon, this._url(tab)));
            const titel = tab.el.querySelector('.Br-tab-titel');
            titel.textContent = tab.titel;
            tab.el.title = tab.titel;
        },

        // ------------------------------------------------------------ Navigation

        navigieren(tab, eingabe) {
            if (!tab) return;
            const url = this._aufloesen(eingabe);
            tab.eintraege = tab.eintraege.slice(0, tab.index + 1);
            if (tab.eintraege[tab.index] !== url) {
                tab.eintraege.push(url);
                tab.index = tab.eintraege.length - 1;
            }
            this._laden(tab);
        },

        zurueck() {
            const tab = this._tab();
            if (!tab || tab.index <= 0) return;
            tab.index -= 1;
            this._laden(tab);
        },

        vor() {
            const tab = this._tab();
            if (!tab || tab.index >= tab.eintraege.length - 1) return;
            tab.index += 1;
            this._laden(tab);
        },

        neuladen() {
            const tab = this._tab();
            if (tab) this._laden(tab, { neu: true });
        },

        /** Eingabe → Adresse: astrie://…, https://…, „beispiel.de“ oder Suchbegriff. */
        _aufloesen(eingabe) {
            const text = String(eingabe || '').trim();
            if (!text) return 'astrie://start';
            if (/^astrie:\/\//i.test(text)) return text.replace(/^astrie:\/\//i, 'astrie://');
            let kandidat = text;
            if (!/^[a-z][a-z0-9+.-]*:/i.test(kandidat) && !/\s/.test(kandidat) && /^[^/]+\.[a-z]{2,}(?::\d+)?(\/.*)?$/i.test(kandidat)) {
                kandidat = `https://${kandidat}`;
            }
            try {
                const url = new URL(kandidat);
                if (url.protocol === 'http:') url.protocol = 'https:'; // http ließe sich auf https nicht einbetten
                if (url.protocol === 'https:') return url.href;
            } catch { /* kein URL → Suche */ }
            return `astrie://suche?q=${encodeURIComponent(text)}`;
        },

        async _laden(tab, { neu: neuLaden = false } = {}) {
            const url = this._url(tab);
            this._vorschauStopp();
            tab.abbruch?.abort();
            const abbruch = new AbortController();
            tab.abbruch = abbruch;
            const signal = abbruch.signal;

            tab.laedt = true;
            tab.titel = this._anzeigeUrl(url) || 'Lädt …';
            tab.icon = null;
            this._tabAktualisieren(tab);
            if (tab.id === this.aktiv) this._ui();

            const seite = neu('div', 'Br-seite-inhalt');
            let info = { titel: this._anzeigeUrl(url), modus: 'extern' };
            try {
                info = await this._anzeigen(url, seite, signal, neuLaden) || info;
            } catch (fehler) {
                if (signal.aborted) return;
                console.warn('[Browser]', fehler);
                seite.replaceChildren(this._fehlerKarte(url, fehler));
                info = { titel: 'Fehler', modus: 'fehler' };
            }
            if (signal.aborted) return;

            tab.scroll ||= {};
            if (tab.angezeigt) tab.scroll[tab.angezeigt] = tab.seite.scrollTop;
            tab.seite.replaceChildren(seite);
            // Zurück zu einer Liste: dort weitermachen, wo man war.
            tab.seite.scrollTop = neuLaden ? 0 : (tab.scroll[url] || 0);
            tab.angezeigt = url;
            tab.laedt = false;
            tab.titel = info.titel || this._anzeigeUrl(url);
            tab.icon = info.icon || null;
            tab.modus = info.modus || '';
            this._tabAktualisieren(tab);
            if (tab.id === this.aktiv) this._ui();
            if (info.anker) this._zumAnker(tab, info.anker);
            if (!url.startsWith('astrie://')) this._verlaufMerken(url, tab.titel);
            this._tabsSpeichern();
        },

        /** Wählt die passende Darstellung für eine Adresse. */
        async _anzeigen(url, seite, signal, neuLaden) {
            if (url.startsWith('astrie://')) return this._eigeneSeite(url, seite, signal);
            const adresse = new URL(url);
            const host = adresse.hostname.toLowerCase();

            const wiki = host.match(/^([a-z-]{2,12})(?:\.m)?\.wikipedia\.org$/);
            if (wiki && adresse.pathname.startsWith('/wiki/')) {
                return this._wikipedia(wiki[1], decodeURIComponent(adresse.pathname.slice(6)), adresse.hash.slice(1), seite, signal);
            }
            const github = host === 'github.com' && adresse.pathname.split('/').filter(Boolean);
            if (github && github.length >= 2 && !['orgs', 'settings', 'topics', 'search', 'marketplace', 'explore', 'login'].includes(github[0])) {
                return this._github(github[0], github[1], seite, signal);
            }
            const video = this._youtubeId(adresse);
            if (video) return this._einbetten(url, `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}`, seite, { modus: 'video', titel: 'YouTube-Video' });
            if (this._blockiert(host)) return this._ersatzKarte(url, seite);
            return this._einbetten(url, url, seite, { neuLaden });
        },

        // ------------------------------------------------------------ Eigene Seiten (astrie://)

        _eigeneSeite(url, seite, signal) {
            const [, pfad = 'start', unterpfad = '', rest = ''] = url.match(/^astrie:\/\/([^?#/]*)(?:\/([^?#]*))?(?:\?(.*))?/) || [];
            const parameter = new URLSearchParams(rest);
            if (pfad === 'osu' && /^\d+$/.test(unterpfad)) return this._osuDetail(Number(unterpfad), seite, signal);
            if (pfad === 'suche') return this._suche(parameter.get('q') || '', seite, signal);
            if (pfad === 'verlauf') return this._verlaufSeite(seite);
            if (pfad === 'lesezeichen') return this._lesezeichenSeite(seite);
            if (pfad === 'osu') return this._osuSeite(parameter, seite, signal);
            return this._startseite(seite);
        },

        _startseite(seite) {
            const start = neu('div', 'Br-start');
            const logo = neu('h1', 'Br-logo');
            logo.append(svg('astrie'), document.createTextNode('Astrie '), neu('span', '', 'Browser'));

            const suche = neu('form', 'Br-grosssuche');
            const feld = neu('input');
            feld.type = 'search';
            feld.placeholder = 'Wikipedia durchsuchen oder Adresse eingeben';
            feld.setAttribute('aria-label', 'Suchen oder Adresse eingeben');
            suche.append(svg('suche'), feld);
            suche.addEventListener('submit', event => {
                event.preventDefault();
                if (feld.value.trim()) this.navigieren(this._tab(), feld.value);
            });

            const kacheln = neu('div', 'Br-kacheln');
            const osu = neu('a', 'Br-kachel Br-kachel-osu');
            osu.href = '#';
            osu.dataset.brHref = 'astrie://osu';
            const osuIcon = neu('span', 'Br-kachel-icon');
            osuIcon.append(svg('osu'));
            osu.append(osuIcon, neu('span', 'Br-kachel-titel', 'osu! Beatmaps'));
            kacheln.append(osu);
            this._lesezeichen().forEach(eintrag => {
                const kachel = neu('a', 'Br-kachel');
                kachel.href = eintrag.url;
                kachel.dataset.brHref = eintrag.url;
                const bild = neu('span', 'Br-kachel-icon');
                bild.append(this._icon(null, eintrag.url));
                kachel.append(bild, neu('span', 'Br-kachel-titel', eintrag.titel));
                const weg = neu('button', 'Br-kachel-weg');
                weg.type = 'button';
                weg.setAttribute('aria-label', `„${eintrag.titel}“ aus den Lesezeichen entfernen`);
                weg.append(svg('zu'));
                weg.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    this._lesezeichenEntfernen(eintrag.url);
                    kachel.remove();
                });
                kachel.append(weg);
                kacheln.append(kachel);
            });

            start.append(logo, suche, kacheln);

            const zuletzt = this._verlauf().slice(0, 6);
            if (zuletzt.length) {
                const kopf = neu('div', 'Br-abschnitt-kopf');
                kopf.append(neu('h2', '', 'Zuletzt besucht'), this._linkKnopf('Ganzer Verlauf', 'astrie://verlauf'));
                const liste = neu('div', 'Br-liste');
                zuletzt.forEach(e => liste.append(this._listenZeile(e.url, e.titel, this._relativ(e.zeit))));
                start.append(kopf, liste);
            }

            const hinweis = neu('p', 'Br-hinweis', 'Wikipedia und GitHub öffnen im Lesemodus. Viele große Seiten verbieten das Einbetten, die öffnest du mit einem Klick im echten Tab.');
            start.append(hinweis);
            seite.append(start);
            window.setTimeout(() => { if (feld.isConnected && !this.el.adresse.matches(':focus')) feld.focus({ preventScroll: true }); }, 0);
            return { titel: 'Startseite', modus: 'astrie' };
        },

        async _suche(begriff, seite, signal) {
            const kopf = neu('div', 'Br-seitenkopf');
            kopf.append(neu('p', 'Br-quelle', 'Suche'), neu('h1', '', begriff || 'Suche'));
            const aktionen = neu('div', 'Br-aktionen');
            const web = neu('button', 'Br-knopf-text is-primaer', 'Im Web suchen (DuckDuckGo)');
            web.type = 'button';
            web.addEventListener('click', () => this._extern(`https://duckduckgo.com/?q=${encodeURIComponent(begriff)}`));
            aktionen.append(web);
            kopf.append(aktionen);
            seite.append(kopf);
            if (!begriff) return { titel: 'Suche', modus: 'astrie' };

            const liste = neu('div', 'Br-liste Br-treffer');
            seite.append(liste);
            const antwort = await fetch(`https://${this.WIKI_SPRACHE}.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(begriff)}&limit=12`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
            if (!antwort.ok) throw new Error(`Wikipedia antwortet mit ${antwort.status}.`);
            const { pages = [] } = await antwort.json();
            if (!pages.length) liste.append(neu('p', 'Br-leer', `Keine Wikipedia-Artikel zu „${begriff}“.`));
            pages.forEach(seiteInfo => {
                const url = `https://${this.WIKI_SPRACHE}.wikipedia.org/wiki/${encodeURIComponent(seiteInfo.key)}`;
                const zeile = this._listenZeile(url, seiteInfo.title, seiteInfo.description || '');
                const auszug = new DOMParser().parseFromString(seiteInfo.excerpt || '', 'text/html').body.textContent.trim();
                if (auszug) zeile.querySelector('.Br-zeile-text').append(neu('span', 'Br-zeile-auszug', `${auszug} …`));
                const bild = seiteInfo.thumbnail?.url;
                if (bild) {
                    const img = this._bild(bild.startsWith('//') ? `https:${bild}` : bild);
                    if (img) zeile.querySelector('.Br-zeile-icon').replaceChildren(img);
                }
                liste.append(zeile);
            });
            return { titel: `${begriff} – Suche`, modus: 'astrie' };
        },

        _verlaufSeite(seite) {
            const kopf = neu('div', 'Br-seitenkopf');
            kopf.append(neu('p', 'Br-quelle', 'AstrieOS'), neu('h1', '', 'Verlauf'));
            const leeren = neu('button', 'Br-knopf-text', 'Verlauf löschen');
            leeren.type = 'button';
            leeren.addEventListener('click', () => {
                this._speichern('browserVerlauf', []);
                this.neuladen();
            });
            const aktionen = neu('div', 'Br-aktionen');
            aktionen.append(leeren);
            kopf.append(aktionen);
            seite.append(kopf);
            const verlauf = this._verlauf();
            if (!verlauf.length) seite.append(neu('p', 'Br-leer', 'Noch nichts besucht.'));
            let tag = '';
            let liste = null;
            verlauf.forEach(e => {
                const name = this._tagName(e.zeit);
                if (name !== tag) {
                    tag = name;
                    seite.append(neu('h2', 'Br-gruppe', name));
                    liste = neu('div', 'Br-liste');
                    seite.append(liste);
                }
                liste.append(this._listenZeile(e.url, e.titel, new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' }).format(Date.parse(e.zeit))));
            });
            return { titel: 'Verlauf', modus: 'astrie' };
        },

        _lesezeichenSeite(seite) {
            const kopf = neu('div', 'Br-seitenkopf');
            kopf.append(neu('p', 'Br-quelle', 'AstrieOS'), neu('h1', '', 'Lesezeichen'));
            seite.append(kopf);
            const liste = neu('div', 'Br-liste');
            this._lesezeichen().forEach(e => liste.append(this._listenZeile(e.url, e.titel, this._anzeigeUrl(e.url))));
            seite.append(liste);
            return { titel: 'Lesezeichen', modus: 'astrie' };
        },

        // ------------------------------------------------------------ Wikipedia (Lesemodus)

        async _wikipedia(sprache, titel, anker, seite, signal) {
            const basis = `https://${sprache}.wikipedia.org/wiki/`;
            const antwort = await fetch(`https://${sprache}.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(titel)}?redirect=true`, {
                signal, credentials: 'omit', referrerPolicy: 'no-referrer'
            });
            if (antwort.status === 404) {
                seite.append(this._hinweisKarte('Artikel nicht gefunden', `Wikipedia hat keinen Artikel „${titel.replace(/_/g, ' ')}“.`, [
                    { text: 'Danach suchen', primaer: true, run: () => this.navigieren(this._tab(), `astrie://suche?q=${encodeURIComponent(titel.replace(/_/g, ' '))}`) }
                ]));
                return { titel: 'Nicht gefunden', modus: 'lesen' };
            }
            if (!antwort.ok) throw new Error(`Wikipedia antwortet mit ${antwort.status}.`);
            const dokument = new DOMParser().parseFromString(await antwort.text(), 'text/html');
            const ueberschrift = dokument.querySelector('head > title')?.textContent?.trim() || titel.replace(/_/g, ' ');
            const quelle = `${basis}${encodeURIComponent(titel)}`;

            const artikel = neu('article', 'Br-lesen Br-wiki');
            const kopf = neu('header', 'Br-seitenkopf');
            const marke = neu('p', 'Br-quelle', `Wikipedia · ${sprache.toUpperCase()}`);
            kopf.append(marke, neu('h1', '', ueberschrift.replace(/<[^>]+>/g, '')));
            artikel.append(kopf, this._saeubern(dokument.body, { basis: quelle, art: 'wiki' }));

            const lizenz = neu('footer', 'Br-lizenz');
            lizenz.append(document.createTextNode('Text von Wikipedia, verfügbar unter '));
            const cc = neu('a', '', 'CC BY-SA 4.0');
            cc.href = 'https://creativecommons.org/licenses/by-sa/4.0/deed.de';
            cc.dataset.brExtern = cc.href;
            const original = neu('a', '', 'Original und Autoren');
            original.href = quelle;
            original.dataset.brExtern = quelle;
            lizenz.append(cc, document.createTextNode(' · '), original);
            artikel.append(lizenz);
            seite.append(artikel);
            return { titel: ueberschrift.replace(/<[^>]+>/g, ''), icon: `https://${sprache}.wikipedia.org/static/favicon/wikipedia.ico`, modus: 'lesen', anker };
        },

        // ------------------------------------------------------------ GitHub (README im Lesemodus)

        async _github(besitzer, repo, seite, signal) {
            const api = `https://api.github.com/repos/${encodeURIComponent(besitzer)}/${encodeURIComponent(repo)}`;
            const optionen = { signal, credentials: 'omit', referrerPolicy: 'no-referrer' };
            const [infoAntwort, readmeAntwort] = await Promise.all([
                fetch(api, { ...optionen, headers: { Accept: 'application/vnd.github+json' } }),
                fetch(`${api}/readme`, { ...optionen, headers: { Accept: 'application/vnd.github.html+json' } })
            ]);
            const url = `https://github.com/${besitzer}/${repo}`;
            if (infoAntwort.status === 403 || infoAntwort.status === 429) {
                seite.append(this._hinweisKarte('GitHub-Limit erreicht', 'GitHub erlaubt ohne Anmeldung nur 60 Anfragen pro Stunde. Später nochmal versuchen oder direkt auf GitHub ansehen.', [
                    { text: 'Auf GitHub öffnen', primaer: true, run: () => this._extern(url) }
                ]));
                return { titel: `${besitzer}/${repo}`, modus: 'lesen' };
            }
            if (!infoAntwort.ok) return this._ersatzKarte(url, seite);
            const info = await infoAntwort.json();

            const artikel = neu('article', 'Br-lesen Br-github');
            const kopf = neu('header', 'Br-seitenkopf');
            kopf.append(neu('p', 'Br-quelle', `GitHub · ${info.owner?.login || besitzer}`), neu('h1', '', info.name || repo));
            if (info.description) kopf.append(neu('p', 'Br-beschreibung', info.description));
            const fakten = neu('div', 'Br-fakten');
            [
                `★ ${Number(info.stargazers_count || 0).toLocaleString((window.Sprache?.locale || 'de-DE'))}`,
                info.language,
                info.license?.spdx_id && info.license.spdx_id !== 'NOASSERTION' ? info.license.spdx_id : null,
                info.pushed_at ? `aktualisiert ${this._relativ(info.pushed_at)}` : null
            ].filter(Boolean).forEach(text => fakten.append(neu('span', 'Br-chip', text)));
            (info.topics || []).slice(0, 8).forEach(topic => fakten.append(neu('span', 'Br-chip is-leise', `#${topic}`)));
            kopf.append(fakten);

            const aktionen = neu('div', 'Br-aktionen');
            const aufGithub = neu('button', 'Br-knopf-text', 'Auf GitHub öffnen');
            aufGithub.type = 'button';
            aufGithub.addEventListener('click', () => this._extern(url));
            aktionen.append(aufGithub);
            if ((info.topics || []).includes('astrieos-mod') && typeof window.openModBibliothek === 'function') {
                const mod = neu('button', 'Br-knopf-text is-primaer', 'In der Modding Bibliothek');
                mod.type = 'button';
                mod.addEventListener('click', () => window.openModBibliothek());
                aktionen.prepend(mod);
            }
            kopf.append(aktionen);
            artikel.append(kopf);

            if (readmeAntwort.ok) {
                const html = await readmeAntwort.text();
                const zweig = info.default_branch || 'HEAD';
                const dokument = new DOMParser().parseFromString(html, 'text/html');
                artikel.append(this._saeubern(dokument.body, {
                    basis: `https://github.com/${besitzer}/${repo}/blob/${zweig}/`,
                    bildBasis: `https://raw.githubusercontent.com/${besitzer}/${repo}/${zweig}/`,
                    art: 'github'
                }));
            } else {
                artikel.append(neu('p', 'Br-leer', 'Dieses Repo hat keine README.'));
            }
            seite.append(artikel);
            return { titel: `${besitzer}/${repo}`, icon: info.owner?.avatar_url, modus: 'lesen' };
        },

        // osu! Beatmaps (astrie://osu, astrie://osu/<id>): JavaScript/Apps/Browser_osu.js

        // ------------------------------------------------------------ Einbetten & Ersatz

        _einbetten(url, quelle, seite, { modus = 'eingebettet', titel = null } = {}) {
            const host = new URL(url).hostname;
            const leiste = neu('div', 'Br-einbett-leiste');
            leiste.append(svg(modus === 'video' ? 'video' : 'welt'));
            leiste.append(neu('span', '', modus === 'video'
                ? 'Video über youtube-nocookie.com'
                : `Eingebettet: ${host}. Bleibt die Seite leer, verbietet sie das Einbetten.`));
            const extern = neu('button', 'Br-knopf-text', 'Im echten Tab öffnen');
            extern.type = 'button';
            extern.addEventListener('click', () => this._extern(url));
            leiste.append(extern);

            const rahmen = document.createElement('iframe');
            rahmen.className = 'Br-rahmen';
            rahmen.src = quelle;
            rahmen.title = titel || host;
            rahmen.referrerPolicy = 'strict-origin-when-cross-origin';
            rahmen.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation allow-downloads');
            rahmen.setAttribute('allow', 'fullscreen; autoplay; encrypted-media; picture-in-picture');
            rahmen.allowFullscreen = true;
            seite.classList.add('is-rahmen');
            seite.append(leiste, rahmen);
            return { titel: titel || host, icon: `https://${host}/favicon.ico`, modus };
        },

        _ersatzKarte(url, seite) {
            const adresse = new URL(url);
            const host = adresse.hostname.replace(/^www\./, '');
            const karte = this._hinweisKarte(host, `„${host}“ erlaubt nicht, dass andere Seiten sie einbetten, auch AstrieOS nicht. Im echten Browser-Tab funktioniert sie ganz normal.`, [
                { text: 'Im echten Tab öffnen', primaer: true, run: () => this._extern(url) },
                { text: 'Bei Wikipedia nachschlagen', run: () => this.navigieren(this._tab(), `astrie://suche?q=${encodeURIComponent(host.split('.').slice(-2, -1)[0] || host)}`) }
            ], `https://${adresse.hostname}/favicon.ico`);
            karte.querySelector('.Br-karte-adresse')?.replaceChildren(document.createTextNode(this._anzeigeUrl(url)));
            seite.append(karte);
            return { titel: host, icon: `https://${adresse.hostname}/favicon.ico`, modus: 'extern' };
        },

        _hinweisKarte(titel, text, knoepfe = [], icon = null) {
            const karte = neu('div', 'Br-karte');
            const bild = neu('span', 'Br-karte-icon');
            bild.append(icon ? this._icon(icon, null) : svg('welt'));
            karte.append(bild, neu('h2', '', titel), neu('p', 'Br-karte-adresse'), neu('p', 'Br-karte-text', text));
            const leiste = neu('div', 'Br-aktionen');
            knoepfe.forEach(k => {
                const knopf = neu('button', k.primaer ? 'Br-knopf-text is-primaer' : 'Br-knopf-text', k.text);
                knopf.type = 'button';
                knopf.addEventListener('click', k.run);
                leiste.append(knopf);
            });
            karte.append(leiste);
            return karte;
        },

        _fehlerKarte(url, fehler) {
            const offline = !navigator.onLine;
            return this._hinweisKarte(offline ? 'Keine Verbindung' : 'Seite konnte nicht geladen werden',
                offline ? 'Du bist gerade offline.' : (fehler?.message || 'Unbekannter Fehler.'), [
                    { text: 'Nochmal versuchen', primaer: true, run: () => this.neuladen() },
                    ...(url.startsWith('https://') ? [{ text: 'Im echten Tab öffnen', run: () => this._extern(url) }] : [])
                ]);
        },

        _blockiert(host) {
            return BLOCKIERT.some(eintrag => eintrag.endsWith('.')
                ? host.startsWith(eintrag) || host.includes(`.${eintrag}`)
                : host === eintrag || host.endsWith(`.${eintrag}`));
        },

        _youtubeId(adresse) {
            const host = adresse.hostname.replace(/^(www|m|music)\./, '');
            let id = null;
            if (host === 'youtu.be') id = adresse.pathname.slice(1).split('/')[0];
            else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
                if (adresse.pathname === '/watch') id = adresse.searchParams.get('v');
                else id = adresse.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/)?.[1] || null;
            }
            return id && /^[\w-]{6,20}$/.test(id) ? id : null;
        },

        _extern(url) {
            if (!/^https:\/\//.test(url || '')) return;
            window.open(url, '_blank', 'noopener,noreferrer');
        },

        // ------------------------------------------------------------ Fremdes HTML säubern

        /** Baut fremdes HTML nach Erlaubt-Liste neu auf. Links werden zu Browser-Links, Anker bekommen ein Präfix. */
        _saeubern(quelle, { basis, bildBasis = null, art }) {
            const ziel = document.createDocumentFragment();
            const gehen = (knoten, eltern) => {
                knoten.childNodes.forEach(kind => {
                    if (kind.nodeType === Node.TEXT_NODE) {
                        eltern.append(document.createTextNode(kind.data));
                        return;
                    }
                    if (kind.nodeType !== Node.ELEMENT_NODE) return;
                    const tag = kind.localName;
                    if (WEGLASSEN.has(tag) || kind.matches(WEGLASSEN_SELEKTOR)) return;
                    if (!ERLAUBT.has(tag)) {
                        gehen(kind, eltern);
                        return;
                    }
                    // Rote Links (Artikel existiert nicht) als Text
                    if (tag === 'a' && /[?&]redlink=1/.test(kind.getAttribute('href') || '')) {
                        gehen(kind, eltern);
                        return;
                    }
                    const el = document.createElement(tag);
                    this._attribute(kind, el, { basis, bildBasis, art });
                    if (tag === 'img' && !el.getAttribute('src')) return;
                    gehen(kind, el);
                    eltern.append(el);
                });
            };
            gehen(quelle, ziel);
            return ziel;
        },

        _attribute(quelle, ziel, { basis, bildBasis, art }) {
            const tag = quelle.localName;
            const id = quelle.getAttribute('id');
            if (id) ziel.id = `br-${id}`.slice(0, 120);
            const klasse = quelle.getAttribute('class') || '';
            if (tag === 'table') {
                if (/\binfobox\b|\btoccolours\b/.test(klasse)) ziel.className = 'Br-infobox';
                else if (/\bwikitable\b/.test(klasse)) ziel.className = 'Br-tabelle';
            }
            if (/\bmw-ref\b|\breference\b/.test(klasse) && tag === 'sup') ziel.className = 'Br-ref';
            if (tag === 'figure' || (tag === 'div' && /\bthumb\b/.test(klasse))) ziel.classList.add('Br-bild');
            if (tag === 'div' && /\bmw-references-wrap\b|\breflist\b/.test(klasse)) ziel.className = 'Br-quellen';

            if (tag === 'a') {
                const href = quelle.getAttribute('href') || '';
                if (href.startsWith('#')) {
                    ziel.href = href;
                    ziel.dataset.brAnker = decodeURIComponent(href.slice(1));
                } else {
                    try {
                        const url = new URL(href, basis);
                        if (url.protocol === 'https:' || url.protocol === 'http:') {
                            url.protocol = 'https:';
                            ziel.href = url.href;
                            if (url.href.split('#')[0] === basis.split('#')[0] && url.hash) ziel.dataset.brAnker = decodeURIComponent(url.hash.slice(1));
                            else ziel.dataset.brHref = url.href;
                        }
                    } catch { /* ungültiger Link → nur Text */ }
                }
                const titel = quelle.getAttribute('title');
                if (titel) ziel.title = titel;
            }
            if (tag === 'img') {
                let src = quelle.getAttribute('src') || quelle.getAttribute('data-src') || '';
                if (src.startsWith('//')) src = `https:${src}`;
                try {
                    const url = new URL(src, bildBasis || basis);
                    if (url.protocol === 'https:') ziel.src = url.href;
                } catch { /* kein Bild */ }
                ziel.alt = quelle.getAttribute('alt') || '';
                ziel.loading = 'lazy';
                ziel.decoding = 'async';
                ziel.referrerPolicy = 'no-referrer';
                ['width', 'height'].forEach(name => {
                    const wert = Number(quelle.getAttribute(name));
                    if (wert > 0 && wert < 4000) ziel.setAttribute(name, String(Math.round(wert)));
                });
            }
            if (tag === 'td' || tag === 'th') {
                ['colspan', 'rowspan'].forEach(name => {
                    const wert = Number(quelle.getAttribute(name));
                    if (wert > 1 && wert < 100) ziel.setAttribute(name, String(wert));
                });
            }
            if (tag === 'ol') {
                const start = Number(quelle.getAttribute('start'));
                if (start > 1) ziel.start = start;
            }
            if (tag === 'abbr' || tag === 'span') {
                const titel = quelle.getAttribute('title');
                if (titel && tag === 'abbr') ziel.title = titel;
            }
            if (art === 'github' && tag === 'div' && /\bmarkdown-alert\b/.test(klasse)) ziel.className = 'Br-hinweisbox';
        },

        // ------------------------------------------------------------ Links & Anker

        _linkKlick(event) {
            const link = event.target.closest('a[data-br-href], a[data-br-anker], a[data-br-extern]');
            if (!link || !this.el.inhalt.contains(link)) return;
            event.preventDefault();
            if (link.dataset.brExtern) {
                this._extern(link.dataset.brExtern);
                return;
            }
            if (link.dataset.brAnker) {
                this._zumAnker(this._tab(), link.dataset.brAnker);
                return;
            }
            const url = link.dataset.brHref;
            if (event.button === 1 || event.ctrlKey || event.metaKey) this.neuerTab(url, { aktivieren: false });
            else this.navigieren(this._tab(), url);
        },

        _zumAnker(tab, anker) {
            if (!tab || !anker) return;
            const ziel = tab.seite.querySelector(`[id="${CSS.escape(`br-${anker}`)}"]`)
                || tab.seite.querySelector(`[id="${CSS.escape(`br-user-content-${anker}`)}"]`);
            ziel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },

        // ------------------------------------------------------------ Oberfläche

        _ui() {
            const tab = this._tab();
            if (!tab || !this.root) return;
            const url = this._url(tab);
            if (document.activeElement !== this.el.adresse) this.el.adresse.value = this._anzeigeUrl(url);
            this.el.zurueck.disabled = tab.index <= 0;
            this.el.vor.disabled = tab.index >= tab.eintraege.length - 1;
            this.el.extern.disabled = !url.startsWith('https://');
            this.el.laden.classList.toggle('is-aktiv', tab.laedt);
            this.root.closest('.Window-content, .Window')?.setAttribute('aria-busy', String(tab.laedt));

            const gemerkt = this._lesezeichen().some(e => e.url === url);
            this.el.stern.replaceChildren(svg(gemerkt ? 'sternVoll' : 'stern'));
            this.el.stern.setAttribute('aria-pressed', String(gemerkt));
            this.el.stern.classList.toggle('is-an', gemerkt);
            this.el.stern.disabled = url.startsWith('astrie://');

            const modi = {
                osu: ['osu', 'osu! Beatmaps'],
                lesen: ['buch', 'Lesemodus'],
                eingebettet: ['welt', 'Eingebettet'],
                video: ['video', 'Video'],
                extern: ['extern', 'Extern'],
                astrie: ['astrie', 'AstrieOS'],
                fehler: ['zu', 'Fehler']
            };
            const [icon, text] = modi[tab.modus] || (tab.laedt ? ['neuladen', 'Lädt'] : ['welt', '']);
            this.el.modus.replaceChildren(svg(icon), neu('span', '', text));
            this.el.modus.dataset.modus = tab.modus || '';
            this.el.modus.hidden = !text;
        },

        _icon(icon, url) {
            if (url?.startsWith('astrie://')) return svg('astrie', 'Br-icon-svg');
            let quelle = icon;
            if (!quelle && url) {
                try {
                    const host = new URL(url).hostname;
                    quelle = /(^|\.)wikipedia\.org$/.test(host) ? `https://${host}/static/favicon/wikipedia.ico` : `https://${host}/favicon.ico`;
                } catch { /* kein Icon */ }
            }
            if (!quelle) return svg('welt', 'Br-icon-svg');
            const img = this._bild(quelle);
            if (!img) return svg('welt', 'Br-icon-svg');
            img.className = 'Br-icon-bild';
            img.addEventListener('error', () => img.replaceWith(svg('welt', 'Br-icon-svg')), { once: true });
            return img;
        },

        _bild(src) {
            try {
                const url = new URL(src);
                if (url.protocol !== 'https:') return null;
                const img = document.createElement('img');
                img.src = url.href;
                img.alt = '';
                img.loading = 'lazy';
                img.decoding = 'async';
                img.referrerPolicy = 'no-referrer';
                img.draggable = false;
                return img;
            } catch {
                return null;
            }
        },

        _listenZeile(url, titel, unter) {
            const zeile = neu('a', 'Br-zeile');
            zeile.href = url.startsWith('astrie://') ? '#' : url;
            zeile.dataset.brHref = url;
            const icon = neu('span', 'Br-zeile-icon');
            icon.append(this._icon(null, url));
            const text = neu('span', 'Br-zeile-text');
            text.append(neu('span', 'Br-zeile-titel', titel || this._anzeigeUrl(url)));
            if (unter) text.append(neu('span', 'Br-zeile-unter', unter));
            zeile.append(icon, text);
            return zeile;
        },

        _linkKnopf(text, url) {
            const link = neu('a', 'Br-mehr', text);
            link.href = '#';
            link.dataset.brHref = url;
            return link;
        },

        _anzeigeUrl(url) {
            if (!url) return '';
            if (url === 'astrie://start') return '';
            const suche = url.match(/^astrie:\/\/suche\?q=(.*)$/);
            if (suche) return decodeURIComponent(suche[1]);
            try {
                return decodeURI(url);
            } catch {
                return url;
            }
        },

        // ------------------------------------------------------------ Lesezeichen, Verlauf, Tabs speichern

        _lesen(schluessel, standard) {
            const wert = window.Nutzerspeicher?.getSetting?.(schluessel, null);
            return wert ?? standard;
        },

        _speichern(schluessel, wert) {
            window.Nutzerspeicher?.setSetting?.(schluessel, wert);
        },

        _lesezeichen() {
            const liste = this._lesen('browserLesezeichen', null);
            return Array.isArray(liste)
                ? liste.filter(e => e && typeof e.url === 'string' && /^(https|astrie):\/\//.test(e.url)).slice(0, this.MAX_LESEZEICHEN)
                : STANDARD_LESEZEICHEN.map(e => ({ ...e }));
        },

        _lesezeichenEntfernen(url) {
            this._speichern('browserLesezeichen', this._lesezeichen().filter(e => e.url !== url));
            this._ui();
        },

        _sternUmschalten() {
            const tab = this._tab();
            const url = this._url(tab);
            if (url.startsWith('astrie://')) return;
            const liste = this._lesezeichen();
            if (liste.some(e => e.url === url)) {
                this._lesezeichenEntfernen(url);
            } else {
                liste.push({ url, titel: String(tab.titel || this._anzeigeUrl(url)).slice(0, 80) });
                this._speichern('browserLesezeichen', liste.slice(-this.MAX_LESEZEICHEN));
                if (typeof Sound !== 'undefined') Sound.play('default-select');
            }
            this._ui();
        },

        _verlauf() {
            const liste = this._lesen('browserVerlauf', []);
            return Array.isArray(liste) ? liste.filter(e => e && typeof e.url === 'string' && e.url.startsWith('https://')) : [];
        },

        _verlaufMerken(url, titel) {
            const liste = this._verlauf().filter(e => e.url !== url);
            liste.unshift({ url, titel: String(titel || '').slice(0, 120), zeit: new Date().toISOString() });
            this._speichern('browserVerlauf', liste.slice(0, this.MAX_VERLAUF));
        },

        _tabsSpeichern() {
            if (!this.tabs.length) return;
            this._speichern('browserTabs', {
                aktiv: Math.max(0, this.tabs.findIndex(t => t.id === this.aktiv)),
                tabs: this.tabs.map(t => ({ eintraege: t.eintraege.slice(-30), index: t.index - Math.max(0, t.eintraege.length - 30) }))
            });
        },

        _wiederherstellen() {
            const gespeichert = this._lesen('browserTabs', null);
            const liste = Array.isArray(gespeichert?.tabs) ? gespeichert.tabs.slice(0, this.MAX_TABS) : [];
            const tabs = liste
                .map(t => ({ eintraege: (t.eintraege || []).filter(u => typeof u === 'string' && /^(https|astrie):\/\//.test(u)), index: Number(t.index) || 0 }))
                .filter(t => t.eintraege.length)
                .map(verlauf => this.neuerTab(verlauf.eintraege[verlauf.index] || 'astrie://start', { aktivieren: false, verlauf }));
            const aktiv = tabs[Math.min(gespeichert?.aktiv || 0, tabs.length - 1)];
            if (aktiv) this.aktivieren(aktiv.id);
        },

        // ------------------------------------------------------------ Zeit

        _relativ(iso) {
            const zeit = Date.parse(iso);
            if (Number.isNaN(zeit)) return '';
            const minuten = Math.round((Date.now() - zeit) / 60000);
            if (minuten < 1) return 'gerade eben';
            if (minuten < 60) return `vor ${minuten} Min.`;
            const stunden = Math.round(minuten / 60);
            if (stunden < 24) return `vor ${stunden} Std.`;
            const tage = Math.round(stunden / 24);
            if (tage < 30) return `vor ${tage} ${tage === 1 ? 'Tag' : 'Tagen'}`;
            return new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { dateStyle: 'medium' }).format(zeit);
        },

        _tagName(iso) {
            const zeit = new Date(iso);
            const heute = new Date();
            heute.setHours(0, 0, 0, 0);
            const tag = new Date(zeit);
            tag.setHours(0, 0, 0, 0);
            const tage = Math.round((heute - tag) / 86400000);
            if (tage <= 0) return 'Heute';
            if (tage === 1) return 'Gestern';
            return new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'long' }).format(zeit);
        }
    };

    // Für Browser_osu.js (lädt parallel – wer zuletzt kommt, baut ein).
    AstrieBrowser.hilfen = { neu, svg, ICONS };
    if (typeof window.AstrieBrowserOsu === 'function') window.AstrieBrowserOsu(AstrieBrowser);

    window.AstrieBrowser = AstrieBrowser;
})();
