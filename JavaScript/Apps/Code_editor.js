/* Astrie Code – der Editor selbst (eine Datei). Benutzt von Code.js.
 *
 * Technik: ein durchsichtiges <textarea> liegt genau über einem eingefärbten <pre>. Tippen, Markieren, Rückgängig,
 * IME und Einfügen macht der Browser; gezeichnet wird das <pre>. Kein Zeilenumbruch (wie in JetBrains-IDEs),
 * dadurch passen Inlay-Hinweise ans Zeilenende, ohne den Text zu verschieben.
 *
 * Kann: Farben für Lua, JavaScript, Java, C#, C++, JSON und Markdown · Zeilennummern · aktuelle Zeile · Wellenlinien für
 * Fehler/Warnungen · Inlay-Hinweise · Einrücken (Tab/Umschalt+Tab, Enter rückt passend ein) · Klammern schließen ·
 * Strg+/ kommentiert · Strg+D verdoppelt die Zeile · Vorschläge (automatisch oder Strg+Leertaste).
 * Änderungen laufen über execCommand('insertText'), damit Strg+Z auch für Einrücken & Co. gilt. */
(() => {
    'use strict';

    const esc = text => text.replace(/[&<>]/g, z => (z === '&' ? '&amp;' : z === '<' ? '&lt;' : '&gt;'));
    const set = text => new Set(text.split(/\s+/).filter(Boolean));
    const T = text => window.Sprache?.t?.(text) ?? text;
    const MAX_FARBE = 400_000; // größere Dateien bleiben einfarbig

    // ------------------------------------------------------------------ Sprachen

    const STR_D = String.raw`"(?:\\[\s\S]|[^"\\\n])*"?`;
    const STR_S = String.raw`'(?:\\[\s\S]|[^'\\\n])*'?`;
    const KOM_C = String.raw`\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)`;
    const ZAHL = String.raw`\b0[xX][\da-fA-F_]+\b|\b\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?[fFdDmMlL]?\b|\.\d+\b`;

    const DEF = {
        lua: {
            re: String.raw`(?<k>--\[(?<q>=*)\[[\s\S]*?(?:\]\k<q>\]|$)|--[^\n]*)|(?<s>\[(?<q2>=*)\[[\s\S]*?(?:\]\k<q2>\]|$)|${STR_D}|${STR_S})|(?<z>${ZAHL})|(?<w>[A-Za-z_]\w*)`,
            kw: set('and break do else elseif end for function goto if in local not or repeat return then until while'),
            konst: set('true false nil self'),
            kommentar: '--',
            api: 'astrie'
        },
        js: {
            re: String.raw`(?<k>${KOM_C})|(?<s>${STR_D}|${STR_S}|\x60(?:\\[\s\S]|[^\x60\\])*\x60?)|(?<z>${ZAHL})|(?<w>[A-Za-z_$][\w$]*)`,
            kw: set('async await break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return static super switch this throw try typeof var void while with yield'),
            konst: set('true false null undefined NaN Infinity'),
            kommentar: '//',
            api: 'astrie'
        },
        java: {
            re: String.raw`(?<k>${KOM_C})|(?<s>"""[\s\S]*?(?:"""|$)|${STR_D}|${STR_S})|(?<a>@[A-Za-z_]\w*)|(?<z>${ZAHL})|(?<w>[A-Za-z_$][\w$]*)`,
            kw: set('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public record return short static strictfp super switch synchronized this throw throws transient try var void volatile while yield'),
            konst: set('true false null'),
            typen: true,
            kommentar: '//',
            api: 'Astrie'
        },
        cs: {
            re: String.raw`(?<k>${KOM_C})|(?<s>@"(?:""|[^"])*"?|\$?${STR_D}|${STR_S})|(?<z>${ZAHL})|(?<w>[A-Za-z_]\w*)`,
            kw: set('abstract as async await base bool break byte case catch char checked class const continue decimal default delegate do double dynamic else enum event explicit extern finally fixed float for foreach get goto if implicit in init int interface internal is lock long namespace new object operator out override params private protected public readonly record ref return sbyte sealed set short sizeof stackalloc static string struct switch this throw try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while'),
            konst: set('true false null'),
            typen: true,
            kommentar: '//',
            api: 'Astrie'
        },
        cpp: {
            re: String.raw`(?<k>${KOM_C})|(?<s>R"(?<rd>[^()\\\s]{0,16})\([\s\S]*?(?:\)\k<rd>"|$)|${STR_D}|${STR_S})|(?<a>(?:^|(?<=\n))[ \t]*#[ \t]*[a-z]+)|(?<z>\b\d[\d']*(?:\.\d*)?(?:[eE][+-]?\d+)?[fFlLuU]*\b|${ZAHL})|(?<w>[A-Za-z_]\w*)`,
            kw: set('alignas alignof auto bool break case catch char char8_t class co_await co_return co_yield concept const consteval constexpr constinit const_cast continue decltype default delete do double dynamic_cast else enum explicit extern final float for friend goto if inline int long mutable namespace new noexcept operator override private protected public reinterpret_cast requires return short signed sizeof static static_assert static_cast struct switch template this throw try typedef typeid typename union unsigned using virtual void volatile while'),
            konst: set('true false nullptr'),
            typen: true,
            kommentar: '//',
            api: 'astrie'
        },
        json: {
            re: String.raw`(?<s>${STR_D})|(?<z>-?${ZAHL})|(?<w>[A-Za-z_]\w*)`,
            kw: set(''),
            konst: set('true false null'),
            json: true
        },
        md: {
            re: String.raw`(?<k>(?:^|(?<=\n))#{1,6} [^\n]*)|(?<s>\x60[^\x60\n]*\x60)|(?<z>\*\*[^*\n]+\*\*)`,
            kw: set(''),
            konst: set('')
        }
    };
    Object.values(DEF).forEach(d => { d.re = new RegExp(d.re, 'gu'); });

    const ENDUNG = { lua: 'lua', js: 'js', mjs: 'js', cjs: 'js', java: 'java', cs: 'cs', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', h: 'cpp', json: 'json', md: 'md', markdown: 'md' };
    const NAME = { lua: 'Lua', js: 'JavaScript', java: 'Java', cs: 'C#', cpp: 'C++', json: 'JSON', md: 'Markdown', text: 'Text' };
    const spracheFuer = name => ENDUNG[String(name).split('.').pop().toLowerCase()] || 'text';

    /** Text → [[typ, text], …] */
    function tokens(text, sprache) {
        const def = DEF[sprache];
        if (!def || text.length > MAX_FARBE) return [['', text]];
        const re = def.re;
        re.lastIndex = 0;
        const aus = [];
        let pos = 0;
        let m;
        while ((m = re.exec(text))) {
            if (m[0] === '') { re.lastIndex++; continue; }
            if (m.index > pos) aus.push(['', text.slice(pos, m.index)]);
            const s = m[0];
            const g = m.groups;
            let typ = '';
            if (g.k) typ = sprache === 'md' ? 'kw' : 'kom';
            else if (g.s) {
                typ = 'str';
                if (def.json) {
                    let j = re.lastIndex;
                    while (text[j] === ' ' || text[j] === '\t') j++;
                    if (text[j] === ':') typ = 'eig';
                }
            } else if (g.z) typ = sprache === 'md' ? 'fett' : 'zahl';
            else if (g.a) typ = 'anno';
            else if (g.w) {
                let j = re.lastIndex;
                while (text[j] === ' ' || text[j] === '\t') j++;
                let v = m.index - 1;
                while (text[v] === ' ' || text[v] === '\t') v--;
                const nach = text[j];
                const vor = text[v];
                if (def.kw.has(s)) typ = 'kw';
                else if (def.konst.has(s)) typ = 'konst';
                else if (s === def.api) typ = 'api';
                else if (vor === '.' || vor === ':') typ = nach === '(' || nach === '{' || nach === '"' || nach === "'" ? 'fn' : 'eig';
                else if (nach === '(') typ = 'fn';
                else if (def.typen && /^[A-Z]/.test(s)) typ = 'typ';
            }
            aus.push([typ, s]);
            pos = re.lastIndex;
        }
        if (pos < text.length) aus.push(['', text.slice(pos)]);
        return aus;
    }

    /** Tokens → Zeilen aus Segmenten [[typ, text, extra], …] */
    function zeilen(liste) {
        const aus = [[]];
        liste.forEach(([typ, text]) => {
            const teile = text.split('\n');
            teile.forEach((t, i) => {
                if (i > 0) aus.push([]);
                if (t) aus[aus.length - 1].push([typ, t, '']);
            });
        });
        return aus;
    }

    /** Segmente einer Zeile im Bereich [von, bis) mit einer Klasse markieren */
    function markieren(segmente, von, bis, klasse) {
        const aus = [];
        let pos = 0;
        segmente.forEach(([typ, text, extra]) => {
            const a = pos, b = pos + text.length;
            pos = b;
            if (b <= von || a >= bis) { aus.push([typ, text, extra]); return; }
            const s1 = Math.max(von, a) - a, s2 = Math.min(bis, b) - a;
            if (s1 > 0) aus.push([typ, text.slice(0, s1), extra]);
            aus.push([typ, text.slice(s1, s2), `${extra} ${klasse}`.trim()]);
            if (s2 < text.length) aus.push([typ, text.slice(s2), extra]);
        });
        return aus;
    }

    const OEFFNEN = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
    const SCHLIESSEN = new Set([')', ']', '}']);

    // ------------------------------------------------------------------ Editor

    function erstellen({ sprache = 'text', text = '', schrift = 14, nurLesen = false, beiAenderung, beiCursor, vorschlaege, signal } = {}) {
        const el = document.createElement('div');
        el.className = 'Ce';
        el.innerHTML = `<div class="Ce-scroll"><div class="Ce-rinne" aria-hidden="true"></div><div class="Ce-code"><div class="Ce-zeile"></div><pre class="Ce-farbe" aria-hidden="true"></pre><textarea class="Ce-ein" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off" translate="no"></textarea></div></div><div class="Ce-vorschlaege" role="listbox" hidden></div>`;
        el.setAttribute('translate', 'no');
        el.dataset.keinUebersetzen = '';
        const scroll = el.querySelector('.Ce-scroll');
        const rinne = el.querySelector('.Ce-rinne');
        const pre = el.querySelector('.Ce-farbe');
        const ta = el.querySelector('.Ce-ein');
        const zeileEl = el.querySelector('.Ce-zeile');
        const liste = el.querySelector('.Ce-vorschlaege');
        ta.value = text;
        ta.readOnly = nurLesen;
        ta.setAttribute('aria-label', T('Code'));

        const z = {
            sprache, schrift, lh: 0, zw: 8,
            diagnosen: [], hinweise: [],
            geplant: 0, letzteZeile: -1, zeilen: 1,
            vor: null // offene Vorschlagsliste { start, eintraege, i }
        };

        // ---------------------------------------------------------------- Zeichnen

        const masse = () => {
            z.lh = Math.round(z.schrift * 1.62);
            el.style.setProperty('--ce-schrift', `${z.schrift}px`);
            el.style.setProperty('--ce-lh', `${z.lh}px`);
            const probe = document.createElement('span');
            probe.textContent = 'M'.repeat(40);
            probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
            pre.append(probe);
            z.zw = probe.getBoundingClientRect().width / 40 || z.schrift * 0.6;
            probe.remove();
        };

        const zeichnen = () => {
            z.geplant = 0;
            const wert = ta.value;
            const reihen = zeilen(tokens(wert, z.sprache));
            const proZeile = new Map();
            z.diagnosen.forEach(d => {
                if (!proZeile.has(d.zeile)) proZeile.set(d.zeile, []);
                proZeile.get(d.zeile).push(d);
            });
            const hinweise = new Map();
            z.hinweise.forEach(h => {
                if (!hinweise.has(h.zeile)) hinweise.set(h.zeile, []);
                hinweise.get(h.zeile).push(h);
            });
            let html = '';
            let nummern = '';
            reihen.forEach((segmente, i) => {
                const nr = i + 1;
                const ds = proZeile.get(nr);
                if (ds) {
                    const laenge = segmente.reduce((n, s) => n + s[1].length, 0);
                    ds.forEach(d => {
                        let von = d.von ?? -1, bis = d.bis ?? -1;
                        if (von < 0) {
                            const text = segmente.map(s => s[1]).join('');
                            von = text.length - text.trimStart().length;
                            bis = laenge;
                        }
                        if (bis <= von) bis = Math.min(laenge, von + 1);
                        segmente = markieren(segmente, von, bis, d.stufe === 'fehler' ? 'Ce-f' : 'Ce-w');
                    });
                }
                for (const [typ, text, extra] of segmente) {
                    const k = `${typ ? `t-${typ}` : ''} ${extra || ''}`.trim();
                    html += k ? `<span class="${k}">${esc(text)}</span>` : esc(text);
                }
                const hs = hinweise.get(nr);
                if (hs) hs.forEach(h => { html += `<span class="Ce-inlay${h.art === 'warn' ? ' warn' : ''}">${esc(h.text)}</span>`; });
                if (i < reihen.length - 1) html += '\n';
                const stufe = ds ? (ds.some(d => d.stufe === 'fehler') ? ' f' : ' w') : '';
                nummern += `<span class="Ce-nr${stufe}">${nr}</span>\n`;
            });
            pre.innerHTML = `${html}\n`;
            rinne.innerHTML = nummern;
            aktuelleZeile(true);
        };

        const planen = () => {
            if (!z.geplant) z.geplant = requestAnimationFrame(zeichnen);
        };

        const cursor = () => {
            const pos = ta.selectionStart;
            const vor = ta.value.slice(0, pos);
            const zeile = (vor.match(/\n/g) || []).length;
            const start = vor.lastIndexOf('\n') + 1;
            return { zeile: zeile + 1, spalte: pos - start + 1, pos, zeilenStart: start };
        };

        /** Sichtbare Spalte (Tabs = 4) */
        const sichtSpalte = (text, start, pos) => {
            let n = 0;
            for (let i = start; i < pos; i++) n = text[i] === '\t' ? n + 4 - (n % 4) : n + 1;
            return n;
        };

        const aktuelleZeile = (erzwingen = false) => {
            const c = cursor();
            if (erzwingen || c.zeile !== z.letzteZeile) {
                z.letzteZeile = c.zeile;
                zeileEl.style.transform = `translateY(${(c.zeile - 1) * z.lh}px)`;
                rinne.querySelector('.an')?.classList.remove('an');
                rinne.children[c.zeile - 1]?.classList.add('an');
            }
            beiCursor?.(c);
            return c;
        };

        /** Cursor sichtbar halten (die Textarea selbst scrollt nicht, das macht .Ce-scroll) */
        const sichtbar = () => {
            const c = cursor();
            const stil = getComputedStyle(ta);
            const obenPad = parseFloat(stil.paddingTop) || 0;
            const linksPad = parseFloat(stil.paddingLeft) || 0;
            const y = obenPad + (c.zeile - 1) * z.lh;
            const x = linksPad + sichtSpalte(ta.value, c.zeilenStart, c.pos) * z.zw + rinne.offsetWidth;
            if (y < scroll.scrollTop) scroll.scrollTop = y - z.lh;
            else if (y + z.lh * 2 > scroll.scrollTop + scroll.clientHeight) scroll.scrollTop = y + z.lh * 2 - scroll.clientHeight;
            const links = scroll.scrollLeft + rinne.offsetWidth;
            if (x < links + z.zw * 2) scroll.scrollLeft = Math.max(0, x - rinne.offsetWidth - z.zw * 6);
            else if (x > scroll.scrollLeft + scroll.clientWidth - z.zw * 3) scroll.scrollLeft = x - scroll.clientWidth + z.zw * 8;
            return { x, y };
        };

        // ---------------------------------------------------------------- Bearbeiten

        /** [von, bis) ersetzen – mit Rückgängig. Danach Cursor auf [a, b] */
        const ersetzen = (von, bis, text, a = von + text.length, b = a) => {
            ta.focus({ preventScroll: true });
            ta.setSelectionRange(von, bis);
            let ok = false;
            try { ok = document.execCommand(text ? 'insertText' : 'delete', false, text); } catch { ok = false; }
            if (!ok) {
                ta.setRangeText(text, von, bis, 'end');
                ta.dispatchEvent(new Event('input', { bubbles: true }));
            }
            ta.setSelectionRange(a, b);
        };

        const einheit = () => {
            const zeilen = ta.value.split('\n').slice(0, 400);
            let zwei = 0, vier = 0, tab = 0;
            zeilen.forEach(l => {
                const m = l.match(/^( +|\t+)\S/);
                if (!m) return;
                if (m[1][0] === '\t') tab++;
                else if (m[1].length % 4 === 0) vier++;
                else if (m[1].length % 2 === 0) zwei++;
            });
            if (tab > zwei + vier) return '\t';
            if (zwei > vier / 2) return '  ';
            return z.sprache === 'lua' ? '  ' : '    ';
        };

        const zeilenBereich = () => {
            const v = ta.value;
            const a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1;
            let ende = ta.selectionEnd;
            if (ende > ta.selectionStart && v[ende - 1] === '\n') ende--;
            let b = v.indexOf('\n', ende);
            if (b < 0) b = v.length;
            return [a, b];
        };

        const einruecken = (zurueck) => {
            const e = einheit();
            const [a, b] = zeilenBereich();
            const v = ta.value;
            const mehrzeilig = v.slice(a, b).includes('\n') || ta.selectionStart !== ta.selectionEnd;
            if (!zurueck && !mehrzeilig) {
                ersetzen(ta.selectionStart, ta.selectionEnd, e);
                return;
            }
            const alt = v.slice(a, b);
            const neu = alt.split('\n').map(l => {
                if (!zurueck) return l ? e + l : l;
                if (l.startsWith('\t')) return l.slice(1);
                const m = l.match(/^ +/);
                return m ? l.slice(Math.min(m[0].length, e === '\t' ? 4 : e.length)) : l;
            }).join('\n');
            if (neu === alt) return;
            ersetzen(a, b, neu, a, a + neu.length);
        };

        const kommentieren = () => {
            const zeichen = DEF[z.sprache]?.kommentar;
            if (!zeichen) return;
            const [a, b] = zeilenBereich();
            const alt = ta.value.slice(a, b);
            const zs = alt.split('\n');
            const alle = zs.filter(l => l.trim()).every(l => l.trimStart().startsWith(zeichen));
            const minEin = Math.min(...zs.filter(l => l.trim()).map(l => l.length - l.trimStart().length), 999);
            const neu = zs.map(l => {
                if (!l.trim()) return l;
                if (alle) return l.replace(new RegExp(`^(\\s*)${zeichen.replace(/[/-]/g, '\\$&')} ?`), '$1');
                return `${l.slice(0, minEin)}${zeichen} ${l.slice(minEin)}`;
            }).join('\n');
            ersetzen(a, b, neu, a, a + neu.length);
        };

        const verdoppeln = () => {
            const [a, b] = zeilenBereich();
            const teil = ta.value.slice(a, b);
            const pos = ta.selectionStart + teil.length + 1;
            ersetzen(b, b, `\n${teil}`, pos, pos);
        };

        const neueZeile = () => {
            const v = ta.value;
            const p = ta.selectionStart;
            const start = v.lastIndexOf('\n', p - 1) + 1;
            const davor = v.slice(start, p);
            const einzug = davor.match(/^[ \t]*/)[0];
            const e = einheit();
            const ohneKommentar = davor.replace(z.sprache === 'lua' ? /--.*$/ : /\/\/.*$/, '').trimEnd();
            let mehr = /[{([]$/.test(ohneKommentar);
            if (z.sprache === 'lua') {
                mehr ||= /\b(then|do|else|repeat)$/.test(ohneKommentar) || /\bfunction\b[^)]*\)$/.test(ohneKommentar)
                    || /^\s*(local\s+)?function\b/.test(ohneKommentar) && /\)$/.test(ohneKommentar);
            }
            const naechstes = v[ta.selectionEnd];
            if (mehr && naechstes && SCHLIESSEN.has(naechstes)) {
                const einfuegen = `\n${einzug}${e}\n${einzug}`;
                const c = p + 1 + einzug.length + e.length;
                ersetzen(p, ta.selectionEnd, einfuegen, c, c);
                return;
            }
            const text = `\n${einzug}${mehr ? e : ''}`;
            ersetzen(p, ta.selectionEnd, text);
        };

        // ---------------------------------------------------------------- Vorschläge

        const wortVorCursor = () => {
            const p = ta.selectionStart;
            const v = ta.value;
            let a = p;
            while (a > 0 && /[\w$]/.test(v[a - 1])) a--;
            const zeilenStart = v.lastIndexOf('\n', a - 1) + 1;
            return { start: a, wort: v.slice(a, p), zeileVor: v.slice(zeilenStart, a) };
        };

        const vorschlaegeZu = () => {
            z.vor = null;
            liste.hidden = true;
            liste.replaceChildren();
        };

        const vorschlaegeZeichnen = () => {
            const v = z.vor;
            liste.replaceChildren(...v.eintraege.map((e, i) => {
                const zeile = document.createElement('div');
                zeile.className = `Ce-v${i === v.i ? ' an' : ''}`;
                zeile.setAttribute('role', 'option');
                const art = document.createElement('i');
                art.className = `Ce-v-art a-${e.art || 'wort'}`;
                art.textContent = { fn: 'ƒ', ns: '◆', ev: '⚡', kw: 'k', eig: 'p', wort: 'ab', wert: '“' }[e.art] || 'ab';
                const name = document.createElement('b');
                const treffer = v.wort && e.label.toLowerCase().startsWith(v.wort.toLowerCase()) ? v.wort.length : 0;
                if (treffer) {
                    const m = document.createElement('u');
                    m.textContent = e.label.slice(0, treffer);
                    name.append(m, e.label.slice(treffer));
                } else name.textContent = e.label;
                zeile.append(art, name);
                if (e.info) {
                    const info = document.createElement('small');
                    info.textContent = e.info;
                    zeile.append(info);
                }
                zeile.addEventListener('pointerdown', event => { event.preventDefault(); v.i = i; vorschlagNehmen(); });
                return zeile;
            }));
            liste.hidden = false;
            const { x, y } = sichtbar();
            const box = el.getBoundingClientRect();
            const sx = x - scroll.scrollLeft - (v.wort.length * z.zw);
            const sy = y - scroll.scrollTop + z.lh + 8;
            liste.style.left = `${Math.max(4, Math.min(sx, box.width - 330))}px`;
            const unten = sy + Math.min(260, v.eintraege.length * 30) > box.height;
            liste.style.top = unten ? '' : `${sy}px`;
            liste.style.bottom = unten ? `${box.height - (y - scroll.scrollTop) + 4}px` : '';
            liste.children[v.i]?.scrollIntoView?.({ block: 'nearest' });
        };

        const vorschlaegeZeigen = (erzwungen = false) => {
            if (!vorschlaege || ta.readOnly) return;
            const w = wortVorCursor();
            const roh = vorschlaege({ sprache: z.sprache, zeileVor: w.zeileVor, wort: w.wort, text: ta.value, pos: ta.selectionStart }) || [];
            const klein = w.wort.toLowerCase();
            const gesehen = new Set();
            const vorne = [], mitte = [];
            roh.forEach(e => {
                if (gesehen.has(e.label) || e.label === w.wort) return;
                const l = e.label.toLowerCase();
                if (!klein || l.startsWith(klein)) { gesehen.add(e.label); vorne.push(e); }
                else if (klein.length > 1 && l.includes(klein)) { gesehen.add(e.label); mitte.push(e); }
            });
            const eintraege = [...vorne, ...mitte].slice(0, 60);
            if (!eintraege.length || (!erzwungen && !w.wort && !roh.kontext)) { vorschlaegeZu(); return; }
            z.vor = { start: w.start, wort: w.wort, eintraege, i: 0 };
            vorschlaegeZeichnen();
        };

        const vorschlagNehmen = () => {
            const v = z.vor;
            if (!v) return;
            const e = v.eintraege[v.i];
            vorschlaegeZu();
            if (!e) return;
            const p = ta.selectionStart;
            let text = e.einsetzen ?? e.label;
            let cursorVersatz = text.length;
            if (e.art === 'fn' && ta.value[p] !== '(' && !text.includes('(')) {
                text += '()';
                cursorVersatz = text.length - 1;
            }
            if (e.cursor != null) cursorVersatz = e.cursor;
            ersetzen(v.start, p, text, v.start + cursorVersatz, v.start + cursorVersatz);
            // nach „astrie.“ gleich weiter vorschlagen
            if (/\.$/.test(text)) setTimeout(() => vorschlaegeZeigen(true), 0);
        };

        // ---------------------------------------------------------------- Ereignisse

        /** Zeilen eingefügt/gelöscht: Hinweise und Wellenlinien sofort mitschieben (bis die nächste Prüfung kommt) */
        const zeilenMitschieben = () => {
            const neu = (ta.value.match(/\n/g) || []).length + 1;
            const delta = neu - z.zeilen;
            z.zeilen = neu;
            if (!delta) return;
            const jetzt = cursor().zeile;
            const ab = delta > 0 ? jetzt - delta : jetzt;
            const schieben = liste => liste.flatMap(x => {
                if (x.zeile == null || x.zeile <= ab) return [x];
                if (delta < 0 && x.zeile <= ab - delta) return [];
                return [{ ...x, zeile: x.zeile + delta }];
            });
            z.diagnosen = schieben(z.diagnosen);
            z.hinweise = schieben(z.hinweise);
        };

        const opt = { signal };
        ta.addEventListener('input', event => {
            zeilenMitschieben();
            planen();
            beiAenderung?.(ta.value);
            if (ta.readOnly) return;
            const daten = event.data || '';
            const w = wortVorCursor();
            if (/^[\w$]$/.test(daten) && w.wort.length >= 1 && (w.wort.length >= 2 || /[.:]$/.test(w.zeileVor))) vorschlaegeZeigen();
            else if (daten === '.' || daten === ':' || ((daten === "'" || daten === '"') && /\bon\s*\(\s*['"]?$/i.test(ta.value.slice(0, ta.selectionStart).split('\n').pop()))) vorschlaegeZeigen(true);
            else if (z.vor && !/^[\w$]$/.test(daten)) vorschlaegeZu();
            else if (z.vor) vorschlaegeZeigen();
            requestAnimationFrame(sichtbar);
        }, opt);

        ta.addEventListener('keydown', event => {
            const strg = event.ctrlKey || event.metaKey;
            if (z.vor) {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    const n = z.vor.eintraege.length;
                    z.vor.i = (z.vor.i + (event.key === 'ArrowDown' ? 1 : -1) + n) % n;
                    vorschlaegeZeichnen();
                    return;
                }
                if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); vorschlagNehmen(); return; }
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); vorschlaegeZu(); return; }
                if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) vorschlaegeZu();
            }
            if (strg && event.key === ' ') { event.preventDefault(); vorschlaegeZeigen(true); return; }
            if (ta.readOnly) return;
            if (strg && (event.key === '/' || event.code === 'Slash' || event.key === '7' && event.shiftKey)) { event.preventDefault(); kommentieren(); return; }
            if (strg && !event.shiftKey && (event.key === 'd' || event.key === 'D')) { event.preventDefault(); verdoppeln(); return; }
            if (event.key === 'Tab' && !strg && !event.altKey) { event.preventDefault(); einruecken(event.shiftKey); return; }
            if (event.key === 'Enter' && !strg && !event.altKey && !event.shiftKey && !event.isComposing) { event.preventDefault(); neueZeile(); return; }
            if (event.isComposing || strg || event.altKey) return;
            const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
            // Klammern und Anführungszeichen schließen bzw. überspringen
            if (SCHLIESSEN.has(event.key) || (event.key in OEFFNEN && OEFFNEN[event.key] === event.key)) {
                if (a === b && v[a] === event.key) { event.preventDefault(); ta.setSelectionRange(a + 1, a + 1); return; }
            }
            if (event.key in OEFFNEN && z.sprache !== 'text' && z.sprache !== 'md') {
                const zu = OEFFNEN[event.key];
                const naechstes = v[b];
                const quote = zu === event.key;
                if (a !== b) { event.preventDefault(); ersetzen(a, b, event.key + v.slice(a, b) + zu, a + 1, b + 1); return; }
                if (quote && /[\w$]/.test(v[a - 1] || '')) return;
                if (!naechstes || /[\s)\]},;]/.test(naechstes)) { event.preventDefault(); ersetzen(a, b, event.key + zu, a + 1, a + 1); return; }
            }
            if (event.key === 'Backspace' && a === b && a > 0 && OEFFNEN[v[a - 1]] && OEFFNEN[v[a - 1]] === v[a]) {
                event.preventDefault();
                ersetzen(a - 1, a + 1, '', a - 1, a - 1);
            }
        }, opt);

        const cursorGeaendert = () => { aktuelleZeile(); };
        ta.addEventListener('keyup', cursorGeaendert, opt);
        ta.addEventListener('pointerup', cursorGeaendert, opt);
        ta.addEventListener('select', cursorGeaendert, opt);
        ta.addEventListener('focus', () => el.classList.add('fokus'), opt);
        ta.addEventListener('blur', () => { el.classList.remove('fokus'); setTimeout(() => { if (document.activeElement !== ta) vorschlaegeZu(); }, 120); }, opt);
        document.addEventListener('selectionchange', () => { if (document.activeElement === ta) aktuelleZeile(); }, opt);

        z.zeilen = (ta.value.match(/\n/g) || []).length + 1;
        masse();
        zeichnen();

        // ---------------------------------------------------------------- nach außen

        return {
            el, ta,
            get text() { return ta.value; },
            set text(wert) { ta.value = wert; z.zeilen = (wert.match(/\n/g) || []).length + 1; zeichnen(); },
            get sprache() { return z.sprache; },
            set sprache(wert) { z.sprache = wert; zeichnen(); },
            schrift(px) { z.schrift = px; masse(); zeichnen(); },
            fokus() { ta.focus({ preventScroll: true }); },
            cursor,
            springen(zeile, spalte = 1) {
                const zs = ta.value.split('\n');
                let pos = 0;
                for (let i = 0; i < Math.min(zeile - 1, zs.length); i++) pos += zs[i].length + 1;
                pos += Math.max(0, Math.min(spalte - 1, (zs[zeile - 1] || '').length));
                ta.focus({ preventScroll: true });
                ta.setSelectionRange(pos, pos);
                aktuelleZeile();
                const { y } = sichtbar();
                scroll.scrollTop = Math.max(0, y - scroll.clientHeight / 3);
            },
            diagnosen(liste) { z.diagnosen = liste || []; planen(); },
            hinweise(liste) { z.hinweise = liste || []; planen(); },
            einfuegen(text) {
                if (ta.readOnly) return;
                if (text === '\t') { einruecken(false); return; }
                ersetzen(ta.selectionStart, ta.selectionEnd, text);
            },
            /** Taste wie von der Tastatur (Handy-Leiste): ←, →, ↑, ↓ */
            bewegen(richtung) {
                const v = ta.value;
                let p = ta.selectionStart;
                if (richtung === 'links') p = Math.max(0, p - 1);
                else if (richtung === 'rechts') p = Math.min(v.length, p + 1);
                else {
                    const c = cursor();
                    const zs = v.split('\n');
                    const ziel = richtung === 'hoch' ? c.zeile - 2 : c.zeile;
                    if (ziel < 0 || ziel >= zs.length) return;
                    let pos = 0;
                    for (let i = 0; i < ziel; i++) pos += zs[i].length + 1;
                    p = pos + Math.min(c.spalte - 1, zs[ziel].length);
                }
                ta.focus({ preventScroll: true });
                ta.setSelectionRange(p, p);
                aktuelleZeile();
                sichtbar();
            },
            kommentieren,
            vorschlaegeZeigen: () => vorschlaegeZeigen(true),
            /** Nächsten Treffer markieren; gibt { treffer, anzahl } zurück */
            suchen(begriff, { rueckwaerts = false, grossKlein = false } = {}) {
                if (!begriff) return { treffer: false, anzahl: 0 };
                const v = grossKlein ? ta.value : ta.value.toLowerCase();
                const b = grossKlein ? begriff : begriff.toLowerCase();
                let anzahl = 0;
                for (let i = v.indexOf(b); i >= 0; i = v.indexOf(b, i + b.length)) anzahl++;
                if (!anzahl) return { treffer: false, anzahl };
                let pos = rueckwaerts ? v.lastIndexOf(b, ta.selectionStart - 1) : v.indexOf(b, ta.selectionEnd);
                if (pos < 0) pos = rueckwaerts ? v.lastIndexOf(b) : v.indexOf(b);
                ta.focus({ preventScroll: true });
                ta.setSelectionRange(pos, pos + b.length);
                aktuelleZeile();
                const { y } = sichtbar();
                if (y < scroll.scrollTop || y > scroll.scrollTop + scroll.clientHeight - z.lh) scroll.scrollTop = Math.max(0, y - scroll.clientHeight / 3);
                return { treffer: true, anzahl };
            },
            ersetzenAlle(begriff, neu) {
                if (!begriff || ta.readOnly) return 0;
                const teile = ta.value.split(begriff);
                if (teile.length < 2) return 0;
                ersetzen(0, ta.value.length, teile.join(neu), 0, 0);
                return teile.length - 1;
            },
            neuZeichnen: zeichnen
        };
    }

    window.CodeEditor = { erstellen, spracheFuer, tokens, NAME, DEF };
})();
