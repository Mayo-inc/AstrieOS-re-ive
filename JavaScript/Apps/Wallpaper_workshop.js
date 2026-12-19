/* AstrieOS – Astrie Wallpaper: Workshop-Link im Import-Fenster (Wallpaper_import.js).
 *
 *   WallpaperWorkshop.nummer(text)   Link oder Nummer → '1693556377' oder ''
 *   WallpaperWorkshop.holen(nr)      → { nr, titel, art, groesse, bild, … }, wirft mit lesbarer Meldung
 *   WallpaperWorkshop.ansicht(h)     Feld, Karte, „Mehr Details“ und Schritte für das Import-Fenster
 *
 * Steam gibt Wallpaper nur an sein eigenes Programm heraus. Wir zeigen also, was es ist, ob es läuft und welcher Ordner dazugehört.
 * Die Dateien kommen weiter vom PC. Steam beantwortet die Frage nur per POST und ohne CORS, darum geht sie über /__workshop
 * (netlify.toml und Werkzeuge/Server/astrie_server.py). Geschickt wird nur die Nummer.
 *
 * Alles von Steam ist fremde Eingabe: gekürzt und nur als Text angezeigt, das Bild nur von Steams Bild-Servern. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const APP = 431960;                     // Wallpaper Engine
    const ARTEN = { scene: 'scene', web: 'web', video: 'video', application: 'application' };
    const ART_NAME = { video: 'Video', web: 'Web', scene: 'Szene', application: 'Anwendung' };
    const ALTER = { everyone: 'Für alle', questionable: 'Eingeschränkt', mature: 'Nur für Erwachsene' };
    const ORDNER = { Windows: 'C:\\Program Files (x86)\\Steam\\steamapps\\workshop\\content\\431960\\', Linux: '~/.local/share/Steam/steamapps/workshop/content/431960/' };
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const sauber = (wert, max) => typeof wert === 'string' ? wert.replace(/[\u0000-\u0009\u000b-\u001f\u007f‪-‮⁦-⁩]/g, ' ').trim().slice(0, max) : '';

    function nummer(text) {
        const t = String(text || '').trim();
        if (/^\d{6,20}$/.test(t)) return t;
        let u;
        try { u = new URL(/^[a-z]+:/i.test(t) ? t : `https://${t}`); } catch { return ''; }
        if (u.protocol === 'steam:') return /CommunityFilePage\/(\d{6,20})/.exec(t)?.[1] || '';
        const id = u.searchParams.get('id') || '';
        return /(^|\.)steamcommunity\.com$/.test(u.hostname) && /filedetails/.test(u.pathname) && /^\d{6,20}$/.test(id) ? id : '';
    }

    /** Steams Textauszeichnung ([b], [url=…]) entfernen */
    const ohneAuszeichnung = t => t.replace(/\[img\][\s\S]*?\[\/img\]/gi, '').replace(/\[\*\]/g, '• ').replace(/\[\/?[a-z0-9]+(=[^\]]*)?\]/gi, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();

    async function holen(nr) {
        const nichtDa = () => Object.assign(new Error(T('Steam antwortet gerade nicht. Mit dem Ordner geht es trotzdem.')), { weiter: true });
        let d;
        try {
            const antwort = await fetch('/__workshop', { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', body: new URLSearchParams({ itemcount: '1', 'publishedfileids[0]': nr }), signal: AbortSignal.timeout?.(12000) });
            if (!antwort.ok) throw new Error(String(antwort.status));
            d = (await antwort.json()).response.publishedfiledetails[0];
            if (!d || typeof d !== 'object') throw new Error('leer');
        } catch (fehler) { console.warn('[Wallpaper_workshop]', fehler); throw nichtDa(); }
        if (d.result !== 1) throw new Error(T('Dieses Wallpaper gibt es nicht mehr, oder es ist privat.'));
        if (Number(d.consumer_app_id) !== APP) throw new Error(T('Das ist kein Wallpaper aus Wallpaper Engine.'));
        const tags = (Array.isArray(d.tags) ? d.tags : []).map(t => sauber(t?.tag, 40)).filter(Boolean).slice(0, 40), klein = tags.map(t => t.toLowerCase());
        const hat = t => klein.includes(t), zahl = w => Number.isFinite(Number(w)) ? Number(w) : 0;
        let bild = '';
        try { const u = new URL(d.preview_url); if (u.protocol === 'https:' && /(^|\.)(steamusercontent\.com|steamstatic\.com|akamaihd\.net)$/.test(u.hostname)) bild = u.href; } catch { /* kein Bild */ }
        const fest = /^(wallpaper|approved|customizable|audio responsive|media integration|user shortcut|dynamic resolution|scene|web|video|application|everyone|questionable|mature|preset|asset|\d+ x \d+.*)$/i;
        return {
            nr, bild, titel: sauber(d.title, 120) || nr, art: ARTEN[Object.keys(ARTEN).find(hat)] || '', groesse: zahl(d.file_size),
            musik: hat('audio responsive'), medien: hat('media integration'), alter: Object.keys(ALTER).find(hat) || '', aufloesung: tags.find(t => /^\d+ x \d+/.test(t)) || (hat('dynamic resolution') ? T('Passt sich an') : ''),
            abos: zahl(d.subscriptions), favoriten: zahl(d.favorited), erstellt: zahl(d.time_created), geaendert: zahl(d.time_updated),
            themen: tags.filter(t => !fest.test(t)), text: ohneAuszeichnung(sauber(d.description, 8000)).slice(0, 1500)
        };
    }

    /** [Name, 'ja' | 'teils' | 'nein', Erklärung] je Art. Nach dem Ordner kommt dazu, was wir wirklich gefunden haben. */
    function wasLaeuft(w) {
        const musik = w.musik ? [['Reaktion auf Musik', 'ja', T('Musik aus AstrieOS, nicht aus anderen Programmen')]] : [];
        const titel = w.medien ? [['Liedtitel und Cover', w.art === 'web' ? 'ja' : 'teils', '']] : [];
        if (w.art === 'video') return [['Video und Ton', 'ja', ''], ['Videos in H.265', 'teils', T('Das hängt von deinem Browser ab')]];
        if (w.art === 'web') return [['Animation und Maus', 'ja', ''], ['Regler des Wallpapers', 'ja', ''], ...musik, ...titel, ['Bibliotheken aus dem Internet', 'teils', T('Von bekannten Anbietern, einmal beim Import')], ['Live-Daten wie Wetter', 'nein', T('Das Wallpaper bekommt kein Internet')]];
        if (w.art === 'scene') return [['Bilder und Partikel', 'ja', ''], ['Texte, Uhr und Datum', 'ja', ''], ['Videos und Töne', 'ja', ''], ...musik, ...titel, ['Effekte', 'teils', T('Die häufigsten gehen')], ['Skripte', 'ja', T('Abgeschottet: kein Internet, keine Daten aus AstrieOS')], ['Bewegliche Figuren mit Knochen', 'ja', ''], ['3D-Modelle, Licht und Kamera', 'teils', T('Modelle mit eigenen Shadern fehlen noch')]];
        return [];
    }

    /** h: { mb(bytes), knopf(text, art, fn), ablage, waehlen, zipWaehlen() , geaendert() } → { feld, unten, eintraege(liste), link(text), aktiv() } */
    function ansicht(h) {
        let w = null, nr = '', lauf = 0, treffer = null, offen = false;
        let system = /Win/i.test(navigator.userAgent) ? 'Windows' : /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent) ? 'Linux' : 'Windows';
        const handy = () => Boolean(window.Touch?.aktiv);

        const feld = el('form', 'Ws-feld'), eingabe = el('input'), name = el('label', '', T('Link aus dem Steam Workshop')), los = h.knopf(T('Nachsehen'), 'haupt', () => {});
        eingabe.type = 'text';
        eingabe.inputMode = 'url';
        eingabe.id = name.htmlFor = 'Ws-link';
        eingabe.autocomplete = 'off';
        eingabe.spellcheck = false;
        eingabe.placeholder = 'https://steamcommunity.com/sharedfiles/filedetails/?id=…';
        los.type = 'submit';
        feld.append(name, eingabe, los);
        const meldung = el('p', 'Ws-meldung'), oben = el('div', 'Ws-oben'), unten = el('div', 'Ws-unten'), oder = el('p', 'Ws-oder', T('oder direkt vom PC'));
        meldung.setAttribute('role', 'status');
        oben.append(feld, meldung, unten, oder);

        const suchen = async text => {
            const id = nummer(text), meiner = ++lauf;
            if (!String(text).trim()) { w = null; nr = ''; meldung.textContent = ''; zeichnen(); return; }
            if (!id) { w = null; nr = ''; meldung.textContent = T('Das ist kein Workshop-Link. Er sieht so aus: {1}', 'steamcommunity.com/sharedfiles/filedetails/?id=…'); zeichnen(); return; }
            if (id === nr && w) return;
            meldung.textContent = T('Wird nachgesehen …');
            los.disabled = true;
            let neu = null, fehler = null;
            try { neu = await holen(id); } catch (f) { fehler = f; }
            if (meiner !== lauf) return;
            los.disabled = false;
            meldung.textContent = fehler?.message || '';
            // Ist nur Steam nicht erreichbar, helfen Nummer und Ordner trotzdem weiter.
            w = neu;
            nr = neu || fehler?.weiter ? id : '';
            offen = false;
            zeichnen();
        };
        feld.addEventListener('submit', e => { e.preventDefault(); suchen(eingabe.value); });
        eingabe.addEventListener('paste', () => window.setTimeout(() => nummer(eingabe.value) && suchen(eingabe.value)));
        eingabe.addEventListener('input', () => { if (!eingabe.value.trim()) suchen(''); });

        const datum = s => s ? new Date(s * 1000).toLocaleDateString(window.Sprache?.locale || undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
        const anzahl = n => n ? n.toLocaleString(window.Sprache?.locale || undefined) : '';

        function details() {
            const box = el('div', 'Ws-details');
            box.id = 'Ws-details';
            const zeilen = wasLaeuft(w);
            if (zeilen.length) {
                const ul = el('ul', 'Ws-laeuft');
                for (const [was, wie, info] of zeilen) {
                    const li = el('li', wie), text = el('span', '', T(was));
                    if (info) text.append(el('small', '', info));
                    li.append(text, el('em', '', T({ ja: 'Geht', teils: 'Teilweise', nein: 'Geht nicht' }[wie])));
                    ul.append(li);
                }
                box.append(el('h3', '', T('Was läuft')), ul);
                const u = treffer?.urteil;
                if (u) {
                    box.append(el('h3', '', T('In diesem Wallpaper')), el('p', '', T('Bilder: {1}, Partikel-Effekte: {2}', u.bilder, u.partikel)));
                    box.append(el('p', u.fehlt.length ? 'fehlt' : 'alles', u.fehlt.length ? T('Das fehlt noch: {1}', u.fehlt.map(x => T(x)).join(', ')) : T('Hier fehlt nichts.')));
                } else if (w.art === 'scene') box.append(el('p', 'leise', T('Mit dem Ordner sagen wir dir genau, was davon in diesem Wallpaper steckt.')));
            }
            const dl = el('dl');
            for (const [k, v, fremd] of [['Auflösung', w.aufloesung], ['Altersfreigabe', w.alter && T(ALTER[w.alter])], ['Abonnenten', anzahl(w.abos)], ['Favoriten', anzahl(w.favoriten)], ['Veröffentlicht', datum(w.erstellt)], ['Aktualisiert', w.geaendert !== w.erstellt && datum(w.geaendert)], ['Themen', w.themen.join(', '), true]]) {
                if (!v) continue;
                const dd = el('dd', '', v);
                if (fremd) dd.translate = false;
                dl.append(el('dt', '', T(k)), dd);
            }
            box.append(el('h3', '', T('Über dieses Wallpaper')), dl);
            if (w.text) { const p = el('p', 'Ws-text', w.text); p.translate = false; box.append(el('h3', '', T('Beschreibung')), p); }
            return box;
        }

        function karte() {
            const k = el('div', 'Ws-karte'), bild = el('span', 'Ws-bild'), info = el('div', 'Ws-info'), titel = el('b', '', w.titel);
            titel.translate = false;
            if (w.bild) {
                const img = el('img');
                img.alt = '';
                img.referrerPolicy = 'no-referrer';
                img.onerror = () => img.remove();
                img.src = w.bild;
                bild.append(img);
                if (w.alter === 'mature') {
                    const zeigen = h.knopf(T('Bild zeigen'), 'klein', () => { bild.classList.remove('verdeckt'); zeigen.remove(); });
                    bild.classList.add('verdeckt');
                    bild.append(zeigen);
                }
            }
            const nie = w.art === 'application';
            const lage = treffer?.status === 'bereit' ? ['ja', T('Läuft in AstrieOS')] : treffer?.status === 'standbild' ? ['teils', T('Nur Standbild')] : treffer ? ['nein', T('Geht nicht')] : nie ? ['nein', T('Läuft nicht in AstrieOS')] : w.art !== 'video' ? ['teils', T('Läuft wahrscheinlich. Ganz sicher wissen wir es mit dem Ordner.')] : ['ja', T('Läuft in AstrieOS')];
            const mehr = h.knopf(T(offen ? 'Weniger Details' : 'Mehr Details'), 'klein', () => { offen = !offen; zeichnen(); unten.querySelector('.Ws-mehr')?.focus({ preventScroll: true }); });
            mehr.classList.add('Ws-mehr');
            mehr.setAttribute('aria-expanded', String(offen));
            info.append(titel, el('span', '', [w.art && T(ART_NAME[w.art]), w.groesse && h.mb(w.groesse), w.musik && T('reagiert auf Musik')].filter(Boolean).join(' · ')), el('span', `Ws-lage ${lage[0]}`, lage[1]), mehr);
            k.append(bild, info);
            return k;
        }

        function schritte() {
            const steam = el('a', 'Sg-knopf Ws-steam', T('Auf Steam öffnen'));
            steam.href = `https://steamcommunity.com/sharedfiles/filedetails/?id=${nr}`;
            steam.target = '_blank';
            steam.rel = 'noopener noreferrer';
            if (handy()) {
                const box = el('div', 'Ws-handy');
                box.append(el('p', '', T('Die Dateien liegen auf deinem PC. Packe dort den Ordner {1} als ZIP, schick sie auf dein Handy und wähle sie hier aus.', nr)), h.knopf(T('ZIP auswählen'), 'haupt', h.zipWaehlen), steam);
                return box;
            }
            const ol = el('ol', 'Ws-schritte');
            const eins = el('li'), text = el('div');
            text.append(el('b', '', T('In Steam abonnieren')), el('span', '', T('Steam lädt das Wallpaper auf deinen PC.')));
            eins.append(text, steam);
            const zwei = el('li'), box = el('div'), kopf = el('div', 'Ws-kopf'), pfad = el('div', 'Ws-pfad'), code = el('code');
            kopf.append(el('b', '', T('Diesen Ordner öffnen')));
            const pfadZeigen = () => code.replaceChildren(ORDNER[system], el('b', '', nr));
            for (const s of Object.keys(ORDNER)) {
                const k = h.knopf(s, 'klein', () => { system = s; pfadZeigen(); for (const x of kopf.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === k)); });
                k.setAttribute('aria-pressed', String(s === system));
                kopf.append(k);
            }
            pfadZeigen();
            const kopieren = h.knopf(T('Kopieren'), 'klein', async () => {
                try { await navigator.clipboard.writeText(ORDNER[system] + nr); kopieren.textContent = T('Kopiert'); window.setTimeout(() => { kopieren.textContent = T('Kopieren'); }, 1800); }
                catch { const r = document.createRange(); r.selectNodeContents(code); getSelection().removeAllRanges(); getSelection().addRange(r); }      // ohne HTTPS: wenigstens markieren
            });
            pfad.append(code, kopieren);
            box.append(kopf, pfad);
            zwei.append(box);
            const drei = el('li');
            drei.append(h.ablage);
            ol.append(eins, zwei, drei);
            return ol;
        }

        const ablageText = [...h.ablage.children].map(x => x.textContent);
        function zeichnen() {
            const nie = w?.art === 'application', fertig = Boolean(treffer), steps = Boolean(nr) && !nie && !fertig;
            if (steps && !handy()) {
                h.ablage.children[0].textContent = T('Ordner {1} hierher ziehen', nr);
                h.ablage.children[1].textContent = T('oder klicken und auswählen');
            } else {
                [...h.ablage.children].forEach((x, i) => { x.textContent = ablageText[i]; });
                h.waehlen.before(h.ablage);
            }
            unten.replaceChildren(...[w && karte(), w && offen && details(), steps && schritte()].filter(Boolean));
            if (nie) unten.append(el('p', 'Ws-nie', T('Es ist ein Windows-Programm, und die kann ein Browser nicht starten. Du sparst dir das Abonnieren.')));
            if (fertig) {
                const gut = el('p', 'Ws-passt');
                gut.append(el('b', '', T('Das ist der richtige Ordner')), el('span', '', treffer.grund));
                unten.firstElementChild.after(gut);
            }
            h.ablage.hidden = Boolean(nr) && (nie || fertig || handy());
            h.waehlen.hidden = oder.hidden = Boolean(nr);
            h.geaendert();
        }

        return {
            element: oben, hilfeNoetig: () => !nr,
            /** Geprüfte Ordner aus dem Import. true = genau das gesuchte Wallpaper, es steht schon in der Karte. */
            eintraege(liste) {
                const passt = nr ? liste.find(x => x.workshop === nr) : null, anderer = Boolean(nr && liste.length && !passt);
                treffer = w && passt || null;
                meldung.textContent = anderer ? T('Das ist ein anderer Ordner. Gesucht ist {1}.', nr) : '';
                if (nr) zeichnen();
                return Boolean(treffer && liste.length === 1);
            },
            link(text) { if (!nummer(text)) return false; eingabe.value = String(text).trim(); suchen(text); return true; },
            summe: () => nr && !treffer && w?.art !== 'application' ? T('Noch fehlt der Ordner') : ''
        };
    }

    window.WallpaperWorkshop = { nummer, holen, ansicht };
})();
