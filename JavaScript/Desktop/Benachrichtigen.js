/* AstrieOS Benachrichtigungen
 *
 *   Benachrichtigungen.zeigen({ titel, text, typ, quelle, icon, url, dauer, ton, aktionen })
 *
 * Meldungen erscheinen oben rechts und landen im Verlauf (Glocke in der Topbar).
 *   → nach rechts schieben: weg vom Bildschirm, bleibt im Verlauf zum späteren Lesen
 *   ← nach links ziehen:    reißt sich los – fallen lassen oder wegwerfen (Wurfphysik.js),
 *                           prallt am Browserrand ab und wird aus dem Verlauf gelöscht
 * Tastatur auf einer Meldung: → Verlauf, ← / Entf wegwerfen.
 *
 * Nicht stören (Einstellung): Meldungen landen still im Verlauf, ohne Toast und Ton. Ausnahmen:
 * laufender Fortschritt (z. B. Downloads) und zeigen({ …, wichtig: true }) (z. B. der Wecker).
 *
 * Fortschritt: zeigen({ …, fortschritt: 0 }) → Balken (0–1, oder 'unbestimmt'),
 *              aktualisieren(id, { fortschritt: 0.5, text }) und am Ende
 *              aktualisieren(id, { fertig: true, titel, text }) – dann läuft die Meldung ab. */

const BN_ICONS = {
    info: 'M4 19v-2h2v-7q0-2.075 1.25-3.687T10.5 4.2v-.7q0-.625.438-1.062T12 2t1.063.438T13.5 3.5v.7q2 .5 3.25 2.113T18 10v7h2v2zm8 3q-.825 0-1.412-.587T10 20h4q0 .825-.587 1.413T12 22',
    erfolg: 'm10.6 16.6l7.05-7.05l-1.4-1.4l-5.65 5.65l-2.85-2.85l-1.4 1.4zM12 22q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22',
    warnung: 'M1 21L12 2l11 19zm11-3q.425 0 .713-.288T13 17t-.288-.712T12 16t-.712.288T11 17t.288.713T12 18m-1-3h2v-5h-2z',
    fehler: 'M12 17q.425 0 .713-.288T13 16t-.288-.712T12 15t-.712.288T11 16t.288.713T12 17m-1-4h2V7h-2zm1 9q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22',
    update: 'M12 21q-1.875 0-3.512-.712t-2.85-1.925t-1.925-2.85T3 12t.713-3.512t1.924-2.85t2.85-1.925T12 3q2.05 0 3.888.875T19 6.35V4h2v6h-6V8h2.75q-1.025-1.4-2.525-2.2T12 5Q9.075 5 7.038 7.038T5 12t2.038 4.963T12 19q2.625 0 4.588-1.7T18.9 13h2.05q-.375 3.425-2.937 5.713T12 21m2.8-4.8L11 12.4V7h2v4.6l3.2 3.2z',
    musik: 'M10 21q-1.65 0-2.825-1.175T6 17t1.175-2.825T10 13q.575 0 1.063.138t.937.412V3h6v4h-4v10q0 1.65-1.175 2.825T10 21',
    trophae: 'M7 21v-2h4v-3.1q-1.225-.275-2.187-1.037T7.4 12.95q-1.875-.225-3.137-1.637T3 8V7q0-.825.588-1.412T5 5h2V3h10v2h2q.825 0 1.413.588T21 7v1q0 1.9-1.263 3.313T16.6 12.95q-.45 1.15-1.412 1.913T13 15.9V19h4v2zm0-10.2V7H5v1q0 .95.55 1.713T7 10.8m10 0q.9-.325 1.45-1.088T19 8V7h-2z',
    verlauf: 'M5 21q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h14q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm7-5q.95 0 1.725-.55T14.8 14H19V5H5v9h4.2q.3.9 1.075 1.45T12 16',
    werfen: 'M7 21q-.825 0-1.412-.587T5 19V6H4V4h5V3h6v1h5v2h-1v13q0 .825-.587 1.413T17 21zm2-4h2V8H9zm4 0h2V8h-2z'
};

const Benachrichtigungen = {
    SPEICHER: 'astrieos.benachrichtigungen.v1',
    ALT_SPEICHER: 'astrieos-release-notifications',
    MAX_VERLAUF: 60,
    MAX_SICHTBAR: 4,
    STANDARD_DAUER: 6500,
    SCHWELLE_VERLAUF: 96,   // px nach rechts → Verlauf
    SCHWELLE_LOS: 74,       // px nach links → reißt sich los
    TYPEN: {
        info: { name: 'Info', ton: 'notification-default' },
        erfolg: { name: 'Erledigt', ton: 'notification-done' },
        warnung: { name: 'Warnung', ton: 'notification-default' },
        fehler: { name: 'Fehler', ton: 'notification-error' },
        update: { name: 'Update', ton: 'notification-default' },
        trophae: { name: 'Erfolg', ton: 'achievement' },
        musik: { name: 'Musik', ton: false }
    },
    TYP_ALIAS: { success: 'erfolg', warning: 'warnung', error: 'fehler', info: 'info' },

    verlauf: [],
    toasts: new Map(),
    folge: 0,
    gestartet: false,
    panelGebunden: false,
    aktivTimer: null,
    aktivSignatur: '',

    init() {
        if (this.gestartet) return;
        this.gestartet = true;
        this.verlauf = this._lesen();
        this._einstellungenAnwenden();
        this._einstellungenBinden();
        this._jetztLaeuftBinden();
        this._panelBinden();
        this._glockeAktualisieren();
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this._glockeAktualisieren(), { once: true });
        }
    },

    // ------------------------------------------------------------------ Öffentliche API

    /** Zeigt eine Meldung und legt sie im Verlauf ab. Gibt die ID zurück. */
    zeigen(optionen = {}) {
        this.init();
        const typ = this._typ(optionen.typ);
        const eintrag = {
            id: typeof optionen.id === 'string' && optionen.id ? optionen.id : `bn-${Date.now().toString(36)}-${++this.folge}`,
            titel: this._text(optionen.titel, 120) || 'AstrieOS',
            text: this._text(optionen.text, 600),
            typ,
            quelle: this._text(optionen.quelle, 60) || 'AstrieOS',
            icon: this._bildUrl(optionen.icon),
            url: this._externeUrl(optionen.url),
            art: this._text(optionen.art, 30),
            daten: this._datenSicher(optionen.daten),
            fortschritt: this._fortschritt(optionen.fortschritt),
            fortschrittText: this._text(optionen.fortschrittText, 60),
            cover: Boolean(optionen.cover) && Boolean(this._bildUrl(optionen.icon)),
            zeit: new Date().toISOString(),
            gelesen: this.panelOffen()
        };

        if (optionen.verlauf !== false) {
            this.verlauf = [eintrag, ...this.verlauf.filter(e => e.id !== eintrag.id)].slice(0, this.MAX_VERLAUF);
            this._speichern();
            this.render();
        }

        // Laufender Fortschritt bleibt stehen, bis er fertig ist.
        // (Der Balken einer Erfolgs-Meldung ist ein Stand, kein laufender Vorgang.)
        const laeuft = typ !== 'trophae' && eintrag.fortschritt !== null && eintrag.fortschritt !== 1;
        const dauer = Number.isFinite(optionen.dauer) ? Math.max(0, optionen.dauer) : laeuft ? 0 : this.STANDARD_DAUER;
        // Nicht stören: still in den Verlauf (die Glocke zählt mit), außer Fortschritt und Wichtiges.
        // `toast: false`: nur in den Verlauf (z. B. wenn ein Erfolg schon im Vollbild gefeiert wird).
        const still = optionen.toast === false || (this.einstellungen().nichtStoeren && !optionen.wichtig && !laeuft && !this.toasts.has(eintrag.id));
        if (still) {
            this._glockePuls();
        } else {
            this._toast(eintrag, { dauer, aktionen: optionen.aktionen, imVerlauf: optionen.verlauf !== false });
        }

        const audio = optionen.ton !== false && !still ? this._ton(typeof optionen.ton === 'string' ? optionen.ton : this.TYPEN[typ].ton) : null;
        // Erfolge: Die Meldung tanzt im Takt der Medaille.
        if (typ === 'trophae' && !still) this._takt(eintrag.id, audio, optionen.fortschrittVon);
        document.dispatchEvent(new CustomEvent('astrie-benachrichtigung', { detail: { ...eintrag } }));
        return eintrag.id;
    },

    /** Meldung vom Bildschirm nehmen (bleibt im Verlauf). */
    schliessen(id) {
        this._inVerlauf(id, { auto: true });
    },

    /**
     * Meldung ändern, z. B. Fortschritt: aktualisieren(id, { fortschritt: 0.4, text: '4 von 10 MB' }).
     * Mit `fertig: true` springt der Balken auf 100 % und die Meldung läuft nach `dauer` ms ab.
     */
    aktualisieren(id, aenderungen = {}) {
        const eintrag = this.verlauf.find(e => e.id === id) || this.toasts.get(id)?.eintrag;
        if (!eintrag) return false;
        if ('titel' in aenderungen) eintrag.titel = this._text(aenderungen.titel, 120) || eintrag.titel;
        if ('text' in aenderungen) eintrag.text = this._text(aenderungen.text, 600);
        if ('typ' in aenderungen) eintrag.typ = this._typ(aenderungen.typ);
        if ('fortschritt' in aenderungen) eintrag.fortschritt = this._fortschritt(aenderungen.fortschritt);
        if ('fortschrittText' in aenderungen) eintrag.fortschrittText = this._text(aenderungen.fortschrittText, 60);
        if (aenderungen.fertig) {
            if (eintrag.fortschritt !== null) eintrag.fortschritt = 1;
            if (!('typ' in aenderungen) && eintrag.typ === 'info') eintrag.typ = 'erfolg';
            eintrag.gelesen = this.panelOffen();
        }

        document.querySelectorAll(`.Bn-karte[data-id="${CSS.escape(id)}"]`).forEach(karte => this._karteAktualisieren(karte, eintrag));

        const toast = this.toasts.get(id);
        if (Array.isArray(aenderungen.aktionen) && toast) {
            toast.karte.querySelector('.Bn-aktionen')?.remove();
            const leiste = this._aktionsLeiste(eintrag, true, aenderungen.aktionen);
            if (leiste) toast.karte.querySelector('.Bn-inhalt').append(leiste);
        }
        if (aenderungen.fertig && toast) {
            const dauer = Number.isFinite(aenderungen.dauer) ? aenderungen.dauer : 5000;
            this._ablaufStarten(toast.karte, id, dauer);
            if (aenderungen.ton !== false) this._ton(typeof aenderungen.ton === 'string' ? aenderungen.ton : this.TYPEN[eintrag.typ].ton);
        }

        // Reiner Fortschritt wird nur gedrosselt gespeichert.
        const nurFortschritt = Object.keys(aenderungen).every(k => ['fortschritt', 'fortschrittText', 'aktionen'].includes(k));
        if (!nurFortschritt || performance.now() - (this._letztesSpeichern || 0) > 1000) {
            this._letztesSpeichern = performance.now();
            this._speichern();
            this._glockeAktualisieren();
        }
        return true;
    },

    /** Aus dem Verlauf löschen (und vom Bildschirm, falls sichtbar). */
    loeschen(id) {
        const toast = this.toasts.get(id);
        if (toast) {
            this.toasts.delete(id);
            this._huelleSchliessen(toast.huelle);
        }
        this._ausVerlauf(id);
    },

    ungelesen() {
        return this.verlauf.filter(e => !e.gelesen).length;
    },

    panelOffen() {
        return Boolean(document.querySelector('.Bn-panel.Open'));
    },

    panelUmschalten(offen) {
        const panel = document.querySelector('.Bn-panel');
        if (!panel) return;
        const neu = typeof offen === 'boolean' ? offen : !panel.classList.contains('Open');
        if (neu === panel.classList.contains('Open')) return;
        this._ton(neu ? 'menu-open' : 'menu-close');
        panel.classList.toggle('Open', neu);
        if (neu) {
            this.render({ neuMarkieren: true });
            this._aktivitaeten();
            this._alleGelesen();
        }
    },

    // ------------------------------------------------------------------ Einstellungen (Allgemein → Benachrichtigungen)

    EINSTELLUNG: 'benachrichtigungen',
    SCHALTER: {
        jetztLaeuft: { id: 'Bn-schalter-musik', standard: true },
        zerbrechen: { id: 'Bn-schalter-zerbrechen', standard: false },
        nichtStoeren: { id: 'Bn-schalter-stille', standard: false },
        // Erfolge als Meldung (Standard) oder als Vollbild-Animation (JavaScript/Desktop/Erfolg_animation.js)
        erfolgVollbild: { id: 'Bn-schalter-erfolg', standard: false, texte: ['Meldung', 'Vollbild'] }
    },

    einstellungen() {
        const gespeichert = window.Nutzerspeicher?.getSetting?.(this.EINSTELLUNG, {}) || {};
        const werte = {};
        Object.entries(this.SCHALTER).forEach(([key, info]) => {
            werte[key] = typeof gespeichert[key] === 'boolean' ? gespeichert[key] : info.standard;
        });
        return werte;
    },

    setEinstellung(key, wert) {
        const werte = { ...this.einstellungen(), [key]: Boolean(wert) };
        window.Nutzerspeicher?.setSetting?.(this.EINSTELLUNG, werte);
        this._einstellungenAnwenden();
    },

    _einstellungenAnwenden() {
        const werte = this.einstellungen();
        if (window.Wurfphysik) Wurfphysik.zerbrechlich = werte.zerbrechen;
        document.body?.classList.toggle('bn-nicht-stoeren', werte.nichtStoeren);
        window.dispatchEvent(new CustomEvent('astrie-benachrichtigung-einstellung', { detail: { ...werte } }));
        Object.entries(this.SCHALTER).forEach(([key, info]) => {
            const span = document.getElementById(info.id);
            if (!span) return;
            span.textContent = info.texte ? info.texte[werte[key] ? 1 : 0] : werte[key] ? 'an' : 'aus';
            span.closest('.Placeholder-btn')?.setAttribute('aria-checked', String(werte[key]));
        });
    },

    _einstellungenBinden() {
        const binden = () => {
            Object.entries(this.SCHALTER).forEach(([key, info]) => {
                const knopf = document.getElementById(info.id)?.closest('.Placeholder-btn');
                if (!knopf || knopf.dataset.bnSchalter) return;
                knopf.dataset.bnSchalter = key;
                knopf.setAttribute('role', 'switch');
                knopf.tabIndex = 0;
                const umschalten = () => {
                    this.setEinstellung(key, !this.einstellungen()[key]);
                    this._ton('default-select');
                };
                knopf.addEventListener('click', umschalten);
                knopf.addEventListener('keydown', event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        umschalten();
                    }
                });
            });
            this._einstellungenAnwenden();
        };
        binden();
        document.addEventListener('settings-template-ready', binden);
    },

    // ------------------------------------------------------------------ Jetzt läuft

    _jetztLaeuftBinden() {
        let letzterTrack = null;
        document.addEventListener('play', event => {
            if (!event.target?.matches?.('[data-music-player]')) return;
            const player = window.Mediaplayer;
            const track = player?.tracks?.[player.currentIndex];
            if (!track || track.id === letzterTrack) return;
            letzterTrack = track.id;
            if (!this.einstellungen().jetztLaeuft) return;
            // Wer den Mediaplayer offen hat, sieht den Titel schon.
            const musik = window.WindowManager?.windows?.musik;
            if (document.querySelector('.Mediaplayer-placeholder.Open') || musik && !musik.minimized) return;
            this.jetztLaeuft(track);
        }, true);
    },

    /** „Jetzt läuft“-Meldung mit Cover (bei osu!-Beatmaps das Hintergrundbild der Map). */
    jetztLaeuft(track) {
        const player = window.Mediaplayer;
        const osu = track.type === 'osu';
        const cover = player?.coverArtUrl || '';
        const teile = [track.artist || 'Unbekannt'];
        if (osu && track.beatmap?.difficultyName) teile.push(`[${track.beatmap.difficultyName}]`);
        if (osu && track.beatmap?.creator) teile.push(`Map von ${track.beatmap.creator}`);
        return this.zeigen({
            id: 'jetzt-laeuft',
            typ: 'musik',
            titel: track.title || 'Unbekannter Titel',
            text: teile.join(' · '),
            quelle: osu ? 'Jetzt läuft · osu! Beatmap' : 'Jetzt läuft',
            icon: cover,
            cover: Boolean(cover),
            verlauf: false,
            ton: false,
            dauer: 6000,
            aktionen: player ? [
                { text: 'Pause', run: () => { if (!player.audio.paused) player.togglePlayback(); } },
                { text: 'Nächster', primaer: true, run: () => player.step(1) }
            ] : null
        });
    },

    // ------------------------------------------------------------------ Meldungen (Toasts)

    _toast(eintrag, { dauer, aktionen, imVerlauf }) {
        const vorher = this.toasts.get(eintrag.id);
        if (vorher) {
            this.toasts.delete(eintrag.id);
            vorher.huelle.remove();
        }

        const huelle = document.createElement('div');
        huelle.className = 'Bn-toast';
        huelle.append(this._hinweis('rechts', imVerlauf ? 'Verlauf' : 'Schließen', 'verlauf'), this._hinweis('links', 'Loslassen', 'werfen'));

        const karte = this._karte(eintrag, { toast: true, aktionen });
        karte.setAttribute('role', eintrag.typ === 'fehler' ? 'alert' : 'status');
        karte.tabIndex = 0;
        huelle.append(karte);

        this._ablaufStarten(karte, eintrag.id, dauer);

        this.toasts.set(eintrag.id, { huelle, karte, eintrag });
        this._stapel().prepend(huelle);

        this._wischen(karte, huelle, {
            rechts: true,
            beiRechts: tempo => this._inVerlauf(eintrag.id, { tempo }),
            beiLos: (rect, zeiger, wurf) => this._losreissen(eintrag.id, rect, zeiger, wurf)
        });
        karte.addEventListener('keydown', event => {
            if (event.target !== karte) return;
            if (event.key === 'ArrowRight') {
                event.preventDefault();
                this._inVerlauf(eintrag.id, { tempo: 1400 });
            } else if (['ArrowLeft', 'Delete', 'Backspace'].includes(event.key)) {
                event.preventDefault();
                this._losreissen(eintrag.id, karte.getBoundingClientRect(), null, { vx: -700, vy: -900 });
            }
        });

        // Zu viele auf einmal: die älteste wandert still in den Verlauf.
        const sichtbar = [...this.toasts.keys()];
        sichtbar.slice(0, Math.max(0, sichtbar.length - this.MAX_SICHTBAR)).forEach(id => this._inVerlauf(id, { auto: true }));
    },

    _ablaufStarten(karte, id, dauer) {
        karte.querySelector('.Bn-ablauf')?.remove();
        if (!(dauer > 0)) return;
        const ablauf = document.createElement('div');
        ablauf.className = 'Bn-ablauf';
        const balken = document.createElement('span');
        balken.style.animationDuration = `${dauer}ms`;
        balken.addEventListener('animationend', () => this._inVerlauf(id, { auto: true }));
        ablauf.append(balken);
        karte.append(ablauf);
    },

    _hinweis(seite, text, icon) {
        const hinweis = document.createElement('div');
        hinweis.className = `Bn-hinweis Bn-hinweis-${seite}`;
        hinweis.setAttribute('aria-hidden', 'true');
        hinweis.append(this._svg(icon));
        const label = document.createElement('span');
        label.textContent = text;
        hinweis.append(label);
        return hinweis;
    },

    /** Nach rechts geschoben oder abgelaufen: vom Bildschirm, bleibt im Verlauf. */
    _inVerlauf(id, { auto = false, tempo = 0 } = {}) {
        const toast = this.toasts.get(id);
        if (!toast) return;
        this.toasts.delete(id);
        const { huelle, karte } = toast;
        huelle.classList.add('is-raus');
        if (!auto) this._melden('verlauf');

        const reduziert = window.Wurfphysik?.reduziert?.() ?? false;
        const jetzt = new DOMMatrixReadOnly(getComputedStyle(karte).transform).m41 || 0;
        const ziel = window.innerWidth; // ganz aus dem Bild
        const dauer = reduziert ? 160 : auto ? 380 : Math.max(180, Math.min(420, (ziel - jetzt) / Math.max(1, tempo) * 1000));
        karte.style.transition = `transform ${dauer}ms cubic-bezier(.4, 0, .9, .5), opacity ${dauer}ms ease-in`;
        karte.style.transform = reduziert ? 'none' : `translateX(${ziel}px)`;
        karte.style.opacity = '0';
        window.setTimeout(() => this._huelleSchliessen(huelle), dauer * 0.6);
        if (!auto) this._ton('default-select');
        this._glockePuls();
    },

    /** Nach links gezogen: Die Karte reißt sich los und gehört der Physik. */
    _losreissen(id, rect, zeiger, wurf = {}) {
        const toast = this.toasts.get(id);
        if (!toast) return;
        this.toasts.delete(id);
        this._werfen(toast.karte, toast.huelle, rect, zeiger, wurf);
        this._ausVerlauf(id);
        this._melden('weggeworfen', { alterMs: Date.now() - (Date.parse(toast.eintrag.zeit) || Date.now()) });
    },

    _werfen(karte, huelle, rect, zeiger, wurf = {}) {
        // Höhe der Hülle festhalten, bevor die Karte herausgehoben wird – sonst springt die Liste.
        huelle.style.height = `${huelle.offsetHeight}px`;
        karte.style.transition = 'none';
        karte.style.transform = '';
        karte.style.opacity = '';
        karte.classList.remove('is-ziehen');
        huelle.classList.add('is-leer');
        this._ton('notification-cancel');
        window.Wurfphysik?.loslassen(karte, {
            rect,
            zeiger,
            griffX: wurf.griffX,
            griffY: wurf.griffY,
            vx: wurf.vx || 0,
            vy: wurf.vy || 0
        }) ?? karte.remove();
        this._huelleSchliessen(huelle);
    },

    /**
     * Lücke schließen, ohne die Höhe zu animieren (das hieß: Layout für den ganzen Stapel in jedem Frame).
     * Die Hülle verlässt sofort den Fluss (absolut an ihrer Stelle, ihre Karte fliegt dort zu Ende),
     * und die Meldungen darunter gleiten per `translate` nach oben (FLIP) – das macht der Compositor allein.
     */
    _huelleSchliessen(huelle) {
        if (!huelle?.isConnected || huelle.dataset.zu) return;
        huelle.dataset.zu = '1';
        const liste = huelle.parentElement;
        const folgende = [];
        for (let el = huelle.nextElementSibling; el; el = el.nextElementSibling) folgende.push(el);
        const vorher = folgende.map(el => el.getBoundingClientRect().top);
        const { offsetTop: top, offsetLeft: left, offsetWidth: breite, offsetHeight: hoehe } = huelle;
        Object.assign(huelle.style, { position: 'absolute', top: `${top}px`, left: `${left}px`, width: `${breite}px`, height: `${hoehe}px`, margin: '0', pointerEvents: 'none' });
        const reduziert = window.Wurfphysik?.reduziert?.() ?? false;
        if (!reduziert) {
            const nachher = folgende.map(el => el.getBoundingClientRect().top); // ein einziges Layout
            const bewegt = [];
            folgende.forEach((el, i) => {
                const abstand = vorher[i] - nachher[i];
                if (Math.abs(abstand) < 0.5) return;
                el.style.transition = 'none';
                el.style.translate = `0 ${abstand}px`;
                bewegt.push(el);
            });
            if (bewegt.length) {
                requestAnimationFrame(() => requestAnimationFrame(() => bewegt.forEach(el => {
                    el.style.transition = 'translate .28s cubic-bezier(.3, 0, .2, 1)';
                    el.style.translate = '';
                })));
                window.setTimeout(() => bewegt.forEach(el => { if (!el.style.translate) el.style.transition = ''; }), 400);
            }
        }
        window.setTimeout(() => {
            huelle.remove();
            if (liste?.matches('[data-notification-list] .Bn-gruppe-liste') && !liste.children.length) this.render();
        }, huelle.classList.contains('is-leer') ? 0 : 320);
    },

    _stapel() {
        let stapel = document.querySelector('.Bn-stapel');
        if (!stapel) {
            stapel = document.createElement('section');
            stapel.className = 'Bn-stapel';
            stapel.setAttribute('aria-label', 'Neue Benachrichtigungen');
            stapel.setAttribute('aria-live', 'polite');
            document.body.append(stapel);
        }
        return stapel;
    },

    // ------------------------------------------------------------------ Wischen

    /**
     * Zieh-Geste für eine Karte. Rechts: optional (Verlauf), sonst federt sie zurück.
     * Links: ab SCHWELLE_LOS reißt sich die Karte los und hängt direkt an der Hand.
     */
    _wischen(karte, huelle, optionen) {
        karte.addEventListener('pointerdown', start => {
            if (start.button !== 0 || start.target.closest('button, a, input')) return;
            const x0 = start.clientX;
            const y0 = start.clientY;
            const proben = [{ t: performance.now(), x: x0, y: y0 }];
            let aktiv = false;
            let fertig = false;
            let dx = 0;
            let dy = 0;

            const tempo = () => {
                const a = proben[0];
                const b = proben[proben.length - 1];
                if (proben.length < 2 || performance.now() - b.t > 70) return [0, 0];
                const dt = Math.max(16, b.t - a.t) / 1000;
                return [(b.x - a.x) / dt, (b.y - a.y) / dt];
            };
            const aufraeumen = () => {
                fertig = true;
                window.removeEventListener('pointermove', bewegen);
                window.removeEventListener('pointerup', ende);
                window.removeEventListener('pointercancel', abbruch);
                huelle.classList.remove('is-ziehen');
                karte.classList.remove('is-ziehen');
                huelle.style.removeProperty('--bn-zug');
                delete huelle.dataset.richtung;
            };
            const zurueck = () => {
                karte.style.transition = 'transform .42s cubic-bezier(.25, 1.5, .45, 1), opacity .2s';
                karte.style.transform = '';
                karte.style.opacity = '';
            };
            const los = (event, wurf) => {
                const rect = karte.getBoundingClientRect();
                aufraeumen();
                if (event) {
                    wurf.griffX = event.clientX - (rect.left + rect.width / 2);
                    wurf.griffY = event.clientY - (rect.top + rect.height / 2);
                }
                optionen.beiLos(rect, event, wurf);
            };

            const bewegen = event => {
                if (event.pointerId !== start.pointerId || fertig) return;
                dx = event.clientX - x0;
                dy = event.clientY - y0;
                proben.push({ t: performance.now(), x: event.clientX, y: event.clientY });
                while (proben.length > 2 && proben[proben.length - 1].t - proben[0].t > 90) proben.shift();

                if (!aktiv) {
                    if (Math.hypot(dx, dy) < 7) return;
                    // Senkrecht = scrollen (im Verlauf), nicht wischen.
                    if (Math.abs(dy) > Math.abs(dx)) {
                        aufraeumen();
                        return;
                    }
                    aktiv = true;
                    try { karte.setPointerCapture(start.pointerId); } catch { /* synthetische Zeiger */ }
                    karte.classList.add('is-ziehen');
                    huelle.classList.add('is-ziehen');
                    karte.style.transition = 'none';
                }

                if (dx < -this.SCHWELLE_LOS) {
                    los(event, { zeiger: true });
                    return;
                }
                const x = dx > 0 && !optionen.rechts ? Math.sqrt(dx) * 4 : dx;
                // Nach links lockert sich die Karte schon: Sie folgt auch ein wenig nach oben/unten.
                const y = dx < 0 ? dy * Math.min(1, -dx / this.SCHWELLE_LOS) * 0.45 : 0;
                karte.style.transform = `translate(${x}px, ${y}px)`;
                huelle.dataset.richtung = dx >= 0 ? 'rechts' : 'links';
                const schwelle = dx >= 0 ? this.SCHWELLE_VERLAUF : this.SCHWELLE_LOS;
                huelle.style.setProperty('--bn-zug', Math.min(1, Math.abs(x) / schwelle).toFixed(3));
            };

            const ende = event => {
                if (event.pointerId !== start.pointerId || fertig) return;
                if (!aktiv) {
                    aufraeumen();
                    return;
                }
                const [vx, vy] = tempo();
                karte.dataset.gezogen = '1';
                window.setTimeout(() => delete karte.dataset.gezogen, 0);
                if (optionen.rechts && (dx > this.SCHWELLE_VERLAUF || (vx > 800 && dx > 28))) {
                    aufraeumen();
                    optionen.beiRechts(Math.max(vx, 900));
                } else if (dx < -28 && vx < -700) {
                    // Schnell nach links geschnippt: mit Schwung wegwerfen.
                    los(null, { vx, vy });
                } else {
                    aufraeumen();
                    zurueck();
                }
            };
            const abbruch = event => {
                if (event.pointerId !== start.pointerId || fertig) return;
                aufraeumen();
                zurueck();
            };

            window.addEventListener('pointermove', bewegen);
            window.addEventListener('pointerup', ende);
            window.addEventListener('pointercancel', abbruch);
        });

        karte.addEventListener('click', event => {
            if (karte.dataset.gezogen) {
                event.preventDefault();
                event.stopPropagation();
            }
        }, true);
    },

    // ------------------------------------------------------------------ Karte (Meldung & Verlauf)

    _karte(eintrag, { toast = false, aktionen = null, neu = false } = {}) {
        const karte = document.createElement('article');
        karte.className = `Bn-karte ${toast ? 'Bn-karte-toast' : 'Bn-karte-verlauf'}`;
        karte.dataset.typ = eintrag.typ;
        karte.dataset.id = eintrag.id;
        if (neu) karte.classList.add('is-neu');
        if (eintrag.cover && eintrag.icon) {
            karte.classList.add('has-cover');
            karte.style.setProperty('--bn-cover', `url("${eintrag.icon.replace(/["\\]/g, '')}")`);
        }

        const symbol = document.createElement('div');
        symbol.className = 'Bn-symbol';
        symbol.append(this._symbolInhalt(eintrag));

        const inhalt = document.createElement('div');
        inhalt.className = 'Bn-inhalt';
        const kopf = document.createElement('div');
        kopf.className = 'Bn-kopf';
        const quelle = document.createElement('span');
        quelle.className = 'Bn-quelle';
        quelle.textContent = eintrag.quelle;
        const zeit = document.createElement('time');
        zeit.className = 'Bn-zeit';
        zeit.dateTime = eintrag.zeit;
        zeit.dataset.bnZeit = eintrag.zeit;
        zeit.textContent = this._relativ(eintrag.zeit);
        zeit.title = this._absolut(eintrag.zeit);
        if (eintrag.typ === 'musik') {
            const balken = document.createElement('span');
            balken.className = 'Bn-equalizer';
            balken.setAttribute('aria-hidden', 'true');
            balken.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
            kopf.append(balken);
        }
        kopf.append(quelle, zeit);

        const titel = document.createElement('p');
        titel.className = 'Bn-titel';
        titel.textContent = eintrag.titel;
        inhalt.append(kopf, titel);
        if (eintrag.text) {
            const text = document.createElement('p');
            text.className = 'Bn-text';
            text.textContent = eintrag.text;
            inhalt.append(text);
        }

        const fortschritt = document.createElement('div');
        fortschritt.className = 'Bn-fortschritt';
        fortschritt.setAttribute('role', 'progressbar');
        fortschritt.setAttribute('aria-valuemin', '0');
        fortschritt.setAttribute('aria-valuemax', '100');
        const balken = document.createElement('div');
        balken.className = 'Bn-fortschritt-balken';
        balken.append(document.createElement('span'));
        const prozent = document.createElement('span');
        prozent.className = 'Bn-fortschritt-text';
        fortschritt.append(balken, prozent);
        inhalt.append(fortschritt);

        const leiste = this._aktionsLeiste(eintrag, toast, aktionen);
        if (leiste) inhalt.append(leiste);

        const zu = document.createElement('button');
        zu.type = 'button';
        zu.className = 'Bn-zu';
        zu.textContent = '×';
        if (toast) {
            zu.setAttribute('aria-label', 'In den Verlauf legen');
            zu.title = 'In den Verlauf (oder nach rechts schieben)';
            zu.addEventListener('click', event => {
                event.stopPropagation();
                this._inVerlauf(eintrag.id, { tempo: 1600 });
            });
        } else {
            zu.setAttribute('aria-label', 'Aus dem Verlauf wegwerfen');
            zu.title = 'Wegwerfen (oder nach links ziehen)';
        }

        karte.append(symbol, inhalt, zu);
        this._karteAktualisieren(karte, eintrag);

        if (eintrag.url) {
            karte.classList.add('is-link');
            karte.addEventListener('click', event => {
                if (event.target.closest('button, a') || karte.closest('.Bn-physik')) return;
                window.open(eintrag.url, '_blank', 'noopener,noreferrer');
            });
        }
        return karte;
    },

    /** Titel, Text, Typ und Fortschritt einer bestehenden Karte auf den Stand des Eintrags bringen. */
    _karteAktualisieren(karte, eintrag) {
        if (karte.dataset.typ !== eintrag.typ) {
            karte.dataset.typ = eintrag.typ;
            const symbol = karte.querySelector('.Bn-symbol');
            if (symbol && !eintrag.icon) symbol.replaceChildren(this._svg(eintrag.typ));
        }
        const titel = karte.querySelector('.Bn-titel');
        if (titel && titel.textContent !== eintrag.titel) titel.textContent = eintrag.titel;
        let text = karte.querySelector('.Bn-text');
        if (eintrag.text && !text) {
            text = document.createElement('p');
            text.className = 'Bn-text';
            titel.after(text);
        }
        if (text) {
            text.textContent = eintrag.text;
            text.hidden = !eintrag.text;
        }

        const block = karte.querySelector('.Bn-fortschritt');
        if (!block) return;
        const wert = eintrag.fortschritt;
        block.hidden = wert === null;
        if (wert === null) return;
        const unbestimmt = wert === 'unbestimmt';
        block.classList.toggle('is-unbestimmt', unbestimmt);
        block.classList.toggle('is-fertig', wert === 1);
        block.style.setProperty('--bn-wert', unbestimmt ? '0.35' : String(wert));
        if (unbestimmt) block.removeAttribute('aria-valuenow');
        else block.setAttribute('aria-valuenow', String(Math.round(wert * 100)));
        const beschriftung = eintrag.fortschrittText || (unbestimmt ? '' : `${Math.round(wert * 100)} %`);
        block.querySelector('.Bn-fortschritt-text').textContent = beschriftung;
        block.setAttribute('aria-valuetext', beschriftung || 'läuft');
    },

    _aktionsLeiste(eintrag, toast, aktionen) {
        const knoepfe = this._aktionen(eintrag, toast, aktionen);
        if (!knoepfe.length) return null;
        const leiste = document.createElement('div');
        leiste.className = 'Bn-aktionen';
        knoepfe.forEach(aktion => {
            const knopf = document.createElement('button');
            knopf.type = 'button';
            knopf.className = aktion.primaer ? 'Bn-aktion is-primaer' : 'Bn-aktion';
            knopf.textContent = aktion.text;
            knopf.addEventListener('click', event => {
                event.stopPropagation();
                try {
                    aktion.run?.(eintrag);
                } catch (fehler) {
                    console.warn('[Benachrichtigungen] Aktion fehlgeschlagen', fehler);
                }
                if (toast && aktion.schliessen !== false) this._inVerlauf(eintrag.id, { auto: true });
            });
            leiste.append(knopf);
        });
        return leiste;
    },

    _aktionen(eintrag, toast, eigene) {
        const liste = [];
        if (eintrag.art === 'release') {
            liste.push({ text: 'Herunterladen', primaer: true, run: () => ReleaseNotifications.downloadRelease({ ...eintrag.daten, url: eintrag.url }) });
            if (toast) liste.push({ text: 'Später', run: () => {} });
        }
        if (toast && Array.isArray(eigene)) {
            eigene.slice(0, 3).forEach(aktion => {
                if (aktion && typeof aktion.text === 'string') {
                    liste.push({ text: aktion.text.slice(0, 40), primaer: Boolean(aktion.primaer), run: aktion.run, schliessen: aktion.schliessen });
                }
            });
        }
        return liste;
    },

    /** Icon der Meldung. Eigene SVG-Icons (z. B. die weißen Material Symbols aus Res/Bild/Icon) werden als
     *  Maske gezeichnet und nehmen so die Tonfarbe der Meldung an – wie die eingebauten Typ-Icons (Material You).
     *  Fotos und Cover bleiben Bilder. */
    _symbolInhalt(eintrag) {
        if (!eintrag.icon) return this._svg(eintrag.typ);
        let eigen = false;
        try { eigen = new URL(eintrag.icon, location.href).origin === location.origin; } catch { /* data: o. Ä. */ }
        // nur einfarbige Material Symbols (…_24dp_FFFFFF_FILL1…), bunte SVGs wie file_osu behalten ihre Zeichnung
        if (!eintrag.cover && eigen && /_\d+dp_[0-9a-f]{6}_fill\d[^/]*\.svg(?:[?#].*)?$/i.test(eintrag.icon)) {
            const maske = document.createElement('span');
            maske.className = 'Bn-maske';
            maske.setAttribute('aria-hidden', 'true');
            maske.style.setProperty('--bn-maske', `url("${eintrag.icon.replace(/["\\]/g, '')}")`);
            return maske;
        }
        const bild = document.createElement('img');
        bild.src = eintrag.icon;
        bild.alt = '';
        bild.draggable = false;
        return bild;
    },

    _svg(name) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        const pfad = document.createElementNS(ns, 'path');
        pfad.setAttribute('d', BN_ICONS[name] || BN_ICONS.info);
        pfad.setAttribute('fill', 'currentColor');
        svg.append(pfad);
        return svg;
    },

    // ------------------------------------------------------------------ Verlauf (Panel)

    _panelBinden() {
        const binden = () => {
            const panel = document.querySelector('.Bn-panel');
            if (this.panelGebunden || !panel) return;
            this.panelGebunden = true;

            panel.querySelector('[data-notification-clear]')?.addEventListener('click', () => this._alleWegwerfen());
            // Falls das Panel auf anderem Weg aufgeht (nicht über panelUmschalten): aufgeschobene Liste nachholen.
            new MutationObserver(() => {
                // Expressive: Solange die Liste offen ist, liegen keine Karten darüber (Expressive_system.css)
                document.body.classList.toggle('bn-offen', panel.classList.contains('Open'));
                if (this._listeVeraltet && panel.classList.contains('Open')) this.render();
            }).observe(panel, { attributes: true, attributeFilter: ['class'] });
            panel.addEventListener('keydown', event => {
                if (event.key === 'Escape') this.panelUmschalten(false);
            });
            this.render();
            this._aktivitaeten();
            this.aktivTimer = window.setInterval(() => {
                if (!this.panelOffen()) return;
                this._aktivitaeten();
                this._zeitenAktualisieren();
            }, 1000);
        };
        binden();
        document.addEventListener('notifications-template-ready', binden, { once: true });
    },

    render({ neuMarkieren = false } = {}) {
        this._glockeAktualisieren();
        const liste = document.querySelector('[data-notification-list]');
        const zaehler = document.querySelector('[data-notification-count]');
        const leeren = document.querySelector('[data-notification-clear]');
        if (zaehler) zaehler.textContent = String(this.verlauf.length);
        if (leeren) leeren.disabled = !this.verlauf.length;
        if (!liste) return;
        // Panel zu: Die Liste (bis zu 60 Karten) nicht bei jeder neuen Meldung neu bauen – das kostete
        // 15–95 ms genau in dem Moment, in dem der Toast hereingleitet. Gebaut wird beim Öffnen.
        if (!this.panelOffen() && liste.childElementCount) {
            this._listeVeraltet = true;
            return;
        }
        this._listeVeraltet = false;

        // Was gerade noch als „neu“ markiert ist, bleibt es bis zum Schließen des Panels.
        const neuVorher = new Set([...liste.querySelectorAll('.Bn-karte.is-neu')].map(k => k.dataset.id));
        liste.replaceChildren();

        if (!this.verlauf.length) {
            const leer = document.createElement('div');
            leer.className = 'Bn-leer';
            const gesicht = document.createElement('p');
            gesicht.className = 'Bn-leer-gesicht';
            gesicht.textContent = 'Ganz leise sein...(╭ರ_•́)';
            const tipp = document.createElement('p');
            tipp.textContent = 'Meldungen, die du nach rechts schiebst, warten hier auf dich.';
            leer.append(gesicht, tipp);
            liste.append(leer);
            return;
        }

        const gruppen = new Map();
        this.verlauf.forEach(eintrag => {
            const name = this._tagName(eintrag.zeit);
            if (!gruppen.has(name)) gruppen.set(name, []);
            gruppen.get(name).push(eintrag);
        });

        gruppen.forEach((eintraege, name) => {
            const gruppe = document.createElement('section');
            gruppe.className = 'Bn-gruppe';
            const titel = document.createElement('h3');
            titel.className = 'Bn-gruppe-titel';
            titel.textContent = name;
            const ul = document.createElement('div');
            ul.className = 'Bn-gruppe-liste';
            eintraege.forEach(eintrag => {
                const neu = (neuMarkieren && !eintrag.gelesen) || neuVorher.has(eintrag.id);
                ul.append(this._verlaufEintrag(eintrag, neu));
            });
            gruppe.append(titel, ul);
            liste.append(gruppe);
        });
    },

    _verlaufEintrag(eintrag, neu) {
        const huelle = document.createElement('div');
        huelle.className = 'Bn-eintrag';
        huelle.append(this._hinweis('links', 'Loslassen', 'werfen'));
        const karte = this._karte(eintrag, { neu });
        karte.tabIndex = 0;
        karte.setAttribute('aria-label', `${eintrag.titel}. ${eintrag.text}`.trim());
        huelle.append(karte);

        const wegwerfen = (rect, zeiger, wurf) => {
            this._werfen(karte, huelle, rect, zeiger, wurf);
            this._ausVerlauf(eintrag.id, { ohneRender: true });
            this._melden('weggeworfen', { alterMs: Infinity });
        };
        this._wischen(karte, huelle, { rechts: false, beiLos: wegwerfen });
        karte.querySelector('.Bn-zu').addEventListener('click', event => {
            event.stopPropagation();
            wegwerfen(karte.getBoundingClientRect(), null, { vx: -250 - Math.random() * 350, vy: -700 - Math.random() * 300 });
        });
        karte.addEventListener('keydown', event => {
            if (event.target !== karte) return;
            if (['ArrowLeft', 'Delete', 'Backspace'].includes(event.key)) {
                event.preventDefault();
                const naechste = huelle.nextElementSibling?.querySelector('.Bn-karte') || huelle.previousElementSibling?.querySelector('.Bn-karte');
                wegwerfen(karte.getBoundingClientRect(), null, { vx: -600, vy: -800 });
                naechste?.focus();
            }
        });
        return huelle;
    },

    /** Alle sichtbaren Einträge purzeln nacheinander aus dem Panel. */
    _alleWegwerfen() {
        if (!this.verlauf.length) return;
        const karten = [...document.querySelectorAll('[data-notification-list] .Bn-eintrag')]
            .filter(h => {
                const r = h.getBoundingClientRect();
                return r.bottom > 0 && r.top < window.innerHeight && r.height > 0;
            })
            .slice(0, 10);
        this._melden('putz', { anzahl: this.verlauf.length });
        this.verlauf = [];
        this._speichern();
        this._glockeAktualisieren();

        if (!karten.length || (window.Wurfphysik?.reduziert?.() ?? true)) {
            this.render();
            return;
        }
        karten.forEach((huelle, index) => {
            window.setTimeout(() => {
                const karte = huelle.querySelector('.Bn-karte');
                if (!karte?.isConnected) return;
                this._werfen(karte, huelle, karte.getBoundingClientRect(), null, {
                    vx: (Math.random() - 0.35) * 900,
                    vy: -500 - Math.random() * 700
                });
            }, index * 70);
        });
        window.setTimeout(() => this.render(), karten.length * 70 + 420);
    },

    _ausVerlauf(id, { ohneRender = false } = {}) {
        const vorher = this.verlauf.length;
        this.verlauf = this.verlauf.filter(e => e.id !== id);
        if (this.verlauf.length === vorher) return;
        this._speichern();
        if (ohneRender) {
            this._glockeAktualisieren();
            const zaehler = document.querySelector('[data-notification-count]');
            if (zaehler) zaehler.textContent = String(this.verlauf.length);
        } else {
            this.render();
        }
    },

    _alleGelesen() {
        if (!this.ungelesen()) return;
        this.verlauf.forEach(e => { e.gelesen = true; });
        this._speichern();
        this._glockeAktualisieren();
    },

    _zeitenAktualisieren() {
        document.querySelectorAll('[data-bn-zeit]').forEach(zeit => {
            const text = this._relativ(zeit.dataset.bnZeit);
            if (zeit.textContent !== text) zeit.textContent = text;
        });
    },

    // ------------------------------------------------------------------ Glocke in der Topbar

    _glocke() {
        return document.querySelector('[data-bn-glocke]');
    },

    _glockeAktualisieren() {
        const glocke = this._glocke();
        if (!glocke) return;
        if (!glocke.dataset.bnTasten) {
            glocke.dataset.bnTasten = '1';
            glocke.addEventListener('keydown', event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                glocke.click();
            });
        }
        let zahl = glocke.querySelector('.Bn-glocke-zahl');
        if (!zahl) {
            zahl = document.createElement('span');
            zahl.className = 'Bn-glocke-zahl';
            glocke.append(zahl);
        }
        const anzahl = this.ungelesen();
        zahl.textContent = anzahl > 9 ? '9+' : String(anzahl);
        zahl.hidden = anzahl === 0;
        glocke.setAttribute('aria-label', anzahl ? `Benachrichtigungen, ${anzahl} ungelesen` : 'Benachrichtigungen');
    },

    _glockePuls() {
        const glocke = this._glocke();
        if (!glocke || (window.Wurfphysik?.reduziert?.() ?? false)) return;
        glocke.classList.remove('is-puls');
        void glocke.offsetWidth;
        glocke.classList.add('is-puls');
        window.setTimeout(() => glocke.classList.remove('is-puls'), 700);
    },

    // ------------------------------------------------------------------ Gerade aktiv

    _aktivitaeten() {
        const liste = document.querySelector('[data-activity-list]');
        const zaehler = document.querySelector('[data-activity-count]');
        if (!liste) return;

        const aktiv = [];
        const player = document.querySelector('[data-music-player]');
        if (player && !player.paused && !player.ended) {
            const titel = document.querySelector('.Mediaplayer-title')?.textContent?.trim();
            const kuenstler = document.getElementById('Mediaplayer-arthur-id')?.textContent?.trim();
            if (titel) {
                aktiv.push({
                    id: 'now-playing',
                    titel: 'Wird gerade abgespielt',
                    text: [titel, kuenstler].filter(Boolean).join(' · '),
                    icon: window.Mediaplayer?.coverArtUrl || '/Res/Bild/Icon/Topbar/music_note_2_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
                    cover: Boolean(window.Mediaplayer?.coverArtUrl)
                });
            }
        }

        const konto = window.Nutzerspeicher?.getAktivesKonto?.();
        if (konto) {
            aktiv.push({
                id: 'active-account',
                titel: 'Aktives Konto',
                text: `„${konto.username || 'Gast!'}“ ist für diese Sitzung angemeldet.`,
                icon: '/Res/Bild/Icon/Topbar/person_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'
            });
        }

        const mods = window.AstrieMods?.mods;
        if (mods?.size) {
            const laufend = [...mods.values()].filter(e => e.zustand === 'laeuft').length;
            if (laufend) {
                aktiv.push({
                    id: 'mods',
                    titel: laufend === 1 ? '1 Mod läuft' : `${laufend} Mods laufen`,
                    text: 'Verwalten im Mod Loader.',
                    icon: '/Res/Bild/Icon/Topbar/handyman_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'
                });
            }
        }

        const einstellungen = window.Nutzerspeicher?.laden?.();
        if (einstellungen?.materialYouEnabled) {
            const hintergrund = window.Nutzerspeicher?.hintergrundLaden?.();
            const live = hintergrund && ['video', 'live'].includes(hintergrund.type) && einstellungen.materialYouLiveEnabled;
            aktiv.push({
                id: 'material-you-sync',
                titel: 'Material You',
                text: live ? 'Farben folgen laufend dem Live-Hintergrund.' : 'Farben passen zum Hintergrund.',
                icon: '/Res/Bild/Icon/EInstellungen/Hintergrund formaten/image_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'
            });
        }

        if (zaehler) zaehler.textContent = String(aktiv.length);
        const signatur = JSON.stringify(aktiv);
        if (signatur === this.aktivSignatur && liste.childElementCount) return;
        this.aktivSignatur = signatur;
        liste.replaceChildren();
        liste.closest('.Bn-bereich')?.toggleAttribute('hidden', !aktiv.length);

        aktiv.forEach(eintrag => {
            const zeile = document.createElement('div');
            zeile.className = 'Bn-aktiv-eintrag';
            zeile.dataset.activityId = eintrag.id;
            const bild = document.createElement('img');
            bild.src = eintrag.icon;
            bild.alt = '';
            if (eintrag.cover) bild.className = 'is-cover';
            const text = document.createElement('div');
            text.className = 'Bn-aktiv-text';
            const titel = document.createElement('p');
            titel.className = 'Bn-aktiv-titel';
            titel.textContent = eintrag.titel;
            const detail = document.createElement('p');
            detail.className = 'Bn-aktiv-detail';
            detail.textContent = eintrag.text;
            text.append(titel, detail);
            zeile.append(bild, text);
            liste.append(zeile);
        });
    },

    // ------------------------------------------------------------------ Speicher

    _lesen() {
        const pruefen = e => ({
            id: e.id,
            titel: this._text(e.titel, 120) || 'Benachrichtigung',
            text: this._text(e.text, 600),
            typ: this._typ(e.typ),
            quelle: this._text(e.quelle, 60) || 'AstrieOS',
            icon: this._bildUrl(e.icon),
            url: this._externeUrl(e.url),
            art: this._text(e.art, 30),
            daten: this._datenSicher(e.daten),
            // Ein Fortschritt, der beim Neuladen noch lief, wird nie mehr fertig.
            fortschritt: e.fortschritt === 1 ? 1 : null,
            fortschrittText: e.fortschritt === 1 ? this._text(e.fortschrittText, 60) : '',
            zeit: Number.isNaN(Date.parse(e.zeit)) ? new Date().toISOString() : e.zeit,
            gelesen: Boolean(e.gelesen)
        });
        try {
            const gespeichert = JSON.parse(localStorage.getItem(this.SPEICHER));
            if (Array.isArray(gespeichert)) {
                return gespeichert.filter(e => e && typeof e.id === 'string').map(pruefen).slice(0, this.MAX_VERLAUF);
            }
            // Einmalig die Release-Meldungen des alten Systems übernehmen.
            const alt = JSON.parse(localStorage.getItem(this.ALT_SPEICHER));
            if (!Array.isArray(alt)) return [];
            const uebernommen = alt.filter(e => e && typeof e.id === 'string').map(e => pruefen({
                id: e.id,
                titel: e.title,
                text: e.detail,
                typ: 'update',
                art: 'release',
                url: e.url,
                daten: { downloadUrl: this._externeUrl(e.downloadUrl), isFictional: Boolean(e.isFictional) },
                zeit: e.createdAt,
                gelesen: true
            }));
            this.verlauf = uebernommen;
            this._speichern();
            localStorage.removeItem(this.ALT_SPEICHER);
            return uebernommen;
        } catch {
            return [];
        }
    },

    _speichern() {
        try {
            localStorage.setItem(this.SPEICHER, JSON.stringify(this.verlauf));
        } catch { /* Speicher voll oder gesperrt – der Verlauf gilt dann nur für diese Sitzung. */ }
    },

    // ------------------------------------------------------------------ Hilfen

    _typ(typ) {
        const name = this.TYP_ALIAS[typ] || typ;
        return this.TYPEN[name] ? name : 'info';
    },

    _text(wert, max) {
        if (wert === undefined || wert === null) return '';
        return String(wert).replace(/\s+/g, ' ').trim().slice(0, max);
    },

    _fortschritt(wert) {
        if (wert === 'unbestimmt') return wert;
        if (typeof wert !== 'number' || Number.isNaN(wert)) return null;
        return Math.max(0, Math.min(1, wert));
    },

    _datenSicher(daten) {
        if (!daten || typeof daten !== 'object') return null;
        try {
            const json = JSON.stringify(daten);
            return json.length <= 4000 ? JSON.parse(json) : null;
        } catch {
            return null;
        }
    },

    _bildUrl(wert) {
        if (typeof wert !== 'string' || !wert) return '';
        try {
            const url = new URL(wert, window.location.href);
            if (url.origin === window.location.origin || url.protocol === 'https:' || url.protocol === 'data:') return url.href;
        } catch { /* ungültig */ }
        return '';
    },

    _externeUrl(wert) {
        if (typeof wert !== 'string' || !wert) return '';
        try {
            const url = new URL(wert, window.location.href);
            return url.protocol === 'https:' ? url.href : '';
        } catch {
            return '';
        }
    },

    _relativ(iso) {
        const zeit = Date.parse(iso);
        if (Number.isNaN(zeit)) return '';
        const sekunden = Math.round((Date.now() - zeit) / 1000);
        if (sekunden < 45) return 'jetzt';
        const minuten = Math.round(sekunden / 60);
        if (minuten < 60) return `vor ${minuten} Min.`;
        const stunden = Math.round(minuten / 60);
        if (stunden < 24 && this._tagName(iso) === 'Heute') return `vor ${stunden} Std.`;
        return new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' }).format(zeit);
    },

    _absolut(iso) {
        const zeit = Date.parse(iso);
        if (Number.isNaN(zeit)) return '';
        return new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { dateStyle: 'full', timeStyle: 'short' }).format(zeit);
    },

    _tagName(iso) {
        const zeit = new Date(iso);
        if (Number.isNaN(zeit.getTime())) return 'Älter';
        const heute = new Date();
        heute.setHours(0, 0, 0, 0);
        const tag = new Date(zeit);
        tag.setHours(0, 0, 0, 0);
        const tage = Math.round((heute - tag) / 86400000);
        if (tage <= 0) return 'Heute';
        if (tage === 1) return 'Gestern';
        if (tage < 7) return new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { weekday: 'long' }).format(zeit);
        return new Intl.DateTimeFormat((window.Sprache?.locale || 'de-DE'), { day: 'numeric', month: 'long', year: tage > 300 ? 'numeric' : undefined }).format(zeit);
    },

    _melden(art, daten = {}) {
        window.dispatchEvent(new CustomEvent('astrie-wurf', { detail: { art, ...daten } }));
    },

    _ton(name) {
        if (!name || typeof Sound === 'undefined' || !Sound?.play) return;
        // Kommen mehrere Meldungen auf einmal (z. B. drei Erfolge), klingt der Ton nur einmal.
        const jetzt = performance.now();
        this._letzteToene ||= new Map();
        if (jetzt - (this._letzteToene.get(name) || 0) < 450) return;
        this._letzteToene.set(name, jetzt);
        // Die osu!-Medaille ist 7 s lang – nach knapp 3 s ausblenden.
        const ausblenden = { achievement: 2800 }[name];
        try {
            const audio = Sound.play(name);
            if (ausblenden) Sound.ausblenden?.(audio, ausblenden, 900);
            return audio || null;
        } catch { /* Ton ist nur Beiwerk. */ }
        return null;
    },

    /**
     * Erfolgs-Meldung im Takt der osu!-Medaille (medal-get.mp3):
     * 0,24 s Schlag → Pokal springt, 0,72 / 0,83 / 0,92 s → drei Funken, 1,63 s Anschwellen → Balken füllt sich.
     * Die Uhr startet, wenn der Ton wirklich spielt (`playing`), späte Starts werden über currentTime ausgeglichen.
     */
    _takt(id, audio, von) {
        const karte = this.toasts.get(id)?.karte;
        if (!karte) return;
        karte.classList.add('bn-takt');
        const ziel = Number(karte.querySelector('.Bn-fortschritt')?.style.getPropertyValue('--bn-wert'));
        if (Number.isFinite(von) && Number.isFinite(ziel)) karte.style.setProperty('--bn-von', String(Math.max(0, Math.min(ziel, von))));
        const symbol = karte.querySelector('.Bn-symbol');
        for (let i = 0; i < 3; i++) {
            const funke = document.createElement('i');
            funke.className = 'Bn-funke';
            funke.setAttribute('aria-hidden', 'true');
            karte.insertBefore(funke, symbol?.nextSibling || null);
        }
        let los = false;
        const starten = () => {
            if (los) return;
            los = true;
            const versatz = audio && !audio.paused ? Math.min(0.6, audio.currentTime || 0) : 0;
            karte.style.setProperty('--bn-takt', `${-versatz}s`);
            karte.classList.add('bn-takt-los');
        };
        if (audio && !audio.paused && audio.currentTime > 0) starten();
        else audio?.addEventListener('playing', starten, { once: true });
        // Ohne Ton (stumm, blockiert, lädt zu lange) läuft der Takt trotzdem.
        window.setTimeout(starten, audio ? 650 : 0);
    }
};

window.Benachrichtigungen = Benachrichtigungen;

/** Alte Form `new Benachrichtigung(titel, text, icon)` – zeigt eine normale Meldung. */
class Benachrichtigung {
    constructor(titel, text, icon) {
        this.id = Benachrichtigungen.zeigen({ titel, text, icon, typ: 'erfolg' });
    }
}
window.Benachrichtigung = Benachrichtigung;

/* Release-Tracking: meldet nur veröffentlichte GitHub-Releases – nie Commits, Issues oder Pull Requests. */
const ReleaseNotifications = {
    repository: 'AstrieOS-modding/AstrieOS-re-ive',
    pollInterval: 10 * 60 * 1000,
    seenReleaseKey: 'astrieos-last-seen-release',
    started: false,
    checking: false,
    latestRelease: null,
    seenReleaseId: null,

    init() {
        if (this.started) return;
        this.started = true;
        Benachrichtigungen.init();
        this.seenReleaseId = this._readSeenRelease();
        // GitHub erst nach dem Start fragen – die Antwort braucht beim Laden niemand.
        const start = () => {
            this.checkForRelease();
            window.setInterval(() => this.checkForRelease(), this.pollInterval);
        };
        if (window.RenderKern?.nachStart) RenderKern.nachStart(start, 2000);
        else start();
    },

    async checkForRelease() {
        if (this.checking) return;
        this.checking = true;
        try {
            const response = await fetch(`https://api.github.com/repos/${this.repository}/releases/latest`, {
                headers: { Accept: 'application/vnd.github+json' }
            });
            if (response.status === 404) return; // Noch kein Release veröffentlicht.
            if (!response.ok) throw new Error(`GitHub antwortet mit ${response.status}`);

            const release = await response.json();
            if (!release?.id || release.draft) return;

            this.latestRelease = release;
            this._renderVersionStatus();

            const releaseId = String(release.id);
            const previousId = this.seenReleaseId || this._readSeenRelease();
            // Die erste Prüfung legt nur den Stand fest, ohne ein altes Release anzukündigen.
            if (!previousId) {
                this._saveSeenRelease(releaseId);
                return;
            }
            if (previousId === releaseId) return;

            this._saveSeenRelease(releaseId);
            this.addRelease(release);
        } catch (error) {
            console.warn('Release-Tracking ist gerade nicht verfügbar.', error);
        } finally {
            this.checking = false;
        }
    },

    addRelease(release) {
        if (!release?.id) return;
        Benachrichtigungen.zeigen({
            id: `release-${release.id}`,
            typ: 'update',
            titel: 'Neues Update verfügbar!',
            text: release.name || release.tag_name || 'Neue AstrieOS-Version',
            quelle: 'AstrieOS Update',
            url: release.html_url,
            art: 'release',
            daten: {
                downloadUrl: Benachrichtigungen._externeUrl(this._downloadUrl(release)),
                isFictional: Boolean(release.isFictional)
            },
            dauer: 12000
        });
    },

    showFictionalUpdate() {
        const release = {
            id: `fiction-${Date.now()}`,
            tag_name: 'v0.1.1-test',
            name: 'Fiction Update 0.1.1',
            html_url: '',
            isFictional: true
        };
        this.latestRelease = release;
        this.addRelease(release);
        this._renderVersionStatus();
    },

    /** Kurzform für ältere Aufrufer: notify(titel, text, systemton). */
    notify(titel, text, ton = 'notification-default') {
        const typ = { 'notification-done': 'erfolg', 'notification-error': 'fehler' }[ton] || 'info';
        return Benachrichtigungen.zeigen({ titel, text, typ, ton });
    },

    render() {
        Benachrichtigungen.render();
    },

    _renderVersionStatus() {
        if (!this.latestRelease) return;
        const current = this._currentVersion();
        const latest = this.latestRelease.tag_name || this.latestRelease.name || 'unbekannt';
        const newer = this._isNewer(latest, current);
        this._setVersionStatus(newer
            ? `Version ${latest} ist verfügbar. Installiert: ${current}.`
            : `Du nutzt die neueste Version (${current}).`);

        const card = document.querySelector('[data-update-card]');
        if (!card) return;
        card.hidden = !newer;
        if (newer) {
            const title = card.querySelector('[data-update-title]');
            const detail = card.querySelector('[data-update-detail]');
            if (title) title.textContent = `Version ${latest} ist verfügbar`;
            if (detail) detail.textContent = this.latestRelease.name || 'Möchtest du das Update jetzt herunterladen?';
        }
    },

    _setVersionStatus(message) {
        const status = document.querySelector('[data-version-status]');
        if (status) status.textContent = message;
    },

    downloadRelease(release) {
        if (!release) return;

        if (release.isFictional) {
            const file = new Blob(['AstrieOS Fiction Update\n\nDies ist nur eine Debug-Testdatei.'], { type: 'text/plain' });
            const url = URL.createObjectURL(file);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'AstrieOS-fiction-update.txt';
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 0);
            return;
        }

        const updateRequest = new CustomEvent('app-update-request', { detail: { release }, cancelable: true });
        if (!document.dispatchEvent(updateRequest)) return;

        const ext = Benachrichtigungen._externeUrl.bind(Benachrichtigungen);
        const url = ext(release.downloadUrl) || ext(this._downloadUrl(release)) || ext(release.html_url) || ext(release.url);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
    },

    _downloadUrl(release) {
        return release.assets?.[0]?.browser_download_url || release.html_url;
    },

    _currentVersion() {
        return document.querySelector('meta[name="astrieos-version"]')?.content || '0.1.0';
    },

    _isNewer(candidate, current) {
        const parse = value => {
            const match = String(value).trim().match(/^v?(\d+(?:\.\d+)*)/i);
            return match ? match[1].split('.').map(Number) : null;
        };
        const next = parse(candidate);
        const installed = parse(current);
        if (!next || !installed) return false;
        for (let index = 0; index < Math.max(next.length, installed.length); index += 1) {
            const difference = (next[index] || 0) - (installed[index] || 0);
            if (difference !== 0) return difference > 0;
        }
        return false;
    },

    _readSeenRelease() {
        try {
            return localStorage.getItem(this.seenReleaseKey);
        } catch {
            return null;
        }
    },

    _saveSeenRelease(releaseId) {
        this.seenReleaseId = releaseId;
        try {
            localStorage.setItem(this.seenReleaseKey, releaseId);
        } catch { /* Für diese Sitzung reicht der Wert im Speicher. */ }
    }
};

window.ReleaseNotifications = ReleaseNotifications;
ReleaseNotifications.init();
