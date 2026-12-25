/* Astrie Code für die Hülle (nur mit ?nativ=1, geladen von Nativ.js).
 *
 * Die Hülle zeichnet Oberfläche und Editor selbst (Huelle/Nativ/Code). Projekte, Dateien, Prüfen, Test-Mod,
 * Installieren und Export bleiben hier: Es ist derselbe Code wie im Web (Code.js), nur ohne Fenster. Dafür erbt `C` von
 * AstrieCode und überschreibt alles, was zeichnet; ein Tab hat statt des Editors nur seinen Text.
 *
 * Hülle → Web: AstrieNativ.codeTun(nr, art, daten), siehe TUN unten. Antwort 'codeantwort' { nr, fehler, … }.
 * Web → Hülle: 'codestand' (Projekt, Baum, Tabs, Lauf), 'codelog' (Zeilen beim Ausführen), 'codepruefung' (Probleme und
 * Hinweise einer Datei), 'codegespeichert' { id, v }, 'codeneu' (Konto gewechselt: noch einmal starten). */
(() => {
    'use strict';

    const EINSTELLUNG = 'code';
    const klemmen = (x, a, b) => Math.min(b, Math.max(a, x));
    const nichts = () => { };

    let melden = nichts;
    let C = null;
    let s = null;
    let startet = null;
    let standUhr = 0;
    let baum = [];
    let projekte = [];

    // ------------------------------------------------------------------ Stand

    const standPlanen = () => {
        clearTimeout(standUhr);
        standUhr = setTimeout(stand, 30);
    };

    function stand() {
        if (!s) return;
        const N = C.nativ;
        const lauf = s.lauf;
        const satz = N.BAUSATZ[s.manifest?.sprache];
        melden('codestand', {
            projekt: s.projekt ? { id: s.projekt.id, name: s.projekt.name, pfad: N.FS().text(s.projekt.segs) } : null,
            manifest: s.manifest ? {
                name: String(s.manifest.name ?? ''), sprache: String(s.manifest.sprache ?? ''), api: String(s.manifest.api ?? 1), einstieg: String(s.manifest.einstieg ?? ''),
                spracheName: N.MOD_SPRACHE[s.manifest.sprache] || String(s.manifest.sprache ?? '')
            } : null,
            bauen: satz ? { befehl: satz.befehl, braucht: satz.braucht } : null,
            ziel: C._ziel(s) || '',
            lauf: lauf ? { art: lauf.art, name: String(lauf.name || ''), zustand: lauf.art === 'lua' ? 'laeuft' : window.AstrieMods?.mods?.get(lauf.modId)?.zustand || 'wartet' } : null,
            tabs: s.tabs.map(t => ({ id: t.e.id, name: t.name, pfad: t.pfad || t.name, sprache: t.sprache, nurLesen: Boolean(t.binaer) })),
            aktiv: s.aktiv?.e?.id || '',
            schrift: s.schrift,
            baum, projekte
        });
    }

    async function baumLesen() {
        const { FS, Dateien, PROJEKT_ORDNER } = C.nativ;
        const alle = await FS().alle();
        const neu = [];
        if (s.projekt) {
            const { kinder } = Dateien.unter(alle, s.projekt.id);
            const gehen = (id, vor, tiefe) => {
                if (tiefe > 24) return;
                (kinder.get(id) || []).sort((a, b) => (b.kind === 'folder') - (a.kind === 'folder') || a.name.localeCompare(b.name, undefined, { numeric: true })).forEach(e => {
                    if (neu.length >= 2000) return;
                    const ordner = e.kind === 'folder';
                    neu.push({ id: e.id, eltern: id, name: e.name, ordner, tiefe, groesse: e.size || 0, pfad: vor + e.name });
                    if (ordner) gehen(e.id, `${vor}${e.name}/`, tiefe + 1);
                });
            };
            gehen(s.projekt.id, '', 0);
        }
        baum = neu;
        // Alle Projekte: was in ~/Projekte liegt und was zuletzt offen war
        const wurzel = alle.find(e => e.parentId === null && e.name === PROJEKT_ORDNER && e.kind === 'folder');
        const segs = [...s.zuletzt, ...(wurzel ? alle.filter(e => e.parentId === wurzel.id && e.kind === 'folder').sort((a, b) => (b.modifiedAt || 0) - (a.modifiedAt || 0)).map(e => [PROJEKT_ORDNER, e.name]) : [])];
        const gesehen = new Set();
        const liste = [];
        for (const w of segs) {
            const k = w.join('/');
            if (gesehen.has(k) || liste.length >= 60) continue;
            gesehen.add(k);
            const knoten = await FS().finden(w, alle).catch(() => null);
            if (knoten?.art !== 'ordner') continue;
            const m = alle.find(e => e.parentId === knoten.e.id && e.name === 'mod.json');
            let manifest = null;
            try { manifest = m?.blob ? JSON.parse(await m.blob.text()) : null; } catch { /* kaputt: ohne Sprache zeigen */ }
            liste.push({ segs: w, name: w[w.length - 1], pfad: FS().text(w), sprache: String(manifest?.sprache || ''), mod: String(manifest?.name || ''), version: String(manifest?.version || ''), geaendert: knoten.e.modifiedAt || 0 });
        }
        projekte = liste;
        standPlanen();
    }

    // ------------------------------------------------------------------ Code.js ohne Fenster

    /** Statt des Editors: nur der Text. Was die Prüfung findet, geht gleich an die Hülle. */
    function textFeld(tab, text) {
        let diagnosen = [];
        return {
            text, sprache: tab.sprache, el: { hidden: false, remove: nichts },
            cursor: () => ({ zeile: 1, spalte: 1 }), fokus: nichts, springen: nichts, kommentieren: nichts,
            diagnosen: d => { diagnosen = d; },
            hinweise: h => melden('codepruefung', {
                id: tab.e.id, v: tab.v || 0,
                diagnosen: tab.diagnosen.length ? tab.diagnosen.map(d => ({ zeile: d.zeile || 0, von: d.von ?? -1, bis: d.bis ?? -1, stufe: d.stufe, text: String(d.text) })) : diagnosen,
                hinweise: h.map(x => ({ zeile: x.zeile, text: String(x.text), art: x.art || '' }))
            })
        };
    }

    function ableiten() {
        const c = Object.create(window.AstrieCode);
        for (const name of ['_titel', '_willkommen', '_baumMarkieren', '_baumMarkierenProbleme', '_problemeZeichnen', '_untenZeigen', '_untenKlappen', '_findenZu']) c[name] = nichts;
        for (const name of ['_tabsZeichnen', '_statusZeichnen', '_kopfZeichnen', '_laufZeichnen']) c[name] = standPlanen;
        c._baumZeichnen = () => baumLesen();
        c._ausgabe = (_s, text, stufe = '') => melden('codelog', { text: String(text), stufe });
        c._editorBauen = (_s, tab, text) => { tab.editor = textFeld(tab, text); };
        // Was sonst ein Dialog fragt, hat die Hülle schon gefragt
        c.dialog = async () => { const a = s.antwort; s.antwort = null; return a || null; };
        return c;
    }

    async function starten() {
        const laden = async (da, pfad) => { if (!window[da]) await window.AstrieRuntime?.loadScript?.(pfad); };
        await laden('KonsoleShell', '/JavaScript/Apps/Konsole_befehle.js');
        await laden('CodeEditor', '/JavaScript/Apps/Code_editor.js');
        await laden('AstrieCode', '/JavaScript/Apps/Code.js');
        if (!window.AstrieCode) throw new Error('Astrie Code ist nicht geladen.');
        C = ableiten();
        const g = window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, null) || {};
        const knoten = new Map();
        s = {
            app: { isConnected: true, style: { setProperty: nichts } },
            q: name => { if (!knoten.has(name)) knoten.set(name, document.createElement('div')); return knoten.get(name); },
            schrift: klemmen(Number(g.schrift) || 14, 10, 28),
            zuletzt: Array.isArray(g.zuletzt) ? g.zuletzt.filter(Array.isArray).slice(0, 8) : [],
            offenProProjekt: g.offen && typeof g.offen === 'object' ? g.offen : {},
            projekt: null, manifest: null, tabs: [], aktiv: null, offeneOrdner: new Set(),
            unten: 'lauf', untenZu: false, lauf: null, ausgabe: 0, handy: true, antwort: null,
            pruefer: null, prueferWartet: new Map(), prueferNr: 1
        };
        C.instanz = s;
        Nativ.s = s;
        await C._altlastenWeg(s);
        if (Array.isArray(g.projekt)) await C._projektSetzen(s, g.projekt, { still: true });
        if (!s.projekt) await baumLesen();
    }

    /** Alles sichern und die Test-Mod beenden. */
    async function beenden() {
        const alt = s;
        if (!alt) return;
        C._einstellungSpeichern(alt);
        for (const t of alt.tabs) if (t.geaendert) await C._speichern(alt, t, true);
        await C._stoppen(alt, true);
        alt.tabs.forEach(t => { clearTimeout(t.speicherTimer); clearTimeout(t.pruefTimer); });
        alt.pruefer?.terminate();
        clearTimeout(standUhr);
        if (s === alt) { s = null; Nativ.s = null; baum = []; projekte = []; }
    }

    const tabVon = id => s.tabs.find(t => t.e?.id === id);
    const eintrag = async id => (await C.nativ.FS().alle()).find(e => e.id === id) || null;
    const autor = () => {
        const name = window.Nutzerspeicher?.getAktivesKonto?.()?.username;
        return name && name !== 'Gast!' ? name : '';
    };

    async function sichern(tab, v) {
        const ok = await C._speichern(s, tab);
        // Inzwischen weitergetippt? Dann kommt gleich die nächste Meldung
        if (ok && tab.v === v) melden('codegespeichert', { id: tab.e.id, v });
        return ok;
    }

    const TUN = {
        start: async () => { standPlanen(); },
        ende: async () => { await beenden(); },
        /** Wortschatz für die Vorschläge, einmal je Start: API je Sprache, Ereignisse, mod.json */
        worte: async () => {
            const { API, FELDER, MANIFEST_FELDER, MOD_SPRACHE, API_SPRACHEN, apiName } = C.nativ;
            await window.AstrieMods?.init?.();
            return {
                api: Object.fromEntries(API_SPRACHEN.map(sp => [sp, API.map(([pfad, art, info]) => {
                    const trenner = sp === 'cpp' ? '::' : '.';
                    const name = apiName(pfad, sp, art).split(trenner).pop();
                    return [pfad.split('.').slice(0, -1).join('.'), name, art, info];
                })])),
                ereignisse: Object.entries(FELDER),
                manifest: MANIFEST_FELDER,
                sprachen: Object.entries(MOD_SPRACHE),
                erlaubnisse: Object.entries(window.AstrieMods?.ERLAUBNISSE || {}).map(([w, x]) => [w, String(x?.name || '')])
            };
        },
        projekt: async d => { if (!await C._projektSetzen(s, d.segs)) throw new Error('Das Projekt gibt es nicht mehr.'); },
        projektzu: async () => { await C.projektSchliessen(s); },
        neu: async d => { await C._projektAnlegen(s, String(d.name).trim(), d.sprache, autor()); },
        beispiel: async () => { await C.beispiel(s); },
        ordner: async d => { s.antwort = { pfad: d.pfad }; await C._ordnerOeffnenDialog(s); },
        pfad: async d => { await C.pfadOeffnen(d.pfad); return { id: s.aktiv?.e?.id || '' }; },
        /** Aus der Dateien-App: mit dem Projekt, in dem sie liegt */
        datei: async d => {
            const alle = await C.nativ.FS().alle();
            const segs = [];
            for (let e = alle.find(x => x.id === d.id); e && segs.length < 64; e = alle.find(x => x.id === e.parentId)) segs.unshift(e.name);
            if (!segs.length) throw new Error('Die Datei gibt es nicht mehr.');
            await C.pfadOeffnen(segs);
        },
        oeffnen: async d => {
            const e = await eintrag(d.id);
            if (!e) throw new Error('Die Datei gibt es nicht mehr.');
            await C.dateiOeffnen(s, e);
        },
        text: async d => {
            const t = tabVon(d.id);
            if (!t) throw new Error('Die Datei ist nicht offen.');
            if (!t.binaer) C._pruefenPlanen(s, t, 30);
            return { id: d.id, text: t.editor.text };
        },
        zu: async d => { const t = tabVon(d.id); if (t) C.tabSchliessen(s, t); },
        aktiv: async d => { const t = tabVon(d.id); if (t && s.aktiv !== t) { C.tabWaehlen(s, t); C._einstellungSpeichern(s); } },
        /** Neuer Text: prüfen und kurz danach speichern (sofort: jetzt) */
        schreiben: async d => {
            const t = tabVon(d.id);
            if (!t || t.binaer) throw new Error('Die Datei ist nicht offen.');
            t.editor.text = String(d.text);
            t.v = d.v;
            C._geaendert(s, t);
            clearTimeout(t.speicherTimer);
            if (!t.geaendert) { melden('codegespeichert', { id: d.id, v: d.v }); return undefined; }
            if (d.sofort) { if (!await sichern(t, d.v)) throw new Error('Die Datei ließ sich nicht speichern.'); }
            else t.speicherTimer = setTimeout(() => sichern(t, d.v), 500);
            C._pruefenPlanen(s, t, 30);
            return undefined;
        },
        neuedatei: async d => { s.antwort = { name: d.name }; await C.neueDatei(s, d.ordner || undefined); },
        neuerordner: async d => { s.antwort = { name: d.name }; await C.neuerOrdner(s, d.ordner || undefined); },
        umbenennen: async d => {
            const e = await eintrag(d.id);
            if (!e) throw new Error('Den Eintrag gibt es nicht mehr.');
            s.antwort = { name: d.name };
            await C.umbenennen(s, e);
        },
        loeschen: async d => { const e = await eintrag(d.id); if (e) await C.loeschen(s, e, { gefragt: true }); },
        starten: async () => { await C.ausfuehren(s); },
        stoppen: async () => { await C._stoppen(s); standPlanen(); },
        installieren: async () => { await C.installieren(s); },
        exportieren: async () => { await C.exportieren(s); },
        bauprojekt: async () => { await C.bauProjektExport(s); },
        /** Auf dem PC gebaut, vom Handy ausgewählt (liegt unter _datei/<datei>) */
        gebaut: async d => {
            const a = await fetch(`/_datei/${d.datei}`);
            if (!a.ok) throw new Error('Die Datei ließ sich nicht lesen.');
            await C._gebautUebernehmen(s, new File([await a.blob()], d.name));
        },
        modlog: async () => {
            const zeilen = [];
            (window.AstrieMods?.liste?.() || []).forEach(m => (m.logs || []).forEach(l => zeilen.push([l.zeit || 0, m.id, l.stufe || '', String(l.text)])));
            zeilen.sort((a, b) => a[0] - b[0]);
            return { zeilen: zeilen.slice(-300) };
        },
        /** Im ganzen Projekt suchen: [[id, pfad, zeile, spalte, text], …] */
        suchen: async d => {
            const { FS, Dateien, IGNORIEREN, istText } = C.nativ;
            const b = String(d.text || '').trim().toLowerCase();
            const treffer = [];
            if (!s.projekt || b.length < 2) return { treffer };
            for (const x of Dateien.unter(await FS().alle(), s.projekt.id).dateien) {
                if (IGNORIEREN.test(x.pfad) || !istText(x.e.name, x.e.blob) || (x.e.size || 0) > 512 * 1024) continue;
                const text = tabVon(x.e.id)?.editor.text ?? await x.e.blob.text();
                const zeilen = text.split('\n');
                for (let i = 0; i < zeilen.length && treffer.length < 100; i++) {
                    const spalte = zeilen[i].toLowerCase().indexOf(b);
                    if (spalte >= 0) treffer.push([x.e.id, x.pfad, i + 1, spalte + 1, zeilen[i].trim().slice(0, 120)]);
                }
            }
            return { treffer };
        },
        hilfe: async () => {
            const a = await fetch(C.nativ.API_DOKU);
            if (!a.ok) throw new Error('Die API-Hilfe ließ sich nicht laden.');
            return { text: await a.text() };
        },
        schrift: async d => { s.schrift = klemmen(Math.round(d.groesse) || 14, 10, 28); C._einstellungSpeichern(s); }
    };

    const Nativ = {
        s: null,

        async tun(art, daten, an) {
            melden = an;
            if (!Object.hasOwn(TUN, art)) throw new Error('Das kennt Astrie Code nicht.');
            if (art === 'ende') return TUN.ende();
            if (!s || startet) {
                startet ||= starten().catch(fehler => { s = null; throw fehler; }).finally(() => { startet = null; });
                await startet;
            }
            return TUN[art](daten);
        }
    };

    // Anderes Konto: andere Dateien. Hier ist nichts mehr zu speichern, das alte Konto ist schon zu
    window.addEventListener('astrie-account-changed', () => {
        if (!s) return;
        s.tabs.forEach(t => { t.geaendert = false; });
        s.projekt = null;
        const alt = s;
        s = null;
        Nativ.s = null;
        baum = [];
        projekte = [];
        C._stoppen(alt, true);
        melden('codeneu', {});
    });

    window.AstrieCodeNativ = Nativ;
})();
