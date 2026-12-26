/* AstrieOS – Setup teilen (Stufe A): dein Aussehen als .astrie-Datei oder als Link, ohne Server.
 *
 *   SetupTeilen.teilen()               Dialog: Name, was mitkommt (Hintergrund, Mods), als Datei oder Link (+ QR-Code)
 *   SetupTeilen.oeffnen(datei)         .astrie mit einem Setup → Sicherheits-Popup (Sicherung.importieren leitet hierher)
 *   Link: <adresse>/#setup=…           wird beim Start erkannt → Sicherheits-Popup
 *
 * Datei (ZIP wie bei der Sicherung, Format „astrie-setup“):
 *   manifest.json        { format, version, name, von, erstellt, inhalt: { einstellungen, hintergrund, mods } }
 *   setup.json           { einstellungen: { schluessel: wert }, nativ? }   – nur Aussehen (Liste unten); nativ: Farben und
 *                        Formen der Android-App, das Web liest darüber hinweg
 *   hintergrund          das Bild/Video, ohne EXIF
 *   mods/<id>.json       mod.json der Mod, mods/<id>/<pfad> ihre Dateien – nie, was die Mod gespeichert hat
 *   studio.json          { daten, bilder: [{ id, name }] } – Astrie-Studio-Layout; studio/<id> die Bilder (nie private)
 *
 * Sicherheit:
 *   - Vor der Zustimmung wird nichts gespeichert. Übernommen werden nur bekannte Aussehen-Einstellungen,
 *     jeder Wert wird geprüft (Typ, Länge, Tiefe). Konten, Passwörter, Dateien, Musik, Verlauf: nie.
 *   - Hintergrund: Format an den ersten Bytes erkannt (nicht am Dateinamen), EXIF wird nochmal entfernt.
 *     Hintergründe aus Links nur aus AstrieOS selbst oder von w.wallhaven.cc.
 *   - Jede Mod einzeln: Blockieren · Aus mitnehmen (Standard) · Einschalten. Heikle Rechte → halten zum Bestätigen.
 *   - Vorher wird dein jetziges Aussehen gesichert → „Rückgängig“. „Erst ausprobieren“: 60 s, dann zurück.
 *   - Fingerabdruck (SHA-256 über den Inhalt) zum Vergleichen mit dem Absender. */
(() => {
    const FORMAT = 'astrie-setup';
    const LINK_FORMAT = 'astrie-setup-link';
    const VERSION = 1;
    const LINK_PRAEFIX = '#setup=';
    const VORHER = 'astrieos_setup_vorher';          // localStorage: Aussehen vor dem letzten Setup
    const VORSCHAU = 'astrieos_setup_vorschau';      // sessionStorage: läuft gerade eine Vorschau?
    const FERTIG = 'astrieos_setup_fertig';          // sessionStorage: nach dem Neuladen „übernommen“ melden
    const VORSCHAU_MS = 60000;
    const MAX_WERT = 20000;          // Zeichen je Einstellung (als JSON)
    const MAX_HINTERGRUND = 300e6;
    const MAX_LINK = 6000;           // Zeichen – längere Links mögen Messenger nicht
    const MAX_QR = 1800;

    // Nur diese Einstellungen gehören zum Aussehen. Alles andere (Lautstärken, osu!-Optionen, Konto …) bleibt zu Hause.
    const AUSSEHEN = ['desktopManager', 'menueStil', 'taskleistenStil', 'taskleistenAnimation', 'taskleistenAblauf', 'expressiveDesktop', 'expressiveHintergrund', 'expressiveHintergruende', 'animationen', 'introAnimation', 'backgroundType',
        'orbitBuehne', 'orbitDesktop', 'orbitSternbilder', 'orbitTakt',
        'visualizerEnabled', 'visualizerPlacement', 'visualizerDesktopSide', 'osuStandardSkin',
        'touchDesign', 'touchSchema', 'touchHelligkeit', 'touchSchleier', 'touchStickerKacheln', 'touchHintergrund',
        'tvGroesse', 'tvKontrast'];
    const istAussehen = k => AUSSEHEN.includes(k) || /^materialYou[A-Z]\w*$/.test(k);
    const HINTERGRUND_SCHLUESSEL = ['hintergrundUrl', 'hintergrundWallpaperId', 'hintergrundDatum', 'backgroundType'];
    const GRUPPE = k => /^materialYou/.test(k) ? 'Farben'
        : /^orbit/.test(k) ? 'Orbit'
            : /^touch/.test(k) ? 'Handy'
                : /^tv/.test(k) ? 'Big Screen'
                    : /^(visualizer|osu)/.test(k) ? 'Musik & osu!' : 'Desktop';

    // Mod-Rechte, die ins Private reichen → beim Einschalten halten
    const HEIKEL = new Set(['dateien', 'kamera', 'mikrofon', 'controller']);
    const AUFFAELLIG = new Set(['blitzlicht', 'jumpscare', 'hintergrund']);

    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const mb = b => b >= 1e9 ? `${(b / 1e9).toFixed(2).replace('.', ',')} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} KB` : `${b} B`;
    const ns = () => window.Nutzerspeicher;
    const sg = () => window.Sicherung;
    const mods = () => window.AstrieMods;
    const datum = iso => { try { return new Date(iso).toLocaleDateString(window.Sprache?.locale || 'de-DE', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } };

    // ------------------------------------------------------------------ Werte prüfen

    /** Nur JSON-Werte in vernünftiger Größe – alles andere fällt weg (undefined). */
    function sauber(wert, tiefe = 0) {
        if (tiefe > 6) return undefined;
        if (wert === null || typeof wert === 'boolean') return wert;
        if (typeof wert === 'number') return Number.isFinite(wert) ? wert : undefined;
        if (typeof wert === 'string') return wert.length <= 2000 ? wert : undefined;
        if (Array.isArray(wert)) {
            if (wert.length > 200) return undefined;
            return wert.map(x => sauber(x, tiefe + 1)).filter(x => x !== undefined);
        }
        if (typeof wert === 'object' && Object.getPrototypeOf(wert) === Object.prototype) {
            const keys = Object.keys(wert);
            if (keys.length > 100) return undefined;
            const aus = {};
            keys.forEach(k => {
                if (k === '__proto__' || k === 'constructor' || k === 'prototype' || k.length > 60) return;
                const v = sauber(wert[k], tiefe + 1);
                if (v !== undefined) aus[k] = v;
            });
            return aus;
        }
        return undefined;
    }

    /** Einstellungen aus einem Setup: nur Aussehen, nur saubere Werte. */
    function einstellungenPruefen(roh) {
        const ok = {};
        let ignoriert = 0;
        if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return { ok, ignoriert };
        Object.entries(roh).forEach(([k, v]) => {
            if (!istAussehen(k)) { ignoriert++; return; }
            const s = sauber(v);
            if (s === undefined || JSON.stringify(s).length > MAX_WERT) { ignoriert++; return; }
            ok[k] = s;
        });
        return { ok, ignoriert };
    }

    /** Hintergrund-Adresse aus einem Link: nur AstrieOS selbst oder Wallhaven. */
    function urlPruefen(url) {
        if (typeof url !== 'string' || url.length > 600) return null;
        if (/^\/Res\/Bild\/[\w\-./%]+\.(png|jpe?g|webp|gif|mp4|webm)$/i.test(url) && !url.includes('..')) return { url, quelle: 'astrie' };
        try {
            const u = new URL(url);
            if (u.protocol === 'https:' && u.hostname === 'w.wallhaven.cc') return { url: u.href, quelle: u.hostname };
        } catch { /* keine gültige Adresse */ }
        return null;
    }

    /** Bildformat an den ersten Bytes erkennen – der Dateiname zählt nicht. */
    async function formatErkennen(blob) {
        const b = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
        const ascii = (von, bis) => String.fromCharCode(...b.subarray(von, bis));
        if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return { mime: 'image/jpeg', name: 'JPEG', type: 'static', endung: 'jpg' };
        if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return { mime: 'image/png', name: 'PNG', type: 'static', endung: 'png' };
        if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { mime: 'image/webp', name: 'WebP', type: 'static', endung: 'webp' };
        if (ascii(0, 4) === 'GIF8') return { mime: 'image/gif', name: 'GIF', type: 'static', endung: 'gif' };
        if (ascii(4, 8) === 'ftyp') return { mime: 'video/mp4', name: 'MP4', type: 'video', endung: 'mp4' };
        if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return { mime: 'video/webm', name: 'WebM', type: 'video', endung: 'webm' };
        return null;
    }

    async function fingerabdruck(teile) {
        const enc = new TextEncoder();
        const bytes = [];
        for (const t of teile) bytes.push(t instanceof Blob ? new Uint8Array(await t.arrayBuffer()) : enc.encode(String(t)));
        const gesamt = new Uint8Array(bytes.reduce((s, b) => s + b.length, 0));
        let pos = 0;
        bytes.forEach(b => { gesamt.set(b, pos); pos += b.length; });
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', gesamt));
        const hex = [...hash.slice(0, 8)].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
        return hex.match(/.{4}/g).join(' · ');
    }

    // Base64url + deflate für Links
    const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const unb64 = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    async function packen(text) {
        const strom = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        return b64(new Uint8Array(await new Response(strom).arrayBuffer()));
    }
    async function entpacken(text) {
        const strom = new Blob([unb64(text)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        const antwort = new Response(strom);
        const roh = await antwort.arrayBuffer();
        if (roh.byteLength > 200000) throw new Error('zu groß');
        return new TextDecoder().decode(roh);
    }

    // ------------------------------------------------------------------ Jetziges Aussehen sammeln

    function aussehenJetzt() {
        const alle = ns()?.laden?.() || {};
        return Object.fromEntries(Object.entries(alle).filter(([k]) => istAussehen(k) && k !== 'backgroundType'));
    }

    async function hintergrundJetzt() {
        const h = ns()?.hintergrundLaden?.();
        // Bilder von Wallhaven liegen hier im Browser, geteilt wird aber nur ihre Adresse.
        const quelle = h?.wallpaperId && ns().ladeWallpaperListe().find(w => w.id === h.wallpaperId)?.quelle;
        const vonWallhaven = quelle?.art === 'wallhaven' && urlPruefen(quelle.bild);
        if (vonWallhaven) return { art: 'url', type: 'static', ...vonWallhaven };
        if (!h?.url || h.nurLokal) return null;
        if (h.url.startsWith('indexeddb:')) {
            try {
                const blob = await ns()._loadWallpaperBlob(h.url.slice('indexeddb:'.length));
                if (blob) return { art: 'datei', type: h.type, blob };
            } catch { /* fehlt */ }
            return null;
        }
        const geprueft = urlPruefen(h.url);
        return geprueft ? { art: 'url', type: h.type, url: geprueft.url, quelle: geprueft.quelle } : null;
    }

    function modsJetzt() {
        return (mods()?.liste?.() || []).map(e => ({
            id: e.id,
            name: e.paket.manifest.name || e.id,
            version: e.paket.manifest.version || '',
            sprache: e.paket.manifest.sprache || '',
            erlaubnisse: e.paket.manifest.erlaubnisse || [],
            aktiv: Boolean(e.paket.aktiv),
            dateien: e.paket.dateien || {},
            manifest: e.paket.manifest,
            groesse: Object.values(e.paket.dateien || {}).reduce((s, b) => s + (b?.size || 0), 0)
        }));
    }

    const erlaubnisName = e => mods()?.ERLAUBNISSE?.[e]?.name || e;
    const gruppenText = einstellungen => [...new Set(Object.keys(einstellungen).map(GRUPPE))].map(g => T(g)).join(', ');

    // ------------------------------------------------------------------ Teilen (Export)

    const SetupTeilen = {
        /** Was sich gerade teilen lässt (auch für die Android-App, Nativ.js). */
        async _sammeln() {
            const konto = ns()?.getAktivesKonto?.();
            return {
                einstellungen: aussehenJetzt(), hintergrund: await hintergrundJetzt(), alleMods: modsJetzt(),
                studio: await window.Studio?.teilenPaket?.().catch(() => null) || null,
                name: konto?.username ? T('Setup von {1}', konto.username) : T('Mein Setup')
            };
        },

        async teilen() {
            const S = sg();
            if (!S) return;
            const d = S._dialog('Setup teilen', 'Dein Aussehen als Datei oder Link – ohne Konto, Passwort oder Privates');
            d.huelle.classList.add('St');
            const { einstellungen, hintergrund, alleMods, studio, name } = await this._sammeln();
            const zustand = {
                name,
                weg: 'datei',
                hintergrund: Boolean(hintergrund),
                mods: new Set(alleMods.filter(m => m.aktiv).map(m => m.id)),
                studio: Boolean(studio?.elemente),
                freunde: new Set()
            };

            const kopf = el('div', 'St-vorschau');
            const bild = el('div', 'St-bild');
            if (hintergrund?.art === 'datei' && hintergrund.type !== 'video') bild.style.backgroundImage = `url("${URL.createObjectURL(hintergrund.blob)}")`;
            else if (hintergrund?.art === 'url' && hintergrund.type !== 'video') bild.style.backgroundImage = `url("${hintergrund.url}")`;
            else {
                // Standard-Hintergrund: nur zur Ansicht das Bild vom Desktop zeigen
                const jetzt = document.querySelector('.Desktop-wallpaper')?.currentSrc;
                if (jetzt && !jetzt.startsWith('blob:')) bild.style.backgroundImage = `url("${jetzt}")`;
                else bild.classList.add('leer');
            }
            const farbe = el('i', 'St-farbe');
            farbe.style.background = /^#[0-9a-f]{6}$/i.test(einstellungen.materialYouColor || '') ? einstellungen.materialYouColor
                : getComputedStyle(document.documentElement).getPropertyValue('--orbit-akzent').trim() || '#bd82eb';
            bild.append(farbe);
            const nameFeld = el('label', 'St-name');
            const nameInput = el('input');
            nameInput.maxLength = 40;
            nameInput.value = zustand.name;
            nameInput.addEventListener('input', () => { zustand.name = nameInput.value.trim() || T('Mein Setup'); });
            nameFeld.append(el('small', '', T('Name des Setups')), nameInput);
            kopf.append(bild, nameFeld);

            const liste = el('div', 'Sg-liste');
            const wege = el('div', 'Sg-presets');
            const wegListe = [['datei', 'Als Datei', '.astrie – mit Bild und Mods, zum Verschicken'], ['link', 'Als Link', 'Kurz, auch als QR-Code – ohne eigenes Bild und Mods']];
            if (window.Freunde && window.crypto?.subtle) wegListe.unshift(['freunde', 'Bestimmte Leute', 'Nur deine gewählten Freunde können es öffnen – verschlüsselt und unterschrieben']);
            wege.classList.toggle('St-drei', wegListe.length === 3);
            wegListe.forEach(([id, name, info]) => {
                const k = el('button', 'Sg-preset');
                k.type = 'button';
                k.dataset.weg = id;
                k.append(el('b', '', T(name)), el('span', '', T(info)));
                k.addEventListener('click', () => { zustand.weg = id; zeichnen(); });
                wege.append(k);
            });
            const hinweis = el('div', 'Sg-hinweis');
            const nicht = el('details', 'Sg-nicht');
            nicht.innerHTML = `<summary>${T('Wird <b>nie</b> geteilt')}</summary><p>${T('🔒 Konto, Passwort, Profilbild · Musik, Maps, Dateien · Browser-Verlauf · was Mods für sich speichern · Lautstärken und osu!-Optionen')}</p>`;
            const freundeWahl = window.FreundeUI ? FreundeUI.auswahl(zustand.freunde, () => zeichnen()) : el('div');
            d.inhalt.append(kopf, liste, wege, freundeWahl, hinweis, nicht);
            const summe = el('span', 'Sg-summe');
            const los = S._knopf('Datei erstellen', 'haupt', () => this._erstellen(zustand, { einstellungen, hintergrund, alleMods, studio }));
            d.fuss.append(summe, S._knopf('Abbrechen', 'leise', () => S._abbrechenOderSchliessen()), los);

            const zeile = (an, gesperrt, titel, unter, groesse, aendern) => {
                const z = el('label', `Sg-teil${gesperrt ? (an ? ' St-immer' : ' gesperrt') : ''}`);
                const box = el('input');
                box.type = 'checkbox';
                box.checked = an;
                box.disabled = gesperrt;
                if (aendern) box.addEventListener('change', () => { aendern(box.checked); zeichnen(); });
                const text = el('span', 'Sg-teil-text');
                text.append(el('b', '', titel), el('small', '', unter));
                z.append(box, text, el('em', '', groesse));
                return z;
            };

            const zeichnen = () => {
                wege.querySelectorAll('.Sg-preset').forEach(k => k.classList.toggle('an', k.dataset.weg === zustand.weg));
                const link = zustand.weg === 'link';
                const freunde = zustand.weg === 'freunde';
                freundeWahl.hidden = !freunde;
                const zeilen = [zeile(true, true, T('Farben & Aussehen'), Object.keys(einstellungen).length
                    ? (Object.keys(einstellungen).length === 1 ? T('1 Einstellung: {1}', gruppenText(einstellungen)) : T('{1} Einstellungen: {2}', Object.keys(einstellungen).length, gruppenText(einstellungen))) : T('Noch alles auf Standard'), '')];
                if (hintergrund) {
                    const eigenes = hintergrund.art === 'datei';
                    const geht = !(link && eigenes);
                    zeilen.push(zeile(zustand.hintergrund && geht, !geht, T('Hintergrund'),
                        !geht ? T('Eigene Bilder passen nicht in einen Link – nimm „Als Datei“')
                            : eigenes ? T('Dein Bild · ohne Ort und Kameradaten (EXIF)') : hintergrund.quelle === 'astrie' ? T('Ein Hintergrund aus AstrieOS') : T('Von {1}', hintergrund.quelle),
                        eigenes ? mb(hintergrund.blob.size) : '', an => { zustand.hintergrund = an; }));
                }
                if (studio?.elemente) {
                    zeilen.push(zeile(zustand.studio, false, T('Astrie Studio'), [studio.elemente === 1 ? T('1 Element') : T('{1} Elemente', studio.elemente),
                        studio.bilder.length ? (link ? T('ohne eigene Bilder – die passen nicht in einen Link') : (studio.bilder.length === 1 ? T('1 Bild · ohne Ort und Kameradaten') : T('{1} Bilder · ohne Ort und Kameradaten', studio.bilder.length))) : '',
                        studio.privat ? T('private Bilder bleiben weg') : ''].filter(Boolean).join(' · '),
                    link ? '' : mb(studio.bilder.reduce((n, b) => n + b.blob.size, 0)), an => { zustand.studio = an; }));
                }
                alleMods.forEach(m => {
                    zeilen.push(zeile(zustand.mods.has(m.id) && !link, link, `🧩 ${m.name}`,
                        link ? T('Mods passen nicht in einen Link – nimm „Als Datei“')
                            : m.erlaubnisse.length ? T('Möchte: {1}', m.erlaubnisse.map(e => T(erlaubnisName(e))).join(', ')) : T('Keine besonderen Rechte'),
                        mb(m.groesse), an => { an ? zustand.mods.add(m.id) : zustand.mods.delete(m.id); }));
                });
                liste.replaceChildren(...zeilen);
                const mitBild = zustand.hintergrund && hintergrund?.art === 'datei' && !link;
                const modGroesse = link ? 0 : alleMods.filter(m => zustand.mods.has(m.id)).reduce((s, m) => s + m.groesse, 0);
                const studioGroesse = zustand.studio && studio ? JSON.stringify(studio.daten).length + (link ? 0 : studio.bilder.reduce((n, b) => n + b.blob.size, 0)) : 0;
                const gesamt = JSON.stringify(einstellungen).length + (mitBild ? hintergrund.blob.size : 0) + modGroesse + studioGroesse;
                summe.innerHTML = link ? T('Nur Einstellungen – passt in einen Link') : T('Größe: <b>{1}</b>', mb(gesamt));
                los.textContent = link ? T('Link erstellen') : freunde
                    ? (zustand.freunde.size === 1 ? T('An 1 Person senden') : T('An {1} Leute senden', zustand.freunde.size)) : T('Datei erstellen');
                los.disabled = freunde && !zustand.freunde.size;
                const h = [];
                if (!link && zustand.mods.size) h.push(T('🧩 Wer das Setup öffnet, entscheidet für jede Mod selbst: blockieren, aus mitnehmen oder einschalten.'));
                if (link) h.push(T('🔗 Wer den Link öffnet, sieht zuerst ein Sicherheits-Popup. Es wird nichts geändert, bevor er zustimmt.'));
                if (freunde) h.push(T('🔒 Nur die Gewählten (und du) können die Datei öffnen. Sie sehen „Von deinem Freund {1}“ – mit deinem Schlüssel unterschrieben.', ns()?.getAktivesKonto?.()?.username?.replace(/!$/, '') || T('Gast')));
                hinweis.innerHTML = h.map(x => `<p>${x}</p>`).join('');
            };
            zeichnen();
        },

        /** Die .astrie-Datei bauen, ohne etwas anzuzeigen: { datei, dateiname, abdruck, fuer }. f: Fortschritt mit setzen(anteil, info). */
        async _packen(zustand, { einstellungen, hintergrund, alleMods, studio }, f, nativ = null) {
            const S = sg();
            const von = ns()?.getAktivesKonto?.()?.username || 'Gast!';
            const name = String(zustand.name).slice(0, 40);
            const mitStudio = zustand.studio && studio?.elemente ? studio : null;
            const zip = new S._ZipSchreiber(S._signal);
            const mitBild = zustand.hintergrund && hintergrund ? hintergrund : null;
            let bildBlob = null;
            if (mitBild?.art === 'datei') bildBlob = await S._ohneExif(mitBild.blob);
            const gewaehlt = alleMods.filter(m => zustand.mods.has(m.id));
            const setupJson = JSON.stringify({ einstellungen, hintergrundUrl: mitBild?.art === 'url' ? mitBild.url : undefined, nativ: nativ || undefined });
            const manifest = {
                format: FORMAT, version: VERSION, name, von, erstellt: new Date().toISOString(),
                app: document.querySelector('meta[name="version"]')?.content || '',
                inhalt: {
                    einstellungen: Object.keys(einstellungen).length,
                    hintergrund: mitBild ? { art: mitBild.art, type: mitBild.type, groesse: bildBlob?.size || 0 } : null,
                    mods: gewaehlt.map(m => ({ id: m.id, name: m.name, version: m.version, sprache: m.sprache, erlaubnisse: m.erlaubnisse, groesse: m.groesse })),
                    studio: mitStudio ? { elemente: mitStudio.elemente, bilder: mitStudio.bilder.length } : null
                }
            };
            const teile = [setupJson];
            if (bildBlob) teile.push(bildBlob);
            const gesamt = (bildBlob?.size || 0) + gewaehlt.reduce((s, m) => s + m.groesse, 0) + setupJson.length
                + (mitStudio ? mitStudio.bilder.reduce((n, b) => n + b.blob.size, 0) : 0);
            let fertig = 0;
            const weiter = n => { fertig += n; f.setzen(fertig / Math.max(1, gesamt), `${mb(fertig)} / ${mb(gesamt)}`); };
            await zip.hinzufuegen('manifest.json', JSON.stringify(manifest, null, 1));
            await zip.hinzufuegen('setup.json', setupJson, weiter);
            if (bildBlob) await zip.hinzufuegen('hintergrund', bildBlob, weiter);
            for (const m of gewaehlt) {
                const mj = JSON.stringify(m.manifest);
                teile.push(mj);
                await zip.hinzufuegen(`mods/${m.id}.json`, mj);
                for (const [pfad, blob] of Object.entries(m.dateien)) {
                    if (!(blob instanceof Blob)) continue;
                    teile.push(blob);
                    await zip.hinzufuegen(`mods/${m.id}/${pfad}`, blob, weiter);
                }
            }
            if (mitStudio) {
                const sj = JSON.stringify({ daten: mitStudio.daten, bilder: mitStudio.bilder.map(b => ({ id: b.id, name: b.name })) });
                teile.push(sj);
                await zip.hinzufuegen('studio.json', sj);
                for (const b of mitStudio.bilder) {
                    teile.push(b.blob);
                    await zip.hinzufuegen(`studio/${b.id}`, b.blob, weiter);
                }
            }
            const abdruck = await fingerabdruck(teile);
            let datei = zip.abschliessen();
            let fuer = 0;
            if (zustand.weg === 'freunde') {
                f.setzen(1, T('Verschlüssele …'));
                const { kopf, inhalt, fuer: n } = await Freunde.einpacken(datei, [...zustand.freunde], name);
                const huelle = new S._ZipSchreiber(S._signal);
                await huelle.hinzufuegen('manifest.json', JSON.stringify(kopf));
                await huelle.hinzufuegen('inhalt', inhalt);
                datei = huelle.abschliessen();
                fuer = n;
            }
            const dateiname = `setup-${name.replace(/[^\w\-äöüÄÖÜß]+/g, '_').slice(0, 30) || 'astrie'}.astrie`;
            return { datei, dateiname, abdruck, fuer };
        },

        async _erstellen(zustand, { einstellungen, hintergrund, alleMods, studio }) {
            const S = sg();
            if (zustand.weg === 'link') return this._linkErstellen(zustand, { einstellungen, hintergrund, studio });

            S._signal = { abgebrochen: false };
            S._laeuft = true;
            const f = S._fortschritt(T('Packe dein Setup …'));
            try {
                const { datei, dateiname, abdruck, fuer } = await this._packen(zustand, { einstellungen, hintergrund, alleMods, studio }, f);
                const name = String(zustand.name).slice(0, 40);
                const url = URL.createObjectURL(datei);
                const a = el('a');
                a.href = url;
                a.download = dateiname;
                document.body.append(a);
                a.click();
                a.remove();
                window.setTimeout(() => URL.revokeObjectURL(url), 60000);
                S._laeuft = false;
                if (typeof Sound !== 'undefined') Sound.play('notification-done');
                const teilenKnopf = navigator.canShare?.({ files: [new File([datei], dateiname)] })
                    ? [S._knopf('Teilen …', '', () => navigator.share({ files: [new File([datei], dateiname, { type: 'application/zip' })], title: name }).catch(() => {}))] : [];
                if (fuer) S._fertig(T('Setup verschlüsselt ✓'), T('„{1}“ · {2} – liegt in deinen Downloads. Schick die Datei auf irgendeinem Weg – öffnen können sie nur {3} und du.', dateiname, mb(datei.size),
                    [...zustand.freunde].map(id => Freunde.finden(id)?.n).filter(Boolean).join(', ')), false, teilenKnopf);
                else S._fertig(T('Setup erstellt ✓'), T('„{1}“ · {2} – liegt in deinen Downloads. Fingerabdruck: {3}. Wer es öffnet, sieht denselben – so könnt ihr vergleichen.', dateiname, mb(datei.size), abdruck), false, teilenKnopf);
            } catch (fehler) {
                S._laeuft = false;
                if (fehler.abbruch) return S._fertig(T('Abgebrochen'), T('Es wurde keine Datei erstellt.'));
                console.error('[Setup] Erstellen fehlgeschlagen:', fehler);
                S._fertig(T('Das hat nicht geklappt'), fehler.message || String(fehler), true);
            }
        },

        /** Link bauen, ohne etwas anzuzeigen: { link, abdruck }. Eigene Bilder und Mods passen nicht hinein. */
        async _linkBauen(zustand, { einstellungen, hintergrund, studio }, nativ = null) {
            const h = zustand.hintergrund && hintergrund?.art === 'url' ? hintergrund : null;
            const daten = {
                f: LINK_FORMAT, v: VERSION, name: String(zustand.name).slice(0, 40), von: ns()?.getAktivesKonto?.()?.username || 'Gast!',
                erstellt: new Date().toISOString(), e: einstellungen, h: h ? { url: h.url, type: h.type } : null
            };
            if (zustand.studio && studio?.elemente) daten.s = Studio.ohneBilder(studio.daten);
            if (nativ) daten.n = nativ;
            let link;
            try {
                link = `${window.AstrieNativ?.ADRESSE || location.origin}/${LINK_PRAEFIX}${await packen(JSON.stringify(daten))}`;
            } catch (fehler) {
                throw new Error(T('Dein Browser kann keine Links packen ({1}). Nimm „Als Datei“.', fehler.message));
            }
            if (link.length > MAX_LINK) throw new Error(T('Dieses Setup ist {1} Zeichen lang. Nimm „Als Datei“ – die passt immer.', link.length));
            return { link, abdruck: await fingerabdruck([JSON.stringify(daten)]) };
        },

        async _linkErstellen(zustand, daten) {
            const S = sg();
            const name = String(zustand.name).slice(0, 40);
            let link, abdruck;
            try { ({ link, abdruck } = await this._linkBauen(zustand, daten)); } catch (fehler) {
                return S._fertig(T('Das hat nicht geklappt'), fehler.message, true);
            }
            const d = S._d;
            d.inhalt.replaceChildren();
            const box = el('div', 'St-link');
            const feld = el('input', 'St-linkfeld');
            feld.readOnly = true;
            feld.value = link;
            feld.addEventListener('focus', () => feld.select());
            const kopieren = S._knopf('Kopieren', 'haupt', async () => {
                try { await navigator.clipboard.writeText(link); kopieren.textContent = T('Kopiert ✓'); } catch { feld.select(); }
            });
            const reihe = el('div', 'St-reihe');
            reihe.append(feld, kopieren);
            box.append(el('b', 'St-ok', T('Dein Link ist fertig ✓')), reihe);
            if (window.QR && link.length <= MAX_QR) {
                const canvas = el('canvas', 'St-qr');
                try {
                    QR.zeichnen(canvas, link, { stufe: 'L', px: 360 });
                    box.append(canvas, el('small', 'St-leise', T('Mit dem Handy scannen – öffnet dasselbe Sicherheits-Popup.')));
                } catch { /* zu lang für QR */ }
            } else box.append(el('small', 'St-leise', T('Für einen QR-Code ist dieser Link zu lang – kopieren und verschicken geht.')));
            box.append(el('p', 'St-abdruck', T('Fingerabdruck: {1}', abdruck)));
            d.inhalt.append(box);
            const knoepfe = [];
            if (navigator.share) knoepfe.push(S._knopf('Teilen …', '', () => navigator.share({ url: link, title: name }).catch(() => {})));
            d.fuss.replaceChildren(el('span', 'Sg-summe'), ...knoepfe, S._knopf('Fertig', 'haupt', () => S._abbrechenOderSchliessen()));
        },

        // ------------------------------------------------------------------ Öffnen (Import)

        /** Aus einer .astrie-Datei (Sicherung.importieren erkennt das Format und ruft das hier). */
        /** Verschlüsseltes Setup („Bestimmte Leute“): entschlüsseln, Unterschrift prüfen, dann das normale Popup. */
        async ausGeschuetzt(leser, manifest, datei) {
            const S = sg();
            const d = S._dialog('Setup entschlüsseln …', datei?.name || 'Setup');
            d.huelle.classList.add('St');
            d.inhalt.append(el('p', 'Sg-leise', T('Astrie prüft die Unterschrift und entschlüsselt – es wird noch nichts geändert.')));
            try {
                if (!window.Freunde) throw new Error(T('Freunde sind hier nicht verfügbar.'));
                const { innen, m, absender } = await this._entschluesseln(leser, manifest);
                return this.ausDatei(innen, m, datei, { absender });
            } catch (fehler) {
                if (fehler.nichtFuerMich) {
                    return S._fertig(T('Nicht für dich'), T('Dieses Setup hat {1} nur für bestimmte Leute verschlüsselt – du bist nicht dabei. Bitte {1}, dich als Freund hinzuzufügen und es nochmal zu schicken.', fehler.absender?.n || '?'), true);
                }
                console.warn('[Setup] Geschützt:', fehler);
                return S._fertig(T('Das hat nicht geklappt'), fehler.message || String(fehler), true);
            }
        },

        async _entschluesseln(leser, manifest) {
            const inhalt = await leser.blob('inhalt');
            if (!inhalt) throw new Error(T('Die Datei ist kaputt.'));
            const { blob, absender } = await Freunde.auspacken(manifest, inhalt);
            const innen = await new (sg()._ZipLeser)(blob).oeffnen();
            const m = await innen.json('manifest.json');
            if (m?.format !== FORMAT) throw new Error(T('Die Datei ist kaputt.'));
            return { innen, m, absender };
        },

        /** Eine .astrie mit einem Setup lesen und prüfen, ohne etwas anzuzeigen oder zu speichern (für die Android-App). */
        async _modellAusZip(leser, groesse) {
            let manifest = await leser.json('manifest.json'), absender = null;
            if (manifest?.format === 'astrie-setup-geschuetzt') {
                if (!window.Freunde) throw new Error(T('Freunde sind hier nicht verfügbar.'));
                ({ innen: leser, m: manifest, absender } = await this._entschluesseln(leser, manifest));
            }
            if (manifest?.format !== FORMAT) throw new Error(T('Das ist kein gültiges Setup'));
            return this._modell(leser, manifest, groesse, absender);
        },

        async ausDatei(leser, manifest, datei, { absender = null } = {}) {
            const S = sg();
            const d = S._dialog('Setup prüfen …', datei?.name || 'Setup');
            d.huelle.classList.add('St');
            d.inhalt.append(el('p', 'Sg-leise', T('Astrie schaut sich das Setup an – es wird noch nichts geändert.')));
            try {
                this._popup(await this._modell(leser, manifest, datei?.size || 0, absender));
            } catch (fehler) {
                console.error('[Setup] Prüfen fehlgeschlagen:', fehler);
                S._fertig(T('Das ist kein gültiges Setup'), fehler.message || String(fehler), true);
            }
        },

        /** Alles aus der Datei holen und prüfen. Wirft mit einem Satz für den Menschen davor. */
        async _modell(leser, manifest, groesse, absender) {
            const S = sg();
            if (manifest.version > VERSION) throw new Error(T('Dieses Setup stammt von einer neueren AstrieOS-Version.'));
            const setupText = await (await leser.blob('setup.json'))?.text();
            if (!setupText || setupText.length > 2e6) throw new Error(T('In der Datei fehlt setup.json.'));
            const setup = JSON.parse(setupText);
            const teile = [setupText];
            const { ok, ignoriert } = einstellungenPruefen(setup.einstellungen);
            const modell = {
                quelle: 'datei', name: String(manifest.name || 'Setup').slice(0, 40), von: String(manifest.von || '?').slice(0, 30),
                erstellt: manifest.erstellt, einstellungen: ok, ignoriert, hintergrund: null, mods: [], groesse, nativ: sauber(setup.nativ) || null
            };
            // Hintergrund
            const bild = await leser.blob('hintergrund');
            if (bild) {
                teile.push(bild);
                const format = await formatErkennen(bild);
                if (!format) modell.hintergrund = { kaputt: true };
                else if (bild.size > MAX_HINTERGRUND) modell.hintergrund = { kaputt: true, grund: T('größer als {1}', mb(MAX_HINTERGRUND)) };
                else modell.hintergrund = { art: 'datei', format, blob: await S._ohneExif(new Blob([bild], { type: format.mime })), groesse: bild.size };
            } else if (setup.hintergrundUrl) {
                const u = urlPruefen(setup.hintergrundUrl);
                modell.hintergrund = u ? { art: 'url', ...u, type: /\.(mp4|webm)$/i.test(u.url) ? 'video' : 'static' } : { kaputt: true, grund: T('Adresse nicht erlaubt') };
            }
            // Mods
            const liste = Array.isArray(manifest.inhalt?.mods) ? manifest.inhalt.mods.slice(0, 50) : [];
            for (const info of liste) {
                const id = String(info?.id || '');
                if (!/^[\w.-]{1,80}$/.test(id)) continue;
                const eintrag = { id, name: String(info.name || id).slice(0, 60), wahl: 'aus' };
                try {
                    const mjText = await (await leser.blob(`mods/${id}.json`))?.text();
                    if (!mjText) throw new Error(T('mod.json fehlt'));
                    teile.push(mjText);
                    const dateien = {};
                    const praefix = `mods/${id}/`;
                    for (const name of leser.eintraege.keys()) {
                        if (!name.startsWith(praefix)) continue;
                        const pfad = name.slice(praefix.length);
                        if (!pfad || !mods()?._sichererPfad?.(pfad)) continue;
                        const blob = await leser.blob(name);
                        dateien[pfad] = blob;
                        teile.push(blob);
                    }
                    const geprueft = mods()._pruefeManifest(JSON.parse(mjText), dateien);
                    if (geprueft.id !== id) throw new Error(T('Mod-ID passt nicht'));
                    Object.assign(eintrag, {
                        manifest: geprueft, dateien, name: geprueft.name || id, version: geprueft.version || '',
                        erlaubnisse: geprueft.erlaubnisse || [], groesse: Object.values(dateien).reduce((s, b) => s + b.size, 0)
                    });
                    const vorhanden = mods().mods?.get(id);
                    if (vorhanden) { eintrag.vorhanden = vorhanden.paket.manifest.version || '?'; eintrag.wahl = 'weg'; }
                } catch (fehler) {
                    eintrag.kaputt = fehler.message || String(fehler);
                    eintrag.wahl = 'weg';
                }
                modell.mods.push(eintrag);
            }
            // Astrie Studio
            const studioText = await (await leser.blob('studio.json'))?.text();
            if (studioText && window.Studio) {
                if (studioText.length > 3e6) throw new Error(T('studio.json ist zu groß.'));
                teile.push(studioText);
                modell.studio = await this._studioPruefen(JSON.parse(studioText), async id => {
                    const b = await leser.blob(`studio/${id}`);
                    if (b) teile.push(b);
                    return b;
                });
            }
            modell.abdruck = await fingerabdruck(teile);
            if (absender) { modell.absender = absender; modell.von = absender.n; }
            return modell;
        },

        /** Aus einem Link (#setup=…). */
        async ausLink(teil) {
            const S = sg();
            if (!S) return;
            const d = S._dialog('Setup prüfen …', T('Aus einem Link'));
            d.huelle.classList.add('St');
            try {
                this._popup(await this._modellAusLink(teil));
            } catch (fehler) {
                S._fertig(T('Der Link ist kaputt'), T('Er wurde vielleicht nicht vollständig kopiert. ({1})', fehler.message || fehler), true);
            }
        },

        async _modellAusLink(teil) {
            const text = await entpacken(teil);
            const daten = JSON.parse(text);
            if (daten?.f !== LINK_FORMAT) throw new Error(T('Das ist kein AstrieOS-Setup-Link.'));
            if (daten.v > VERSION) throw new Error(T('Dieser Link stammt von einer neueren AstrieOS-Version.'));
            const { ok, ignoriert } = einstellungenPruefen(daten.e);
            let hintergrund = null;
            if (daten.h) {
                const u = urlPruefen(daten.h.url);
                hintergrund = u ? { art: 'url', ...u, type: daten.h.type === 'video' ? 'video' : 'static' } : { kaputt: true, grund: T('Adresse nicht erlaubt') };
            }
            return {
                quelle: 'link', name: String(daten.name || 'Setup').slice(0, 40), von: String(daten.von || '?').slice(0, 30), erstellt: daten.erstellt,
                einstellungen: ok, ignoriert, hintergrund, mods: [], groesse: teil.length, abdruck: await fingerabdruck([text]), nativ: sauber(daten.n) || null,
                studio: daten.s && window.Studio ? await this._studioPruefen({ daten: daten.s, bilder: [] }) : null
            };
        },

        /** Studio-Layout aus einem Setup: Elemente geprüft (Studio.saeubern), Bilder am Format erkannt, nur echte Bilder. */
        async _studioPruefen(roh, holen = null) {
            const daten = Studio.saeubern(roh?.daten);
            const liste = Array.isArray(roh?.bilder) ? roh.bilder.slice(0, 60) : [];
            const bilder = [];
            let kaputt = 0;
            for (const info of liste) {
                const id = String(info?.id || '');
                if (!/^[a-z0-9]{4,40}$/i.test(id) || bilder.some(b => b.id === id)) continue;
                const blob = holen ? await holen(id) : null;
                const f = blob && blob.size <= 40e6 ? await formatErkennen(blob) : null;
                if (!f || f.type !== 'static') { kaputt++; continue; }
                bilder.push({ id, name: String(info.name || 'Bild').slice(0, 80), blob: new Blob([blob], { type: f.mime }) });
            }
            const z = Studio.zaehlen(daten);
            return z.elemente ? { daten, bilder, kaputt, wahl: 'an', ...z } : null;
        },

        // ------------------------------------------------------------------ Sicherheits-Popup

        _popup(m) {
            const S = sg();
            const d = S._dialog(T('„{1}“ von {2} übernehmen?', m.name, m.von), '');
            d.huelle.classList.add('St');
            d.box.classList.add('St-box');
            const schild = el('div', 'St-schild');
            schild.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>';
            d.titel.parentElement.prepend(schild);
            const untertitel = d.titel.querySelector('span');

            const vorschau = el('div', 'St-karte');
            const bild = el('div', 'St-bild');
            if (m.hintergrund?.art === 'datei' && m.hintergrund.format.type !== 'video') bild.style.backgroundImage = `url("${URL.createObjectURL(m.hintergrund.blob)}")`;
            else if (m.hintergrund?.art === 'url' && m.hintergrund.type !== 'video' && m.hintergrund.quelle === 'astrie') bild.style.backgroundImage = `url("${m.hintergrund.url}")`;
            else bild.classList.add('leer');
            if (m.einstellungen.materialYouColor && /^#[0-9a-f]{6}$/i.test(m.einstellungen.materialYouColor)) {
                const farbe = el('i', 'St-farbe');
                farbe.style.background = m.einstellungen.materialYouColor;
                bild.append(farbe);
            }
            const info = el('div', 'St-info');
            const zahlen = [m.studio ? T('Astrie Studio') : '', Object.keys(m.einstellungen).length ? (Object.keys(m.einstellungen).length === 1 ? T('1 Einstellung') : T('{1} Einstellungen', Object.keys(m.einstellungen).length)) : '', m.hintergrund && !m.hintergrund.kaputt ? T('Hintergrund') : '', m.mods.length ? (m.mods.length === 1 ? T('1 Mod') : T('{1} Mods', m.mods.length)) : ''].filter(Boolean).join(' · ');
            info.append(el('b', '', zahlen || T('Leer')),
                el('span', '', `${m.quelle === 'link' ? T('Aus einem Link') : T('Als Datei · {1}', mb(m.groesse))}${m.erstellt ? ' · ' + T('erstellt am {1}', datum(m.erstellt)) : ''}`));
            const abdruck = el('span', 'St-abdruck');
            abdruck.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 11v3a8 8 0 0 1-2 5M8 8a5 5 0 0 1 9 3v2M5 12a7 7 0 0 1 1-4M17 17c.5-1 .9-2.4 1-4M12 3a9 9 0 0 1 9 9"/></svg>';
            abdruck.append(T('Fingerabdruck {1}', m.abdruck));
            abdruck.title = T('Frag den Absender, ob er denselben sieht – dann wurde unterwegs nichts verändert.');
            info.append(abdruck);
            vorschau.append(bild, info);

            const pruef = el('div', 'St-pruef');
            const reihe = (art, icon, titel, unter, rechts) => {
                const z = el('div', `St-ck ${art}`);
                const i = el('div', 'St-ico');
                i.innerHTML = ICONS[icon] || '';
                const t = el('div', 'St-t');
                t.append(el('b', '', titel));
                if (unter) t.append(el('small', '', unter));
                z.append(i, t);
                if (rechts) z.append(rechts);
                return z;
            };
            const haken = () => { const s = el('span', 'St-haken'); s.innerHTML = ICONS.haken; return s; };

            const zeichnen = () => {
                const zeilen = [];
                const n = Object.keys(m.einstellungen).length;
                const a = m.absender;
                if (a) {
                    const fuer = Math.max(1, (a.fuer || 1) - 1);
                    const unter = fuer === 1 ? T('Verschlüsselt für 1 Person · nur sie kann es öffnen') : T('Verschlüsselt für {1} Leute · nur sie können es öffnen', fuer);
                    if (a.freund) zeilen.push(reihe('ok', 'schloss', T('Von deinem Freund {1} · Unterschrift geprüft', a.freund.n || a.n), unter, haken()));
                    else if (a.ich) zeilen.push(reihe('ok', 'schloss', T('Von dir selbst · Unterschrift geprüft'), unter, haken()));
                    else zeilen.push(reihe('achtung', 'schloss', T('Unterschrieben von „{1}“ – nicht in deinen Freunden', a.n), T('Die Unterschrift ist echt, aber du kennst diesen Schlüssel noch nicht. Sicher ist es nur, wenn ihr eure Freundes-Codes vergleicht.')));
                }
                zeilen.push(reihe('ok', 'pinsel', n === 1 ? T('1 Aussehen-Einstellung') : n ? T('{1} Aussehen-Einstellungen', n) : T('Keine Einstellungen'),
                    [n ? gruppenText(m.einstellungen) : '', m.ignoriert ? T('{1} unbekannte oder zu große Werte werden ignoriert', m.ignoriert) : ''].filter(Boolean).join(' · '), haken()));
                const h = m.hintergrund;
                if (h?.kaputt) zeilen.push(reihe('nein', 'bild', T('Hintergrund wird weggelassen'), T('Kein gültiges Bild oder Video{1}', h.grund ? ` (${h.grund})` : '')));
                else if (h?.art === 'datei') zeilen.push(reihe('ok', 'bild', T('Hintergrund ({1}, {2})', h.format.name, mb(h.groesse)), T('Format geprüft · Ort und Kameradaten (EXIF) entfernt'), haken()));
                else if (h?.art === 'url' && h.quelle === 'astrie') zeilen.push(reihe('ok', 'bild', T('Hintergrund aus AstrieOS'), T('Ein Bild, das schon dabei ist'), haken()));
                else if (h?.art === 'url') zeilen.push(reihe('achtung', 'netz', T('Hintergrund von {1}', h.quelle), T('Wird von dort geladen – die Seite sieht dabei deine IP-Adresse'), haken()));
                const st = m.studio;
                if (st) {
                    const wahl = el('div', 'St-wahl');
                    [['weg', 'Weglassen'], ['an', 'Übernehmen']].forEach(([id, text]) => {
                        const k = el('button', st.wahl === id ? 'an' : '', T(text));
                        k.type = 'button';
                        k.addEventListener('click', () => { st.wahl = id; zeichnen(); });
                        wahl.append(k);
                    });
                    const schirme = st.schirme.map(x => T({ desktop: 'Desktop', handy: 'Handy', tv: 'Big Screen' }[x])).join(', ');
                    zeilen.push(reihe('ok', 'studio', st.elemente === 1 ? T('Astrie Studio · 1 Element') : T('Astrie Studio · {1} Elemente', st.elemente),
                        [schirme, st.bilder.length === 1 ? T('1 Bild · Format geprüft, wird ohne Ort und Kameradaten neu gespeichert') : st.bilder.length ? T('{1} Bilder · Format geprüft, werden ohne Ort und Kameradaten neu gespeichert', st.bilder.length) : '',
                            T('ersetzt dein jetziges Studio-Layout')].filter(Boolean).join(' · '), wahl));
                    if (st.kaputt) zeilen.push(reihe('nein', 'bild', st.kaputt === 1 ? T('1 Bild wird weggelassen') : T('{1} Bilder werden weggelassen', st.kaputt), T('Kein gültiges Bild')));
                    if (st.lua && st.wahl === 'an') zeilen.push(reihe('achtung', 'code', st.lua === 1 ? T('1 Lua-Widget') : T('{1} Lua-Widgets', st.lua),
                        T('Zeigen nur, was eine deiner eigenen Mods zeichnet – ohne passende Mod bleiben sie leer')));
                }
                m.mods.forEach(mod => {
                    if (mod.kaputt) { zeilen.push(reihe('nein', 'code', T('Mod „{1}“ wird weggelassen', mod.name), T('Kaputt oder unsicher: {1}', mod.kaputt))); return; }
                    const heikel = mod.erlaubnisse.filter(e => HEIKEL.has(e));
                    const rechte = mod.erlaubnisse.length ? T('Möchte: {1}', mod.erlaubnisse.map(e => T(erlaubnisName(e))).join(', ')) : T('Keine besonderen Rechte');
                    const unter = [rechte, mod.vorhanden ? T('Du hast sie schon (Version {1}) – „Aus“ oder „Ein“ ersetzt sie', mod.vorhanden) : ''].filter(Boolean).join(' · ');
                    const wahl = el('div', 'St-wahl');
                    [['weg', 'Blockieren'], ['aus', 'Aus mitnehmen'], ['an', 'Einschalten']].forEach(([id, text]) => {
                        const k = el('button', mod.wahl === id ? 'an' : '', T(text));
                        k.type = 'button';
                        k.addEventListener('click', () => { mod.wahl = id; zeichnen(); });
                        wahl.append(k);
                    });
                    const z = reihe(heikel.length ? 'heikel' : mod.erlaubnisse.some(e => AUFFAELLIG.has(e)) ? 'achtung' : 'achtung', 'code', `🧩 ${mod.name}${mod.version ? ' ' + mod.version : ''}`, unter, wahl);
                    if (heikel.length) z.querySelector('small').classList.add('rot');
                    zeilen.push(z);
                });
                zeilen.push(reihe('schutz', 'schloss', T('Kein Zugriff auf Konten, Passwörter, Dateien oder Musik'),
                    m.mods.length ? T('Mods laufen abgeschottet und dürfen nur, was oben steht') : T('Ein Setup ändert nur das Aussehen'), haken()));
                pruef.replaceChildren(...zeilen);

                const offen = m.mods.filter(x => !x.kaputt).length;
                untertitel.textContent = offen
                    ? (offen === 1 ? T('Astrie hat das Setup geprüft. Eine Mod braucht deine Entscheidung.') : T('Astrie hat das Setup geprüft. {1} Mods brauchen deine Entscheidung.', offen))
                    : T('Astrie hat das Setup geprüft. Es wird nichts geändert, bevor du zustimmst.');
                const mussHalten = m.mods.some(x => x.wahl === 'an' && x.erlaubnisse?.some(e => HEIKEL.has(e)));
                los.classList.toggle('muss-halten', mussHalten);
                los.querySelector('span').textContent = T(mussHalten ? 'Halten zum Übernehmen' : 'Übernehmen');
                const mitStudio = m.studio?.wahl === 'an';
                const leer = !Object.keys(m.einstellungen).length && !(m.hintergrund && !m.hintergrund.kaputt) && !m.mods.some(x => x.wahl !== 'weg') && !mitStudio;
                los.disabled = leer;
                probe.disabled = leer || (!Object.keys(m.einstellungen).length && !(m.hintergrund && !m.hintergrund.kaputt) && !mitStudio);
            };

            const tipp = el('p', 'St-tipp', T('Dein jetziges Aussehen wird vorher gesichert – du kannst es danach mit einem Klick zurückholen.'));
            d.inhalt.append(vorschau, pruef, tipp);
            const probe = S._knopf('Erst ausprobieren', '', () => this._anwenden(m, { vorschau: true }));
            probe.title = T('60 Sekunden ansehen, dann automatisch zurück – Mods bleiben dabei aus dem Spiel');
            const los = S._haltenKnopf('Übernehmen', () => this._anwenden(m, { vorschau: false }));
            d.fuss.append(el('span', 'Sg-summe'), S._knopf('Ablehnen', 'leise', () => S._abbrechenOderSchliessen()), probe, los);
            zeichnen();
        },

        // ------------------------------------------------------------------ Anwenden, Vorschau, Rückgängig

        async _anwenden(m, { vorschau }) {
            const S = sg();
            S._laeuft = true;
            S._signal = { abgebrochen: false };
            const f = S._fortschritt(T(vorschau ? 'Vorschau wird vorbereitet …' : 'Setup wird übernommen …'));
            try {
                const uebernommen = await this._uebernehmen(m, { vorschau, f });
                if (vorschau) sessionStorage.setItem(VORSCHAU, JSON.stringify({ ende: Date.now() + 30 * 60000, name: m.name, mods: m.mods.filter(x => !x.kaputt && x.wahl !== 'weg').length }));
                else sessionStorage.setItem(FERTIG, JSON.stringify({ name: m.name, von: m.von, mods: uebernommen }));
                S._laeuft = false;
                f.setzen(1, T('Lädt neu …'));
                window.setTimeout(() => location.reload(), 350);
            } catch (fehler) {
                S._laeuft = false;
                S._fertig(T('Das hat nicht geklappt'), T('Es wurde alles zurückgesetzt. ({1})', fehler.message || fehler), true);
            }
        },

        /**
         * Speichert, was gewählt ist, und merkt sich das Aussehen davor (rueckgaengig). Danach muss AstrieOS neu laden.
         * Geht etwas schief, ist alles wieder wie vorher. Gibt die Namen der übernommenen Mods zurück.
         */
        async _uebernehmen(m, { vorschau, f }) {
            const N = ns();
            const alt = N.laden();
            const vorher = {
                zeit: Date.now(), name: m.name,
                einstellungen: Object.fromEntries(Object.entries(alt).filter(([k]) => istAussehen(k) || HINTERGRUND_SCHLUESSEL.includes(k))),
                neuesWallpaper: null,
                neueMods: []
            };
            try {
                // 1. Hintergrund
                if (m.hintergrund && !m.hintergrund.kaputt) {
                    f.setzen(0.2, T('Hintergrund …'));
                    if (m.hintergrund.art === 'datei') {
                        const fmt = m.hintergrund.format;
                        const datei = new File([m.hintergrund.blob], `setup-${Date.now()}.${fmt.endung}`, { type: fmt.mime });
                        await new Promise((resolve, reject) => N.speichereDateiAlsHintergrund(datei, fmt.type, (ok, fehler) => ok ? resolve() : reject(fehler || new Error(T('Hintergrund konnte nicht gespeichert werden.')))));
                        vorher.neuesWallpaper = N.hintergrundLaden().wallpaperId;
                    } else {
                        N.hintergrundSpeichern(m.hintergrund.url, m.hintergrund.type);
                    }
                }
                // 2. Einstellungen (nur geprüfte Aussehen-Werte; der Rest bleibt)
                f.setzen(0.5, T('Aussehen …'));
                const jetzt = N.laden();
                Object.entries(m.einstellungen).forEach(([k, v]) => { jetzt[k] = v; });
                N.speichern(jetzt);
                // 3. Astrie Studio (Layout ersetzen; das alte kommt in „vorher“)
                if (m.studio?.wahl === 'an' && window.Studio) {
                    f.setzen(0.6, T('Astrie Studio …'));
                    vorher.studio = structuredClone(Studio.daten());
                    vorher.neueStudioBilder = await Studio.uebernehmen(m.studio.daten, m.studio.bilder);
                }
                // 4. Mods (nicht in der Vorschau)
                const uebernommen = [];
                if (!vorschau) {
                    for (const mod of m.mods) {
                        if (mod.kaputt || mod.wahl === 'weg') continue;
                        f.setzen(0.7, T('Mod „{1}“ …', mod.name));
                        if (!mods()?.mods?.get(mod.id)) vorher.neueMods.push(mod.id);
                        await this._modSpeichern(mod, m);
                        uebernommen.push(mod.name);
                    }
                }
                localStorage.setItem(VORHER, JSON.stringify(vorher));
                return uebernommen;
            } catch (fehler) {
                console.error('[Setup] Übernehmen fehlgeschlagen:', fehler);
                // Halb Übernommenes zurückdrehen
                try { await this._zurueckdrehen(vorher, { neuLaden: false }); } catch { /* bestmöglich */ }
                throw fehler;
            }
        },

        async _modSpeichern(mod, m) {
            const M = mods();
            await M.init();
            const vorher = M.mods.get(mod.id);
            if (vorher) {
                vorher.halt = 'ersetzt';
                await M._stoppen(vorher, 'Wird aktualisiert');
            }
            const paket = {
                id: mod.id, manifest: mod.manifest, dateien: mod.dateien,
                aktiv: mod.wahl === 'an',
                reihenfolge: vorher ? vorher.paket.reihenfolge : M.mods.size,
                quelle: null, modpack: null,
                ausSetup: { name: m.name, von: m.von },
                installiertAm: vorher?.paket.installiertAm || Date.now(),
                aktualisiertAm: Date.now()
            };
            await M._schreiben('pakete', paket);
            const eintrag = M._eintrag(paket);
            M.mods.set(paket.id, eintrag);
            if (paket.aktiv) M._starten(eintrag);
            M._renderAlle?.();
        },

        /** Aussehen von vorher zurückholen. */
        async _zurueckdrehen(vorher, { neuLaden = true } = {}) {
            const N = ns();
            if (!vorher?.einstellungen) return false;
            const jetzt = N.laden();
            Object.keys(jetzt).forEach(k => { if (istAussehen(k) || HINTERGRUND_SCHLUESSEL.includes(k)) delete jetzt[k]; });
            Object.entries(vorher.einstellungen).forEach(([k, v]) => { jetzt[k] = v; });
            if (vorher.studio) jetzt.astrieStudio = vorher.studio;
            N.speichern(jetzt);
            if (vorher.studio && window.Studio) {
                Studio._daten = null;
                for (const id of vorher.neueStudioBilder || []) { try { await Studio.Bilder.entfernen(id); } catch { /* schon weg */ } }
            }
            if (vorher.neuesWallpaper && vorher.neuesWallpaper !== vorher.einstellungen.hintergrundWallpaperId) {
                try { await N.entferneWallpaper(vorher.neuesWallpaper); } catch { /* egal */ }
            }
            // Mods, die erst mit dem Setup kamen, wieder entfernen
            for (const id of vorher.neueMods || []) {
                try { await mods()?.init?.(); await mods()?.entfernen?.(id); } catch { /* schon weg */ }
            }
            if (neuLaden) location.reload();
            return true;
        },

        async rueckgaengig() {
            let vorher = null;
            try { vorher = JSON.parse(localStorage.getItem(VORHER) || 'null'); } catch { vorher = null; }
            if (!vorher) return false;
            localStorage.removeItem(VORHER);
            sessionStorage.removeItem(VORSCHAU);
            return this._zurueckdrehen(vorher);
        },

        _vorschauLeiste(info) {
            const leiste = el('div', 'St-vorschauleiste');
            const text = el('span');
            const zurueck = el('button', '', T('Zurück'));
            const behalten = el('button', 'haupt', T('Behalten'));
            zurueck.type = behalten.type = 'button';
            leiste.append(el('b', '', T('Vorschau „{1}“', info.name)), text, zurueck, behalten);
            document.body.append(leiste);
            requestAnimationFrame(() => leiste.classList.add('Open'));
            const takt = () => {
                const rest = Math.max(0, Math.ceil((info.ende - Date.now()) / 1000));
                text.textContent = T('noch {1} s', rest);
                if (rest <= 0) { window.clearInterval(uhr); this.rueckgaengig(); }
            };
            const uhr = window.setInterval(takt, 250);
            takt();
            zurueck.addEventListener('click', () => { window.clearInterval(uhr); this.rueckgaengig(); });
            behalten.addEventListener('click', () => {
                window.clearInterval(uhr);
                sessionStorage.removeItem(VORSCHAU);
                leiste.classList.remove('Open');
                window.setTimeout(() => leiste.remove(), 250);
                this._melden(T('„{1}“ behalten', info.name), info.mods ? T('Die Mods aus dem Setup waren in der Vorschau nicht dabei – öffne die Datei nochmal, um sie zu übernehmen.') : T('Dein altes Aussehen liegt noch bereit.'));
            });
        },

        _melden(titel, text) {
            window.Benachrichtigungen?.zeigen?.({
                titel, text, typ: 'info', quelle: 'Setup', ton: false,
                aktionen: [{ text: T('Rückgängig'), run: () => this.rueckgaengig() }]
            });
        },

        _start() {
            // Vorschau läuft noch?
            let v = null;
            try { v = JSON.parse(sessionStorage.getItem(VORSCHAU) || 'null'); } catch { v = null; }
            const gesperrt = () => { const g = document.querySelector('.Gretter-ui'); return Boolean(g && !g.classList.contains('fertig') && (g.checkVisibility ? g.checkVisibility() : g.getClientRects().length > 0)); };
            const nachAnmeldung = fn => {
                const versuchen = () => {
                    if (gesperrt()) { window.addEventListener('astrie-session-started', () => window.setTimeout(versuchen, 600), { once: true }); return; }
                    fn();
                };
                window.setTimeout(versuchen, 900);
            };
            if (v?.ende) {
                if (v.ende <= Date.now()) this.rueckgaengig();
                else nachAnmeldung(() => {
                    // Die 60 s zählen erst ab dem Anmelden
                    if (!v.gestartet) { v.ende = Date.now() + VORSCHAU_MS; v.gestartet = true; sessionStorage.setItem(VORSCHAU, JSON.stringify(v)); }
                    this._vorschauLeiste(v);
                });
            }
            // Gerade übernommen?
            let f = null;
            try { f = JSON.parse(sessionStorage.getItem(FERTIG) || 'null'); } catch { f = null; }
            if (f) {
                sessionStorage.removeItem(FERTIG);
                nachAnmeldung(() => this._melden(T('Setup „{1}“ übernommen ✓', f.name), f.mods?.length
                    ? T('Von {1} · Mods: {2} – im Mod Loader kannst du sie jederzeit ausschalten.', f.von, f.mods.join(', '))
                    : T('Von {1} · Gefällt es dir nicht? Ein Klick holt dein altes Aussehen zurück.', f.von)));
            }
            // Link geöffnet?
            if (location.hash.startsWith(LINK_PRAEFIX)) {
                const teil = location.hash.slice(LINK_PRAEFIX.length);
                history.replaceState(null, '', location.pathname + location.search);
                // Erst nach dem Anmelden – nie über dem Sperrbildschirm
                nachAnmeldung(() => this.ausLink(teil));
            }
        }
    };

    const ICONS = {
        haken: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
        pinsel: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A4.6 4.6 0 0 0 21 9.8C21 6 17 3 12 3z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15.5" cy="7.5" r="1"/></svg>',
        bild: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>',
        netz: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
        code: '<svg viewBox="0 0 24 24"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/></svg>',
        schloss: '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
        studio: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="10" rx="2"/><rect x="13" y="3" width="8" height="6" rx="2"/><rect x="13" y="11" width="8" height="10" rx="2"/><rect x="3" y="15" width="8" height="6" rx="2"/></svg>'
    };

    // Für „Zusammen gestalten“ (Zusammen.js): dieselben Prüfungen, dieselbe Liste
    SetupTeilen.intern = {
        AUSSEHEN, HINTERGRUND_SCHLUESSEL, GRUPPE, istAussehen, sauber, einstellungenPruefen, urlPruefen, formatErkennen,
        fingerabdruck, packen, entpacken, b64, unb64, aussehenJetzt, hintergrundJetzt, ICONS, VORHER,
        gruppenText, erlaubnisName, HEIKEL, LINK_PRAEFIX, MAX_QR
    };
    window.SetupTeilen = SetupTeilen;

    // Einstellungen → Allgemein → Daten
    const knoepfeBinden = () => {
        const k = document.querySelector('[data-setup-teilen]');
        if (k && !k.dataset.gebunden) { k.dataset.gebunden = '1'; k.addEventListener('click', () => SetupTeilen.teilen()); }
    };
    knoepfeBinden();
    document.addEventListener('settings-template-ready', knoepfeBinden);

    // Kern-Befehl (Orbit)
    const befehlEinhaengen = () => {
        if (!window.Orbit?._befehle || Orbit._setupBefehl) return;
        Orbit._setupBefehl = true;
        const alt = Orbit._befehle;
        Orbit._befehle = function () {
            return [...alt.call(this), {
                titel: 'Setup teilen', unter: 'Dein Aussehen als Datei, Link oder QR-Code',
                icon: '/Res/Bild/Icon/EInstellungen/description_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
                worte: 'setup teilen aussehen design link qr freunde schicken share theme', los: () => SetupTeilen.teilen()
            }, {
                titel: 'Altes Aussehen zurückholen', unter: 'Macht das letzte übernommene Setup rückgängig',
                icon: '/Res/Bild/Icon/EInstellungen/description_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
                worte: 'setup rückgängig zurück aussehen vorher undo', los: () => SetupTeilen.rueckgaengig()
            }];
        };
    };
    befehlEinhaengen();

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => SetupTeilen._start(), { once: true });
    else SetupTeilen._start();
})();
