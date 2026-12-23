/**
 * Mod-Werkstatt – Bausteine und Übersetzung nach Lua.
 *
 * Ein Projekt ist ein kleiner Graph: Knoten (WENN = Auslöser, UND NUR WENN = Bedingung, DANN = Aktion)
 * und Kanten (von → nach). Aus jedem WENN-Knoten wird eine Lua-Funktion; Kanten zu Bedingungen werden zu
 * `if … then`, Kanten zu Aktionen zu Aufrufen der Mod-API (astrie.effekt.blitz, astrie.widget.zeigen …).
 * Das Ergebnis ist eine ganz normale Lua-Mod (Mod-API 4), siehe JavaScript/Astrie framework/MODDING.md.
 */
(() => {
    'use strict';

    const wahl = (name, werte, std) => ({ name, art: 'wahl', werte, std });
    const text = (name, std, max = 60) => ({ name, art: 'text', std, max });

    const KIAI_STILE = [['beliebig', 'beliebig'], ['wellen', 'Wellen'], ['gerade', 'Gerade'], ['gerade-wellen', 'Gerade Wellen'], ['feuerwerk', 'Feuerwerk'], ['gerade-drehen', 'Drehen'], ['wand', 'Wand'], ['takt', 'Im Takt'], ['spirale', 'Spirale'], ['regen', 'Sternschnuppen']];
    const FARBEN = [['#ffd479', 'Gold'], ['#ffffff', 'Weiß'], ['#e0a0ff', 'Lila'], ['#7ad7e8', 'Türkis'], ['#ff8fc0', 'Rosa'], ['#6fe0b0', 'Mint']];
    const TOENE = [['notification-done', 'Fertig-Ton'], ['notification-default', 'Benachrichtigung'], ['achievement', 'Erfolg-Medaille'], ['menu-open', 'Menü auf'], ['menu-close', 'Menü zu'], ['default-select', 'Klick'], ['notch-tick', 'Tick']];

    // Platzhalter in Texten (Widget, Untertitel)
    const PLATZHALTER = [
        ['{kiai.anzahl}', 'Kiai-Times heute'],
        ['{titel}', 'aktueller Titel'],
        ['{kuenstler}', 'Künstler'],
        ['{erfolg}', 'letzter Erfolg'],
        ['{uhrzeit}', 'Uhrzeit']
    ];

    const BLOECKE = {
        wenn: {
            kiai: {
                name: 'Kiai-Time startet', ereignis: 'kiai',
                felder: { stil: wahl('Stil', KIAI_STILE, 'beliebig') },
                kurz: w => (w.stil === 'beliebig' ? 'bei jedem Stil' : `nur Stil „${wert(KIAI_STILE, w.stil)}“`)
            },
            titel: {
                name: 'Titel wechselt', ereignis: 'titel',
                felder: { art: wahl('nur wenn', [['alle', 'immer'], ['beatmap', 'es eine Beatmap ist'], ['musik', 'es Musik ist']], 'alle') },
                kurz: w => ({ alle: 'bei jedem Titel', beatmap: 'nur bei Beatmaps', musik: 'nur bei Musik' }[w.art])
            },
            erfolg: { name: 'Erfolg freigeschaltet', ereignis: 'erfolg', felder: {}, kurz: () => 'bei jedem Erfolg' },
            uhrzeit: {
                name: 'Uhrzeit ist …', titel: w => `Uhrzeit ist ${w.zeit}`,
                felder: { zeit: { name: 'Uhrzeit', art: 'zeit', std: '22:00' }, tage: wahl('Tage', [['alle', 'täglich'], ['werktags', 'Mo – Fr'], ['wochenende', 'Sa & So']], 'alle') },
                kurz: w => `${w.zeit} Uhr, ${wert(BLOECKE.wenn.uhrzeit.felder.tage.werte, w.tage)}`
            },
            taste: {
                name: 'Taste gedrückt', titel: w => `${w.taste} gedrückt`, ereignis: 'tastenkuerzel',
                felder: { taste: { name: 'Taste', art: 'taste', std: 'Alt+K' } },
                kurz: w => `Tastenkürzel ${w.taste}`
            },
            schuetteln: {
                name: 'Handy geschüttelt', ereignis: 'geschuettelt',
                felder: { staerke: wahl('Wie fest', [['leicht', 'leicht'], ['fest', 'kräftig']], 'leicht') },
                kurz: w => (w.staerke === 'fest' ? 'kräftig schütteln' : 'kurz schütteln')
            }
        },
        und: {
            laut: {
                name: 'Lautstärke über …', titel: w => `Lautstärke über ${w.prozent} %`,
                felder: { prozent: wahl('über', [[20, '20 %'], [40, '40 %'], [50, '50 %'], [60, '60 %'], [80, '80 %']], 50) },
                kurz: w => `Musik lauter als ${w.prozent} %`
            },
            design: {
                name: 'Design ist …', titel: w => `Design ist ${wert(BLOECKE.und.design.felder.design.werte, w.design)}`,
                felder: { design: wahl('Design', [['orbit', 'Orbit'], ['re-ive', 'Re-ive!'], ['handy', 'Handy']], 'orbit') },
                kurz: w => `nur in ${wert(BLOECKE.und.design.felder.design.werte, w.design)}`
            }
        },
        dann: {
            blitz: {
                name: 'Bildschirm blitzt', erlaubnis: 'blitzlicht',
                felder: { farbe: wahl('Farbe', FARBEN, '#ffd479'), staerke: wahl('Stärke', [[20, '20 %'], [40, '40 %'], [60, '60 %'], [80, '80 %'], [100, '100 %']], 40) },
                kurz: w => `${wert(FARBEN, w.farbe)} · ${w.staerke} %`
            },
            widget: {
                name: 'Widget zeigen', titel: w => `Widget „${w.titel}“`, erlaubnis: 'widget',
                felder: { titel: text('Titel', 'Kiai-Zähler', 40), text: text('Text', '{kiai.anzahl} heute', 60) },
                kurz: () => 'auf dem Desktop'
            },
            untertitel: {
                name: 'Untertitel', erlaubnis: 'untertitel',
                felder: { text: text('Text', '♪ {titel}', 120), dauer: wahl('Dauer', [[2, '2 s'], [3, '3 s'], [5, '5 s'], [8, '8 s']], 3) },
                kurz: w => `„${w.text}“`
            },
            ton: {
                name: 'Ton abspielen', erlaubnis: 'audio',
                felder: { ton: wahl('Ton', TOENE, 'notification-done') },
                kurz: w => wert(TOENE, w.ton)
            },
            vibrieren: {
                name: 'Handy vibriert',
                felder: { muster: wahl('Muster', [['kurz', 'kurz'], ['takt', 'kurz, im Takt'], ['lang', 'lang']], 'takt') },
                kurz: w => wert(BLOECKE.dann.vibrieren.felder.muster.werte, w.muster)
            },
            avatar: { name: 'Avatar winkt', erlaubnis: 'avatar', felder: {}, kurz: () => 'dein Live2D-Avatar' }
        }
    };

    const TYP_NAME = { wenn: 'WENN', und: 'UND NUR WENN', dann: 'DANN' };

    function wert(werte, schluessel) {
        const paar = werte.find(([w]) => String(w) === String(schluessel));
        return paar ? paar[1] : String(schluessel ?? '');
    }

    function block(knoten) {
        return BLOECKE[knoten?.typ]?.[knoten?.art] || null;
    }

    function titel(knoten) {
        const b = block(knoten);
        if (!b) return '?';
        return b.titel ? b.titel(knoten.w) : b.name;
    }

    function feldText(knoten, schluessel) {
        const feld = block(knoten)?.felder[schluessel];
        const w = knoten.w[schluessel];
        if (!feld) return '';
        return feld.art === 'wahl' ? wert(feld.werte, w) : String(w ?? '');
    }

    /** Werte eines Knotens prüfen und auffüllen (für gespeicherte oder geteilte Projekte). */
    function werteSaeubern(typ, art, roh = {}) {
        const b = BLOECKE[typ]?.[art];
        const w = {};
        Object.entries(b?.felder || {}).forEach(([k, feld]) => {
            const r = roh?.[k];
            if (feld.art === 'wahl') w[k] = feld.werte.some(([x]) => String(x) === String(r)) ? feld.werte.find(([x]) => String(x) === String(r))[0] : feld.std;
            else if (feld.art === 'zeit') w[k] = /^([01]\d|2[0-3]):[0-5]\d$/.test(r) ? r : feld.std;
            else if (feld.art === 'taste') w[k] = tasteNorm(r) || feld.std;
            else w[k] = typeof r === 'string' ? r.slice(0, feld.max) : feld.std;
        });
        return w;
    }

    /** „alt+k“ → „Alt+K“ (gleiche Regeln wie astrie.tastenkuerzel im Mod-Kern) */
    function tasteNorm(roh) {
        const teile = String(roh || '').split('+').map(t => t.trim().toLowerCase()).filter(Boolean);
        const taste = teile.pop();
        if (!taste || !/^[a-z0-9]$/.test(taste)) return null;
        const mods = new Set(teile.map(t => ({ ctrl: 'strg', control: 'strg', shift: 'umschalt' }[t] || t)));
        if (!mods.has('alt') || [...mods].some(t => !['strg', 'alt', 'umschalt'].includes(t))) return null;
        return [mods.has('strg') && 'Strg', 'Alt', mods.has('umschalt') && 'Umschalt', taste.toUpperCase()].filter(Boolean).join('+');
    }

    /** Welche Erlaubnisse braucht das Projekt? (nur von Aktionen, die an einem Auslöser hängen) */
    function erlaubnisse(p) {
        const set = new Set();
        erreichbar(p).forEach(k => { const e = block(k)?.erlaubnis; if (e) set.add(e); });
        return [...set];
    }

    /** Alle Knoten, die von einem WENN aus erreichbar sind (+ die WENN selbst). */
    function erreichbar(p) {
        const nach = nachfolgerKarte(p);
        const gesehen = new Set();
        const gehen = id => {
            if (gesehen.has(id)) return;
            gesehen.add(id);
            (nach.get(id) || []).forEach(gehen);
        };
        p.knoten.filter(k => k.typ === 'wenn').forEach(k => gehen(k.id));
        return p.knoten.filter(k => gesehen.has(k.id));
    }

    function nachfolgerKarte(p) {
        const karte = new Map();
        p.kanten.forEach(([von, nach]) => {
            if (!karte.has(von)) karte.set(von, []);
            karte.get(von).push(nach);
        });
        // Von oben nach unten – so laufen Aktionen in der Reihenfolge, die man sieht
        const pos = new Map(p.knoten.map(k => [k.id, k.y * 10000 + k.x]));
        karte.forEach(liste => liste.sort((a, b) => (pos.get(a) ?? 0) - (pos.get(b) ?? 0)));
        return karte;
    }

    /** Kurzbeschreibung für mod.json: „Wenn Kiai-Time startet: Bildschirm blitzt, Widget „Kiai-Zähler“. …“ */
    function beschreibung(p) {
        const nach = nachfolgerKarte(p);
        const saetze = p.knoten.filter(k => k.typ === 'wenn').map(w => {
            const aktionen = [];
            const gesehen = new Set();
            const gehen = id => {
                if (gesehen.has(id)) return;
                gesehen.add(id);
                const k = p.knoten.find(x => x.id === id);
                if (k?.typ === 'dann') aktionen.push(titel(k));
                (nach.get(id) || []).forEach(gehen);
            };
            (nach.get(w.id) || []).forEach(gehen);
            return aktionen.length ? `Wenn ${titel(w)}: ${aktionen.join(', ')}.` : '';
        }).filter(Boolean);
        return `${saetze.join(' ')} Gebaut mit der Mod-Werkstatt.`.trim().slice(0, 300);
    }

    // ------------------------------------------------------------------ Lua

    const lua = s => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '')}"`;

    function alphaHex(prozent) {
        return Math.round(Math.max(0.1, Math.min(1, prozent / 100)) * 255).toString(16).padStart(2, '0');
    }

    /**
     * Erzeugt main.lua. `test` = Zusatz für das Ausprobieren aus der Werkstatt (Ereignis „werkstatt“
     * löst einen Auslöser direkt aus, auch Uhrzeit, Tastenkürzel und Schütteln).
     */
    function luaCode(p, { test = false } = {}) {
        const nach = nachfolgerKarte(p);
        const knoten = new Map(p.knoten.map(k => [k.id, k]));
        const wenns = p.knoten.filter(k => k.typ === 'wenn');
        const nr = new Map(wenns.map((k, i) => [k.id, i + 1]));
        const alleTexte = p.knoten.filter(k => k.typ === 'dann').map(k => `${k.w.text || ''} ${k.w.titel || ''}`).join(' ');
        const brauchtKiaiZahl = alleTexte.includes('{kiai.anzahl}');
        const brauchtTitel = /\{(titel|kuenstler)\}/.test(alleTexte);
        const brauchtErfolg = alleTexte.includes('{erfolg}');
        const z = [];
        const zeile = (tiefe, s) => z.push('  '.repeat(tiefe) + s);

        z.push(`-- ${p.name} – gebaut mit der Mod-Werkstatt von AstrieOS.`);
        z.push('-- Jeder WENN-Block wird zu einer Funktion „regel_N“, Bedingungen zu if, Aktionen zu Aufrufen von astrie.*.');
        z.push('');
        z.push('local werte = { titel = "", kuenstler = "", erfolg = "" }');
        z.push('');
        z.push('local function versuch(f, ...)');
        z.push('  local ok, fehler = pcall(f, ...)');
        z.push('  if not ok then astrie.warn(fehler) end');
        z.push('end');
        z.push('');
        z.push('local function info() return astrie.system.info() end');
        z.push('');
        z.push('-- Zähler pro Tag: { tag = "2026-12-07", n = 3 }');
        z.push('local function zahl(name)');
        z.push('  local d = astrie.speicher.lesen(name)');
        z.push('  if type(d) == "table" and d.tag == info().datum then return d.n or 0 end');
        z.push('  return 0');
        z.push('end');
        z.push('local function hoch(name)');
        z.push('  local n = zahl(name) + 1');
        z.push('  astrie.speicher.schreiben(name, { tag = info().datum, n = n })');
        z.push('  return n');
        z.push('end');
        z.push('');
        z.push('-- Platzhalter wie {titel}. Werte vorher holen: in gsub darf kein astrie-Aufruf warten.');
        z.push('local function fuellen(text)');
        z.push('  local w = { titel = werte.titel, kuenstler = werte.kuenstler, erfolg = werte.erfolg }');
        z.push('  if text:find("{kiai.anzahl}", 1, true) then w["kiai.anzahl"] = zahl("kiai") end');
        z.push('  if text:find("{uhrzeit}", 1, true) then w.uhrzeit = info().uhrzeit end');
        z.push('  return (text:gsub("{([%w%.]+)}", function(k)');
        z.push('    if w[k] ~= nil then return tostring(w[k]) end');
        z.push('    return "{" .. k .. "}"');
        z.push('  end))');
        z.push('end');

        const genutzt = new Set(erreichbar(p).map(k => k.art));
        if (genutzt.has('widget')) {
            z.push('');
            z.push('local function widget(schluessel, titel, text)');
            z.push('  local t = fuellen(text)');
            z.push('  local zahl_teil, rest = t:match("^(%-?[%d%.,]+)%s*(.*)$")');
            z.push('  if zahl_teil and #zahl_teil <= 16 then');
            z.push('    versuch(astrie.widget.zeigen, { titel = fuellen(titel), zahl = zahl_teil, einheit = rest }, schluessel)');
            z.push('  else');
            z.push('    versuch(astrie.widget.zeigen, { titel = fuellen(titel), untertitel = t }, schluessel)');
            z.push('  end');
            z.push('end');
        }
        if (genutzt.has('avatar')) {
            z.push('');
            z.push('-- Winken: eine passende Bewegung des Modells, sonst den Kopf kurz neigen');
            z.push('local function winken()');
            z.push('  local a = astrie.avatar.info()');
            z.push('  if not a.geladen then astrie.avatar.laden(); a = astrie.avatar.info() end');
            z.push('  astrie.avatar.zeigen(true)');
            z.push('  for _, gruppe in ipairs({ "Wave", "wave", "TapBody", "Tap", "tap_body", "Flick", "Shake" }) do');
            z.push('    if a.bewegungen and a.bewegungen[gruppe] then astrie.avatar.bewegung(gruppe); return end');
            z.push('  end');
            z.push('  astrie.avatar.parameter({ ParamAngleZ = 18, ParamBodyAngleZ = 8 }, 450)');
            z.push('end');
        }

        const aktion = (tiefe, k) => {
            const w = k.w;
            if (k.art === 'blitz') zeile(tiefe, `versuch(astrie.effekt.blitz, ${lua(w.farbe + alphaHex(w.staerke))}, ${200 + Math.round(w.staerke * 3)})`);
            else if (k.art === 'widget') zeile(tiefe, `widget(${lua(k.id)}, ${lua(w.titel)}, ${lua(w.text)})`);
            else if (k.art === 'untertitel') zeile(tiefe, `versuch(astrie.untertitel.zeigen, fuellen(${lua(w.text)}), ${w.dauer * 1000})`);
            else if (k.art === 'ton') zeile(tiefe, `versuch(astrie.audio.abspielen, ${lua(w.ton)})`);
            else if (k.art === 'vibrieren') zeile(tiefe, `versuch(astrie.geraet.vibrieren, ${{ kurz: '80', takt: '{ 60, 90, 60, 90, 60 }', lang: '400' }[w.muster]})`);
            else if (k.art === 'avatar') zeile(tiefe, 'versuch(winken)');
        };
        const bedingung = k => {
            if (k.art === 'laut') return `(info().lautstaerke or 0) > ${Number(k.w.prozent)}`;
            if (k.art === 'design') return k.w.design === 'handy' ? 'info().touch' : `(not info().touch and info().desktop == ${lua(k.w.design)})`;
            return 'true';
        };
        // Knoten und alles dahinter (Kreise werden nur einmal betreten)
        const folge = (tiefe, id, pfad) => {
            (nach.get(id) || []).forEach(zielId => {
                if (pfad.has(zielId)) return;
                const k = knoten.get(zielId);
                if (!k || k.typ === 'wenn') return;
                const weiter = new Set(pfad).add(zielId);
                zeile(tiefe, `-- ${TYP_NAME[k.typ]}: ${titel(k)}`);
                if (k.typ === 'und') {
                    zeile(tiefe, `if ${bedingung(k)} then`);
                    folge(tiefe + 1, zielId, weiter);
                    zeile(tiefe, 'end');
                } else {
                    aktion(tiefe, k);
                    folge(tiefe, zielId, weiter);
                }
            });
        };

        wenns.forEach(w => {
            z.push('');
            z.push(`-- WENN ${titel(w)}`);
            z.push(`local function regel_${nr.get(w.id)}()`);
            const vorher = z.length;
            folge(1, w.id, new Set([w.id]));
            if (z.length === vorher) zeile(1, '-- (noch keine Aktion angeschlossen)');
            z.push('end');
        });

        // Ereignisse – ein astrie.on pro Ereignis, auch wenn mehrere Blöcke darauf hören
        const nachArt = art => wenns.filter(w => w.art === art);
        const kiai = nachArt('kiai');
        if (kiai.length || brauchtKiaiZahl) {
            z.push('');
            z.push('astrie.on("kiai", function(d)');
            z.push('  if d.type ~= "start" then return end');
            if (brauchtKiaiZahl) z.push('  hoch("kiai")');
            kiai.forEach(w => {
                if (w.w.stil === 'beliebig') zeile(1, `regel_${nr.get(w.id)}()`);
                else zeile(1, `if d.style == ${lua(w.w.stil)} then regel_${nr.get(w.id)}() end`);
            });
            z.push('end)');
        }
        const titelW = nachArt('titel');
        if (titelW.length || brauchtTitel) {
            z.push('');
            z.push('astrie.on("titel", function(d)');
            z.push('  werte.titel = d.titel or ""');
            z.push('  werte.kuenstler = d.kuenstler or ""');
            titelW.forEach(w => {
                const r = `regel_${nr.get(w.id)}()`;
                if (w.w.art === 'beatmap') zeile(1, `if d.beatmap then ${r} end`);
                else if (w.w.art === 'musik') zeile(1, `if not d.beatmap then ${r} end`);
                else zeile(1, r);
            });
            z.push('end)');
        }
        const erfolg = nachArt('erfolg');
        if (erfolg.length || brauchtErfolg) {
            z.push('');
            z.push('astrie.on("erfolg", function(d)');
            z.push('  werte.erfolg = d.name or ""');
            erfolg.forEach(w => zeile(1, `regel_${nr.get(w.id)}()`));
            z.push('end)');
        }
        const schuetteln = nachArt('schuetteln');
        if (schuetteln.length) {
            z.push('');
            z.push('astrie.on("geschuettelt", function(d)');
            schuetteln.forEach(w => {
                const r = `regel_${nr.get(w.id)}()`;
                zeile(1, w.w.staerke === 'fest' ? `if (d.staerke or 0) >= 32 then ${r} end` : r);
            });
            z.push('end)');
        }
        const tasten = nachArt('taste');
        if (tasten.length) {
            z.push('');
            z.push('astrie.on("tastenkuerzel", function(d)');
            tasten.forEach(w => zeile(1, `if d.kombi == ${lua(w.w.taste)} then regel_${nr.get(w.id)}() end`));
            z.push('end)');
        }
        const uhr = nachArt('uhrzeit');
        z.push('');
        z.push('astrie.on("start", function()');
        [...new Set(tasten.map(w => w.w.taste))].forEach(t => zeile(1, `versuch(astrie.tastenkuerzel, ${lua(t)})`));
        if (uhr.length) {
            zeile(1, 'local zuletzt = {}');
            zeile(1, 'astrie.alle(15000, function()');
            zeile(2, 'local i = info()');
            zeile(2, 'local werktag = i.wochentag >= 1 and i.wochentag <= 5');
            uhr.forEach(w => {
                const n = nr.get(w.id);
                const tag = { alle: '', werktags: ' and werktag', wochenende: ' and not werktag' }[w.w.tage];
                zeile(2, `if i.uhrzeit == ${lua(w.w.zeit)}${tag} and zuletzt[${n}] ~= i.datum then`);
                zeile(3, `zuletzt[${n}] = i.datum`);
                zeile(3, `regel_${n}()`);
                zeile(2, 'end');
            });
            zeile(1, 'end)');
        }
        if (!tasten.length && !uhr.length) zeile(1, `astrie.log(${lua(`${p.name} läuft.`)})`);
        z.push('end)');

        if (test) {
            z.push('');
            z.push('-- Nur beim Testen in der Werkstatt: Auslöser auf Knopfdruck');
            z.push('local regeln = {');
            wenns.forEach(w => zeile(1, `[${lua(w.id)}] = regel_${nr.get(w.id)},`));
            z.push('}');
            z.push('astrie.on("werkstatt", function(d)');
            z.push('  local r = regeln[d.knoten]');
            z.push('  if r then r() end');
            z.push('end)');
        }
        return z.join('\n') + '\n';
    }

    // ------------------------------------------------------------------ ZIP (ohne Kompression)

    const CRC = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
            t[n] = c >>> 0;
        }
        return t;
    })();
    const crc32 = bytes => {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    };

    /** { 'mod.json': text, … } → Blob (ZIP, gespeichert) */
    function zip(dateien) {
        const enc = new TextEncoder();
        const teile = [];
        const zentral = [];
        let offset = 0;
        Object.entries(dateien).forEach(([name, inhalt]) => {
            const n = enc.encode(name);
            const d = typeof inhalt === 'string' ? enc.encode(inhalt) : inhalt;
            const crc = crc32(d);
            const kopf = new DataView(new ArrayBuffer(30));
            kopf.setUint32(0, 0x04034b50, true);
            kopf.setUint16(4, 20, true);
            kopf.setUint16(6, 0x0800, true); // UTF-8-Namen
            kopf.setUint16(12, 0x21, true);  // 1980-01-01
            kopf.setUint32(14, crc, true);
            kopf.setUint32(18, d.length, true);
            kopf.setUint32(22, d.length, true);
            kopf.setUint16(26, n.length, true);
            teile.push(kopf.buffer, n, d);
            const z = new DataView(new ArrayBuffer(46));
            z.setUint32(0, 0x02014b50, true);
            z.setUint16(4, 20, true);
            z.setUint16(6, 20, true);
            z.setUint16(8, 0x0800, true);
            z.setUint16(14, 0x21, true);
            z.setUint32(16, crc, true);
            z.setUint32(20, d.length, true);
            z.setUint32(24, d.length, true);
            z.setUint16(28, n.length, true);
            z.setUint32(42, offset, true);
            zentral.push(z.buffer, n);
            offset += 30 + n.length + d.length;
        });
        const groesse = zentral.reduce((s, b) => s + b.byteLength, 0);
        const ende = new DataView(new ArrayBuffer(22));
        ende.setUint32(0, 0x06054b50, true);
        ende.setUint16(8, Object.keys(dateien).length, true);
        ende.setUint16(10, Object.keys(dateien).length, true);
        ende.setUint32(12, groesse, true);
        ende.setUint32(16, offset, true);
        return new Blob([...teile, ...zentral, ende.buffer], { type: 'application/zip' });
    }

    window.ModwerkstattBloecke = { BLOECKE, TYP_NAME, PLATZHALTER, KIAI_STILE, block, titel, feldText, wert, werteSaeubern, tasteNorm, erlaubnisse, erreichbar, nachfolgerKarte, beschreibung, luaCode, zip };
})();
