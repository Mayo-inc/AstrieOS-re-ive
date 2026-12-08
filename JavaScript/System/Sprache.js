/* Sprache – AstrieOS in 13 Sprachen. Deutsch ist die Ausgangssprache: Der deutsche Text ist der Schlüssel.
 *
 * Wie es funktioniert:
 *   - Die gewählte Sprache steht in localStorage „astrieos_sprache“ (Gerät, nicht Konto), „auto“ = Browser-Sprache.
 *   - Ist sie nicht Deutsch, lädt dieses Skript noch während des Parsens das Sprachpaket Res/Sprachen/<code>.js
 *     (document.write: blockiert kurz, dafür ist der erste Bildschirm schon übersetzt).
 *   - Ein MutationObserver übersetzt alles, was im DOM landet: Textknoten und die Attribute title, placeholder,
 *     aria-label, alt. Der Code kann also weiter `el.textContent = 'Speichern'` schreiben.
 *   - Texte mit Werten darin („3 Mods installiert“) passen auf Muster im Paket: „{1} Mods installiert“.
 *     Die Werte werden, wenn sie selbst ein bekannter Text sind, mit übersetzt („Status: {1}“ + „läuft“).
 *   - Canvas-Text (fillText/strokeText/measureText) und alert/confirm/prompt laufen auch durch.
 *   - Was nie übersetzt werden soll (Songtitel, Code, Dateinamen …): translate="no" oder data-kein-uebersetzen
 *     an ein Element setzen; <pre>, <code>, <textarea>, <script>, <style> bleiben ohnehin unberührt.
 *
 * Für Code:
 *   Sprache.t('Speichern')                       → 'Save'
 *   Sprache.t('{1} Mods installiert', 3)         → '3 mods installed' (Mehrzahl über Intl.PluralRules)
 *   Sprache.roh(element)                         → der deutsche Text eines (schon übersetzten) Elements.
 *                                                  Immer nehmen, wenn Code Text vergleicht (/^an$/ …)!
 *   Sprache.locale                               → 'en-US' usw. für toLocaleString / Intl
 *   Sprache.setzen('fr') lädt neu.  Sprache.LISTE = [[code, Name], …]
 *
 * Paket-Format (Res/Sprachen/<code>.js):  Sprache.paket('en', { 'Speichern': 'Save',
 *   '{1} Mods': { one: '{1} mod', other: '{1} mods' } });   Erzeugt/geprüft mit Werkzeuge/Sprachen/. */
(() => {
    const SPRACHEN = {
        de: ['Deutsch', 'de-DE'],
        en: ['English', 'en-US'],
        es: ['Español', 'es-ES'],
        fr: ['Français', 'fr-FR'],
        it: ['Italiano', 'it-IT'],
        'pt-BR': ['Português (Brasil)', 'pt-BR'],
        pl: ['Polski', 'pl-PL'],
        nl: ['Nederlands', 'nl-NL'],
        tr: ['Türkçe', 'tr-TR'],
        ru: ['Русский', 'ru-RU'],
        ja: ['日本語', 'ja-JP'],
        ko: ['한국어', 'ko-KR'],
        zh: ['简体中文', 'zh-CN']
    };
    const SPEICHER = 'astrieos_sprache';

    const ausBrowser = () => {
        for (const roh of navigator.languages || [navigator.language || 'de']) {
            const l = String(roh).toLowerCase();
            if (l.startsWith('pt')) return 'pt-BR';
            if (l.startsWith('zh')) return 'zh';
            const kurz = l.split('-')[0];
            if (SPRACHEN[kurz]) return kurz;
        }
        return 'en';
    };
    const gewaehlt = (() => {
        const test = new URLSearchParams(location.search).get('sprache');
        if (test && SPRACHEN[test]) return test;
        try { return localStorage.getItem(SPEICHER) || 'auto'; } catch { return 'auto'; }
    })();
    const code = SPRACHEN[gewaehlt] ? gewaehlt : ausBrowser();

    const woerter = new Map();      // normalisierter deutscher Text → Übersetzung (String oder Mehrzahl-Objekt)
    let muster = [];                // [{ re, ziel, n }] aus Schlüsseln mit {1}, {2} …
    const cache = new Map();
    const mehrzahl = new Intl.PluralRules(SPRACHEN[code][1]);
    const aktiv = () => code !== 'de' && woerter.size > 0;

    const norm = text => text.replace(/\s+/g, ' ').trim();
    const form = (wert, zahl) => {
        if (typeof wert === 'string') return wert;
        if (!wert) return null;
        const n = Number(String(zahl ?? '').replace(/[^\d.,-]/g, '').replace(',', '.'));
        return wert[Number.isFinite(n) ? mehrzahl.select(n) : 'other'] ?? wert.other ?? null;
    };
    const fuellen = (ziel, werte) => ziel.replace(/\{(\d+)\}/g, (ganz, i) => (werte[i - 1] ?? ganz));

    // Nur der Kern (ohne Rand-Leerraum) wird übersetzt; der Rand bleibt, damit Abstände im HTML stimmen.
    const kern = text => {
        if (woerter.has(text)) return form(woerter.get(text));
        // Beschriftungen mit Doppelpunkt („Sprache:“) dürfen auf den Schlüssel ohne Doppelpunkt zurückfallen.
        if (text.endsWith(':') && woerter.has(text.slice(0, -1).trim())) {
            const ohne = form(woerter.get(text.slice(0, -1).trim()));
            return ohne == null ? null : `${ohne}${code === 'ja' || code === 'zh' ? '：' : ':'}`;
        }
        if (!muster.length || !/\p{L}\p{L}/u.test(text)) return null;
        for (const m of muster) {
            const treffer = m.re.exec(text);
            if (!treffer) continue;
            const werte = treffer.slice(1).map(w => {
                const n = norm(w);
                const u = woerter.has(n) ? form(woerter.get(n)) : null;
                return u ?? w;
            });
            const ziel = form(m.ziel, werte.find(w => /\d/.test(w)));
            if (ziel != null) return fuellen(ziel, werte);
        }
        return null;
    };
    const uebersetzen = text => {
        if (!aktiv() || typeof text !== 'string' || text.length < 1 || text.length > 4000) return null;
        if (cache.has(text)) return cache.get(text);
        const vorne = text.match(/^\s*/)[0];
        const hinten = text.slice(vorne.length).match(/\s*$/)[0];
        const mitte = norm(text);
        let neu = mitte ? kern(mitte) : null;
        if (neu != null) neu = vorne + neu + hinten;
        if (cache.size > 8000) cache.clear();
        cache.set(text, neu);
        return neu;
    };

    // ------------------------------------------------------------------ DOM

    const ATTRIBUTE = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip'];
    const NIE = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'PRE', 'CODE', 'NOSCRIPT', 'svg']);
    const original = new WeakMap();   // Textknoten → [deutsch, geschrieben]
    const attrOriginal = new WeakMap(); // Element → { attr: [deutsch, geschrieben] }

    const gesperrt = el => {
        for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
            if (NIE.has(n.tagName) || n.isContentEditable) return true;
            if (n.getAttribute('translate') === 'no' || n.hasAttribute('data-kein-uebersetzen')) return true;
        }
        return false;
    };
    const textKnoten = knoten => {
        const jetzt = knoten.nodeValue;
        const alt = original.get(knoten);
        if (alt && alt[1] === jetzt) return; // das haben wir selbst geschrieben
        const neu = uebersetzen(jetzt);
        if (neu == null || neu === jetzt) { if (alt) original.delete(knoten); return; }
        if (gesperrt(knoten.parentElement)) return;
        original.set(knoten, [jetzt, neu]);
        knoten.nodeValue = neu;
    };
    const attribut = (el, name) => {
        const jetzt = el.getAttribute(name);
        if (jetzt == null) return;
        const alle = attrOriginal.get(el) || {};
        if (alle[name] && alle[name][1] === jetzt) return;
        const neu = uebersetzen(jetzt);
        if (neu == null || neu === jetzt) { delete alle[name]; return; }
        alle[name] = [jetzt, neu];
        attrOriginal.set(el, alle);
        el.setAttribute(name, neu);
    };
    const element = el => {
        for (const name of ATTRIBUTE) if (el.hasAttribute(name)) attribut(el, name);
        if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type) && el.value) {
            const neu = uebersetzen(el.value);
            if (neu != null) el.value = neu;
        }
    };
    const baum = wurzel => {
        if (!aktiv() || !wurzel) return;
        if (wurzel.nodeType === 3) { textKnoten(wurzel); return; }
        if (wurzel.nodeType !== 1 && wurzel.nodeType !== 11) return;
        if (wurzel.nodeType === 1) {
            if (gesperrt(wurzel)) return;
            element(wurzel);
        }
        const gang = document.createTreeWalker(wurzel, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
            acceptNode: n => n.nodeType === 1 && (NIE.has(n.tagName) || n.getAttribute('translate') === 'no'
                || n.hasAttribute('data-kein-uebersetzen') || n.isContentEditable)
                ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
        });
        for (let n = gang.nextNode(); n; n = gang.nextNode()) {
            if (n.nodeType === 3) textKnoten(n);
            else element(n);
        }
    };
    const beobachter = new MutationObserver(eintraege => {
        for (const e of eintraege) {
            if (e.type === 'childList') e.addedNodes.forEach(baum);
            else if (e.type === 'characterData') textKnoten(e.target);
            else if (e.type === 'attributes' && !gesperrt(e.target)) attribut(e.target, e.attributeName);
        }
    });
    const beobachten = wurzel => {
        if (!aktiv()) return;
        baum(wurzel);
        beobachter.observe(wurzel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTE });
    };

    /** Der deutsche Text eines Elements oder Textknotens – auch nachdem er übersetzt wurde. */
    const roh = knoten => {
        if (!knoten) return '';
        if (knoten.nodeType === 3) {
            const alt = original.get(knoten);
            return alt && alt[1] === knoten.nodeValue ? alt[0] : knoten.nodeValue;
        }
        if (!aktiv()) return knoten.textContent;
        let text = '';
        const gang = document.createTreeWalker(knoten, NodeFilter.SHOW_TEXT);
        for (let n = gang.nextNode(); n; n = gang.nextNode()) text += roh(n);
        return text;
    };
    const rohAttribut = (el, name) => {
        const jetzt = el?.getAttribute(name);
        const alt = attrOriginal.get(el)?.[name];
        return alt && alt[1] === jetzt ? alt[0] : jetzt;
    };

    /** Für Code: übersetzt einen Text. Werte ersetzen {1}, {2} … (auch ohne Paket, also auf Deutsch). */
    const t = (text, ...werte) => {
        const schluessel = norm(String(text));
        let ziel = aktiv() && woerter.has(schluessel) ? form(woerter.get(schluessel), werte.find(w => typeof w === 'number' || /\d/.test(w))) : null;
        if (ziel == null) ziel = String(text);
        return werte.length ? fuellen(ziel, werte.map(w => {
            const s = String(w);
            return aktiv() && woerter.has(norm(s)) ? (form(woerter.get(norm(s))) ?? s) : s;
        })) : ziel;
    };

    let gestartet = false;
    const paket = (paketCode, daten) => {
        if (paketCode !== code || !daten) return;
        const neueMuster = [];
        for (const [schluessel, wert] of Object.entries(daten)) {
            if (wert == null || wert === '') continue;
            const s = norm(schluessel);
            woerter.set(s, wert);
            if (/\{\d+\}/.test(s)) {
                const teile = s.split(/(\{\d+\})/);
                // Muster nur mit genug festem Text – „{1} – {2}“ würde sonst jeden Songtitel treffen.
                const fest = teile.filter(x => !/^\{\d+\}$/.test(x)).join('');
                if ((fest.match(/\p{L}/gu) || []).length < 3) continue;
                const reihenfolge = [];
                const re = teile.map(x => {
                    const p = x.match(/^\{(\d+)\}$/);
                    if (!p) return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    reihenfolge.push(Number(p[1]));
                    return '(.+?)';
                }).join('');
                // Werte im Paket dürfen umsortiert sein: Platzhalter im Ziel auf die Reihenfolge im Schlüssel umbiegen.
                const umbiegen = z => typeof z === 'string'
                    ? z.replace(/\{(\d+)\}/g, (g, i) => `{${reihenfolge.indexOf(Number(i)) + 1}}`)
                    : Object.fromEntries(Object.entries(z).map(([k, v]) => [k, umbiegen(v)]));
                neueMuster.push({ re: new RegExp(`^${re}$`, 'su'), ziel: umbiegen(wert), fest: fest.length });
            }
        }
        // Längere feste Teile zuerst: „{1} Mods installiert“ vor „{1} Mods“.
        muster = muster.concat(neueMuster).sort((a, b) => b.fest - a.fest);
        cache.clear();
        if (!gestartet) { gestartet = true; beobachten(document.documentElement); }
    };

    const setzen = neu => {
        if (neu !== 'auto' && !SPRACHEN[neu]) return;
        try { localStorage.setItem(SPEICHER, neu); } catch { /* privat-Modus */ }
        if ((neu === 'auto' ? ausBrowser() : neu) !== code) location.reload();
    };

    window.Sprache = {
        code,
        wahl: gewaehlt === 'auto' || !SPRACHEN[gewaehlt] ? 'auto' : gewaehlt,
        locale: SPRACHEN[code][1],
        name: SPRACHEN[code][0],
        LISTE: Object.entries(SPRACHEN).map(([c, [n]]) => [c, n]),
        ausBrowser,
        t, roh, rohAttribut, paket, setzen, beobachten,
        uebersetzen: text => uebersetzen(text) ?? text,
        aktiv
    };
    document.documentElement.lang = code;

    // Einstellungen → Allgemein → Region: Auswahl füllen (jede Sprache in ihrer eigenen Schreibweise).
    const auswahlBinden = () => {
        document.querySelectorAll('select[data-sprache-wahl]').forEach(sel => {
            if (sel.dataset.spracheGebunden) return;
            sel.dataset.spracheGebunden = '1';
            const auto = new Option(`${t('Automatisch')} · ${SPRACHEN[ausBrowser()][0]}`, 'auto');
            sel.replaceChildren(auto, ...Object.entries(SPRACHEN).map(([c, [n]]) => new Option(n, c)));
            sel.value = window.Sprache.wahl;
            sel.addEventListener('change', () => setzen(sel.value));
        });
    };
    document.addEventListener('settings-template-ready', auswahlBinden);
    document.addEventListener('DOMContentLoaded', auswahlBinden, { once: true });

    if (code === 'de') return;
    // Paket synchron nachladen, solange der Parser noch läuft (das Skript steht im <head>).
    if (document.readyState === 'loading') {
        document.write(`<script src="/Res/Sprachen/${code}.js"><\/script>`);
    } else {
        const s = document.createElement('script');
        s.src = `/Res/Sprachen/${code}.js`;
        document.head.append(s);
    }

    // Canvas und Dialoge
    const C2D = window.CanvasRenderingContext2D?.prototype;
    if (C2D) for (const name of ['fillText', 'strokeText', 'measureText']) {
        const echt = C2D[name];
        C2D[name] = function (text, ...rest) { return echt.call(this, typeof text === 'string' ? (uebersetzen(text) ?? text) : text, ...rest); };
    }
    for (const name of ['alert', 'confirm', 'prompt']) {
        const echt = window[name];
        window[name] = function (text, ...rest) { return echt.call(window, typeof text === 'string' ? (uebersetzen(text) ?? text) : text, ...rest); };
    }
})();
