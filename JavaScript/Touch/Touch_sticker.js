/* Touch-Design „Sticker“ (Design 4 der Handy-Entwürfe) – laut & verspielt.
 * Dicke Ränder, harte Schatten, knallige Farben wie ein Sticker-Album. Keine versteckten Gesten:
 * unten fünf Tabs – Start · Musik · Suche · Neu · Ich.
 *
 *   Start  Gruß, „Weiter spielen“-Karte, App-Kacheln (halten = umsortieren, wackeln wie Sticker)
 *   Musik  die „Bühne“: großes Cover (hüpft im Takt), Welle mit Kiai, große Knöpfe;
 *          seitlich wischen = nächster/voriger Song, runterziehen = zurück zu Start
 *   Suche  Suche nach Apps, Beatmaps, Dateien   ·   Neu  Mitteilungen + Schnelleinstellungen   ·   Ich  Konto
 * Antippen: der Knopf drückt sich rein, der Schatten verschwindet.
 *
 * Baut auf „Re-ive! Material“ auf (Touch_material.js), die Welle kommt aus Orbit Touch (Touch_orbit.js).
 * Farben: Touch_sticker.css (folgen Material You bzw. der Kontofarbe). */
(() => {
    const M = window.TouchMaterial;
    const OT = window.TouchOrbit;
    if (!M || !OT) return;
    const T = () => window.Touch;

    const SVG = {
        start: 'M4 21V9l8-6 8 6v12h-6v-7h-4v7z',
        musik: 'M10 21q-1.65 0-2.825-1.175T6 17t1.175-2.825T10 13q.575 0 1.063.138T12 13.55V3h6v4h-4v10q0 1.65-1.175 2.825T10 21',
        suche: 'M9.5 3a6.5 6.5 0 0 1 5.2 10.4l5.3 5.2-1.4 1.4-5.2-5.3A6.5 6.5 0 1 1 9.5 3m0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9',
        neu: 'M4 19v-2h2v-7q0-2.075 1.25-3.687T10.5 4.2v-.7q0-.625.438-1.062T12 2t1.063.438T13.5 3.5v.7q2 .5 3.25 2.113T18 10v7h2v2zm8 3q-.825 0-1.412-.587T10 20h4q0 .825-.587 1.413T12 22',
        runter: 'M11 4h2v12l5.5-5.5 1.42 1.42L12 19.84l-7.92-7.92L5.5 10.5 11 16z',
        liste: 'M3 6h18v2H3zm0 5h12v2H3zm0 5h18v2H3z',
        zurueck: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
        vor: 'M6 18l8.5-6L6 6zM16 6h2v12h-2z',
        play: 'M8 5.1v13.8a1 1 0 0 0 1.5.8l10.7-6.9a1 1 0 0 0 0-1.6L9.5 4.3A1 1 0 0 0 8 5.1',
        pause: 'M6.5 5h3.2v14H6.5zm7.8 0h3.2v14h-3.2z',
        balken: 'M2 17h3v4H2zm5-4h3v8H7zm5-4h3v12h-3zm5-5h3v17h-3z',
        wlan: 'M12 20.5 1 9.3a15.6 15.6 0 0 1 22 0z',
        offline: 'M12 20.5 1 9.3a15.6 15.6 0 0 1 22 0zm0-3.3 7.5-7.6a12 12 0 0 0-15 0z',
        haken: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z'
    };
    // Standard-Reihenfolge der Kacheln (umsortieren: halten und ziehen)
    const KACHELN = ['datein', 'erfolge', 'modbibliothek', 'browser', 'mediaplayer', 'osu', 'rueckblick', 'sternwarte', 'klangkasten', 'modwerkstatt', 'konsole', 'code', 'einstellungen', 'changelog'];
    const KURZ = { datein: 'Dateien', mediaplayer: 'Musik', modbibliothek: 'Mods', nutzercenter: 'Konto', modloader: 'Mod Loader', changelog: 'Neuigkeiten' };
    const EINSTELLUNG = 'touchStickerKacheln';
    const WELLE = 22;

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const svg = name => {
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', '0 0 24 24');
        s.setAttribute('aria-hidden', 'true');
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', SVG[name] || name);
        s.append(p);
        return s;
    };
    const knopf = (klasse, label) => {
        const b = el('button', klasse);
        b.type = 'button';
        if (label) b.setAttribute('aria-label', label);
        return b;
    };
    const zeit = sek => {
        if (!Number.isFinite(sek) || sek < 0) return '0:00';
        const s = Math.floor(sek);
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };
    const ton = name => { if (typeof Sound !== 'undefined' && Sound?.play) Sound.play(name); };
    const setzen = (knoten, wert) => { if (knoten.textContent !== wert) knoten.textContent = wert; };

    const Sticker = Object.assign(Object.create(M), {
        root: null,
        schnell: null,
        schublade: null,
        designBlatt: null,
        _timer: 0,
        _akku: null,
        _dimmer: null,
        tab: 'start',

        // Welle, Lied-Infos und Springen wie in Orbit Touch
        _formFuer: OT._formFuer,
        _welleMalen: OT._welleMalen,
        _welleStopp: OT._welleStopp,
        _liedInfo: OT._liedInfo,

        // ------------------------------------------------------------------ An / Aus (von Touch.js)

        an() {
            M.an.call(this);
            this._tabZeigen('start', { still: true });
        },

        aus() {
            this._wackelnAus();
            this._welleStopp();
            M.aus.call(this);
            window.OrbitTakt?.pruefen?.();
        },

        heim() {
            this._wackelnAus();
            M.heim.call(this);
            this._tabZeigen('start', { still: true });
        },

        appOffen(offen) {
            M.appOffen.call(this, offen);
            if (offen) this._welleStopp();
            else this._welleSchleife();
            window.OrbitTakt?.pruefen?.();
        },

        zurueck() {
            if (this._wackelt) { this._wackelnAus(); return true; }
            if (M.zurueck.call(this)) return true;
            if (this.tab !== 'start' && !T().appOffen()) { this._tabZeigen('start'); return true; }
            return false;
        },

        /** Laut & verspielt: immer etwas mehr Feder als die anderen Designs. */
        _anim() {
            const a = M._anim.call(this);
            if (!a) return null;
            return document.documentElement.classList.contains('anim-verspielt')
                ? { faktor: 1.3, kurve: 'cubic-bezier(.34, 1.8, .5, 1)', versatz: 50, laut: true }
                : { faktor: 1.1, kurve: 'cubic-bezier(.34, 1.45, .5, 1)', versatz: 40, laut: false };
        },

        // ------------------------------------------------------------------ Aufbau

        _bauen() {
            const root = el('div', 'Ts');
            root.hidden = true;

            const hg = el('div', 'Tm-hg Ts-hg');
            this.hgBild = el('img');
            this.hgBild.alt = '';
            this.hgBild.decoding = 'async';
            this.hgVideo = el('video');
            Object.assign(this.hgVideo, { muted: true, loop: true, playsInline: true, autoplay: true });
            this.hgVideo.setAttribute('muted', '');
            this.hgVideo.setAttribute('playsinline', '');
            hg.append(this.hgBild, this.hgVideo);

            const status = el('div', 'Ts-status');
            this.uhr = el('span');
            const rechts = el('span', 'Ts-status-rechts');
            this.netzIcon = svg('wlan');
            this.akkuText = el('span');
            rechts.append(svg('balken'), this.netzIcon, this.akkuText);
            status.append(this.uhr, rechts);

            const seiten = el('div', 'Ts-seiten');
            this.seiteStart = this._startBauen();
            this.seiteBuehne = this._buehneBauen();
            seiten.append(this.seiteStart, this.seiteBuehne);

            this.tabs = el('nav', 'Ts-tabs B');
            this.tabs.setAttribute('aria-label', 'Bereiche');
            const tab = (id, name, icon, los) => {
                const b = knopf(`Ts-tab ${id}`);
                b.dataset.tab = id;
                const bild = el('i');
                bild.append(icon);
                b.append(bild, el('span', null, name));
                b.addEventListener('click', () => { this._tabHuepfen(b); los(); });
                return b;
            };
            this.tabIch = el('span', 'Ts-tab-av');
            this.neuZahl = el('b', 'Ts-zahl');
            const tNeu = tab('neu', 'Neu', svg('neu'), () => this.schnellAuf());
            tNeu.querySelector('i').append(this.neuZahl);
            this.tabs.append(
                tab('start', 'Start', svg('start'), () => this._tabZeigen('start')),
                tab('musik', 'Musik', svg('musik'), () => this._tabZeigen('musik')),
                tab('suche', 'Suche', svg('suche'), () => this.schubladeAuf({ suchen: true })),
                tNeu,
                tab('ich', 'Ich', this.tabIch, () => this._appStarten(this._app('nutzercenter'), this.tabIch))
            );

            root.append(hg, el('div', 'Ts-punkte'), status, seiten, this.tabs);
            document.body.append(root);
            this.root = root;

            window.addEventListener('astrie-material-you', () => window.setTimeout(() => this._farben(), 60));
            ['astrie-kontofarbe', 'astrie-account-changed', 'astrie-material-you-palette'].forEach(typ => window.addEventListener(typ, () => this._farben()));
            window.addEventListener('astrie-background-changed', () => window.setTimeout(() => { this._farben(); this._hgSync(); }, 400));
            window.addEventListener('astrie-touch-hintergrund', () => this._hgSync());
            document.addEventListener('astrie-einstellungen-seite', event => this._seiteAnimieren(event.detail?.id));
            window.addEventListener('astrie-account-changed', () => this.aktualisieren());
            window.addEventListener('online', () => this._takt());
            window.addEventListener('offline', () => this._takt());
            window.addEventListener('astrie-animationen', () => this._welleSchleife());
        },

        _startBauen() {
            const s = el('div', 'Ts-seite Ts-start');
            const hallo = el('div', 'Ts-hallo');
            this.gruss = el('h2');
            this.avatar = knopf('Ts-av B', 'Konto');
            this.avatar.addEventListener('click', () => this._appStarten(this._app('nutzercenter'), this.avatar));
            hallo.append(this.gruss, this.avatar);

            this.weiter = el('div', 'Ts-weiter B');
            this.weiter.setAttribute('role', 'button');
            this.weiter.tabIndex = 0;
            this.wKlein = el('small');
            this.wTitel = el('h3');
            this.wInfo = el('p');
            this.los = knopf('Ts-los B', 'Abspielen / Pause');
            this.los.addEventListener('click', event => {
                event.stopPropagation();
                this._funken(this.los);
                this._abspielenPause();
            });
            this.weiter.append(this.wKlein, this.wTitel, this.wInfo, this.los);
            // Der Aufkleber klebt schräg oben an der Karte (wie im Mockup)
            this.weiter.addEventListener('click', () => this._tabZeigen('musik'));
            this.weiter.addEventListener('keydown', event => {
                if (event.target === this.weiter && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); this._tabZeigen('musik'); }
            });
            this.aufkleber = knopf('Ts-aufkleber B');
            this.aufkleber.addEventListener('click', event => { event.stopPropagation(); this.schnellAuf(); });

            this.gitter = el('div', 'Ts-gitter');
            this.modsTitel = el('h4', 'Ts-mods-titel', 'Von deinen Mods');
            this.modsReihe = el('div', 'Ts-mods');
            this.fertig = knopf('Ts-fertig B');
            this.fertig.append(svg('haken'), el('span', null, 'Fertig'));
            this.fertig.hidden = true;
            this.fertig.addEventListener('click', () => this._wackelnAus());

            this.weiter.append(this.aufkleber);
            const studio = el('div', 'As-handy-platz');   // Astrie Studio
            studio.hidden = true;
            s.append(hallo, this.weiter, studio, this.gitter, this.modsTitel, this.modsReihe, this.fertig);
            return s;
        },

        _buehneBauen() {
            const s = el('div', 'Ts-seite Ts-buehne');
            s.hidden = true;
            const kopf = el('div', 'Ts-kopf');
            const zu = knopf('Ts-rund B', 'Zurück zu Start');
            zu.append(svg('runter'));
            zu.addEventListener('click', () => this._tabZeigen('start'));
            const liste = knopf('Ts-rund B', 'Mediaplayer mit Playlist öffnen');
            liste.append(svg('liste'));
            liste.addEventListener('click', () => this._appStarten(this._app('mediaplayer'), liste));
            kopf.append(zu, el('b', null, 'Bühne'), liste);

            this.coverHuelle = el('div', 'Ts-cover-huelle');
            this.coverHuelle.dataset.taktOhneRing = '';
            this.bCover = el('div', 'Ts-cover B');
            this.bBpm = el('span', 'Ts-bpm B');
            this.bCover.append(el('span', 'Ts-funkel', '✦'), this.bBpm);
            this.coverHuelle.append(this.bCover);

            const titel = el('div', 'Ts-titel');
            this.bTitel = el('h3');
            this.bUnter = el('p');
            titel.append(this.bTitel, this.bUnter);

            this.welle = el('div', 'Ts-welle B');
            this.welle.setAttribute('aria-hidden', 'true');
            this.kiai = el('span', 'Ts-kiai', 'Kiai!');
            this.balken = Array.from({ length: WELLE }, () => el('i'));
            this.welle.append(this.kiai, ...this.balken);

            const steuer = el('div', 'Ts-steuer');
            const zurueck = knopf('Ts-rund B', 'Vorheriges Lied');
            zurueck.append(svg('zurueck'));
            zurueck.addEventListener('click', () => this._springen(-1));
            this.pp = knopf('Ts-rund B gross', 'Abspielen / Pause');
            this.pp.addEventListener('click', () => { this._funken(this.pp); this._abspielenPause(); });
            const vor = knopf('Ts-rund B', 'Nächstes Lied');
            vor.append(svg('vor'));
            vor.addEventListener('click', () => this._springen(1));
            steuer.append(zurueck, this.pp, vor);

            this.toast = knopf('Ts-toast B');
            this.toast.addEventListener('click', () => this.schnellAuf());

            s.append(kopf, this.coverHuelle, titel, this.welle, steuer, this.toast);

            // Seitlich wischen = nächster Song, runterziehen = zu
            const aufKnopf = event => Boolean(event.target.closest('button'));
            T().wischen(s, {
                richtung: 'seite', schwelle: 70, abbrechen: aufKnopf,
                beiZug: (weg, dx) => { this.bCover.style.transition = 'none'; this.bCover.style.translate = `${dx * 0.6}px 0`; this.bCover.style.rotate = `${dx * 0.04}deg`; },
                beiEnde: (geschafft, weg, tempo, dx) => {
                    this.bCover.style.removeProperty('transition');
                    this.bCover.style.removeProperty('translate');
                    this.bCover.style.removeProperty('rotate');
                    if (!geschafft) return;
                    const richtung = dx < 0 ? 1 : -1;
                    const a = this._anim();
                    if (a) this.bCover.animate([
                        { translate: `${-richtung * 140}px 0`, rotate: `${-richtung * 8}deg`, opacity: 0 },
                        { translate: '0 0', rotate: '0deg', opacity: 1 }
                    ], { duration: 380 * a.faktor, easing: a.kurve });
                    this._springen(richtung);
                }
            });
            T().wischen(s, {
                richtung: 'runter', schwelle: 110, abbrechen: aufKnopf,
                beiZug: weg => { s.style.transition = 'none'; s.style.translate = `0 ${weg * 0.5}px`; },
                beiEnde: geschafft => {
                    s.style.removeProperty('transition');
                    s.style.removeProperty('translate');
                    if (geschafft) this._tabZeigen('start');
                }
            });
            return s;
        },

        // ------------------------------------------------------------------ Tabs

        _tabZeigen(id, { still = false } = {}) {
            if (!this.root) return;
            const vorher = this.tab;
            this.tab = id;
            this.seiteStart.hidden = id !== 'start';
            this.seiteBuehne.hidden = id !== 'musik';
            this.tabs.querySelectorAll('.Ts-tab').forEach(b => {
                const an = b.dataset.tab === id;
                b.classList.toggle('an', an);
                if (an) b.setAttribute('aria-current', 'page');
                else b.removeAttribute('aria-current');
            });
            if (id === 'musik') {
                this._jetztLaeuft();
                this._welleSchleife();
                if (vorher !== 'musik') T().zurueckVormerken?.();
            } else {
                this._welleStopp();
            }
            window.OrbitTakt?.pruefen?.();
            if (still || vorher === id) return;
            ton('default-select');
            const a = this._anim();
            if (!a) return;
            const seite = id === 'musik' ? this.seiteBuehne : this.seiteStart;
            const richtung = id === 'musik' ? 1 : -1;
            seite.animate([
                { translate: `${richtung * 60}px 0`, rotate: `${richtung * 2}deg`, opacity: 0 },
                { translate: '0 0', rotate: '0deg', opacity: 1 }
            ], { duration: 360 * a.faktor, easing: a.kurve });
            if (id === 'start') this._heimAnimieren();
            else this._buehneAnimieren();
        },

        _tabHuepfen(b) {
            const a = this._anim();
            if (!a) return;
            b.querySelector('i')?.animate([
                { translate: '0 0', rotate: '0deg' },
                { translate: '0 -8px', rotate: a.laut ? '-12deg' : '-6deg', offset: 0.4 },
                { translate: '0 0', rotate: '0deg' }
            ], { duration: 420 * a.faktor, easing: a.kurve });
        },

        // ------------------------------------------------------------------ Inhalt

        _reihenfolge() {
            const gespeichert = window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, null);
            const apps = this._apps();
            const da = id => apps.some(app => app.id === id);
            const liste = Array.isArray(gespeichert) ? gespeichert.filter(id => typeof id === 'string' && da(id)) : [];
            KACHELN.forEach(id => { if (!liste.includes(id) && da(id)) liste.push(id); });
            // Apps von Mods (Verknüpfungen) bekommen hinten eigene Kacheln
            apps.filter(app => app.modApp && !liste.includes(app.id)).forEach(app => liste.push(app.id));
            return liste;
        },

        _kachelInfo(app) {
            if (app.id === 'erfolge') {
                const snap = window.UserStatus?.snapshot?.();
                return snap?.totalCount ? `${snap.unlockedCount || 0} von ${snap.totalCount}` : 'Deine Erfolge';
            }
            if (app.id === 'mediaplayer') return window.Menue?._lied?.()?.titel || 'Musik & osu!';
            if (app.id === 'osu') return 'Beatmaps finden';
            if (app.id === 'browser') return 'Astrie Browser';
            if (app.id === 'datein') return 'Deine Dateien';
            if (app.id === 'modbibliothek') return 'Mods finden';
            return app.info || '';
        },

        _kachel(app, i) {
            const k = knopf(`Ts-kachel B f${i % 6}`);
            k.dataset.id = app.id;
            const bild = this._symbolFuer(app, el('span', 'Ts-kachel-bild'));
            const text = el('span', 'Ts-kachel-text');
            text.append(el('b', null, KURZ[app.id] || app.name), el('small', null, this._kachelInfo(app)));
            k.append(bild, text);
            k.addEventListener('click', () => {
                if (this._wackelt || this._klickSperre) return;
                this._appStarten(app, bild);
            });
            this._kachelHalten(k);
            return k;
        },

        aktualisieren() {
            if (!this.root || this.root.hidden) return;
            window.Studio?._handyZeichnen?.();
            const apps = this._apps();
            if (!this._ziehen) {
                this.gitter.replaceChildren(...this._reihenfolge().map((id, i) => this._kachel(apps.find(app => app.id === id), i)));
                if (this._wackelt) this.gitter.querySelectorAll('.Ts-kachel').forEach(k => this._wackelVersatz(k));
            }

            // Widgets von Mods als Sticker unter den Kacheln
            const widgets = this._modWidgets();
            this.modsTitel.hidden = !widgets.length;
            this.modsReihe.replaceChildren(...widgets.map((w, i) => {
                const karte = this._modWidget(w);
                karte.classList.add('B', `f${(i + 2) % 6}`);
                return karte;
            }));

            const konto = window.Menue?._konto?.() || { name: 'Gast!', bild: '' };
            const bild = el('img');
            bild.alt = '';
            bild.src = konto.bild || '/Res/Bild/Logo/AddText_07-03-07.27.32.png';
            this.avatar.replaceChildren(bild);
            this.tabIch.replaceChildren(bild.cloneNode());

            const bn = window.Benachrichtigungen;
            const neu = bn?.ungelesen?.() || 0;
            this.neuZahl.textContent = neu > 9 ? '9+' : String(neu);
            this.neuZahl.hidden = !neu;
            this.aufkleber.textContent = neu ? `${neu} neu!` : '';
            this.aufkleber.hidden = !neu;
            const letzte = bn?.verlauf?.[0];
            this.toast.hidden = !letzte;
            if (letzte) {
                const icon = el('span', 'Ts-toast-icon', letzte.gelesen ? '✓' : '★');
                const text = el('span', 'Ts-toast-text');
                text.append(el('b', null, letzte.titel || 'Mitteilung'), el('span', null, letzte.text || ''));
                this.toast.replaceChildren(icon, text);
            }
            this._takt();
        },

        _takt() {
            if (!this.root || this.root.hidden) return;
            const jetzt = new Date();
            setzen(this.uhr, jetzt.toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' }));
            const h = jetzt.getHours();
            const name = window.Menue?._konto?.()?.name;
            const gruss = h < 5 ? 'Noch wach? 🌙' : h < 11 ? 'Moin! ☀️' : h < 18 ? 'Na du! 👋' : h < 22 ? 'N\'Abend! ✨' : 'Gute Nacht! 🌙';
            setzen(this.gruss, gruss);
            this.gruss.title = name || '';
            const online = navigator.onLine !== false;
            this.netzIcon.querySelector('path').setAttribute('d', SVG[online ? 'wlan' : 'offline']);
            this.netzIcon.classList.toggle('aus', !online);
            setzen(this.akkuText, this._akku ? `${Math.round(this._akku.level * 100)} %` : '');
            this._jetztLaeuft();
            if (this.schnell?.classList.contains('ist-offen')) this._schnellTakt();
        },

        _jetztLaeuft() {
            const lied = window.Menue?._lied?.();
            const mp = window.Mediaplayer;
            const track = mp?.tracks?.[mp?.currentIndex];
            const audio = mp?.audio;
            this.weiter.classList.toggle('leer', !lied);
            if (!lied) {
                setzen(this.wKlein, 'Musik');
                setzen(this.wTitel, 'Nichts läuft');
                setzen(this.wInfo, 'Such dir was aus!');
                setzen(this.bTitel, 'Nichts läuft');
                setzen(this.bUnter, 'Tippe ☰ für deine Playlist');
                setzen(this.bBpm, '♪ Bühne frei');
                this._coverSetzen('');
                this._formFuer('');
                this._symbol('play');
                this.kiai.classList.remove('an');
                return;
            }
            const info = this._liedInfo(track, audio);
            const rest = audio?.duration ? `Noch ${zeit(audio.duration - audio.currentTime)}` : '';
            const bpm = /\d+ BPM/.exec(info)?.[0];
            setzen(this.wKlein, lied.pause ? 'Weiter spielen' : 'Läuft gerade');
            setzen(this.wTitel, lied.titel);
            setzen(this.wInfo, [rest, bpm].filter(Boolean).join(' · ') || lied.kuenstler);
            setzen(this.bTitel, lied.titel);
            const schwierigkeit = track?.beatmap?.difficultyName;
            setzen(this.bUnter, track?.beatmap ? `osu! Beatmap${schwierigkeit ? ` · ${schwierigkeit}` : ''}` : lied.kuenstler);
            setzen(this.bBpm, info);
            this._coverSetzen(lied.cover);
            this._formFuer(lied.titel);
            this._symbol(lied.pause ? 'play' : 'pause');
            this._anteil = lied.anteil || 0;
            this.kiai.classList.toggle('an', Boolean(this._kiai));
            if (lied.pause || !this._welleLaeuft) this._welleMalen(null);
            if (!lied.pause) this._welleSchleife();
        },

        _coverSetzen(url) {
            const wert = url ? `url("${String(url).replace(/["\\\n\r]/g, '')}")` : '';
            if (this._coverWert === wert) return;
            this._coverWert = wert;
            if (wert) this.bCover.style.backgroundImage = wert;
            else this.bCover.style.removeProperty('background-image');
            this.bCover.classList.toggle('mit-bild', Boolean(wert));
        },

        _symbol(symbol) {
            if (this._symbolWert === symbol) return;
            this._symbolWert = symbol;
            this.pp.replaceChildren(svg(symbol));
            this.los.replaceChildren(svg(symbol), el('span', null, symbol === 'play' ? 'Los' : 'Pause'));
        },

        _springen(richtung) {
            const mp = window.Mediaplayer;
            if (!mp?.tracks?.length || !mp.step) { this._appStarten(this._app('mediaplayer')); return; }
            mp.step(richtung);
            ton('default-select');
            window.setTimeout(() => this._jetztLaeuft(), 120);
        },

        _welleSchleife() {
            if (this.tab !== 'musik') { this._welleStopp(); return; }
            OT._welleSchleife.call(this);
        },

        // ------------------------------------------------------------------ Kacheln umsortieren (halten = wackeln)

        _kachelHalten(k) {
            let s = null;
            k.addEventListener('contextmenu', event => event.preventDefault());
            // Während des Ziehens darf die Seite nicht scrollen
            k.addEventListener('touchmove', event => { if (this._ziehen) event.preventDefault(); }, { passive: false });
            k.addEventListener('pointerdown', event => {
                if (event.button > 0) return;
                s = { x: event.clientX, y: event.clientY, id: event.pointerId, zieht: false };
                if (this._wackelt) { this._ziehenStart(k, s, event); return; }
                s.timer = window.setTimeout(() => {
                    if (!s) return;
                    this._wackelnAn();
                    navigator.vibrate?.(18);
                    this._ziehenStart(k, s, event);
                }, 450);
            });
            k.addEventListener('pointermove', event => {
                if (!s || event.pointerId !== s.id) return;
                const dx = event.clientX - s.x;
                const dy = event.clientY - s.y;
                if (!s.zieht) {
                    if (Math.hypot(dx, dy) > 10) { window.clearTimeout(s.timer); if (!this._wackelt) s = null; }
                    return;
                }
                k.style.translate = `${dx}px ${dy}px`;
                const ziel = document.elementsFromPoint(event.clientX, event.clientY).find(x => x !== k && x.classList?.contains('Ts-kachel'));
                if (ziel && ziel !== s.letztesZiel) {
                    s.letztesZiel = ziel;
                    this._tauschen(k, ziel, s);
                } else if (!ziel) s.letztesZiel = null;
            });
            const ende = event => {
                if (!s || event.pointerId !== s.id) return;
                window.clearTimeout(s.timer);
                const war = s;
                s = null;
                if (!war.zieht) return;
                this._ziehen = false;
                k.classList.remove('zieht');
                const [tx, ty] = (k.style.translate || '0px 0px').split(' ').map(parseFloat);
                k.style.removeProperty('translate');
                const a = this._anim();
                if (a) k.animate([{ translate: `${tx || 0}px ${ty || 0}px`, scale: 1.08 }, { translate: '0 0', scale: 1 }], { duration: 300 * a.faktor, easing: a.kurve });
                this._klickSperre = true;
                window.setTimeout(() => { this._klickSperre = false; }, 60);
                window.Nutzerspeicher?.setSetting?.(EINSTELLUNG, [...this.gitter.children].map(x => x.dataset.id));
                ton('default-select');
            };
            k.addEventListener('pointerup', ende);
            k.addEventListener('pointercancel', ende);
        },

        _ziehenStart(k, s, event) {
            s.zieht = true;
            this._ziehen = true;
            k.classList.add('zieht');
            try { k.setPointerCapture(event.pointerId); } catch {}
            ton('default-hover');
        },

        /** Gezogene Kachel vor/hinter das Ziel setzen, die anderen rutschen weich nach (FLIP). */
        _tauschen(k, ziel, s) {
            const kinder = [...this.gitter.children];
            const vorher = new Map(kinder.map(x => [x, x.getBoundingClientRect()]));
            const altK = vorher.get(k);
            if (kinder.indexOf(k) < kinder.indexOf(ziel)) ziel.after(k);
            else ziel.before(k);
            // Die gezogene Kachel bleibt unter dem Finger: Startpunkt um die neue Lage verschieben
            const neuK = k.getBoundingClientRect();
            const [tx, ty] = (k.style.translate || '0px 0px').split(' ').map(parseFloat);
            s.x += neuK.left - altK.left;
            s.y += neuK.top - altK.top;
            k.style.translate = `${(tx || 0) - (neuK.left - altK.left)}px ${(ty || 0) - (neuK.top - altK.top)}px`;
            const a = this._anim();
            kinder.forEach(x => {
                if (x === k) return;
                const alt = vorher.get(x);
                const neu = x.getBoundingClientRect();
                if (a && (alt.left !== neu.left || alt.top !== neu.top)) {
                    x.animate([{ translate: `${alt.left - neu.left}px ${alt.top - neu.top}px` }, { translate: '0 0' }], { duration: 260 * a.faktor, easing: a.kurve });
                }
            });
            [...this.gitter.children].forEach((x, i) => {
                x.className = x.className.replace(/\bf\d\b/, `f${i % 6}`);
            });
        },

        _wackelVersatz(k) {
            k.style.setProperty('--wackel-verzug', `${-Math.random() * 0.4}s`);
        },

        _wackelnAn() {
            if (this._wackelt) return;
            this._wackelt = true;
            this.root.classList.add('wackeln');
            this.gitter.querySelectorAll('.Ts-kachel').forEach(k => this._wackelVersatz(k));
            this.fertig.hidden = false;
            T().zurueckVormerken?.();
        },

        _wackelnAus() {
            if (!this._wackelt) return;
            this._wackelt = false;
            this._ziehen = false;
            this.root?.classList.remove('wackeln');
            if (this.fertig) this.fertig.hidden = true;
        },

        // ------------------------------------------------------------------ Animationen

        _heimAnimieren() {
            const a = this._anim();
            if (!a || !this.root || this.root.hidden) return;
            if (this.tab !== 'start') return;
            const dreh = i => (i % 2 ? 1 : -1) * (a.laut ? 7 : 4);
            this.root.querySelector('.Ts-hallo')?.animate([
                { translate: '0 -16px', opacity: 0 }, { translate: '0 0', opacity: 1 }
            ], { duration: 320 * a.faktor, easing: a.kurve, fill: 'backwards' });
            this.weiter.animate([
                { scale: 0.7, rotate: '-4deg', opacity: 0 }, { scale: 1, rotate: '0deg', opacity: 1 }
            ], { duration: 420 * a.faktor, delay: 40, easing: a.kurve, fill: 'backwards' });
            if (!this.aufkleber.hidden) this.aufkleber.animate([
                { scale: 2.2, rotate: '-20deg', opacity: 0 }, { scale: 1, rotate: '6deg', opacity: 1 }
            ], { duration: 380 * a.faktor, delay: 260, easing: a.kurve, fill: 'backwards' });
            [...this.gitter.children].forEach((k, i) => k.animate([
                { scale: 0.5, rotate: `${dreh(i)}deg`, opacity: 0 },
                { scale: 1, rotate: '0deg', opacity: 1 }
            ], { duration: 420 * a.faktor, delay: 90 + Math.min(i, 9) * a.versatz, easing: a.kurve, fill: 'backwards' }));
            this.tabs.animate([{ translate: '0 30px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 360 * a.faktor, easing: a.kurve });
        },

        _buehneAnimieren() {
            const a = this._anim();
            if (!a) return;
            this.bCover.animate([
                { scale: 0.6, rotate: '-10deg', opacity: 0 }, { scale: 1, rotate: '0deg', opacity: 1 }
            ], { duration: 460 * a.faktor, easing: a.kurve, fill: 'backwards' });
            [...this.seiteBuehne.querySelectorAll('.Ts-titel, .Ts-welle, .Ts-steuer > *, .Ts-toast')].forEach((teil, i) => teil.animate([
                { translate: '0 24px', opacity: 0 }, { translate: '0 0', opacity: 1 }
            ], { duration: 340 * a.faktor, delay: 80 + i * a.versatz, easing: a.kurve, fill: 'backwards' }));
        },

        /** Kleine Sternchen, die aus einem Knopf spritzen (nur mit Animationen). */
        _funken(von) {
            const a = this._anim();
            if (!a || !von) return;
            const r = von.getBoundingClientRect();
            const anzahl = a.laut ? 9 : 6;
            for (let i = 0; i < anzahl; i++) {
                const f = el('span', `Ts-funke f${i % 6}`, i % 3 ? '✦' : '★');
                f.style.left = `${r.left + r.width / 2}px`;
                f.style.top = `${r.top + r.height / 2}px`;
                document.body.append(f);
                const winkel = (i / anzahl) * Math.PI * 2 + Math.random() * 0.5;
                const weite = 40 + Math.random() * (a.laut ? 50 : 30);
                f.animate([
                    { translate: '-50% -50%', scale: 0.4, opacity: 1, rotate: '0deg' },
                    { translate: `calc(-50% + ${Math.cos(winkel) * weite}px) calc(-50% + ${Math.sin(winkel) * weite}px)`, scale: 1.1, opacity: 0, rotate: `${(Math.random() - 0.5) * 180}deg` }
                ], { duration: 520 + Math.random() * 200, easing: 'cubic-bezier(.2, .8, .3, 1)' }).finished.finally(() => f.remove());
            }
        },

        _seiteAnimieren(id) {
            if (T()?.design !== 'sticker') return;
            M._seiteAnimieren.call(this, id);
        }
    });

    window.TouchSticker = Sticker;
    const anmelden = () => window.Touch?.registrieren('sticker', Sticker);
    if (window.Touch) anmelden();
    else document.addEventListener('DOMContentLoaded', anmelden, { once: true });
})();
