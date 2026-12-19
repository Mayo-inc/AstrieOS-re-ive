/* Konsole – die Shell „ash“ (Astrie Shell): Zeile zerlegen, Befehle ausführen, Dateien, Pakete, Mods.
 *
 *   Zerlegen:  "Anführungszeichen", 'einfache', \Escape, $VAR / ${VAR} / $?, ~ und * / ? (Platzhalter für Namen)
 *   Verketten: a ; b · a && b · a | b · a > datei · a >> datei
 *   Dateien:   Das Dateisystem sind deine Dateien aus „Datein“ (IndexedDB, pro Konto). „~“ ist die oberste Ebene.
 *              /mods zeigt die installierten Mods mit ihren Dateien (nur lesen). rm legt in den Papierkorb.
 *   Pakete:    apk im Stil von pacman: -Ss sucht in der Modding Bibliothek, -S installiert, -R entfernt,
 *              -Q zeigt Installiertes, -Qu / -Syu Updates. Installiert wird wie in der Bibliothek (mit Bestätigung).
 *
 *   KonsoleShell.sitzung()                       → { cwd, vorher, vars, code }
 *   KonsoleShell.ausfuehren(sitzung, zeile, io)  → Promise<Exit-Code>
 *   KonsoleShell.vervollstaendigen(sitzung, vorCursor) → Promise<{ start, kandidaten }>
 *
 * io (kommt von Konsole.js):
 *   zeile(segmente | text, klasse)  eine Ausgabezeile; segmente = [[text, klasse], …]
 *   raster(eintraege)               Namen in Spalten (ls); eintraege = [[text, klasse], …]
 *   block() → { setzen(zeilen) }    Bereich, der sich ändern darf (top, Fortschritt)
 *   frage(text) → Promise<string>   Antwort in der Konsole (J/n)
 *   signal                          AbortSignal (Strg+C)
 *   ui                              { leeren(), schliessen(), lua(datei|null), oeffneDatein() } */
(() => {
    const T = text => window.Sprache?.t?.(text) ?? text;
    const MAX_LESEN = 512 * 1024;
    const START = performance.now();

    class Abbruch extends Error {
        constructor() { super('^C'); this.name = 'Abbruch'; }
    }

    const warten = (ms, signal) => new Promise((ok, nein) => {
        if (signal?.aborted) return nein(new Abbruch());
        const t = setTimeout(ok, ms);
        signal?.addEventListener('abort', () => { clearTimeout(t); nein(new Abbruch()); }, { once: true });
    });

    const groesse = bytes => {
        if (!Number.isFinite(bytes)) return '-';
        if (bytes < 1024) return `${bytes} B`;
        const e = ['KiB', 'MiB', 'GiB'];
        let n = bytes / 1024, i = 0;
        while (n >= 1024 && i < e.length - 1) { n /= 1024; i++; }
        return `${n.toLocaleString(window.Sprache?.locale || 'de-DE', { maximumFractionDigits: 1 })} ${e[i]}`;
    };

    const datum = zeit => {
        if (!zeit) return '';
        const d = new Date(zeit);
        const heuer = d.getFullYear() === new Date().getFullYear();
        return d.toLocaleString(window.Sprache?.locale || 'de-DE', heuer
            ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }
            : { day: '2-digit', month: 'short', year: 'numeric' });
    };

    const dauer = ms => {
        const s = Math.floor(ms / 1000);
        const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
        return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
    };

    const nutzer = () => {
        const name = window.Nutzerspeicher?.getAktivesKonto?.()?.username || 'gast';
        return String(name).replace(/[^\p{L}\p{N}_.-]+/gu, '').toLowerCase() || 'gast';
    };

    const version = () => window.ASTRIEOS_VERSION || window.AstrieInfo?.version?.() || '?';

    /** Dateityp → Farbe in ls (wie die Typen im Dateimanager) */
    const typKlasse = name => {
        const e = String(name).split('.').pop().toLowerCase();
        if (/^(osz|osu|osk)$/.test(e)) return 'k-gelb';
        if (/^(mp3|ogg|oga|ogx|wav|m4a|m4b|aac|flac|opus|weba)$/.test(e)) return 'k-rosa';
        if (/^(mp4|webm|mov|m4v|ogv|avi|mkv)$/.test(e)) return 'k-rosa';
        if (/^(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/.test(e)) return 'k-blau';
        if (/^(lua|js|mjs|ts|java|cs|json|html?|css|py|sh|c|cc|cxx|cpp|h|hpp|rs|go)$/.test(e)) return 'k-gruen';
        if (/^(astrie|astriemod|zip)$/.test(e)) return 'k-akzent';
        return '';
    };

    const istText = (name, mime = '') => mime.startsWith('text/') || /json|xml|javascript|lua/.test(mime)
        || /\.(txt|md|markdown|csv|log|ini|xml|ya?ml|lua|js|mjs|ts|java|cs|json|html?|css|py|sh|c|cc|cxx|cpp|h|hpp|rs|go|osu|toml|cfg|conf)$/i.test(name);

    const mimeFuer = name => {
        const e = String(name).split('.').pop().toLowerCase();
        return { txt: 'text/plain', md: 'text/markdown', json: 'application/json', lua: 'text/x-lua', js: 'text/javascript',
            html: 'text/html', css: 'text/css', csv: 'text/csv', java: 'text/x-java', cs: 'text/x-csharp', cpp: 'text/x-c++src', hpp: 'text/x-c++hdr' }[e] || 'text/plain';
    };

    // ------------------------------------------------------------------ Dateisystem (Dateien aus „Datein“)

    const FS = {
        async dm() {
            if (!window.Dateinmanager) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Dateimanager.js');
            if (!window.Dateinmanager) throw new Error(T('Der Dateimanager konnte nicht geladen werden.'));
            return window.Dateinmanager;
        },

        async alle() {
            const dm = await this.dm();
            await dm.ensureDefaultFolders();
            const konto = dm.accountId();
            return (await dm.allEntries()).filter(e => e.accountId === konto && !e.trashedAt);
        },

        /** Pfad → Liste von Namen ab der obersten Ebene */
        normal(cwd, pfad = '') {
            let teile;
            if (!pfad || pfad === '.') return [...cwd];
            if (pfad === '~' || pfad.startsWith('~/')) teile = pfad.slice(1).split('/');
            else if (pfad.startsWith('/')) teile = pfad.split('/');
            else teile = [...cwd, ...pfad.split('/')];
            const aus = [];
            for (const t of teile) {
                if (!t || t === '.') continue;
                if (t === '..') aus.pop();
                else aus.push(t);
            }
            return aus;
        },

        text(segs) { return segs.length ? `~/${segs.join('/')}` : '~'; },

        _kind(alle, parentId, name) {
            const kinder = alle.filter(e => e.parentId === parentId);
            return kinder.find(e => e.name === name) || kinder.find(e => e.name.toLowerCase() === name.toLowerCase()) || null;
        },

        _mod(id) {
            const mods = window.AstrieMods?.liste?.() || [];
            return mods.find(m => m.id === id) || mods.find(m => m.id.toLowerCase() === id.toLowerCase()) || null;
        },

        /** Knoten zu einem Pfad: wurzel | ordner | datei | mods | mod | modordner | moddatei – oder null */
        async finden(segs, alle = null) {
            alle ||= await this.alle();
            if (!segs.length) return { art: 'wurzel', segs };
            let parentId = null;
            for (let i = 0; i < segs.length; i++) {
                const e = this._kind(alle, parentId, segs[i]);
                if (!e) {
                    if (i === 0 && segs[0] === 'mods') return this._modsFinden(segs.slice(1), segs);
                    return null;
                }
                if (e.kind !== 'folder') return i === segs.length - 1 ? { art: 'datei', e, segs } : null;
                parentId = e.id;
                if (i === segs.length - 1) return { art: 'ordner', e, segs };
            }
            return null;
        },

        _modsFinden(rest, segs) {
            if (!rest.length) return { art: 'mods', segs };
            const mod = this._mod(rest[0]);
            if (!mod) return null;
            const pfad = rest.slice(1).join('/');
            if (!pfad) return { art: 'modordner', mod, pfad: '', segs };
            const dateien = mod.paket?.dateien || {};
            if (dateien[pfad]) return { art: 'moddatei', mod, pfad, blob: dateien[pfad], segs };
            if (Object.keys(dateien).some(p => p.startsWith(`${pfad}/`))) return { art: 'modordner', mod, pfad, segs };
            return null;
        },

        istOrdner(knoten) { return ['wurzel', 'ordner', 'mods', 'modordner'].includes(knoten?.art); },

        /** Inhalt eines Ordners: [{ name, ordner, groesse, zeit, e }] */
        async kinder(knoten, alle = null) {
            alle ||= await this.alle();
            if (knoten.art === 'wurzel' || knoten.art === 'ordner') {
                const id = knoten.art === 'wurzel' ? null : knoten.e.id;
                const liste = alle.filter(e => e.parentId === id).map(e => ({
                    name: e.name, ordner: e.kind === 'folder', groesse: e.size || 0, zeit: e.modifiedAt, e, privat: Boolean(e.privat)
                }));
                if (knoten.art === 'wurzel' && !liste.some(x => x.name === 'mods')) liste.push({ name: 'mods', ordner: true, virtuell: true, groesse: 0 });
                return liste.sort((a, b) => Number(b.ordner) - Number(a.ordner) || a.name.localeCompare(b.name));
            }
            if (knoten.art === 'mods') {
                return (window.AstrieMods?.liste?.() || []).map(m => ({ name: m.id, ordner: true, groesse: 0, zeit: m.paket?.installiertAm, mod: m }))
                    .sort((a, b) => a.name.localeCompare(b.name));
            }
            if (knoten.art === 'modordner') {
                const dateien = knoten.mod.paket?.dateien || {};
                const vor = knoten.pfad ? `${knoten.pfad}/` : '';
                const namen = new Map();
                Object.entries(dateien).forEach(([pfad, blob]) => {
                    if (!pfad.startsWith(vor)) return;
                    const rest = pfad.slice(vor.length);
                    const [kopf, ...weiter] = rest.split('/');
                    if (!namen.has(kopf)) namen.set(kopf, { name: kopf, ordner: weiter.length > 0, groesse: weiter.length ? 0 : blob?.size || 0, zeit: knoten.mod.paket?.installiertAm });
                });
                return [...namen.values()].sort((a, b) => Number(b.ordner) - Number(a.ordner) || a.name.localeCompare(b.name));
            }
            return [];
        },

        async lesen(knoten) {
            const blob = knoten.art === 'datei' ? knoten.e.blob : knoten.art === 'moddatei' ? knoten.blob : null;
            if (!blob) return '';
            if (blob.size > MAX_LESEN) throw new Error(T(`Die Datei ist zu groß für die Konsole (${groesse(blob.size)}). Öffne sie mit open.`));
            return blob.text();
        },

        nurLesen(knoten) { return ['mods', 'mod', 'modordner', 'moddatei'].includes(knoten?.art) || knoten?.segs?.[0] === 'mods' && knoten.art !== 'ordner'; },

        async elternUndName(cwd, pfad, alle) {
            const segs = this.normal(cwd, pfad);
            if (!segs.length) throw new Error(T('Das geht nicht mit der obersten Ebene.'));
            const name = segs[segs.length - 1];
            const eltern = await this.finden(segs.slice(0, -1), alle);
            if (!eltern || !['wurzel', 'ordner'].includes(eltern.art)) {
                throw new Error(eltern ? `${this.text(segs.slice(0, -1))}: ${T('hier kann nichts angelegt werden')}` : `${this.text(segs.slice(0, -1))}: ${T('Ordner gibt es nicht')}`);
            }
            const sauber = name.replace(/[\\]/g, '').replace(/\0/g, '').trim().slice(0, 180);
            if (!sauber) throw new Error(T('Ungültiger Name.'));
            return { eltern, parentId: eltern.art === 'wurzel' ? null : eltern.e.id, name: sauber, segs };
        },

        async schreiben({ parentId, name }, inhalt, { anhaengen = false } = {}, alle = null) {
            const dm = await this.dm();
            alle ||= await this.alle();
            const alt = alle.find(e => e.parentId === parentId && e.name === name);
            if (alt?.kind === 'folder') throw new Error(`${name}: ${T('ist ein Ordner')}`);
            let text = String(inhalt);
            if (anhaengen && alt?.blob) text = (await alt.blob.text()) + text;
            const blob = new Blob([text], { type: alt?.mime || mimeFuer(name) });
            const eintrag = alt || { id: dm.id(), accountId: dm.accountId(), parentId, name, kind: 'file', trashedAt: null };
            Object.assign(eintrag, { blob, size: blob.size, mime: blob.type, modifiedAt: Date.now() });
            await dm.write(eintrag);
            return eintrag;
        },

        async geaendert() {
            try { await window.Dateinmanager?.refresh?.(); } catch { /* Fenster zu */ }
        },

        /** Platzhalter * und ? im letzten Teil eines Pfads auflösen */
        async platzhalter(cwd, muster) {
            const segs = this.normal(cwd, muster);
            const letztes = segs.pop() || '';
            const ordner = await this.finden(segs);
            if (!this.istOrdner(ordner)) return [];
            const re = new RegExp(`^${letztes.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
            const basis = muster.includes('/') ? muster.slice(0, muster.lastIndexOf('/') + 1) : '';
            return (await this.kinder(ordner)).filter(k => re.test(k.name) && (letztes.startsWith('.') || !k.name.startsWith('.'))).map(k => basis + k.name);
        }
    };

    // ------------------------------------------------------------------ Zerlegen

    /** Zeile → Tokens: { w: text, roh: bool (unquoted → Platzhalter erlaubt) } oder { op } */
    function zerlegen(zeile, vars, code) {
        const tokens = [];
        let wort = null, quote = null, glob = false;
        const fertig = () => { if (wort !== null) tokens.push({ w: wort, glob }); wort = null; glob = false; };
        const anhaengen = text => { wort = (wort ?? '') + text; };
        const variable = (i) => {
            let name = '', j = i + 1;
            if (zeile[j] === '?') return [String(code), j + 1];
            if (zeile[j] === '{') {
                const ende = zeile.indexOf('}', j);
                if (ende < 0) return ['$', i + 1];
                name = zeile.slice(j + 1, ende);
                j = ende + 1;
            } else {
                while (j < zeile.length && /[A-Za-z0-9_]/.test(zeile[j])) name += zeile[j++];
            }
            if (!name) return ['$', i + 1];
            return [vars[name] ?? '', j];
        };
        for (let i = 0; i < zeile.length;) {
            const c = zeile[i];
            if (quote === "'") {
                if (c === "'") { quote = null; i++; } else { anhaengen(c); i++; }
                continue;
            }
            if (quote === '"') {
                if (c === '"') { quote = null; i++; continue; }
                if (c === '\\' && /["\\$]/.test(zeile[i + 1] || '')) { anhaengen(zeile[i + 1]); i += 2; continue; }
                if (c === '$') { const [w, j] = variable(i); anhaengen(w); i = j; continue; }
                anhaengen(c); i++;
                continue;
            }
            if (c === '\\') { anhaengen(zeile[i + 1] ?? ''); i += 2; continue; }
            if (c === "'" || c === '"') { quote = c; if (wort === null) wort = ''; i++; continue; }
            if (/\s/.test(c)) { fertig(); i++; continue; }
            if (c === '#' && wort === null) break; // Kommentar
            if (c === '&' && zeile[i + 1] === '&') { fertig(); tokens.push({ op: '&&' }); i += 2; continue; }
            if (c === '|' && zeile[i + 1] === '|') { fertig(); tokens.push({ op: '||' }); i += 2; continue; }
            if (c === '|' || c === ';') { fertig(); tokens.push({ op: c }); i++; continue; }
            if (c === '>') { fertig(); if (zeile[i + 1] === '>') { tokens.push({ op: '>>' }); i += 2; } else { tokens.push({ op: '>' }); i++; } continue; }
            if (c === '$') { const [w, j] = variable(i); anhaengen(w); i = j; continue; }
            if (c === '~' && wort === null && (zeile[i + 1] === undefined || /[\s/]/.test(zeile[i + 1]))) { anhaengen('~'); i++; continue; }
            if (c === '*' || c === '?') glob = true;
            anhaengen(c); i++;
        }
        if (quote) throw new Error(T('Anführungszeichen nicht geschlossen'));
        fertig();
        return tokens;
    }

    /** Tokens → Ketten: [{ verbinder: ';'|'&&'|'||'|null, pipeline: [{ args: [tokens] }], umleitung: { pfad, anhaengen } }] */
    function gliedern(tokens) {
        const ketten = [];
        let aktuell = { verbinder: null, pipeline: [{ args: [] }], umleitung: null };
        const leer = () => aktuell.pipeline.length === 1 && !aktuell.pipeline[0].args.length;
        for (let i = 0; i < tokens.length; i++) {
            const t = tokens[i];
            if (!t.op) { aktuell.pipeline[aktuell.pipeline.length - 1].args.push(t); continue; }
            if (t.op === '|') {
                if (!aktuell.pipeline[aktuell.pipeline.length - 1].args.length) throw new Error(T('Fehler bei „|“'));
                aktuell.pipeline.push({ args: [] });
            } else if (t.op === '>' || t.op === '>>') {
                const ziel = tokens[++i];
                if (!ziel || ziel.op) throw new Error(T(`Nach „${t.op}“ fehlt ein Dateiname`));
                aktuell.umleitung = { pfad: ziel.w, anhaengen: t.op === '>>' };
            } else {
                if (!leer()) ketten.push(aktuell);
                aktuell = { verbinder: t.op, pipeline: [{ args: [] }], umleitung: null };
            }
        }
        if (!leer()) ketten.push(aktuell);
        return ketten;
    }

    /** Optionen wie -la / -n 5 / --hilfe auseinandernehmen */
    function optionen(args, mitWert = []) {
        const opt = {}, rest = [];
        for (let i = 0; i < args.length; i++) {
            const a = args[i];
            if (a === '--') { rest.push(...args.slice(i + 1)); break; }
            if (/^--[\w-]/.test(a)) { opt[a.slice(2)] = true; continue; }
            if (/^-[A-Za-z]+$/.test(a)) {
                for (const z of a.slice(1)) {
                    if (mitWert.includes(z)) { opt[z] = args[++i]; break; }
                    opt[z] = true;
                }
                continue;
            }
            if (/^-\d+$/.test(a) && mitWert.includes('n')) { opt.n = a.slice(1); continue; }
            rest.push(a);
        }
        return { opt, rest };
    }

    // ------------------------------------------------------------------ Pakete (Modding Bibliothek)

    const Pakete = {
        async bibliothek() {
            if (!window.ModBibliothek) await window.AstrieRuntime?.loadScript?.('/JavaScript/Astrie%20framework/Mod_fenster.js');
            if (!window.ModBibliothek) throw new Error(T('Die Modding Bibliothek konnte nicht geladen werden.'));
            return window.ModBibliothek;
        },

        async liste({ neu = false } = {}) {
            const b = await this.bibliothek();
            if (!b._wurzel) b._wurzel = document.createElement('div'); // wie tvLaden: Details laden auch ohne Fenster
            // Lädt die Bibliothek gerade selbst (Fenster offen), auf sie warten statt leer zurückzukommen
            for (let i = 0; b._laedt && i < 300; i++) await warten(100);
            await b.laden(neu);
            return b.repos || [];
        },

        name(repo) { return repo.detail?.manifest?.id || repo.name; },
        version(repo) { return repo.detail?.release?.tag || repo.detail?.manifest?.version || '–'; },
        installiert(repo) {
            const mods = window.AstrieMods?.liste?.() || [];
            return mods.find(m => m.paket?.quelle?.repo === repo.repo || m.id === repo.detail?.manifest?.id) || null;
        },
        finden(repos, name) {
            const n = name.toLowerCase();
            return repos.find(r => this.name(r).toLowerCase() === n) || repos.find(r => r.name.toLowerCase() === n)
                || repos.find(r => r.repo?.toLowerCase().endsWith(`/${n}`)) || null;
        },

        async installieren(repo) {
            const b = await this.bibliothek();
            const knopf = document.createElement('button'); // installieren() schaltet einen Knopf um – hier ein unsichtbarer
            const vorher = this.installiert(repo)?.paket?.quelle?.tag;
            await b.installieren(repo, knopf);
            const nachher = this.installiert(repo);
            return Boolean(nachher && (nachher.paket?.quelle?.tag !== vorher || !vorher));
        }
    };

    // ------------------------------------------------------------------ Befehle

    const B = {};
    const befehl = (namen, hilfe, nutzung, lauf) => {
        const eintrag = { hilfe, nutzung, lauf, name: namen[0] };
        namen.forEach(n => { B[n] = eintrag; });
    };

    befehl(['help', 'hilfe'], 'Zeigt alle Befehle oder Hilfe zu einem', 'help [befehl]', async (args, io) => {
        if (args[0]) {
            const b = B[args[0]];
            if (!b) { io.fehler(`help: ${args[0]}: ${T('Befehl gibt es nicht')}`); return 1; }
            io.zeile([[b.nutzung, 'k-akzent fett']]);
            io.zeile(T(b.hilfe));
            return 0;
        }
        io.zeile([['ash', 'k-akzent fett'], [` – Astrie Shell · AstrieOS ${version()}`, 'k-leise']]);
        io.zeile('');
        const gruppen = [
            ['Dateien', ['ls', 'cd', 'pwd', 'cat', 'tree', 'mkdir', 'touch', 'rm', 'mv', 'cp', 'open']],
            ['Text', ['echo', 'grep', 'head', 'tail', 'wc', 'sort']],
            ['Pakete & Mods', ['apk', 'astrie', 'lua']],
            ['System', ['astriefetch', 'top', 'np', 'apps', 'start', 'date', 'uptime', 'whoami', 'uname', 'history', 'clear', 'exit']]
        ];
        for (const [titel, namen] of gruppen) {
            io.zeile([[T(titel), 'k-akzent fett']]);
            namen.forEach(n => io.zeile([[`  ${n.padEnd(12)}`, 'k-gruen'], [T(B[n].hilfe), '']]));
        }
        io.zeile('');
        io.zeile([[T('Verketten: a ; b · a && b · a | b · a > datei · a >> datei'), 'k-leise']]);
        io.zeile([[T('Tasten: Tab vervollständigt · ↑/↓ Verlauf · Strg+C abbrechen · Strg+L leeren · Strg zweimal = Konsolen-Menü'), 'k-leise']]);
        return 0;
    });

    befehl(['clear', 'cls'], 'Bildschirm leeren (Strg+L)', 'clear', async (args, io) => { io.ui.leeren(); return 0; });

    befehl(['echo'], 'Text ausgeben', 'echo [text …]', async (args, io) => {
        io.zeile(args.join(' '));
        return 0;
    });

    befehl(['pwd'], 'Aktuellen Ordner zeigen', 'pwd', async (args, io, s) => { io.zeile(FS.text(s.cwd)); return 0; });

    befehl(['cd'], 'Ordner wechseln (cd - = zurück, cd = ~)', 'cd [ordner]', async (args, io, s) => {
        const ziel = args[0] === '-' ? FS.text(s.vorher) : args[0] || '~';
        const segs = FS.normal(s.cwd, ziel);
        const knoten = await FS.finden(segs);
        if (!knoten) { io.fehler(`cd: ${ziel}: ${T('Ordner gibt es nicht')}`); return 1; }
        if (!FS.istOrdner(knoten)) { io.fehler(`cd: ${ziel}: ${T('ist kein Ordner')}`); return 1; }
        s.vorher = s.cwd;
        s.cwd = knoten.segs;
        if (args[0] === '-') io.zeile(FS.text(s.cwd));
        return 0;
    });

    befehl(['ls', 'dir'], 'Inhalt eines Ordners (-l Details, -a alles)', 'ls [-la] [pfad …]', async (args, io, s) => {
        const { opt, rest } = optionen(args);
        const ziele = rest.length ? rest : ['.'];
        const alle = await FS.alle();
        let code = 0;
        // wie ls: erst alle genannten Dateien zusammen, dann jeder Ordner mit Überschrift
        const dateien = [], ordner = [];
        for (const ziel of ziele) {
            const knoten = await FS.finden(FS.normal(s.cwd, ziel), alle);
            if (!knoten) { io.fehler(`ls: ${ziel}: ${T('gibt es nicht')}`); code = 1; continue; }
            if (FS.istOrdner(knoten)) ordner.push([ziel, knoten]);
            else dateien.push({ name: ziel, ordner: false, groesse: knoten.e?.size ?? knoten.blob?.size ?? 0, zeit: knoten.e?.modifiedAt, knoten });
        }
        const gruppen = [...(dateien.length ? [[null, null, dateien]] : []), ...ordner.map(([z, k]) => [z, k, null])];
        for (const [i, [ziel, knoten, fertig]] of gruppen.entries()) {
            if (gruppen.length > 1 && ziel !== null) { if (i) io.zeile(''); io.zeile([[`${ziel}:`, 'fett']]); }
            const eintraege = fertig || (await FS.kinder(knoten, alle)).filter(k => opt.a || !k.name.startsWith('.'));
            const klasse = k => (k.ordner ? `k-akzent fett${k.virtuell ? ' kursiv' : ''}` : typKlasse(k.name));
            if (opt.l) {
                if (!fertig) io.zeile([[`${T('insgesamt')} ${eintraege.length}`, 'k-leise']]);
                for (const k of eintraege) {
                    const art = k.ordner ? 'd' : '-';
                    const quelle = knoten || k.knoten;
                    const rechte = FS.nurLesen(quelle) || k.virtuell || quelle?.art === 'mods' ? 'r--' : 'rw-';
                    io.zeile([
                        [`${art}${rechte} `, 'k-leise'],
                        [`${(k.ordner ? '-' : groesse(k.groesse)).padStart(10)} `, 'k-gruen'],
                        [`${datum(k.zeit).padEnd(16)} `, 'k-blau'],
                        [k.name + (k.ordner ? '/' : ''), klasse(k)],
                        ...(k.privat ? [['  🔒', 'k-leise']] : [])
                    ]);
                }
            } else if (eintraege.length) {
                io.raster(eintraege.map(k => [k.name + (k.ordner ? '/' : ''), klasse(k)]));
            }
        }
        return code;
    });

    befehl(['cat'], 'Dateien ausgeben', 'cat [datei …]', async (args, io, s) => {
        if (!args.length) { (io.stdin || []).forEach(z => io.zeile(z)); return 0; }
        let code = 0;
        const alle = await FS.alle();
        for (const a of args) {
            const knoten = await FS.finden(FS.normal(s.cwd, a), alle);
            if (!knoten) { io.fehler(`cat: ${a}: ${T('gibt es nicht')}`); code = 1; continue; }
            if (FS.istOrdner(knoten)) { io.fehler(`cat: ${a}: ${T('ist ein Ordner')}`); code = 1; continue; }
            const name = knoten.e?.name || knoten.pfad || a;
            if (!istText(name, knoten.e?.mime)) { io.fehler(`cat: ${a}: ${T('keine Textdatei – öffne sie mit')} open ${a}`); code = 1; continue; }
            try {
                const text = await FS.lesen(knoten);
                text.replace(/\n$/, '').split('\n').forEach(z => io.zeile(z));
            } catch (fehler) { io.fehler(`cat: ${fehler.message}`); code = 1; }
        }
        return code;
    });

    const eingabeZeilen = async (args, io, s, name) => {
        if (!args.length) return io.stdin || [];
        const knoten = await FS.finden(FS.normal(s.cwd, args[0]));
        if (!knoten || FS.istOrdner(knoten)) throw new Error(`${name}: ${args[0]}: ${T(knoten ? 'ist ein Ordner' : 'gibt es nicht')}`);
        return (await FS.lesen(knoten)).replace(/\n$/, '').split('\n');
    };

    befehl(['head'], 'Erste Zeilen (-n Anzahl)', 'head [-n 10] [datei]', async (args, io, s) => {
        const { opt, rest } = optionen(args, ['n']);
        (await eingabeZeilen(rest, io, s, 'head')).slice(0, Number(opt.n) || 10).forEach(z => io.zeile(z));
        return 0;
    });

    befehl(['tail'], 'Letzte Zeilen (-n Anzahl)', 'tail [-n 10] [datei]', async (args, io, s) => {
        const { opt, rest } = optionen(args, ['n']);
        (await eingabeZeilen(rest, io, s, 'tail')).slice(-(Number(opt.n) || 10)).forEach(z => io.zeile(z));
        return 0;
    });

    befehl(['grep'], 'Zeilen mit einem Muster (-i groß/klein egal, -v ohne)', 'grep [-iv] muster [datei]', async (args, io, s) => {
        const { opt, rest } = optionen(args);
        if (!rest.length) { io.fehler(`${T('Nutzung')}: grep [-iv] muster [datei]`); return 2; }
        let re;
        try { re = new RegExp(rest[0], opt.i ? 'gi' : 'g'); } catch { re = new RegExp(rest[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), opt.i ? 'gi' : 'g'); }
        const zeilen = await eingabeZeilen(rest.slice(1), io, s, 'grep');
        let treffer = 0;
        for (const z of zeilen) {
            re.lastIndex = 0;
            const passt = re.test(z);
            if (passt === Boolean(opt.v)) continue;
            treffer++;
            if (opt.v) { io.zeile(z); continue; }
            const teile = [];
            let pos = 0;
            re.lastIndex = 0;
            for (const m of z.matchAll(re)) {
                if (!m[0]) break;
                teile.push([z.slice(pos, m.index), ''], [m[0], 'k-rot fett']);
                pos = m.index + m[0].length;
            }
            teile.push([z.slice(pos), '']);
            io.zeile(teile);
        }
        return treffer ? 0 : 1;
    });

    befehl(['wc'], 'Zeilen, Wörter und Zeichen zählen (-l nur Zeilen)', 'wc [-l] [datei]', async (args, io, s) => {
        const { opt, rest } = optionen(args);
        const zeilen = await eingabeZeilen(rest, io, s, 'wc');
        const text = zeilen.join('\n');
        if (opt.l) io.zeile(String(zeilen.length));
        else io.zeile(`${String(zeilen.length).padStart(6)} ${String(text.split(/\s+/).filter(Boolean).length).padStart(6)} ${String(text.length).padStart(7)}${rest[0] ? ` ${rest[0]}` : ''}`);
        return 0;
    });

    befehl(['sort'], 'Zeilen sortieren (-r rückwärts, -n nach Zahl)', 'sort [-rn] [datei]', async (args, io, s) => {
        const { opt, rest } = optionen(args);
        const zeilen = [...await eingabeZeilen(rest, io, s, 'sort')];
        zeilen.sort(opt.n ? (a, b) => parseFloat(a) - parseFloat(b) : (a, b) => a.localeCompare(b));
        if (opt.r) zeilen.reverse();
        zeilen.forEach(z => io.zeile(z));
        return 0;
    });

    befehl(['mkdir'], 'Ordner anlegen (-p mit Zwischenordnern)', 'mkdir [-p] ordner …', async (args, io, s) => {
        const { opt, rest } = optionen(args);
        if (!rest.length) { io.fehler(`${T('Nutzung')}: mkdir [-p] ordner …`); return 2; }
        const dm = await FS.dm();
        let code = 0;
        for (const ziel of rest) {
            const segs = FS.normal(s.cwd, ziel);
            if (segs[0] === 'mods') { io.fehler(`mkdir: ${ziel}: ${T('nur lesen')}`); code = 1; continue; }
            let parentId = null;
            for (let i = 0; i < segs.length; i++) {
                const alle = await FS.alle();
                const da = FS._kind(alle, parentId, segs[i]);
                const letzter = i === segs.length - 1;
                if (da) {
                    if (da.kind !== 'folder') { io.fehler(`mkdir: ${FS.text(segs.slice(0, i + 1))}: ${T('ist eine Datei')}`); code = 1; break; }
                    if (letzter && !opt.p) { io.fehler(`mkdir: ${ziel}: ${T('gibt es schon')}`); code = 1; }
                    parentId = da.id;
                    continue;
                }
                if (!letzter && !opt.p) { io.fehler(`mkdir: ${FS.text(segs.slice(0, i + 1))}: ${T('Ordner gibt es nicht (mit -p anlegen)')}`); code = 1; break; }
                const neu = { id: dm.id(), accountId: dm.accountId(), parentId, name: segs[i].slice(0, 180), kind: 'folder', size: 0, modifiedAt: Date.now(), trashedAt: null };
                await dm.write(neu);
                parentId = neu.id;
            }
        }
        await FS.geaendert();
        return code;
    });

    befehl(['touch'], 'Leere Datei anlegen oder Zeit aktualisieren', 'touch datei …', async (args, io, s) => {
        if (!args.length) { io.fehler(`${T('Nutzung')}: touch datei …`); return 2; }
        const dm = await FS.dm();
        let code = 0;
        for (const ziel of args) {
            try {
                const alle = await FS.alle();
                const knoten = await FS.finden(FS.normal(s.cwd, ziel), alle);
                if (knoten?.e) { knoten.e.modifiedAt = Date.now(); await dm.write(knoten.e); continue; }
                if (knoten) throw new Error(`${ziel}: ${T('nur lesen')}`);
                await FS.schreiben(await FS.elternUndName(s.cwd, ziel, alle), '', {}, alle);
            } catch (fehler) { io.fehler(`touch: ${fehler.message}`); code = 1; }
        }
        await FS.geaendert();
        return code;
    });

    befehl(['rm'], 'In den Papierkorb legen (-r für Ordner)', 'rm [-r] pfad …', async (args, io, s) => {
        const { opt, rest } = optionen(args);
        if (!rest.length) { io.fehler(`${T('Nutzung')}: rm [-r] pfad …`); return 2; }
        const dm = await FS.dm();
        let code = 0, anzahl = 0;
        for (const ziel of rest) {
            const alle = await FS.alle();
            const knoten = await FS.finden(FS.normal(s.cwd, ziel), alle);
            if (!knoten) { if (!opt.f) { io.fehler(`rm: ${ziel}: ${T('gibt es nicht')}`); code = 1; } continue; }
            if (!knoten.e) { io.fehler(`rm: ${ziel}: ${T('nur lesen')}`); code = 1; continue; }
            if (knoten.art === 'ordner' && !opt.r && !opt.R) { io.fehler(`rm: ${ziel}: ${T('ist ein Ordner (rm -r)')}`); code = 1; continue; }
            const jetzt = Date.now();
            const weg = async e => {
                e.trashedAt = jetzt;
                e.modifiedAt = jetzt;
                await dm.write(e);
                for (const kind of alle.filter(x => x.parentId === e.id)) await weg(kind);
            };
            await weg(knoten.e);
            anzahl++;
        }
        if (anzahl) io.zeile([[T(anzahl === 1 ? '1 Eintrag liegt jetzt im Papierkorb (Datein → Papierkorb).' : `${anzahl} Einträge liegen jetzt im Papierkorb (Datein → Papierkorb).`), 'k-leise']]);
        await FS.geaendert();
        return code;
    });

    befehl(['mv'], 'Umbenennen oder verschieben', 'mv quelle … ziel', async (args, io, s) => {
        if (args.length < 2) { io.fehler(`${T('Nutzung')}: mv quelle … ziel`); return 2; }
        const dm = await FS.dm();
        const alle = await FS.alle();
        const zielPfad = args[args.length - 1];
        const ziel = await FS.finden(FS.normal(s.cwd, zielPfad), alle);
        const inOrdner = ziel && ['wurzel', 'ordner'].includes(ziel.art);
        if (args.length > 2 && !inOrdner) { io.fehler(`mv: ${zielPfad}: ${T('ist kein Ordner')}`); return 1; }
        let code = 0;
        for (const q of args.slice(0, -1)) {
            const quelle = await FS.finden(FS.normal(s.cwd, q), alle);
            if (!quelle?.e) { io.fehler(`mv: ${q}: ${T(quelle ? 'nur lesen' : 'gibt es nicht')}`); code = 1; continue; }
            let parentId, name;
            if (inOrdner) {
                parentId = ziel.art === 'wurzel' ? null : ziel.e.id;
                name = quelle.e.name;
                // nicht in sich selbst verschieben
                for (let p = parentId; p; p = alle.find(e => e.id === p)?.parentId) {
                    if (p === quelle.e.id) { io.fehler(`mv: ${q}: ${T('kann nicht in sich selbst verschoben werden')}`); parentId = undefined; break; }
                }
                if (parentId === undefined) { code = 1; continue; }
            } else {
                if (ziel) { io.fehler(`mv: ${zielPfad}: ${T('gibt es schon')}`); code = 1; continue; }
                try { ({ parentId, name } = await FS.elternUndName(s.cwd, zielPfad, alle)); } catch (f) { io.fehler(`mv: ${f.message}`); code = 1; continue; }
            }
            if (alle.some(e => e.parentId === parentId && e.name === name && e.id !== quelle.e.id)) { io.fehler(`mv: ${name}: ${T('gibt es dort schon')}`); code = 1; continue; }
            Object.assign(quelle.e, { parentId, name, modifiedAt: Date.now() });
            await dm.write(quelle.e);
        }
        await FS.geaendert();
        return code;
    });

    befehl(['cp'], 'Datei kopieren', 'cp quelle ziel', async (args, io, s) => {
        if (args.length !== 2) { io.fehler(`${T('Nutzung')}: cp quelle ziel`); return 2; }
        const dm = await FS.dm();
        const alle = await FS.alle();
        const quelle = await FS.finden(FS.normal(s.cwd, args[0]), alle);
        if (!quelle || FS.istOrdner(quelle)) { io.fehler(`cp: ${args[0]}: ${T(quelle ? 'Ordner kopieren geht noch nicht' : 'gibt es nicht')}`); return 1; }
        const blob = quelle.e?.blob || quelle.blob;
        const quellName = quelle.e?.name || quelle.pfad.split('/').pop();
        const ziel = await FS.finden(FS.normal(s.cwd, args[1]), alle);
        let parentId, name;
        if (ziel && ['wurzel', 'ordner'].includes(ziel.art)) { parentId = ziel.art === 'wurzel' ? null : ziel.e.id; name = quellName; }
        else if (ziel) { io.fehler(`cp: ${args[1]}: ${T('gibt es schon')}`); return 1; }
        else ({ parentId, name } = await FS.elternUndName(s.cwd, args[1], alle));
        if (alle.some(e => e.parentId === parentId && e.name === name)) { io.fehler(`cp: ${name}: ${T('gibt es dort schon')}`); return 1; }
        await dm.write({ id: dm.id(), accountId: dm.accountId(), parentId, name, kind: 'file', mime: blob.type || mimeFuer(name), size: blob.size, blob, modifiedAt: Date.now(), trashedAt: null });
        await FS.geaendert();
        return 0;
    });

    befehl(['tree'], 'Ordner als Baum', 'tree [pfad]', async (args, io, s) => {
        const alle = await FS.alle();
        const start = await FS.finden(FS.normal(s.cwd, args[0] || '.'), alle);
        if (!FS.istOrdner(start)) { io.fehler(`tree: ${args[0] || '.'}: ${T('ist kein Ordner')}`); return 1; }
        let ordner = 0, dateien = 0;
        io.zeile([[args[0] || '.', 'k-akzent fett']]);
        const gehen = async (knoten, vor, tiefe) => {
            if (tiefe > 12) return;
            const kinder = (await FS.kinder(knoten, alle)).filter(k => !k.name.startsWith('.') && !(knoten.art === 'wurzel' && k.virtuell));
            for (const [i, k] of kinder.entries()) {
                const letzter = i === kinder.length - 1;
                io.zeile([[`${vor}${letzter ? '└── ' : '├── '}`, 'k-leise'], [k.name, k.ordner ? 'k-akzent fett' : typKlasse(k.name)]]);
                if (k.ordner) {
                    ordner++;
                    const kind = await FS.finden([...knoten.segs, k.name], alle);
                    if (kind) await gehen(kind, `${vor}${letzter ? '    ' : '│   '}`, tiefe + 1);
                } else dateien++;
            }
        };
        await gehen(start, '', 0);
        io.zeile('');
        io.zeile([[`${ordner} ${T(ordner === 1 ? 'Ordner' : 'Ordner')}, ${dateien} ${T(dateien === 1 ? 'Datei' : 'Dateien')}`, 'k-leise']]);
        return 0;
    });

    befehl(['open', 'xdg-open'], 'Datei mit der passenden App öffnen (open . = Datein)', 'open pfad', async (args, io, s) => {
        const ziel = args[0] || '.';
        const knoten = await FS.finden(FS.normal(s.cwd, ziel));
        if (!knoten) { io.fehler(`open: ${ziel}: ${T('gibt es nicht')}`); return 1; }
        if (FS.istOrdner(knoten)) {
            if (knoten.art === 'mods' || knoten.art === 'modordner') { window.openModLoader?.(); return 0; }
            await io.ui.oeffneDatein(knoten.art === 'ordner' ? knoten.e.id : null);
            return 0;
        }
        if (!knoten.e) { io.fehler(`open: ${ziel}: ${T('Dateien aus Mods kann man nur mit cat lesen')}`); return 1; }
        // Code und Text öffnet Astrie Code, alles andere die passende App
        if (/\.(lua|js|mjs|java|cs|csproj|cpp|cc|cxx|hpp|h|json|md|txt|kts|gradle|xml|css|html?|ya?ml|toml|ini|sh)$/i.test(knoten.e.name) && window.openCode) {
            await window.openCode(FS.text(knoten.segs));
            return 0;
        }
        const dm = await FS.dm();
        await dm.openFile(knoten.e);
        return 0;
    });

    befehl(['code', 'idea', 'rider', 'codium', 'vim', 'nvim', 'nano', 'vi'], 'Datei oder Projekt in Astrie Code öffnen (code . = dieser Ordner)', 'code [pfad]', async (args, io, s) => {
        if (!window.openCode) { io.fehler(`code: ${T('Astrie Code ist nicht verfügbar')}`); return 1; }
        const segs = FS.normal(s.cwd, args[0] || '.');
        const knoten = await FS.finden(segs);
        if (!knoten && args[0]) {
            // neue Datei wie bei vim/nano: anlegen und öffnen
            const ziel = await FS.elternUndName(s.cwd, args[0]);
            await FS.schreiben(ziel, '');
            await FS.geaendert();
        } else if (!knoten || !['wurzel', 'ordner', 'datei'].includes(knoten.art)) {
            io.fehler(`code: ${args[0] || '.'}: ${T('gibt es nicht')}`);
            return 1;
        }
        if (knoten?.art === 'wurzel') { await window.openCode(); return 0; }
        await window.openCode(FS.text(segs));
        return 0;
    });

    befehl(['history'], 'Verlauf der Befehle (-c löscht)', 'history [-c]', async (args, io, s) => {
        if (args[0] === '-c') { s.verlauf.length = 0; s.verlaufGeaendert?.(); return 0; }
        s.verlauf.forEach((z, i) => io.zeile([[String(i + 1).padStart(5), 'k-leise'], [`  ${z}`, '']]));
        return 0;
    });

    befehl(['date'], 'Datum und Uhrzeit', 'date', async (args, io) => {
        io.zeile(new Date().toLocaleString(window.Sprache?.locale || 'de-DE', { dateStyle: 'full', timeStyle: 'medium' }));
        return 0;
    });

    befehl(['uptime'], 'Seit wann AstrieOS läuft', 'uptime', async (args, io) => {
        io.zeile(`${new Date().toTimeString().slice(0, 8)}  ${T('läuft seit')} ${dauer(performance.now() - START)}`);
        return 0;
    });

    befehl(['whoami'], 'Dein Konto', 'whoami', async (args, io) => { io.zeile(nutzer()); return 0; });

    befehl(['uname'], 'System (-a alles)', 'uname [-a]', async (args, io) => {
        io.zeile(args.includes('-a') ? `AstrieOS astrie ${version()} re:ive ${navigator.platform || 'web'} ${window.Orbit?.aktiv ? 'Orbit' : 'Re-ive!'}` : 'AstrieOS');
        return 0;
    });

    befehl(['hostname'], 'Name des Rechners', 'hostname', async (args, io) => { io.zeile('astrie'); return 0; });

    befehl(['sleep'], 'Warten (Sekunden)', 'sleep sekunden', async (args, io) => {
        await warten(Math.min(3600, Number(args[0]) || 1) * 1000, io.signal);
        return 0;
    });

    befehl(['exit', 'logout'], 'Diesen Bereich schließen', 'exit', async (args, io) => { io.ui.schliessen(); return 0; });

    // ------------------------------------------------------------------ astriefetch

    const LOGO = [
        '        ✦        ',
        '       /▲\\       ',
        '      / ▲ \\      ',
        '     /  ▲  \\     ',
        '    /  ▲▲▲  \\    ',
        '   / ▲▲   ▲▲ \\   ',
        '  /▲▲   ✦   ▲▲\\  ',
        ' /▲▲▲▲▲▲▲▲▲▲▲▲▲\\ '
    ];

    const jetztLied = () => {
        const mp = window.Mediaplayer;
        const track = mp?.tracks?.[mp.currentIndex];
        if (!track) return null;
        return { titel: track.title || '', kuenstler: track.artist || '', spielt: mp.audio ? !mp.audio.paused : false };
    };

    befehl(['astriefetch', 'neofetch', 'fastfetch'], 'Systeminfo mit Logo', 'astriefetch', async (args, io) => {
        const n = nutzer();
        const mods = window.AstrieMods?.liste?.() || [];
        const laufen = mods.filter(m => m.zustand === 'laeuft').length;
        const lied = jetztLied();
        const mem = performance.memory;
        const oberflaeche = window.AstrieInfo?.oberflaeche?.() || (window.Orbit?.aktiv ? 'Orbit' : 'Re-ive!');
        const infos = [
            [[n, 'k-akzent fett'], ['@', ''], ['astrie', 'k-akzent fett']],
            [['─'.repeat(n.length + 7), 'k-leise']],
            ['OS', `AstrieOS re:ive ${version()}`],
            ['Oberfläche', oberflaeche],
            ['Shell', 'ash · Lua 5.4'],
            ['Mods', `${mods.length} ${T('installiert')} · ${laufen} ${T('laufen')}`],
            ['Browser', (navigator.userAgent.match(/(Firefox|Edg|Chrome|Safari)\/[\d.]+/)?.[0] || 'Web').replace('Edg', 'Edge')],
            ['Bildschirm', `${screen.width}×${screen.height} @${window.devicePixelRatio || 1}x`],
            ['Sprache', window.Sprache?.locale || navigator.language],
            ['Uptime', dauer(performance.now() - START)],
            ...(lied ? [['Musik', `♪ ${lied.titel}${lied.kuenstler ? ` – ${lied.kuenstler}` : ''}`]] : []),
            ...(mem ? [['Speicher', `${groesse(mem.usedJSHeapSize)} / ${groesse(mem.jsHeapSizeLimit)}`]] : [])
        ].map(z => (Array.isArray(z[0]) ? z : [[`${T(z[0])}`.padEnd(11), 'k-akzent'], [z[1], '']]));
        infos.push([]);
        infos.push(['k-f1', 'k-f2', 'k-f3', 'k-f4', 'k-f5', 'k-f6'].map(k => ['███', k]));
        const zeilen = Math.max(LOGO.length, infos.length);
        for (let i = 0; i < zeilen; i++) {
            io.zeile([[LOGO[i] || ' '.repeat(LOGO[0].length), 'k-akzent fett'], ['  ', ''], ...(infos[i] || [])]);
        }
        return 0;
    });

    befehl(['np'], 'Was gerade läuft (Mediaplayer)', 'np', async (args, io) => {
        const lied = jetztLied();
        if (!lied) { io.zeile([[T('Gerade läuft nichts.'), 'k-leise']]); return 1; }
        io.zeile([[lied.spielt ? '▶ ' : '⏸ ', 'k-akzent'], [lied.titel, 'fett'], [lied.kuenstler ? ` – ${lied.kuenstler}` : '', 'k-leise']]);
        return 0;
    });

    // ------------------------------------------------------------------ Apps

    const appListe = () => (window.Menue?.apps?.() || []).filter(a => a.los);

    befehl(['apps'], 'Alle Apps', 'apps', async (args, io) => {
        const apps = appListe();
        if (!apps.length) { io.fehler(T('Keine Apps gefunden.')); return 1; }
        apps.forEach(a => io.zeile([[a.id.padEnd(16), 'k-gruen'], [T(a.name), 'fett'], [a.info ? `  ${T(a.info)}` : '', 'k-leise']]));
        io.zeile([[T('Starten mit: start <app>'), 'k-leise']]);
        return 0;
    });

    befehl(['start'], 'Eine App öffnen', 'start app', async (args, io) => {
        const name = (args[0] || '').toLowerCase();
        if (!name) { io.fehler(`${T('Nutzung')}: start app  (${T('Liste')}: apps)`); return 2; }
        const app = appListe().find(a => a.id === name) || appListe().find(a => a.name.toLowerCase() === name)
            || appListe().find(a => a.name.toLowerCase().startsWith(name) || a.id.startsWith(name));
        if (!app) { io.fehler(`start: ${args[0]}: ${T('App gibt es nicht (Liste: apps)')}`); return 1; }
        app.los();
        return 0;
    });

    // ------------------------------------------------------------------ top

    const top = async (args, io) => {
        const b = io.block();
        let bilder = 0, fps = 0, letzte = performance.now(), rafId = 0;
        const zaehlen = jetzt => {
            bilder++;
            if (jetzt - letzte >= 1000) { fps = Math.round(bilder * 1000 / (jetzt - letzte)); bilder = 0; letzte = jetzt; }
            rafId = requestAnimationFrame(zaehlen);
        };
        rafId = requestAnimationFrame(zaehlen);
        const balken = (anteil, breite = 22) => {
            const n = Math.round(Math.max(0, Math.min(1, anteil)) * breite);
            return [['█'.repeat(n), anteil > 0.85 ? 'k-rot' : anteil > 0.6 ? 'k-gelb' : 'k-gruen'], ['░'.repeat(breite - n), 'k-leise']];
        };
        const zeichnen = () => {
            const mem = performance.memory;
            const fenster = Object.values(window.WindowManager?.windows || {});
            const mods = window.AstrieMods?.liste?.() || [];
            const lied = jetztLied();
            const ziel = Number(window.RenderKern?.fpsLimit) || 60;
            const zeilen = [
                [['astrie top', 'k-akzent fett'], [` – ${new Date().toTimeString().slice(0, 8)} · ${T('läuft seit')} ${dauer(performance.now() - START)} · `, 'k-leise'], [T('q oder Strg+C beendet'), 'k-leise']],
                [],
                [['FPS      ', 'k-akzent'], ...balken(fps / Math.max(ziel, fps, 1)), [` ${fps}`, 'fett']],
                ...(mem ? [[['Speicher ', 'k-akzent'], ...balken(mem.usedJSHeapSize / mem.jsHeapSizeLimit), [` ${groesse(mem.usedJSHeapSize)}`, 'fett']]] : []),
                [['Fenster  ', 'k-akzent'], [`${fenster.length} ${T('offen')}${fenster.filter(f => f.minimized).length ? ` · ${fenster.filter(f => f.minimized).length} ${T('minimiert')}` : ''}`, '']],
                ...(lied ? [[['Musik    ', 'k-akzent'], [`${lied.spielt ? '▶' : '⏸'} ${lied.titel}`, '']]] : []),
                [],
                [[`${'MOD'.padEnd(26)}${'SPRACHE'.padEnd(10)}STATUS`, 'k-leise fett']]
            ];
            if (!mods.length) zeilen.push([[T('Keine Mods installiert – apk -Ss zum Suchen.'), 'k-leise']]);
            mods.slice(0, 14).forEach(m => {
                const k = { laeuft: 'k-gruen', fehler: 'k-rot', wartet: 'k-gelb' }[m.zustand] || 'k-leise';
                zeilen.push([[m.id.slice(0, 25).padEnd(26), m.zustand === 'laeuft' ? 'fett' : ''], [(window.AstrieMods?.SPRACHEN?.[m.paket?.manifest?.sprache] || m.paket?.manifest?.sprache || '?').padEnd(10), 'k-blau'], [T(m.status || m.zustand), k]]);
            });
            b.setzen(zeilen);
        };
        try {
            zeichnen();
            while (!io.signal.aborted) {
                const taste = await io.taste?.(1000);
                if (taste === 'q' || taste === 'Q') break;
                zeichnen();
            }
        } catch (fehler) {
            if (!(fehler instanceof Abbruch)) throw fehler;
        } finally {
            cancelAnimationFrame(rafId);
        }
        return 0;
    };
    befehl(['top', 'htop', 'btop'], 'Live: FPS, Speicher, Fenster und Mods', 'top', top);

    // ------------------------------------------------------------------ lua

    befehl(['lua'], 'Lua 5.4 ausprobieren (ohne Datei: interaktiv)', 'lua [datei.lua | -e code]', async (args, io, s) => {
        if (args[0] === '-e') {
            if (!args[1]) { io.fehler(`${T('Nutzung')}: lua -e 'print(1 + 2)'`); return 2; }
            return io.ui.lua({ code: args.slice(1).join(' '), name: '-e' });
        }
        if (args[0]) {
            const knoten = await FS.finden(FS.normal(s.cwd, args[0]));
            if (!knoten || FS.istOrdner(knoten)) { io.fehler(`lua: ${args[0]}: ${T(knoten ? 'ist ein Ordner' : 'gibt es nicht')}`); return 1; }
            return io.ui.lua({ code: await FS.lesen(knoten), name: args[0] });
        }
        return io.ui.lua(null);
    });

    // ------------------------------------------------------------------ apk

    const apkHilfe = io => {
        io.zeile([['apk', 'k-akzent fett'], [` – ${T('Pakete (Mods) aus der Modding Bibliothek, wie pacman')}`, '']]);
        [
            ['apk -Ss [suche]', 'In der Bibliothek suchen (GitHub + GitLab)'],
            ['apk -S name …', 'Installieren'],
            ['apk -R name …', 'Entfernen'],
            ['apk -Q', 'Installierte Pakete'],
            ['apk -Qi name', 'Infos zu einem Paket'],
            ['apk -Qu', 'Welche Updates es gibt'],
            ['apk -Syu', 'Liste neu laden und alles aktualisieren']
        ].forEach(([a, b]) => io.zeile([[`  ${a.padEnd(18)}`, 'k-gruen'], [T(b), '']]));
    };

    const sync = async (io, neu) => {
        io.zeile([[':: ', 'k-blau fett'], [T('Synchronisiere Paketquellen …'), 'fett']]);
        const repos = await Pakete.liste({ neu });
        const gh = repos.filter(r => r.plattform === 'github').length;
        io.zeile([[' github'.padEnd(12), ''], [`${gh} ${T('Pakete')}`, 'k-leise']]);
        io.zeile([[' gitlab'.padEnd(12), ''], [`${repos.length - gh} ${T('Pakete')}`, 'k-leise']]);
        return repos;
    };

    const updates = repos => repos.map(r => ({ r, m: Pakete.installiert(r) }))
        .filter(({ r, m }) => m && r.detail?.release?.tag && m.paket?.quelle?.tag && m.paket.quelle.tag !== r.detail.release.tag);

    const bestaetigen = async (io, text) => {
        const antwort = (await io.frage(`${text} [J/n] `)).trim().toLowerCase();
        return !antwort || ['j', 'ja', 'y', 'yes'].includes(antwort);
    };

    befehl(['apk', 'pacman'], 'Pakete (Mods) suchen, installieren, entfernen', 'apk -Ss | -S | -R | -Q | -Qu | -Syu', async (args, io) => {
        const [op, ...namen] = args;
        if (!op || ['-h', '--help', 'help'].includes(op)) { apkHilfe(io); return op ? 0 : 1; }
        const mods = () => window.AstrieMods?.liste?.() || [];

        if (op === '-Q' || op === '-Qi') {
            if (op === '-Qi') {
                const m = mods().find(x => x.id === namen[0]) || mods().find(x => x.id.toLowerCase() === String(namen[0] || '').toLowerCase());
                if (!m) { io.fehler(`apk: ${namen[0] || ''}: ${T('nicht installiert')}`); return 1; }
                const man = m.paket?.manifest || {};
                const q = m.paket?.quelle;
                [
                    ['Name', man.name || m.id], ['ID', m.id], ['Version', man.version || '–'], ['Autor', man.autor || man.author || '–'],
                    ['Sprache', window.AstrieMods?.SPRACHEN?.[man.sprache] || man.sprache || '–'], ['Beschreibung', man.beschreibung || '–'],
                    ['Erlaubnisse', (man.erlaubnisse || []).map(e => T(window.AstrieMods?.ERLAUBNISSE?.[e]?.name || e)).join(', ') || T('keine')],
                    ['Quelle', q ? `${q.plattform}/${q.repo} @ ${q.tag}` : T('aus einer Datei')],
                    ['Status', T(m.status || m.zustand)]
                ].forEach(([a, b]) => io.zeile([[T(a).padEnd(14), 'k-akzent'], [`: ${b}`, '']]));
                return 0;
            }
            if (!mods().length) { io.zeile([[T('Keine Pakete installiert. Suchen mit: apk -Ss'), 'k-leise']]); return 0; }
            mods().forEach(m => io.zeile([[m.id, 'fett'], [` ${m.paket?.quelle?.tag || m.paket?.manifest?.version || ''}`, 'k-gruen'], [m.zustand === 'aus' ? ` [${T('aus')}]` : '', 'k-leise']]));
            return 0;
        }

        if (op === '-Ss') {
            const repos = await Pakete.liste();
            const such = namen.join(' ').toLowerCase();
            const treffer = repos.filter(r => !such || [r.name, Pakete.name(r), r.beschreibung, r.detail?.manifest?.beschreibung, ...(r.themen || r.topics || [])]
                .filter(Boolean).join(' ').toLowerCase().includes(such));
            if (!treffer.length) { io.zeile([[T('Nichts gefunden.'), 'k-leise']]); return 1; }
            treffer.forEach(r => {
                const inst = Pakete.installiert(r);
                io.zeile([[`${r.plattform}/`, 'k-blau'], [Pakete.name(r), 'fett'], [` ${Pakete.version(r)}`, 'k-gruen'],
                    [r.detail && !r.detail.release ? ` [${T('kein Release')}]` : '', 'k-gelb'], [inst ? ` [${T('installiert')}]` : '', 'k-akzent']]);
                const text = r.detail?.manifest?.beschreibung || r.beschreibung;
                if (text) io.zeile([[`    ${text}`, 'k-leise']]);
            });
            return 0;
        }

        if (op === '-S' || op === '-Sy') {
            if (!namen.length) { io.fehler(`${T('Nutzung')}: apk -S name …`); return 2; }
            const repos = op === '-Sy' ? await sync(io, true) : await Pakete.liste();
            const gefunden = [];
            for (const n of namen) {
                const r = Pakete.finden(repos, n);
                if (!r) { io.fehler(`apk: ${n}: ${T('Paket nicht gefunden (apk -Ss zum Suchen)')}`); return 1; }
                if (!r.detail?.release) { io.fehler(`apk: ${n}: ${T('hat noch kein Release – nichts zu installieren')}`); return 1; }
                gefunden.push(r);
            }
            io.zeile([[':: ', 'k-blau fett'], [T('Löse Abhängigkeiten auf …'), 'fett']]);
            io.zeile('');
            io.zeile([[`${T('Pakete')} (${gefunden.length}) `, 'fett'], [gefunden.map(r => `${Pakete.name(r)}-${Pakete.version(r)}`).join('  '), '']]);
            io.zeile('');
            if (!await bestaetigen(io, `:: ${T('Installation fortsetzen?')}`)) { io.zeile(T('Abgebrochen.')); return 1; }
            let code = 0;
            for (const r of gefunden) {
                const b = io.block();
                b.setzen([[[`(${gefunden.indexOf(r) + 1}/${gefunden.length}) `, 'k-leise'], [`${T('lade')} ${Pakete.name(r)} …`, '']]]);
                const ok = await Pakete.installieren(r);
                b.setzen([[[`(${gefunden.indexOf(r) + 1}/${gefunden.length}) `, 'k-leise'], [Pakete.name(r), 'fett'], ok ? [` ${'█'.repeat(20)} 100%`, 'k-gruen'] : [` ${T('nicht installiert')}`, 'k-rot']]]);
                if (!ok) code = 1;
            }
            return code;
        }

        if (op === '-R' || op === '-Rs') {
            if (!namen.length) { io.fehler(`${T('Nutzung')}: apk -R name …`); return 2; }
            const weg = [];
            for (const n of namen) {
                const m = mods().find(x => x.id === n) || mods().find(x => x.id.toLowerCase() === n.toLowerCase());
                if (!m) { io.fehler(`apk: ${n}: ${T('nicht installiert')}`); return 1; }
                weg.push(m);
            }
            io.zeile([[`${T('Pakete')} (${weg.length}) `, 'fett'], [weg.map(m => m.id).join('  '), '']]);
            if (!await bestaetigen(io, `:: ${T('Diese Pakete entfernen?')}`)) { io.zeile(T('Abgebrochen.')); return 1; }
            for (const m of weg) {
                await window.AstrieMods.entfernen(m.id);
                io.zeile([[T('entfernt'), 'k-gruen'], [` ${m.id}`, '']]);
            }
            return 0;
        }

        if (op === '-Qu') {
            const liste = updates(await Pakete.liste());
            if (!liste.length) { io.zeile([[T('Alles aktuell.'), 'k-leise']]); return 1; }
            liste.forEach(({ r, m }) => io.zeile([[Pakete.name(r), 'fett'], [` ${m.paket.quelle.tag} → `, 'k-leise'], [r.detail.release.tag, 'k-gruen']]));
            return 0;
        }

        if (op === '-Syu' || op === '-Su') {
            const repos = await sync(io, op === '-Syu');
            io.zeile([[':: ', 'k-blau fett'], [T('Starte vollständige Systemaktualisierung …'), 'fett']]);
            const liste = updates(repos);
            if (!liste.length) { io.zeile([[' ', ''], [T('Es gibt nichts zu tun.'), '']]); return 0; }
            io.zeile('');
            liste.forEach(({ r, m }) => io.zeile([[`  ${Pakete.name(r)}`, 'fett'], [` ${m.paket.quelle.tag} → `, 'k-leise'], [r.detail.release.tag, 'k-gruen']]));
            io.zeile('');
            if (!await bestaetigen(io, `:: ${T('Installation fortsetzen?')}`)) { io.zeile(T('Abgebrochen.')); return 1; }
            let code = 0;
            for (const { r } of liste) {
                const ok = await Pakete.installieren(r);
                io.zeile([[ok ? '✓ ' : '✕ ', ok ? 'k-gruen' : 'k-rot'], [Pakete.name(r), 'fett']]);
                if (!ok) code = 1;
            }
            return code;
        }

        io.fehler(`apk: ${op}: ${T('unbekannte Option')}`);
        apkHilfe(io);
        return 2;
    });

    // ------------------------------------------------------------------ astrie

    befehl(['astrie'], 'AstrieOS steuern: mod, top, version', 'astrie mod [liste|an|aus|neustart|log] · astrie top · astrie version', async (args, io, s) => {
        const [was, unter, ...rest] = args;
        if (was === 'top') return top(rest, io);
        if (was === 'version' || was === '-v' || was === '--version') { io.zeile(`AstrieOS re:ive ${version()} · Mod-API ${window.AstrieMods?.API_VERSION ?? '?'}`); return 0; }
        if (was === 'mod' || was === 'mods') {
            const AM = window.AstrieMods;
            if (!AM) { io.fehler(T('Der Mod-Kern ist nicht geladen.')); return 1; }
            await AM.init?.();
            const finden = id => AM.liste().find(m => m.id === id) || AM.liste().find(m => m.id.toLowerCase() === String(id || '').toLowerCase());
            if (!unter || unter === 'liste' || unter === 'list') {
                if (!AM.liste().length) { io.zeile([[T('Keine Mods installiert.'), 'k-leise']]); return 0; }
                AM.liste().forEach(m => {
                    const k = { laeuft: 'k-gruen', fehler: 'k-rot', wartet: 'k-gelb' }[m.zustand] || 'k-leise';
                    io.zeile([[m.zustand === 'laeuft' ? '● ' : '○ ', k], [m.id.padEnd(24), 'fett'], [(AM.SPRACHEN[m.paket?.manifest?.sprache] || '').padEnd(11), 'k-blau'], [T(m.status || ''), k]]);
                });
                return 0;
            }
            const m = finden(rest[0]);
            if (!rest[0]) { io.fehler(`${T('Nutzung')}: astrie mod ${unter} <id>`); return 2; }
            if (!m) { io.fehler(`astrie: ${rest[0]}: ${T('Mod gibt es nicht')}`); return 1; }
            if (unter === 'an' || unter === 'on') { await AM.setAktiv(m.id, true); io.zeile([[T('an'), 'k-gruen'], [` ${m.id}`, '']]); return 0; }
            if (unter === 'aus' || unter === 'off') { await AM.setAktiv(m.id, false); io.zeile([[T('aus'), 'k-leise'], [` ${m.id}`, '']]); return 0; }
            if (unter === 'neustart' || unter === 'restart') { await AM.neuStarten(m.id); io.zeile([[T('neu gestartet'), 'k-gruen'], [` ${m.id}`, '']]); return 0; }
            if (unter === 'log') {
                if (!m.logs?.length) { io.zeile([[T('Noch nichts im Log.'), 'k-leise']]); return 0; }
                m.logs.slice(-40).forEach(l => {
                    const stufe = l.stufe || l.level || 'info';
                    io.zeile([[`${new Date(l.zeit || Date.now()).toTimeString().slice(0, 8)} `, 'k-leise'], [stufe.padEnd(7), stufe === 'fehler' ? 'k-rot' : stufe === 'warn' ? 'k-gelb' : 'k-blau'], [String(l.text ?? l), '']]);
                });
                return 0;
            }
            io.fehler(`astrie mod: ${unter}: ${T('unbekannt (liste, an, aus, neustart, log)')}`);
            return 2;
        }
        io.zeile([['astrie', 'k-akzent fett'], [` – ${T('AstrieOS steuern')}`, '']]);
        [['astrie mod [liste]', 'Mods mit Status'], ['astrie mod an|aus <id>', 'Mod ein- oder ausschalten'], ['astrie mod neustart <id>', 'Mod neu starten'],
            ['astrie mod log <id>', 'Log einer Mod'], ['astrie top', 'Live-Übersicht'], ['astrie version', 'Version']]
            .forEach(([a, b]) => io.zeile([[`  ${a.padEnd(26)}`, 'k-gruen'], [T(b), '']]));
        return was ? 2 : 0;
    });

    // ------------------------------------------------------------------ Ausführen

    async function argumente(tokens, s) {
        const aus = [];
        for (const t of tokens) {
            let w = t.w;
            if (w === '~' || w.startsWith('~/')) w = w; // Pfade verstehen ~ selbst
            if (t.glob) {
                const treffer = await FS.platzhalter(s.cwd, w).catch(() => []);
                if (treffer.length) { aus.push(...treffer); continue; }
            }
            aus.push(w);
        }
        return aus;
    }

    async function pipelineAusfuehren(kette, s, io) {
        const { pipeline, umleitung } = kette;
        let stdin = null;
        let code = 0;
        for (let i = 0; i < pipeline.length; i++) {
            const letzter = i === pipeline.length - 1;
            const args = await argumente(pipeline[i].args, s);
            const name = args.shift();
            // Variable setzen: NAME=wert
            if (/^[A-Za-z_]\w*=/.test(name) && !args.length) {
                const [k, ...v] = name.split('=');
                s.vars[k] = v.join('=');
                code = 0;
                continue;
            }
            const b = B[name];
            const sammeln = !letzter || umleitung;
            const gesammelt = [];
            const unterIo = sammeln ? {
                ...io,
                stdin,
                zeile: seg => gesammelt.push(Array.isArray(seg) ? seg.map(x => x[0]).join('') : String(seg ?? '')),
                raster: eintraege => eintraege.forEach(e => gesammelt.push(e[0])),
                block: () => { let letzte = []; gesammelt.push(() => letzte); return { setzen: z => { letzte = z.map(seg => seg.map(x => x[0]).join('')); } }; },
                frage: async () => 'j',
                taste: null
            } : { ...io, stdin };
            if (!b) {
                io.fehler(`ash: ${name}: ${T('Befehl nicht gefunden')}${aehnlich(name)}`);
                return 127;
            }
            try {
                code = await b.lauf(args, unterIo, s) ?? 0;
            } catch (fehler) {
                if (fehler instanceof Abbruch || io.signal.aborted) throw new Abbruch();
                io.fehler(`${name}: ${fehler.message || fehler}`);
                code = 1;
            }
            const text = gesammelt.flatMap(z => (typeof z === 'function' ? z() : [z]));
            if (sammeln && !letzter) stdin = text;
            if (letzter && umleitung) {
                try {
                    const alle = await FS.alle();
                    const ziel = await FS.elternUndName(s.cwd, umleitung.pfad, alle);
                    if (ziel.segs[0] === 'mods' && ziel.eltern.art !== 'ordner') throw new Error(T('nur lesen'));
                    await FS.schreiben(ziel, text.length ? `${text.join('\n')}\n` : '', { anhaengen: umleitung.anhaengen }, alle);
                    await FS.geaendert();
                } catch (fehler) {
                    io.fehler(`ash: ${umleitung.pfad}: ${fehler.message}`);
                    code = 1;
                }
            }
        }
        return code;
    }

    function aehnlich(name) {
        const namen = Object.keys(B);
        const abstand = (a, b) => {
            const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
            for (let j = 1; j <= b.length; j++) d[0][j] = j;
            for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            return d[a.length][b.length];
        };
        const bester = namen.map(n => [n, abstand(name, n)]).sort((a, b) => a[1] - b[1])[0];
        if (bester && bester[1] <= 2) return ` – ${T('meintest du')} „${bester[0]}“?`;
        if (/^(sudo|doas)$/.test(name)) return ` – ${T('hier bist du schon der Chef :)')}`;
        if (/^(pip|npm|apt|apt-get|dnf|yay|paru|brew)$/.test(name)) return ` – ${T('Pakete gibt es hier mit')} apk`;
        if (/^(emacs|micro|helix|hx|kate|gedit|subl)$/.test(name)) return ` – ${T('Editor')}: code ${T('(Astrie Code)')}`;
        return ` – ${T('alle Befehle')}: help`;
    }

    const KonsoleShell = {
        Abbruch,
        FS,
        befehle: B,

        sitzung(verlauf = []) {
            return {
                cwd: [], vorher: [], code: 0, verlauf,
                vars: { HOME: '~', USER: nutzer(), SHELL: 'ash', HOSTNAME: 'astrie' }
            };
        },

        async ausfuehren(s, zeile, io) {
            s.vars.USER = nutzer();
            s.vars.PWD = FS.text(s.cwd);
            let ketten;
            try {
                ketten = gliedern(zerlegen(zeile, s.vars, s.code));
            } catch (fehler) {
                io.fehler(`ash: ${fehler.message}`);
                return (s.code = 2);
            }
            let code = s.code;
            for (const kette of ketten) {
                if (kette.verbinder === '&&' && code !== 0) continue;
                if (kette.verbinder === '||' && code === 0) continue;
                try {
                    code = await pipelineAusfuehren(kette, s, io);
                } catch (fehler) {
                    if (fehler instanceof Abbruch) { code = 130; break; }
                    io.fehler(`ash: ${fehler.message || fehler}`);
                    code = 1;
                }
            }
            s.code = code;
            return code;
        },

        /** Tab: Befehl (erstes Wort) oder Pfad vervollständigen */
        async vervollstaendigen(s, vor) {
            const m = vor.match(/(^|[\s|;&>])([^\s|;&>]*)$/);
            const wort = m ? m[2] : '';
            const start = vor.length - wort.length;
            const davor = vor.slice(0, start).trim();
            const erstes = !davor || /[|;&]$/.test(davor);
            if (erstes && !wort.includes('/')) {
                return { start, kandidaten: [...new Set(Object.keys(B))].filter(n => n.startsWith(wort)).sort() };
            }
            // apk -S / -R / astrie mod … <id>: Paket- bzw. Mod-Namen
            if (/^(apk|pacman)\s+-R\w*$|^astrie\s+mod\s+(an|aus|neustart|log)$|^(apk|pacman)\s+-Qi$/.test(davor)) {
                return { start, kandidaten: (window.AstrieMods?.liste?.() || []).map(x => x.id).filter(n => n.startsWith(wort)).sort() };
            }
            if (/^(apk|pacman)\s+-S\w*$/.test(davor)) {
                const repos = window.ModBibliothek?.repos || [];
                return { start, kandidaten: repos.map(r => Pakete.name(r)).filter(n => n.toLowerCase().startsWith(wort.toLowerCase())).sort() };
            }
            if (/^start$/.test(davor)) return { start, kandidaten: appListe().map(a => a.id).filter(n => n.startsWith(wort)).sort() };
            const schnitt = wort.lastIndexOf('/');
            const ordnerTeil = schnitt >= 0 ? wort.slice(0, schnitt + 1) : '';
            const rest = schnitt >= 0 ? wort.slice(schnitt + 1) : wort;
            const knoten = await FS.finden(FS.normal(s.cwd, ordnerTeil || '.')).catch(() => null);
            if (!FS.istOrdner(knoten)) return { start, kandidaten: [] };
            const nurOrdner = /^cd$/.test(davor);
            const kinder = (await FS.kinder(knoten)).filter(k => k.name.toLowerCase().startsWith(rest.toLowerCase()) && (!nurOrdner || k.ordner)
                && (rest.startsWith('.') || !k.name.startsWith('.')));
            const maske = name => name.replace(/([\s'"\\|;&>$*?])/g, '\\$1');
            return { start, kandidaten: kinder.map(k => ordnerTeil + maske(k.name) + (k.ordner ? '/' : '')) };
        }
    };

    window.KonsoleShell = KonsoleShell;
})();
