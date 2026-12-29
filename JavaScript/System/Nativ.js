/* Nativ – AstrieOS als Inhalt der nativen Hülle (github.com/Mayo-inc/AstrieOS-native, Huelle/).
 *
 * Die Hülle ist eine Android-App, die Startseite, App-Liste, Übersicht und Schnelleinstellungen selbst zeichnet.
 * Die Apps selbst bleiben die aus dem Web: Die Hülle lädt diese Seite offline aus der App (?nativ=1) in ein WebView
 * und zeigt es, sobald eine App vorn ist. Diese Datei ist die Brücke dazwischen. Im Browser tut sie nichts.
 *
 * Hülle → Web (über evaluateJavascript):  AstrieNativ.oeffnen(id), .heim(), .beenden(id), .zurueck(), .design(name, schema, farbe),
 *                                          .gelesen(), .mitteilungLoeschen(id), .mitteilungenLeeren(), .melden(…), .musikUmschalten(), .medien(was, wert),
 *                                          .einstellung(schlüssel, wert), .musikListe(), .musikDatei(id), .musikCover(id),
 *                                          .musikHerz(id), .musikListen(art, daten), .musikImport(nr, daten), .musikLrc(id), .musikNativ(spielt), .dateienListe(), .dateiAktion(art, daten),
 *                                          .dateiHolen(id), .dateiAnfang(…), .dateiTeil(nr, daten), .dateiEnde(nr),
 *                                          .konsoleStart(nr), .konsoleAusfuehren(nr, zeile), .konsoleAntwort(nr, id, text),
 *                                          .konsoleAbbruch(nr), .konsoleVervollstaendigen(nr, vor), .erfolgeListe(),
 *                                          .kontoStand(), .kontoAktion(art, daten), .kontoBanner(), .kontoSpeicher(), .sicherungTeile(), .sicherungErstellen(…), .sicherungLaden(…), .sicherungAbbrechen(), .hintergrundListe(), .hintergrundDatei(id), .hintergrundBild(id, breite), .hintergrundAktion(art, daten), .klangToene(skin), .werkstatt(art, projekt), .osuDateien(id), .osuBilder(id, pfade), .osuImport(nr), .osuSkins(), .osuSkin(id), .osuSkinImport(nr), .osuSkinEntfernen(id), .modsListe(),
 *                                          .modAktion(art, daten), .modCover(id), .modInstallieren(nr), .modInstallierenNetz(nr, name, quelle), .modAntwort(id, ok),
 *                                          .freundeStand(), .freundLesen(nr, text), .freundBild(nr), .freundAktion(art, daten),
 *                                          .zusammenErlauben(an), .zusammenTun(nr, art, daten), .zusammenBild(hash, breite), .raumAntwort(nr, status, text), .raumStrom(nr, art, text), .codeTun(nr, art, daten), .studioTun(nr, art, daten)
 * Web → Hülle: über einen MessagePort, den die Hülle nach dem Laden schickt (vorher als Abruf an /_nativ/…, den sie
 *              abfängt): bereit, zu {id}, zurueck {erledigt}, stand {…}, bild {daten}, mitteilung {…}, speichern …
 *
 * Daten: Es gibt nur einen Speicher, den des Webs (Nutzerspeicher, IndexedDB). Im WebView liegt er im privaten Speicher
 * der App. Die Hülle zeigt davon, was sie braucht („stand“: Konto, Fortschritte, Mitteilungen, Musik, Design), und
 * schreibt über die Befehle oben zurück. Downloads (Sicherung exportieren) gehen in Stücken an die Hülle, die fragt,
 * wohin damit.
 *
 * Im Nativ-Modus ist der Touch-Modus immer an, der Heimbalken gehört der Hülle (sie zeichnet ihn unter dem WebView),
 * und Updates kommen mit der App statt über den Service Worker. */
(() => {
    const p = new URLSearchParams(location.search);
    if (!p.has('nativ')) return;

    // Die Hülle hat Internet nur für ihre eigenen Dienste (Netz.cs). fetch, Bilder und WebSocket sperrt sie selbst;
    // WebRTC geht daran vorbei: ohne Server und nur über „relay“ baut es keine einzige Verbindung auf.
    // Ausnahme ist „Zusammen gestalten“ (unten): Zusammen.js bekommt die echte Klasse, wenn es in der Hülle erlaubt ist.
    const Rtc = window.RTCPeerConnection;
    if (Rtc) window.RTCPeerConnection = window.webkitRTCPeerConnection = class extends Rtc {
        constructor() { super({ iceServers: [], iceTransportPolicy: 'relay' }); }
        setConfiguration() { /* bleibt gesperrt */ }
    };

    let port = null;
    const antworten = new Map(); // id → resolve, für Antworten der Hülle (speichern)
    const melden = (befehl, daten = {}) => {
        if (port) { port.postMessage(JSON.stringify({ befehl, daten })); return; }
        fetch(`/_nativ/${befehl}?d=${encodeURIComponent(JSON.stringify(daten))}`).catch(() => { /* Hülle weg: egal */ });
    };
    // Die Hülle schickt nach jedem Laden einen Port: darüber gehen auch große Nachrichten (Bilder, Downloads)
    window.addEventListener('message', event => {
        if (event.data !== 'astrie-nativ-port' || !event.ports?.[0]) return;
        port = event.ports[0];
        port.onmessage = e => {
            let n; try { n = JSON.parse(e.data); } catch { return; }
            antworten.get(n.id)?.(n);
        };
        letzterStand = ''; letztesBild = ''; letztesCover = null; // alles noch einmal schicken
    });
    const frage = (befehl, daten) => new Promise(resolve => {
        const id = `${befehl}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        antworten.set(id, n => { antworten.delete(id); resolve(n); });
        melden(befehl, { ...daten, id });
    });

    const T = () => window.Touch;
    const design = () => T()?._designs?.[T().design];
    // Welches Fenster oder Overlay gehört zu welcher App der Hülle? Erst nach dem Öffnen bekannt.
    const offen = new Map();   // id → { win } | { el }
    let freundeAbo = false;    // Hülle hat die Freunde schon einmal geholt
    let vorn = null;           // id der App, die die Hülle gerade zeigt
    let bereit = false;

    const nochOffen = eintrag => {
        if (eintrag?.win) {
            const w = window.WindowManager?.windows?.[eintrag.win];
            return Boolean(w && !w.minimized);
        }
        return Boolean(eintrag?.el && T()?.offeneOverlays?.().includes(eintrag.el));
    };

    /** Nach dem Start einer App warten, bis ihr Fenster oder Overlay oben liegt, und es sich merken. */
    const zuordnen = (id, vorher) => {
        const start = performance.now();
        const schauen = () => {
            if (vorn !== id) return;
            const oben = T()?._oben?.();
            const neu = oben && (oben.win?.id || oben.el) !== (vorher?.win?.id || vorher?.el);
            if (neu || (oben && !vorher)) {
                offen.set(id, oben.win ? { win: oben.win.id } : { el: oben.el });
                // Zum Messen: wie lange vom Zuruf der Hülle, bis das Fenster der App da ist
                melden('offen', { id, ms: Math.round(performance.now() - start) });
                return;
            }
            if (performance.now() - start < 4000) window.setTimeout(schauen, 60);
            else if (!T()?.appOffen?.()) melden('zu', { id }); // Die App hat nichts geöffnet (etwa eine Mod-Verknüpfung)
        };
        window.setTimeout(schauen, 0);
    };

    // ------------------------------------------------------------------ Medientasten

    // navigator.mediaSession kommt im WebView nicht bei Android an (in Chrome schon). Die Hülle hat dafür einen
    // Musik-Dienst mit Benachrichtigung und Sperrbildschirm; dessen Tasten rufen dieselben Befehle wie im Browser.
    const medienTasten = new Map();
    const ms = navigator.mediaSession;
    if (ms?.setActionHandler) {
        const setzen = ms.setActionHandler.bind(ms);
        ms.setActionHandler = (was, fn) => {
            if (fn) medienTasten.set(was, fn); else medienTasten.delete(was);
            try { setzen(was, fn); } catch { /* kennt das WebView nicht */ }
        };
    }

    // ------------------------------------------------------------------ Stand für die Hülle

    // Einstellungen, die native Apps der Hülle zeigen (Huelle/Nativ/EinstellungenApp.cs): Schlüssel wie im
    // Nutzerspeicher. lesen = Wert samt Standard, setzen = speichern und anwenden wie die Bedienelemente im Web.
    const ns = () => window.Nutzerspeicher;
    const lautstaerke = (schluessel, anwenden) => ({
        lesen: () => ns()?.audioSetting?.(schluessel),
        setzen: w => {
            const wert = Math.max(0, Math.min(100, Math.round(Number(w) || 0)));
            ns()?.setSetting?.(schluessel, wert);
            anwenden(wert);
            // Regler im Web (falls die Einstellungen dort schon gebaut sind) zeigen den neuen Wert
            const regler = document.getElementById({ musicVolume: 'Musik-volume-id', inactiveVolume: 'Musik-involume-id', effectVolume: 'Musik-effekt-id', playerVolume: 'Audio-slider-id' }[schluessel]);
            if (regler) {
                regler.value = String(wert);
                const anzeige = regler.parentElement?.querySelector('p span');
                if (anzeige) anzeige.textContent = `${wert}%`;
            }
            window.dispatchEvent(new CustomEvent('astrie-volume-change', { detail: { key: schluessel, value: wert } }));
        }
    });
    const einstellung = (schluessel, standard) => () => ns()?.getSetting?.(schluessel, standard);
    // Schalter, deren Logik im Web in einem Klick-Handler steckt: den Knopf drücken, wenn es ihn schon gibt. Hat das nichts
    // geändert (Knopf noch nicht verbunden oder gesperrt), selbst setzen.
    const klickOder = (selektor, jetzt, ziel, sonst) => {
        if (jetzt() === ziel) return;
        const knopf = document.querySelector(selektor);
        if (knopf && !knopf.disabled) knopf.click();
        if (jetzt() !== ziel) sonst();
    };
    const OSU = ['enabled', 'autoEffects', 'video', 'storyboard', 'gameplay_standard', 'starFountains', 'kiaiFlash', 'kiaiSound', 'gameplay_autoplay_standard', 'wallpaper-override'];
    const EINSTELLUNGEN = {
        // Der native Browser nutzt dieselben Listen wie Browser.js: je Konto, und mit in der Sicherung
        ...Object.fromEntries(['browserLesezeichen', 'browserVerlauf', 'browserTabs'].map(k => [k, { lesen: () => ns()?.getSetting?.(k, null) ?? null, setzen: w => ns()?.setSetting?.(k, w) }])),
        sprache: { lesen: () => window.Sprache?.wahl, setzen: w => window.Sprache?.setzen?.(w) },
        untertitelModus: {
            lesen: () => window.Untertitel?.modus,
            setzen: w => { const u = window.Untertitel; if (!u) return; u.modus = w; u._renderEinstellungen?.(); }
        },
        crossfadeEnabled: {
            lesen: () => Boolean(einstellung('crossfadeEnabled', false)()),
            setzen: w => klickOder('[data-crossfade-toggle]', () => Boolean(einstellung('crossfadeEnabled', false)()), Boolean(w), () => {
                ns()?.setSetting?.('crossfadeEnabled', Boolean(w));
                const p = window.Mediaplayer;
                if (!w && p) { p.cancelCrossfade?.(); p.stopFadeOutPlayers?.(); p.updateVolume?.(); }
            })
        },
        crossfadeSeconds: {
            lesen: () => Math.max(1, Math.min(15, Number(einstellung('crossfadeSeconds', 8)()) || 8)),
            setzen: w => {
                const wert = Math.max(1, Math.min(15, Math.round(Number(w) || 8)));
                ns()?.setSetting?.('crossfadeSeconds', wert);
                const regler = document.getElementById('crossfaded-id');
                if (regler) regler.value = String(wert);
                const anzeige = document.getElementById('crossfaded-nummer');
                if (anzeige) anzeige.textContent = `${wert} Sekunden`;
            }
        },
        inactiveEffect: {
            lesen: () => einstellung('inactiveEffect', 'keine')() === 'gedaempft' ? 'gedaempft' : 'keine',
            setzen: w => klickOder('[data-inactive-effect-toggle]', () => EINSTELLUNGEN.inactiveEffect.lesen(), w === 'gedaempft' ? 'gedaempft' : 'keine', () => {
                ns()?.setSetting?.('inactiveEffect', w === 'gedaempft' ? 'gedaempft' : 'keine');
                window.AudioMuffle?.syncInactive?.();
            })
        },
        visualizerEnabled: {
            lesen: () => Boolean(einstellung('visualizerEnabled', false)()),
            setzen: w => klickOder('[data-visualizer-toggle]', () => Boolean(einstellung('visualizerEnabled', false)()), Boolean(w), () => {
                ns()?.setSetting?.('visualizerEnabled', Boolean(w));
                window.Mediaplayer?.applyVisualizerSettings?.();
            })
        },
        osuOptions: {
            lesen: () => Object.fromEntries(OSU.map(k => [k, Boolean((einstellung('osuOptions', {})() || {})[k])])),
            setzen: w => {
                if (!w || typeof w !== 'object') return;
                const neu = { ...(einstellung('osuOptions', {})() || {}) };
                OSU.forEach(k => { if (k in w) neu[k] = Boolean(w[k]); });
                if (!neu.enabled) OSU.forEach(k => { neu[k] = false; }); // wie im Web: ohne osu! ist alles aus
                ns()?.setSetting?.('osuOptions', neu);
                window.Osu?.invalidateOptions?.();
                document.querySelectorAll('[data-osu-setting]').forEach(knopf => {
                    const k = knopf.dataset.osuSetting, an = Boolean(neu[k]);
                    knopf.disabled = (k !== 'enabled' && !neu.enabled) || (k === 'gameplay_autoplay_standard' && !neu.gameplay_standard);
                    knopf.setAttribute('aria-pressed', String(an));
                    const span = knopf.querySelector('span');
                    if (span) span.textContent = an ? 'An' : 'Aus';
                });
            }
        },
        moddingErlaubnisse: {
            lesen: () => window.AstrieMods?.schalter?.(),
            setzen: w => {
                const m = window.AstrieMods;
                if (!m || !w || typeof w !== 'object') return;
                const jetzt = m.schalter();
                Object.entries(w).forEach(([k, v]) => { if (k in m.ERLAUBNISSE && jetzt[k] !== Boolean(v)) m.setSchalter(k, Boolean(v)); });
            }
        },
        mediaplayerShuffle: { lesen: () => Boolean(einstellung('mediaplayerShuffle', false)()), setzen: w => ns()?.setSetting?.('mediaplayerShuffle', Boolean(w)) },
        mediaplayerWiederholen: {
            lesen: () => { const w = einstellung('mediaplayerWiederholen', 1)(); return [0, 1, 2].includes(w) ? w : 1; },
            setzen: w => { if ([0, 1, 2].includes(w)) ns()?.setSetting?.('mediaplayerWiederholen', w); }
        },
        materialYouEnabled: { lesen: () => Boolean(einstellung('materialYouEnabled', false)()), setzen: w => ns()?.setMaterialYouEnabled?.(Boolean(w)) },
        materialYouSource: { lesen: () => einstellung('materialYouSource', 'wallpaper')() === 'cover' ? 'cover' : 'wallpaper', setzen: w => ns()?.setMaterialYouSource?.(w) },
        materialYouPaletteName: { lesen: einstellung('materialYouPaletteName', 'Farbenfroh'), setzen: w => ns()?.setMaterialYouPalette?.(String(w)) },
        animationen: { lesen: () => window.Animationen?.stufe?.(), setzen: w => window.Animationen?.setzen?.(w) },
        benachrichtigungen: {
            lesen: () => window.Benachrichtigungen?.einstellungen?.(),
            setzen: w => {
                const bn = window.Benachrichtigungen;
                if (!bn || !w || typeof w !== 'object') return;
                Object.entries(w).forEach(([k, v]) => { if (k in bn.SCHALTER && bn.einstellungen()[k] !== Boolean(v)) bn.setEinstellung(k, v); });
            }
        },
        musicVolume: lautstaerke('musicVolume', w => {
            document.querySelectorAll('audio[data-music-player]').forEach(a => { a.volume = w / 100; });
            window.Mediaplayer?.updateVolume?.();
        }),
        inactiveVolume: lautstaerke('inactiveVolume', () => window.Mediaplayer?.updateVolume?.()),
        effectVolume: lautstaerke('effectVolume', w => window.Sound?.setVolume?.(w / 100)),
        playerVolume: lautstaerke('playerVolume', () => window.Mediaplayer?.updateVolume?.()),
        // Das Projekt des Klangkastens (Muster, BPM, Lautstärken); die native App schreibt es ganz zurück
        klangkasten: { lesen: einstellung('klangkasten', null), setzen: w => ns()?.setSetting?.('klangkasten', w) },
        // osu! (native App): Lautstärke der Hitsounds, Kiai-Blitz, eigene Hitsounds der Beatmaps, gewählter Skin
        osuHitsoundVolume: { lesen: einstellung('osuHitsoundVolume', 24), setzen: w => { ns()?.setSetting?.('osuHitsoundVolume', Number(w) || 0); window.Osu?.setHitsoundVolume?.(Number(w) || 0); } },
        osuKiaiFlash: { lesen: einstellung('osuKiaiFlash', 40), setzen: w => { ns()?.setSetting?.('osuKiaiFlash', Number(w) || 0); window.Osu?.setKiaiFlash?.(Number(w) || 0); } },
        osuBeatmapHitsounds: { lesen: () => einstellung('osuBeatmapHitsounds', true)() !== false, setzen: w => ns()?.setSetting?.('osuBeatmapHitsounds', Boolean(w)) },
        osuSkinId: {
            lesen: einstellung('osuSkinId', ''),
            setzen: w => {
                ns()?.setSetting?.('osuSkinId', String(w || ''));
                if (window.Mediaplayer?.skinsLoaded) window.Mediaplayer.selectOsuSkin?.(String(w || ''));
            }
        },
        // Projekte der Mod-Werkstatt ({ projekte, aktiv }); die native App schreibt sie ganz zurück
        modwerkstatt: { lesen: einstellung('modwerkstatt', null), setzen: w => ns()?.setSetting?.('modwerkstatt', w) },
        // Sternwarte: Ort ({ name, lat, lon }, null = aus der Zeitzone) und was sie zeigt
        sternwarteOrt: { lesen: einstellung('sternwarteOrt', null), setzen: w => ns()?.setSetting?.('sternwarteOrt', w) },
        sternwarteAnzeige: { lesen: einstellung('sternwarteAnzeige', null), setzen: w => ns()?.setSetting?.('sternwarteAnzeige', w) }
    };
    const einstellungenStand = () => Object.fromEntries(Object.entries(EINSTELLUNGEN).map(([k, e]) => {
        try { return [k, e.lesen() ?? null]; } catch { return [k, null]; }
    }));

    let letzterStand = '', letztesBild = '', bildLaeuft = false;
    let musikAbo = false, nativSpielt = false, listeWarten = 0, eigeneLieder = null;
    // Die Lieder: vom Mediaplayer, sonst direkt aus seiner Datenbank. Er lädt erst mit seinem Panel, und das soll im
    // Nativ-Modus nicht aufgehen, nur weil die native Musik ihre Liste will.
    const bibliothek = async () => {
        const mp = window.Mediaplayer;
        if (mp?.libraryReady) {
            try { await mp.libraryReady; } catch { /* dann eben leer */ }
            return mp.tracks || [];
        }
        eigeneLieder ??= new Promise(ok => {
            const anfrage = indexedDB.open('astrieos_mediaplayer');
            anfrage.onerror = () => ok([]);
            anfrage.onsuccess = () => {
                const db = anfrage.result;
                if (!db.objectStoreNames.contains('tracks')) { db.close(); ok([]); return; }
                const alle = db.transaction('tracks').objectStore('tracks').getAll();
                alle.onsuccess = () => { db.close(); ok(alle.result || []); };
                alle.onerror = () => { db.close(); ok([]); };
            };
        });
        return eigeneLieder;
    };
    const endung = t => (/\.([a-z0-9]{1,5})$/i.exec(t.blob.name || '')?.[1] || (t.blob.type || 'audio/mpeg').split('/')[1] || 'mp3').toLowerCase();
    // Dateien (Apps/Dateimanager.js, IndexedDB „astrieos_dateien“): gehören in der Übergangszeit dem Web, denn Code,
    // Studio, Mods und Sicherung lesen sie dort. Die native Dateien-App arbeitet über diese Funktionen.
    const ORDNER_START = ['Dokumente', 'Downloads', 'Videos', 'Audio', 'Bilder'];
    const dateienDb = () => new Promise((ok, nein) => {
        const a = indexedDB.open('astrieos_dateien', 1);
        a.onupgradeneeded = () => {
            const db = a.result;
            if (!db.objectStoreNames.contains('eintraege')) db.createObjectStore('eintraege', { keyPath: 'id' }).createIndex('accountId', 'accountId', { unique: false });
        };
        a.onsuccess = () => ok(a.result);
        a.onerror = () => nein(a.error);
    });
    const dateiTx = async (art, arbeit) => {
        const db = await dateienDb();
        try {
            return await new Promise((ok, nein) => {
                const tx = db.transaction('eintraege', art);
                const anfrage = arbeit(tx.objectStore('eintraege'));
                tx.oncomplete = () => ok(anfrage?.result);
                tx.onerror = () => nein(tx.error);
                tx.onabort = () => nein(tx.error);
            });
        } finally { db.close(); }
    };
    const konto = () => window.Nutzerspeicher?.getAktiveKontoId?.() || 'gast';
    const alleDateien = async () => (await dateiTx('readonly', st => st.getAll()) || []).filter(e => e.accountId === konto());
    const dateiSchreiben = eintraege => dateiTx('readwrite', st => { eintraege.forEach(e => st.put(e)); });
    const neueId = () => `datei_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const sauber = name => String(name || '').trim().replace(/[\/\\]/g, '').replace(/\0/g, '').slice(0, 180);
    const nachkommen = (alle, id) => alle.filter(e => e.parentId === id).flatMap(k => [k, ...nachkommen(alle, k.id)]);
    const hochladen = new Map(); // Nummer → { name, mime, eltern, teile }

    // Konsole (Apps/Konsole_befehle.js, die Shell „ash“): Die Hülle zeichnet das Terminal, die Befehle laufen hier, denn
    // sie arbeiten mit Dateien, Mods und Paketen des Webs. Ausgaben gehen als „konsole“-Nachrichten an die Hülle.
    const konsolen = new Map(); // Nummer → { sitzung, abbruch, warten: Map(id → ok) }
    let konsoleFrage = 0;
    const shell = async () => {
        if (!window.KonsoleShell) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Konsole_befehle.js');
        return window.KonsoleShell;
    };
    /** Segmente wie in Konsole.js: Text oder [[text, klasse], …] → [[text, klasse], …] */
    const segmente = seg => (Array.isArray(seg) ? seg : [[String(seg ?? ''), '']]).map(([t, k]) => [String(t ?? ''), String(k || '')]);
    const promptVon = (sh, sz) => [
        [`${sz.vars.USER || 'gast'}@astrie`, 'Ks-pl'], [sh.FS.text(sz.cwd), 'Ks-pl2'], [' ', ''],
        [sz.code === 0 || sz.code === 130 ? '› ' : `${sz.code} › `, sz.code === 0 || sz.code === 130 ? 'k-rosa fett' : 'k-rot fett']
    ];
    const konsoleMelden = (nr, art, daten = {}) => melden('konsole', { nr, art, ...daten });
    const konsoleWarten = (k, nr, art, daten, signal, ms = 0) => new Promise((ok, nein) => {
        const id = ++konsoleFrage;
        let uhr = 0;
        const fertig = wert => { window.clearTimeout(uhr); k.warten.delete(id); ok(wert); };
        k.warten.set(id, fertig);
        if (ms > 0) uhr = window.setTimeout(() => fertig(null), ms);
        signal?.addEventListener('abort', () => { window.clearTimeout(uhr); k.warten.delete(id); nein(new window.KonsoleShell.Abbruch()); }, { once: true });
        konsoleMelden(nr, art, { id, ...daten });
    });

    // Mod Loader (Astrie framework/Mod_kern.js): Die Mods laufen weiter in der Sandbox des Webs, die Hülle verwaltet sie.
    let modsAbo = false, modListeWarten = 0, modFrageNr = 0;
    const modFragen = new Map(); // id → ok
    window.addEventListener('astrie-mods-changed', () => {
        if (!modsAbo) return;
        window.clearTimeout(modListeWarten);
        modListeWarten = window.setTimeout(() => window.AstrieNativ?.modsListe(), 250);
    });

    /** Kurzer Schlüssel für das Banner eines Kontos: Ändert es sich, holt die Hülle es neu. */
    const bannerSchluessel = konto => {
        const url = String(konto?.bannerUrl || 'standard');
        return `${konto?.id || ''}:${url.length}:${url.slice(-48)}`;
    };

    // ------------------------------------------------------------------ Zusammen gestalten (Apps/Zusammen.js)

    // Der Raum lebt hier im Web, denn hier liegen die Einstellungen; die Hülle zeigt ihn und erreicht den Heimnetz-Server.
    let zusammenAn = false, zusammenBereit = false, zusammenWarten = 0, zusammenLetzter = '';
    let raumStrom = null, raumNr = 0;
    const raumFragen = new Map();     // Nummer → Antwort der Hülle
    const freundFragen = new Set();   // Geräte, die gern Freund wären
    let zEinladung = null;            // vom Gast gelesen, noch nicht angenommen
    // Verbinden ohne Server, Schritt für Schritt: { seite: gastgeber|gast, phase: code|warte|symbole|fertig|fehler, … }
    let zPruefung = null;

    /** Wie EventSource, nur kommt der Strom über die Hülle. */
    class HuellenStrom {
        constructor(pfad) {
            raumStrom?.close();
            this.nr = ++raumNr;
            this.readyState = 0;
            raumStrom = this;
            melden('raumstrom', { nr: this.nr, pfad });
        }

        vonHuelle(art, text) {
            if (this.readyState === 2) return;
            if (art === 'offen') { this.readyState = 1; this.onopen?.(); }
            else if (art === 'zeile') this.onmessage?.({ data: text });
            else { this.readyState = 2; this.onerror?.(); }
        }

        close() {
            this.readyState = 2;
            melden('raumstromzu', { nr: this.nr });
            if (raumStrom === this) raumStrom = null;
        }
    }

    const zusammenEinrichten = () => {
        if (zusammenBereit) return;
        zusammenBereit = true;
        Zusammen.netz = {
            frage: (pfad, o = {}) => new Promise((ok, nein) => {
                const nr = ++raumNr;
                raumFragen.set(nr, a => (a.status ? ok({ ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => JSON.parse(a.text) }) : nein(new Error('nicht erreichbar'))));
                melden('raumfrage', { nr, pfad, art: o.method || 'GET', text: o.body || '' });
            }),
            strom: pfad => new HuellenStrom(pfad),
            leitung: o => {
                if (!zusammenAn) throw new Error('Zusammen gestalten ist ausgeschaltet.');
                return new Rtc(o);
            },
            client: 'app',
            adresse: () => window.AstrieNativ.ADRESSE
        };
        if (window.ZusammenUI) ZusammenUI.nativ = true;
        window.addEventListener('astrie-zusammen', e => {
            const d = e.detail || {};
            if (d.typ === 'freundFrage') freundFragen.add(d.person.id);
            if (['bild', 'zeiger'].includes(d.typ)) return;
            if (zusammenWarten) return;
            zusammenWarten = window.setTimeout(zusammenStand, 100);
        });
    };

    const qrZeilen = text => QR.matrix(text, 'L').module.map(z => z.map(m => (m ? '1' : '0')).join(''));

    const zusammenStand = () => {
        window.clearTimeout(zusammenWarten);
        zusammenWarten = 0;
        const Z = window.Zusammen, U = window.ZusammenUI;
        if (!Z) return;
        const wert = (k, w) => ({ wert: U?.wertText(k, w) || '', farbe: U?.istFarbe(w) ? w : '' });
        const s = { an: zusammenAn, internet: localStorage.getItem('astrieos_zusammen_stun') === 'an', ohneklopfen: window.Freunde?.autoRein?.() ?? false, raum: null, pruefung: zPruefung?.zeigen || null };
        if (Z.raum) {
            const g = Z.gastgeber(), ich = Z.ich();
            const wie = p => {
                if (Z.leitungen.get(p.id)?.offen) return 'direkt';
                if (p.ueber === '_server') return 'über den Heimnetz-Server';
                const ueber = p.ueber && Z.leute.get(p.ueber)?.name;
                return ueber ? `über ${ueber}` : '';
            };
            Object.assign(s, {
                raum: { code: Z.raum.code, art: Z.raum.art, drin: Z.erlaubt.has(Z.id), server: Boolean(Z._serverOffen) },
                ich: { id: Z.id, name: ich.name, bild: ich.pb || '', banner: ich.bn || '', leitet: g === Z.id, client: Z.netz.client },
                leute: [...Z.leute.values()].filter(p => p.name).sort((a, b) => a.beitritt - b.beitritt).map(p => ({
                    id: p.id, name: p.name, drin: Z.erlaubt.has(p.id), weg: Boolean(p.weg), seit: p.weg ? p.wegSeit || p.zuletzt : 0, wie: wie(p), leitet: g === p.id,
                    bild: p.bild ? p.bildHash : '', banner: p.banner ? p.bannerHash : '', freund: Boolean(p.freund), ausweis: Boolean(p.karte), client: p.client || '',
                    gefragt: Z._freundAnfragen.has(p.id), fragt: freundFragen.has(p.id) && !p.freund
                })),
                allein: Z._allein ? { eigene: Z._allein.eigene.size, netz: Z._allein.netz } : null,
                konflikte: Z.konflikte.map(c => ({
                    k: c.k, name: Z.name(c.k), meins: Z.doc[c.k]?.g === Z.id, von: c.deins.n || '?',
                    a: { ...wert(c.k, c.meins.w), zeit: c.meins.z }, b: { ...wert(c.k, c.deins.w), zeit: c.deins.z }
                })),
                neuladen: Z.neustart?.size || 0,
                gesperrt: Boolean(Z.webrtcGesperrt),
                schnappschuesse: Z.schnappschuesse.map((x, i) => ({ i, zeit: x.z, grund: x.grund })).reverse(),
                verlauf: Z.verlauf.slice(-60).reverse().map(v => ({ wer: v.g === Z.id ? '' : v.n || '?', was: Z.name(v.k), zeit: v.z, ...wert(v.k, v.w) }))
            });
        }
        const text = JSON.stringify(s);
        if (text === zusammenLetzter) return;
        zusammenLetzter = text;
        melden('zusammen', s);
    };

    /** Schritt beim Verbinden ohne Server zeigen; Leitung und Einladung bleiben hier. */
    const pruefungZeigen = (zeigen, rest = {}) => {
        zPruefung = { ...zPruefung, ...rest, zeigen: { ...zPruefung?.zeigen, ...zeigen } };
        zusammenStand();
    };

    /** Steht die Leitung, sehen beide dieselben vier Symbole. */
    const symboleAbwarten = async (p, leitung) => {
        for (let i = 0; i < 1200 && !leitung.offen && !leitung.zu && zPruefung?.nr === p; i++) {
            // Der Gast zeigt seinen Code, bis ihn jemand einliest; der Gastgeber wartet nur auf die Verbindung
            if (i === 100 && zPruefung.zeigen.seite === 'gastgeber') break;
            await new Promise(r => window.setTimeout(r, 150));
        }
        if (zPruefung?.nr !== p) return;
        const symbole = leitung.offen ? await Zusammen.symbole(leitung) : null;
        if (zPruefung?.nr !== p) return;
        if (!symbole) { pruefungZeigen({ phase: 'fehler', fehler: 'Die Verbindung kam nicht zustande. Seid ihr im selben WLAN? Sonst schaltet „Auch über das Internet“ ein.' }); return; }
        pruefungZeigen({ phase: 'symbole', symbole: symbole.map(i => Zusammen.SYMBOLE[i]) });
    };

    let pruefungNr = 0;

    const zusammenArbeit = async (nr, art, daten) => {
        const Z = window.Zusammen;
        if (!Z || !window.SetupTeilen?.intern) throw new Error('AstrieOS lädt noch.');
        const lesen = async text => {
            text = String(text || '').trim();
            const raum = text.match(/#raum=([A-Za-z]{3,8}-[0-9]{2})/);
            // Ein Raum-Link nennt den Heimnetz-Server gleich mit: Den merkt sich die Hülle (und prüft ihn)
            if (raum) return { art: 'raum', code: raum[1].toUpperCase(), adresse: text.split('#')[0] };
            if (/#zusammen=/.test(text)) {
                zEinladung = await Z.einladungLesen(text);
                return { art: 'einladung', code: zEinladung.code, name: zEinladung.name, leute: zEinladung.leute };
            }
            if (/^astrie-antwort:/.test(text)) {
                const { leitung, name } = await Z.antwortAnnehmen(text);
                const p = ++pruefungNr;
                zPruefung = null;
                pruefungZeigen({ seite: 'gastgeber', phase: 'warte', name, code: Z.raum?.code || '' }, { nr: p, leitung });
                symboleAbwarten(p, leitung);
                return { art: 'antwort', name };
            }
            if (/#freund=/.test(text)) throw new Error('Das ist ein Freundes-Code. Öffne ihn in der App „Freunde“.');
            if (/#(setup|studio-tv)=/.test(text)) throw new Error('Dieser Code ist kein Raum.');
            throw new Error('Das ist kein Code von „Zusammen gestalten“.');
        };
        switch (art) {
            case 'oeffnen': Z._serverDa = undefined; await Z.raumOeffnen(); return { code: Z.raum.code, art: Z.raum.art };
            case 'server': Z._serverDa = undefined; return { da: await Z.serverDa() };
            case 'beitreten': Z._serverDa = undefined; await Z.beitreten(daten.code); return null;
            case 'qr': return { qr: qrZeilen(String(daten.text)) };
            case 'code': return lesen(daten.text);
            case 'bild': return lesen(await window.AstrieNativ._codeAusBild(nr));
            case 'einladen': {
                const e = await Z.einladen(), p = ++pruefungNr;
                zPruefung = null;
                pruefungZeigen({ seite: 'gastgeber', phase: 'code', code: Z.raum.code, text: e.link, qr: qrZeilen(e.link), ablauf: e.ablauf }, { nr: p, leitung: e.leitung });
                return null;
            }
            case 'annehmen': {
                const e = zEinladung;
                if (!e) throw new Error('Lies die Einladung noch einmal.');
                const a = await Z.einladungAnnehmen(e), p = ++pruefungNr;
                zEinladung = null;
                zPruefung = null;
                pruefungZeigen({ seite: 'gast', phase: 'code', code: e.code, name: e.name, text: a.text, qr: qrZeilen(a.text) }, { nr: p, leitung: a.leitung });
                symboleAbwarten(p, a.leitung);
                return null;
            }
            case 'passt': {
                const p = zPruefung;
                if (!p?.leitung || p.zeigen.phase !== 'symbole') return null;
                if (daten.ja) { Z.bestaetigen(p.leitung); pruefungZeigen({ phase: 'fertig' }); return null; }
                Z.trennen(p.leitung);
                pruefungZeigen({ phase: 'fehler', fehler: 'Getrennt. Jemand könnte dazwischenhängen. Versucht es noch einmal, am besten nebeneinander.' });
                return null;
            }
            case 'pruefungweg': {
                const p = zPruefung;
                zPruefung = null;
                // Als Gast nie reingekommen: dann auch kein halber Raum
                if (p?.zeigen.seite === 'gast' && Z.raum && !Z.erlaubt.has(Z.id) && p.zeigen.phase !== 'fertig') await Z.verlassen({ behalten: true, still: true });
                return null;
            }
            case 'reinlassen': Z.reinlassen(daten.id); return null;
            case 'ablehnen': Z.ablehnen(daten.id); return null;
            case 'freund': if (!Z.freundWerden(daten.id)) throw new Error('Dafür braucht ihr eine direkte Verbindung.'); return null;
            case 'freundantwort': freundFragen.delete(daten.id); await Z.freundAntworten(daten.id, Boolean(daten.ja)); return null;
            case 'rolle': if (!Z.rolleAbgeben()) throw new Error('Gerade ist niemand sonst da.'); return null;
            case 'konflikt': Z.konfliktLoesen(daten.k, daten.wahl === 'meins' ? 'meins' : 'deins'); return null;
            case 'schnappschuss': if (!Z.schnappschussZurueck(daten.i)) throw new Error('Diesen Stand gibt es nicht mehr.'); return null;
            case 'verlassen': {
                zPruefung = null;
                freundFragen.clear();
                // Das Web lädt danach neu und bekäme das Design der Hülle: Die muss das alte also zuerst kennen
                const alt = Z.raum?.vorher;
                if (daten.behalten === false && alt) melden('zusammenzurueck', { design: alt.touchDesign || 'material', schema: alt.touchSchema || 'system' });
                await Z.verlassen({ behalten: daten.behalten !== false });
                return null;
            }
            case 'internet': localStorage.setItem('astrieos_zusammen_stun', daten.an ? 'an' : 'aus'); return null;
            case 'ohneklopfen': window.Freunde?.autoReinSetzen?.(Boolean(daten.an)); return null;
            case 'neuladen': window.setTimeout(() => location.reload(), 300); return null;
            default: throw new Error('Das kann die Hülle noch nicht.');
        }
    };

    const wallpaperFunde = new Map();   // Nummer der Datei → was darin steckt, bis die Hülle damit fertig ist
    let reglerPaket = { id: '', liste: [] };   // Regler des zuletzt gefragten Wallpapers: Sein Paket kann über 100 MB haben
    const reglerVon = async id => {
        const w = ns()?.ladeWallpaperListe?.().find(x => x.id === id && x.web);
        if (!w) throw new Error('Das Wallpaper gibt es nicht mehr.');
        if (reglerPaket.id !== id) reglerPaket = { id, liste: (await ns().ladeWebPaket(id))?.eigenschaften || [] };
        return { w, liste: reglerPaket.liste, werte: { ...w.web.werte } };
    };
    /** Stellen der Regler, deren Bedingung gerade nicht passt */
    const reglerVersteckt = (liste, werte) => {
        const { wertVon, bedingung } = window.WebWallpaper.hilfen, alle = Object.fromEntries(liste.filter(e => e.wert !== null).map(e => [e.name, wertVon(e, werte)]));
        return liste.flatMap((e, i) => e.wenn && !bedingung(e.wenn, alle) || e.art === 'scenetexture' ? [i] : []);
    };
    let schauZu = null;                 // beendet die Vorschau im Vollbild
    let hintergrundAbo = false, hintergrundWarten = 0, hintergrundHolt = false;
    window.addEventListener('astrie-background-changed', () => {
        window.clearTimeout(hintergrundWarten);
        hintergrundWarten = window.setTimeout(() => { standSchicken(); if (hintergrundAbo) window.AstrieNativ?.hintergrundListe(); }, 200);
    });

    /** Steht die Anmeldung noch da (Konto mit Passwort, seit dem Start nicht angemeldet)? */
    const kontoGesperrt = () => {
        const g = window.GretterManager;
        return Boolean(g?.initialized && !g.ausgeblendet());
    };

    /** Eine Aktion am Konto; Antwort ist der Fehlertext ('' = geklappt). Siehe AstrieNativ.kontoAktion. */
    const kontoTun = async (n, art, daten) => {
        if (!n) return 'AstrieOS lädt noch.';
        const auffrischen = () => { window.Nutzerkonto?.aktualisiereKontoDashboard?.(); window.Nutzerkonto?.ladeUndZeigeBenutzerdaten?.(); };
        const KEIN_PLATZ = 'Das ließ sich nicht speichern. Vielleicht ist der Speicher voll.';
        const konten = n.getAlleKonten?.() || [], id = n.getAktiveKontoId?.();
        const name = String(daten.name || '').trim().slice(0, 24);
        const falsch = kontoId => {
            const hinweis = konten.find(k => k.id === kontoId)?.passwortHinweis;
            return `Das Passwort stimmt nicht.${hinweis ? ` Hinweis: ${hinweis}` : ''}`;
        };
        // Rein ins Konto: Passwort prüfen, wechseln, und steht die Anmeldung noch da, ist sie damit erledigt
        const hinein = async kontoId => {
            if (!konten.some(k => k.id === kontoId)) return 'Das Konto gibt es nicht mehr.';
            if (!await n.verifiziereKontoPasswort(kontoId, String(daten.passwort || ''))) return falsch(kontoId);
            if (!n.wechsleKonto(kontoId)) return 'Das Konto konnte nicht gewechselt werden.';
            const g = window.GretterManager;
            if (kontoGesperrt()) {
                g.selectedAccountId = kontoId;
                g.root.classList.add('fertig');
                window.dispatchEvent(new CustomEvent('astrie-session-started', { detail: { accountId: kontoId, desktop: g.selectedDesktop } }));
            }
            return '';
        };
        if (art === 'wechseln') {
            const fehler = await hinein(daten.id);
            if (!fehler) auffrischen();
            return fehler;
        }
        // Alles andere verändert das angemeldete Konto
        if (kontoGesperrt()) return 'Melde dich erst mit dem Passwort an.';
        if (art === 'neu') {
            const konto = name && n.erstelleKonto?.(name);
            if (!konto) return 'Den Namen gibt es schon, oder er ist leer.';
            n.wechsleKonto(konto.id);
        } else if (art === 'name') {
            if (!name) return 'Der Name ist leer.';
            if (konten.some(k => k.id !== id && k.username === name)) return `„${name}“ heißt schon ein anderes Konto.`;
            if (!n.aktualisiereKonto(id, { username: name })) return KEIN_PLATZ;
        } else if (art === 'farbe') {
            if (!n.aktualisiereKonto(id, { farbe: String(daten.farbe || '') })) return KEIN_PLATZ;
        } else if (art === 'bild' || art === 'banner') {
            const url = String(daten.daten || '');
            if (url && !/^data:image\/(webp|jpeg|png);base64,/.test(url)) return 'Das ist kein Bild.';
            const standard = art === 'bild' ? '/Res/Bild/Logo/AddText_07-03-07.27.32.png' : '/Res/Bild/Hintergrund/Default-Banner.png';
            if (!n.aktualisiereKonto(id, { [art === 'bild' ? 'profilbildUrl' : 'bannerUrl']: url || standard })) return KEIN_PLATZ;
        } else if (art === 'passwort') {
            const neu = String(daten.neu || '');
            if (neu && neu.length < 4) return 'Das Passwort braucht mindestens 4 Zeichen.';
            if (!await n.verifiziereKontoPasswort(id, String(daten.alt || ''))) return 'Das aktuelle Passwort stimmt nicht.';
            if (n.getAktiveKontoId?.() !== id) return 'Das Konto wurde gewechselt.';
            if (!await n.setKontoPasswort(id, neu)) return KEIN_PLATZ;
            n.aktualisiereKonto(id, { passwortHinweis: neu ? String(daten.hinweis || '') : '' });
        } else if (art === 'hinweis') {
            if (!n.aktualisiereKonto(id, { passwortHinweis: String(daten.hinweis || '') })) return KEIN_PLATZ;
        } else if (art === 'loeschen') {
            if (konten.length <= 1) return 'Das letzte Konto auf diesem Gerät bleibt erhalten.';
            if (!daten.nach || daten.nach === id) return 'Wähle erst, welches Konto danach dran ist.';
            const fehler = await hinein(daten.nach);
            if (fehler) return fehler;
            if (!n.loescheKonto(id)) return 'Das Konto konnte nicht gelöscht werden.';
        }
        window.GretterManager?.renderAccounts?.();
        auffrischen();
        return '';
    };

    const extras = async () => {
        if (!window.MusikExtras) try { await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Musik_extras.js'); } catch { /* ohne Cover */ }
        return window.MusikExtras;
    };
    // Bibliothek geändert (neues Lied, osu!-Download, Favorit): der Hülle die Liste neu schicken, wenn sie sie haben will
    window.addEventListener('astrie-musik', event => {
        if (!musikAbo || !['bibliothek', 'daten'].includes(event.detail?.art)) return;
        eigeneLieder = null;
        window.clearTimeout(listeWarten);
        listeWarten = window.setTimeout(() => window.AstrieNativ?.musikListe(), 400);
    });
    // Astrie Studio nativ: Stand für die Hülle, sobald sie einmal danach gefragt hat
    let studioAbo = false, studioWarten = 0;
    const studioStand = async () => {
        const S = window.Studio;
        if (!S) return;
        const d = S.daten(), bilder = await S.Bilder.liste(), schriften = await window.StudioSystem?.Schriften?.alle?.() || [];
        melden('studiostand', {
            konto: String(S.kontoId()), einrasten: d.einrasten, elemente: d.bildschirme.handy.elemente,
            schrift: d.schrift.widgets.handy || '', schriftAlles: d.schrift.alles || '', ruhig: Boolean(window.Animationen?.ruhig?.()),
            schriften: schriften.map(f => ({ id: f.schrift, name: f.name, zeit: f.zeit || 0, groesse: (f.dateien || []).reduce((n, d) => n + (d.blob?.size || 0), 0) })),
            bilder: bilder.map(b => ({ id: b.id, name: b.name, b: b.b, h: b.h, privat: Boolean(b.privat) })),
            mods: (window.AstrieMods?.alleWidgets?.() || []).map(w => ({
                mod: w.modId, widget: w.schluessel, titel: String(w.titel || ''), zahl: String(w.zahl ?? ''), einheit: String(w.einheit || ''), unter: String(w.untertitel || ''),
                zeilen: (w.zeilen || []).slice(0, 4).map(z => [String(z.text ?? ''), String(z.wert ?? '')]),
                knoepfe: (w.knoepfe || []).slice(0, 3).map(k => [String(k.id), String(k.text)])
            }))
        });
    };
    ['astrie-studio', 'astrie-studio-bilder', 'astrie-studio-schriften', 'astrie-animationen', 'astrie-mod-widgets', 'astrie-mods-changed', 'astrie-account-changed'].forEach(typ => window.addEventListener(typ, () => {
        if (!studioAbo) return;
        window.clearTimeout(studioWarten);
        studioWarten = window.setTimeout(studioStand, 150);
    }));

    /** Welcher Hintergrund ist eingestellt? '' = der Standard. Ändert er sich, holt die Hülle das Bild für ihre Startseite. */
    const hintergrundSchluessel = () => {
        const h = ns()?.hintergrundLaden?.();
        if (!h || (!h.url && !h.wallpaperId) || /dylan-taylor-833xr3nsO64/.test(h.url || '')) return '';
        return `${h.wallpaperId || ''}:${String(h.url || '').length}:${String(h.url || '').slice(-40)}`;
    };
    /** Dazu seine Kennung und Art: Bild, GIF und Video holt sich die Hülle als Datei (hintergrundDatei). */
    const hintergrundArt = () => {
        const id = hintergrundSchluessel() && ns()?.hintergrundLaden?.()?.wallpaperId;
        const w = id && ns().ladeWallpaperListe().find(x => x.id === id);
        return { hintergrundId: w ? String(w.id) : '', hintergrundArt: w ? window.Hintergruende?.artVon?.(w) || '' : '' };
    };

    const stand = () => {
        const bn = window.Benachrichtigungen;
        const snap = window.UserStatus?.snapshot?.();
        const konto = window.Menue?._konto?.() || { name: 'Gast!', bild: '' };
        const lied = window.Menue?._lied?.();
        const t = T();
        return {
            konto: { id: String(window.Nutzerspeicher?.getAktiveKontoId?.() || ''), name: konto.name, bild: konto.bild || '' },
            hintergrund: hintergrundSchluessel(),
            ...hintergrundArt(),
            wechselUm: window.HintergrundWechsel?.naechster?.()?.getTime?.() || 0,
            fortschritt: { frei: snap?.unlockedCount || 0, gesamt: snap?.totalCount || 0 },
            ungelesen: bn?.ungelesen?.() || 0,
            mitteilungen: (bn?.verlauf || []).slice(0, 20).map(e => ({ id: String(e.id), titel: e.titel || '', text: e.text || e.quelle || '', typ: e.typ || 'info', zeit: e.zeit, gelesen: Boolean(e.gelesen), quelle: e.quelle || '' })),
            lied: lied ? liedStand(lied) : null,
            design: t ? { name: t.designWahl?.() || 'material', schema: t.schema?.() || 'system' } : null,
            einstellungen: einstellungenStand()
        };
    };
    const liedStand = lied => {
        const a = window.Mediaplayer?.audio, md = navigator.mediaSession?.metadata;
        return {
            titel: lied.titel, kuenstler: lied.kuenstler, album: md?.album || '', pause: lied.pause,
            anteil: Math.round((lied.anteil || 0) * 1000) / 1000,
            dauer: Number.isFinite(a?.duration) ? Math.round(a.duration * 1000) : 0,
            position: Math.round((a?.currentTime || 0) * 1000),
            cover: md?.artwork?.[0]?.src || lied.cover || ''
        };
    };

    /** Cover für Benachrichtigung und Sperrbildschirm: quadratisch, 256 px, PNG. */
    let letztesCover = null, coverLaeuft = false;
    const coverSchicken = async url => {
        if (coverLaeuft) return;
        coverLaeuft = true;
        letztesCover = url;
        try {
            if (!url) { melden('cover', { daten: '' }); return; }
            const img = new Image();
            img.src = url;
            await img.decode();
            const c = document.createElement('canvas');
            c.width = c.height = 256;
            const k = Math.max(256 / img.naturalWidth, 256 / img.naturalHeight);
            c.getContext('2d').drawImage(img, 128 - img.naturalWidth * k / 2, 128 - img.naturalHeight * k / 2, img.naturalWidth * k, img.naturalHeight * k);
            melden('cover', { daten: c.toDataURL('image/png').split(',')[1] });
        } catch {
            melden('cover', { daten: '' });
        } finally { coverLaeuft = false; }
    };

    /** Eine Bilddatei unverändert als Base64 (für die Hülle: Profilbild und Banner in voller Auflösung). */
    const alsBase64 = async url => {
        const blob = await (await fetch(url)).blob();
        return await new Promise((ok, nein) => {
            const leser = new FileReader();
            leser.onload = () => ok(String(leser.result).split(',')[1] || '');
            leser.onerror = () => nein(leser.error);
            leser.readAsDataURL(blob);
        });
    };

    /** Eine große Datei an die Hülle geben: je Stück eine Frage, erst nach der Antwort (geschrieben) das nächste. */
    const stueckweise = async (datei, befehl, nr, signal, weiter) => {
        const STUECK = 1536 * 1024; // durch 3 teilbar: Base64 ohne Rest
        for (let ab = 0; ab < datei.size; ab += STUECK) {
            if (signal.abgebrochen) throw Object.assign(new Error('abgebrochen'), { abbruch: true });
            const daten = await new Promise((ok, nein) => {
                const leser = new FileReader();
                leser.onload = () => ok(String(leser.result).split(',')[1] || '');
                leser.onerror = () => nein(leser.error);
                leser.readAsDataURL(datei.slice(ab, ab + STUECK));
            });
            const r = await frage(befehl, { nr, daten });
            if (!r.ok) throw new Error(r.fehler || 'Schreiben fehlgeschlagen');
            weiter((ab + STUECK) / datei.size);
        }
    };
    /** Ein Stück der Datei, die die Hülle unter _datei/<nr> freigibt. */
    const dateiStueck = async (nr, von, bis) => {
        if (bis <= von) return new Blob([]);
        const a = await fetch(`/_datei/${nr}/${von}/${bis}`);
        if (!a.ok) throw new Error('Die Datei ließ sich nicht lesen.');
        return a.blob();
    };

    // Setups (setupSammeln … setupAnwenden): was gerade geteilt oder angesehen wird
    let setupAngebot = null, setupModell = null;
    /** Hintergrund eines Setups klein zum Ansehen (JPEG, Base64). '' = keins, oder nur im Netz (dort fragt niemand ungefragt an). */
    const setupBild = async h => {
        try {
            if (!h || h.type === 'video' || h.art === 'url' && !h.url.startsWith('/')) return '';
            const bild = await createImageBitmap(h.blob || await (await fetch(h.url)).blob());
            const k = Math.min(1, 720 / bild.width);
            const c = new OffscreenCanvas(Math.max(1, Math.round(bild.width * k)), Math.max(1, Math.round(bild.height * k)));
            c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
            bild.close();
            const url = URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }));
            return await alsBase64(url).finally(() => URL.revokeObjectURL(url));
        } catch { return ''; }
    };

    // Dateien einer Beatmap an die Hülle (siehe osuBilder), immer eine Anfrage nach der anderen
    let osuKette = Promise.resolve();
    const osuBilderSchicken = async (id, pfade) => {
        const t = (await bibliothek()).find(x => x.id === id);
        const norm = p => String(p || '').trim().replace(/^"|"$/g, '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
        const dateien = new Map((t?.files || []).map(f => [norm(f.name), f]));
        // Vor dem 26.12. importierte Beatmaps kennen nur Dateinamen ohne Ordner („white.png“ statt „sb/white.png“)
        const kurz = p => norm(p).split('/').pop();
        const ohneOrdner = new Map((t?.files || []).map(f => [kurz(f.name), f]));
        for (const pfad of pfade || []) {
            const f = dateien.get(norm(pfad)) || ohneOrdner.get(kurz(pfad));
            if (!f) continue;
            // Große Dateien (Videos) in Stücken zu 2 MB, damit keine Nachricht riesig wird
            const blob = f.blob || f, stueck = 2 * 1024 * 1024;
            for (let start = 0; start === 0 || start < blob.size; start += stueck) {
                const url = URL.createObjectURL(blob.size > stueck ? blob.slice(start, start + stueck) : blob);
                try {
                    melden('osubild', { lied: id, pfad: norm(pfad), daten: await alsBase64(url), anhaengen: start > 0, letztes: start + stueck >= blob.size });
                } finally { URL.revokeObjectURL(url); }
            }
        }
    };

    /** Konto-Bild im Original (die Hülle schneidet es selbst rund, groß fürs Konto und klein für die Startseite). */
    const bildSchicken = async url => {
        if (bildLaeuft) return;
        bildLaeuft = true;
        try {
            melden('bild', { daten: await alsBase64(url || '/Res/Bild/Logo/AddText_07-03-07.27.32.png') });
            letztesBild = url;
        } catch (fehler) {
            console.warn('[Nativ] Konto-Bild:', fehler);
            letztesBild = url; // nicht jede Sekunde neu versuchen
        } finally { bildLaeuft = false; }
    };
    const standSchicken = () => {
        if (!bereit) return;
        const s = stand();
        const json = JSON.stringify(s);
        if (json !== letzterStand) { letzterStand = json; melden('stand', s); }
        if (s.konto.bild !== letztesBild) bildSchicken(s.konto.bild);
        const cover = s.lied?.cover || '';
        if (cover !== letztesCover) coverSchicken(cover);
    };

    // ------------------------------------------------------------------ Downloads

    /** Ein Download (a.download mit blob: oder data:) geht an die Hülle: Sie fragt, wohin, und bekommt ihn in Stücken. */
    const speichern = async (href, name) => {
        try {
            const blob = await (await fetch(href)).blob();
            const los = await frage('speichern', { name: name || 'download', typ: blob.type || 'application/octet-stream', groesse: blob.size });
            if (!los.ok) return;
            const STUECK = 768 * 1024; // als Base64 rund 1 MB je Nachricht
            for (let ab = 0; ab < blob.size || ab === 0; ab += STUECK) {
                const teil = new Uint8Array(await blob.slice(ab, ab + STUECK).arrayBuffer());
                let bin = '';
                for (let i = 0; i < teil.length; i += 0x8000) bin += String.fromCharCode.apply(null, teil.subarray(i, i + 0x8000));
                const r = await frage('stueck', { datei: los.datei, daten: btoa(bin) });
                if (!r.ok) throw new Error(r.fehler || 'Schreiben fehlgeschlagen');
                if (blob.size === 0) break;
            }
            const ende = await frage('fertig', { datei: los.datei });
            if (!ende.ok) throw new Error(ende.fehler || 'Abschließen fehlgeschlagen');
        } catch (fehler) {
            console.error('[Nativ] Speichern:', fehler);
            window.Benachrichtigungen?.zeigen?.({ titel: 'Speichern fehlgeschlagen', text: String(fehler.message || fehler), typ: 'fehler' });
        }
    };
    const klicken = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
        const href = this.href || '';
        if (this.hasAttribute('download') && /^(blob|data):/.test(href)) { speichern(href, this.download); return; }
        return klicken.call(this);
    };

    window.AstrieNativ = {
        aktiv: true,

        oeffnen(id) {
            const t = T();
            if (!t) return;
            const app = design()?._app?.(id) || (window.Menue?.apps?.() || []).find(a => a.id === id);
            if (!app) { melden('zu', { id }); return; }
            vorn = id;
            // Schon offen: nur nach vorn holen (minimierte Fenster zurück, Overlays sind noch da)
            const da = offen.get(id);
            if (da?.win && window.WindowManager?.windows?.[da.win]) {
                t.offeneFenster().filter(w => w.id !== da.win).forEach(w => window.WindowManager.minimizeWindow(w.id));
                t.offeneOverlays().filter(el => el !== da.el).forEach(el => t._overlayZu(el));
                const wm = window.WindowManager;
                if (wm.windows[da.win].minimized) wm.restoreWindow(da.win);
                wm.focusWindow(da.win);
                t._maximieren?.(da.win);
                t._pruefen?.();
                return;
            }
            // Wie am Handy: nur eine App vorn, die anderen laufen im Hintergrund weiter
            if (t.appOffen()) t.heim();
            const vorher = t._oben();
            try {
                const r = app.los?.();
                r?.catch?.(fehler => console.error('[Nativ] App startet nicht:', fehler));
            } catch (fehler) {
                console.error('[Nativ] App startet nicht:', fehler);
            }
            window.Menue?.zuletztMerken?.({ id: app.id, name: app.name }, 'app');
            zuordnen(id, vorher);
        },

        /** Zur Startseite der Hülle: Apps laufen minimiert weiter. */
        heim() {
            vorn = null;
            T()?.heim?.();
        },

        /** In der Übersicht weggewischt: wirklich schließen. */
        beenden(id) {
            const eintrag = offen.get(id);
            offen.delete(id);
            if (vorn === id) vorn = null;
            if (eintrag?.win) window.WindowManager?.closeWindow?.(eintrag.win);
            else if (eintrag?.el) T()?._overlayZu?.(eintrag.el);
            T()?._pruefen?.();
        },

        /** Zurück-Taste: erst eine Ebene in der App. Ging das nicht, schließt die Hülle die App (zur Startseite). */
        /** Speicher lesen und schreiben für den Umzug in die App (Nativ_speicher.js); Antworten gehen über „speicherPost“ */
        async speicher(nr, art, daten) {
            if (!window.AstrieSpeicher) await window.AstrieRuntime.loadScript('/JavaScript/System/Nativ_speicher.js');
            await window.AstrieSpeicher.tun(nr, art, daten);
        },
        /**
         * Die Hülle will das Web zumachen, um Speicher zu sparen: "ja", oder was hier noch läuft. Bei "ja" ist alles
         * gespeichert, gleich danach kommt eine leere Seite.
         */
        feierabend() {
            if (offen.size) return 'Web-App offen';
            if ([...document.querySelectorAll('audio, video')].some(a => !a.paused && !a.ended)) return 'Ton oder Video';
            if (hochladen.size) return 'Datei kommt an';
            if ([...(window.AstrieMods?.mods?.values?.() || [])].some(m => m.paket?.aktiv)) return 'Mods laufen';
            if ([...konsolen.values()].some(k => k.abbruch)) return 'Konsole arbeitet';
            window.UserStatus?._save?.();
            return 'ja';
        },
        zurueck() {
            const erledigt = Boolean(T()?.zurueckInApp?.());
            melden('zurueck', { erledigt });
        },

        /** Die Hülle hat die Mitteilungen gezeigt: alle gelesen. */
        gelesen() { window.Benachrichtigungen?._alleGelesen?.(); standSchicken(); },

        mitteilungLoeschen(id) { window.Benachrichtigungen?.loeschen?.(id); standSchicken(); },

        mitteilungenLeeren() {
            const bn = window.Benachrichtigungen;
            if (!bn) return;
            bn.verlauf = [];
            bn._speichern?.();
            bn._glockeAktualisieren?.();
            bn.render?.();
            standSchicken();
        },

        /** Eine Mitteilung der Hülle kommt in dieselbe Liste wie die des Webs. */
        melden(titel, text, typ = 'info') { window.Benachrichtigungen?.zeigen?.({ titel, text, typ, quelle: 'AstrieOS' }); },

        /** Taste aus Benachrichtigung, Sperrbildschirm oder Kopfhörer: play, pause, nexttrack, previoustrack, seekto (ms). */
        /** Eine Einstellung aus einer nativen App der Hülle. Gleich danach geht der Stand zurück. */
        einstellung(schluessel, wert) {
            const e = EINSTELLUNGEN[schluessel];
            if (!e) { console.warn('[Nativ] Unbekannte Einstellung:', schluessel); return; }
            try { e.setzen(wert); } catch (fehler) { console.error('[Nativ] Einstellung:', schluessel, fehler); }
            standSchicken();
        },

        // ------------------------------------------------------------------ Musik nativ (Huelle/Nativ/Musik)
        // Die Lieder gehören in der Übergangszeit dem Web (Mediaplayer, IndexedDB): osu!, Sicherung und Lyrics schreiben
        // dorthin. Die native Musik-App holt sich die Liste, jedes Lied einmal als Datei und die Cover, und spielt selbst.

        /** Alle Lieder ohne die Dateien. Danach kommt die Liste nach jeder Änderung von selbst wieder. */
        async musikListe() {
            musikAbo = true;
            const ex = await extras();
            const fav = new Set(ex?.daten?.fav || []);
            const lieder = (await bibliothek()).filter(t => t?.blob).map(t => ({
                id: t.id, titel: t.title || '', kuenstler: t.artist || '', album: t.album || '', typ: t.type || 'audio',
                dauer: Number(t.dauer) || 0, hinzu: t.addedAt || 0, fav: fav.has(t.id), groesse: t.blob.size || 0,
                endung: endung(t),
                cover: Boolean(ex?._bildDatei?.(t)), lrc: (t.files || []).some(f => /\.lrc$/i.test(f?.name || ''))
            }));
            melden('musikliste', { lieder, listen: (ex?.daten?.listen || []).map(l => ({ id: l.id, name: l.name || '', lieder: l.lieder || [] })) });
        },

        /** Die .lrc-Datei, die neben einem Lied liegt: 'musiklrc' { lied, text } */
        async musikLrc(id) {
            const datei = (await bibliothek()).find(t => t.id === id)?.files?.find(f => /\.lrc$/i.test(f?.name || ''));
            let text = '';
            try { text = datei?.blob?.size < 1e6 ? await datei.blob.text() : ''; } catch { /* dann ohne */ }
            melden('musiklrc', { lied: id, text });
        },

        /** Ein Lied löschen (die Hülle hat schon gefragt). Danach kommt die Liste neu. */
        async musikLoeschen(id) {
            try {
                const mp = window.Mediaplayer;
                if (mp?.libraryReady) {
                    try { await mp.libraryReady; } catch { /* egal */ }
                    if (mp.tracks?.some(t => t.id === id)) { await mp.removeTrack(id, { ohneFrage: true }); }
                } else {
                    await new Promise((ok, nein) => {
                        const anfrage = indexedDB.open('astrieos_mediaplayer');
                        anfrage.onerror = () => nein(anfrage.error);
                        anfrage.onsuccess = () => {
                            const db = anfrage.result;
                            const tx = db.transaction('tracks', 'readwrite');
                            tx.objectStore('tracks').delete(id);
                            tx.oncomplete = () => { db.close(); ok(); };
                            tx.onerror = () => { db.close(); nein(tx.error); };
                        };
                    });
                    eigeneLieder = null;
                }
            } catch (fehler) { console.error('[Nativ] Lied löschen:', fehler); }
            await this.musikListe();
        },

        /** Ein Lied als Datei, in Stücken über den Port. */
        async musikDatei(id) {
            const t = (await bibliothek()).find(x => x.id === id);
            if (!t?.blob) { melden('musikdatei', { lied: id, fehler: 'nicht da' }); return; }
            const STUECK = 768 * 1024;
            for (let ab = 0, nr = 0; ab < t.blob.size; ab += STUECK, nr++) {
                const teil = new Uint8Array(await t.blob.slice(ab, ab + STUECK).arrayBuffer());
                let bin = '';
                for (let i = 0; i < teil.length; i += 0x8000) bin += String.fromCharCode.apply(null, teil.subarray(i, i + 0x8000));
                const r = await frage('musikdatei', { lied: id, nr, daten: btoa(bin), letzte: ab + STUECK >= t.blob.size }); // id ist die der Frage
                if (!r.ok) return; // die Hülle will es nicht mehr
            }
        },

        /** Cover eines Lieds: „klein“ quadratisch 320 px als PNG für Listen, „gross“ bis 1024 px als JPEG für „Jetzt läuft“. */
        async musikCover(id, art = 'klein') {
            const t = (await bibliothek()).find(x => x.id === id);
            let daten = '';
            try {
                const ex = await extras();
                if (art === 'gross') {
                    const datei = t && ex?._bildDatei?.(t);
                    if (datei) {
                        const bild = await createImageBitmap(datei);
                        const k = Math.min(1, 1024 / Math.max(bild.width, bild.height));
                        const c = document.createElement('canvas');
                        c.width = Math.round(bild.width * k);
                        c.height = Math.round(bild.height * k);
                        c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
                        bild.close();
                        daten = c.toDataURL('image/jpeg', 0.9).split(',')[1];
                    }
                } else {
                    const url = t && await ex?.bild?.(t, 'klein');
                    if (url) {
                        const img = new Image();
                        img.src = url;
                        await img.decode();
                        const c = document.createElement('canvas');
                        c.width = c.height = 320;
                        const k = Math.max(320 / img.naturalWidth, 320 / img.naturalHeight);
                        c.getContext('2d').drawImage(img, 160 - img.naturalWidth * k / 2, 160 - img.naturalHeight * k / 2, img.naturalWidth * k, img.naturalHeight * k);
                        daten = c.toDataURL('image/png').split(',')[1];
                    }
                }
            } catch (fehler) { console.warn('[Nativ] Cover:', fehler); }
            melden('musikcover', { lied: id, art, daten });
        },

        async musikHerz(id) {
            const ex = await extras();
            ex?.herz?.(id);
            if (!window.Mediaplayer) this.musikListe(); // ohne Mediaplayer meldet niemand die Änderung
        },

        /** Eigene Listen: neu {id, name, lieder} · name {id, name} · lieder {id, lieder} · weg {id}. Danach kommt die Musikliste neu. */
        async musikListen(art, daten) {
            const ex = await extras();
            if (!ex) return;
            const name = String(daten.name || '').trim().slice(0, 60), lieder = [...new Set(daten.lieder || [])].map(String);
            const alle = ex.daten.listen;
            if (art === 'neu') { if (name && !alle.some(l => l.id === daten.id)) ex.merken({ listen: [...alle, { id: String(daten.id), name, lieder }] }); }
            else if (art === 'name') { if (name) ex.listeAendern(daten.id, () => ({ name })); }
            else if (art === 'lieder') ex.listeAendern(daten.id, () => ({ lieder }));
            else if (art === 'weg') ex.listeWeg(daten.id);
        },

        /**
         * Ein Lied aus der Hülle in die Bibliothek (die Datei liegt unter _datei/<nr>). daten: { name, typ, dauer,
         * dazu: [{ nr, name, typ }] } mit .lrc und Cover daneben. Antwort: 'musikimport' { nr, ok, doppelt, lied, titel, endung, text }.
         */
        async musikImport(nr, daten) {
            const holen = async (n, name, typ) => {
                const a = await fetch(`/_datei/${n}`);
                if (!a.ok) throw new Error('Die Datei kam nicht an.');
                return new File([await a.blob()], name, { type: typ || '' });
            };
            let antwort;
            try {
                if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                const mp = window.Mediaplayer;
                if (!mp?.importFiles) throw new Error('Der Mediaplayer ist gerade nicht verfügbar.');
                await mp.libraryReady;
                const datei = await holen(nr, daten.name, daten.typ);
                // Schon da? Gleich groß und vorn, mittig und hinten derselbe Inhalt
                const probe = async b => { const t = []; for (const ab of [0, b.size >> 1, Math.max(0, b.size - 16384)]) t.push(new Uint8Array(await b.slice(ab, ab + 16384).arrayBuffer())); return t; };
                let da = null, meine = null;
                for (const t of mp.tracks) {
                    if (t.type === 'osu' || t.blob?.size !== datei.size) continue;
                    meine ??= await probe(datei);
                    const seine = await probe(t.blob);
                    if (meine.every((m, i) => m.length === seine[i].length && m.every((x, j) => x === seine[i][j]))) { da = t; break; }
                }
                if (da) antwort = { ok: false, doppelt: true, lied: da.id, titel: da.title, text: `„${da.title}“ ist schon in deiner Bibliothek.` };
                else {
                    const dazu = [];
                    for (const d of daten.dazu || []) try { dazu.push(await holen(d.nr, d.name, d.typ)); } catch { /* dann ohne */ }
                    const vorher = new Set(mp.tracks.map(t => t.id));
                    mp.importFehler = null;
                    await mp.importFiles([datei, ...dazu], { leise: true });
                    const neu = mp.tracks.find(t => !vorher.has(t.id));
                    if (!neu) throw mp.importFehler?.name === 'QuotaExceededError' ? new Error('Der Speicher ist voll.') : mp.importFehler || new Error('Das ist keine Musik.');
                    if (daten.dauer > 0) { neu.dauer = daten.dauer; neu.gelesen = 1; await mp.storeTrack(neu); } // sonst liest MusikExtras nach
                    antwort = { ok: true, lied: neu.id, titel: neu.title, endung: endung(neu), text: '' };
                }
            } catch (fehler) {
                antwort = { ok: false, text: String(fehler?.message || fehler) };
            }
            eigeneLieder = null;
            melden('musikimport', { nr, ...antwort });
            if (musikAbo && antwort.ok) { window.clearTimeout(listeWarten); listeWarten = window.setTimeout(() => this.musikListe(), 400); }
        },

        /** Spielt die native Musik? Dann schweigt der Mediaplayer im Web. Fängt er wieder an, meldet er es der Hülle. */
        musikNativ(spielt) {
            nativSpielt = Boolean(spielt);
            const a = window.Mediaplayer?.audio;
            if (nativSpielt && a && !a.paused) a.pause();
        },

        // ------------------------------------------------------------------ Dateien nativ (Huelle/Nativ/Dateien)

        /** Alle Einträge des Kontos ohne Inhalt. Fehlen die Startordner, legt sie an (wie der Dateimanager). */
        async dateienListe(fehler = '') {
            let alle = await alleDateien();
            if (!alle.some(e => e.parentId === null)) {
                await dateiSchreiben(ORDNER_START.map(name => ({ id: neueId(), accountId: konto(), parentId: null, name, kind: 'folder', size: 0, modifiedAt: Date.now(), trashedAt: null })));
                alle = await alleDateien();
            }
            melden('dateienliste', {
                konto: window.Nutzerspeicher?.getAktivesKonto?.()?.username || 'Gast!', fehler,
                eintraege: alle.map(e => ({ id: e.id, eltern: e.parentId, name: e.name, ordner: e.kind === 'folder', mime: e.mime || '', groesse: e.size || 0, geaendert: e.modifiedAt || 0, papierkorb: Boolean(e.trashedAt), privat: Boolean(e.privat) }))
            });
            window.Dateinmanager?.refresh?.(); // falls er im Web gerade offen ist
        },

        /** Ordner anlegen, umbenennen, Papierkorb, wiederherstellen, endgültig löschen, privat, Papierkorb leeren. */
        async dateiAktion(art, d = {}) {
            let fehler = '';
            try {
                const alle = await alleDateien(), jetzt = Date.now();
                const e = alle.find(x => x.id === d.id);
                const belegt = (name, eltern, ausser) => alle.some(x => x.id !== ausser && x.parentId === eltern && !x.trashedAt && x.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'));
                if (art === 'ordner' || art === 'umbenennen') {
                    const name = sauber(d.name);
                    const eltern = art === 'ordner' ? d.eltern ?? null : e?.parentId ?? null;
                    if (!name) fehler = 'Der Name ist leer.';
                    else if (belegt(name, eltern, e?.id)) fehler = `„${name}“ gibt es in diesem Ordner schon.`;
                    else if (art === 'ordner') await dateiSchreiben([{ id: neueId(), accountId: konto(), parentId: eltern, name, kind: 'folder', size: 0, modifiedAt: jetzt, trashedAt: null }]);
                    else if (e) await dateiSchreiben([{ ...e, name, modifiedAt: jetzt }]);
                } else if (art === 'papierkorb' && e) {
                    await dateiSchreiben([e, ...nachkommen(alle, e.id).filter(k => !k.trashedAt)].map(x => ({ ...x, trashedAt: jetzt, modifiedAt: jetzt })));
                } else if (art === 'zurueck' && e) {
                    const eltern = alle.some(x => x.id === e.parentId && !x.trashedAt) ? e.parentId : null;
                    await dateiSchreiben([{ ...e, parentId: eltern, trashedAt: null, modifiedAt: jetzt }, ...nachkommen(alle, e.id).map(k => ({ ...k, trashedAt: null, modifiedAt: jetzt }))]);
                } else if (art === 'loeschen' && e) {
                    const weg = [e, ...nachkommen(alle, e.id)].map(x => x.id);
                    await dateiTx('readwrite', st => { weg.forEach(id => st.delete(id)); });
                } else if (art === 'leeren') {
                    const weg = alle.filter(x => x.trashedAt).map(x => x.id);
                    await dateiTx('readwrite', st => { weg.forEach(id => st.delete(id)); });
                } else if (art === 'privat' && e) {
                    const neu = { ...e, privat: !e.privat };
                    if (!neu.privat) delete neu.privat;
                    await dateiSchreiben([neu]);
                }
            } catch (f) { fehler = String(f?.message || f); }
            await this.dateienListe(fehler);
        },

        /** Inhalt einer Datei in Stücken über den Port (zum Öffnen, Teilen, Ansehen in der Hülle). */
        async dateiHolen(id) {
            const e = (await alleDateien()).find(x => x.id === id);
            const blob = e?.blob;
            if (!blob) { melden('dateistueck', { datei: id, fehler: 'Der Inhalt fehlt.' }); return; }
            const STUECK = 768 * 1024;
            for (let ab = 0, nr = 0; ab < blob.size || nr === 0; ab += STUECK, nr++) {
                const teil = new Uint8Array(await blob.slice(ab, ab + STUECK).arrayBuffer());
                let bin = '';
                for (let i = 0; i < teil.length; i += 0x8000) bin += String.fromCharCode.apply(null, teil.subarray(i, i + 0x8000));
                const r = await frage('dateistueck', { datei: id, nr, daten: btoa(bin), letzte: ab + STUECK >= blob.size });
                if (!r.ok) return;
            }
        },

        /** Hochladen aus der Hülle (Dateiauswahl von Android): Anfang, Teile als Base64, Ende. Die Nummer vergibt die Hülle. */
        dateiAnfang(nr, name, mime, eltern) {
            hochladen.set(nr, { name: sauber(name) || 'Datei', mime: mime || 'application/octet-stream', eltern: eltern ?? null, teile: [] });
            return nr;
        },
        dateiTeil(nr, daten) {
            const h = hochladen.get(nr);
            if (!h) return;
            const bin = atob(daten), teil = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) teil[i] = bin.charCodeAt(i);
            h.teile.push(teil);
        },
        async dateiEnde(nr) {
            const h = hochladen.get(nr);
            hochladen.delete(nr);
            if (!h) return;
            const alle = await alleDateien();
            // Gibt es den Namen schon, wie am Handy üblich: „Name (2).txt“
            let name = h.name;
            const punkt = name.lastIndexOf('.'), stamm = punkt > 0 ? name.slice(0, punkt) : name, endung = punkt > 0 ? name.slice(punkt) : '';
            for (let i = 2; alle.some(x => x.parentId === h.eltern && !x.trashedAt && x.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de')); i++) name = `${stamm} (${i})${endung}`;
            const blob = new File(h.teile, name, { type: h.mime });
            await dateiSchreiben([{ id: neueId(), accountId: konto(), parentId: h.eltern, name, kind: 'file', mime: h.mime, size: blob.size, blob, modifiedAt: Date.now(), trashedAt: null }]);
            await this.dateienListe();
        },

        // ------------------------------------------------------------------ Konsole nativ (Huelle/Nativ/Konsole)

        /** Neue Sitzung; danach kommt der Prompt. */
        async konsoleStart(nr) {
            const sh = await shell();
            const k = { sitzung: sh.sitzung(), abbruch: null, warten: new Map() };
            konsolen.set(nr, k);
            konsoleMelden(nr, 'prompt', { prompt: promptVon(sh, k.sitzung) });
        },

        async konsoleAusfuehren(nr, zeile) {
            const sh = await shell(), k = konsolen.get(nr);
            if (!k) return;
            k.abbruch = new AbortController();
            const signal = k.abbruch.signal;
            let bloecke = 0;
            const io = {
                signal, stdin: null,
                zeile: (seg, klasse) => konsoleMelden(nr, 'zeile', { seg: segmente(seg), klasse: klasse || '' }),
                fehler: text => konsoleMelden(nr, 'zeile', { seg: [[String(text), 'k-rot']], klasse: '' }),
                raster: eintraege => konsoleMelden(nr, 'raster', { eintraege: segmente(eintraege) }),
                block: () => {
                    const id = ++bloecke;
                    konsoleMelden(nr, 'block', { block: id });
                    return { setzen: zeilen => konsoleMelden(nr, 'blocksetzen', { block: id, zeilen: zeilen.map(segmente) }) };
                },
                frage: text => konsoleWarten(k, nr, 'frage', { prompt: [[String(text), 'fett']] }, signal),
                taste: ms => konsoleWarten(k, nr, 'taste', {}, signal, ms),
                ui: {
                    leeren: () => konsoleMelden(nr, 'leeren'),
                    schliessen: () => konsoleMelden(nr, 'schliessen'),
                    lua: async () => konsoleMelden(nr, 'zeile', { seg: [['Lua gibt es in der nativen Konsole noch nicht. Die Konsole im Web kann es.', 'k-gelb']], klasse: '' }),
                    oeffneDatein: () => konsoleMelden(nr, 'dateien')
                }
            };
            try { await sh.ausfuehren(k.sitzung, zeile, io); }
            catch (fehler) { if (!(fehler instanceof sh.Abbruch)) io.fehler(`ash: ${fehler?.message || fehler}`); }
            k.abbruch = null;
            k.warten.clear();
            konsoleMelden(nr, 'fertig', { prompt: promptVon(sh, k.sitzung) });
        },

        /** Antwort auf eine Frage (J/n) oder eine Taste (top: q). */
        konsoleAntwort(nr, id, text) { konsolen.get(nr)?.warten.get(id)?.(text); },

        /** Strg+C: laufenden Befehl abbrechen. */
        konsoleAbbruch(nr) {
            const k = konsolen.get(nr);
            if (!k) return;
            if (k.abbruch) k.abbruch.abort();
            else { k.sitzung.code = 130; }
        },

        async konsoleVervollstaendigen(nr, vor) {
            const sh = await shell(), k = konsolen.get(nr);
            let antwort = { start: vor.length, kandidaten: [] };
            if (k) try { antwort = await sh.vervollstaendigen(k.sitzung, vor); } catch { /* keine */ }
            konsoleMelden(nr, 'vervollstaendigen', { vor, start: antwort.start, kandidaten: antwort.kandidaten.slice(0, 200) });
        },

        // ------------------------------------------------------------------ Erfolge nativ (Huelle/Nativ/Erfolge)

        /** Alle Erfolge mit Stand: frei (und wann), sonst der Fortschritt als Zahl und als Text wie im Web. */
        erfolgeListe() {
            const us = window.UserStatus;
            if (!us) { melden('erfolgeliste', { erfolge: [] }); return; }
            const daten = us.data || us._createDefaults?.() || {};
            const erfolge = (us.achievementDefinitions || []).map(d => {
                let f = null;
                try { f = d.progress?.(daten) || null; } catch { /* ohne Fortschritt */ }
                const zeit = daten.achievements?.[d.id];
                const text = w => (f?.format ? f.format(w) : String(Math.round(w)));
                return {
                    id: d.id, titel: d.title, beschreibung: d.description, kategorie: d.category || '',
                    frei: Boolean(zeit), wann: typeof zeit === 'number' ? zeit : 0,
                    aktuell: Number(f?.current) || 0, ziel: Number(f?.target) || 0,
                    fortschritt: f ? `${text(Math.min(f.current, f.target))} / ${text(f.target)}` : ''
                };
            });
            melden('erfolgeliste', { erfolge });
        },

        // ------------------------------------------------------------------ Konto und Rückblick nativ (Huelle/Nativ/Konto)

        /** Konto, alle Konten auf dem Gerät und die Zahlen von UserStatus (Rohdaten; Konto und Rückblick rechnen selbst). */
        kontoStand(fehler = '') {
            const n = ns(), us = window.UserStatus;
            const aktiv = n?.getAktivesKonto?.() || { id: 'gast', username: 'Gast!' };
            const d = us?.data || us?._createDefaults?.() || {};
            const zahl = k => Number(d[k]) || 0;
            melden('kontostand', {
                fehler,
                konto: {
                    id: String(aktiv.id), name: aktiv.username || 'Gast!', farbe: aktiv.farbe || '', banner: bannerSchluessel(aktiv),
                    passwort: Boolean(aktiv.passwordHash), hinweis: aktiv.passwortHinweis || '', gesperrt: kontoGesperrt()
                },
                konten: (n?.getAlleKonten?.() || []).map(k => ({ id: String(k.id), name: k.username || 'Gast!', passwort: Boolean(k.passwordHash), farbe: k.farbe || '' })),
                daten: {
                    besuche: zahl('visits'), aktivMs: zahl('activeMilliseconds'), laengsteMs: zahl('longestSessionMilliseconds'), lieder: zahl('musicStarts'),
                    geworfen: zahl('bnGeworfen'), fensterWuerfe: zahl('orbitFensterWuerfe'), kiaiSterne: zahl('kiaiStars'),
                    aktivProTag: d.aktivProTag || {}, musikTitel: d.musikTitel || {}, rbMonate: d.rbMonate || {}, rbTitel: d.rbTitel || {},
                    erfolge: Object.fromEntries(Object.entries(d.achievements || {}).map(([id, w]) => [id, typeof w === 'number' ? w : 1]))
                }
            });
        },

        /** Banner des Kontos im Original (volle Auflösung); die Hülle legt den Verlauf selbst darüber. */
        async kontoBanner() {
            const konto = ns()?.getAktivesKonto?.() || {};
            let daten = '';
            try { daten = await alsBase64(konto.bannerUrl || '/Res/Bild/Hintergrund/Default-Banner.png'); }
            catch (fehler) { console.warn('[Nativ] Banner:', fehler); }
            melden('kontobanner', { schluessel: bannerSchluessel(konto), daten });
        },

        /** Name, Profilbild und Banner irgendeines Kontos auf dem Gerät (osu!-Rangliste der Hülle): 'kontobilder' { id, name, bild, banner }. */
        async kontoBilder(id) {
            const k = (ns()?.getAlleKonten?.() || []).find(x => String(x.id) === String(id));
            if (!k) { melden('kontobilder', { id: String(id), fehler: 'nicht da' }); return; }
            let bild = '', banner = '';
            try { bild = await alsBase64(k.profilbildUrl || window.Menue?.STANDARD_BILD || '/Res/Bild/Logo/AddText_07-03-07.27.32.png'); } catch { /* ohne */ }
            try { banner = await alsBase64(k.bannerUrl || '/Res/Bild/Hintergrund/Default-Banner.png'); } catch { /* ohne */ }
            melden('kontobilder', { id: String(k.id), name: k.username || 'Gast!', farbe: k.farbe || '', bild, banner });
        },

        /** Wie viel Platz AstrieOS auf dem Gerät belegt (gleiche Rechnung wie im Nutzercenter): 'kontospeicher'. */
        async kontoSpeicher() {
            let kategorien = null;
            try {
                if (window.Orbit) window.Orbit._ncSpeicher = null; // frisch messen
                kategorien = (await window.Orbit?._ncSpeicherMessen?.())?.kategorien || null;
            } catch (fehler) { console.warn('[Nativ] Speicher:', fehler); }
            melden('kontospeicher', { kategorien });
        },

        /**
         * Aktionen am Konto. Danach kommt der neue Stand; mit `nr` dazu 'kontoantwort' { nr, fehler } (dann steht der Fehler nur dort).
         * wechseln {id, passwort?} · neu {name} · name {name} · farbe {farbe} · bild / banner {daten: data:-URL, '' = Standard}
         * passwort {alt?, neu ('' = entfernen), hinweis} · hinweis {hinweis} · loeschen {nach, passwort?} (erst wechseln, dann löschen)
         * Passwörter nie ins Protokoll schreiben.
         */
        async kontoAktion(art, daten = {}) {
            const n = ns();
            let fehler = '';
            try { fehler = await kontoTun(n, art, daten); }
            catch (grund) { fehler = grund?.message || 'Das ging nicht.'; }
            if (daten.nr) melden('kontoantwort', { nr: Number(daten.nr), fehler });
            this.kontoStand(daten.nr ? '' : fehler);
            standSchicken();
        },

        // ------------------------------------------------------------------ Sicherung nativ (Huelle/Nativ/Sicherung)

        /** Teile der Sicherung (Apps/Sicherung.js) mit ihrer Größe: 'sicherungteile' { teile: [{id, name, info, privat, code, bytes}], fertig, geheim, konten }. */
        async sicherungTeile() {
            const S = window.Sicherung, teile = S.TEILE.map(t => ({ id: t.id, name: t.name, info: t.info, privat: Boolean(t.privat), code: Boolean(t.code), bytes: -1 }));
            const geheim = await S._privatGezaehlt(), konten = ns()?.getAlleKonten?.().length || 1;
            const schicken = fertig => melden('sicherungteile', { teile, fertig, geheim, konten });
            schicken(false);
            let zuletzt = performance.now();
            for await (const { id, bytes } of S._messen()) {
                teile.find(t => t.id === id).bytes = bytes;
                if (performance.now() - zuletzt > 200) { schicken(false); zuletzt = performance.now(); }
            }
            schicken(true);
        },

        /** Fortschritt höchstens alle 100 ms: 'sicherungstand' { nr, anteil, titel, info }. */
        _sicherungStand(nr, von = 0, bis = 1) {
            let zuletzt = 0, titelJetzt = '';
            return {
                setzen(anteil, info, titel) {
                    if (titel) titelJetzt = titel;
                    if (!titel && performance.now() - zuletzt < 100) return;
                    zuletzt = performance.now();
                    melden('sicherungstand', { nr, anteil: von + (bis - von) * Math.max(0, Math.min(1, anteil)), titel: titelJetzt, info: info || '' });
                }
            };
        },

        /**
         * Sicherung bauen und in Stücken an die Hülle geben: 'sicherungstueck' { nr, daten } (die Hülle antwortet, wenn es geschrieben
         * ist), am Ende 'sicherungende' { nr, fehler, abbruch, name, bytes }. art: 'backup' | 'teilen'. osu: Angaben zu den Runden der
         * Hülle; die Datei dazu liegt unter _datei/<nr>.
         */
        async sicherungErstellen(nr, art, ids, osu = null, app = null) {
            const S = window.Sicherung;
            const ende = daten => melden('sicherungende', { nr, fehler: '', abbruch: false, ...daten });
            if (kontoGesperrt()) { ende({ fehler: 'Melde dich zuerst im Konto an.' }); return; }
            if (S._laeuft) { ende({ fehler: 'Es läuft schon eine Sicherung.' }); return; }
            S._laeuft = true;
            const signal = S._signal = { abgebrochen: false };
            try {
                // Privates kommt nie in eine Datei zum Teilen, egal was gewählt ist
                const gewaehlt = S.TEILE.filter(t => ids.includes(t.id) && !(art === 'teilen' && t.privat)).map(t => t.id);
                // Was nur die Hülle hat: osu!-Runden als eigene Datei, ihre Einstellungen gleich im Verzeichnis
                const mitOsu = osu && art !== 'teilen', nativ = { ...(mitOsu ? { osu } : {}), ...(app ? { einstellungen: app } : {}) };
                const dazu = Object.keys(nativ).length ? { manifest: { nativ }, dateien: mitOsu ? [{ pfad: 'nativ/osu.zip', blob: await (await fetch(`/_datei/${nr}`)).blob() }] : [] } : null;
                const f = this._sicherungStand(nr, 0, 0.35);
                f.setzen(0, '', 'Sammle deine Daten …');
                const { datei, name } = await S._bauen(art, gewaehlt, f, dazu);
                const g = this._sicherungStand(nr, 0.35, 1);
                g.setzen(0, '', 'Schreibe die Datei …');
                await stueckweise(datei, 'sicherungstueck', nr, signal, anteil => g.setzen(anteil));
                ende({ name, bytes: datei.size });
                window.dispatchEvent(new CustomEvent('astrie-sicherung', { detail: { art: 'export', groesse: datei.size, teile: gewaehlt } }));
            } catch (fehler) {
                if (!fehler?.abbruch) console.error('[Nativ] Sicherung:', fehler);
                ende({ abbruch: Boolean(fehler?.abbruch), fehler: fehler?.abbruch ? '' : fehler?.message || 'Das ging nicht.' });
            } finally { S._laeuft = false; }
        },

        /** Einspielen: Die Hülle hat die Datei schon geprüft und gibt sie unter _datei/<nr>/<von>/<bis> stückweise. Danach lädt AstrieOS neu. */
        async sicherungLaden(nr, groesse, ids, modus) {
            const S = window.Sicherung;
            const ende = daten => melden('sicherungende', { nr, fehler: '', abbruch: false, ...daten });
            if (kontoGesperrt()) { ende({ fehler: 'Melde dich zuerst im Konto an.' }); return; }
            if (S._laeuft) { ende({ fehler: 'Es läuft schon eine Sicherung.' }); return; }
            S._laeuft = true;
            S._signal = { abgebrochen: false };
            try {
                const leser = await new S._ZipLeser({ size: groesse, holen: (von, bis) => dateiStueck(nr, von, bis) }).oeffnen();
                const manifest = await leser.json('manifest.json');
                if (manifest?.format !== 'astrie-sicherung' || manifest.version > 1) throw new Error('Das ist keine Sicherung, die diese Version lesen kann.');
                const f = this._sicherungStand(nr);
                f.setzen(0, '', 'Spiele die Sicherung ein …');
                const { zusammenfassung } = await S._einspielen(leser, manifest, { gewaehlt: new Set(ids), modus: modus === 'ersetzen' ? 'ersetzen' : 'zusammen' }, f);
                const besitzer = (ns()?.getAlleKonten?.() || []).some(k => k.id === manifest.kontoId);
                ende({ ergebnis: zusammenfassung, konto: besitzer ? String(manifest.kontoId) : '' });
                window.dispatchEvent(new CustomEvent('astrie-sicherung', { detail: { art: 'import', teile: ids } }));
                window.setTimeout(() => location.reload(), 300); // erst danach greift alles
            } catch (fehler) {
                if (!fehler?.abbruch) console.error('[Nativ] Sicherung laden:', fehler);
                ende({ abbruch: Boolean(fehler?.abbruch), fehler: fehler?.abbruch ? '' : S._voll(fehler) ? 'Der Speicher ist voll. Neu Angelegtes ist wieder weg.' : fehler?.message || 'Das ging nicht.' });
            } finally { S._laeuft = false; }
        },

        sicherungAbbrechen() { if (window.Sicherung?._signal) window.Sicherung._signal.abgebrochen = true; },

        // ------------------------------------------------------------------ Freunde nativ (Huelle/Nativ/Freunde)

        /** So heißt AstrieOS im Netz. Links aus der App (Freunde, Setups) müssen bei anderen aufgehen. */
        ADRESSE: 'https://astrieos.netlify.app',

        /** Eigener Code (Link, QR als Zeilen aus 0 und 1, 4 Symbole) und die Liste: 'freunde'. Danach nach jeder Änderung von selbst. */
        async freundeStand() {
            const F = window.Freunde;
            if (!F || !window.crypto?.subtle) { melden('freunde', { fehler: 'Freunde gehen hier nicht.' }); return; }
            if (kontoGesperrt()) { melden('freunde', { fehler: 'Melde dich zuerst im Konto an.' }); return; }
            if (!freundeAbo) {
                freundeAbo = true;
                window.addEventListener('astrie-freunde', () => this.freundeStand());
            }
            try {
                const ich = await F.meineKarte(), link = await F.meinLink();
                melden('freunde', {
                    ich: { id: ich.id, name: ich.n }, link, qr: QR.matrix(link, 'L').module.map(z => z.map(m => (m ? '1' : '0')).join('')),
                    symbole: window.Zusammen?.SYMBOLE || [],
                    liste: F.liste().map(f => ({ id: f.id, name: f.n, seit: f.seit || 0, gesehen: f.gesehen || 0, bild: f.bild ? f.bild.split(',')[1] : '' }))
                });
            } catch (fehler) { melden('freunde', { fehler: fehler?.message || 'Das ging nicht.' }); }
        },

        /** Einen Freundes-Code prüfen, ohne etwas zu speichern: 'freundkarte' { nr, fehler, id, name, du, schon, code }. */
        async freundLesen(nr, text) {
            try {
                if (kontoGesperrt()) throw new Error('Melde dich zuerst im Konto an.');
                const k = await Freunde.linkLesen(text);
                const code = String(text).match(/#freund=[A-Za-z0-9_-]+/)[0];
                melden('freundkarte', { nr, fehler: '', id: k.id, name: k.n, du: k.id === (await Freunde.meineKarte()).id, schon: Boolean(Freunde.finden(k.id)), code });
            } catch (fehler) { melden('freundkarte', { nr, fehler: fehler?.message || 'Das ging nicht.' }); }
        },

        /** Einen QR-Code auf einem Bild suchen (liegt unter _datei/<nr>), dann wie freundLesen. */
        async freundBild(nr) {
            let text;
            try { text = await this._codeAusBild(nr); } catch (fehler) { melden('freundkarte', { nr, fehler: fehler.message }); return; }
            await this.freundLesen(nr, text);
        },

        /** Text des QR-Codes auf dem Bild unter _datei/<nr>; wirft mit einem Satz für den Nutzer. */
        async _codeAusBild(nr) {
            let text = null;
            try {
                const bild = await createImageBitmap(await (await fetch(`/_datei/${nr}`)).blob());
                // Je nach Abstand liest der Leser mal das große, mal das kleine Bild besser
                for (const lang of [1000, 1600, 700, 2400, 500]) {
                    const k = Math.min(1, lang / Math.max(bild.width, bild.height));
                    const c = document.createElement('canvas');
                    c.width = Math.max(1, Math.round(bild.width * k));
                    c.height = Math.max(1, Math.round(bild.height * k));
                    const x = c.getContext('2d', { willReadFrequently: true });
                    x.drawImage(bild, 0, 0, c.width, c.height);
                    text = QRLesen.lesen(x.getImageData(0, 0, c.width, c.height));
                    if (text) break;
                    await new Promise(r => setTimeout(r));
                }
                bild.close();
            } catch { throw new Error('Das Bild ließ sich nicht öffnen.'); }
            if (!text) throw new Error('Auf dem Bild ist kein QR-Code zu finden. Geh näher heran und halt das Handy ruhig.');
            return text;
        },

        /** 'dazu' { code } oder 'weg' { id }. Der neue Stand kommt von selbst, ein Fehler als 'freundfehler'. */
        async freundAktion(art, daten = {}) {
            try {
                if (kontoGesperrt()) throw new Error('Melde dich zuerst im Konto an.');
                if (art === 'dazu') await Freunde.hinzufuegen(await Freunde.linkLesen(daten.code));
                else if (art === 'weg') Freunde.entfernen(String(daten.id || ''));
            } catch (fehler) { melden('freundfehler', { fehler: fehler?.message || 'Das ging nicht.' }); }
        },

        // ------------------------------------------------------------------ Setups nativ (Huelle/Nativ/Freunde/Setup*.cs)
        // Bauen, Verschlüsseln und Prüfen macht Apps/Setup_teilen.js, die Hülle zeigt es. Bis setupAnwenden ändert sich nichts.

        /** Was sich teilen lässt: 'setupangebot' { nr, fehler, name, einstellungen, gruppen, farbe, hintergrund, studio, mods, bild }. */
        async setupSammeln(nr) {
            try {
                if (kontoGesperrt()) throw new Error('Melde dich zuerst im Konto an.');
                const S = window.SetupTeilen, a = setupAngebot = await S._sammeln(), h = a.hintergrund;
                melden('setupangebot', {
                    nr, fehler: '', name: a.name, einstellungen: Object.keys(a.einstellungen).length, gruppen: S.intern.gruppenText(a.einstellungen),
                    hintergrund: h ? { eigen: h.art === 'datei', quelle: h.quelle || '', bytes: h.blob?.size || 0, video: h.type === 'video' } : null,
                    studio: a.studio?.elemente ? { elemente: a.studio.elemente, bilder: a.studio.bilder.length, privat: a.studio.privat, bytes: a.studio.bilder.reduce((n, b) => n + b.blob.size, 0) } : null,
                    mods: a.alleMods.map(m => ({ id: m.id, name: m.name, an: m.aktiv, bytes: m.groesse, rechte: m.erlaubnisse.map(S.intern.erlaubnisName) })),
                    bild: await setupBild(h)
                });
            } catch (fehler) { melden('setupangebot', { nr, fehler: fehler?.message || 'Das ging nicht.' }); }
        },

        /**
         * wahl: { name, weg: 'freunde' | 'datei' | 'link', hintergrund, studio, mods: [id], freunde: [id] }, nativ: Aussehen der Hülle.
         * Eine Datei kommt in Stücken ('setupstueck', die Hülle antwortet), am Ende 'setupende' { nr, fehler, name, bytes, abdruck, fuer, link, qr }.
         */
        async setupBauen(nr, { wahl, nativ }) {
            const S = window.Sicherung, T = window.SetupTeilen;
            const ende = daten => melden('setupende', { nr, fehler: '', name: '', bytes: 0, abdruck: '', fuer: 0, link: '', qr: [], ...daten });
            if (kontoGesperrt() || !setupAngebot) { ende({ fehler: 'Melde dich zuerst im Konto an.' }); return; }
            if (S._laeuft) { ende({ fehler: 'Gerade läuft schon etwas anderes. Versuch es gleich noch einmal.' }); return; }
            S._laeuft = true;
            const signal = S._signal = { abgebrochen: false };
            try {
                const zustand = { ...wahl, mods: new Set(wahl.mods), freunde: new Set(wahl.freunde) };
                if (wahl.weg === 'link') {
                    const { link, abdruck } = await T._linkBauen(zustand, setupAngebot, nativ);
                    let qr = [];
                    if (link.length <= T.intern.MAX_QR) try { qr = QR.matrix(link, 'L').module.map(z => z.map(m => (m ? '1' : '0')).join('')); } catch { /* zu lang */ }
                    ende({ link, abdruck, qr });
                    return;
                }
                if (wahl.weg === 'freunde' && !wahl.freunde.some(id => window.Freunde?.finden(id))) throw new Error('Wähle mindestens einen Freund.');
                const f = { setzen: (anteil, info) => melden('setupstand', { nr, anteil: Math.min(1, anteil) * 0.6, info: info || '' }) };
                const { datei, dateiname, abdruck, fuer } = await T._packen(zustand, setupAngebot, f, nativ);
                await stueckweise(datei, 'setupstueck', nr, signal, anteil => melden('setupstand', { nr, anteil: 0.6 + 0.4 * anteil, info: '' }));
                ende({ name: dateiname, bytes: datei.size, abdruck, fuer });
            } catch (fehler) {
                if (!fehler?.abbruch) console.error('[Nativ] Setup:', fehler);
                ende({ fehler: fehler?.abbruch ? 'Abgebrochen.' : fehler?.message || 'Das ging nicht.' });
            } finally { S._laeuft = false; }
        },

        /** Eine .astrie unter _datei/<nr> (mit { groesse }) oder einen Link ({ link }) prüfen: 'setupmodell'. Gespeichert wird nichts. */
        async setupLesen(nr, { groesse = 0, link = '' }) {
            setupModell = null;
            try {
                if (kontoGesperrt()) throw new Error('Melde dich zuerst im Konto an.');
                const S = window.SetupTeilen, i = S.intern;
                await window.AstrieMods?.init?.();
                let m;
                if (link) {
                    const teil = String(link).split(i.LINK_PRAEFIX)[1]?.match(/^[A-Za-z0-9_-]+/)?.[0];
                    if (!teil) throw new Error('Das ist kein Link zu einem Setup.');
                    m = await S._modellAusLink(teil).catch(fehler => { throw new Error(`Der Link ist kaputt. Er wurde vielleicht nicht ganz kopiert. (${fehler?.message || fehler})`); });
                } else m = await S._modellAusZip(await new window.Sicherung._ZipLeser({ size: groesse, holen: (von, bis) => dateiStueck(nr, von, bis) }).oeffnen(), groesse);
                setupModell = { nr, m };
                const a = m.absender, h = m.hintergrund, st = m.studio, e = m.einstellungen;
                melden('setupmodell', {
                    nr, fehler: '', name: m.name, von: m.von, link: m.quelle === 'link', erstellt: String(m.erstellt || ''), bytes: m.groesse, abdruck: m.abdruck,
                    einstellungen: Object.keys(e).length, gruppen: i.gruppenText(e), ignoriert: m.ignoriert,
                    absender: a ? { art: a.ich ? 'ich' : a.freund ? 'freund' : 'fremd', name: a.freund?.n || a.n, fuer: Math.max(1, (a.fuer || 1) - 1) } : null,
                    hintergrund: h ? { kaputt: Boolean(h.kaputt), grund: h.grund || '', name: h.format?.name || '', bytes: h.groesse || 0, quelle: h.quelle || '', url: h.quelle && h.quelle !== 'astrie' ? h.url : '' } : null,
                    studio: st ? { elemente: st.elemente, bilder: st.bilder.length, kaputt: st.kaputt, lua: st.lua, schirme: st.schirme } : null,
                    mods: m.mods.map(x => ({ id: x.id, name: x.name, version: x.version || '', kaputt: x.kaputt || '', vorhanden: x.vorhanden || '', bytes: x.groesse || 0,
                        rechte: (x.erlaubnisse || []).map(i.erlaubnisName), heikel: (x.erlaubnisse || []).some(r => i.HEIKEL.has(r)) })),
                    // Ohne eigenen Teil für die App (aus dem Browser geteilt) nimmt sie, was ihrem Aussehen entspricht
                    nativ: m.nativ, design: String(e.touchDesign || ''), schema: String(e.touchSchema || ''),
                    farbe: e.materialYouEnabled !== false && /^#[0-9a-f]{6}$/i.test(e.materialYouColor || '') ? e.materialYouColor : '',
                    bild: await setupBild(h?.kaputt ? null : h && { ...h, type: h.format?.type || h.type })
                });
            } catch (fehler) {
                console.warn('[Nativ] Setup lesen:', fehler);
                melden('setupmodell', { nr, fehler: fehler?.nichtFuerMich
                    ? `${fehler.absender?.n || 'Jemand'} hat dieses Setup nur für bestimmte Leute verschlüsselt, und du bist nicht dabei. Schickt euch eure Freundes-Codes und versucht es noch einmal.`
                    : fehler?.message || 'Das ging nicht.' });
            }
        },

        /** Das zuletzt gelesene Setup übernehmen: { gelesen, vorschau, studio, bild, mods: { id: 'weg' | 'aus' | 'an' } } → 'setupfertig' { nr, fehler, mods }, dann lädt AstrieOS neu. */
        async setupAnwenden(nr, { gelesen, vorschau, studio, bild, mods }) {
            const S = window.Sicherung;
            try {
                if (kontoGesperrt()) throw new Error('Melde dich zuerst im Konto an.');
                if (setupModell?.nr !== gelesen) throw new Error('Das Setup ist nicht mehr geladen. Öffne es noch einmal.');
                if (S._laeuft) throw new Error('Gerade läuft schon etwas anderes. Versuch es gleich noch einmal.');
                S._laeuft = true;
                const m = setupModell.m;
                if (m.studio) m.studio.wahl = studio ? 'an' : 'weg';
                // Ein Bild aus dem Netz kann das Web hier nicht laden: Die Hülle hat es geholt (_datei/<nr>), sonst bleibt der Hintergrund, wie er ist
                if (m.hintergrund?.art === 'url' && m.hintergrund.quelle !== 'astrie') {
                    const blob = bild ? await (await fetch(`/_datei/${nr}`)).blob() : null;
                    const format = blob && await window.SetupTeilen.intern.formatErkennen(blob);
                    m.hintergrund = format ? { art: 'datei', format, blob: new Blob([blob], { type: format.mime }), groesse: blob.size } : null;
                }
                m.mods.forEach(x => { x.wahl = !x.kaputt && ['aus', 'an'].includes(mods?.[x.id]) ? mods[x.id] : 'weg'; });
                const namen = await window.SetupTeilen._uebernehmen(m, { vorschau, f: { setzen() {} } });
                setupModell = null;
                melden('setupfertig', { nr, fehler: '', mods: namen });
                window.setTimeout(() => location.reload(), 300);
            } catch (fehler) {
                melden('setupfertig', { nr, fehler: fehler?.message || 'Das ging nicht.' });
            } finally { S._laeuft = false; }
        },

        /** Aussehen vor dem letzten Setup zurückholen: 'setupfertig', dann lädt AstrieOS neu. */
        async setupZurueck(nr) {
            try {
                if (kontoGesperrt()) throw new Error('Melde dich zuerst im Konto an.');
                const wo = window.SetupTeilen.intern.VORHER;
                const vorher = JSON.parse(localStorage.getItem(wo) || 'null');
                if (!vorher) throw new Error('Es ist kein früheres Aussehen gespeichert.');
                await window.SetupTeilen._zurueckdrehen(vorher, { neuLaden: false });
                localStorage.removeItem(wo);
                melden('setupfertig', { nr, fehler: '', mods: [] });
                window.setTimeout(() => location.reload(), 300);
            } catch (fehler) { melden('setupfertig', { nr, fehler: fehler?.message || 'Das ging nicht.' }); }
        },

        // ------------------------------------------------------------------ Zusammen nativ (Huelle/Nativ/Zusammen)

        /** Darf „Zusammen gestalten“ sich verbinden? Der Schalter liegt in der Hülle, anfangs aus. */
        zusammenErlauben(an) {
            zusammenAn = Boolean(an) && Boolean(window.Zusammen && Rtc);
            sessionStorage.setItem('astrieos_zusammen_an', zusammenAn ? '1' : ''); // nach einem Neuladen geht der Raum gleich weiter
            if (!window.Zusammen) return;
            zusammenEinrichten();
            if (!zusammenAn && Zusammen.raum) Zusammen.verlassen({ behalten: true, still: true });
            zusammenStand();
        },

        /** Knopf „Zusammen gestalten“ im Web: Die Hülle hat dafür eine eigene App. */
        zusammenZeigen() { melden('zusammenzeigen'); },

        /**
         * Etwas im Raum tun; danach 'zusammenantwort' { nr, fehler, … }. Der Stand kommt von selbst als 'zusammen'.
         * oeffnen · code {text} · bild (QR-Foto unter _datei/<nr>) · einladen · annehmen · passt {ja} · pruefungweg
         * reinlassen / ablehnen / freund {id} · freundantwort {id, ja} · rolle · konflikt {k, wahl} · schnappschuss {i}
         * verlassen {behalten} · internet {an} · ohneklopfen {an} · server · neuladen
         */
        async zusammenTun(nr, art, daten = {}) {
            try {
                if (!zusammenAn) throw new Error('Zusammen gestalten ist ausgeschaltet.');
                if (kontoGesperrt()) throw new Error('Melde dich zuerst im Konto an.');
                melden('zusammenantwort', { nr, fehler: '', ...(await zusammenArbeit(nr, art, daten) || {}) });
            } catch (fehler) { melden('zusammenantwort', { nr, fehler: fehler?.message || 'Das ging nicht.' }); }
            zusammenStand();
        },

        /** Profilbild oder Banner aus dem Raum, höchstens so breit: 'zusammenbild' { hash, daten }. */
        async zusammenBild(hash, breite) {
            const blob = window.Zusammen?._bilder.get(hash);
            let daten = '';
            try {
                const bild = await createImageBitmap(blob);
                const k = Math.min(1, breite / bild.width);
                const c = new OffscreenCanvas(Math.max(1, Math.round(bild.width * k)), Math.max(1, Math.round(bild.height * k)));
                c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
                bild.close();
                const url = URL.createObjectURL(await c.convertToBlob({ type: 'image/png' }));
                daten = await alsBase64(url).finally(() => URL.revokeObjectURL(url));
            } catch { /* kein Bild, das sich zeigen lässt */ }
            melden('zusammenbild', { hash, daten });
        },

        /** Antwort des Heimnetz-Servers auf 'raumfrage' (status 0 = nicht erreichbar). */
        raumAntwort(nr, status, text) { raumFragen.get(nr)?.({ status, text }); raumFragen.delete(nr); },

        /** Vom Strom des Heimnetz-Servers: 'offen', 'zeile' (mit Text) oder 'zu'. */
        raumStrom(nr, art, text) { if (raumStrom?.nr === nr) raumStrom.vonHuelle(art, text); },

        // ------------------------------------------------------------------ Astrie Studio nativ (Huelle/Nativ/Studio)

        /**
         * stand {} → 'studiostand' (danach nach jeder Änderung von selbst) · speichern {elemente, einrasten, schrift, schriften}: nur der Handy-Bildschirm,
         * Desktop, Big Screen, System-Teile und Schriften bleiben, wie sie sind · bild {id} → 'studiobild' { id, daten } ·
         * import {datei, name, typ, b, h, privat} (die Hülle hat es schon neu gezeichnet, also ohne EXIF und Ort) ·
         * privat {id, an} · loeschen {id} · modknopf {mod, widget, knopf} ·
         * schrift {id} → 'studioschrift' { id, dateien } · schriftdatei {datei, name}: eigene Schrift, wie im Studio geprüft ·
         * schriftgoogle {name, gewichte, dateien: [{datei, gewicht}]}: von der Hülle geladen · schriftweg {id}
         * Antwort 'studioantwort' { nr, fehler, id }.
         */
        async studioTun(nr, art, daten = {}) {
            const S = window.Studio;
            let fehler = '', id = '';
            try {
                if (!S) throw new Error('Das Studio fehlt.');
                if (art === 'stand') { studioAbo = true; await studioStand(); } else if (art === 'speichern') {
                    const d = structuredClone(S.daten());
                    d.bildschirme.handy.elemente = Array.isArray(daten.elemente) ? daten.elemente : [];
                    d.einrasten = daten.einrasten !== false;
                    if (typeof daten.schrift === 'string') { if (daten.schrift) d.schrift.widgets.handy = daten.schrift; else delete d.schrift.widgets.handy; }
                    if (typeof daten.schriftAlles === 'string') d.schrift.alles = daten.schriftAlles;
                    // Namen der benutzten Schriften: Ein geteiltes Setup nennt sie, die Dateien bleiben hier
                    for (const f of daten.schriften || []) if (!d.schriften.some(x => x.id === f.id)) d.schriften.unshift({ id: f.id, name: f.name, gewichte: '' });
                    S.speichern(d);
                } else if (art === 'bild') {
                    const b = await S.Bilder.holen(daten.id);
                    let inhalt = '';
                    if (b?.blob && b.konto === S.kontoId()) {
                        const url = URL.createObjectURL(b.blob);
                        try { inhalt = await alsBase64(url); } finally { URL.revokeObjectURL(url); }
                    }
                    melden('studiobild', { id: String(daten.id), konto: String(S.kontoId()), daten: inhalt });
                } else if (art === 'import') {
                    const a = await fetch(`/_datei/${Number(daten.datei)}`);
                    if (!a.ok) throw new Error('Die Datei kam nicht an.');
                    const eintrag = {
                        id: `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, konto: S.kontoId(),
                        name: String(daten.name || 'Bild').replace(/\.[a-z0-9]+$/i, '').slice(0, 80),
                        blob: new Blob([await a.arrayBuffer()], { type: String(daten.typ || 'image/jpeg') }),
                        b: Number(daten.b) || 1, h: Number(daten.h) || 1, privat: daten.privat === true, zeit: Date.now()
                    };
                    await S.req((await S.store('readwrite')).put(eintrag));
                    id = eintrag.id;
                    window.dispatchEvent(new CustomEvent('astrie-studio-bilder'));
                } else if (art === 'privat') await S.Bilder.setzen(daten.id, { privat: daten.an === true });
                else if (art === 'loeschen') await S.Bilder.entfernen(daten.id);
                else if (art === 'schrift') {
                    const e = await window.StudioSystem.Schriften.holen(daten.id), dateien = [];
                    for (const d of (e?.dateien || []).filter(d => (d.stil || 'normal') === 'normal').slice(0, 16)) {
                        const url = URL.createObjectURL(d.blob);
                        try { dateien.push({ gewicht: String(d.gewicht || '400'), daten: await alsBase64(url) }); } finally { URL.revokeObjectURL(url); }
                    }
                    melden('studioschrift', { id: String(daten.id), konto: String(S.kontoId()), dateien });
                } else if (art === 'schriftdatei') {
                    const a = await fetch(`/_datei/${Number(daten.datei)}`);
                    if (!a.ok) throw new Error('Die Datei kam nicht an.');
                    id = await window.StudioSystem.Schriften.dateiHinzufuegen(new File([await a.arrayBuffer()], String(daten.name || 'Schrift.ttf'), { type: 'font/ttf' }));
                } else if (art === 'schriftgoogle') {
                    const dateien = [];
                    for (const d of daten.dateien || []) {
                        const a = await fetch(`/_datei/${Number(d.datei)}`);
                        if (!a.ok) throw new Error('Die Datei kam nicht an.');
                        dateien.push({ blob: new Blob([await a.arrayBuffer()], { type: 'font/ttf' }), gewicht: String(d.gewicht), stil: 'normal', bereich: '' });
                    }
                    const name = String(daten.name);
                    id = `g:${name}`;
                    if (!S.schriftId(id) || !dateien.length) throw new Error('Diese Schrift geht nicht.');
                    await window.StudioSystem.Schriften._speichern({ schrift: id, name, quelle: 'google', gewichte: String(daten.gewichte || '400'), dateien });
                } else if (art === 'schriftweg') await window.StudioSystem.Schriften.entfernen(daten.id);
                else if (art === 'modknopf') { if (!window.AstrieMods?.widgetKnopf?.(daten.mod, daten.widget, daten.knopf)) throw new Error('Die Mod antwortet nicht.'); }
            } catch (f) { fehler = String(f?.message || f || 'Fehler'); }
            melden('studioantwort', { nr, fehler, id });
        },

        // ------------------------------------------------------------------ Hintergründe nativ (Huelle/Nativ/Hintergrund)

        /** Alle Hintergründe mit ihren Angaben und das automatische Wechseln: 'hintergrundliste'. Danach nach jeder Änderung von selbst. */
        async hintergrundListe() {
            hintergrundAbo = true;
            const n = ns(), H = window.Hintergruende, W = window.HintergrundWechsel;
            if (!n || !H) { melden('hintergrundliste', { liste: [] }); return; }
            const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
            try { await n._wallpaperStorageReady; } catch { /* ohne Dateien */ }
            const schicken = async () => {
                const groessen = await n.wallpaperGroessen().catch(() => new Map());
                const jetzt = n.hintergrundLaden(), wechsel = W?.werte || { takt: 'aus', aus: 'alle' };
                melden('hintergrundliste', {
                    liste: n.ladeWallpaperListe().map(w => {
                        const klein = String(w.thumbnail || w.url || '');
                        return {
                            id: String(w.id), name: String(w.name || 'Wallpaper'), art: H.artVon(w), favorit: Boolean(w.favorit),
                            aktiv: jetzt.wallpaperId ? w.id === jetzt.wallpaperId : Boolean(jetzt.url) && w.url === jetzt.url,
                            b: Number(w.info?.b) || 0, h: Number(w.info?.h) || 0, bytes: groessen.get(w.id) || 0, nur: Boolean(w.info?.nur), web: Boolean(w.web),
                            quelle: H.quelleVon(w), seite: String(w.quelle?.seite || ''), wallhaven: w.quelle?.art === 'wallhaven' ? String(w.quelle.id || '') : '',
                            vorschau: `${klein.length}:${klein.slice(-40)}`, leistung: H.leistung(w),
                            geht: H.gehtListe(w).map(([stand, text, ...werte]) => ({ stand, text: T(text, ...werte) }))
                        };
                    }),
                    takt: wechsel.takt, aus: wechsel.aus, anzahl: W?.auswahl?.().length || 0, naechster: W?.naechster?.()?.getTime?.() || 0
                });
            };
            await schicken();
            // Neuen und älteren Einträgen fehlen Größe, Vorschaubild oder „Was läuft davon?“: einmal nachholen, eins nach dem anderen.
            if (hintergrundHolt) return;
            hintergrundHolt = true;
            try {
                let neu = false;
                for (const w of n.ladeWallpaperListe()) if (w.info?.v !== H.VERSION) { await H.nachsehen(w); neu = true; }
                if (neu) await schicken();
            } finally { hintergrundHolt = false; }
        },

        /**
         * Bild eines Hintergrunds als JPEG, höchstens <breite> Pixel breit; id '' = der eingestellte. Von Videos, Szenen und
         * Web-Wallpapern ein Standbild. 'hintergrundbild' { id, breite, schluessel, daten } ('' = gibt es nicht).
         */
        async hintergrundBild(id, breite) {
            const n = ns(), H = window.Hintergruende, schluessel = hintergrundSchluessel();
            let daten = '';
            try {
                await n._wallpaperStorageReady;
                const jetzt = n.hintergrundLaden(), wunsch = id || jetzt.wallpaperId;
                const w = n.ladeWallpaperListe().find(x => x.id === wunsch);
                const klein = breite <= 640 && String(w?.thumbnail || '').startsWith('indexeddb:') ? w.thumbnail : '';
                const url = klein || w?.url || (id ? '' : jetzt.url);
                if (url) {
                    const blob = await (await fetch(await n.resolveWallpaperUrl(url))).blob();
                    // Vorschaubilder sind schon klein und JPEG: so, wie sie sind
                    const jpeg = klein && blob.type === 'image/jpeg' ? blob : await H.vorschaubild(blob, !klein && (w ? w.type : jetzt.type) === 'video' ? 'video' : 'static', breite);
                    const adresse = URL.createObjectURL(jpeg);
                    try { daten = await alsBase64(adresse); } finally { URL.revokeObjectURL(adresse); }
                }
            } catch (fehler) { console.warn('[Nativ] Hintergrundbild:', fehler); }
            melden('hintergrundbild', { id: id || '', breite, schluessel, daten });
        },

        /**
         * Die Datei eines Hintergrunds, wie sie ist (Bild, GIF, Video): 'hintergrunddatei' { id, daten, anhaengen, letztes } in
         * Stücken; daten '' = gibt es nicht. Hier umzurechnen dauert versteckt Sekunden, Android öffnet sie selbst.
         */
        async hintergrundDatei(id) {
            const n = ns();
            try {
                await n._wallpaperStorageReady;
                const w = n.ladeWallpaperListe().find(x => x.id === id);
                const blob = await (await fetch(await n.resolveWallpaperUrl(w.url))).blob(), stueck = 3 * 1024 * 1024;
                if (!blob.size) throw new Error('leer');
                for (let start = 0; start < blob.size; start += stueck) {
                    const url = URL.createObjectURL(blob.slice(start, start + stueck));
                    try {
                        melden('hintergrunddatei', { id, daten: await alsBase64(url), anhaengen: start > 0, letztes: start + stueck >= blob.size });
                    } finally { URL.revokeObjectURL(url); }
                    if (blob.size > stueck) await new Promise(ok => setTimeout(ok, 12)); // die Hülle schreibt mit
                }
            } catch (fehler) {
                console.warn('[Nativ] Hintergrund:', fehler);
                melden('hintergrunddatei', { id, daten: '', letztes: true });
            }
        },

        /**
         * nehmen {id, '' = Standard} · favorit {id} · name {id, name} · loeschen {id} · wechsel {takt, aus} · jetzt {}
         * import {datei, name, typ, einstellen, wallhaven?, bild?, standbild?, b?, h?} (die Hülle legt die Datei unter _datei/<Nummer> bereit,
         * bei Videos auch ein Standbild: hier versteckt dauert das über 4 s)
         * Antwort 'hintergrundantwort' { nr, fehler, id }, danach die neue Liste.
         */
        async hintergrundAktion(art, daten = {}) {
            const n = ns(), H = window.Hintergruende, E = window.EinstellungenHintergrund, W = window.HintergrundWechsel;
            let fehler = '', neueKennung = '';
            const einstellen = async id => {
                window.WebWallpaper?.freigeben?.(id);
                if (!await n.setzeWallpaperAlsAktiv(id)) throw new Error('Der Hintergrund ließ sich nicht laden.');
            };
            try {
                await n._wallpaperStorageReady;
                const w = daten.id ? n.ladeWallpaperListe().find(x => x.id === daten.id) : null;
                if (daten.id && !w) throw new Error('Den Hintergrund gibt es nicht mehr.');
                if (art === 'nehmen') { if (w) await einstellen(w.id); else E._standard(); }
                else if (art === 'favorit' && w) n.merkeWallpaper(w.id, { favorit: !w.favorit });
                else if (art === 'name' && w) {
                    const name = String(daten.name || '').trim().slice(0, 80);
                    if (!name) throw new Error('Der Name ist leer.');
                    n.merkeWallpaper(w.id, { name });
                } else if (art === 'loeschen' && w) {
                    const jetzt = n.hintergrundLaden(), aktiv = jetzt.wallpaperId ? jetzt.wallpaperId === w.id : jetzt.url === w.url;
                    if (!await n.entferneWallpaper(w.id)) throw new Error('Das ließ sich nicht löschen.');
                    if (aktiv) E._standard();
                } else if (art === 'wechsel') W.setzen({ takt: daten.takt, aus: daten.aus });
                else if (art === 'jetzt') { if (!await W.jetzt()) throw new Error('Dafür brauchst du mindestens zwei Hintergründe.'); }
                else if (art === 'import') {
                    const a = await fetch(`/_datei/${Number(daten.datei)}`);
                    if (!a.ok) throw new Error('Die Datei kam nicht an.');
                    const datei = new File([await a.blob()], String(daten.name || 'Bild'), { type: String(daten.typ || '') });
                    const type = E._detectBackgroundType(datei);
                    const standbild = daten.standbild ? await (await fetch(`/_datei/${Number(daten.standbild)}`)).blob().catch(() => null) : null;
                    // Vorher ansehen: Was sich nicht öffnen lässt, soll nicht in die Sammlung
                    const vorschau = standbild || await H.vorschaubild(datei, type).catch(() => null);
                    if (!vorschau) throw new Error(type === 'video' ? 'Dieses Video lässt sich nicht abspielen.' : 'Das ist kein Bild, das sich öffnen lässt.');
                    if (daten.wallhaven) {
                        const da = n.ladeWallpaperListe().find(x => x.quelle?.id === daten.wallhaven);
                        if (da) neueKennung = da.id;
                        else {
                            const [b, h] = await H.bildMass(datei) || [0, 0];
                            const quelle = { art: 'wallhaven', id: daten.wallhaven, bild: String(daten.bild || ''), seite: `https://wallhaven.cc/w/${daten.wallhaven}` };
                            neueKennung = (await n.importiereWallpaper({ name: `Wallhaven ${daten.wallhaven}`, blob: datei, type, vorschau, quelle, info: { v: H.VERSION, b, h } })).id;
                        }
                    } else {
                        const vorher = new Set(n.ladeWallpaperListe().map(x => x.id));
                        await n.speichereDateiAlsHintergrund(datei, type, (ok, grund) => { if (!ok) throw grund || new Error('Das ließ sich nicht speichern.'); }, false);
                        neueKennung = n.ladeWallpaperListe().find(x => !vorher.has(x.id))?.id || '';
                        if (!neueKennung) throw new Error('Das ließ sich nicht speichern.');
                        if (standbild) {
                            await n._storeWallpaperBlob(`${neueKennung}_vorschau`, new Blob([standbild], { type: 'image/jpeg' }), 'static');
                            n.merkeWallpaper(neueKennung, { thumbnail: `indexeddb:${neueKennung}_vorschau`, info: { v: H.VERSION, b: Number(daten.b) || 0, h: Number(daten.h) || 0 } });
                        } else await H.nachsehen(n.ladeWallpaperListe().find(x => x.id === neueKennung));
                    }
                    if (daten.einstellen) await einstellen(neueKennung);
                }
            } catch (grund) { fehler = grund?.name === 'QuotaExceededError' ? 'Der Speicher ist voll.' : grund?.message || 'Das ging nicht.'; }
            melden('hintergrundantwort', { nr: Number(daten.nr) || 0, fehler, id: neueKennung });
            standSchicken();
            await this.hintergrundListe();
        },

        // ------------------------------------------------------------------ Wallpaper Engine nativ (Huelle/Nativ/Hintergrund/Wallpaper*.cs)

        /** Was steckt in dieser Datei (_datei/<nr>, ZIP oder Video)? Speichert nichts. 'wallpaperfund' { nr, fehler, liste } */
        async wallpaperPruefen(nr, { name }) {
            const I = window.WallpaperImport, liste = [];
            let fehler = '';
            try {
                const a = await fetch(`/_datei/${Number(nr)}`);
                if (!a.ok) throw new Error('Die Datei kam nicht an.');
                const funde = await I.finden(await I.zipsAuspacken([{ pfad: String(name).replace(/[\\/]/g, ' '), blob: await a.blob() }]));
                wallpaperFunde.set(Number(nr), funde);
                for (const w of funde) {
                    let bild = '';
                    if (w.vorschau) try {
                        const klein = URL.createObjectURL(await window.Hintergruende.vorschaubild(w.vorschau, 'static', 320));
                        try { bild = await alsBase64(klein); } finally { URL.revokeObjectURL(klein); }
                    } catch { /* ohne Bild */ }
                    const gut = w.status !== 'fehler', regler = (w.web?.eigenschaften || []).filter(e => !['group', 'text'].includes(e.art)).length;
                    liste.push({ name: w.name, art: w.art, status: w.status, regler, bild, teils: Boolean(w.urteil?.fehlt?.length) || w.status === 'standbild' || Boolean(w.netz),
                        grund: gut && w.netz ? 'Lädt sonst etwas aus dem Internet nach. Das fehlt hier.' : gut && w.art === 'video' ? '' : w.art === 'application' ? 'Windows-Programme laufen nicht am Handy.' : w.grund, bytes: w.web ? w.groesse || 0 : w.datei?.size || 0 });
                }
                if (!funde.length) fehler = 'Darin ist kein Wallpaper. Es braucht eine project.json, ein Live2D-Modell oder ein Video.';
            } catch (grund) { fehler = grund?.message || 'Das ließ sich nicht lesen.'; }
            melden('wallpaperfund', { nr, fehler, liste });
        },

        /** Den i-ten Fund in die Sammlung: 'wallpaperimport' { nr, fehler, id } */
        async wallpaperImport(nr, { datei, i }) {
            let fehler = '', id = '';
            try {
                await ns()._wallpaperStorageReady;
                const w = wallpaperFunde.get(Number(datei))?.[i];
                if (!w || w.status === 'fehler') throw new Error('Das Wallpaper ist nicht mehr da. Wähle es noch einmal.');
                id = (await window.WallpaperImport.speichern(w, { netz: false })).id;
            } catch (grund) {
                console.error('[Nativ] Wallpaper:', grund);
                fehler = grund?.name === 'QuotaExceededError' ? 'Der Speicher ist voll.' : grund?.message || 'Das ließ sich nicht speichern.';
            }
            melden('wallpaperimport', { nr, fehler, id });
        },
        /**
         * Regler eines Wallpapers: 'wallpaperregler' { nr, fehler, regler: [{ name, art, text, wert, standard, sichtbar, … }] }.
         * Überschriften (text, group) stehen mit in der Liste. Welche Dateien gewählt sind, steht in `datei`.
         */
        async wallpaperRegler(nr, { id }) {
            try {
                const { liste, werte } = await reglerVon(id), { wertVon, einstellbar, DATEIARTEN } = window.WebWallpaper.hilfen, weg = new Set(reglerVersteckt(liste, werte));
                const namen = (await ns().ladeWebPaket(id, '_nutzer').catch(() => null))?.dateien || {};
                melden('wallpaperregler', { nr, fehler: '', regler: liste.map((e, i) => ({
                    name: e.name, art: e.art, text: e.text, sichtbar: !weg.has(i),
                    ...(einstellbar(e) ? { wert: wertVon(e, werte), standard: e.wert } : {}), ...(e.art === 'slider' ? { min: e.min, max: e.max, schritt: e.schritt } : {}),
                    ...(e.art === 'combo' ? { optionen: e.optionen } : {}), ...(namen[e.name] ? { datei: namen[e.name].name } : {}),
                    ...(e.art === 'file' ? { endungen: DATEIARTEN[e.dateiart][0] } : e.art === 'directory' ? { endungen: [...DATEIARTEN.bild[0], ...DATEIARTEN.video[0]] } : {})
                })) });
            } catch (grund) { melden('wallpaperregler', { nr, fehler: grund?.message || 'Die Regler ließen sich nicht lesen.' }); }
        },

        /** Werte speichern { id, werte: { Name: Wert }, zurueck }: 'wallpaperregler' { nr, fehler, versteckt: [Stelle in der Liste] } */
        async wallpaperWert(nr, { id, werte: neue, zurueck }) {
            try {
                const { w, liste } = await reglerVon(id), W = window.WebWallpaper, eigene = { ...w.web.werte };
                for (const [name, wert] of Object.entries(neue)) {
                    const e = liste.find(x => x.name === name);
                    if (!e || !W.hilfen.einstellbar(e)) continue;
                    if (zurueck) {
                        if (e.art === 'file') await W._nutzerdatei(id, e, null).catch(() => {});
                        if (e.art === 'directory') await W._nutzerordner(id, e, []).catch(() => {});
                        delete eigene[name];
                    } else if (W.hilfen.wertVon(e, { [name]: wert }) === wert) eigene[name] = wert;
                }
                if (!W._werteSpeichern(id, eigene)) throw new Error('Das ließ sich nicht speichern.');
                melden('wallpaperregler', { nr, fehler: '', versteckt: reglerVersteckt(liste, eigene) });
            } catch (grund) { melden('wallpaperregler', { nr, fehler: grund?.message || 'Das ließ sich nicht speichern.' }); }
        },

        /** Eigene Dateien für einen Regler { id, name, dateien: [{ nr, name }] }: 'wallpaperregler' { nr, fehler, wert, datei, versteckt } */
        async wallpaperDatei(nr, { id, name, dateien }) {
            try {
                const { w, liste } = await reglerVon(id), W = window.WebWallpaper, e = liste.find(x => x.name === name && ['file', 'directory'].includes(x.art));
                if (!e || !dateien?.length) throw new Error('Den Regler gibt es nicht.');
                const da = [];
                for (const d of dateien) da.push(new File([await (await fetch(`/_datei/${Number(d.nr)}`)).blob()], String(d.name)));
                const mb = e.art === 'file' ? W.hilfen.DATEIARTEN[e.dateiart][1] : 500;
                if (da.reduce((s, f) => s + f.size, 0) > mb * 1048576) throw new Error(`Das ist zu groß (höchstens ${mb} MB).`);
                const wert = e.art === 'file' ? await W._nutzerdatei(id, e, da[0]) : await W._nutzerordner(id, e, da), eigene = { ...w.web.werte, [name]: wert };
                W._werteSpeichern(id, eigene);
                melden('wallpaperregler', { nr, fehler: '', wert, datei: e.art === 'file' ? da[0].name : `${da.length} Dateien`, versteckt: reglerVersteckt(liste, eigene) });
            } catch (grund) { melden('wallpaperregler', { nr, fehler: grund?.message || 'Die Datei ließ sich nicht speichern.' }); }
        },

        /** Der Eintrag eines Web-Wallpapers oder einer Szene fürs eigene Fenster (nativ-wallpaper.html): 'wallpapereintrag' { nr, fehler, eintrag } */
        async wallpaperEintrag(nr, { id }) {
            const w = ns()?.ladeWallpaperListe?.().find(x => x.id === id && x.web && !x.info?.nur);
            melden('wallpapereintrag', { nr, fehler: w ? '' : 'Gibt es nicht.', eintrag: w ? { id: w.id, name: w.name, url: w.url, type: w.type, web: w.web } : null });
        },
        wallpaperWeg() { wallpaperFunde.clear(); },

        /**
         * Ein Wallpaper im Vollbild, ohne Oberfläche und zum Anfassen; id '' = Schluss. Die Hülle zeigt das Web erst bei
         * 'wallpaperschau' { nr, fehler: '' }. Danach kommt ab und zu { nr, fps }.
         */
        async wallpaperAnsehen(nr, { id }) {
            const W = window.WebWallpaper, n = ns(), root = document.documentElement;
            schauZu?.();
            schauZu = null;
            if (!id) return;
            let zu = false, uhr = 0;
            const ebene = document.createElement('div');
            ebene.className = 'Nativ-schau';
            const hinweis = document.createElement('p');
            hinweis.textContent = 'Zurück beendet die Vorschau';
            const da = () => {
                if (zu) return;
                melden('wallpaperschau', { nr, fehler: '' });
                window.setTimeout(() => hinweis.classList.add('weg'), 4000);
            };
            const kaputt = text => { if (!zu) melden('wallpaperschau', { nr, fehler: text }); };
            schauZu = () => {
                zu = true;
                window.clearInterval(uhr);
                ebene.querySelector('video')?.removeAttribute('src');
                ebene.remove();
                root.classList.remove('nativ-schau');
                if (W.schau) W.schauen('');
            };
            try {
                await n._wallpaperStorageReady;
                const w = n.ladeWallpaperListe().find(x => x.id === id);
                if (!w) throw new Error('Den Hintergrund gibt es nicht mehr.');
                if (zu) return;
                root.classList.add('nativ-schau');
                document.body.append(ebene);
                if (w.web && !w.info?.nur) {
                    // Finger gehen als Maus weiter, wie am Desktop; Bewegungen hört Web_wallpaper.js selbst mit
                    const finger = art => e => { if (!e.isPrimary) return; if (art === 'down') ebene.setPointerCapture(e.pointerId); W.zeiger(art, e); };
                    ebene.addEventListener('pointerdown', finger('down'));
                    ebene.addEventListener('pointerup', finger('up'));
                    ebene.addEventListener('pointercancel', finger('weg'));
                    W.schauen(id);
                    let fertig = false, gemeldet = 0;
                    const start = performance.now();
                    uhr = window.setInterval(() => {
                        const l = W.lauf;
                        if (!fertig && l?.id === id && l.fertig) { fertig = true; window.setTimeout(da, 150); }
                        // Zu schwer, kaputt oder hängt: Dann hat es sich selbst beendet
                        else if (l?.id !== id || !fertig && performance.now() - start > 45000) { window.clearInterval(uhr); kaputt('Dieses Wallpaper lässt sich auf deinem Handy nicht bewegt zeigen.'); }
                        else if (fertig && l.geschafft && l.geschafft !== gemeldet) { gemeldet = l.geschafft; melden('wallpaperschau', { nr, fehler: '', fps: Math.round(gemeldet), stufe: l.stufe }); }
                    }, 100);
                } else {
                    const video = w.type === 'video', bild = document.createElement(video ? 'video' : 'img');
                    if (video) Object.assign(bild, { muted: true, loop: true, autoplay: true, playsInline: true });
                    bild.addEventListener(video ? 'loadeddata' : 'load', da, { once: true });
                    bild.addEventListener('error', () => kaputt('Das lässt sich nicht öffnen.'), { once: true });
                    bild.src = await n.resolveWallpaperUrl(w.url);
                    ebene.append(bild);
                }
                ebene.append(hinweis);
            } catch (grund) { kaputt(grund?.message || 'Das ging nicht.'); }
        },

        // ------------------------------------------------------------------ Mod Loader nativ (Huelle/Nativ/Mods)

        /** Installierte Mods in Ladereihenfolge. Danach kommt die Liste nach jeder Änderung von selbst. */
        async modsListe() {
            modsAbo = true;
            const m = window.AstrieMods;
            try { await m?.init?.(); } catch { /* ohne Mods */ }
            const mods = (m?.liste?.() || []).map(e => {
                const man = e.paket.manifest;
                return {
                    id: e.id, name: man.name || e.id, version: man.version || '', sprache: m.SPRACHEN?.[man.sprache] || man.sprache || '',
                    autor: man.autor || '', beschreibung: man.beschreibung || '', status: e.status || '', zustand: e.zustand || '',
                    aktiv: Boolean(e.paket.aktiv), spiel: Boolean(man.spiel), modpack: e.paket.modpack?.name || '', cover: Boolean(man.cover),
                    erlaubnisse: (man.erlaubnisse || []).map(x => m.ERLAUBNISSE?.[x]?.name || x), tag: e.paket.quelle?.tag || ''
                };
            });
            melden('modsliste', { mods, erlaubnisse: Object.fromEntries(Object.entries(m?.ERLAUBNISSE || {}).map(([k, v]) => [k, v.name])), sprachen: m?.SPRACHEN || {} });
        },

        /** an, aus, neustart, entfernen, verschieben {ziel}. Die neue Liste kommt über „astrie-mods-changed“. */
        async modAktion(art, d = {}) {
            const m = window.AstrieMods;
            if (!m || !d.id) return;
            try {
                if (art === 'an' || art === 'aus') await m.setAktiv(d.id, art === 'an');
                else if (art === 'neustart') await m.neuStarten(d.id);
                else if (art === 'entfernen') await m.entfernen(d.id);
                else if (art === 'verschieben') await m.verschieben(d.id, Number(d.ziel) || 0);
            } catch (fehler) { melden('modergebnis', { titel: 'Mod', text: String(fehler?.message || fehler), fehler: true }); }
            this.modsListe();
        },

        // ------------------------------------------------------------------ osu! nativ (Huelle/Nativ/Osu)
        // Beatmaps bleiben Titel der Musik-Bibliothek (Song = blob, alle Dateien der .osz in files). Die Hülle liest die
        // .osu-Dateien selbst (eigener Parser), spielt den Song selbst und zeichnet das Spiel mit der Engine.

        /** Alle .osu-Dateien (jede Schwierigkeit) eines Titels als Text: 'osudateien' { lied, karten: [{ name, text }] }. */
        async osuDateien(id) {
            const t = (await bibliothek()).find(x => x.id === id);
            const karten = [];
            for (const f of t?.files || []) {
                const name = String(f.name || '');
                if (!/\.(osu|osb)$/i.test(name)) continue;
                try {
                    const blob = f.blob || f;
                    // text() lässt ein BOM weg; die Hülle braucht es für die Prüfsumme (Replays)
                    const a = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
                    karten.push({ name: name.split('/').pop(), text: await blob.text(), bom: a[0] === 0xef && a[1] === 0xbb && a[2] === 0xbf });
                } catch { /* kaputt */ }
            }
            melden('osudateien', { lied: id, karten });
        },

        /**
         * Dateien einer Beatmap für Storyboard und Video der Hülle: je Pfad (wie in der .osb, Groß/Klein egal) ein
         * 'osubild' { lied, pfad, daten }, am Ende 'osubilderfertig' { lied }.
         */
        osuBilder(id, pfade) {
            // Nacheinander: Die Hülle ordnet jedes 'osubilderfertig' der ältesten Anfrage zu
            osuKette = osuKette.then(() => osuBilderSchicken(id, pfade)).catch(fehler => console.warn('[Nativ] osu!-Dateien:', fehler))
                .then(() => melden('osubilderfertig', { lied: id }));
            return osuKette;
        },

        /** Alle osu!-Skins (ohne Dateien): 'osuskins' { skins: [{ id, name }] }. */
        async osuSkins() {
            let skins = [];
            try {
                if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                const mp = window.Mediaplayer;
                skins = (mp?.skinsLoaded ? mp.skins : await mp?.readOsuSkins?.()) || [];
            } catch { /* keine */ }
            melden('osuskins', { skins: skins.map(x => ({ id: x.id, name: x.name })) });
        },

        /**
         * Ein Skin für die Hülle: jedes Bild und jeder Hitsound einzeln als 'osuskinteil' { skin, name, daten }, am Ende
         * 'osuskin' { skin, config, zahlenSkala }. Bilder: hitcircle, hitcircleoverlay, approachcircle, sliderfollowcircle,
         * cursor, default-0 … default-9 (als zahl-0 …).
         */
        async osuSkin(id) {
            try {
                if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                const mp = window.Mediaplayer;
                const skins = (mp?.skinsLoaded ? mp.skins : await mp?.readOsuSkins?.()) || [];
                const skin = skins.find(x => x.id === id);
                if (!skin) { melden('osuskin', { skin: id, fehler: 'nicht da' }); return; }
                const a = skin.assets || {};
                const teil = async (name, blob) => {
                    if (!blob) return;
                    const url = URL.createObjectURL(blob);
                    try { melden('osuskinteil', { skin: id, name, daten: await alsBase64(url) }); } finally { URL.revokeObjectURL(url); }
                };
                for (const name of ['hitcircle', 'hitcircleoverlay', 'approachcircle', 'sliderfollowcircle', 'cursor']) await teil(name, a[name]);
                for (let z = 0; z < 10; z++) await teil(`zahl-${z}`, a.numbers?.[z]);
                for (const [name, blob] of Object.entries(a.hitSounds || {})) await teil(`ton:${name}`, blob);
                // Alles Weitere für osu!standard (nur bei Skins, die seit dem 22.12. importiert sind): Bilder als „x:pfad“
                // (mit @2x), Töne als „ton:name“. Ziffern auch unter den Präfixen aus der skin.ini (Score, Combo).
                const ini = String(skin.ini || '');
                const font = key => (ini.match(new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, 'mi'))?.[1] || '').trim().toLowerCase().replace(/\\/g, '/').replace(/^\.?\//, '');
                const praefixe = [font('HitCirclePrefix') || 'default', font('ScorePrefix') || 'score', font('ComboPrefix') || 'score'];
                const teile = /^(hitcircle|hitcircleoverlay|approachcircle|sliderstartcircle|sliderstartcircleoverlay|sliderendcircle|sliderendcircleoverlay|sliderfollowcircle(-\d+)?|sliderb\d*|sliderb-nd|sliderb-spec|reversearrow|sliderscorepoint|followpoint(-\d+)?|cursor|cursortrail|cursormiddle|lighting|hit(0|50|100|300)(-\d+)?|spinner-[a-z0-9]+|scorebar-[a-z0-9]+(-\d+)?|ranking-(xh|x|sh|s|a|b|c|d)(-small)?|play-skip(-\d+)?|fountain-star|hit(300g|300k|100k)(-\d+)?|particle(50|100|300)|sliderpoint(10|30)|slidertickmiss|sliderendmiss|count[123]|go|ready|play-warningarrow|section-(pass|fail)|pause-(overlay|continue|retry|back|replay)|fail-background|inputoverlay-(background|key)|comboburst(-\d+)?|cursor-ripple)(@2x)?\.(png|jpg)$/;
                const toene = /^((normal|soft|drum)-sliderwhistle|combobreak|failsound|spinnerspin|spinnerbonus|sectionpass|sectionfail|applause|fountain-shoot|fountain-loop|count[123]s|gos|readys|comboburst|pause-loop|nightcore-(kick|clap|hat|finish))\.(wav|ogg|mp3)$/;
                for (const [pfad, blob] of Object.entries(a.dateien || {})) {
                    const name = pfad.split('/').pop();
                    const ziffer = praefixe.some(px => new RegExp(`^${px.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d|comma|dot|percent|x)(@2x)?\\.png$`).test(pfad));
                    if ((!pfad.includes('/') && teile.test(name)) || ziffer) await teil(`x:${pfad}`, blob);
                    else if (!pfad.includes('/') && toene.test(name)) await teil(`ton:${name}`, blob);
                }
                melden('osuskin', { skin: id, name: skin.name, config: skin.config || {}, zahlenSkala: a.numberScales || [], ini, alles: Boolean(a.dateien), fassung: 2 });
            } catch (fehler) {
                melden('osuskin', { skin: id, fehler: String(fehler?.message || fehler) });
            }
        },

        /** Einen Skin entfernen (die Hülle fragt vorher selbst). Danach kommt die Liste neu. */
        async osuSkinEntfernen(id) {
            try {
                if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                const mp = window.Mediaplayer;
                await mp.deleteOsuSkin(id);
                mp.skins = (mp.skins || []).filter(x => x.id !== id);
                if (ns()?.getSetting?.('osuSkinId', '') === id) { ns()?.setSetting?.('osuSkinId', ''); if (mp.activeSkin?.id === id) mp.activeSkin = null; }
            } catch (fehler) { console.error('[Nativ] Skin entfernen:', fehler); }
            standSchicken();
            this.osuSkins();
        },

        /** Einen Skin (.osk) aus der Hülle importieren (vorher dateiAnfang/dateiTeil): 'osuskinimport' { ok, text, skin }. */
        async osuSkinImport(nr) {
            const h = hochladen.get(nr);
            hochladen.delete(nr);
            if (!h) return;
            let antwort;
            try {
                if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                const mp = window.Mediaplayer;
                if (!mp?.importOsuSkin) throw new Error('Der Mediaplayer ist gerade nicht verfügbar.');
                if (!mp.skinsLoaded) { mp.skins = await mp.readOsuSkins(); mp.skinsLoaded = true; }
                await mp.importOsuSkin(new File(h.teile, h.name, { type: 'application/zip' }));
                const skin = mp.activeSkin;
                antwort = { ok: true, text: `„${skin?.name || h.name}“ ist installiert und gewählt.`, skin: skin?.id || '' };
            } catch (fehler) {
                antwort = { ok: false, text: String(fehler?.message || fehler) };
            }
            melden('osuskinimport', antwort);
            standSchicken();
            this.osuSkins();
        },

        /**
         * Eine .osz aus der Hülle importieren: wird ein Titel im Mediaplayer. Die Datei holt fetch als Blob von der Hülle
         * (_datei/<nr>), nichts läuft als Base64 über die Brücke. <karten> sind Name und Größe aller .osu darin, sortiert:
         * Hat ein Titel genau dieselben, ist die Beatmap schon da. Antwort: 'osuimport' { nr, ok, text, doppelt }.
         */
        async osuImport(nr, name, karten) {
            let antwort;
            try {
                if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                const mp = window.Mediaplayer;
                if (!mp?.importFiles) throw new Error('Der Mediaplayer ist gerade nicht verfügbar.');
                await mp.libraryReady;
                const da = karten && mp.tracks.find(t => t.type === 'osu' && karten === (t.files || [])
                    .filter(f => /\.osu$/i.test(f.name)).map(f => `${f.name}:${f.blob?.size}`).sort().join('|'));
                if (da) antwort = { ok: false, doppelt: true, text: `„${da.title}“ ist schon in deiner Bibliothek.` };
                else {
                    const datei = await fetch(`/_datei/${nr}`);
                    if (!datei.ok) throw new Error('Die Datei kam nicht an.');
                    const vorher = mp.tracks.length;
                    mp.importFehler = null;
                    await mp.importFiles([new File([await datei.blob()], name, { type: 'application/zip' })], { leise: true });
                    const neu = mp.tracks.slice(vorher).find(t => t.type === 'osu');
                    if (!neu) throw mp.importFehler?.name === 'QuotaExceededError' ? new Error('Der Speicher ist voll.') : mp.importFehler || new Error('Der Song fehlt in der Datei.');
                    antwort = { ok: true, text: `„${neu.title}“ ist jetzt in deiner Bibliothek.`, lied: neu.id };
                }
            } catch (fehler) {
                antwort = { ok: false, text: String(fehler?.message || fehler) };
            }
            eigeneLieder = null;
            melden('osuimport', { nr, ...antwort });
            if (musikAbo && antwort.ok) this.musikListe();
        },

        // ------------------------------------------------------------------ Klangkasten nativ (Huelle/Nativ/Klangkasten)
        // Die Töne baut das Web (Synthesizer, Skin-Hitsounds, eigene Aufnahme) wie bisher und schickt sie als WAV; die
        // Hülle spielt sie selbst im Takt. Speichern als …, Beatmap und Mikro-Aufnahme bleiben im Web-Klangkasten.

        /** Alle Töne für den Skin <skin> ('' = Standard): je Spur 'klangton', am Ende 'klangtoene' mit den Skins. */
        async klangToene(skin) {
            try {
                if (!window.KlangkastenKlang) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Klangkasten_klang.js');
                const K = window.KlangkastenKlang;
                if (!K) throw new Error('Klangkasten fehlt');
                let skins = [];
                try {
                    if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                    const mp = window.Mediaplayer;
                    skins = ((mp?.skinsLoaded ? mp.skins : await mp?.readOsuSkins?.()) || []).filter(x => Object.keys(x.assets?.hitSounds || {}).length);
                } catch { /* ohne Skins */ }
                let aufnahme = null;
                try {
                    const db = await new Promise((ok, nein) => {
                        const a = indexedDB.open('astrie-klangkasten', 1);
                        a.onupgradeneeded = () => a.result.createObjectStore('aufnahmen');
                        a.onsuccess = () => ok(a.result);
                        a.onerror = () => nein(a.error);
                    });
                    const blob = await new Promise(ok => {
                        const a = db.transaction('aufnahmen').objectStore('aufnahmen').get(ns()?.getAktiveKontoId?.() || 'gast');
                        a.onsuccess = () => ok(a.result || null);
                        a.onerror = () => ok(null);
                    });
                    if (blob) aufnahme = await K.dekodieren(await blob.arrayBuffer());
                } catch { /* ohne Aufnahme */ }
                const gewaehlt = skins.find(x => x.id === skin) || null;
                const puffer = await K.puffer(K.INSTRUMENTE, { skin: gewaehlt, aufnahme });
                for (const [spur, ton] of puffer) {
                    if (!ton) continue;
                    const blob = K.wav(ton);
                    const daten = await new Promise(ok => {
                        const leser = new FileReader();
                        leser.onload = () => ok(String(leser.result).split(',')[1] || '');
                        leser.readAsDataURL(blob);
                    });
                    melden('klangton', { spur, daten });
                }
                melden('klangtoene', { skins: skins.map(x => ({ id: x.id, name: x.name })), skin: gewaehlt?.id || '', aufnahme: aufnahme ? aufnahme.duration : 0 });
            } catch (fehler) {
                console.error('[Nativ] Klangkasten-Töne:', fehler);
                melden('klangtoene', { skins: [], skin: '', aufnahme: 0, fehler: String(fehler?.message || fehler) });
            }
        },

        async modCover(id) {
            let daten = '';
            try { const url = window.AstrieMods?.coverUrl?.(id); if (url) daten = await alsBase64(url); } catch { /* ohne Cover */ }
            melden('modcover', { mod: id, daten });
        },

        /** Eine Mod aus der Hülle installieren (vorher dateiAnfang/dateiTeil). Die Rückfrage stellt die Hülle. */
        async modInstallieren(nr) {
            const h = hochladen.get(nr);
            hochladen.delete(nr);
            if (h) await this._modInstallieren(nr, () => new File(h.teile, h.name, { type: h.mime }));
        },

        /** Aus der Modding Bibliothek: Die Hülle hat das Release geladen, es liegt unter _datei/<nr>. quelle: { plattform, repo, tag, url }. */
        modInstallierenNetz(nr, name, quelle) {
            return this._modInstallieren(nr, async () => {
                const a = await fetch(`/_datei/${nr}`);
                if (!a.ok) throw new Error('Die geladene Datei ist weg.');
                return new File([await a.blob()], name, { type: 'application/zip' });
            }, { quelle });
        },

        async _modInstallieren(nr, holen, optionen = {}) {
            const m = window.AstrieMods;
            if (!m) { melden('modergebnis', { nr, titel: 'Mod nicht installiert', text: 'Mods sind nicht geladen.', fehler: true }); return; }
            const popup = this._fragenAnHuelle();
            let titel = 'Mod installiert', text = '', typ = 'erfolg';
            try {
                await m.init?.();
                const id = await m.installieren(await holen(), optionen);
                if (!id) { melden('modergebnis', { nr, titel: '', text: '' }); this.modsListe(); return; } // abgebrochen
                text = `„${m.installiertName?.(id) || id}“ ist installiert.`;
                if (!m.mods?.has?.(id)) titel = 'Modpack installiert';
            } catch (fehler) {
                titel = 'Mod nicht installiert';
                text = String(fehler?.message || fehler);
                typ = 'fehler';
            } finally { window.Popup = popup; }
            melden('modergebnis', { nr, titel, text, fehler: typ === 'fehler' });
            this.modsListe();
        },

        /** Rückfragen (installieren? aktualisieren?) gehen an die Hülle, bis Popup wieder auf das Ergebnis gesetzt wird. */
        _fragenAnHuelle() {
            const popup = window.Popup;
            const fragen = (text, optionen = {}) => new Promise(ok => {
                const id = ++modFrageNr;
                modFragen.set(id, ok);
                melden('modfrage', { id, titel: optionen.title || 'Mod', text: String(text), knopf: optionen.confirmLabel || 'OK' });
            });
            window.Popup = { ...(popup || {}), confirm: fragen };
            return popup;
        },

        // ------------------------------------------------------------------ Mod-Werkstatt nativ (Huelle/Nativ/Werkstatt)
        // Die Hülle bearbeitet die Projekte (Einstellung „modwerkstatt“) selbst. Lua erzeugen, testen und installieren
        // macht weiter das Web (Modwerkstatt_bloecke.js, Modwerkstatt.js), damit es nur eine Übersetzung nach Lua gibt.

        async _werkstattLaden() {
            if (!window.ModwerkstattBloecke) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Modwerkstatt_bloecke.js');
            if (!window.Modwerkstatt) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Modwerkstatt.js');
            if (!window.ModwerkstattBloecke || !window.Modwerkstatt) throw new Error('Die Mod-Werkstatt ist nicht geladen.');
            await window.AstrieMods?.init?.();
            return [window.ModwerkstattBloecke, window.Modwerkstatt, window.AstrieMods];
        },

        /**
         * art: code (Lua ansehen), test (als Test-Mod starten), testaus, installieren. projekt = ein Projekt als JSON.
         * Antwort als 'werkstatt' { art, ok, text, code?, modId?, version?, aktualisiert? }.
         */
        async werkstatt(art, json) {
            let antwort = { art, ok: true, text: '' };
            try {
                const [B, W, mods] = await this._werkstattLaden();
                const p = JSON.parse(json);
                const s = { p };
                if (art === 'code') antwort.code = B.luaCode(p);
                else if (art === 'test' || art === 'testaus') {
                    const testId = W._manifest(s, true).id;
                    if (!mods?._paketSpeichern) throw new Error('Das Mod-Framework ist nicht geladen.');
                    await mods.entfernen(testId).catch?.(() => {});
                    if (art === 'test') {
                        const dateien = Object.fromEntries(Object.entries(W._dateien(s, true)).map(([pfad, inhalt]) => [pfad, new Blob([inhalt], { type: pfad.endsWith('.json') ? 'application/json' : 'text/plain' })]));
                        const manifest = mods._pruefeManifest(JSON.parse(await dateien['mod.json'].text()), dateien);
                        await mods._paketSpeichern(manifest, dateien);
                        mods._renderAlle?.();
                        antwort.text = `„${p.name}“ läuft als Test-Mod.`;
                    }
                } else if (art === 'installieren') {
                    if (!p.knoten?.some(k => k.typ === 'wenn')) throw new Error('Leg zuerst einen WENN-Block an und hänge Aktionen daran.');
                    const slug = String(p.name).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
                        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'mod';
                    p.modId = p.modId || `werkstatt.${slug}`;
                    const da = mods.mods?.get(p.modId);
                    p.version = W._naechsteVersion(p, da);
                    await mods.entfernen(W._manifest(s, true).id).catch?.(() => {});
                    const datei = new File([W._paket(s)], `${slug}.astriemod`, { type: 'application/zip' });
                    const popup = this._fragenAnHuelle();
                    let id;
                    try { id = await mods.installieren(datei, { quelle: null }); } finally { window.Popup = popup; }
                    if (!id) antwort = { art, ok: false, text: '' }; // abgebrochen
                    else Object.assign(antwort, { modId: p.modId, version: p.version, aktualisiert: Boolean(da), text: `„${p.name}“ läuft jetzt – an- und ausschalten im Mod Loader.` });
                    this.modsListe();
                }
            } catch (fehler) {
                console.error('[Nativ] Werkstatt:', fehler);
                antwort = { art, ok: false, text: String(fehler?.message || fehler) };
            }
            melden('werkstatt', antwort);
        },

        /** Astrie Code (Huelle/Nativ/Code): was es alles gibt, steht in Apps/Code_nativ.js. Danach 'codeantwort' { nr, fehler, … }. */
        async codeTun(nr, art, daten = {}) {
            try {
                if (kontoGesperrt()) throw new Error('Melde dich zuerst im Konto an.');
                if (!window.AstrieCodeNativ) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Code_nativ.js');
                // Installieren fragt nach: Die Frage zeigt die Hülle
                const popup = art === 'installieren' ? this._fragenAnHuelle() : null;
                try { melden('codeantwort', { nr, fehler: '', ...(await window.AstrieCodeNativ.tun(art, daten, melden) || {}) }); }
                finally { if (art === 'installieren') window.Popup = popup; }
                if (art === 'installieren') this.modsListe();
                if (/^(neu|beispiel|neuedatei|neuerordner|umbenennen|loeschen|gebaut)$/.test(art)) this.dateienListe();
            } catch (fehler) {
                console.error('[Nativ] Code:', fehler);
                melden('codeantwort', { nr, fehler: String(fehler?.message || 'Das ging nicht.') });
            }
        },

        modAntwort(id, ok) {
            const fertig = modFragen.get(id);
            modFragen.delete(id);
            fertig?.(Boolean(ok));
        },

        medien(was, wert) {
            const fn = medienTasten.get(was);
            if (fn) fn({ action: was, seekTime: (wert || 0) / 1000 });
            else if (was === 'play' || was === 'pause') this.musikUmschalten();
            window.setTimeout(standSchicken, 100);
        },

        /** Abspielen/Pause aus „Jetzt läuft“ der Hülle. */
        musikUmschalten() {
            const mp = window.Mediaplayer;
            if (mp?.tracks?.[mp.currentIndex] && mp.togglePlayback) mp.togglePlayback();
            window.setTimeout(standSchicken, 80);
        },

        /** Design und Farbschema der Hülle übernehmen, damit Apps und Hülle gleich aussehen. */
        design(name, schema, farbe = null) {
            const t = T();
            if (!t) return;
            // Die Farbe der Hülle (Material You) für alle Touch-Designs, siehe Touch_material.js
            if (farbe !== null && (window.AstrieNativFarbe || '') !== farbe) {
                window.AstrieNativFarbe = /^#[0-9a-f]{6}$/i.test(farbe) ? farbe : '';
                window.dispatchEvent(new CustomEvent('astrie-kontofarbe'));
            }
            if (schema && t.schema?.() !== schema) t.schemaSetzen?.(schema);
            if (name && t.design !== name) t.designSetzen?.(name);
        }
    };

    document.documentElement.classList.add('nativ');
    // Ein Raum macht nach dem Neuladen von selbst weiter: Bis dahin müssen seine Wege stehen
    document.addEventListener('DOMContentLoaded', () => {
        if (!window.Zusammen) return;
        zusammenAn = Boolean(Rtc) && sessionStorage.getItem('astrieos_zusammen_an') === '1';
        zusammenEinrichten();
    }, { once: true });
    // Zum Messen: wann der Ladebildschirm fertig ist (danach läuft RenderKern.nachStart)
    window.addEventListener('astrie-bereit', () => {
        melden('gestartet', { ms: Math.round(performance.now()) });
        // Astrie Code gibt es in der Hülle nativ („code pfad“ in der Konsole)
        window.openCode = async (pfad = null) => { melden('codeoeffnen', { pfad: String(pfad || '') }); };
    }, { once: true });

    // Keine Controller-Abfrage: Schon ein Horcher auf „gamepadconnected“ oder ein Aufruf von getGamepads() hält in
    // Chromium einen Abfrage-Thread am Laufen, auch wenn die Seite versteckt ist (am S10+ 11 % CPU auf der Startseite
    // der Hülle). Am Handy gibt es selten Controller; kommen sie, meldet sie später die Hülle selbst.
    delete Navigator.prototype.getGamepads;
    const horchen = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (art, ...rest) {
        if (art === 'gamepadconnected' || art === 'gamepaddisconnected') return;
        return horchen.call(this, art, ...rest);
    };

    const start = () => {
        const t = T();
        if (!t) return;
        // Den Heimbalken zeichnet die Hülle unter dem WebView. Die Fenster reichen darum bis ganz unten.
        t.HEIMBALKEN = 0;
        t.anwenden?.();
        AstrieNativ.design(p.get('design'), p.get('schema'));
        // Schließt sich die vordere App im Web (✕, Zurück in der App), soll die Hülle zur Startseite.
        window.setInterval(() => {
            if (!vorn || !offen.has(vorn)) return;
            if (!nochOffen(offen.get(vorn))) {
                const id = vorn;
                offen.delete(id);
                vorn = null;
                melden('zu', { id });
            }
        }, 300);
        anmelden();
        window.setInterval(standSchicken, 1000);
        // Spielt im Web etwas (Mediaplayer, osu!, ein Video), gibt die native Musik ab. Der Mediaplayer kommt erst später
        // dazu, darum hier am Dokument (play steigt nicht auf, aber es kommt beim Einfangen vorbei).
        document.addEventListener('play', event => {
            if (!nativSpielt || event.target?.muted) return;
            nativSpielt = false;
            melden('webmusik');
        }, true);
        for (const art of ['astrie-account-changed', 'astrie-benachrichtigung', 'astrie-touch']) {
            (art === 'astrie-benachrichtigung' ? document : window).addEventListener(art, () => window.setTimeout(standSchicken, 0));
        }
        // Neue Mitteilung: Die Hülle zeigt sie als Banner, solange keine App vorn ist (sonst zeigt das Web sie selbst)
        document.addEventListener('astrie-benachrichtigung', event => {
            const e = event.detail || {};
            melden('mitteilung', { id: String(e.id), titel: e.titel || '', text: e.text || e.quelle || '', typ: e.typ || 'info', art: e.art || '', quelle: e.quelle || '' });
        });
    };

    /** Die Hülle ist schon der Startbildschirm: Ein Konto ohne Passwort startet gleich. Mit Passwort bleibt der
     *  Anmeldebildschirm stehen, bis es eingegeben ist (die Hülle zeigt ihn dann in der ersten App). */
    const anmelden = async () => {
        const g = window.GretterManager;
        for (let i = 0; i < 100 && g && !g.initialized; i++) await new Promise(r => window.setTimeout(r, 50));
        if (g?.initialized && !g.ausgeblendet()) {
            try { await g.startSession(); } catch (fehler) { console.warn('[Nativ] Anmelden:', fehler); }
        }
        if (!bereit) {
            bereit = true;
            // Zum Messen (adb logcat -s AstrieWeb): Millisekunden seit Beginn des Ladens
            const nav = performance.getEntriesByType('navigation')[0];
            melden('bereit', {
                html: Math.round(nav?.responseEnd || 0),
                dom: Math.round(nav?.domContentLoadedEventEnd || 0),
                load: Math.round(nav?.loadEventEnd || 0),
                bereit: Math.round(performance.now()),
                skripte: document.scripts.length,
                stile: document.styleSheets.length
            });
            standSchicken();
        }
    };
    if (document.readyState === 'complete') window.setTimeout(start, 0);
    else window.addEventListener('load', () => window.setTimeout(start, 0), { once: true });
})();
