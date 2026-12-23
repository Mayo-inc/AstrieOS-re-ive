/* AstrieOS – Lyrics-Effekte: zerlegt eine Liedzeile in Wörter und Buchstaben und bewegt sie einzeln.
 * Gezeigt wird in Untertitel_system.js, eingestellt im Lyrics-Fenster (Apps/Lyrics_studio.js), gespeichert in lyricsStil.effekt (Lyrics.js).
 *
 * Wer bewegt was, damit sich nichts in die Quere kommt:
 *   Rein und Raus     transform, opacity, filter   an den Einheiten (Buchstaben, Wörter oder ganze Zeile)
 *   Dauerhaft         translate, rotate, color     an den Buchstaben, am Handy und in langen Zeilen an den Wörtern
 *   Beim Singen       Klassen .g (gesungen), .jetzt, .war
 *   Bass              scale an der ganzen Zeile */
window.LyricsEffekte = (() => {
    const LISTEN = {
        rein: ['aus', 'tippen', 'welle', 'fallen', 'zoom', 'drehen', 'glitch', 'unschaerfe', 'fliegen'],
        singen: ['aus', 'karaoke', 'huepfen', 'leuchten', 'verblassen'],
        dauer: ['aus', 'schweben', 'wackeln', 'puls', 'regenbogen', 'neon'],
        raus: ['aus', 'sanft', 'zerfallen', 'wegwehen', 'schmelzen', 'zoom'],
        teile: ['buchstaben', 'woerter', 'zeile'],
        richtung: ['links', 'rechts', 'mitte', 'zufall']
    };
    /** [Standard, kleinster, größter Wert] */
    const ZAHLEN = { tempo: [100, 40, 250], staerke: [100, 0, 200], versatz: [35, 0, 120], bass: [100, 0, 200], leuchten: [0, 0, 100], umriss: [0, 0, 8], neigung: [0, -20, 20], abstand: [0, -5, 40] };
    const FARBEN = ['verlauf', 'singfarbe'];
    const HEX = /^#[0-9a-f]{6}$/i, SCHRIFT = /^[dgf]:[^"\\<>{};]{1,80}$/;

    /** Nimmt nur an, was es gibt: Die Werte kommen auch aus geteilten Codes. */
    function saeubern(e) {
        e = e && typeof e === 'object' ? e : {};
        const aus = {};
        for (const [k, l] of Object.entries(LISTEN)) aus[k] = l.includes(e[k]) ? e[k] : l[0];
        for (const [k, [std, min, max]] of Object.entries(ZAHLEN)) { const n = typeof e[k] === 'number' && Number.isFinite(e[k]) ? e[k] : std; aus[k] = Math.max(min, Math.min(max, n)); }
        for (const k of FARBEN) aus[k] = typeof e[k] === 'string' && HEX.test(e[k]) ? e[k].toLowerCase() : '';
        aus.schriftart = typeof e.schriftart === 'string' && SCHRIFT.test(e.schriftart) ? e.schriftart : '';
        return aus;
    }
    const STANDARD = Object.freeze(saeubern());
    const unterschied = e => Object.fromEntries(Object.entries(saeubern(e)).filter(([k, w]) => w !== STANDARD[k]));

    /** Braucht die Zeile Einzelteile? Die Schriftart allein nicht. */
    const aktiv = e => Boolean(e) && (['rein', 'singen', 'dauer', 'raus'].some(k => e[k] !== 'aus') || ['leuchten', 'umriss', 'neigung', 'abstand'].some(k => e[k] !== 0) || Boolean(e.verlauf));
    const ruhig = () => Boolean(window.Animationen?.ruhig?.()) || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const klein = () => document.documentElement.classList.contains('touch');

    // ================================================================== Code zum Teilen

    function code(e) {
        const x = unterschied(e);
        if (x.schriftart?.startsWith('f:')) delete x.schriftart;             // eigene Schriftdateien gibt es nur hier
        return `LY1.${btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(x)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
    }
    /** → Effekt oder null */
    function ausCode(text) {
        const m = String(text || '').trim().match(/^LY1\.([\w-]{2,2000})$/);
        if (!m) return null;
        try {
            const x = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
            if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
            const e = saeubern(x);
            if (e.schriftart.startsWith('f:')) e.schriftart = '';
            return e;
        } catch { return null; }
    }

    // ================================================================== Text zerlegen

    const OHNE_LEERZEICHEN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
    /** Schriften, deren Buchstaben zusammenhängen. Einzeln gezeigt wären sie falsch geschrieben. */
    const VERBUNDEN = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}\p{Script=Mongolian}]/u;
    const teiler = art => { try { return new Intl.Segmenter(undefined, { granularity: art }); } catch { return null; } };
    const nachZeichen = teiler('grapheme'), nachWort = teiler('word');
    const zeichen = t => (nachZeichen ? [...nachZeichen.segment(t)].map(s => s.segment) : [...t]);

    /** → [{ text, ab }], ab = Stelle im Text */
    function woerter(text) {
        const aus = [];
        for (const m of text.matchAll(/\S+/g)) {
            if (!nachWort || !OHNE_LEERZEICHEN.test(m[0])) { aus.push({ text: m[0], ab: m.index }); continue; }
            let neu = true;
            for (const s of nachWort.segment(m[0])) {
                // Satzzeichen bleiben beim Wort davor
                if (!neu && !s.isWordLike) aus.at(-1).text += s.segment;
                else aus.push({ text: s.segment, ab: m.index + s.index });
                neu = false;
            }
        }
        return aus;
    }

    /** Wann ist welche Stelle dran? Mit echten Wortzeiten ([[zeit, stelle], …] aus der .lrc) genau, sonst nach Länge geschätzt. */
    function zeitplan(text, { von = 0, dauer = 4, worte = null } = {}) {
        const n = Math.max(1, text.length);
        let punkte;
        if (worte?.length) {
            punkte = worte.map(([zeit, ab]) => [zeit, ab]);
            const [zeit, ab] = punkte.at(-1);
            if (ab < n) punkte.push([zeit + Math.min((n - ab) * 0.09, Math.max(0.2, von + dauer - zeit)), n]);
        } else punkte = [[von, 0], [von + Math.max(0.3, Math.min(dauer * 0.9, 0.6 + n * 0.11)), n]];
        return stelle => {
            let i = 0;
            while (i + 2 < punkte.length && punkte[i + 1][1] <= stelle) i++;
            const [z0, a0] = punkte[i], [z1, a1] = punkte[i + 1] || [z0, a0 + 1];
            return z0 + (z1 - z0) * Math.max(0, Math.min(1, (stelle - a0) / Math.max(1, a1 - a0)));
        };
    }

    // ================================================================== Bewegungen

    const zufall = n => (Math.random() * 2 - 1) * n;
    const REIN = {
        tippen: () => ({ k: [{ opacity: 0 }, { opacity: 0, offset: 0.98 }], ms: 60 }),
        welle: s => ({ k: [{ opacity: 0, transform: `translateY(${0.9 * s}em)` }], ms: 520, kurve: 'cubic-bezier(.3, 1.7, .5, 1)' }),
        fallen: s => ({ k: [{ opacity: 0, transform: `translateY(${-2.2 * s}em) rotate(${zufall(25 * s)}deg)` }], ms: 620, kurve: 'cubic-bezier(.35, 1.5, .55, 1)' }),
        zoom: s => ({ k: [{ opacity: 0, transform: `scale(${1 + 1.8 * s})` }], ms: 420, kurve: 'cubic-bezier(.1, .8, .2, 1)' }),
        drehen: s => ({ k: [{ opacity: 0, transform: `perspective(6em) rotateX(${-90 * Math.min(1.5, s)}deg)` }], ms: 600, kurve: 'cubic-bezier(.3, 1.4, .5, 1)' }),
        glitch: s => ({ k: [0, 0.2, 0.4, 0.6, 0.8].map((offset, i) => ({ offset, easing: 'steps(1, end)', opacity: i ? 1 : 0, color: ['#0ff', '#f0f', '#0ff', '#fff', '#f0f'][i], transform: `translate(${zufall(0.5 * s)}em, ${zufall(0.25 * s)}em) skewX(${zufall(30 * s)}deg)` })), ms: 420 }),
        unschaerfe: s => ({ k: [{ opacity: 0, filter: `blur(${0.35 * s}em)`, transform: `scale(${1 + 0.25 * s})` }], ms: 620, kurve: 'ease-out' }),
        fliegen: s => ({ k: [{ opacity: 0, transform: `translate(${zufall(7 * s)}em, ${zufall(3.5 * s)}em) rotate(${zufall(180 * s)}deg)` }], ms: 800, kurve: 'cubic-bezier(.15, .85, .25, 1)' })
    };
    const RAUS = {
        sanft: () => ({ opacity: 0 }),
        zerfallen: s => ({ opacity: 0, transform: `translate(${zufall(1.2 * s)}em, ${(1.5 + Math.random()) * s}em) rotate(${zufall(140 * s)}deg)` }),
        wegwehen: s => ({ opacity: 0, transform: `translate(${(3 + Math.random() * 3) * s}em, ${(-0.4 - Math.random()) * s}em) rotate(${Math.random() * 50 * s}deg) skewX(-20deg)` }),
        schmelzen: s => ({ opacity: 0, transform: `translateY(${0.8 * s}em) scale(${1 - 0.2 * Math.min(1, s)}, ${1 + 1.3 * s})` }),
        zoom: s => ({ opacity: 0, transform: `scale(${1 + 1.2 * s})` })
    };

    /** So lange darf das Hereinkommen insgesamt dauern (ms). Dauert es länger, wirkt der Text zu spät, auch wenn die Zeile pünktlich wechselt. */
    const reinZeit = (e, dauer) => Math.max(120, Math.min(700 * 100 / e.tempo, 900, (dauer || 4) * 300));

    /** Verzögerung je Einheit in ms. Lange Zeilen rücken enger zusammen, sonst steht der Text erst da, wenn die nächste kommt. */
    function staffel(n, e, hoechstens) {
        const rang = Array.from({ length: n }, (_, i) => i);
        let folge = rang;
        if (e.richtung === 'rechts') folge = rang.map(i => n - 1 - i);
        else if (e.richtung === 'mitte') folge = rang.map(i => Math.abs(i - (n - 1) / 2) * 2);
        else if (e.richtung === 'zufall') { folge = [...rang]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [folge[i], folge[j]] = [folge[j], folge[i]]; } }
        const schritt = Math.min(e.versatz * (e.teile === 'woerter' ? 3 : 1), hoechstens / Math.max(1, n));
        return folge.map(r => r * schritt);
    }

    const zustaende = new WeakMap(), laufend = new Set();
    const zustand = feld => { let z = zustaende.get(feld); if (!z) zustaende.set(feld, z = { zeile: null, look: '', worte: [], buchstaben: [], einheiten: [], weg: 0, puls: 0 }); return z; };
    const span = (klasse, text) => { const s = document.createElement('span'); s.className = klasse; if (text != null) s.textContent = text; return s; };

    function bauen(feld, z, x, e, mitRein) {
        const p = feld.children[0], still = ruhig(), plan = zeitplan(x.text, x);
        z.worte = []; z.buchstaben = [];
        let bis = 0;
        const zeile = span('Le-zeile');
        for (const w of woerter(x.text)) {
            if (w.ab > bis) zeile.append(x.text.slice(bis, w.ab));
            bis = w.ab + w.text.length;
            const wort = span('Le-wort');
            let ab = w.ab;
            for (const b of VERBUNDEN.test(w.text) ? [w.text] : zeichen(w.text)) {
                const n = span('Le-b', b);
                wort.append(n);
                z.buchstaben.push({ n, von: plan(ab), stelle: ab });
                ab += b.length;
            }
            zeile.append(wort);
            z.worte.push({ n: wort, von: plan(w.ab) });
        }
        if (e.verlauf) for (const b of z.buchstaben) b.n.style.color = `color-mix(in srgb, ${e.verlauf} ${Math.round(b.stelle / Math.max(1, x.text.length - 1) * 100)}%, var(--lt-farbe, #fff))`;
        z.einheiten = e.teile === 'zeile' ? [zeile] : (e.teile === 'woerter' ? z.worte : z.buchstaben).map(b => b.n);
        z.wort = -1; z.gesungen = 0; z.x = x; z.e = e;
        p.getAnimations?.().forEach(a => a.cancel());
        p.replaceChildren(zeile);
        if (still) return;

        const s = e.staerke / 100, t = 100 / e.tempo;
        if (mitRein && REIN[e.rein]) {
            const ganz = reinZeit(e, x.dauer);
            // Unschärfe ist teuer: am Handy ohne
            const art = REIN[e.rein === 'unschaerfe' && klein() ? 'zoom' : e.rein], jede = Math.min(art(s).ms * t, ganz * 0.65), warten = staffel(z.einheiten.length, e, ganz - jede);
            z.einheiten.forEach((n, i) => { const { k, kurve } = art(s); n.animate(k, { duration: jede, delay: warten[i], easing: kurve || 'linear', fill: 'backwards' }); });
        }
        // Jede laufende Bewegung ist eine eigene Ebene für die Grafikkarte: in langen Zeilen darum nach Wörtern
        const dauernd = (klein() || z.buchstaben.length > 36 ? z.worte : z.buchstaben).map(b => b.n), phase = e.teile === 'zeile' ? 0 : 1;
        if (e.dauer === 'schweben') dauernd.forEach((n, i) => n.animate([{ translate: `0 ${0.09 * s}em` }, { translate: `0 ${-0.09 * s}em` }], { duration: 1500 * t, delay: -i * 170 * t * phase, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }));
        if (e.dauer === 'wackeln') dauernd.forEach((n, i) => n.animate([{ rotate: `${-7 * s}deg` }, { rotate: `${7 * s}deg` }], { duration: 420 * t, delay: -i * 190 * t * phase, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }));
        if (e.dauer === 'regenbogen') dauernd.forEach((n, i) => n.animate([0, 60, 120, 180, 240, 300, 360].map(h => ({ color: `hsl(${h} 95% 72%)` })), { duration: 4000 * t, delay: -(100 - i * phase) * 130 * t, iterations: Infinity }));
        // Selten und nur leicht: Schnelles Blitzen kann Anfälle auslösen.
        if (e.dauer === 'neon') p.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 1 - 0.3 * Math.min(1.5, s), offset: 0.63 }, { opacity: 1, offset: 0.68 }, { opacity: 1 - 0.15 * s, offset: 0.86 }, { opacity: 1, offset: 0.9 }, { opacity: 1 }], { duration: Math.max(2200, 3400 * t), iterations: Infinity });
    }

    /** Die alte Zeile löst sich über der neuen auf. → Funktion, die sie nach dem Umbau an ihren alten Platz setzt */
    function abschied(feld, z, schnell = false) {
        const p = feld.children[0], e = z.e;
        feld.querySelectorAll('.Le-geist').forEach(g => g.remove());
        if (!e || !RAUS[e.raus] || !p.firstChild || ruhig()) return { ms: 0, setzen() {} };
        const r = feld.getBoundingClientRect(), oben = r.top + p.offsetTop, links = r.left + p.offsetLeft, stil = getComputedStyle(p), geist = document.createElement('div');
        geist.className = 'Le-geist';
        Object.assign(geist.style, { width: `${Math.ceil(p.getBoundingClientRect().width === 0 ? 0 : p.offsetWidth) + 1}px`, fontSize: stil.fontSize, fontWeight: stil.fontWeight, lineHeight: stil.lineHeight });
        geist.append(...p.childNodes);
        const s = e.staerke / 100, ms = schnell ? Math.min(240, 240 * 100 / e.tempo) : 520 * 100 / e.tempo, warten = staffel(z.einheiten.length, e, schnell ? 80 : 350);       // schnell: Die neue Zeile steht schon an derselben Stelle
        z.einheiten.forEach((n, i) => n.animate([RAUS[e.raus](s)].map(k => ({ ...k, offset: 1 })), { duration: ms, delay: warten[i], easing: 'ease-in', fill: 'forwards' }));
        const ganz = ms + Math.max(0, ...warten) + 30;
        window.setTimeout(() => geist.remove(), ganz);
        return { ms: ganz, setzen() { feld.append(geist); const neu = feld.getBoundingClientRect(); geist.style.top = `${oben - neu.top}px`; geist.style.left = `${links - neu.left}px`; } };
    }

    // ================================================================== Bild für Bild

    let daten = null, mittel = 0, wartet = false;
    /** Bass der Musik in AstrieOS: 0 bis 1, oder null (nichts zu hören, oder sie läuft in einem anderen Programm) */
    function bass() {
        const mp = window.Mediaplayer, spielt = mp?.audio?.src && !mp.audio.paused;
        const fenster = spielt ? null : [...(window.FensterPlayer?.players || [])].reverse().find(p => p.media && !p.closed && !p.media.paused && p.nodes?.analyser);
        const a = fenster ? fenster.nodes.analyser : spielt ? mp.analyser : null;
        if (!a) {
            if (spielt && !wartet) { wartet = true; Promise.resolve(mp.ensureAudioGraph?.()).catch(() => {}).finally(() => { window.setTimeout(() => { wartet = false; }, 2000); }); }
            return null;
        }
        if (daten?.length !== a.frequencyBinCount) daten = new Uint8Array(a.frequencyBinCount);
        a.getByteFrequencyData(daten);
        const hz = a.context.sampleRate / a.fftSize, ab = Math.max(1, Math.floor(35 / hz)), bis = Math.max(ab + 1, Math.ceil(140 / hz));
        let summe = 0;
        for (let i = ab; i < bis; i++) summe += daten[i];
        const wert = summe / (bis - ab) / 255;
        // Zählen soll der Schlag, nicht die Lautstärke des Lieds
        mittel += (wert - mittel) * 0.03;
        return Math.max(0, Math.min(1, (wert - mittel) * 5));
    }

    function schritt(feld, z, pegel) {
        const { x, e } = z;
        if (!x?.zeit) return;
        const t = x.zeit(), still = ruhig();
        // Zurückgespult: von vorn auszählen. Weniger ist nur Zittern der Uhr (Musik aus anderen Programmen).
        if (z.wort >= 0 && z.worte[z.wort].von > t + 0.35) { z.wort = -1; z.gesungen = 0; for (const b of z.buchstaben) b.n.classList.remove('g'); for (const w of z.worte) w.n.classList.remove('jetzt', 'war'); }
        let w = z.wort;
        while (w + 1 < z.worte.length && z.worte[w + 1].von <= t) w++;
        if (w !== z.wort) {
            for (let i = Math.max(0, z.wort); i < w; i++) { z.worte[i].n.classList.remove('jetzt'); z.worte[i].n.classList.add('war'); }
            z.worte[w].n.classList.add('jetzt');
            z.wort = w;
            z.puls = 1;
            if (e.singen === 'huepfen' && !still) { const s = e.staerke / 100; z.worte[w].n.animate([{ translate: '0 0', scale: 1 }, { translate: `0 ${-0.32 * s}em`, scale: 1 + 0.12 * s, offset: 0.35 }, { translate: '0 0', scale: 1 }], { duration: 380 * 100 / e.tempo, easing: 'ease-out' }); }
        }
        while (z.gesungen < z.buchstaben.length && z.buchstaben[z.gesungen].von <= t) z.buchstaben[z.gesungen++].n.classList.add('g');
        if (e.dauer === 'puls' && !still) {
            z.puls = pegel === null ? z.puls * 0.9 : Math.max(pegel, z.puls * 0.86);
            feld.children[0].style.scale = (1 + z.puls * 0.16 * e.bass / 100).toFixed(3);
        }
    }

    let bild = 0;
    function lauf() {
        bild = 0;
        let pegel;
        for (const feld of laufend) {
            const z = zustaende.get(feld);
            if (!feld.isConnected || feld.hidden || !z?.x) { laufend.delete(feld); continue; }
            if (z.e.dauer === 'puls' && pegel === undefined) pegel = bass();
            schritt(feld, z, pegel ?? null);
        }
        if (laufend.size) bild = requestAnimationFrame(lauf);
    }

    // ================================================================== Von außen

    return {
        LISTEN, ZAHLEN, FARBEN, STANDARD, saeubern, aktiv, code, ausCode, ruhig,

        /** So viele Sekunden früher beginnt die Zeile, damit sie zu ihrem Einsatz lesbar ist */
        vorlauf: (e, dauer) => (e && e.rein !== 'aus' && !ruhig() ? Math.min(0.45, reinZeit(e, dauer) / 1000 * 0.6) : 0),

        /** Was sich nicht bewegt: Schriftart, Leuchten, Umriss, Neigung, Abstand */
        aussehen(feld, stil) {
            const e = stil?.effekt || STANDARD, z = zustand(feld), look = JSON.stringify(e);
            if (z.aussehen === look) return;
            z.aussehen = look;
            const an = aktiv(e), glanz = Math.max(e.leuchten, e.dauer === 'neon' ? 55 : 0), st = feld.style, familie = e.schriftart ? window.StudioSystem?.Schriften?.familie(e.schriftart) : '';
            // Das Studio lädt nach dem Player. War es noch nicht da, beim nächsten Mal wieder versuchen.
            if (e.schriftart && !window.StudioSystem?.Schriften) z.aussehen = '';
            st.fontFamily = familie ? `${familie}, Google-sans, sans-serif` : '';
            feld.classList.toggle('Le', an);
            feld.classList.toggle('Le-glanz', an && glanz > 0);
            feld.classList.toggle('Le-sing', an && Boolean(e.singfarbe));
            feld.dataset.singen = e.singen;
            feld.dataset.rein = e.rein;
            for (const [name, wert] of Object.entries({ '--le-glanz': `${(glanz / 100 * 0.6).toFixed(2)}em`, '--le-umriss': `${(e.umriss / 100 * 2).toFixed(2)}em`, '--le-neigung': `${e.neigung}deg`, '--le-abstand': `${e.abstand / 100}em`, '--le-sing': e.singfarbe || null, '--le-glanzfarbe': e.verlauf || null })) if (an && wert !== null) st.setProperty(name, wert); else st.removeProperty(name);
            if (feld.children[0] && e.dauer !== 'puls') feld.children[0].style.scale = '';
        },

        /** x: { text, danach, stil, von, dauer, worte, zeit() } → true, wenn die Zeile hier gemalt wurde */
        malen(feld, x) {
            const e = x.stil?.effekt, z = zustand(feld), p = feld.children[0];
            window.clearTimeout(z.weg); z.weg = 0;
            feld.classList.remove('Le-geht');
            if (!aktiv(e)) {
                if (z.x) { laufend.delete(feld); z.x = z.e = null; z.zeile = null; p.getAnimations().forEach(a => a.cancel()); p.removeAttribute('dir'); p.style.scale = ''; p.replaceChildren(); feld.querySelectorAll('.Le-geist').forEach(g => g.remove()); }
                return false;
            }
            const zeile = `${x.von ?? ''}|${x.text}`, look = JSON.stringify(e) + ruhig();
            const danach = () => { if (feld.children[1].textContent !== (x.danach || '')) feld.children[1].textContent = x.danach || ''; };
            if (z.zeile === zeile && z.look === look) { z.x = { ...z.x, zeit: x.zeit }; danach(); }
            else {
                const neu = z.zeile !== zeile, alt = neu ? abschied(feld, z, Boolean(x.text)) : null;
                p.dir = 'auto';
                z.zeile = zeile; z.look = look;
                bauen(feld, z, x, e, neu);
                danach();
                alt?.setzen();
            }
            // Nur mitzählen, wenn man es auch sieht
            if (e.singen !== 'aus' || e.dauer === 'puls') { laufend.add(feld); bild ||= requestAnimationFrame(lauf); } else laufend.delete(feld);
            return true;
        },

        /** Keine Zeile mehr: erst „Raus“ zeigen, dann fertig() rufen. → false, wenn es nichts zu zeigen gibt */
        weg(feld, fertig) {
            const z = zustand(feld);
            if (z.weg) return true;
            if (!z.x) return false;
            laufend.delete(feld);
            const alt = abschied(feld, z);
            z.x = z.e = null; z.zeile = null;
            feld.children[0].replaceChildren();
            if (!alt.ms) return false;
            feld.children[1].textContent = '';
            feld.classList.add('Le-geht');
            alt.setzen();
            z.weg = window.setTimeout(() => { z.weg = 0; feld.classList.remove('Le-geht'); fertig(); }, alt.ms);
            return true;
        }
    };
})();
