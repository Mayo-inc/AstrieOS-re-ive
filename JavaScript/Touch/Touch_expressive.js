/* Touch-Design „Expressive“ – groß & lebendig (nach Material 3 Expressive).
 *
 *   Startseite      breite Begrüßung, Musik-Karte mit Welle und Knopfgruppe, zwei Kacheln, Apps in Formen
 *                   seitlich wischen: Apps = nächste Seite (Punkte darunter), Musik-Karte = nächstes Lied
 *   Formen          Keks, Klee, Sonne, Blume, Kreis – beim Antippen verwandeln sie sich (clip-path, Touch_expressive.css)
 *   Schnell         große Uhr, dicke Regler mit Griff, Schalter wechseln an/aus ihre Form
 *   Alle Apps       Filter oben: Alle · Medien & Spaß · System · Mods (wischen wechselt)
 *   Mediaplayer     Cover in einer Form (jedes Lied hat seine eigene), Welle zum Ziehen, Playlist als Liste
 *   Einstellungen   Bereiche in Gruppen: Aussehen · Ton & Spiele · System
 *
 * Animationen: Touch_expressive_animation.js
 * Baut auf „Re-ive! Material“ auf (Touch_material.js): Gesten, Suche, Mitteilungen, Mods und Farben kommen von dort.
 * Breite Schrift nur auf Startseite und Schnelleinstellungen, in den Apps normales Google Sans. */
(() => {
    const M = window.TouchMaterial;
    if (!M) return;
    const T = () => window.Touch;

    const SVG = {
        zurueck: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
        vor: 'M6 18l8.5-6L6 6zM16 6h2v12h-2z',
        osu: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 3a7 7 0 1 1 0 14 7 7 0 0 1 0-14m0 3.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7'
    };
    const ICON = name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const HOCHLADEN = '/Res/Bild/Icon/Mediaplayer/upload_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg';
    const ARTEN = { medien: 'Medien & Spaß', system: 'System', mods: 'Mods' };

    // Form und Farbe je App (Farben: p = Akzent, pc = Container, te = zweiter Ton, s = Fläche)
    const APPS = {
        datein: ['kreis', 'pc'], browser: ['keks', 's'], mediaplayer: ['klee', 'p'], osu: ['sonne', 'te'],
        modbibliothek: ['blume', 'te'], erfolge: ['klee', 'pc'], nutzercenter: ['kreis', 's'], einstellungen: ['keks', 'p'],
        rueckblick: ['kreis', 's'], sternwarte: ['sonne', 'p'], studio: ['blume', 'pc'], klangkasten: ['keks', 'te'],
        modloader: ['keks', 'pc'], modwerkstatt: ['klee', 's'], konsole: ['blume', 's'], code: ['kreis', 'p'], changelog: ['sonne', 'pc']
    };
    // Erste Seite der Startseite (baut Material), alle anderen Apps folgen auf den nächsten Seiten
    const ERSTE_SEITE = ['datein', 'browser', 'mediaplayer', 'osu', 'modbibliothek', 'erfolge', 'nutzercenter', 'einstellungen'];
    const PRO_SEITE = 8;
    const FORMEN = ['keks', 'klee', 'sonne', 'blume'];
    const FARBEN = ['p', 'te', 'pc', 's'];

    // Einstellungen: die Bereiche aus Orbit_einstellungen.js in Gruppen. Neue Bereiche landen unter „System“.
    const GRUPPEN = [
        ['Aussehen', ['display', 'materialyou', 'touch', 'desktop', 'ladebildschirm']],
        ['Ton & Spiele', ['audio', 'musik', 'osu', 'tv']],
        ['System', ['allgemein', 'benachrichtigungen', 'kuerzel', 'modding', 'daten', 'info', 'debug']]
    ];

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const svg = (name, kasten = '0 0 24 24') => {
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', kasten);
        s.setAttribute('aria-hidden', 'true');
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', SVG[name] || name);
        s.append(p);
        return s;
    };
    const maske = url => {
        const i = el('i', 'Tm-maske');
        i.style.setProperty('--icon', `url("${url}")`);
        i.setAttribute('aria-hidden', 'true');
        return i;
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
    /** Immer dieselbe Zahl für denselben Text (gleiche App/gleiches Lied = gleiche Form). */
    const zahlAus = text => [...String(text || '')].reduce((n, z) => (n * 31 + z.codePointAt(0)) >>> 0, 7);

    // Wellenlinie: 32 px pro Welle, breiter als jedes Handy. Bewegt wird nur das ganze Bild (transform, läuft auf der GPU).
    const WELLE = (() => {
        let d = 'M0 10';
        for (let x = 0; x < 1056; x += 16) d += `q8 ${(x / 16) % 2 ? 8 : -8} 16 0`;
        return d;
    })();

    const Expressive = Object.assign(Object.create(M), {
        root: null,
        schnell: null,
        schublade: null,
        designBlatt: null,
        _timer: 0,
        _akku: null,
        _dimmer: null,
        _coverWert: undefined,
        _qsTon: false,
        _treffer: null,
        _filter: 'alle',
        _audio: null,

        // ------------------------------------------------------------------ An / Aus (von Touch.js)

        an() {
            M.an.call(this);
            this._einstellungenNeu();
        },

        aus() {
            M.aus.call(this);
            this._einstellungenNeu();
        },

        appOffen(offen) {
            M.appOffen.call(this, offen);
            if (offen) this._playerZeigen();
        },

        _aktiv() {
            return T()?.aktiv && T().design === 'expressive';
        },

        // ------------------------------------------------------------------ Startseite

        /** Material baut die Startseite samt Gesten, hier werden die Teile nur neu angeordnet. */
        _bauen() {
            M._bauen.call(this);
            this.root.classList.add('Te');

            // Musik-Karte: Cover + Titel · Welle · Knopfgruppe
            const oben = el('div', 'Te-lied');
            const form = el('div', 'Te-coverform');
            form.append(this.cover);
            oben.append(form, this.pille.querySelector('.Tm-pille-text'));
            this.welle = this._welleBauen();
            const gruppe = el('div', 'Te-gruppe-knoepfe');
            const springKnopf = (icon, label, richtung) => {
                const b = knopf('Te-spring', label);
                b.append(svg(icon));
                b.addEventListener('click', event => { event.stopPropagation(); this._springen(richtung); });
                return b;
            };
            gruppe.append(springKnopf('zurueck', 'Vorheriges Lied', -1), this.pp, springKnopf('vor', 'Nächstes Lied', 1));
            this.pille.append(oben, this.welle, gruppe);

            // Apps auf mehreren Seiten: der Browser blättert selbst (scroll-snap), darunter Punkte
            this.seiten = el('div', 'Te-seiten');
            this.raster.replaceWith(this.seiten);
            this.seiten.append(this.raster);
            this.punkte = el('div', 'Te-punkte');
            this.punkte.setAttribute('aria-hidden', 'true');
            this.seiten.after(this.punkte);
            this.seiten.addEventListener('scroll', () => this._punkteZeigen(), { passive: true });

            // Konto steht neben der Suche statt darin
            const unten = el('div', 'Te-unten');
            this.suche.replaceWith(unten);
            unten.append(this.suche, this.avatar);

            document.addEventListener('astrie-einstellungen-uebersicht', () => this._bereicheGruppieren());
            document.addEventListener('scroll', event => {
                if (this._aktiv() && event.target.classList?.contains('Einstellungen-scroll')) this._kopfEinklappen(event.target);
            }, { capture: true, passive: true });
            document.addEventListener('astrie-einstellungen-seite', () => {
                const liste = document.querySelector('.Einstellungen-placeholder .Einstellungen-scroll');
                if (liste) this._kopfEinklappen(liste);
            });
            // Mediaplayer: nach jedem Antippen sofort nachziehen (Play, Titel, Playlist)
            document.addEventListener('click', event => {
                if (this._aktiv() && event.target.closest?.('.Mediaplayer-placeholder')) window.setTimeout(() => this._playerZeigen(), 90);
            });
            document.addEventListener('input', event => {
                if (this._aktiv() && event.target.matches?.('[data-player-seek]')) this._playerZeigen();
            });
        },

        _welleBauen() {
            const w = el('div', 'Te-welle');
            w.setAttribute('aria-hidden', 'true');
            const voll = el('span', 'Te-welle-voll');
            voll.append(svg(WELLE, '0 0 1056 20'));
            w.append(voll, el('i', 'Te-welle-griff'), el('span', 'Te-welle-rest'));
            return w;
        },

        _symbolFuer(app, rund) {
            if (app.id === 'osu') rund.append(svg('osu'));
            else M._symbolFuer.call(this, app, rund);
            const n = zahlAus(app.id);
            const [form, farbe] = APPS[app.id] || [FORMEN[n % 4], FARBEN[(n >> 3) % 4]];
            rund.dataset.form = form;
            rund.dataset.farbe = farbe;
            return rund;
        },

        aktualisieren() {
            if (!this.root || this.root.hidden) return;
            M.aktualisieren.call(this);
            const form = (name, icon) => {
                const f = el('span', 'Te-k-form');
                f.dataset.form = name;
                f.append(maske(ICON(icon)));
                return f;
            };
            this._seitenFuellen();
            this.kErfolge.querySelector('.Tm-ring')?.remove();
            this.kErfolge.append(form('sonne', 'trophy'));
            const bn = window.Benachrichtigungen;
            const neu = bn?.ungelesen?.() || 0;
            this.kMeldung.replaceChildren(
                el('small', null, 'Mitteilungen'),
                el('b', null, String(neu)),
                el('small', null, 'neue'),
                form('klee', 'notifications')
            );
        },

        /** Seite 2, 3 …: alle Apps, die nicht auf der ersten Seite stehen. Die Seiten selbst bleiben, damit man nicht zurückspringt. */
        _seitenFuellen() {
            // Changelog steht nur in „Alle Apps“, sonst läge es allein auf einer dritten Seite
            const rest = this._apps().filter(app => !ERSTE_SEITE.includes(app.id) && app.id !== 'changelog');
            const anzahl = 1 + Math.ceil(rest.length / PRO_SEITE);
            while (this.seiten.children.length < anzahl) this.seiten.append(el('div', 'Tm-raster'));
            while (this.seiten.children.length > anzahl) this.seiten.lastElementChild.remove();
            for (let i = 1; i < anzahl; i++) {
                this._symboleSetzen(this.seiten.children[i], rest.slice((i - 1) * PRO_SEITE, i * PRO_SEITE));
            }
            this.punkte.hidden = anzahl < 2;
            // Messen nur, wenn sich die Zahl der Seiten ändert. Sonst hält die scroll-Meldung die Punkte aktuell.
            if (this.punkte.children.length !== anzahl) { this.punkte.replaceChildren(...Array.from({ length: anzahl }, () => el('i'))); this._punkteZeigen(); }
        },

        _punkteZeigen() {
            const seite = Math.round(this.seiten.scrollLeft / Math.max(1, this.seiten.clientWidth));
            [...this.punkte.children].forEach((p, i) => p.classList.toggle('an', i === seite));
        },

        /** Seitlich wischen (Touch_gesten.js): Musik-Karte = Lied, Alle Apps = Filter. */
        wischZone(ziel) {
            const karte = ziel.closest('.Te .Tm-pille');
            if (karte) {
                if ((window.Mediaplayer?.tracks?.length || 0) < 2) return null;
                return { teil: karte.querySelector('.Te-lied'), los: richtung => { this._springen(richtung); window.TouchGesten?.hinein(karte.querySelector('.Te-lied'), richtung); return true; } };
            }
            const liste = ziel.closest('.Tm-schublade.ist-offen .Tm-sch-liste');
            const filter = liste?.querySelector('.Te-filter');
            if (!filter) return null;
            return {
                teil: liste,
                los: richtung => {
                    const knoepfe = [...filter.children];
                    const neu = knoepfe[knoepfe.findIndex(b => b.dataset.art === this._filter) + richtung];
                    if (!neu) return false;
                    this._filterSetzen(neu.dataset.art);
                    neu.scrollIntoView({ inline: 'center', block: 'nearest' });
                    liste.scrollTop = 0;
                    liste.querySelectorAll('.Te-block:not([hidden])').forEach(b => window.TouchGesten?.hinein(b, richtung));
                    return true;
                }
            };
        },

        _takt() {
            M._takt.call(this);
            if (this.root && !this.root.hidden && !document.hidden) this._playerZeigen();
        },

        _jetztLaeuft() {
            M._jetztLaeuft.call(this);
            const lied = window.Menue?._lied?.();
            this.pille.classList.toggle('spielt', Boolean(lied && !lied.pause));
            this.welle.style.setProperty('--a', (lied?.anteil || 0).toFixed(4));
            this._audioHoeren();
        },

        /** Play/Pause sofort zeigen statt erst beim nächsten Takt. Beim Überblenden wechselt der Mediaplayer das Audio-Element. */
        _audioHoeren() {
            const audio = window.Mediaplayer?.audio;
            if (!audio || audio === this._audio) return;
            this._audioLos ||= () => {
                if (!this._aktiv() || document.hidden) return;
                this._jetztLaeuft();
                this._playerZeigen();
            };
            ['play', 'pause'].forEach(typ => {
                this._audio?.removeEventListener(typ, this._audioLos);
                audio.addEventListener(typ, this._audioLos);
            });
            this._audio = audio;
        },

        _springen(richtung) {
            const mp = window.Mediaplayer;
            if (!mp?.tracks?.length || !mp.step) { this._appStarten(this._app('mediaplayer')); return; }
            mp.step(richtung);
            ton('default-select');
            window.setTimeout(() => this._jetztLaeuft(), 120);
        },

        _appStarten(app, von = null) {
            M._appStarten.call(this, app, von);
            if (app?.id === 'mediaplayer') [60, 250, 700].forEach(ms => window.setTimeout(() => this._playerZeigen(), ms));
        },

        /** Etwas mehr Feder als Material, wie bei Material 3 Expressive. */
        _anim() {
            const a = M._anim.call(this);
            return a ? { ...a, kurve: 'cubic-bezier(.34, 1.4, .5, 1)' } : null;
        },

        // ------------------------------------------------------------------ Schnelleinstellungen

        _schnellBauen() {
            if (this.schnell) return this.schnell;
            M._schnellBauen.call(this);
            this.qsGross = el('strong', 'Te-uhr');
            this.qsDatum.before(this.qsGross);
            this._schnellTakt();
            return this.schnell;
        },

        _schnellTakt() {
            M._schnellTakt.call(this);
            if (!this.qsGross) return;
            const uhr = this.uhr?.textContent || '';
            setzen(this.qsGross, uhr);
            this.qsGross.classList.toggle('lang', uhr.length > 5); // „10:51 AM“
        },

        /** Name und Wert über dem Regler, darunter die dicke Spur mit Griff. */
        _regler(pfad, name, lesen, setzenWert, min) {
            const r = M._regler.call(this, pfad, name, lesen, setzenWert, min);
            const huelle = el('div', 'Te-regler');
            const kopf = el('div', 'Te-regler-kopf');
            kopf.setAttribute('aria-hidden', 'true');
            const wert = el('span');
            kopf.append(el('span', null, name), wert);
            huelle.append(kopf, r);
            const zeigen = r._zeigen;
            r._zeigen = () => {
                zeigen();
                setzen(wert, `${r.getAttribute('aria-valuenow')} %`);
            };
            huelle._zeigen = r._zeigen;
            return huelle;
        },

        // ------------------------------------------------------------------ Alle Apps

        _alleApps() {
            const apps = this._apps();
            const liste = this.schListe;
            liste.replaceChildren();
            const widgets = this._modWidgets();
            const bloecke = [];
            const block = (art, name, inhalt) => {
                const b = el('section', 'Te-block');
                b.dataset.art = art;
                b.append(el('h4', 'Tm-gruppe', name), inhalt);
                bloecke.push(b);
            };
            if (widgets.length) {
                const reihe = el('div', 'Tm-mws');
                reihe.append(...widgets.map(w => this._modWidget(w)));
                block('mods', 'Von deinen Mods', reihe);
            }
            const arten = [];
            Object.entries(ARTEN).forEach(([art, name]) => {
                const teil = apps.filter(app => (app.art || 'system') === art);
                if (!teil.length) return;
                arten.push([art, name]);
                const raster = el('div', 'Tm-raster in-liste');
                raster.append(...teil.map(app => this._appIcon(app)));
                block(art, name, raster);
            });
            if (this._filter !== 'alle' && !arten.some(([art]) => art === this._filter)) this._filter = 'alle';

            const filter = el('div', 'Te-filter');
            filter.setAttribute('role', 'group');
            filter.setAttribute('aria-label', 'Filter');
            const zeigen = () => {
                filter.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.art === this._filter)));
                bloecke.forEach(b => { b.hidden = this._filter !== 'alle' && b.dataset.art !== this._filter; });
            };
            [['alle', 'Alle'], ...arten].forEach(([art, name]) => {
                const b = knopf('Te-filter-knopf');
                b.textContent = name;
                b.dataset.art = art;
                b.addEventListener('click', () => this._filterSetzen(art));
                filter.append(b);
            });
            this._filterSetzen = art => {
                this._filter = art;
                zeigen();
                ton('default-select');
            };
            liste.append(filter, ...bloecke);
            zeigen();
        },

        schubladeAuf(wie) {
            // Frisch geöffnet immer mit allen Apps anfangen
            if (!this.schublade?.classList.contains('zieht') && !this.schublade?.classList.contains('ist-offen')) this._filter = 'alle';
            M.schubladeAuf.call(this, wie);
        },

        // ------------------------------------------------------------------ Mediaplayer

        /** Welle, Zeiten und Hochladen-Knopf einmal in den Mediaplayer setzen (die Teile sind in anderen Designs versteckt). */
        _playerBauen(panel) {
            const leiste = panel.querySelector(':scope > .Touch-appleiste');
            if (leiste && !leiste.querySelector('.Te-hoch')) {
                const hoch = knopf('Te-hoch', 'Musik, Cover oder osu!-Beatmap hinzufügen');
                hoch.append(maske(HOCHLADEN));
                hoch.addEventListener('click', () => panel.querySelector('[data-player-upload]')?.click());
                leiste.append(hoch);
            }
            if (panel._teWelle) return;
            const spielt = panel.querySelector('.Mediaplayer-playing');
            if (!spielt) return;
            panel._teWelle = this._welleBauen();
            const zeiten = el('div', 'Te-zeiten');
            zeiten.setAttribute('aria-hidden', 'true');
            panel._teJetzt = el('span', null, '0:00');
            panel._teEnde = el('span', null, '0:00');
            zeiten.append(panel._teJetzt, panel._teEnde);
            spielt.append(panel._teWelle, zeiten);
        },

        _playerZeigen() {
            if (!this._aktiv()) return;
            const panel = document.querySelector('.Mediaplayer-placeholder');
            if (!panel?.classList.contains('Open')) return;
            this._playerBauen(panel);
            const mp = window.Mediaplayer;
            const audio = mp?.audio;
            const track = mp?.tracks?.[mp.currentIndex];
            panel.classList.toggle('te-spielt', Boolean(track && audio && !audio.paused));
            // osu!-Beatmaps spielt man im Cover – das bleibt eckig, sonst wären Kreise am Rand abgeschnitten
            panel.classList.toggle('te-form', track?.type !== 'osu');
            panel.classList.toggle('te-ohne-cover', track?.type !== 'osu' && !mp?.coverArtUrl);
            const cover = panel.querySelector('.Mediaplayer-cover');
            if (cover) cover.dataset.form = track ? FORMEN[zahlAus(track.id) % 4] : 'keks';
            panel.querySelectorAll('.Mediaplayer-btn[data-track-id]').forEach(zeile => {
                const n = zahlAus(zeile.dataset.trackId);
                if (!zeile.dataset.form) { zeile.dataset.form = FORMEN[n % 4]; zeile.dataset.farbe = FARBEN[(n >> 3) % 4]; }
            });
            if (!panel._teWelle) return;
            const dauer = audio?.duration;
            panel._teWelle.style.setProperty('--a', (dauer ? audio.currentTime / dauer : 0).toFixed(4));
            setzen(panel._teJetzt, zeit(audio?.currentTime));
            setzen(panel._teEnde, zeit(dauer));
        },

        // ------------------------------------------------------------------ Einstellungen

        /** Übersicht neu zeichnen: mit Gruppen (Expressive) oder in der normalen Reihenfolge (andere Designs). */
        _einstellungenNeu() {
            window.setTimeout(() => window.Orbit?._osUebersichtAuffrischen?.(), 0);
        },

        /** Großer Titel der Übersicht: beim Scrollen klein neben das ←, ganz oben wieder groß. */
        _kopfEinklappen(liste) {
            const fenster = liste.closest('.PLaceholder-content');
            if (!fenster) return;
            const an = fenster.classList.contains('te-gescrollt');
            // Nicht beim Suchen, und nur wenn auch mit kleinem Kopf genug zu scrollen bleibt (sonst springt es hin und her)
            const darf = window.Orbit?.osSeiteAktiv === 'uebersicht' && !liste.classList.contains('Os-sucht');
            const soll = darf && (an ? liste.scrollTop > 4 : liste.scrollTop > 48 && liste.scrollHeight - liste.clientHeight > 320);
            if (soll !== an) fenster.classList.toggle('te-gescrollt', soll);
        },

        /** Bereiche der Übersicht unter Überschriften sortieren (GRUPPEN). */
        _bereicheGruppieren() {
            const liste = document.querySelector('.Einstellungen-placeholder .Os-kacheln');
            if (!liste || !this._aktiv()) return;
            const kacheln = [...liste.querySelectorAll(':scope > .Os-kachel')];
            const bekannt = GRUPPEN.flatMap(([, ids]) => ids);
            liste.replaceChildren(...GRUPPEN.flatMap(([name, ids], g) => {
                const teil = ids.map(id => kacheln.find(k => k.dataset.bereich === id)).filter(Boolean);
                if (g === GRUPPEN.length - 1) teil.push(...kacheln.filter(k => !bekannt.includes(k.dataset.bereich)));
                if (!teil.length) return [];
                const gruppe = el('section', 'Te-bereiche');
                const karten = el('div', 'Te-bereiche-liste');
                karten.append(...teil);
                gruppe.append(el('h3', 'Te-bereiche-titel', name), karten);
                return [gruppe];
            }));
        }
    });

    window.TouchExpressive = Expressive;
    const anmelden = () => window.Touch?.registrieren('expressive', Expressive);
    if (window.Touch) anmelden();
    else document.addEventListener('DOMContentLoaded', anmelden, { once: true });
})();
