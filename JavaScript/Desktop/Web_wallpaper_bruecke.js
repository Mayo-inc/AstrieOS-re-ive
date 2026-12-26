/* AstrieOS – Astrie Wallpaper, Stufe 2: die Brücke IM Web-Wallpaper (Gegenstück: Web_wallpaper.js).
 *
 * Diese Funktion läuft nie in AstrieOS selbst. Web_wallpaper.js schreibt ihren Quelltext in ein abgeschottetes iframe
 * (sandbox ohne allow-same-origin, CSP ohne Netz), bevor der Code des Wallpapers läuft. Darum: nichts von außen benutzen.
 *
 *   1. Dateien: kommen per Nachricht, bekommen hier blob:-Adressen. Alle Dateien liegen scheinbar unter BASIS;
 *      Verweise darauf (HTML, CSS, Module, src-Setter, fetch, XHR …) werden auf die blob:-Adresse umgebogen.
 *   2. API: wallpaperPropertyListener, wallpaperRegister…Listener – wie docs.wallpaperengine.io/en/web.
 *   3. Pause und FPS-Limit: requestAnimationFrame, Timer, Videos, Ton und CSS-Animationen.
 *   4. Eingebettete Seiten (<iframe src="uhr.html">): bekommen diese Brücke noch einmal (`kind`). Die Brücke darüber gibt Dateien,
 *      Regler, Pause, Musik und Maus an sie weiter.
 * Dateien von einem CDN hat der Import schon geholt (Wallpaper_netz.js): `netz` sagt, welche Adresse welche Datei ist. */
window.WebWallpaperBruecke = function bruecke(kind) {
    'use strict';
    const CHEF = kind ? window.parent : window.top;      // von dort kommen Dateien und Nachrichten
    const BASIS = 'https://wallpaper.invalid/';    // .invalid gibt es nie: Was nicht gefunden wird, geht nirgendwohin
    const TYPEN = {
        html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', txt: 'text/plain',
        xml: 'text/xml', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
        bmp: 'image/bmp', ico: 'image/x-icon', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', ogg: 'audio/ogg',
        wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm'
    };
    const endung = pfad => (/\.([a-z0-9]+)$/i.exec(pfad) || [])[1]?.toLowerCase() || '';
    const nativ = {
        raf: window.requestAnimationFrame.bind(window), caf: window.cancelAnimationFrame.bind(window),
        timeout: window.setTimeout.bind(window), clearTimeout: window.clearTimeout.bind(window), interval: window.setInterval.bind(window)
    };
    let port = null;
    const sagen = (t, mehr) => port.postMessage({ t, ...mehr });

    // ------------------------------------------------------------------ Dateien

    const dateien = new Map();      // Pfad klein → { pfad, blob, text?, url? }
    const zurueck = new Map();      // blob:-Adresse → scheinbare Adresse
    let seite = BASIS;              // scheinbare Adresse der HTML-Datei
    let netz = new Map();           // Adresse im Internet → Pfad der mitgebrachten Datei
    let netzVon = new Map();        // und zurück

    const scheinbar = pfad => netzVon.get(pfad) || BASIS + pfad.split('/').map(encodeURIComponent).join('/');
    const netzAdresse = url => url.href.replace(/^http:/, 'https:').replace(/#.*$/, '');

    function finden(adresse, basis = seite) {
        let a = String(adresse).trim();
        if (!a || a[0] === '#' || /^(data|blob|javascript|about):/i.test(a)) return null;
        a = a.replace(/^file:\/*/i, '/').replace(/\\/g, '/');   // Wallpaper schreiben oft 'file:///' + Pfad
        let url;
        try { url = new URL(a, basis); } catch { return null; }
        if (!url.href.startsWith(BASIS)) {
            const datei = netz.size && dateien.get(netz.get(netzAdresse(url))?.toLowerCase());
            return datei ? { datei, hash: url.hash } : null;
        }
        let pfad = url.pathname.slice(1);
        try { pfad = decodeURIComponent(pfad); } catch { /* einzelnes % im Namen */ }
        const datei = dateien.get(pfad.toLowerCase());
        return datei ? { datei, hash: url.hash } : null;
    }
    const ersetzen = (adresse, basis) => {
        const f = finden(adresse, basis);
        return f ? urlVon(f.datei) + f.hash : adresse;
    };
    function urlVon(d) {
        if (d.url) return d.url;
        const art = endung(d.pfad);
        let inhalt = d.blob;
        if (d.text != null && art === 'css') {
            if (d.offen) return 'data:text/css,';               // @import im Kreis
            d.offen = true;
            inhalt = cssUmschreiben(d.text, scheinbar(d.pfad));
            d.offen = false;
        } else if (d.text != null) inhalt = jsUmschreiben(d.text, scheinbar(d.pfad));
        d.url = URL.createObjectURL(new Blob([inhalt], { type: TYPEN[art] || 'application/octet-stream' }));
        zurueck.set(d.url, scheinbar(d.pfad));
        return d.url;
    }
    function cssUmschreiben(css, basis) {
        return css
            .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]+))\s*\)/gi, (ganz, a, b, c) => {
                const alt = a ?? b ?? c;
                const neu = ersetzen(alt, basis);
                return neu === alt ? ganz : `url("${neu}")`;
            })
            .replace(/(@import\s+)(["'])([^"']+)\2/gi, (ganz, vor, q, alt) => `${vor}"${ersetzen(alt, basis)}"`);
    }
    // Module: ein blob:-Modul kann „./x.js“ nicht auflösen. Also scheinbare Adresse einsetzen, die Import-Map macht den Rest.
    function jsUmschreiben(js, adresse) {
        if (!/\b(import|export)\b/.test(js)) return js;
        return js
            .replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{0,2}\/[^"'\n]+)\2/g, (ganz, vor, q, rel) => {
                try { return `${vor}${q}${new URL(rel, adresse).href}${q}`; } catch { return ganz; }
            })
            .replace(/\bimport\.meta\.url\b/g, JSON.stringify(adresse));
    }

    // Worker haben keine Import-Map und lösen Adressen selbst auf. Also eine Karte mitgeben und ihre Lade-Funktionen umbiegen.
    let arbeiterKopf = null;
    const blobs = new Map();        // blob:-Adressen mit Skripten, die das Wallpaper selbst gebaut hat
    function kopfFuerArbeiter(basis) {
        if (!arbeiterKopf || arbeiterKopf.zahl !== dateien.size) {
            const karte = {};
            for (const d of dateien.values()) karte[scheinbar(d.pfad).toLowerCase()] = urlVon(d);
            for (const [a, p] of netz) if (dateien.has(p.toLowerCase())) karte[a.toLowerCase()] = urlVon(dateien.get(p.toLowerCase()));
            arbeiterKopf = { zahl: dateien.size, karte: JSON.stringify(karte) };
        }
        return `(${function (karte, basis) {
            const auf = u => {
                const roh = typeof Request === 'function' && u instanceof Request ? u.url : String(u);
                if (/^(data|blob):/i.test(roh)) return u;
                try { return karte[new URL(roh.replace(/^file:\/*/i, '/'), basis).href.replace(/^http:/, 'https:').replace(/#.*$/, '').toLowerCase()] || u; } catch { return u; }
            };
            if (typeof importScripts === 'function') { const n = self.importScripts; self.importScripts = (...l) => n.apply(self, l.map(auf)); }
            const nF = self.fetch;
            self.fetch = (u, o) => { const z = auf(u); return z === u ? nF.call(self, u, o) : nF.call(self, z); };
            const nO = XMLHttpRequest.prototype.open;
            XMLHttpRequest.prototype.open = function (m, u, ...rest) { return nO.call(this, m, auf(u), ...rest); };
        }})(${arbeiterKopf.karte}, ${JSON.stringify(basis)});\n`;
    }
    /** Modul, in dem alle Importe auf blob:-Adressen zeigen.
     *  Im Kreis importierte Dateien gehen so nicht. */
    function modulUrl(d, stapel = []) {
        if (d.modul) return d.modul;
        const basis = scheinbar(d.pfad);
        const js = d.text.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"'\n]+)\2/g, (ganz, vor, q, ziel) => {
            const f = finden(ziel, basis);
            return !f || f.datei.text == null || stapel.includes(f.datei) ? ganz : `${vor}${q}${modulUrl(f.datei, [...stapel, d])}${q}`;
        }).replace(/\bimport\.meta\.url\b/g, JSON.stringify(basis));
        return d.modul = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
    }
    function arbeiter(ziel, optionen) {
        const f = finden(ziel);
        if (f && optionen?.type === 'module' && f.datei.text != null) {
            // Ein echter Modul-Worker dürfte in Chromium nur von data: starten und käme dann nicht an die Dateien. Also ein normaler, der das Modul
            // nachlädt. Nachrichten, die vorher ankommen, hebt er auf.
            const start = `const p = [], h = e => { p.push(e); e.stopImmediatePropagation(); };
self.addEventListener('message', h);
const los = () => { self.removeEventListener('message', h); for (const e of p) self.dispatchEvent(new MessageEvent('message', { data: e.data, ports: [...e.ports] })); };
import(${JSON.stringify(modulUrl(f.datei))}).then(los, e => { los(); setTimeout(() => { throw e; }); });`;
            return URL.createObjectURL(new Blob([kopfFuerArbeiter(scheinbar(f.datei.pfad)), `(() => {${start}})();`], { type: 'text/javascript' }));
        }
        // Auch selbst gebaute Worker (Blob) dürfen mitgebrachte Dateien laden
        const eigener = !f && optionen?.type !== 'module' && blobs.get(String(ziel));
        if (!eigener && f?.datei.text == null) return ersetzen(ziel);
        const basis = f ? scheinbar(f.datei.pfad) : seite, inhalt = f ? f.datei.text : eigener;
        return URL.createObjectURL(new Blob([kopfFuerArbeiter(basis), inhalt], { type: 'text/javascript' }));
    }

    // ------------------------------------------------------------------ Eingebettete Seiten

    const TIEFE = 3;
    let tiefe = 0;
    const kinder = new Set();       // { rahmen, port }
    const kindHtml = () => `<!DOCTYPE html><html><head><meta charset="utf-8"><script>(${String(bruecke).replace(/<\/script/gi, '<\\/script')})(true)</script></head><body></body></html>`;
    /** Zeigt der Rahmen auf eine Seite des Wallpapers? Dann lädt er die Brücke, und die holt sich die Seite. */
    function rahmenSetzen(el, adresse) {
        const f = finden(adresse);
        if (!f || !/^html?$/.test(endung(f.datei.pfad)) || tiefe >= TIEFE) return false;
        el.removeAttribute('src');
        el.removeAttribute('sandbox');          // er erbt unsere Abschottung, und ohne Skripte liefe die Brücke nicht
        nativAttr.set.call(el, 'data-astrie-seite', f.datei.pfad);
        nativAttr.set.call(el, 'srcdoc', kindHtml());
        return true;
    }
    const kinderSagen = n => {
        for (const k of kinder) if (k.rahmen.isConnected) k.port.postMessage(n); else { k.port.close(); kinder.delete(k); }
    };
    let start = null;               // womit wir selbst angefangen haben, auf dem neuesten Stand
    function kindAnnehmen(e) {
        if (e.data?.astrieWallpaper !== 'bereit') return;
        const rahmen = [...document.querySelectorAll('iframe[data-astrie-seite]')].find(r => r.contentWindow === e.source);
        if (!rahmen) return;
        e.stopImmediatePropagation();
        for (const k of kinder) if (k.rahmen === rahmen) { k.port.close(); kinder.delete(k); }
        const kanal = new MessageChannel(), k = { rahmen, port: kanal.port1 };
        kinder.add(k);
        k.port.onmessage = ({ data: n }) => {
            if (n.t === 'will') { sagen('will', { art: n.art }); if (zuletzt[n.art]) k.port.postMessage({ t: 'medien', art: n.art, wert: zuletzt[n.art] }); }
            else if (n.t === 'gesperrt') sagen('gesperrt', { host: n.host });
        };
        e.source.postMessage({ ...start, dateien: [...dateien.values()].map(({ pfad, blob }) => ({ pfad, blob })), einstieg: rahmen.getAttribute('data-astrie-seite'), tiefe: tiefe + 1, allgemein: { ...start.allgemein, fps }, ton, pausiert }, '*', [kanal.port2]);
    }

    const VERWEISE = ['src', 'href', 'poster', 'data', 'xlink:href'];
    const istLink = el => /^(a|area|base)$/i.test(el.localName);
    function srcsetUmschreiben(wert) {
        return /\b(data|blob):/i.test(wert) ? wert : wert.split(',').map(t => {
            const [adresse, ...rest] = t.trim().split(/\s+/);
            return [ersetzen(adresse), ...rest].join(' ');
        }).join(', ');
    }
    function elementUmschreiben(el) {
        if (!istLink(el)) for (const name of VERWEISE) {
            const alt = nativAttr.get.call(el, name);
            if (!alt || name === 'src' && el.localName === 'iframe' && rahmenSetzen(el, alt)) continue;
            const neu = ersetzen(alt);
            if (neu !== alt) nativAttr.set.call(el, name, neu);
        }
        const srcset = nativAttr.get.call(el, 'srcset');
        if (srcset) { const neu = srcsetUmschreiben(srcset); if (neu !== srcset) nativAttr.set.call(el, 'srcset', neu); }
        stilUmschreiben(el);
    }
    function stilUmschreiben(el) {
        const stil = nativAttr.get.call(el, 'style');
        if (stil && stil.includes('url(')) { const neu = cssUmschreiben(stil, seite); if (neu !== stil) nativAttr.set.call(el, 'style', neu); }
    }
    function stylesheetUmschreiben(el) {
        const neu = cssUmschreiben(el.textContent, seite);
        if (neu !== el.textContent) el.textContent = neu;
    }
    const nativAttr = { get: Element.prototype.getAttribute, set: Element.prototype.setAttribute, setNS: Element.prototype.setAttributeNS };

    function importMap(doc) {
        const imports = {};
        for (const d of dateien.values()) if (/^m?js$/.test(endung(d.pfad))) imports[scheinbar(d.pfad)] = urlVon(d);
        for (const el of doc.querySelectorAll('script[type="importmap"]')) {
            try {
                for (const [name, ziel] of Object.entries(JSON.parse(el.textContent).imports || {})) {
                    if (!name.endsWith('/')) { imports[name] = ersetzen(ziel); continue; }
                    const ordner = new URL(ziel, seite).href;           // "three/addons/": "./jsm/" → jede Datei einzeln
                    for (const d of dateien.values()) {
                        const a = scheinbar(d.pfad);
                        if (a.startsWith(ordner)) imports[name + a.slice(ordner.length)] = urlVon(d);
                    }
                }
            } catch { /* kaputte Import-Map */ }
            el.remove();
        }
        return imports;
    }

    function htmlBauen(html, tonAn) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('base, meta[http-equiv]').forEach(el => el.remove());
        for (const el of doc.querySelectorAll('*')) {
            el.removeAttribute('integrity');
            if (el.localName === 'style') stylesheetUmschreiben(el);
            else elementUmschreiben(el);
            if (/^(script|link)$/.test(el.localName)) el.removeAttribute('crossorigin');
            // Mit Ton startet kein Browser ein Video von selbst. Stumm anfangen, den Wunsch merken.
            if (/^(video|audio)$/.test(el.localName) && !el.hasAttribute('muted')) { el.setAttribute('muted', ''); el.setAttribute('data-astrie-ton', ''); }
        }
        // Wallpaper Engine zeigt nie Scrollleisten
        const ohneLeisten = doc.createElement('style');
        ohneLeisten.textContent = 'html,body{scrollbar-width:none}::-webkit-scrollbar{display:none}';
        const kopf = [ohneLeisten];
        const basis = doc.createElement('base');
        basis.href = seite;
        kopf.push(basis);
        if (doc.querySelector('script[type="module"], script[type="importmap"]') || [...dateien.values()].some(d => d.text && /\bimport\s*\(/.test(d.text))) {
            const karte = doc.createElement('script');
            karte.type = 'importmap';
            karte.textContent = JSON.stringify({ imports: importMap(doc) }).replace(/</g, '\\u003c');
            kopf.push(karte);
        }
        doc.head.prepend(...kopf);
        return (doc.doctype ? '<!DOCTYPE html>' : '') + doc.documentElement.outerHTML;
    }

    function patchen() {
        const setter = (klasse, name) => {
            const d = klasse && Object.getOwnPropertyDescriptor(klasse.prototype, name);
            if (!d?.set) return;
            Object.defineProperty(klasse.prototype, name, {
                configurable: true, enumerable: d.enumerable,
                get() { const w = d.get.call(this); return zurueck.get(w) || w; },
                set(w) { d.set.call(this, typeof w === 'string' || w instanceof URL ? ersetzen(w) : w); }
            });
        };
        const rahmenSrc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
        Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
            configurable: true, enumerable: true,
            get() { const p = this.getAttribute('data-astrie-seite'); return p && !this.hasAttribute('src') ? scheinbar(p) : rahmenSrc.get.call(this); },
            set(w) { if (!rahmenSetzen(this, w)) rahmenSrc.set.call(this, w); }
        });
        [[window.HTMLImageElement, 'src'], [window.HTMLMediaElement, 'src'], [window.HTMLSourceElement, 'src'], [window.HTMLScriptElement, 'src'],
            [window.HTMLLinkElement, 'href'], [window.HTMLVideoElement, 'poster'], [window.HTMLTrackElement, 'src']].forEach(([k, n]) => setter(k, n));
        const verweis = (el, name) => !istLink(el) && VERWEISE.includes(String(name).toLowerCase());
        Element.prototype.setAttribute = function (name, wert) { if (this.localName === 'iframe' && String(name).toLowerCase() === 'src' && rahmenSetzen(this, wert)) return; return nativAttr.set.call(this, name, verweis(this, name) ? ersetzen(wert) : wert); };
        Element.prototype.setAttributeNS = function (ns, name, wert) { return nativAttr.setNS.call(this, ns, name, verweis(this, name) ? ersetzen(wert) : wert); };

        const nFetch = window.fetch;
        window.fetch = function (ziel, optionen) {
            const f = finden(ziel instanceof Request ? ziel.url : ziel);
            if (f) return nFetch.call(window, urlVon(f.datei));
            const adresse = String(ziel instanceof Request ? ziel.url : ziel);
            return live.an && WETTER.test(adresse) || live.lyrics && LYRICS.test(adresse) ? liveFragen(adresse) : nFetch.call(window, ziel, optionen);
        };
        // Wo bin ich? Nur der Ort, den der Nutzer in AstrieOS eingetragen hat, sonst nichts.
        try {
            const ort = (gut, schlecht) => nativ.timeout(() => {
                if (live.an && live.ort) gut?.({ coords: { latitude: live.ort[0], longitude: live.ort[1], accuracy: 1000, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() });
                else schlecht?.({ code: 1, message: 'Denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
            });
            Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: ort, watchPosition: (g, s) => { ort(g, s); return 1; }, clearWatch() {} } });
        } catch { /* dann eben nicht */ }
        const nOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (methode, ziel, ...rest) {
            const f = finden(ziel);
            return f ? nOpen.call(this, 'GET', urlVon(f.datei), ...rest) : nOpen.call(this, methode, ziel, ...rest);
        };
        if (window.Worker) {
            const N = window.Worker;
            window.Worker = class Worker extends N { constructor(ziel, o) { super(arbeiter(ziel, o), o?.type === 'module' && finden(ziel) ? { ...o, type: 'classic' } : o); } };
        }
        if (window.FontFace) {
            const N = window.FontFace;
            window.FontFace = class FontFace extends N { constructor(name, quelle, o) { super(name, typeof quelle === 'string' ? cssUmschreiben(quelle, seite) : quelle, o); } };
        }
        // Wallpaper bauen Adressen gern mit new URL('modell/x.json', location.href). Hier heißt location aber „about:srcdoc“.
        const NURL = window.URL;
        const basisOk = b => b !== undefined && /^about:/i.test(String(b)) ? seite : b;
        window.URL = class URL extends NURL {
            constructor(adresse, b) { super(adresse, basisOk(b)); }
            static canParse(adresse, b) { return NURL.canParse ? NURL.canParse(adresse, basisOk(b)) : true; }
        };
        window.URL.createObjectURL = b => {
            const url = NURL.createObjectURL(b);
            if (b instanceof Blob && b.size < 5e6 && (!b.type || /javascript/i.test(b.type))) blobs.set(url, b);
            return url;
        };
        window.URL.revokeObjectURL = url => { blobs.delete(String(url)); NURL.revokeObjectURL(url); };
        const NAudio = window.Audio;
        window.Audio = function Audio(ziel) { return ziel === undefined ? new NAudio() : new NAudio(ersetzen(ziel)); };
        window.Audio.prototype = NAudio.prototype;

        // WebRTC käme an der CSP vorbei ins Netz.
        for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel']) try { Object.defineProperty(window, name, { value: undefined }); } catch { /* gibt es nicht */ }

        // Speicher: Ohne eigene Herkunft wirft der Browser beim Zugriff. Ersatz nur im Arbeitsspeicher.
        for (const name of ['localStorage', 'sessionStorage']) {
            const inhalt = new Map();
            const api = {
                getItem: k => inhalt.has(String(k)) ? inhalt.get(String(k)) : null,
                setItem: (k, v) => { inhalt.set(String(k), String(v)); },
                removeItem: k => { inhalt.delete(String(k)); },
                clear: () => inhalt.clear(),
                key: i => [...inhalt.keys()][i] ?? null
            };
            const speicher = new Proxy(api, {
                get: (z, k) => k === 'length' ? inhalt.size : k in z ? z[k] : typeof k === 'string' ? inhalt.get(k) : undefined,
                set: (z, k, v) => { inhalt.set(String(k), String(v)); return true; },
                has: (z, k) => k in z || inhalt.has(k),
                deleteProperty: (z, k) => { inhalt.delete(k); return true; },
                ownKeys: () => [...inhalt.keys()],
                getOwnPropertyDescriptor: (z, k) => inhalt.has(k) ? { value: inhalt.get(k), writable: true, enumerable: true, configurable: true } : undefined
            });
            try { Object.defineProperty(window, name, { configurable: true, value: speicher }); } catch { /* dann wirft es eben */ }
        }
        try { Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set: () => {} }); } catch { /* ebenso */ }
    }

    /** Auf schwachen Rechnern: Kantenglättung kostet bis zu viermal so viel Füllrate, und das Bild wird ohnehin vergrößert. */
    function ohneKantenglaettung() {
        const n = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (art, o) {
            return /webgl/.test(art) ? n.call(this, art, { ...o, antialias: false }) : n.apply(this, arguments);
        };
    }

    /** Was erst beim Laufen dazukommt (innerHTML, jQuery, style.backgroundImage …). */
    function beobachten() {
        new MutationObserver(liste => {
            // Animierte Wallpaper ändern denselben Stil oft viele Male je Bild: jedes Element nur einmal ansehen.
            const stile = new Set(), verweise = new Set();
            for (const m of liste) {
                if (m.type === 'attributes') {
                    const stil = m.attributeName === 'style', fertig = stil ? stile : verweise;
                    if (fertig.has(m.target)) continue;
                    fertig.add(m.target);
                    if (stil) stilUmschreiben(m.target);
                    else elementUmschreiben(m.target);
                    continue;
                }
                if (m.target.localName === 'style') { stylesheetUmschreiben(m.target); continue; }
                for (const n of m.addedNodes) {
                    if (n.nodeType !== 1) continue;
                    for (const el of [n, ...n.querySelectorAll('[src],[href],[poster],[srcset],[style],style')]) {
                        if (el.localName === 'style') stylesheetUmschreiben(el);
                        else elementUmschreiben(el);
                    }
                }
            }
        }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'src', 'href', 'poster', 'srcset'] });
    }

    // ------------------------------------------------------------------ Pause, FPS, Ton

    let pausiert = false;
    let fps = 30;
    let ton = { an: false, laut: 0.12 };
    const bilder = new Map();          // requestAnimationFrame-Warteschlange
    const wartend = new Map();         // setTimeout, das während der Pause fällig wurde
    const medien = new Set();
    const kontexte = new Set();
    const gewollt = new WeakMap();     // Video/Audio → was das Wallpaper eingestellt hat { stumm, laut }
    let tonAnwenden = () => {};
    let bildNr = 0, bildLaeuft = 0, naechstesBild = 0;
    let takte = 0, taktZeit = 0, letzterTakt = 0;      // wie schnell der Browser wirklich Bilder liefert

    function bildSchleife(zeit) {
        bildLaeuft = 0;
        if (pausiert || !bilder.size) { letzterTakt = 0; return; }
        if (letzterTakt) { takte++; taktZeit += zeit - letzterTakt; }
        letzterTakt = zeit;
        // Fester Takt statt Mindestabstand: Sonst fällt bei kleinen Schwankungen jedes Mal ein ganzes Bild aus.
        if (zeit >= naechstesBild - 3) {
            naechstesBild = Math.max(naechstesBild + 1000 / fps, zeit + 500 / fps);
            const jetzt = [...bilder.values()];
            bilder.clear();
            for (const fn of jetzt) try { fn(zeit); } catch (fehler) { nativ.timeout(() => { throw fehler; }); }
        }
        if (!bilder.size) letzterTakt = 0;             // Wallpaper zeichnet nur ab und zu: Lücken nicht als „langsam“ zählen
        else if (!bildLaeuft) bildLaeuft = nativ.raf(bildSchleife);
    }

    function taktPatchen() {
        const aufruf = fn => typeof fn === 'function' ? fn : () => (0, eval)(String(fn));
        window.requestAnimationFrame = fn => {
            bilder.set(++bildNr, fn);
            if (!bildLaeuft && !pausiert) bildLaeuft = nativ.raf(bildSchleife);
            return bildNr;
        };
        window.cancelAnimationFrame = nr => { bilder.delete(nr); };
        window.webkitRequestAnimationFrame = window.requestAnimationFrame;
        window.setTimeout = (fn, ms, ...werte) => {
            const los = () => aufruf(fn).apply(window, werte);
            const nr = nativ.timeout(() => { if (pausiert) wartend.set(nr, los); else los(); }, ms);
            return nr;
        };
        window.clearTimeout = nr => { wartend.delete(nr); nativ.clearTimeout(nr); };
        window.setInterval = (fn, ms, ...werte) => nativ.interval(() => { if (!pausiert) aufruf(fn).apply(window, werte); }, ms);

        const M = HTMLMediaElement.prototype;
        const stumm = Object.getOwnPropertyDescriptor(M, 'muted');
        const laut = Object.getOwnPropertyDescriptor(M, 'volume');
        const nPlay = M.play;
        const wunsch = m => {
            if (!gewollt.has(m)) gewollt.set(m, { stumm: stumm.get.call(m) && !m.hasAttribute('data-astrie-ton'), laut: laut.get.call(m) });
            return gewollt.get(m);
        };
        const anwenden = m => {
            const w = wunsch(m);
            stumm.set.call(m, w.stumm || !ton.an);
            laut.set.call(m, Math.max(0, Math.min(1, w.laut * ton.laut)));
        };
        Object.defineProperty(M, 'muted', { configurable: true, get() { return wunsch(this).stumm; }, set(w) { wunsch(this).stumm = Boolean(w); anwenden(this); } });
        Object.defineProperty(M, 'volume', { configurable: true, get() { return wunsch(this).laut; }, set(w) { wunsch(this).laut = Math.max(0, Math.min(1, Number(w) || 0)); anwenden(this); } });
        M.play = function () {
            medien.add(this);
            anwenden(this);
            if (pausiert) { this.astrieWeiter = true; return Promise.resolve(); }
            return nPlay.call(this).catch(fehler => {
                if (fehler?.name !== 'NotAllowedError') throw fehler;
                stumm.set.call(this, true);         // mit Ton nicht erlaubt: dann wenigstens das Bild
                return nPlay.call(this);
            });
        };
        tonAnwenden = () => {
            document.querySelectorAll('video, audio').forEach(m => medien.add(m));
            medien.forEach(anwenden);
            kontexte.forEach(k => { k.astrieGain.gain.value = ton.an ? ton.laut : 0; });
            window.astrieTonWechsel?.(ton.an);      // Szenen: Töne gar nicht erst abspielen, solange sie aus sind
        };
        for (const name of ['AudioContext', 'webkitAudioContext']) {
            const N = window[name];
            if (!N) continue;
            window[name] = class AudioContext extends N {
                constructor(o) {
                    super(o);
                    const gain = this.createGain();
                    gain.gain.value = ton.an ? ton.laut : 0;
                    gain.connect(super.destination);
                    Object.defineProperty(this, 'astrieGain', { value: gain });
                    kontexte.add(this);
                }
                get destination() { return this.astrieGain || super.destination; }
            };
        }
        pauseSetzen = an => {
            if (an === pausiert) return;
            if (an) {
                hoerer('setPaused', true);
                pausiert = true;
                document.querySelectorAll('video, audio').forEach(m => medien.add(m));
                medien.forEach(m => { if (!m.paused) { m.astrieWeiter = true; m.pause(); } });
                kontexte.forEach(k => { if (k.state === 'running') { k.astrieWeiter = true; k.suspend(); } });
                document.getAnimations?.().forEach(a => { if (a.playState === 'running') { a.pause(); a.astrieWeiter = true; } });
                return;
            }
            pausiert = false;
            medien.forEach(m => { if (m.astrieWeiter) { m.astrieWeiter = false; m.play().catch(() => {}); } });
            kontexte.forEach(k => { if (k.astrieWeiter) { k.astrieWeiter = false; k.resume(); } });
            document.getAnimations?.().forEach(a => { if (a.astrieWeiter) { a.astrieWeiter = false; a.play(); } });
            const faellig = [...wartend.values()];
            wartend.clear();
            faellig.forEach(fn => nativ.timeout(fn));
            if (bilder.size && !bildLaeuft) bildLaeuft = nativ.raf(bildSchleife);
            hoerer('setPaused', false);
        };
    }
    let pauseSetzen = () => {};

    // ------------------------------------------------------------------ API von Wallpaper Engine

    const hoerer = (name, ...werte) => {
        const h = window.wallpaperPropertyListener;
        if (typeof h?.[name] !== 'function') return;
        try { h[name](...werte); } catch (fehler) { console.error('[Wallpaper]', fehler); }
    };
    const rueckrufe = {};
    const zuletzt = {};
    const rufen = (art, wert) => { try { rueckrufe[art]?.(wert); } catch (fehler) { console.error('[Wallpaper]', fehler); } };

    function apiAnlegen() {
        const anmelden = art => fn => {
            if (typeof fn !== 'function') return;
            rueckrufe[art] = fn;
            sagen('will', { art });
            if (zuletzt[art]) nativ.timeout(() => rufen(art, zuletzt[art]));
        };
        window.wallpaperRegisterAudioListener = anmelden('audio');
        window.wallpaperRegisterMediaStatusListener = anmelden('status');
        window.wallpaperRegisterMediaPropertiesListener = anmelden('titel');
        window.wallpaperRegisterMediaThumbnailListener = anmelden('cover');
        window.wallpaperRegisterMediaPlaybackListener = anmelden('wiedergabe');
        window.wallpaperRegisterMediaTimelineListener = anmelden('zeit');
        window.wallpaperMediaIntegration = { PLAYBACK_STOPPED: 0, PLAYBACK_PLAYING: 1, PLAYBACK_PAUSED: 2 };
        // Extras von AstrieOS. In Wallpaper Engine gibt es das Objekt nicht, also vorher prüfen: window.astrieWallpaper?.on(…)
        const extras = { farben: new Set(), takt: new Set(), kiai: new Set(), bild: new Set(), wetter: new Set(), lyrics: new Set() };
        window.astrieWallpaper = Object.freeze({
            version: 1,
            on(art, fn) {
                if (!extras[art] || typeof fn !== 'function') throw new TypeError("astrieWallpaper.on('farben' | 'takt' | 'kiai' | 'bild' | 'wetter' | 'lyrics', funktion)");
                if (!rueckrufe[art]) anmelden(art)(wert => extras[art].forEach(f => { try { f(wert); } catch (fehler) { console.error('[Wallpaper]', fehler); } }));
                else if (zuletzt[art]) nativ.timeout(() => fn(zuletzt[art]));
                extras[art].add(fn);
                return () => extras[art].delete(fn);
            }
        });
        window.wallpaperRequestRandomFileForProperty = (name, fn) => {
            const pfade = ordner[name]?.pfade;
            if (pfade?.length && typeof fn === 'function') nativ.timeout(() => fn(name, pfade[Math.floor(Math.random() * pfade.length)]));
        };
    }
    /** Regler „directory“: { name: { modus, pfade } }. Bei „fetchall“ bekommt das Wallpaper die ganze Liste, sonst fragt es nach einzelnen. */
    const ordner = {};
    function ordnerSetzen(name, modus, pfade) {
        const alt = ordner[name]?.pfade || [];
        ordner[name] = { modus, pfade };
        if (modus !== 'fetchall') return;
        if (alt.length) hoerer('userDirectoryFilesRemoved', name, alt);
        if (pfade.length) hoerer('userDirectoryFilesAddedOrChanged', name, pfade);
    }

    // Live-Daten: AstrieOS fragt an Stelle des Wallpapers (Live_daten.js). Hier kommt nur die fertige Antwort an.
    const WETTER = /^https:\/\/(api|geocoding-api)\.open-meteo\.com\//i, LYRICS = /^https:\/\/lrclib\.net\/api\//i;
    const live = { an: false, ort: null, lyrics: false }, liveOffen = new Map();
    let liveNr = 0;
    const liveFragen = url => new Promise((ok, fehler) => {
        const nr = ++liveNr;
        liveOffen.set(nr, ({ status, text }) => status ? ok(new Response(text, { status, headers: { 'content-type': 'application/json' } })) : fehler(new TypeError('Failed to fetch')));
        sagen('live', { nr, url: url.slice(0, 2000) });
        nativ.timeout(() => { if (liveOffen.delete(nr)) fehler(new TypeError('Failed to fetch')); }, 15000);
    });

    let unterMaus = null, gefangen = null, gedrueckt = false, letzte = null;
    /** Live2D & Co. halten den Zeiger beim Ziehen fest. Unserer (Nummer 1) ist nachgebaut, das Original würde einen Fehler werfen. */
    function zeigerPatchen() {
        const E = Element.prototype, n = { set: E.setPointerCapture, los: E.releasePointerCapture, hat: E.hasPointerCapture };
        E.setPointerCapture = function (id) { if (id !== 1) return n.set.call(this, id); if (gedrueckt) gefangen = this; };
        E.releasePointerCapture = function (id) { if (id !== 1) return n.los.call(this, id); if (gefangen === this) gefangen = null; };
        E.hasPointerCapture = function (id) { return id === 1 ? gefangen === this : n.hat.call(this, id); };
    }
    function maus({ x, y, art }) {
        if (art === 'down') gedrueckt = true;
        else if (art !== 'move') gedrueckt = false;
        const weg = letzte ? [x - letzte[0], y - letzte[1]] : [0, 0];
        letzte = [x, y];
        const tasten = { buttons: gedrueckt ? 1 : 0, movementX: weg[0], movementY: weg[1] };
        const ziel = gefangen?.isConnected ? gefangen : document.elementFromPoint(x, y) || document.documentElement;
        if (!ziel) return;
        const k = ziel.localName === 'iframe' && [...kinder].find(x => x.rahmen === ziel);
        if (k) { const r = ziel.getBoundingClientRect(); k.port.postMessage({ t: 'maus', art, x: x - r.left - ziel.clientLeft, y: y - r.top - ziel.clientTop }); return; }
        const senden = (el, typ, bubbles = true, mehr = {}) => {
            const o = { bubbles, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, ...tasten, ...mehr };
            el.dispatchEvent(typ.includes('pointer') && window.PointerEvent ? new PointerEvent(typ, { ...o, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: typ === 'pointermove' ? -1 : 0, pressure: gedrueckt ? 0.5 : 0 }) : new MouseEvent(typ, o));
        };
        if (ziel !== unterMaus) {
            if (unterMaus?.isConnected) { senden(unterMaus, 'mouseout'); senden(unterMaus, 'mouseleave', false); }
            unterMaus = ziel;
            senden(ziel, 'mouseover');
            senden(ziel, 'mouseenter', false);
        }
        if (art === 'move') { senden(ziel, 'pointermove'); senden(ziel, 'mousemove'); }
        else if (art === 'down') { senden(ziel, 'pointerdown'); senden(ziel, 'mousedown'); }
        else if (art === 'up') { senden(ziel, 'pointerup'); senden(ziel, 'mouseup'); senden(ziel, 'click'); }
        else if (art === 'weg') { senden(ziel, 'pointerup'); senden(ziel, 'mouseup'); }     // losgelassen, aber kein Klick
        if (!gedrueckt && gefangen) { const el = gefangen; gefangen = null; senden(el, 'lostpointercapture'); }
    }

    // ------------------------------------------------------------------ Start

    async function los(d) {
        for (const { pfad, blob } of d.dateien) dateien.set(pfad.toLowerCase(), { pfad, blob });
        netz = new Map(Object.entries(d.netz || {}));
        netzVon = new Map([...netz].map(([a, p]) => [p, a]));
        tiefe = d.tiefe || 0;
        start = { ...d, dateien: null };
        await Promise.all([...dateien.values()].map(async x => { if (/^(css|m?js)$/.test(endung(x.pfad))) x.text = await x.blob.text(); }));
        seite = scheinbar(d.einstieg);
        fps = d.allgemein.fps;
        ton = d.ton;
        Object.assign(live, d.live);
        const html = htmlBauen(await dateien.get(d.einstieg.toLowerCase()).blob.text());
        patchen();
        taktPatchen();
        zeigerPatchen();
        apiAnlegen();
        if (d.szene) { window.astrieWerte = d.werte; window.astrieSprache = d.allgemein.language; window.astrieAblage = d.ablage; window.astrieAblageMerken = text => sagen('ablage', { text }); }      // unser Renderer braucht sie schon beim Bauen
        if (d.live2d) {
            window.astrieMerken = werte => sagen('merken', { werte });
            if (d.ohneBild) window.astrieVorschau = bild => sagen('vorschaubild', { bild });
        }
        if (!d.szene && d.sparsam) ohneKantenglaettung();

        document.open();                       // räumt alle Ereignis-Empfänger weg, darum erst danach anmelden
        if (!d.szene) window.addEventListener('message', kindAnnehmen);
        beobachten();
        const gesperrt = new Set();
        document.addEventListener('securitypolicyviolation', e => {
            let host = '';
            try { host = new URL(e.blockedURI).hostname; } catch { return; }
            if (!host || host === 'wallpaper.invalid' || gesperrt.has(host) || gesperrt.size >= 10) return;
            gesperrt.add(host);
            sagen('gesperrt', { host });
        });
        document.addEventListener('play', e => { if (e.target instanceof HTMLMediaElement && !medien.has(e.target)) { medien.add(e.target); tonAnwenden(); } }, true);
        // Grafiktreiber neu gestartet (z. B. nach dem Ruhezustand): Unser Renderer fängt am einfachsten von vorn an. Andere Wallpaper
        // bekommen erst Zeit, es selbst zu lösen. Manche geben ihren Kontext auch absichtlich frei und entfernen das Canvas.
        document.addEventListener('webglcontextlost', e => {
            if (d.szene) { sagen('neustart'); return; }
            const c = e.target;
            nativ.timeout(() => {
                const gl = c.isConnected && (c.getContext('webgl2') || c.getContext('webgl'));
                if (gl && gl.isContextLost()) sagen('neustart');
            }, 5000);
        }, true);
        let fertig = false;
        const geladen = async () => {
            if (fertig) return;
            fertig = true;
            // Unser Szenen-Renderer (Szenen_renderer.js) lädt noch Texturen und meldet sich selbst.
            if (d.szene) try { await window.astrieBereit; } catch (fehler) { console.error('[Wallpaper]', fehler); sagen('fehler', { text: String(fehler?.message || fehler) }); return; }
            if (d.szene && Number.isFinite(window.astrieAusschnitt)) {
                d.werte._astrie_lage = { value: window.astrieAusschnitt };
                sagen('ausschnitt', { wert: window.astrieAusschnitt });
            }
            tonAnwenden();
            hoerer('applyUserProperties', d.werte);
            hoerer('applyGeneralProperties', d.allgemein);
            for (const [name, o] of Object.entries(d.ordner || {})) ordnerSetzen(name, o.modus, o.pfade);
            if (d.pausiert) pauseSetzen(true);
            sagen('fertig');
            // Szene ist auf der Grafikkarte: Paket und Adressen freigeben, das sind oft über 100 MB.
            if (d.szene && !d.live2d) { for (const x of dateien.values()) if (x.url) URL.revokeObjectURL(x.url); dateien.clear(); zurueck.clear(); }
        };
        window.addEventListener('load', () => nativ.timeout(geladen));
        nativ.timeout(geladen, 10000);         // eine hängende Datei soll nicht alles aufhalten
        document.write(html);
        document.close();
    }

    window.addEventListener('message', function anfang(event) {
        if (event.source !== CHEF || !event.ports[0]) return;
        window.removeEventListener('message', anfang);
        port = event.ports[0];
        port.onmessage = ({ data: n }) => {
            // Was für uns gilt, gilt auch für eingebettete Seiten. Regler, Ordner und Ton merken, falls später noch eine dazukommt.
            if (start) {
                if (n.t === 'werte') Object.assign(start.werte, n.werte);
                else if (n.t === 'allgemein') start.allgemein = n.allgemein;
                else if (n.t === 'ordner') start.ordner = { ...start.ordner, [n.name]: { modus: n.modus, pfade: n.dateien.map(x => x.pfad) } };
            }
            if (kinder.size && n.t !== 'ping' && n.t !== 'maus') kinderSagen(n);
            if (n.t === 'ping') { sagen('pong', { takte, zeit: taktZeit }); takte = taktZeit = 0; }
            else if (n.t === 'datei') dateien.set(n.pfad.toLowerCase(), { pfad: n.pfad, blob: n.blob });      // vom Nutzer gewählt (Regler „file“)
            else if (n.t === 'ordner') { for (const x of n.dateien) dateien.set(x.pfad.toLowerCase(), x); ordnerSetzen(n.name, n.modus, n.dateien.map(x => x.pfad)); }
            else if (n.t === 'werte') hoerer('applyUserProperties', n.werte);
            else if (n.t === 'allgemein') { fps = n.allgemein.fps; hoerer('applyGeneralProperties', n.allgemein); }
            else if (n.t === 'live') Object.assign(live, { an: n.an, ort: n.ort, lyrics: n.lyrics });
            else if (n.t === 'liveAntwort') { const fn = liveOffen.get(n.nr); liveOffen.delete(n.nr); fn?.(n); }
            else if (n.t === 'pause') pauseSetzen(n.an);
            else if (n.t === 'rezept') (window.astrieRezept?.() ?? Promise.resolve({ grund: 'Keine Szene' })).then(r => sagen('rezept', r), f => sagen('rezept', { grund: String(f?.message || f) }));      // Nativ_wallpaper.js
            else if (n.t === 'ton') { ton = n.ton; tonAnwenden(); }
            else if (n.t === 'maus') { if (!pausiert) maus(n); }
            else if (n.t === 'audio') { if (!pausiert) rufen('audio', Array.from(n.werte)); }
            else if (n.t === 'medien') { zuletzt[n.art] = n.wert; rufen(n.art, n.wert); }
        };
        los(event.data).catch(fehler => { console.error('[Wallpaper]', fehler); sagen('fehler', { text: String(fehler?.message || fehler) }); });
    });
    CHEF.postMessage({ astrieWallpaper: 'bereit' }, '*');
};
