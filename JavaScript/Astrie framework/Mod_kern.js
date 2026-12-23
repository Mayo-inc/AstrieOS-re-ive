// Astrie framework – Mod-Kern (Schritt 3 des Plans): installiert, startet und überwacht Mods.
//
// Aufbau:
//   Mod-Paket (.zip mit mod.json) → IndexedDB „astrieos_mods“ → je Mod ein eigener Worker (Mod_worker.js).
//   Die Mod ruft `astrie.*` auf → Nachricht hierher → Erlaubnis + Schalter + Tempolimit prüfen → ausführen.
//
// Sicherheit:
//   - Mods sehen weder Seite noch Daten von AstrieOS, nur was die API herausgibt.
//   - Erlaubnisse stehen in mod.json, werden beim Installieren bestätigt und zusätzlich von den
//     Modding-Schaltern in den Einstellungen (Flashing lights, Jumpscare, …) global an/aus geschaltet.
//   - Hängt eine Mod, wird ihr Worker nach WATCHDOG_MS beendet. Nach MAX_ABSTUERZE bleibt sie aus.
//   - Grenzen gelten pro Mod UND für alle Mods zusammen (GLOBAL_LIMITS) – zehn Mods dürfen nicht zehnmal
//     so oft blitzen wie eine (Blitzlicht: höchstens 3 pro Sekunde, egal wie viele Mods laufen).
//
// Viele Mods (Modpacks):
//   - Start über eine Warteschlange (_pumpe): höchstens START_PARALLEL gleichzeitig, C# (große Laufzeit) einzeln.
//   - mod.json „braucht“ / „konflikte“: Eine Mod startet erst, wenn alles, was sie braucht, läuft;
//     stoppt eine gebrauchte Mod, warten die abhängigen wieder.
//   - Mods reden über astrie.mods.senden(kanal, daten) miteinander (Ereignis „nachricht“).
//   - Ein Modpack (.zip mit modpack.json) installiert mehrere Mods auf einmal, mit einer Bestätigung.
// Beschreibung für Mod-Autoren: MODDING.md, Aufbau und Mitmachen: README.md (beide im selben Ordner).
const AstrieMods = {
    API_VERSION: 6, // 2: braucht/konflikte, Modpacks, astrie.mods.* · 3: astrie.avatar.* (Live2D, Tracking, Lip-Sync), astrie.desktop.* · 4: astrie.touch.* (Handy) · 5: astrie.wallpaper.* (lebendige Hintergründe) · 6: Spiele (mod.json „spiel“)
    DB_NAME: 'astrieos_mods',
    DB_VERSION: 1,
    WORKER_URL: '/JavaScript/Astrie%20framework/Mod_worker.js',
    EINSTELLUNG: 'moddingErlaubnisse',
    ZUSTAND: '\nzustand\n',     // Schlüssel-Anfang in „daten“ (siehe _zustandSpeichern)

    // Sprachen, die der Worker schon ausführen kann. Weitere Sprachen dürfen installiert werden, warten aber.
    SPRACHEN: { js: 'JavaScript', lua: 'Lua', java: 'Java', cs: 'C#', cpp: 'C++' },
    LAUFFAEHIG: new Set(['js', 'lua', 'java', 'cs', 'cpp']),

    // Erlaubnis → Schalter in den Einstellungen (Modding-Bereich).
    ERLAUBNISSE: {
        blitzlicht: { name: 'Blitzlicht-Effekte', schalter: 'Modding-lights' },
        jumpscare: { name: 'Jumpscares', schalter: 'Modding-spook' },
        hintergrund: { name: 'Hintergrund ändern', schalter: 'Modding-wallpaper' },
        audio: { name: 'Töne abspielen', schalter: 'Modding-audio' },
        dateien: { name: 'Deine Dateien lesen', schalter: 'Modding-folder' },
        untertitel: { name: 'Untertitel anzeigen', schalter: 'Modding-subtitle' },
        widget: { name: 'Widgets auf dem Desktop', schalter: 'Modding-widget' },
        controller: { name: 'Controller-Tasten mitlesen', schalter: 'Modding-controller' },
        avatar: { name: 'Live2D-Avatar auf dem Bildschirm', schalter: 'Modding-avatar' },
        kamera: { name: 'Webcam für Face-Tracking des Avatars (Bilder bleiben in AstrieOS)', schalter: 'Modding-kamera' },
        mikrofon: { name: 'Mikrofon für Lip-Sync und Live-Untertitel des Avatars (Erkennung nur auf diesem Gerät, kein Ton verlässt AstrieOS)', schalter: 'Modding-mikrofon' },
        desktop: { name: 'Verknüpfungen auf dem Desktop', schalter: 'Modding-desktop' },
        wallpaper: { name: 'Deine Wallpaper sehen (nur Namen) und wechseln', schalter: 'Modding-galerie' },
        spiel: { name: 'Eigenes Spielfenster öffnen (sieht Tasten nur, solange es aktiv ist)', schalter: 'Modding-spiel' }
    },

    // AstrieOS-Ereignis → Name für Mods (+ welche Felder weitergegeben werden).
    EREIGNISSE: {
        'astrie-kiai': { name: 'kiai', felder: ['type', 'style', 'count', 'complete'] },
        'astrie-titel': { name: 'titel', felder: ['titel', 'kuenstler', 'beatmap'] },         // Mediaplayer: neuer Titel
        'astrie-erfolg': { name: 'erfolg', felder: ['name', 'beschreibung'] },               // Erfolg freigeschaltet
        'astrie-geschuettelt': { name: 'geschuettelt', felder: ['staerke'] },                // Handy geschüttelt
        'astrie-window-opened': { name: 'fenster.geoeffnet', felder: ['id', 'title'] },
        'astrie-window-closed': { name: 'fenster.geschlossen', felder: ['id'] },
        'astrie-window-focused': { name: 'fenster.fokus', felder: ['id'] },
        'astrie-window-minimized': { name: 'fenster.minimiert', felder: ['id'] },
        'astrie-inactive-change': { name: 'inaktiv', felder: ['inactive'] },
        'astrie-background-changed': { name: 'hintergrund', felder: ['type'] },
        'astrie-account-changed': { name: 'konto', felder: [] },
        // Big Screen (TV-Modus, JavaScript/TV/TV_modus.js) – siehe MODDING-TV.md
        'astrie-tv-modus': { name: 'tv', felder: ['aktiv'] },
        'astrie-controller': { name: 'controller', felder: ['ereignis', 'name', 'art'] },
        // Jeder Tastendruck – nur mit Erlaubnis „controller“ (sonst ließe sich z. B. die Bildschirmtastatur mitlesen)
        'astrie-controller-taste': { name: 'controller.taste', felder: ['taste'], erlaubnis: 'controller' },
        // Touch-Oberfläche am Handy (JavaScript/Touch/Touch.js) – siehe MODDING-TOUCH.md
        'astrie-touch': { name: 'touch', felder: ['aktiv', 'design'] }
    },
    // Dazu kommen Ereignisse aus dem Kern selbst: „mod.gestartet“, „mod.gestoppt“ ({ id, name }) und
    // „nachricht“ ({ von, kanal, daten }) von anderen Mods.

    GRENZEN: {
        paketBytes: 4 * 1024 ** 3,      // eine Mod: 4 GB
        dateien: 500,
        textBytes: 2 * 1024 * 1024,     // alle Textdateien zusammen (gehen in den Worker)
        binaerBytes: 16 * 1024 * 1024,  // C#: alle DLLs zusammen, C++: die .wasm-Datei
        speicherWertBytes: 64 * 1024,
        speicherGesamtBytes: 1024 * 1024,
        logZeilen: 200,
        modpackBytes: 8 * 1024 ** 3,    // ganzes Modpack: 8 GB
        modpackMods: 30,
        nachrichtBytes: 32 * 1024
    },
    // Zusätzlich zu den Grenzen pro Mod: für alle Mods zusammen. [anzahl, zeitfensterMs], alle müssen passen.
    GLOBAL_LIMITS: {
        'effekt.blitz': [[3, 1000], [8, 10000]],   // Schutz vor zu viel Blitzlicht (≤ 3 Blitze pro Sekunde)
        'effekt.jumpscare': [[1, 30000]],
        'toast': [[8, 10000]],
        'benachrichtigen': [[5, 10000]],
        'audio.abspielen': [[16, 2000]],
        'hintergrund.setzen': [[3, 5000]],
        'wallpaper.setzen': [[3, 5000]],
        'wallpaper.waehlen': [[6, 10000]],         // ständiges Wechseln würde flackern
        'wallpaper.naechstes': [[6, 10000]],
        'untertitel.zeigen': [[12, 5000]],
        'desktop.verknuepfung': [[20, 10000]]
    },
    START_PARALLEL: 2,          // so viele Mods starten gleichzeitig
    START_TIMEOUT_MS: 30000,    // danach gibt eine startende Mod ihren Platz in der Warteschlange frei
    WATCHDOG_MS: 6000,
    PING_MS: 2000,
    PINGS_OHNE_ANTWORT: 3,      // erst nach so vielen unbeantworteten Pings gilt eine Mod als hängend (siehe _watchdog)
    NACHRICHTEN_PRO_S: 2000,    // mehr Nachrichten pro Sekunde bremsen die Oberfläche → Mod beenden
    LOG_PRO_S: 120,             // der Worker drosselt schon bei 60; das hier greift, wenn eine Mod ihn umgeht
    MAX_ABSTUERZE: 3,
    STABIL_MS: 10 * 60 * 1000,  // lief eine Mod so lange, zählen frühere Abstürze nicht mehr

    mods: new Map(),        // id → Eintrag (siehe _eintrag)
    widgets: new Map(),     // Mod-ID → Map(Schlüssel → geprüfte Widget-Daten), angezeigt vom lebendigen Desktop (Orbit)
    MAX_WIDGETS: 3,         // pro Mod
    MAX_WIDGETS_GESAMT: 12, // alle Mods zusammen
    klang: new Map(),       // Mod-ID → Map(id → Instrument) für den Klangkasten (astrie.klang.*)
    kuerzel: new Map(),     // Mod-ID → Set(„Alt+K“ …) – astrie.tastenkuerzel
    MAX_KLANG: 4,           // Instrumente pro Mod
    MAX_KLANG_GESAMT: 8,    // alle Mods zusammen
    verknuepfungen: new Map(),  // Mod-ID → Map(id → { name, bild }), angezeigt von Mod_desktop.js
    MAX_VERKNUEPFUNGEN: 4,      // pro Mod
    SPIEL_SYMBOL: 'spiel:start', // ID des Symbols, mit dem ein Spiel startet (wegen „:“ kann keine Mod sie vergeben)
    MAX_VERKNUEPFUNGEN_GESAMT: 16,
    AVATAR_URL: '/JavaScript/Astrie%20framework/Avatar.js',
    _db: null,
    _globalLimits: new Map(),  // Methode → Zeitstempel aller Mods
    _startend: new Map(),      // Mod-ID → Timer (zählt gegen START_PARALLEL)
    _hintergrundStapel: [],    // Mod-IDs, die den Hintergrund gesetzt haben (letzte = sichtbar)
    _pumpeGeplant: false,
    _bereit: null,
    _pingTimer: null,

    // ------------------------------------------------------------------ Start

    init() {
        if (this._bereit) return this._bereit;
        Object.entries(this.EREIGNISSE).forEach(([event, info]) => {
            window.addEventListener(event, e => this._weiterleiten(info, e.detail));
        });
        ['astrie-background-changed', 'astrie-web-wallpaper'].forEach(t => window.addEventListener(t, () => this._wallpaperMelden()));
        this._bindEinstellungen();
        document.addEventListener('settings-template-ready', () => this._bindEinstellungen());
        window.addEventListener('keydown', event => this._tastenkuerzel(event), true);
        this._bereit = this._laden().catch(error => {
            console.error('[Mods] Mod-Bibliothek konnte nicht geladen werden:', error);
        });
        const starten = () => this._bereit.then(() => this.alleStarten());
        if (window.RenderKern?.nachStart) RenderKern.nachStart(starten, 500);
        else starten();
        return this._bereit;
    },

    async _laden() {
        const [pakete, zustaende] = await Promise.all([this._alle('pakete'), this._zustaendeLesen()]);
        pakete.forEach(paket => {
            const z = zustaende.get(paket.id);
            if (z && z.stand === (paket.aktualisiertAm || 0)) Object.assign(paket, { aktiv: z.aktiv, reihenfolge: z.reihenfolge });
        });
        // Ladereihenfolge (Mod Loader): bestimmt Startreihenfolge und wer Ereignisse zuerst bekommt.
        pakete.sort((a, b) => (a.reihenfolge ?? a.installiertAm ?? 0) - (b.reihenfolge ?? b.installiertAm ?? 0));
        pakete.forEach((paket, index) => { paket.reihenfolge = index; this.mods.set(paket.id, this._eintrag(paket)); });
        this._renderAlle();
    },

    _eintrag(paket) {
        return {
            id: paket.id,
            paket,                // { id, manifest, dateien: { pfad: Blob }, aktiv, reihenfolge, quelle, installiertAm }
            worker: null,
            status: paket.aktiv ? 'Wartet auf Start' : 'Aus',
            zustand: paket.aktiv ? 'wartet' : 'aus', // aus | wartet | laeuft | fehler
            logs: [],
            abos: new Set(),
            urls: new Map(),      // pfad → Blob-URL
            limits: new Map(),
            pingsOffen: 0,        // Pings ohne Antwort
            pingSeit: 0,          // wann der erste davon gesendet wurde
            flut: new Map(),      // Zähler für _zuViel: Art → { seit, zahl }
            toene: new Set(),     // laufende Töne aus dem Paket (Schalter „Töne abspielen“ hält sie an)
            abstuerze: 0,
            laeuftSeit: 0,        // wann die Mod „bereit“ gemeldet hat (0 = noch nicht)
            stopp: null,          // läuft gerade ein Stopp: { versprechen, fertig, … } (siehe _stoppen)
            halt: '',             // Grund, nicht von selbst neu zu starten: startfehler | abstuerze | ersetzt | entfernt
            naechsterStart: 0,    // nach einem Absturz: frühestens dann wieder starten
            startZeit: 0,
            hintergrundUrl: ''
        };
    },

    alleStarten() {
        this._pumpe();
    },

    // ------------------------------------------------------------------ Installieren

    // Mods in Ladereihenfolge.
    liste() {
        return [...this.mods.values()];
    },

    // Nimmt eine .zip/.astriemod-Datei. Gibt die Mod-ID zurück oder null (abgebrochen).
    // optionen.quelle = { plattform: 'github' | 'gitlab', repo, tag, url } bei Installation aus der Modding Bibliothek.
    // Ein Modpack (.zip mit modpack.json) installiert mehrere Mods und gibt die Modpack-ID zurück.
    async installieren(datei, optionen = {}) {
        await this.init();
        if (datei.size > this.GRENZEN.modpackBytes) throw new Error(`Das Paket ist größer als ${this._groesseText(this.GRENZEN.modpackBytes)}.`);
        const eintraege = (await this._zipLesen(datei)).filter(e => !e.name.endsWith('/') && !/(^|\/)(__MACOSX|\.DS_Store)/.test(e.name));

        const packEintrag = eintraege.find(e => /(^|\/)modpack\.json$/i.test(e.name) && e.name.split('/').length <= 2);
        if (packEintrag) return this._modpackInstallieren(eintraege, packEintrag, optionen);

        if (datei.size > this.GRENZEN.paketBytes) throw new Error(`Das Mod-Paket ist größer als ${this._groesseText(this.GRENZEN.paketBytes)}.`);
        const { manifest, dateien } = await this._modAusEintraegen(eintraege);
        const vorher = this.mods.get(manifest.id);
        const summe = d => Object.values(d || {}).reduce((n, b) => n + (b?.size || 0), 0);
        await this._platzPruefen(summe(dateien) - summe(vorher?.paket.dateien)); // ein Update ersetzt die alte Version
        const ok = await this._bestaetigen(manifest, vorher?.paket.manifest);
        if (!ok) return null;
        await this._paketSpeichern(manifest, dateien, { quelle: this._quelle(optionen.quelle) });
        this._renderAlle();
        return manifest.id;
    },

    /** ZIP-Einträge einer Mod (evtl. in einem Oberordner) → geprüftes Manifest + Dateien. */
    async _modAusEintraegen(eintraege, wo = 'Im Paket') {
        if (eintraege.length > this.GRENZEN.dateien) throw new Error(`${wo}: mehr als ${this.GRENZEN.dateien} Dateien.`);
        // ZIP eines Ordners: gemeinsamen Oberordner abschneiden.
        const manifestEintrag = eintraege.find(e => /(^|\/)mod\.json$/i.test(e.name) && e.name.split('/').length <= 2);
        if (!manifestEintrag) throw new Error(`${wo} fehlt die Datei mod.json.`);
        const praefix = manifestEintrag.name.slice(0, manifestEintrag.name.length - 'mod.json'.length);
        const eigene = eintraege.filter(e => e.name.startsWith(praefix)).map(e => ({ ...e, name: e.name.slice(praefix.length) }));

        let roh;
        try {
            roh = JSON.parse(await manifestEintrag.blob.text());
        } catch (error) {
            throw new Error(`mod.json ist kein gültiges JSON (${error.message}).`);
        }
        const dateien = {};
        let summe = 0;
        eigene.forEach(e => {
            if (!this._sichererPfad(e.name)) return;
            dateien[e.name] = e.blob;
            summe += e.blob.size;
        });
        if (summe > this.GRENZEN.paketBytes) throw new Error(`${wo}: Die Mod ist größer als ${this._groesseText(this.GRENZEN.paketBytes)}.`);
        return { manifest: this._pruefeManifest(roh, dateien), dateien };
    },

    /** Speichert (installiert oder aktualisiert) eine geprüfte Mod und reiht sie zum Start ein. */
    async _paketSpeichern(manifest, dateien, { quelle = null, modpack = null } = {}) {
        const vorher = this.mods.get(manifest.id);
        if (vorher) {
            vorher.halt = 'ersetzt';
            await this._stoppen(vorher, 'Wird aktualisiert');
        }
        const paket = {
            id: manifest.id, manifest, dateien,
            aktiv: vorher ? vorher.paket.aktiv : true,
            reihenfolge: vorher ? vorher.paket.reihenfolge : this.mods.size,
            quelle,
            modpack: modpack || (vorher && !quelle ? vorher.paket.modpack || null : null),
            installiertAm: vorher?.paket.installiertAm || Date.now(),
            aktualisiertAm: Date.now()
        };
        await this._schreiben('pakete', paket);
        const eintrag = this._eintrag(paket);
        this.mods.set(paket.id, eintrag); // Update behält seinen Platz in der Map
        await this._zustandSpeichern();
        this._starten(eintrag);
        return eintrag;
    },

    // ------------------------------------------------------------------ Modpacks

    /** Liste der installierten Modpacks: [{ id, name, version, autor, mods: [Mod-IDs] }] */
    modpacks() {
        const packs = new Map();
        this.mods.forEach(eintrag => {
            const pack = eintrag.paket.modpack;
            if (!pack) return;
            if (!packs.has(pack.id)) packs.set(pack.id, { ...pack, mods: [] });
            packs.get(pack.id).mods.push(eintrag.id);
        });
        return [...packs.values()];
    },

    async _modpackInstallieren(eintraege, packEintrag, optionen) {
        let roh;
        try {
            roh = JSON.parse(await packEintrag.blob.text());
        } catch (error) {
            throw new Error(`modpack.json ist kein gültiges JSON (${error.message}).`);
        }
        const praefix = packEintrag.name.slice(0, packEintrag.name.length - 'modpack.json'.length);
        const innen = eintraege.filter(e => e.name.startsWith(praefix)).map(e => ({ ...e, name: e.name.slice(praefix.length) }));
        const text = (wert, max) => typeof wert === 'string' ? wert.trim().slice(0, max) : '';
        const pack = {
            id: text(roh?.id, 64).toLowerCase(),
            name: text(roh?.name, 60),
            version: text(roh?.version, 20) || '0.0.0',
            autor: text(roh?.autor, 60) || 'Unbekannt'
        };
        const beschreibung = text(roh?.beschreibung, 300);
        if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(pack.id)) throw new Error('modpack.json: „id“ fehlt oder enthält ungültige Zeichen.');
        if (!pack.name) throw new Error('modpack.json: „name“ fehlt.');

        // Mods: Ordner („meine-mod“) oder eingebettete Zips („meine-mod.zip“). Ohne Liste: alle Ordner mit mod.json.
        let liste = Array.isArray(roh.mods) ? roh.mods.map(m => text(m, 200).replace(/^\.?\//, '').replace(/\/$/, '')).filter(Boolean)
            : [...new Set(innen.filter(e => /^[^/]+\/mod\.json$/i.test(e.name)).map(e => e.name.split('/')[0]))].sort();
        liste = [...new Set(liste)];
        if (!liste.length) throw new Error('modpack.json: „mods“ ist leer – welche Mods gehören dazu?');
        if (liste.length > this.GRENZEN.modpackMods) throw new Error(`Ein Modpack darf höchstens ${this.GRENZEN.modpackMods} Mods enthalten.`);

        const teile = [];
        for (const pfad of liste) {
            if (!this._sichererPfad(pfad)) throw new Error(`modpack.json: ungültiger Pfad „${pfad}“.`);
            let teilEintraege;
            if (/\.(zip|astriemod)$/i.test(pfad)) {
                const zip = innen.find(e => e.name === pfad);
                if (!zip) throw new Error(`Modpack: „${pfad}“ fehlt im Paket.`);
                teilEintraege = (await this._zipLesen(zip.blob, this.GRENZEN.paketBytes)).filter(e => !e.name.endsWith('/') && !/(^|\/)(__MACOSX|\.DS_Store)/.test(e.name));
            } else {
                teilEintraege = innen.filter(e => e.name.startsWith(`${pfad}/`)).map(e => ({ ...e, name: e.name.slice(pfad.length + 1) }));
                if (!teilEintraege.length) throw new Error(`Modpack: Ordner „${pfad}“ fehlt im Paket.`);
            }
            teile.push(await this._modAusEintraegen(teilEintraege, `In „${pfad}“`));
        }
        const ids = teile.map(t => t.manifest.id);
        const doppelt = ids.find((id, i) => ids.indexOf(id) !== i);
        if (doppelt) throw new Error(`Modpack: „${doppelt}“ ist zweimal enthalten.`);

        const summe = d => Object.values(d || {}).reduce((n, b) => n + (b?.size || 0), 0);
        await this._platzPruefen(teile.reduce((n, t) => n + summe(t.dateien) - summe(this.mods.get(t.manifest.id)?.paket.dateien), 0));
        if (!await this._modpackBestaetigen(pack, beschreibung, teile)) return null;
        const quelle = this._quelle(optionen.quelle);
        for (const { manifest, dateien } of teile) {
            await this._paketSpeichern(manifest, dateien, { quelle, modpack: pack });
        }
        // Reihenfolge wie im Modpack (neue Mods stehen schon in dieser Reihenfolge am Ende)
        this._renderAlle();
        return pack.id;
    },

    async _modpackBestaetigen(pack, beschreibung, teile) {
        const zeilen = teile.map(({ manifest }) => {
            const alt = this.mods.get(manifest.id)?.paket.manifest;
            const stand = alt ? (alt.version === manifest.version ? ' (schon installiert)' : ` (Update von ${alt.version})`) : '';
            return `• ${manifest.name} ${manifest.version} · ${this.SPRACHEN[manifest.sprache]}${stand}`;
        });
        const wer = new Map();
        teile.forEach(({ manifest }) => manifest.erlaubnisse.forEach(e => {
            if (!wer.has(e)) wer.set(e, []);
            wer.get(e).push(manifest.name);
        }));
        const erlaubnisse = wer.size
            ? [...wer].map(([e, namen]) => `• ${this.ERLAUBNISSE[e].name} (${namen.join(', ')})`).join('\n')
            : '• keine besonderen Erlaubnisse';
        const nachricht = `Modpack „${pack.name}“ ${pack.version} von ${pack.autor} installieren?\n\n`
            + `${beschreibung ? beschreibung + '\n\n' : ''}Enthält ${teile.length} Mods:\n${zeilen.join('\n')}\n\nDie Mods möchten:\n${erlaubnisse}`;
        if (window.Popup?.confirm) {
            return window.Popup.confirm(nachricht, { title: 'Modpack installieren', confirmLabel: 'Alle installieren' });
        }
        return window.confirm(nachricht);
    },

    /** Alle Mods eines Modpacks entfernen (inkl. ihrer gespeicherten Daten). */
    async modpackEntfernen(packId) {
        const ids = this.liste().filter(e => e.paket.modpack?.id === packId).map(e => e.id);
        for (const id of ids) await this.entfernen(id);
        return ids.length;
    },

    /** Anzeigename nach installieren(): Mod- oder Modpack-Name. */
    installiertName(id) {
        return this.mods.get(id)?.paket.manifest.name || this.modpacks().find(p => p.id === id)?.name || id;
    },

    _quelle(quelle) {
        if (!quelle || !['github', 'gitlab'].includes(quelle.plattform)) return null;
        const text = (wert, max) => String(wert ?? '').slice(0, max);
        const url = text(quelle.url, 300);
        return {
            plattform: quelle.plattform,
            repo: text(quelle.repo, 200),
            tag: text(quelle.tag, 100),
            url: /^https:\/\/(github\.com|gitlab\.com)\//.test(url) ? url : ''
        };
    },

    _sichererPfad(pfad) {
        return pfad && !pfad.startsWith('/') && !pfad.split('/').some(teil => teil === '..' || teil === '');
    },

    _pruefeManifest(roh, dateien) {
        const fehler = text => { throw new Error(`mod.json: ${text}`); };
        if (!roh || typeof roh !== 'object') fehler('muss ein Objekt sein.');
        const text = (wert, max) => typeof wert === 'string' ? wert.trim().slice(0, max) : '';
        const id = text(roh.id, 64).toLowerCase();
        if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(id)) fehler('„id“ fehlt oder enthält ungültige Zeichen (erlaubt: a–z, 0–9, . _ -).');
        const name = text(roh.name, 60);
        if (!name) fehler('„name“ fehlt.');
        const sprache = text(roh.sprache, 8).toLowerCase();
        if (!this.SPRACHEN[sprache]) fehler(`„sprache“ muss eine von ${Object.keys(this.SPRACHEN).join(', ')} sein.`);
        const einstieg = text(roh.einstieg, 200).replace(/^\.?\//, '');
        if (!einstieg || !dateien[einstieg]) fehler(`Einstiegsdatei „${einstieg || '?'}“ ist nicht im Paket.`);
        // Java läuft nicht als Quelltext: TeaVM übersetzt die Mod beim Bauen zu JavaScript (./gradlew modPaket).
        if (sprache === 'java' && !/\.js$/i.test(einstieg)) fehler('Java-Mods brauchen als „einstieg“ die von TeaVM gebaute .js-Datei (z. B. mod.js). Siehe MODDING.md → Java.');
        // C# läuft als gebaute DLL (dotnet build), nicht als Quelltext.
        if (sprache === 'cs' && !/\.dll$/i.test(einstieg)) fehler('C#-Mods brauchen als „einstieg“ die gebaute .dll (z. B. MeineMod.dll). Siehe MODDING.md → C#.');
        // C++ läuft als WebAssembly (bauen.sh), nicht als Quelltext.
        if (sprache === 'cpp' && !/\.wasm$/i.test(einstieg)) fehler('C++-Mods brauchen als „einstieg“ die gebaute .wasm-Datei (z. B. mod.wasm). Siehe MODDING.md → C++.');
        const api = Number(roh.api ?? 1);
        if (!Number.isInteger(api) || api < 1) fehler('„api“ muss eine ganze Zahl ab 1 sein.');
        if (api > this.API_VERSION) fehler(`Die Mod braucht API ${api}, AstrieOS kann ${this.API_VERSION}. Bitte AstrieOS aktualisieren.`);
        const erlaubnisse = Array.isArray(roh.erlaubnisse) ? [...new Set(roh.erlaubnisse.map(String))] : [];
        const unbekannt = erlaubnisse.filter(e => !this.ERLAUBNISSE[e]);
        if (unbekannt.length) fehler(`Unbekannte Erlaubnis: ${unbekannt.join(', ')}.`);
        // Abhängigkeiten: { "andere.mod": "1.2.0" } (Mindestversion, "" = egal) oder ["andere.mod"]
        const gueltigeId = wert => /^[a-z0-9][a-z0-9._-]{1,63}$/.test(wert);
        const braucht = {};
        const rohBraucht = Array.isArray(roh.braucht) ? Object.fromEntries(roh.braucht.map(x => [x, ''])) : (roh.braucht && typeof roh.braucht === 'object' ? roh.braucht : {});
        Object.entries(rohBraucht).slice(0, 16).forEach(([andere, min]) => {
            andere = String(andere).toLowerCase();
            if (!gueltigeId(andere)) fehler(`„braucht“: „${andere}“ ist keine gültige Mod-ID.`);
            if (andere === id) fehler('„braucht“: Eine Mod kann sich nicht selbst brauchen.');
            min = String(min ?? '').trim().replace(/^>=\s*/, '').slice(0, 20);
            if (min && !/^\d+(\.\d+){0,3}/.test(min)) fehler(`„braucht“: „${min}“ ist keine Version (z. B. "1.2.0").`);
            braucht[andere] = min;
        });
        const konflikte = (Array.isArray(roh.konflikte) ? roh.konflikte : []).slice(0, 16).map(x => String(x).toLowerCase());
        konflikte.forEach(andere => { if (!gueltigeId(andere) || andere === id) fehler(`„konflikte“: „${andere}“ ist keine gültige Mod-ID.`); });
        const doppelt = konflikte.find(andere => braucht[andere] !== undefined);
        if (doppelt) fehler(`„${doppelt}“ steht in „braucht“ und in „konflikte“.`);
        // Spiel: startet nicht mit AstrieOS, sondern erst, wenn man es öffnet (Spiel_fenster.js).
        let spiel = null;
        if (roh.spiel) {
            if (sprache !== 'cs') fehler('„spiel“ geht bisher nur mit C# (Astrie.Spiel). Siehe MODDING.md → Spiele.');
            if (!erlaubnisse.includes('spiel')) fehler('Für „spiel“ muss „spiel“ auch in „erlaubnisse“ stehen.');
            spiel = {
                breite: Math.round(this._zahl(roh.spiel.breite, 160, 4096, 1000)),
                hoehe: Math.round(this._zahl(roh.spiel.hoehe, 160, 4096, 600)),
                flaeche: ['fest', 'handy', 'frei'].includes(roh.spiel.flaeche) ? roh.spiel.flaeche : 'fest'
            };
        }
        // Cover ist optional; fehlt die Datei, wird es einfach nicht angezeigt.
        const cover = text(roh.cover, 200).replace(/^\.?\//, '');
        return {
            id, name, sprache, einstieg, api, erlaubnisse, braucht, konflikte, ...(spiel && { spiel }),
            cover: cover && dateien[cover] && this._mime(cover).startsWith('image/') ? cover : '',
            version: text(roh.version, 20) || '0.0.0',
            autor: text(roh.autor, 60) || 'Unbekannt',
            beschreibung: text(roh.beschreibung, 300)
        };
    },

    async _bestaetigen(manifest, alt) {
        const erlaubnisse = manifest.erlaubnisse.length
            ? manifest.erlaubnisse.map(e => `• ${this.ERLAUBNISSE[e].name}`).join('\n')
            : '• keine besonderen Erlaubnisse';
        const kopf = alt
            ? `„${manifest.name}“ von ${alt.version} auf ${manifest.version} aktualisieren?`
            : `„${manifest.name}“ ${manifest.version} von ${manifest.autor} installieren?`;
        const hinweis = this.LAUFFAEHIG.has(manifest.sprache) ? ''
            : `\n\n${this.SPRACHEN[manifest.sprache]} wird noch nicht unterstützt. Die Mod startet, sobald AstrieOS die Sprache kann.`;
        const fehlt = Object.entries(manifest.braucht || {}).filter(([id, min]) => {
            const da = this.mods.get(id)?.paket.manifest;
            return !da || (min && this._versionVergleich(da.version, min) < 0);
        }).map(([id, min]) => `${id}${min ? ` ab ${min}` : ''}`);
        const braucht = fehlt.length ? `\n\nBraucht noch: ${fehlt.join(', ')} – startet erst, wenn das installiert ist.` : '';
        const nachricht = `${kopf}\n\n${manifest.beschreibung ? manifest.beschreibung + '\n\n' : ''}Die Mod möchte:\n${erlaubnisse}${hinweis}${braucht}`;
        if (window.Popup?.confirm) {
            return window.Popup.confirm(nachricht, { title: alt ? 'Mod aktualisieren' : 'Mod installieren', confirmLabel: alt ? 'Aktualisieren' : 'Installieren' });
        }
        return window.confirm(nachricht);
    },

    // ZIP-Leser (gespeichert + Deflate, mit ZIP64) für Pakete bis mehrere GB: Die Datei wird nie ganz in den
    // Arbeitsspeicher geladen. Nur das Inhaltsverzeichnis wird gelesen, jede Datei wird einzeln über slice()
    // gestreamt und entpackt. `max` = höchstens so viele Bytes entpackt (Schutz vor ZIP-Bomben).
    async _zipLesen(datei, max = this.GRENZEN.modpackBytes) {
        const lesen = async (von, bis) => new DataView(await datei.slice(von, bis).arrayBuffer());
        const zahl64 = (view, pos) => view.getUint32(pos, true) + view.getUint32(pos + 4, true) * 2 ** 32;

        // Ende des Inhaltsverzeichnisses suchen (letzte 64 KB + 22 Bytes)
        const suchStart = Math.max(0, datei.size - 65558);
        const schwanz = await lesen(suchStart, datei.size);
        let ende = -1;
        for (let i = schwanz.byteLength - 22; i >= 0; i--) {
            if (schwanz.getUint32(i, true) === 0x06054b50) { ende = i; break; }
        }
        if (ende < 0) throw new Error('Das ist keine gültige ZIP-Datei.');
        let anzahl = schwanz.getUint16(ende + 10, true);
        let verzeichnisGroesse = schwanz.getUint32(ende + 12, true);
        let verzeichnisStart = schwanz.getUint32(ende + 16, true);

        // ZIP64: Locator steht direkt vor dem Ende-Eintrag
        if (ende >= 20 && schwanz.getUint32(ende - 20, true) === 0x07064b50) {
            const z64Pos = zahl64(schwanz, ende - 20 + 8);
            const z64 = await lesen(z64Pos, z64Pos + 56);
            if (z64.getUint32(0, true) !== 0x06064b50) throw new Error('Das ist keine gültige ZIP-Datei (ZIP64).');
            anzahl = zahl64(z64, 32);
            verzeichnisGroesse = zahl64(z64, 40);
            verzeichnisStart = zahl64(z64, 48);
        }
        if (verzeichnisStart + verzeichnisGroesse > datei.size) throw new Error('Die ZIP-Datei ist beschädigt.');
        if (verzeichnisGroesse > 64 * 1024 * 1024) throw new Error('Das Inhaltsverzeichnis der ZIP-Datei ist zu groß.');
        const view = await lesen(verzeichnisStart, verzeichnisStart + verzeichnisGroesse);
        const bytes = new Uint8Array(view.buffer);

        const eintraege = [];
        let entpackt = 0;
        let pos = 0;
        for (let i = 0; i < anzahl; i++) {
            if (pos + 46 > view.byteLength || view.getUint32(pos, true) !== 0x02014b50) break;
            const methode = view.getUint16(pos + 10, true);
            let gepackt = view.getUint32(pos + 20, true);
            let groesse = view.getUint32(pos + 24, true);
            const nameLaenge = view.getUint16(pos + 28, true);
            const extraLaenge = view.getUint16(pos + 30, true);
            const kommentarLaenge = view.getUint16(pos + 32, true);
            let lokal = view.getUint32(pos + 42, true);
            const name = this._zipName(bytes.subarray(pos + 46, pos + 46 + nameLaenge), view.getUint16(pos + 8, true));

            // ZIP64-Extrafeld: enthält die Werte, die im normalen Eintrag 0xFFFFFFFF sind (in dieser Reihenfolge)
            let extra = pos + 46 + nameLaenge;
            const extraEnde = extra + extraLaenge;
            while (extra + 4 <= extraEnde) {
                const kennung = view.getUint16(extra, true);
                const laenge = view.getUint16(extra + 2, true);
                if (kennung === 0x0001) {
                    let feld = extra + 4;
                    if (groesse === 0xFFFFFFFF) { groesse = zahl64(view, feld); feld += 8; }
                    if (gepackt === 0xFFFFFFFF) { gepackt = zahl64(view, feld); feld += 8; }
                    if (lokal === 0xFFFFFFFF) { lokal = zahl64(view, feld); }
                    break;
                }
                extra += 4 + laenge;
            }
            pos = extraEnde + kommentarLaenge;
            if (name.endsWith('/') || (methode !== 0 && methode !== 8)) continue;

            entpackt += groesse;
            if (entpackt > max) throw new Error(`Das Paket ist entpackt größer als ${this._groesseText(max)}.`);

            const kopf = await lesen(lokal, lokal + 30);
            if (kopf.getUint32(0, true) !== 0x04034b50) throw new Error(`Die ZIP-Datei ist beschädigt („${name}“).`);
            const start = lokal + 30 + kopf.getUint16(26, true) + kopf.getUint16(28, true);
            const roh = datei.slice(start, start + gepackt);
            let blob;
            if (methode === 8) {
                // Gestreamt entpacken und mitzählen – die Größe im Verzeichnis könnte gelogen sein.
                let gezaehlt = 0;
                const zaehler = new TransformStream({
                    transform(teil, steuerung) {
                        gezaehlt += teil.byteLength;
                        if (gezaehlt > groesse) steuerung.error(new Error(`„${name}“ ist entpackt größer als angegeben.`));
                        else steuerung.enqueue(teil);
                    }
                });
                blob = await new Response(roh.stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(zaehler)).blob();
            } else {
                blob = roh;
            }
            eintraege.push({ name, blob: new Blob([blob], { type: this._mime(name) }) });
        }
        return eintraege;
    },

    /** 4294967296 → „4 GB“, 20971520 → „20 MB“ */
    /**
     * Dateiname im ZIP: mit UTF-8-Kennzeichen (Bit 11) oder gültigem UTF-8 → UTF-8. Sonst ist es die Codepage des
     * packenden Windows – bei Live2D-Modellen meist Shift-JIS (Japan), dann GBK, sonst Westeuropa.
     */
    _zipName(bytes, flags) {
        if (flags & 0x800) return new TextDecoder().decode(bytes);
        for (const kodierung of ['utf-8', 'shift_jis', 'gbk']) {
            try { return new TextDecoder(kodierung, { fatal: true }).decode(bytes); } catch { /* nächste */ }
        }
        return new TextDecoder('windows-1252').decode(bytes);
    },

    _groesseText(bytes) {
        const gb = bytes / 1024 ** 3;
        if (gb >= 1) return `${gb.toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: 1 })} GB`;
        return `${(bytes / 1024 ** 2).toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: 1 })} MB`;
    },

    /** Genug Platz im Browser-Speicher für `bytes`? Sonst verständlicher Fehler statt halb gespeicherter Mod. */
    async _platzPruefen(bytes) {
        let schaetzung;
        try { schaetzung = await navigator.storage?.estimate?.(); } catch { return; }
        if (!schaetzung?.quota) return;
        const frei = schaetzung.quota - (schaetzung.usage || 0);
        if (bytes > frei) {
            throw new Error(`Nicht genug Speicherplatz: Gebraucht werden ${this._groesseText(bytes)}, frei sind ${this._groesseText(Math.max(0, frei))}.`);
        }
    },

    _mime(pfad) {
        const endung = pfad.split('.').pop().toLowerCase();
        return {
            png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
            mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac',
            json: 'application/json', txt: 'text/plain', md: 'text/markdown', js: 'text/javascript', lua: 'text/x-lua', wasm: 'application/wasm'
        }[endung] || 'application/octet-stream';
    },

    /** Teile eines Live2D-Modells (lädt nur der Avatar, nicht der Worker). */
    _istLive2d(pfad) {
        // Cubism 3–5 (…3.json), Cubism 2 (.model/.physics/.pose/.exp.json), VTube Studio (.vtube.json)
        return /\.(model3|motion3|physics3|exp3|pose3|cdi3|userdata3|model|physics|pose|exp|vtube)\.json$/i.test(pfad);
    },

    _istText(pfad) {
        return /\.(js|lua|json|txt|md|csv|ini|cfg|java|cs|cpp|cc|cxx|hpp|h|xml|toml|yaml|yml)$/i.test(pfad);
    },

    // ------------------------------------------------------------------ An / Aus / Entfernen

    async setAktiv(id, aktiv) {
        const eintrag = this.mods.get(id);
        if (!eintrag) return;
        eintrag.paket.aktiv = aktiv;
        await this._zustandSpeichern([eintrag]);
        if (aktiv) {
            eintrag.abstuerze = 0;
            eintrag.halt = '';
            this._starten(eintrag);
        } else {
            await this._stoppen(eintrag, 'Aus');
            if (!eintrag.paket.aktiv) eintrag.zustand = 'aus'; // inzwischen wieder eingeschaltet?
        }
        this._renderAlle();
    },

    // Mod Loader: Mod an Position `ziel` (0 = zuerst) schieben.
    async verschieben(id, ziel) {
        const liste = this.liste();
        const von = liste.findIndex(e => e.id === id);
        if (von < 0) return;
        ziel = Math.max(0, Math.min(liste.length - 1, Math.round(ziel)));
        if (ziel === von) return;
        const [eintrag] = liste.splice(von, 1);
        liste.splice(ziel, 0, eintrag);
        this.mods = new Map(liste.map(e => [e.id, e]));
        liste.forEach((e, index) => { e.paket.reihenfolge = index; });
        this._renderAlle();
        await this._zustandSpeichern();
    },

    // Blob-URL des Covers aus dem Paket (oder '' ohne Cover).
    coverUrl(id) {
        const eintrag = this.mods.get(id);
        const cover = eintrag?.paket.manifest.cover;
        if (!cover) return '';
        try { return this._dateiUrl(eintrag, cover, 'image/'); } catch { return ''; }
    },

    async neuStarten(id) {
        const eintrag = this.mods.get(id);
        if (!eintrag) return;
        eintrag.halt = 'neustart';
        await this._stoppen(eintrag, 'Startet neu');
        if (eintrag.halt !== 'neustart') return; // inzwischen entfernt, ersetzt oder schon neu gestartet
        eintrag.abstuerze = 0;
        eintrag.halt = '';
        if (eintrag.paket.aktiv) this._starten(eintrag);
    },

    async entfernen(id) {
        const eintrag = this.mods.get(id);
        if (!eintrag) return;
        eintrag.halt = 'entfernt';
        await this._stoppen(eintrag, 'Entfernt');
        eintrag.urls.forEach(url => URL.revokeObjectURL(url));
        window.WebWallpaper?.modVergessen(id);
        this.mods.delete(id);
        this.liste().forEach((e, index) => { e.paket.reihenfolge = index; });
        await this._loeschen('pakete', id);
        await this._loeschen('daten', this.ZUSTAND + id);
        await this._zustandSpeichern();
        await this._speicherLeeren(id);
        window.DebugMenu?.unregisterModule?.(`mod:${id}`);
        this._renderAlle();
        this._pumpePlanen(); // Mods, die diese gebraucht haben, zeigen jetzt „nicht installiert“
    },

    async alleEntfernen() {
        await this.init();
        const ids = [...this.mods.keys()];
        for (const id of ids) await this.entfernen(id);
        return ids.length;
    },

    // Für „Alle Daten löschen“: Worker beenden und Datenbank schließen.
    schliessen() {
        this.mods.forEach(eintrag => { eintrag.halt = 'entfernt'; this._beenden(eintrag); });
        this._db?.close();
        this._db = null;
    },

    // ------------------------------------------------------------------ Worker

    // Starten läuft immer über die Warteschlange.
    _starten(eintrag) {
        if (eintrag.worker) return;
        eintrag.halt = eintrag.halt === 'ersetzt' || eintrag.halt === 'entfernt' ? eintrag.halt : '';
        this._pumpe();
    },

    _pumpePlanen() {
        if (this._pumpeGeplant) return;
        this._pumpeGeplant = true;
        queueMicrotask(() => { this._pumpeGeplant = false; this._pumpe(); });
    },

    /**
     * Warteschlange: geht alle aktiven, nicht laufenden Mods in Ladereihenfolge durch und startet, was darf –
     * höchstens START_PARALLEL gleichzeitig, C# nur einzeln, Abhängigkeiten zuerst.
     */
    _pumpe() {
        const jetzt = performance.now();
        let spaeter = Infinity;
        for (const eintrag of this.mods.values()) {
            if (!eintrag.paket.aktiv || eintrag.worker || eintrag.halt) continue;
            const { manifest } = eintrag.paket;
            if (!this.LAUFFAEHIG.has(manifest.sprache)) {
                this._setStatusLeise(eintrag, 'wartet', `Wartet auf ${this.SPRACHEN[manifest.sprache]}-Unterstützung`);
                continue;
            }
            if (manifest.spiel && !window.AstrieSpiel?.offen(eintrag.id)) {
                this._setStatusLeise(eintrag, 'wartet', 'Bereit zum Spielen');
                continue;
            }
            if (eintrag.abstuerze >= this.MAX_ABSTUERZE) {
                this._setStatusLeise(eintrag, 'fehler', 'Zu oft abgestürzt – neu starten zum Wiederholen');
                continue;
            }
            if (eintrag.naechsterStart > jetzt) {
                spaeter = Math.min(spaeter, eintrag.naechsterStart - jetzt);
                continue;
            }
            const sperre = this._sperre(eintrag);
            if (sperre) {
                this._setStatusLeise(eintrag, sperre.fehler ? 'fehler' : 'wartet', sperre.text);
                if (manifest.spiel) window.AstrieSpiel?.gesperrt(eintrag.id, sperre.text);
                continue;
            }
            const csStartet = [...this._startend.keys()].some(id => this.mods.get(id)?.paket.manifest.sprache === 'cs');
            if (this._startend.size >= this.START_PARALLEL || (manifest.sprache === 'cs' && csStartet)) {
                this._setStatusLeise(eintrag, 'wartet', 'In der Warteschlange …');
                continue;
            }
            this._workerStarten(eintrag);
        }
        if (spaeter < Infinity) {
            window.clearTimeout(this._pumpeTimer);
            this._pumpeTimer = window.setTimeout(() => this._pumpe(), spaeter + 20);
        }
    },

    _startFertig(eintrag) {
        const timer = this._startend.get(eintrag.id);
        if (timer === undefined) return;
        window.clearTimeout(timer);
        this._startend.delete(eintrag.id);
        this._pumpePlanen();
    },

    /** Warum darf die Mod (noch) nicht starten? → { text, fehler } oder null. */
    _sperre(eintrag) {
        const { manifest } = eintrag.paket;
        const name = id => this.mods.get(id)?.paket.manifest.name || id;
        if (this._imKreis(eintrag.id)) return { text: 'Abhängigkeiten im Kreis – die Mods brauchen sich gegenseitig', fehler: true };
        for (const [id, min] of Object.entries(manifest.braucht || {})) {
            const andere = this.mods.get(id);
            if (!andere) return { text: `Braucht „${id}“${min ? ` ab ${min}` : ''} – nicht installiert`, fehler: true };
            const version = andere.paket.manifest.version;
            if (min && this._versionVergleich(version, min) < 0) return { text: `Braucht „${name(id)}“ ab ${min} (installiert: ${version})`, fehler: true };
            if (!andere.paket.aktiv) return { text: `Braucht „${name(id)}“ – ist ausgeschaltet`, fehler: false };
            if (andere.zustand === 'fehler') return { text: `Braucht „${name(id)}“ – läuft nicht (Fehler)`, fehler: true };
            if (andere.zustand !== 'laeuft') return { text: `Wartet auf „${name(id)}“ …`, fehler: false };
        }
        // Konflikt: Wer zuerst läuft (bzw. weiter oben steht), gewinnt – die andere bleibt aus.
        const reihe = [...this.mods.keys()];
        for (const andere of this.mods.values()) {
            if (andere === eintrag || !andere.paket.aktiv) continue;
            const streit = manifest.konflikte?.includes(andere.id) || andere.paket.manifest.konflikte?.includes(eintrag.id);
            if (streit && (andere.worker || reihe.indexOf(andere.id) < reihe.indexOf(eintrag.id))) {
                return { text: `Verträgt sich nicht mit „${andere.paket.manifest.name}“ – eine von beiden ausschalten`, fehler: true };
            }
        }
        return null;
    },

    _imKreis(startId) {
        const besucht = new Set();
        const tief = id => {
            const braucht = Object.keys(this.mods.get(id)?.paket.manifest.braucht || {});
            for (const weiter of braucht) {
                if (weiter === startId) return true;
                if (besucht.has(weiter)) continue;
                besucht.add(weiter);
                if (tief(weiter)) return true;
            }
            return false;
        };
        return tief(startId);
    },

    /** „1.10.0“ vs „1.9“ → 1 / 0 / -1 (nur Zahlen, fehlende Stellen = 0). */
    _versionVergleich(a, b) {
        const teile = v => String(v).split(/[.+-]/).slice(0, 4).map(x => parseInt(x, 10) || 0);
        const x = teile(a);
        const y = teile(b);
        for (let i = 0; i < 4; i++) {
            if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
        }
        return 0;
    },

    /** Mods, die `id` brauchen und laufen, anhalten – sie starten von selbst wieder, wenn `id` zurück ist. */
    _abhaengigeAnhalten(id) {
        this.mods.forEach(andere => {
            if (!andere.worker || andere.paket.manifest.braucht?.[id] === undefined) return;
            const name = this.mods.get(id)?.paket.manifest.name || id;
            this._log(andere, 'warn', `Angehalten: „${name}“ läuft nicht mehr.`);
            this._stoppen(andere, `Wartet auf „${name}“ …`);
        });
    },

    /** Kern-Ereignis an alle Mods (außer `ausser`), die es abonniert haben. */
    /** Ereignis an genau eine Mod (nur wenn sie es abonniert hat). */
    _anEine(modId, name, daten) {
        const eintrag = this.mods.get(modId);
        if (!eintrag?.worker || !eintrag.abos.has(name)) return false;
        eintrag.worker.postMessage({ typ: 'ereignis', name, daten });
        return true;
    },

    _anMods(name, daten, ausser = null) {
        this.mods.forEach(eintrag => {
            if (eintrag !== ausser && eintrag.worker && eintrag.abos.has(name)) {
                eintrag.worker.postMessage({ typ: 'ereignis', name, daten });
            }
        });
    },

    _workerStarten(eintrag) {
        const { manifest } = eintrag.paket;
        let worker;
        try {
            worker = new Worker(this.WORKER_URL, { name: `mod:${manifest.id}` });
        } catch (error) {
            this._setStatus(eintrag, 'fehler', `Worker konnte nicht starten: ${error.message}`);
            return;
        }
        eintrag.worker = worker;
        eintrag.abos.clear();
        eintrag.pingsOffen = 0;
        eintrag.flut.clear();
        eintrag.startZeit = performance.now();
        eintrag.laeuftSeit = 0;
        this._startend.set(eintrag.id, window.setTimeout(() => this._startFertig(eintrag), this.START_TIMEOUT_MS));
        worker.onmessage = event => this._nachricht(eintrag, worker, event.data || {});
        worker.onerror = event => {
            event.preventDefault?.();
            this._log(eintrag, 'fehler', event.message || 'Worker-Fehler');
            this._absturz(eintrag, event.message || 'Worker-Fehler');
        };
        this._setStatus(eintrag, 'wartet', 'Startet …');
        Promise.all([this._textDateien(eintrag.paket), this._binaerDateien(eintrag.paket)]).then(([dateien, binaer]) => {
            if (eintrag.worker !== worker) return;
            const spiel = manifest.spiel ? window.AstrieSpiel.neueFlaeche(eintrag.id) : null;
            worker.postMessage({ typ: 'start', manifest, dateien, binaer, spiel }, [...Object.values(binaer), ...(spiel ? [spiel.flaeche] : [])]);
        }).catch(error => this._absturz(eintrag, error.message));
        this._watchdog();
    },

    async _textDateien(paket) {
        const dateien = {};
        let summe = 0;
        for (const [pfad, blob] of Object.entries(paket.dateien)) {
            if (!this._istText(pfad) || this._istLive2d(pfad)) continue;
            summe += blob.size;
            if (summe > this.GRENZEN.textBytes) throw new Error('Die Textdateien der Mod sind zusammen größer als 2 MB.');
            dateien[pfad] = await blob.text();
        }
        return dateien;
    },

    // Gebaute Dateien: alle DLLs einer C#-Mod, die .wasm einer C++-Mod (als ArrayBuffer, wird an den Worker übergeben statt kopiert).
    async _binaerDateien(paket) {
        const binaer = {};
        const { sprache, einstieg } = paket.manifest;
        const gebraucht = { cs: pfad => /\.dll$/i.test(pfad), cpp: pfad => pfad === einstieg }[sprache];
        if (!gebraucht) return binaer;
        let summe = 0;
        for (const [pfad, blob] of Object.entries(paket.dateien)) {
            if (!gebraucht(pfad)) continue;
            summe += blob.size;
            if (summe > this.GRENZEN.binaerBytes) throw new Error(sprache === 'cs' ? 'Die DLLs der Mod sind zusammen größer als 16 MB.' : 'Die .wasm-Datei der Mod ist größer als 16 MB.');
            binaer[pfad] = await blob.arrayBuffer();
        }
        return binaer;
    },

    _stoppen(eintrag, status) {
        const worker = eintrag.worker;
        if (!worker) {
            this._setStatus(eintrag, eintrag.paket.aktiv ? 'wartet' : 'aus', status);
            return Promise.resolve();
        }
        // Stoppt sie schon (z. B. zweimal „Neu starten“)? Dann auf dasselbe Ende warten. Ein zweiter Timer würde
        // später den frisch gestarteten Worker beenden. Für die Anzeige gilt der letzte Auftrag.
        eintrag.stoppStatus = status;
        if (eintrag.stopp) return eintrag.stopp.versprechen;
        // Der Mod kurz Zeit für astrie.on('stopp') geben, dann hart beenden.
        const stopp = eintrag.stopp = {};
        stopp.versprechen = new Promise(resolve => { stopp.aufloesen = resolve; });
        stopp.fertig = () => {
            if (eintrag.stopp !== stopp) return;
            this._beenden(eintrag);
            this._setStatus(eintrag, eintrag.paket.aktiv ? 'wartet' : 'aus', eintrag.stoppStatus);
        };
        stopp.timer = window.setTimeout(stopp.fertig, 400);
        try { worker.postMessage({ typ: 'stopp' }); } catch { stopp.fertig(); }
        return stopp.versprechen;
    },

    _beenden(eintrag) {
        const lief = Boolean(eintrag.worker) && eintrag.zustand === 'laeuft';
        if (this.widgets.delete(eintrag.id)) this._widgetsGeaendert();
        if (this.klang.delete(eintrag.id)) this._klangGeaendert();
        this.kuerzel.delete(eintrag.id);
        if (this.verknuepfungen.delete(eintrag.id)) this._verknuepfungenGeaendert();
        if (window.AstrieAvatar?.besitzer?.id === eintrag.id) AstrieAvatar.entfernen(eintrag.id);
        eintrag.worker?.terminate();
        eintrag.worker = null;
        eintrag.abos.clear();
        this._schuettelnAnpassen();
        if (eintrag.stopp) { // auch wenn sie beim Stoppen abstürzt
            window.clearTimeout(eintrag.stopp.timer);
            eintrag.stopp.aufloesen();
            eintrag.stopp = null;
        }
        this._startFertig(eintrag);
        this._hintergrundFreigeben(eintrag);
        if (eintrag.paket.manifest.spiel) window.AstrieSpiel?.beendet(eintrag);
        if (lief) {
            this._anMods('mod.gestoppt', { id: eintrag.id, name: eintrag.paket.manifest.name });
            this._abhaengigeAnhalten(eintrag.id);
        }
        this._pumpePlanen();
    },

    /** Hintergrund einer Mod weg: War ihrer sichtbar, kommt der der vorigen Mod zurück – sonst der eigene. */
    _hintergrundFreigeben(eintrag) {
        const stapel = this._hintergrundStapel;
        const index = stapel.indexOf(eintrag.id);
        eintrag.hintergrundUrl = '';
        window.WebWallpaper?.modEntfernen(eintrag.id);
        if (index < 0) return;
        stapel.splice(index, 1);
        if (index !== stapel.length) return; // war nicht oben → sichtbar bleibt, was oben liegt
        const vorige = this.mods.get(stapel.at(-1));
        if (vorige?.hintergrundUrl && window.Nutzerspeicher?.ladeHintergrund) Nutzerspeicher.ladeHintergrund(vorige.hintergrundUrl, vorige.hintergrundTyp || 'static');
        else window.Nutzerspeicher?._restoreSavedBackground?.().catch(() => {});
    },

    /** Bild, Video oder lebendiges Wallpaper einer Mod zeigen. Nur für diese Sitzung: Beim Ausschalten kommt der vorige Hintergrund zurück. */
    _hintergrundZeigen(eintrag, url, typ) {
        if (!window.Nutzerspeicher?.ladeHintergrund) throw new Error('Hintergrund ist gerade nicht verfügbar.');
        eintrag.hintergrundUrl = url;
        eintrag.hintergrundTyp = typ;
        const stapel = this._hintergrundStapel;
        if (stapel.includes(eintrag.id)) stapel.splice(stapel.indexOf(eintrag.id), 1);
        stapel.push(eintrag.id);
        Nutzerspeicher.ladeHintergrund(url, typ);
    },

    /** Was ist gerade zu sehen? Den Namen fremder Wallpaper gibt es nur mit der Erlaubnis „wallpaper“. */
    _wallpaperInfo(eintrag) {
        const live = window.WebWallpaper?.info?.() || null;
        const oben = this.mods.get(this._hintergrundStapel.at(-1));
        const eigenes = oben === eintrag;
        const N = window.Nutzerspeicher, aktuell = N?.hintergrundLaden?.() || {};
        const typ = oben ? oben.hintergrundTyp : aktuell.type;
        const name = live?.name || window.WebWallpaper?.mods.get(oben?.hintergrundUrl)?.name || (!oben && N?.ladeWallpaperListe?.().find(w => w.id === aktuell.wallpaperId)?.name) || null;
        return {
            art: live?.art || (typ === 'video' ? 'video' : 'bild'),
            name: eigenes || this.darf(eintrag, 'wallpaper') ? name : null,
            eigenes, live: Boolean(live), pausiert: Boolean(live?.pausiert), fps: live?.fps || 0
        };
    },

    /** Ereignis „wallpaper“ – ein Wechsel löst mehrere Meldungen aus, darum kurz sammeln und nur Änderungen schicken. */
    _wallpaperMelden() {
        window.clearTimeout(this._wallpaperTimer);
        this._wallpaperTimer = window.setTimeout(() => this.mods.forEach(eintrag => {
            if (!eintrag.worker || !eintrag.abos.has('wallpaper')) return;
            const daten = this._wallpaperInfo(eintrag), neu = JSON.stringify(daten);
            if (eintrag.wallpaperZuletzt === neu) return;
            eintrag.wallpaperZuletzt = neu;
            eintrag.worker.postMessage({ typ: 'ereignis', name: 'wallpaper', daten });
        }), 150);
    },

    /** Wallpaper des Nutzers wechseln. Ein Hintergrund dieser Mod macht dafür Platz. */
    async _wallpaperWaehlen(eintrag, id) {
        const N = window.Nutzerspeicher;
        const stapel = this._hintergrundStapel, index = stapel.indexOf(eintrag.id);
        if (index >= 0) stapel.splice(index, 1);
        eintrag.hintergrundUrl = '';
        window.WebWallpaper?.modEntfernen(eintrag.id);
        if (!await N.setzeWallpaperAlsAktiv(id)) throw new Error('Das Wallpaper konnte nicht geladen werden.');
        if (document.querySelector('.Hg-karte')) window.EinstellungenHintergrund?._renderWallpaperListe?.();
        const w = N.ladeWallpaperListe().find(x => x.id === id);
        return { id, name: String(w?.name || 'Wallpaper') };
    },

    _absturz(eintrag, grund) {
        if (!eintrag.worker) return;
        this._beenden(eintrag);
        if (eintrag.laeuftSeit && performance.now() - eintrag.laeuftSeit >= this.STABIL_MS) eintrag.abstuerze = 0;
        eintrag.abstuerze += 1;
        this._log(eintrag, 'fehler', `Beendet (${eintrag.abstuerze}. Absturz): ${grund}`);
        const name = eintrag.paket.manifest.name;
        if (eintrag.paket.manifest.spiel) { // nicht von selbst neu starten: Das Fenster fragt nach
            eintrag.halt = 'spielabsturz';
            this._setStatus(eintrag, 'fehler', `Abgestürzt: ${grund}`);
            window.AstrieSpiel?.absturz(eintrag.id, grund);
            this._pumpePlanen();
            return;
        }
        const bleibtAus = eintrag.abstuerze >= this.MAX_ABSTUERZE;
        if (bleibtAus) eintrag.halt = 'abstuerze';
        else eintrag.naechsterStart = performance.now() + 1500 * eintrag.abstuerze; // die Warteschlange wartet so lange
        this._setStatus(eintrag, 'fehler', `Abgestürzt: ${grund}${bleibtAus ? ` – ${eintrag.abstuerze}× abgestürzt, bleibt aus bis „Neu starten“` : ''}`);
        // Stürzen viele Mods auf einmal ab (Modpack), nicht jede einzeln melden
        if (this._globalErlaubt('__absturz', [[3, 10000]])) {
            window.Popup?.toast?.(`„${name}“ wurde beendet: ${grund}`, { title: 'Mod abgestürzt', type: 'error' });
        }
        this._pumpePlanen();
    },

    // Ein Timer für alle Mods: „ping“ senden, wer zu lange nicht antwortet, wird beendet.
    // Gezählt werden nur unbeantwortete Pings, nie die Zeit seit der letzten Antwort: In versteckten Tabs läuft der
    // Timer nur noch einmal pro Minute, nach Standby oder einem Hänger der Seite noch später. Das ist nicht die
    // Schuld der Mod. Darum müssen auch mehrere Pings offen sein, nicht nur einer seit langer Zeit.
    _watchdog() {
        if (this._pingTimer) return;
        this._pingTimer = window.setInterval(() => {
            const jetzt = performance.now();
            let laufend = 0;
            this.mods.forEach(eintrag => {
                if (!eintrag.worker) return;
                laufend += 1;
                if (eintrag.pingsOffen >= this.PINGS_OHNE_ANTWORT && jetzt - eintrag.pingSeit >= this.WATCHDOG_MS) {
                    this._absturz(eintrag, `reagiert seit ${Math.round(this.WATCHDOG_MS / 1000)} s nicht (Endlosschleife?)`);
                    return;
                }
                if (!eintrag.pingsOffen) eintrag.pingSeit = jetzt;
                eintrag.pingsOffen += 1;
                eintrag.worker.postMessage({ typ: 'ping', zeit: jetzt });
            });
            if (!laufend) {
                window.clearInterval(this._pingTimer);
                this._pingTimer = null;
            }
        }, this.PING_MS);
    },

    _nachricht(eintrag, worker, msg) {
        if (eintrag.worker !== worker) return;
        if (this._zuViel(eintrag, 'nachrichten', this.NACHRICHTEN_PRO_S)) {
            this._absturz(eintrag, `schickt mehr als ${this.NACHRICHTEN_PRO_S} Nachrichten pro Sekunde`);
            return;
        }
        switch (msg.typ) {
            case 'pong':
                eintrag.pingsOffen = 0;
                break;
            case 'bereit': {
                eintrag.pingsOffen = 0;
                eintrag.laeuftSeit = performance.now();
                const sekunden = (performance.now() - eintrag.startZeit) / 1000;
                this._setStatus(eintrag, 'laeuft', sekunden >= 0.05 ? `Läuft (Start ${sekunden.toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: 1 })} s)` : 'Läuft');
                this._startFertig(eintrag);
                if (eintrag.paket.manifest.spiel) window.AstrieSpiel?.bereit(eintrag.id);
                this._pumpePlanen(); // wer auf diese Mod gewartet hat, darf jetzt
                this._anMods('mod.gestartet', { id: eintrag.id, name: eintrag.paket.manifest.name }, eintrag);
                break;
            }
            case 'log':
                if (this._zuViel(eintrag, 'log', this.LOG_PRO_S)) return;
                this._log(eintrag, ['info', 'warn', 'fehler'].includes(msg.stufe) ? msg.stufe : 'info', String(msg.text ?? ''));
                break;
            case 'fehler':
                if (this._zuViel(eintrag, 'fehler', this.LOG_PRO_S)) return;
                this._log(eintrag, 'fehler', String(msg.text ?? ''));
                if (msg.stack) console.debug(`[Mod ${eintrag.id}]`, msg.stack);
                break;
            case 'startfehler':
                eintrag.halt = 'startfehler'; // nicht von selbst wiederholen – „Neu starten“ in der Karte
                this._beenden(eintrag);
                this._setStatus(eintrag, 'fehler', eintrag.logs.at(-1)?.text || 'Start fehlgeschlagen');
                if (eintrag.paket.manifest.spiel) window.AstrieSpiel?.absturz(eintrag.id, eintrag.status);
                break;
            case 'spiel':
                if (eintrag.paket.manifest.spiel) window.AstrieSpiel?.vonMod(eintrag.id, msg);
                break;
            case 'absturz': // C++: Speicherfehler, abort() … – danach ist die Mod nicht mehr zu gebrauchen
                this._absturz(eintrag, String(msg.grund ?? '').slice(0, 300) || 'Absturz');
                break;
            case 'abo':
                if (typeof msg.name !== 'string') return;
                if (msg.an) eintrag.abos.add(msg.name);
                else eintrag.abos.delete(msg.name);
                if (msg.name === 'geschuettelt') this._schuettelnAnpassen();
                break;
            case 'aufruf':
                this._aufruf(eintrag, worker, msg);
                break;
            case 'gestoppt':
                eintrag.stopp?.fertig();
                break;
        }
    },

    /** Zählt mit: Ist `art` in der laufenden Sekunde schon öfter als `grenze` vorgekommen? Billig, läuft pro Nachricht. */
    _zuViel(eintrag, art, grenze) {
        const jetzt = performance.now();
        let f = eintrag.flut.get(art);
        if (!f) eintrag.flut.set(art, f = { seit: jetzt, zahl: 0 });
        if (jetzt - f.seit >= 1000) { f.seit = jetzt; f.zahl = 0; }
        f.zahl += 1;
        return f.zahl > grenze;
    },

    async _aufruf(eintrag, worker, { id, methode, args }) {
        const antwort = daten => { if (eintrag.worker === worker) worker.postMessage({ typ: 'antwort', id, ...daten }); };
        const api = this.API[methode];
        try {
            if (!api) throw new Error(`Unbekannte Funktion astrie.${methode}`);
            if (api.erlaubnis) this._pruefeErlaubnis(eintrag, api.erlaubnis);
            const global = this.GLOBAL_LIMITS[methode];
            if (global && !this._globalFrei(global, methode)) {
                throw new Error(`astrie.${methode}: Alle Mods zusammen dürfen das gerade nicht öfter (${global.map(([n, ms]) => `${n}× pro ${ms / 1000} s`).join(', ')}).`);
            }
            if (api.limit) this._pruefeLimit(eintrag, methode, api.limit);
            if (global) this._globalErlaubt(methode, global);
            const wert = await api.run.call(this, eintrag, ...(Array.isArray(args) ? args : []));
            antwort({ ok: true, wert: wert === undefined ? null : wert });
        } catch (error) {
            antwort({ ok: false, fehler: error.message || String(error) });
        }
    },

    // ------------------------------------------------------------------ Erlaubnisse

    schalter() {
        const gespeichert = window.Nutzerspeicher?.getSetting?.(this.EINSTELLUNG, {}) || {};
        const werte = {};
        Object.keys(this.ERLAUBNISSE).forEach(key => { werte[key] = gespeichert[key] !== false; });
        return werte;
    },

    setSchalter(key, an) {
        const werte = this.schalter();
        werte[key] = Boolean(an);
        window.Nutzerspeicher?.setSetting?.(this.EINSTELLUNG, werte);
        this._renderSchalter();
        // Ausgeschaltet wirkt sofort, nicht erst beim nächsten Aufruf der Mod
        const avatar = window.AstrieAvatar;
        if (!werte.kamera) avatar?.trackingUmschalten(false, 'einstellungen');
        if (!werte.mikrofon) {
            avatar?.mikrofonUmschalten(false, 'einstellungen');
            avatar?.untertitelUmschalten?.(false, 'einstellungen').catch(() => {});
        }
        if (!werte.avatar && avatar?.besitzer) avatar.entfernen();
        if (key === 'desktop' || key === 'spiel') this._verknuepfungenGeaendert();
        if (key === 'spiel' && !werte.spiel) window.AstrieSpiel?.alleSchliessen();
        if (key === 'widget') this._widgetsGeaendert();
        if (key === 'audio') {
            this._klangGeaendert();
            if (!werte.audio) this.mods.forEach(eintrag => { eintrag.toene.forEach(ton => ton.pause()); eintrag.toene.clear(); });
        }
        if (key === 'hintergrund' && !werte.hintergrund) {
            // Von unten nach oben: So blitzt nicht kurz der Hintergrund der nächsten Mod auf.
            [...this._hintergrundStapel].forEach(id => {
                const eintrag = this.mods.get(id);
                if (!eintrag) return;
                eintrag.wallpaperLauf = (eintrag.wallpaperLauf || 0) + 1; // noch ladende Wallpaper verwerfen
                this._hintergrundFreigeben(eintrag);
            });
        }
    },

    darf(eintrag, erlaubnis) {
        return eintrag.paket.manifest.erlaubnisse.includes(erlaubnis) && this.schalter()[erlaubnis];
    },

    _pruefeErlaubnis(eintrag, erlaubnis) {
        const info = this.ERLAUBNISSE[erlaubnis];
        if (!eintrag.paket.manifest.erlaubnisse.includes(erlaubnis)) {
            throw new Error(`Erlaubnis „${erlaubnis}“ fehlt in mod.json.`);
        }
        if (!this.schalter()[erlaubnis]) {
            throw new Error(`„${info.name}“ ist in den Einstellungen für alle Mods ausgeschaltet.`);
        }
    },

    // limit = [anzahl, zeitfensterMs]
    _pruefeLimit(eintrag, methode, [anzahl, fenster]) {
        const jetzt = performance.now();
        const liste = (eintrag.limits.get(methode) || []).filter(t => jetzt - t < fenster);
        if (liste.length >= anzahl) throw new Error(`astrie.${methode}: höchstens ${anzahl}× pro ${fenster / 1000} s.`);
        liste.push(jetzt);
        eintrag.limits.set(methode, liste);
    },

    /** Passt noch ein Aufruf in alle Fenster von `grenzen`? (ohne zu zählen) */
    _globalFrei(grenzen, schluessel) {
        const jetzt = performance.now();
        const groesstes = Math.max(...grenzen.map(([, ms]) => ms));
        const liste = (this._globalLimits.get(schluessel) || []).filter(t => jetzt - t < groesstes);
        this._globalLimits.set(schluessel, liste);
        return grenzen.every(([anzahl, ms]) => liste.filter(t => jetzt - t < ms).length < anzahl);
    },

    /** Prüfen und zählen (true = erlaubt). */
    _globalErlaubt(schluessel, grenzen) {
        if (!this._globalFrei(grenzen, schluessel)) return false;
        this._globalLimits.get(schluessel).push(performance.now());
        return true;
    },

    // ------------------------------------------------------------------ API (was Mods aufrufen können)

    API: {
        'benachrichtigen': {
            limit: [3, 10000],
            run(eintrag, titel, text) {
                window.Benachrichtigungen?.zeigen({ titel: this._text(titel, 80), text: this._text(text, 300), quelle: eintrag.paket.manifest.name });
            }
        },
        'toast': {
            limit: [5, 10000],
            run(eintrag, text, typ) {
                window.Popup?.toast?.(this._text(text, 300), {
                    title: eintrag.paket.manifest.name,
                    quelle: 'Mod',
                    type: ['info', 'success', 'warning', 'error'].includes(typ) ? typ : 'info'
                });
            }
        },
        'speicher.lesen': {
            async run(eintrag, schluessel) {
                const daten = await this._lesen('daten', this._speicherKey(eintrag.id, schluessel));
                return daten ? daten.wert : null;
            }
        },
        'speicher.schreiben': {
            limit: [60, 10000],
            async run(eintrag, schluessel, wert) {
                const key = this._speicherKey(eintrag.id, schluessel);
                let json;
                try { json = JSON.stringify(wert ?? null); } catch { throw new Error('Wert muss als JSON speicherbar sein.'); }
                if (json.length > this.GRENZEN.speicherWertBytes) throw new Error('Wert ist größer als 64 KB.');
                const alle = await this._speicherAlle(eintrag.id);
                const gesamt = alle.reduce((summe, d) => summe + (d.key === key ? 0 : d.bytes), 0) + json.length;
                if (gesamt > this.GRENZEN.speicherGesamtBytes) throw new Error('Der Speicher dieser Mod ist voll (1 MB).');
                await this._schreiben('daten', { key, mod: eintrag.id, wert: JSON.parse(json), bytes: json.length });
            }
        },
        'speicher.loeschen': {
            async run(eintrag, schluessel) {
                await this._loeschen('daten', this._speicherKey(eintrag.id, schluessel));
            }
        },
        'speicher.schluessel': {
            async run(eintrag) {
                const praefix = `${eintrag.id}\n`;
                return (await this._speicherAlle(eintrag.id)).map(d => d.key.slice(praefix.length));
            }
        },
        'audio.abspielen': {
            erlaubnis: 'audio',
            limit: [8, 2000],
            run(eintrag, name) {
                name = this._text(name, 200);
                if (eintrag.paket.manifest.spiel && window.AstrieSpiel?.stumm(eintrag.id)) return;
                const sound = this._sound();
                if (sound?.paths?.[name]) {
                    sound.play(name);
                    return;
                }
                const url = this._dateiUrl(eintrag, name, 'audio/');
                const audio = new Audio(url);
                audio.volume = Math.max(0, Math.min(1, this._sound()?.volume ?? 0.3));
                eintrag.toene.add(audio);
                audio.addEventListener('ended', () => eintrag.toene.delete(audio), { once: true });
                audio.play().catch(() => eintrag.toene.delete(audio));
            }
        },
        'hintergrund.setzen': {
            erlaubnis: 'hintergrund',
            limit: [2, 5000],
            run(eintrag, pfad) {
                const url = this._dateiUrl(eintrag, this._text(pfad, 200), 'image/');
                window.WebWallpaper?.modEntfernen(eintrag.id);
                this._hintergrundZeigen(eintrag, url, 'static');
            }
        },
        // Lebendiges Wallpaper aus dem eigenen Paket: Ordner mit project.json (Web, Szene, Video) oder eine Videodatei
        'wallpaper.setzen': {
            erlaubnis: 'hintergrund',
            limit: [2, 5000],
            async run(eintrag, pfad, werte) {
                pfad = this._text(pfad, 200).replace(/^\.?\//, '').replace(/\/+$/, '');
                const I = window.WallpaperImport, W = window.WebWallpaper;
                if (!I || !W) throw new Error('Wallpaper sind gerade nicht verfügbar.');
                const alle = Object.entries(eintrag.paket.dateien).map(([p, blob]) => ({ pfad: p, blob }));
                const dateien = alle.filter(d => d.pfad === pfad || d.pfad.startsWith(`${pfad}/`));
                if (!pfad || !dateien.length) throw new Error(`„${pfad}“ ist nicht im Mod-Paket. Erwartet wird ein Ordner mit project.json oder ein Video.`);
                const lauf = eintrag.wallpaperLauf = (eintrag.wallpaperLauf || 0) + 1, worker = eintrag.worker;
                const [w] = await I.finden(dateien);
                if (!w) throw new Error(`In „${pfad}“ fehlt eine project.json oder ein Video.`);
                if (w.status === 'fehler') throw new Error(w.grund);
                const video = w.status === 'bereit' && !w.web;
                const blob = video ? w.datei : w.vorschau || await I.ersatzbild();
                // Inzwischen beendet oder schon etwas anderes gesetzt?
                if (!eintrag.worker || eintrag.worker !== worker || lauf !== eintrag.wallpaperLauf) return null;
                const alt = eintrag.urls.get('wallpaper:');
                const url = URL.createObjectURL(blob);
                eintrag.urls.set('wallpaper:', url);
                W.modSetzen({ id: `mod:${eintrag.id}:${pfad}`, name: w.name, url, vorschau: blob, paket: w.web || null, start: werte && typeof werte === 'object' ? werte : null });
                this._hintergrundZeigen(eintrag, url, video ? 'video' : blob.type === 'image/gif' ? 'live' : 'static');
                if (alt) window.setTimeout(() => URL.revokeObjectURL(alt), 1000);
                return { name: w.name, art: w.web ? (w.web.szene ? 'szene' : 'web') : video ? 'video' : 'bild' };
            }
        },
        'wallpaper.entfernen': {
            run(eintrag) { eintrag.wallpaperLauf = (eintrag.wallpaperLauf || 0) + 1; this._hintergrundFreigeben(eintrag); }
        },
        // Regler des eigenen laufenden Wallpapers, z. B. { tempo: 80, farbe: '#ff8ec7' } → wie viele übernommen wurden
        'wallpaper.regler': {
            erlaubnis: 'hintergrund',
            limit: [40, 2000],
            run(eintrag, werte) {
                if (!werte || typeof werte !== 'object') throw new Error('astrie.wallpaper.regler({ name: wert }) erwartet ein Objekt.');
                return window.WebWallpaper?.modRegler(eintrag.id, werte) || 0;
            }
        },
        // Öffnet für den Nutzer das Zahnrad-Fenster des eigenen Wallpapers. Was er einstellt, merkt sich AstrieOS.
        'wallpaper.einstellungen': {
            erlaubnis: 'hintergrund',
            limit: [2, 5000],
            async run(eintrag) {
                const W = window.WebWallpaper, id = W?.info()?.id || '';
                if (!id.startsWith(`mod:${eintrag.id}:`)) throw new Error('Gerade läuft kein Wallpaper dieser Mod.');
                if (window.Sicherung?._d) return false;                 // es ist schon ein Fenster offen
                await W.regler(id);
                return true;
            }
        },
        'wallpaper.info': { run(eintrag) { return this._wallpaperInfo(eintrag); } },
        // Galerie des Nutzers: nur Name und Art, nie die Dateien
        'wallpaper.liste': {
            erlaubnis: 'wallpaper',
            limit: [10, 5000],
            run() {
                const aktiv = window.Nutzerspeicher?.hintergrundLaden?.().wallpaperId;
                return (window.Nutzerspeicher?.ladeWallpaperListe?.() || []).slice(0, 500).map(w => ({
                    id: String(w.id), name: this._text(w.name || 'Wallpaper', 80),
                    art: w.web ? (w.web.szene ? 'szene' : 'web') : w.type === 'video' ? 'video' : 'bild', aktiv: w.id === aktiv
                }));
            }
        },
        'wallpaper.waehlen': {
            erlaubnis: 'wallpaper',
            limit: [4, 10000],
            async run(eintrag, id) {
                const w = (window.Nutzerspeicher?.ladeWallpaperListe?.() || []).find(x => String(x.id) === this._text(id, 100));
                if (!w) throw new Error('Dieses Wallpaper gibt es nicht (mehr).');
                return this._wallpaperWaehlen(eintrag, w.id);
            }
        },
        'wallpaper.naechstes': {
            erlaubnis: 'wallpaper',
            limit: [4, 10000],
            async run(eintrag, zufall) {
                const liste = window.Nutzerspeicher?.ladeWallpaperListe?.() || [];
                if (!liste.length) return null;
                const jetzt = liste.findIndex(w => w.id === window.Nutzerspeicher.hintergrundLaden().wallpaperId);
                let i = (jetzt + 1) % liste.length;
                if (zufall && liste.length > 1) do i = Math.floor(Math.random() * liste.length); while (i === jetzt);
                return this._wallpaperWaehlen(eintrag, liste[i].id);
            }
        },
        'effekt.blitz': {
            erlaubnis: 'blitzlicht',
            limit: [4, 5000],
            run(eintrag, farbe, ms) {
                farbe = this._text(farbe, 40) || '#ffffff';
                if (!CSS.supports('color', farbe)) throw new Error(`„${farbe}“ ist keine gültige Farbe.`);
                const dauer = this._zahl(ms, 80, 1500, 300);
                const blitz = document.createElement('div');
                blitz.className = 'Astrie-mod-blitz';
                blitz.style.background = farbe;
                blitz.setAttribute('aria-hidden', 'true');
                document.body.append(blitz);
                blitz.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: dauer, easing: 'ease-out' }).finished
                    .finally(() => blitz.remove());
            }
        },
        'effekt.jumpscare': {
            erlaubnis: 'jumpscare',
            limit: [1, 30000],
            run(eintrag, bild, sound) {
                const bildUrl = this._dateiUrl(eintrag, this._text(bild, 200), 'image/');
                const ebene = document.createElement('div');
                ebene.className = 'Astrie-mod-jumpscare';
                ebene.setAttribute('aria-hidden', 'true');
                const img = document.createElement('img');
                img.src = bildUrl;
                img.alt = '';
                ebene.append(img);
                document.body.append(ebene);
                if (sound) {
                    const audio = new Audio(this._dateiUrl(eintrag, this._text(sound, 200), 'audio/'));
                    audio.volume = Math.max(0, Math.min(1, this._sound()?.volume ?? 0.3));
                    audio.play().catch(() => {});
                }
                ebene.animate([{ opacity: 0, transform: 'scale(1.25)' }, { opacity: 1, transform: 'scale(1)', offset: 0.08 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }],
                    { duration: 1100, easing: 'ease-out' }).finished.finally(() => ebene.remove());
            }
        },
        'untertitel.zeigen': {
            erlaubnis: 'untertitel',
            limit: [10, 5000],
            run(eintrag, text, ms, sprecher) {
                if (!window.Untertitel) throw new Error('Untertitel sind gerade nicht verfügbar.');
                // Sprecher = frei wählbar (z. B. Figur in der Mod), sonst der Mod-Name.
                const id = Untertitel.zeigen(this._text(text, 200), {
                    sprecher: this._text(sprecher, 40) || eintrag.paket.manifest.name,
                    dauer: this._zahl(ms, 500, 15000, 3000),
                    quelle: `mod:${eintrag.id}`
                });
                return id !== null; // false = Untertitel sind in den Einstellungen aus
            }
        },
        'dateien.liste': {
            erlaubnis: 'dateien',
            limit: [10, 10000],
            async run() {
                const dm = await this._dateimanager();
                const konto = dm.accountId();
                const eigene = (await dm.allEntries()).filter(e => e.accountId === konto);
                return eigene
                    .filter(e => !e.trashedAt && !this._privat(e, eigene))
                    .map(e => ({ id: e.id, name: e.name, ordner: e.parentId, art: e.kind === 'folder' ? 'ordner' : 'datei', typ: e.mime || null, groesse: e.size || 0 }));
            }
        },
        'dateien.lesen': {
            erlaubnis: 'dateien',
            limit: [20, 10000],
            async run(eintrag, id) {
                const dm = await this._dateimanager();
                const eigene = (await dm.allEntries()).filter(e => e.accountId === dm.accountId());
                const datei = eigene.find(e => e.id === id && !e.trashedAt && !this._privat(e, eigene));
                if (!datei || datei.kind !== 'file' || !datei.blob) throw new Error('Datei nicht gefunden.');
                const istText = /^text\/|json|xml|javascript/.test(datei.mime || '') || this._istText(datei.name) || /\.osu$/i.test(datei.name);
                if (!istText) throw new Error('Nur Textdateien können gelesen werden.');
                if (datei.size > 1024 * 1024) throw new Error('Datei ist größer als 1 MB.');
                return datei.blob.text();
            }
        },
        'widget.zeigen': {
            erlaubnis: 'widget',
            limit: [20, 10000],
            run(eintrag, inhalt, schluessel) {
                const key = this._text(schluessel, 24) || 'haupt';
                const eigene = this.widgets.get(eintrag.id) || new Map();
                if (!eigene.has(key) && eigene.size >= this.MAX_WIDGETS) throw new Error(`Höchstens ${this.MAX_WIDGETS} Widgets pro Mod.`);
                const gesamt = [...this.widgets.values()].reduce((summe, m) => summe + m.size, 0);
                if (!eigene.has(key) && gesamt >= this.MAX_WIDGETS_GESAMT) throw new Error(`Auf dem Desktop ist kein Platz mehr (alle Mods zusammen höchstens ${this.MAX_WIDGETS_GESAMT} Widgets).`);
                eigene.set(key, this._widgetDaten(eintrag, inhalt));
                this.widgets.set(eintrag.id, eigene);
                this._widgetsGeaendert();
                // Sichtbar sind Widgets auf dem lebendigen Desktop von Orbit
                return { orbit: Boolean(window.Orbit?.aktiv) };
            }
        },
        'widget.entfernen': {
            run(eintrag, schluessel) {
                const eigene = this.widgets.get(eintrag.id);
                if (!eigene) return;
                if (schluessel == null) this.widgets.delete(eintrag.id);
                else {
                    eigene.delete(this._text(schluessel, 24));
                    if (!eigene.size) this.widgets.delete(eintrag.id);
                }
                this._widgetsGeaendert();
            }
        },
        // Tastenkürzel: nur Kombinationen mit Alt (z. B. „Alt+K“, „Strg+Alt+1“) – die Mod sieht nie andere Tasten.
        'taste.kuerzel': {
            limit: [10, 10000],
            run(eintrag, kombi) {
                if (kombi == null) { this.kuerzel.delete(eintrag.id); return []; }
                const norm = this._kuerzelNorm(kombi);
                if (!norm) throw new Error('Tastenkürzel: „Alt+Taste“ mit A–Z oder 0–9, optional mit Strg/Umschalt (z. B. „Alt+K“).');
                const eigene = this.kuerzel.get(eintrag.id) || new Set();
                if (!eigene.has(norm) && eigene.size >= 4) throw new Error('Höchstens 4 Tastenkürzel pro Mod.');
                eigene.add(norm);
                this.kuerzel.set(eintrag.id, eigene);
                return [...eigene];
            }
        },
        // Vibrieren (Handy): Dauer in ms oder Muster [an, aus, an …], höchstens 8 Teile à 1 s
        'geraet.vibrieren': {
            limit: [6, 5000],
            run(eintrag, muster) {
                const teile = (Array.isArray(muster) ? muster : [muster]).slice(0, 8).map(ms => this._zahl(ms, 0, 1000, 80));
                if (!navigator.vibrate || window.Animationen?.ruhig?.()) return false;
                return navigator.vibrate(teile);
            }
        },
        // Klangkasten: eigene Instrumente – eine Ton-Datei aus dem Paket oder ein kleiner Synthesizer.
        'klang.instrument': {
            erlaubnis: 'audio',
            limit: [20, 10000],
            run(eintrag, roh) {
                if (!roh || typeof roh !== 'object') throw new Error('astrie.klang.instrument({ id, name, datei | welle }) erwartet ein Objekt.');
                const id = this._text(roh.id, 24) || 'haupt';
                if (!/^[a-z0-9][a-z0-9._-]{0,23}$/i.test(id)) throw new Error('Instrument: „id“ 1–24 Zeichen aus a–z, 0–9, . _ -');
                const eigene = this.klang.get(eintrag.id) || new Map();
                if (!eigene.has(id) && eigene.size >= this.MAX_KLANG) throw new Error(`Höchstens ${this.MAX_KLANG} Instrumente pro Mod.`);
                const gesamt = [...this.klang.values()].reduce((summe, m) => summe + m.size, 0);
                if (!eigene.has(id) && gesamt >= this.MAX_KLANG_GESAMT) throw new Error(`Im Klangkasten ist kein Platz mehr (alle Mods zusammen höchstens ${this.MAX_KLANG_GESAMT} Instrumente).`);
                const farbe = this._text(roh.farbe, 40);
                const instrument = {
                    name: this._text(roh.name, 20) || id,
                    farbe: farbe && CSS.supports('color', farbe) && !/url\(|var\(/i.test(farbe) ? farbe : null,
                    mod: eintrag.paket.manifest.name,
                    zeit: Date.now()
                };
                if (roh.datei) instrument.url = this._dateiUrl(eintrag, this._text(roh.datei, 200), 'audio/');
                else if (roh.welle && typeof roh.welle === 'object') {
                    const zahl = (wert, min, max, standard) => (Number.isFinite(Number(wert)) ? Math.min(max, Math.max(min, Number(wert))) : standard);
                    const form = ['sinus', 'rechteck', 'saege', 'dreieck'].includes(roh.welle.form) ? roh.welle.form : 'sinus';
                    instrument.welle = {
                        form,
                        frequenz: zahl(roh.welle.frequenz, 20, 4000, 220),
                        bis: roh.welle.bis == null ? null : zahl(roh.welle.bis, 20, 4000, 220),
                        dauer: zahl(roh.welle.dauer, 0.02, 2, 0.4),
                        rauschen: zahl(roh.welle.rauschen, 0, 1, 0)
                    };
                } else throw new Error('Instrument braucht „datei“ (Ton aus dem Paket) oder „welle“ ({ form, frequenz, dauer }).');
                eigene.set(id, instrument);
                this.klang.set(eintrag.id, eigene);
                this._klangGeaendert();
                return { klangkasten: Boolean(window.WindowManager?.windows?.klangkasten) };
            }
        },
        'klang.entfernen': {
            run(eintrag, id) {
                const eigene = this.klang.get(eintrag.id);
                if (!eigene) return;
                if (id == null) this.klang.delete(eintrag.id);
                else {
                    eigene.delete(this._text(id, 24));
                    if (!eigene.size) this.klang.delete(eintrag.id);
                }
                this._klangGeaendert();
            }
        },
        // Desktop-Verknüpfungen: Symbol auf dem Desktop, Klick → Ereignis „desktop.verknuepfung“ ({ id }).
        'desktop.verknuepfung': {
            erlaubnis: 'desktop',
            limit: [10, 10000],
            run(eintrag, roh) {
                if (!roh || typeof roh !== 'object') throw new Error('astrie.desktop.verknuepfung({ id, name, bild }) erwartet ein Objekt.');
                const id = this._text(roh.id, 24) || 'haupt';
                if (!/^[a-z0-9][a-z0-9._-]{0,23}$/i.test(id)) throw new Error('Verknüpfung: „id“ 1–24 Zeichen aus a–z, 0–9, . _ -');
                const eigene = this.verknuepfungen.get(eintrag.id) || new Map();
                if (!eigene.has(id) && eigene.size >= this.MAX_VERKNUEPFUNGEN) throw new Error(`Höchstens ${this.MAX_VERKNUEPFUNGEN} Verknüpfungen pro Mod.`);
                const gesamt = [...this.verknuepfungen.values()].reduce((summe, m) => summe + m.size, 0);
                if (!eigene.has(id) && gesamt >= this.MAX_VERKNUEPFUNGEN_GESAMT) throw new Error(`Auf dem Desktop ist kein Platz mehr (alle Mods zusammen höchstens ${this.MAX_VERKNUEPFUNGEN_GESAMT} Verknüpfungen).`);
                const farbe = this._text(roh.farbe, 40);
                eigene.set(id, {
                    name: this._text(roh.name, 32) || eintrag.paket.manifest.name,
                    beschreibung: this._text(roh.beschreibung, 120),
                    bild: roh.bild ? this._dateiUrl(eintrag, this._text(roh.bild, 200), 'image/') : this.coverUrl(eintrag.id) || null,
                    farbe: farbe && CSS.supports('color', farbe) && !/url\(|var\(/i.test(farbe) ? farbe : null,
                    mod: eintrag.paket.manifest.name
                });
                this.verknuepfungen.set(eintrag.id, eigene);
                this._verknuepfungenGeaendert();
            }
        },
        'desktop.entfernen': {
            run(eintrag, id) {
                const eigene = this.verknuepfungen.get(eintrag.id);
                if (!eigene) return;
                if (id == null) this.verknuepfungen.delete(eintrag.id);
                else {
                    eigene.delete(this._text(id, 24));
                    if (!eigene.size) this.verknuepfungen.delete(eintrag.id);
                }
                this._verknuepfungenGeaendert();
            }
        },
        // Avatar (Live2D, JavaScript/Astrie framework/Avatar.js). Es gibt einen Avatar; er gehört der Mod, die ihn
        // zuerst lädt, bis sie ihn entfernt oder stoppt.
        'avatar.laden': {
            erlaubnis: 'avatar',
            limit: [4, 10000],
            async run(eintrag, pfad) {
                const avatar = await this._avatar(eintrag, true);
                // Hat die Person in der Avatar-Leiste ein eigenes Modell gewählt, gewinnt das.
                const eigenes = await avatar.eigenesModell();
                const kern = this;
                const besitzer = {
                    id: eintrag.id, name: eintrag.paket.manifest.name,
                    get kamera() { return kern.darf(eintrag, 'kamera'); },
                    get mikrofon() { return kern.darf(eintrag, 'mikrofon'); },
                    // Bringt die Mod selbst ein Modell mit? Sonst überspringt „nächstes Modell“ den leeren Platz.
                    modell: pfad != null && pfad !== ''
                };
                if (eigenes) return avatar.laden(besitzer, eigenes.dateien, eigenes.einstieg, 'eigenes', eigenes.id);
                if (pfad == null || pfad === '') return avatar.laden(besitzer, [], null, 'keins');
                const einstieg = this._text(pfad, 200).replace(/^\.?\//, '');
                // .model3.json (Cubism 3–5), .model.json (Cubism 2) oder nur .moc3/.moc (Einstellungen werden erzeugt)
                if (!/\.(model3?\.json|moc3?)$/i.test(einstieg)) throw new Error('astrie.avatar.laden erwartet den Pfad einer .model3.json, .model.json, .moc3 oder .moc.');
                if (!eintrag.paket.dateien[einstieg]) throw new Error(`Datei „${einstieg}“ ist nicht im Mod-Paket.`);
                const dateien = Object.entries(eintrag.paket.dateien).map(([p, blob]) => ({ pfad: p, blob: blob.type ? blob : new Blob([blob], { type: this._mime(p) }) }));
                return avatar.laden(besitzer, dateien, einstieg, 'mod');
            }
        },
        'avatar.entfernen': {
            async run(eintrag) {
                const avatar = await this._avatar(eintrag, false);
                avatar?.entfernen(eintrag.id);
            }
        },
        'avatar.zeigen': {
            erlaubnis: 'avatar',
            limit: [10, 5000],
            async run(eintrag, an) {
                return (await this._avatar(eintrag)).zeigen(an !== false);
            }
        },
        'avatar.info': {
            erlaubnis: 'avatar',
            async run(eintrag) {
                const avatar = await this._avatar(eintrag, false);
                return avatar?.besitzer?.id === eintrag.id ? avatar.info() : { geladen: false, quelle: 'keins', sichtbar: false, tracking: false, bewegungen: {}, ausdruecke: [], bereiche: [], parameter: [] };
            }
        },
        'avatar.position': {
            erlaubnis: 'avatar',
            limit: [20, 10000],
            async run(eintrag, wo) {
                if (!wo || typeof wo !== 'object') throw new Error('astrie.avatar.position({ x, y, groesse }) erwartet ein Objekt.');
                const zahl = wert => (wert == null || wert === '' ? NaN : Number(wert)); // fehlt = bleibt wie es ist
                (await this._avatar(eintrag)).position({ x: zahl(wo.x), y: zahl(wo.y), groesse: zahl(wo.groesse) });
            }
        },
        'avatar.bewegung': {
            erlaubnis: 'avatar',
            limit: [10, 5000],
            async run(eintrag, gruppe, index) {
                return Boolean(await (await this._avatar(eintrag)).bewegung(this._text(gruppe, 60), index == null ? null : Number(index)));
            }
        },
        'avatar.ausdruck': {
            erlaubnis: 'avatar',
            limit: [10, 5000],
            async run(eintrag, name) {
                return Boolean(await (await this._avatar(eintrag)).ausdruck(name == null ? null : this._text(name, 60)));
            }
        },
        'avatar.parameter': {
            erlaubnis: 'avatar',
            limit: [60, 1000],
            async run(eintrag, werte, ms) {
                if (!werte || typeof werte !== 'object' || Array.isArray(werte)) throw new Error('astrie.avatar.parameter({ ParamAngleX: 10, … }, ms) erwartet ein Objekt.');
                const sauber = {};
                Object.entries(werte).slice(0, 32).forEach(([id, wert]) => {
                    if (!/^[A-Za-z0-9_]{1,64}$/.test(id)) throw new Error(`„${id}“ ist keine gültige Parameter-ID.`);
                    sauber[id] = wert == null ? null : this._zahl(wert, -1000, 1000, 0);
                });
                (await this._avatar(eintrag)).parameter(sauber, this._zahl(ms, 0, 60000, 0));
            }
        },
        'avatar.sprechen': {
            erlaubnis: 'avatar',
            limit: [10, 5000],
            async run(eintrag, ms) {
                (await this._avatar(eintrag)).sprechen(this._zahl(ms, 0, 15000, 1500));
            }
        },
        'avatar.schauen': {
            erlaubnis: 'avatar',
            limit: [30, 1000],
            async run(eintrag, x, y, ms) {
                const avatar = await this._avatar(eintrag);
                if (x == null) avatar.schauen(null);
                else avatar.schauen(this._zahl(x, -1, 1, 0), this._zahl(y, -1, 1, 0), this._zahl(ms, 100, 30000, 2000));
            }
        },
        'avatar.mikrofon': {
            erlaubnis: 'avatar',
            limit: [4, 10000],
            async run(eintrag, an) {
                if (an !== false) this._pruefeErlaubnis(eintrag, 'mikrofon');
                return (await this._avatar(eintrag)).mikrofonUmschalten(an !== false, 'mod');
            }
        },
        // Eigene Modelle der Person (Bibliothek in der Avatar-Leiste): nur Namen, nie die Dateien
        'avatar.modelle': {
            erlaubnis: 'avatar',
            async run(eintrag) {
                const avatar = await this._avatar(eintrag);
                return (await avatar.modelle()).map(m => ({ name: m.name, cubism: m.cubism, aktiv: m.aktiv }));
            }
        },
        // ziel: Name eines eigenen Modells, null = Modell der Mod, 'naechstes' / 'vorheriges'
        'avatar.wechseln': {
            erlaubnis: 'avatar',
            limit: [6, 10000],
            async run(eintrag, ziel) {
                const avatar = await this._avatar(eintrag);
                return avatar.wechseln(ziel == null ? null : this._text(ziel, 80), 'mod');
            }
        },
        // Toggle aus den Modell-Einstellungen schalten (an = true/false, fehlt = umschalten)
        'avatar.toggle': {
            erlaubnis: 'avatar',
            limit: [20, 5000],
            async run(eintrag, name, an) {
                return (await this._avatar(eintrag)).toggle(this._text(name, 40), an == null ? null : an !== false);
            }
        },
        // Live-Untertitel: lokale Spracherkennung; die Mod bekommt weder Ton noch Text
        'avatar.untertitel': {
            erlaubnis: 'avatar',
            limit: [4, 10000],
            async run(eintrag, an) {
                if (an !== false) this._pruefeErlaubnis(eintrag, 'mikrofon');
                return (await this._avatar(eintrag)).untertitelUmschalten(an !== false, 'mod');
            }
        },
        'avatar.tracking': {
            erlaubnis: 'avatar',
            limit: [4, 10000],
            async run(eintrag, an) {
                if (an !== false) this._pruefeErlaubnis(eintrag, 'kamera');
                return (await this._avatar(eintrag)).trackingUmschalten(an !== false, 'mod');
            }
        },
        // Mods untereinander: wer ist da, und Nachrichten auf einem Kanal (Ereignis „nachricht“ beim Empfänger).
        'mods.liste': {
            run() {
                return this.liste().map(e => ({
                    id: e.id, name: e.paket.manifest.name, version: e.paket.manifest.version,
                    laeuft: e.zustand === 'laeuft', modpack: e.paket.modpack?.id || null
                }));
            }
        },
        'mods.senden': {
            limit: [30, 1000],
            run(eintrag, kanal, daten, an) {
                kanal = this._text(kanal, 40);
                if (!/^[a-z0-9][a-z0-9._:-]{0,39}$/i.test(kanal)) throw new Error('Kanal: 1–40 Zeichen aus a–z, 0–9, . _ : -');
                let json;
                try { json = JSON.stringify(daten ?? null); } catch { throw new Error('Nachricht muss als JSON übertragbar sein.'); }
                if (json.length > this.GRENZEN.nachrichtBytes) throw new Error('Nachricht ist größer als 32 KB.');
                const ziel = an == null || an === '' ? null : this._text(an, 64);
                const nachricht = { von: eintrag.id, kanal, daten: JSON.parse(json) };
                let zugestellt = 0;
                this.mods.forEach(andere => {
                    if (andere === eintrag || !andere.worker || !andere.abos.has('nachricht')) return;
                    if (ziel && andere.id !== ziel) return;
                    andere.worker.postMessage({ typ: 'ereignis', name: 'nachricht', daten: nachricht });
                    zugestellt += 1;
                });
                return zugestellt;
            }
        },
        'tv.info': {
            run() {
                const tv = window.TVModus;
                const C = window.Controller;
                return {
                    aktiv: Boolean(tv?.aktiv),
                    groesse: tv?.groesse?.() ?? 150,
                    skala: Math.round((tv?.skala?.() ?? 1) * 100) / 100,
                    ansicht: window.TVAnsichten?.id || (tv?.aktiv ? 'startseite' : null),
                    controller: C?.namen?.() || [],
                    art: C?.pads?.size ? C.art() : null
                };
            }
        },
        'touch.info': {
            run() {
                const t = window.Touch;
                const an = Boolean(t?.aktiv);
                return {
                    aktiv: an,
                    design: an ? t.design : null,                         // 'material' | 'orbit' | 'sticker' | 'expressive'
                    designName: an ? t.DESIGNS?.[t.design]?.name || null : null,
                    modus: t?.modus?.() || 'auto',                        // Einstellung: 'auto' | 'an' | 'aus'
                    appOffen: an && Boolean(t.appOffen?.()),
                    geteilt: an && Boolean(t.geteilt),
                    dunkel: an && Boolean(t.istDunkel?.()),                // dunkles Farbschema gerade aktiv?
                    schema: t?.schema?.() || 'system',                   // Einstellung: 'system' | 'hell' | 'dunkel'
                    hochkant: window.innerHeight >= window.innerWidth
                };
            }
        },
        'system.info': {
            run() {
                return {
                    astrieVersion: document.querySelector('meta[name="astrieos-version"]')?.content || null,
                    apiVersion: this.API_VERSION,
                    mods: [...this.mods.values()].filter(e => e.zustand === 'laeuft').length,
                    sprache: navigator.language,
                    renderModus: window.AstrieRender?.mode || 'normal',
                    desktop: window.Orbit?.modus?.() === 'orbit' ? 'orbit' : 're-ive',
                    touch: Boolean(window.Touch?.aktiv),
                    lautstaerke: window.Nutzerspeicher?.audioSetting?.('musicVolume') ?? null,
                    // Ortszeit von AstrieOS (os.date in Lua kennt die Zeitzone nicht immer)
                    uhrzeit: new Date().toTimeString().slice(0, 5),
                    datum: new Date().toLocaleDateString('sv-SE'),
                    wochentag: new Date().getDay(),
                    erlaubnisse: this.schalter()
                };
            }
        }
    },

    /**
     * Avatar.js bei Bedarf laden. `uebernehmen` = die Mod darf den freien Avatar bekommen (avatar.laden);
     * sonst muss er ihr schon gehören. `false` als zweites Argument: nicht laden, nur nachsehen.
     */
    async _avatar(eintrag, uebernehmen) {
        if (uebernehmen === false && !window.AstrieAvatar) return null;
        if (!window.AstrieAvatar) {
            if (!this._avatarSkript) {
                this._avatarSkript = new Promise((ok, fehler) => {
                    const s = document.createElement('script');
                    s.src = this.AVATAR_URL;
                    s.onload = ok;
                    s.onerror = () => { this._avatarSkript = null; fehler(new Error('Der Avatar ist gerade nicht verfügbar.')); };
                    document.head.append(s);
                });
            }
            await this._avatarSkript;
        }
        const avatar = window.AstrieAvatar;
        const besitzer = avatar.besitzer;
        if (besitzer && besitzer.id !== eintrag.id) {
            if (uebernehmen === false) return null;
            throw new Error(`Der Avatar gehört gerade der Mod „${besitzer.name}“.`);
        }
        if (!besitzer && !uebernehmen) {
            if (uebernehmen === false) return null;
            throw new Error('Es ist kein Avatar geladen – zuerst astrie.avatar.laden(…).');
        }
        return avatar;
    },

    /** Alle Desktop-Verknüpfungen: [{ modId, id, name, bild, … }] */
    alleVerknuepfungen() {
        const liste = [];
        this.verknuepfungen.forEach((eigene, modId) => {
            const eintrag = this.mods.get(modId);
            if (!eintrag || !this.darf(eintrag, 'desktop')) return; // Schalter „Desktop erlaubnis“ aus
            eigene.forEach((daten, id) => liste.push({ modId, id, ...daten }));
        });
        // Spiele haben immer ein Symbol: Sie laufen ja noch nicht und könnten selbst keins anlegen.
        this.mods.forEach(eintrag => {
            const { manifest, aktiv } = eintrag.paket;
            if (!manifest.spiel || !aktiv || !this.darf(eintrag, 'spiel')) return;
            liste.push({ modId: eintrag.id, id: this.SPIEL_SYMBOL, name: manifest.name, beschreibung: manifest.beschreibung, bild: this.coverUrl(eintrag.id) || null, farbe: null, mod: manifest.name });
        });
        return liste;
    },

    _verknuepfungenGeaendert() {
        window.dispatchEvent(new CustomEvent('astrie-mod-verknuepfungen'));
    },

    /** Klick auf eine Verknüpfung → Ereignis „desktop.verknuepfung“ an genau diese Mod. */
    verknuepfungOeffnen(modId, id) {
        if (id === this.SPIEL_SYMBOL) return Boolean(window.AstrieSpiel?.oeffnen(modId));
        return this._anEine(modId, 'desktop.verknuepfung', { id: String(id) });
    },

    /** 🔐 Privat im Dateimanager (auch über einen privaten Ordner) – sehen Mods nie. */
    _privat(eintrag, alle) {
        const nachId = new Map(alle.map(e => [e.id, e]));
        for (let x = eintrag, n = 0; x && n < 64; x = nachId.get(x.parentId), n++) if (x.privat) return true;
        return false;
    },

    /** Widget-Inhalt prüfen: nur Text, Zahlen, Farben und Bilder aus dem eigenen Paket – nie HTML. */
    _widgetDaten(eintrag, roh) {
        if (!roh || typeof roh !== 'object') throw new Error('astrie.widget.zeigen({ titel, zahl, zeilen, … }) erwartet ein Objekt.');
        const farbe = this._text(roh.farbe, 40);
        const fortschritt = Number(roh.fortschritt);
        return {
            titel: this._text(roh.titel, 40) || eintrag.paket.manifest.name,
            untertitel: this._text(roh.untertitel, 80),
            zahl: roh.zahl == null || roh.zahl === '' ? null : this._text(typeof roh.zahl === 'number' ? roh.zahl.toLocaleString((window.Sprache?.locale || 'de-DE')) : roh.zahl, 16),
            einheit: this._text(roh.einheit, 20),
            zeilen: (Array.isArray(roh.zeilen) ? roh.zeilen : []).slice(0, 5).map(z => (z && typeof z === 'object'
                ? { text: this._text(z.text, 60), wert: this._text(z.wert == null ? '' : z.wert, 24) }
                : { text: this._text(z, 60), wert: '' })).filter(z => z.text || z.wert),
            fortschritt: roh.fortschritt == null || !Number.isFinite(fortschritt) ? null : Math.max(0, Math.min(1, fortschritt)),
            farbe: farbe && CSS.supports('color', farbe) && !/url\(|var\(/i.test(farbe) ? farbe : null,
            bild: roh.bild ? this._dateiUrl(eintrag, this._text(roh.bild, 200), 'image/') : null,
            knoepfe: (Array.isArray(roh.knoepfe) ? roh.knoepfe : []).slice(0, 3).map(k => ({ id: this._text(k?.id, 24), text: this._text(k?.text, 24) })).filter(k => k.id && k.text),
            mod: eintrag.paket.manifest.name,
            zeit: Date.now()
        };
    },

    /** Alle Widgets für die Anzeige: [{ modId, schluessel, ...daten }] */
    alleWidgets() {
        const liste = [];
        this.widgets.forEach((eigene, modId) => {
            const eintrag = this.mods.get(modId);
            if (!eintrag || !this.darf(eintrag, 'widget')) return; // Schalter aus: weg, beim Einschalten wieder da
            eigene.forEach((daten, schluessel) => liste.push({ modId, schluessel, ...daten }));
        });
        return liste;
    },

    /** „alt+k“, „Strg + Alt + 1“ → „Alt+K“ / „Strg+Alt+1“ (null, wenn nicht erlaubt) */
    _kuerzelNorm(roh) {
        const teile = String(roh || '').split('+').map(t => t.trim().toLowerCase()).filter(Boolean);
        const taste = teile.pop();
        if (!taste || !/^[a-z0-9]$/.test(taste)) return null;
        const mods = new Set(teile.map(t => ({ ctrl: 'strg', control: 'strg', shift: 'umschalt' }[t] || t)));
        if (!mods.has('alt') || [...mods].some(t => !['strg', 'alt', 'umschalt'].includes(t))) return null;
        return [mods.has('strg') && 'Strg', 'Alt', mods.has('umschalt') && 'Umschalt', taste.toUpperCase()].filter(Boolean).join('+');
    },

    _tastenkuerzel(event) {
        if (!this.kuerzel.size || !event.altKey || event.repeat) return;
        if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        const taste = /^(Key|Digit)([A-Z0-9])$/.exec(event.code || '')?.[2];
        if (!taste) return;
        const kombi = [event.ctrlKey && 'Strg', 'Alt', event.shiftKey && 'Umschalt', taste].filter(Boolean).join('+');
        let getroffen = false;
        this.kuerzel.forEach((eigene, modId) => {
            if (eigene.has(kombi) && this._anEine(modId, 'tastenkuerzel', { kombi })) getroffen = true;
        });
        if (getroffen) event.preventDefault();
    },

    /**
     * Schütteln erkennen. Der Sensor läuft nur, solange eine laufende Mod „geschuettelt“ abonniert hat – sonst weckt er
     * am Handy die Seite bis zu 60-mal pro Sekunde für nichts. Nach jeder Änderung an Abos oder Workern aufrufen.
     */
    _schuettelnAnpassen() {
        if (!('DeviceMotionEvent' in window)) return;
        const noetig = this.liste().some(e => e.worker && e.abos.has('geschuettelt'));
        if (noetig === Boolean(this._schuettelHorcher)) return;
        if (!noetig) {
            window.removeEventListener('devicemotion', this._schuettelHorcher);
            this._schuettelHorcher = null;
            return;
        }
        let letzte = null, zuletzt = 0;
        this._schuettelHorcher = event => {
            const a = event.accelerationIncludingGravity;
            if (!a || a.x == null) return;
            const jetzt = [a.x, a.y, a.z];
            if (letzte) {
                const ruck = Math.hypot(jetzt[0] - letzte[0], jetzt[1] - letzte[1], jetzt[2] - letzte[2]);
                const zeit = performance.now();
                if (ruck > 22 && zeit - zuletzt > 1200) {
                    zuletzt = zeit;
                    window.dispatchEvent(new CustomEvent('astrie-geschuettelt', { detail: { staerke: Math.round(ruck) } }));
                }
            }
            letzte = jetzt;
        };
        window.addEventListener('devicemotion', this._schuettelHorcher);
    },

    /** Alle Mod-Instrumente für den Klangkasten: [{ modId, id, name, farbe, url | welle, mod }] */
    klangInstrumente() {
        const liste = [];
        this.klang.forEach((eigene, modId) => {
            const eintrag = this.mods.get(modId);
            if (!eintrag || !this.darf(eintrag, 'audio')) return;
            eigene.forEach((daten, id) => liste.push({ modId, id, ...daten }));
        });
        return liste;
    },

    _klangGeaendert() {
        window.dispatchEvent(new CustomEvent('astrie-klang-instrumente'));
    },

    _widgetsGeaendert() {
        window.dispatchEvent(new CustomEvent('astrie-mod-widgets'));
    },

    /** Klick auf einen Widget-Knopf → Ereignis „widget.knopf“ an genau diese Mod. */
    widgetKnopf(modId, schluessel, knopf) {
        const eintrag = this.mods.get(modId);
        if (!eintrag?.worker || !eintrag.abos.has('widget.knopf')) return false;
        eintrag.worker.postMessage({ typ: 'ereignis', name: 'widget.knopf', daten: { widget: String(schluessel), knopf: String(knopf) } });
        return true;
    },

    _text(wert, max) {
        return String(wert ?? '').slice(0, max);
    },

    _zahl(wert, min, max, standard) {
        const zahl = Number(wert);
        return Number.isFinite(zahl) ? Math.max(min, Math.min(max, zahl)) : standard;
    },

    _speicherKey(id, schluessel) {
        if (typeof schluessel !== 'string' || !schluessel || schluessel.length > 128) throw new Error('Schlüssel muss ein Text mit 1–128 Zeichen sein.');
        return `${id}\n${schluessel}`;
    },

    // Soundeffekt.js legt `const Sound` an – das hängt nicht an window.
    _sound() {
        return typeof Sound !== 'undefined' ? Sound : null;
    },

    // Blob-URL für eine Datei aus dem Mod-Paket (Bilder, Töne). `art` = erwarteter MIME-Anfang.
    _dateiUrl(eintrag, pfad, art) {
        pfad = pfad.replace(/^\.?\//, '');
        const blob = eintrag.paket.dateien[pfad];
        if (!blob) throw new Error(`Datei „${pfad}“ ist nicht im Mod-Paket.`);
        const typ = blob.type || this._mime(pfad);
        if (art && !typ.startsWith(art)) throw new Error(`„${pfad}“ ist keine ${art === 'image/' ? 'Bild' : 'Audio'}-Datei.`);
        if (!eintrag.urls.has(pfad)) eintrag.urls.set(pfad, URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: typ })));
        return eintrag.urls.get(pfad);
    },

    async _dateimanager() {
        if (!window.Dateinmanager) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Dateimanager.js');
        if (!window.Dateinmanager) throw new Error('Der Dateimanager ist gerade nicht verfügbar.');
        return window.Dateinmanager;
    },

    // ------------------------------------------------------------------ Ereignisse

    _weiterleiten(info, detail) {
        const daten = {};
        if (detail && typeof detail === 'object') {
            info.felder.forEach(feld => {
                const wert = detail[feld];
                if (['string', 'number', 'boolean'].includes(typeof wert)) daten[feld] = wert;
            });
        }
        this.mods.forEach(eintrag => {
            if (info.erlaubnis && !this.darf(eintrag, info.erlaubnis)) return;
            if (eintrag.worker && eintrag.abos.has(info.name)) {
                eintrag.worker.postMessage({ typ: 'ereignis', name: info.name, daten });
            }
        });
    },

    // ------------------------------------------------------------------ Log & Status

    _log(eintrag, stufe, text) {
        eintrag.logs.push({ zeit: Date.now(), stufe, text });
        if (eintrag.logs.length > this.GRENZEN.logZeilen) eintrag.logs.shift();
        const ausgabe = stufe === 'fehler' ? console.warn : stufe === 'warn' ? console.warn : console.info;
        ausgabe(`[Mod ${eintrag.id}] ${text}`);
        this._renderLog(eintrag);
    },

    _setStatus(eintrag, zustand, status) {
        eintrag.zustand = zustand;
        eintrag.status = status;
        this._renderAlle();
    },

    /** Wie _setStatus, zeichnet aber nur neu, wenn sich etwas geändert hat (Warteschlange läuft oft). */
    _setStatusLeise(eintrag, zustand, status) {
        if (eintrag.zustand === zustand && eintrag.status === status) return;
        this._setStatus(eintrag, zustand, status);
    },

    // ------------------------------------------------------------------ Datenbank

    _oeffnen() {
        if (this._db) return Promise.resolve(this._db);
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.DB_NAME, this.DB_VERSION);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains('pakete')) db.createObjectStore('pakete', { keyPath: 'id' });
                if (!db.objectStoreNames.contains('daten')) db.createObjectStore('daten', { keyPath: 'key' });
            };
            request.onsuccess = () => {
                this._db = request.result;
                this._db.onversionchange = () => { this._db?.close(); this._db = null; };
                resolve(this._db);
            };
            request.onerror = () => reject(request.error || new Error('IndexedDB ist nicht verfügbar.'));
        });
    },

    async _tx(store, modus, arbeit) {
        const db = await this._oeffnen();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(store, modus);
            const request = arbeit(tx.objectStore(store));
            tx.oncomplete = () => resolve(request?.result);
            tx.onerror = () => reject(tx.error || new Error('Speichern fehlgeschlagen.'));
            tx.onabort = () => reject(tx.error || new Error('Speichern abgebrochen (Speicher voll?).'));
        });
    },

    _alle(store) { return this._tx(store, 'readonly', s => s.getAll()); },
    _lesen(store, key) { return this._tx(store, 'readonly', s => s.get(key)); },
    _schreiben(store, wert) { return this._tx(store, 'readwrite', s => s.put(wert)); },
    _loeschen(store, key) { return this._tx(store, 'readwrite', s => s.delete(key)); },

    /**
     * An/Aus und Reihenfolge liegen getrennt vom Paket: Sonst schriebe jeder Klick alle Dateien der Mod neu (bis 4 GB).
     * Sie stehen in „daten“ unter einem Schlüssel, den keine Mod haben kann (ihre fangen mit der Mod-ID an). `stand`
     * bindet sie an genau dieses Paket: Wird es ersetzt (Update, Setup, Sicherung), gilt wieder, was im Paket steht.
     */
    _zustandSpeichern(eintraege = this.liste()) {
        return this._tx('daten', 'readwrite', store => {
            eintraege.forEach(({ paket }) => store.put({
                key: this.ZUSTAND + paket.id, id: paket.id, aktiv: paket.aktiv, reihenfolge: paket.reihenfolge, stand: paket.aktualisiertAm || 0
            }));
        });
    },

    async _zustaendeLesen() {
        const liste = await this._tx('daten', 'readonly', s => s.getAll(IDBKeyRange.bound(this.ZUSTAND, `${this.ZUSTAND}\uffff`)));
        return new Map(liste.map(z => [z.id, z]));
    },

    _speicherAlle(id) {
        return this._tx('daten', 'readonly', s => s.getAll(IDBKeyRange.bound(`${id}\n`, `${id}\n￿`)));
    },

    _speicherLeeren(id) {
        return this._tx('daten', 'readwrite', s => s.delete(IDBKeyRange.bound(`${id}\n`, `${id}\n￿`)));
    },

    // ------------------------------------------------------------------ Einstellungen

    _bindEinstellungen() {
        Object.entries(this.ERLAUBNISSE).forEach(([key, info]) => {
            const knopf = document.getElementById(info.schalter)?.closest('.Placeholder-btn');
            if (!knopf || knopf.dataset.modSchalter) return;
            knopf.dataset.modSchalter = key;
            knopf.setAttribute('role', 'switch');
            knopf.tabIndex = 0;
            const umschalten = () => {
                this.setSchalter(key, !this.schalter()[key]);
                this._sound()?.play?.('default-select');
            };
            knopf.addEventListener('click', umschalten);
            knopf.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); umschalten(); }
            });
        });
        const installieren = document.querySelector('[data-mod-installieren]');
        const eingabe = document.querySelector('[data-mod-datei]');
        if (installieren && eingabe && !installieren.dataset.bound) {
            installieren.dataset.bound = 'true';
            installieren.addEventListener('click', () => eingabe.click());
            eingabe.addEventListener('change', async () => {
                const datei = eingabe.files?.[0];
                eingabe.value = '';
                if (!datei) return;
                try {
                    const id = await this.installieren(datei);
                    if (id) window.Popup?.toast?.(`„${this.installiertName(id)}“ ist installiert.`, { title: this.mods.has(id) ? 'Mod installiert' : 'Modpack installiert', type: 'success' });
                } catch (error) {
                    console.warn('[Mods] Installation fehlgeschlagen:', error);
                    window.Popup?.alert?.(error.message, { title: 'Mod konnte nicht installiert werden', type: 'error' });
                }
            });
        }
        this._renderSchalter();
        this._renderListe();
    },

    _renderSchalter() {
        const werte = this.schalter();
        Object.entries(this.ERLAUBNISSE).forEach(([key, info]) => {
            const span = document.getElementById(info.schalter);
            if (!span) return;
            span.textContent = werte[key] ? 'an' : 'aus';
            span.closest('.Placeholder-btn')?.setAttribute('aria-checked', String(werte[key]));
        });
    },

    _renderAlle() {
        this._renderListe();
        window.dispatchEvent(new CustomEvent('astrie-mods-changed'));
        this.mods.forEach(eintrag => {
            const { manifest } = eintrag.paket;
            window.DebugMenu?.registerModule?.({
                id: `mod:${eintrag.id}`,
                name: manifest.name,
                version: manifest.version,
                status: `${this.SPRACHEN[manifest.sprache]} · ${eintrag.status}`,
                description: manifest.beschreibung || `von ${manifest.autor}`
            });
        });
    },

    _renderListe() {
        const liste = document.querySelector('[data-mod-liste]');
        if (!liste) return;
        if (!this.mods.size) {
            const leer = document.createElement('p');
            leer.className = 'Mod-leer';
            leer.textContent = 'Noch keine Mods installiert. Eine Mod ist eine .zip-Datei mit mod.json.';
            liste.replaceChildren(leer);
            return;
        }
        liste.replaceChildren(...[...this.mods.values()].map(eintrag => this._renderKarte(eintrag)));
    },

    _renderKarte(eintrag) {
        const { manifest } = eintrag.paket;
        const karte = document.createElement('article');
        karte.className = 'Mod-karte';
        karte.dataset.zustand = eintrag.zustand;
        karte.dataset.mod = eintrag.id;

        const kopf = document.createElement('div');
        kopf.className = 'Mod-kopf';
        const titel = document.createElement('strong');
        titel.textContent = manifest.name;
        const meta = document.createElement('small');
        const pack = eintrag.paket.modpack;
        meta.textContent = `${manifest.version} · ${this.SPRACHEN[manifest.sprache]} · ${manifest.autor}${pack ? ` · Modpack „${pack.name}“` : ''}`;
        const status = document.createElement('span');
        status.className = 'Mod-status';
        status.textContent = eintrag.status;
        kopf.append(titel, meta, status);

        const knoepfe = document.createElement('div');
        knoepfe.className = 'Mod-knoepfe';
        const knopf = (text, aktion, gefahr = false) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = gefahr ? 'Placeholder-d-btn' : 'Placeholder-btn';
            button.textContent = text;
            button.addEventListener('click', aktion);
            knoepfe.append(button);
        };
        if (manifest.spiel && eintrag.paket.aktiv) knopf('Spielen', () => window.AstrieSpiel?.oeffnen(eintrag.id));
        knopf(eintrag.paket.aktiv ? 'Ausschalten' : 'Einschalten', () => this.setAktiv(eintrag.id, !eintrag.paket.aktiv));
        if (eintrag.paket.aktiv) knopf('Neu starten', () => this.neuStarten(eintrag.id));
        knopf('Entfernen', async () => {
            const ok = window.Popup?.confirm
                ? await window.Popup.confirm(`„${manifest.name}“ und alle gespeicherten Daten der Mod entfernen?`, { title: 'Mod entfernen', confirmLabel: 'Entfernen', danger: true, type: 'warning' })
                : window.confirm(`„${manifest.name}“ entfernen?`);
            if (ok) this.entfernen(eintrag.id);
        }, true);
        if (pack) {
            knopf('Ganzes Modpack entfernen', async () => {
                const anzahl = this.modpacks().find(p => p.id === pack.id)?.mods.length || 0;
                const ok = window.Popup?.confirm
                    ? await window.Popup.confirm(`Modpack „${pack.name}“ mit ${anzahl} Mods und allen gespeicherten Daten entfernen?`, { title: 'Modpack entfernen', confirmLabel: 'Alle entfernen', danger: true, type: 'warning' })
                    : window.confirm(`Modpack „${pack.name}“ entfernen?`);
                if (ok) this.modpackEntfernen(pack.id);
            }, true);
        }

        const erlaubnisse = document.createElement('p');
        erlaubnisse.className = 'Mod-erlaubnisse';
        const schalter = this.schalter();
        erlaubnisse.textContent = manifest.erlaubnisse.length
            ? `Darf: ${manifest.erlaubnisse.map(e => `${this.ERLAUBNISSE[e].name}${schalter[e] ? '' : ' (global aus)'}`).join(', ')}`
            : 'Keine besonderen Erlaubnisse';

        const log = document.createElement('pre');
        log.className = 'Mod-log';
        log.hidden = !eintrag.logs.length;
        log.textContent = this._logText(eintrag);

        karte.append(kopf, erlaubnisse, knoepfe, log);
        return karte;
    },

    _logText(eintrag) {
        const zeichen = { info: '·', warn: '!', fehler: '✕' };
        return eintrag.logs.slice(-6).map(l => `${zeichen[l.stufe] || '·'} ${l.text}`).join('\n');
    },

    _renderLog(eintrag) {
        const log = document.querySelector(`[data-mod-liste] .Mod-karte[data-mod="${CSS.escape(eintrag.id)}"] .Mod-log`);
        if (!log) return;
        log.hidden = false;
        log.textContent = this._logText(eintrag);
    }
};

window.AstrieMods = AstrieMods;
AstrieMods.init();
