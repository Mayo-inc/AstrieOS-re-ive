/* Über AstrieOS – Version, Gerät, Grafik, Speicher und Browser auf einen Blick.
 *
 * Füllt die Seite „Über AstrieOS“ in den Einstellungen (ui/Einstellungen.html, #Settings_info). Die Seite gibt es
 * im Desktop (Re-ive! und Orbit), im TV-Modus und auf dem Handy – das Aussehen kommt jeweils von dort.
 * Alles wird nur im Browser gelesen, nichts verlässt das Gerät. Browser verraten nicht alles (z. B. Firefox keinen
 * Arbeitsspeicher, Safari keinen Akku) – dann steht „Nicht verfügbar“ da.
 * „Kopieren“ legt alles als Text in die Zwischenablage (praktisch für Fehlerberichte).
 *
 *   AstrieInfo.sammeln()  → Promise<[{ titel, zeilen: [[name, wert, id], …] }, …]>
 *   AstrieInfo.alsText()  → Promise<string> */
const AstrieInfo = {
    NV: 'Nicht verfügbar',
    _gpu: null,
    _hz: null,

    // ------------------------------------------------------------------ Einzelne Werte

    version() {
        return window.ASTRIEOS_VERSION || document.querySelector('.Early-access-text p')?.textContent.match(/\d+\.\d+\.\d+/)?.[0] || '?';
    },

    oberflaeche() {
        const t = window.Touch;
        if (t?.aktiv) return `Touch · ${t.DESIGNS?.[t.design]?.name || t.design}`;
        if (document.documentElement.classList.contains('tv-modus') || document.body.classList.contains('tv-modus')) return 'TV-Modus (großer Bildschirm)';
        return { orbit: 'Desktop · Orbit', expressive: 'Desktop · Expressive' }[window.Orbit?.modus?.()] || 'Desktop · Re-ive! (klassisch)';
    },

    render() {
        const r = window.AstrieRender;
        if (!r) return 'Normale';
        const name = r.LABELS?.[r.mode] || r.mode || 'Normale';
        return `${name}${r.useGpu?.() ? ' · GPU (WebGL2)' : ''}`;
    },

    /** Betriebssystem aus dem User-Agent (Client Hints liefern auf Chromium die genaue Version). */
    async system() {
        const ua = navigator.userAgent || '';
        const hints = navigator.userAgentData;
        if (hints?.getHighEntropyValues) {
            try {
                const h = await hints.getHighEntropyValues(['platformVersion', 'model']);
                let name = h.platform || hints.platform;
                if (name === 'Windows') {
                    const major = parseInt(h.platformVersion, 10);
                    name = major >= 13 ? 'Windows 11' : major > 0 ? 'Windows 10' : 'Windows';
                } else if (h.platformVersion && name !== 'Linux') name += ` ${h.platformVersion.replace(/(\.0)+$/, '')}`;
                return { system: name || this.NV, modell: this._modell(h.model) };
            } catch { /* weiter mit dem User-Agent */ }
        }
        let system = this.NV;
        let m;
        if ((m = ua.match(/Android ([\d.]+)/))) system = `Android ${m[1]}`;
        else if ((m = ua.match(/(?:iPhone|CPU) OS ([\d_]+)/))) system = `iOS ${m[1].replace(/_/g, '.')}`;
        else if ((m = ua.match(/Windows NT ([\d.]+)/))) system = m[1] === '10.0' ? 'Windows 10/11' : `Windows NT ${m[1]}`;
        else if ((m = ua.match(/Mac OS X ([\d_]+)/))) system = `macOS ${m[1].replace(/_/g, '.')}`;
        else if (/CrOS/.test(ua)) system = 'ChromeOS';
        else if (/Linux/.test(ua)) system = 'Linux';
        // Android-Browser nennen oft das Modell: „Android 14; Pixel 7“
        const modell = ua.match(/Android [\d.]+; ([^;)]+?)(?: Build|\))/)?.[1]?.trim();
        return { system, modell: this._modell(modell) };
    },

    /** Chrome & Co. ersetzen das Modell zum Schutz der Privatsphäre durch „K“ – das ist kein Name. */
    _modell(name) {
        const m = String(name || '').trim();
        return m && m !== 'K' && !/^Android/i.test(m) ? m : '';
    },

    browser() {
        const ua = navigator.userAgent || '';
        const paare = [
            [/Edg\/([\d]+)/, 'Microsoft Edge'], [/OPR\/([\d]+)/, 'Opera'], [/SamsungBrowser\/([\d]+)/, 'Samsung Internet'],
            [/Firefox\/([\d]+)/, 'Firefox'], [/Chrome\/([\d]+)/, 'Chrome'], [/Version\/([\d.]+).*Safari/, 'Safari']
        ];
        for (const [muster, name] of paare) {
            const m = ua.match(muster);
            if (m) return `${name} ${m[1]}`;
        }
        return this.NV;
    },

    /** Grafikkarte über WebGL (Firefox zeigt nur eine grobe Klasse, Chrome oft den echten Namen). */
    grafik() {
        if (this._gpu) return this._gpu;
        let text = this.NV;
        try {
            const canvas = document.createElement('canvas');
            const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
            if (gl) {
                const ext = gl.getExtension('WEBGL_debug_renderer_info');
                const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
                text = String(name || '').replace(/^ANGLE \((.*)\)$/, '$1').replace(/, (Direct3D|OpenGL|Vulkan).*$/, '').replace(/\s+\(0x[0-9a-f]+\)/i, '').trim() || this.NV;
                const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
                text += ` · ${webgl2 ? 'WebGL 2' : 'WebGL 1'}`;
                gl.getExtension('WEBGL_lose_context')?.loseContext();
            }
        } catch { /* bleibt „Nicht verfügbar“ */ }
        if (navigator.gpu) text += ' · WebGPU';
        this._gpu = text;
        return text;
    },

    /** Bildwiederholrate: eine halbe Sekunde requestAnimationFrame zählen (einmal, dann gemerkt). */
    hz() {
        if (this._hz && Date.now() - this._hzZeit < 30000) return this._hz;
        this._hzZeit = Date.now();
        this._hz = new Promise(resolve => {
            if (document.hidden) { resolve(null); return; }
            const zeiten = [];
            const schritt = t => {
                zeiten.push(t);
                if (zeiten.length < 61) requestAnimationFrame(schritt);
                else {
                    // Kürzere Abstände zählen: hängt die Seite kurz (z. B. beim Aufbauen), werden Abstände nur länger
                    const abstaende = zeiten.slice(1).map((z, i) => z - zeiten[i]).sort((a, b) => a - b);
                    const mitte = abstaende[Math.floor(abstaende.length * 0.2)];
                    // auf übliche Werte runden (60, 90, 120, 144 …)
                    const roh = 1000 / mitte;
                    const ueblich = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240, 360];
                    resolve(ueblich.reduce((a, b) => (Math.abs(b - roh) < Math.abs(a - roh) ? b : a)));
                }
            };
            requestAnimationFrame(schritt);
            window.setTimeout(() => resolve(null), 3000);
        });
        return this._hz;
    },

    bytes(n) {
        if (!Number.isFinite(n)) return '?';
        const e = ['B', 'KB', 'MB', 'GB', 'TB'];
        let i = 0;
        while (n >= 1000 && i < e.length - 1) { n /= 1000; i += 1; }
        return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1).replace('.', ',')} ${e[i]}`;
    },

    async speicher() {
        try {
            const s = await navigator.storage?.estimate?.();
            if (!s) return { belegt: this.NV, dauerhaft: this.NV };
            const dauerhaft = await navigator.storage.persisted?.();
            return {
                belegt: `${this.bytes(s.usage)} · erlaubt sind bis zu ${this.bytes(s.quota)}`,
                dauerhaft: dauerhaft === undefined ? this.NV : (dauerhaft ? 'Ja – der Browser löscht nichts von selbst' : 'Nein – bei wenig Platz darf der Browser aufräumen')
            };
        } catch {
            return { belegt: this.NV, dauerhaft: this.NV };
        }
    },

    async akku() {
        try {
            const a = await navigator.getBattery?.();
            if (!a) return this.NV;
            return `${Math.round(a.level * 100)} %${a.charging ? ' · lädt' : ''}`;
        } catch {
            return this.NV;
        }
    },

    controller() {
        try {
            const pads = [...(navigator.getGamepads?.() || [])].filter(Boolean);
            if (!pads.length) return 'Keiner verbunden';
            return pads.map(p => p.id.replace(/\s*\(.*?\)\s*/g, ' ').trim()).join(', ');
        } catch {
            return this.NV;
        }
    },

    // ------------------------------------------------------------------ Alles zusammen

    async sammeln() {
        const nv = this.NV;
        const nav = navigator;
        const [{ system, modell }, hz, speicher, akku] = await Promise.all([this.system(), this.hz(), this.speicher(), this.akku()]);
        const dpr = window.devicePixelRatio || 1;
        const sw = screen.width;
        const sh = screen.height;
        const verbindung = nav.connection || nav.mozConnection || nav.webkitConnection;
        const installiert = window.matchMedia?.('(display-mode: standalone)')?.matches || nav.standalone === true;
        const hosting = window.AstrieHosting?.info;
        const geraet = modell ? `${modell} · ${system}` : system;
        const dprText = String(Math.round(dpr * 100) / 100).replace('.', ',');
        const px = n => (Number.isInteger(dpr) ? Math.round(n * dpr) : Math.round(n * dpr / 8) * 8);
        // 30 Hz auf einem Handy heißt meistens: Energiesparmodus bremst den Browser
        const hzText = hz ? ` · ${hz} Hz${hz <= 30 && nav.maxTouchPoints ? ' (Energiesparen?)' : ''}` : '';
        return [
            { titel: 'AstrieOS', zeilen: [
                ['Version', `${this.version()} · Early access`, 'Info-version'],
                ['Client', 'Web-Version (Normale JavaScript)', 'Info-client'],
                ['Oberfläche', this.oberflaeche(), 'Info-oberflaeche'],
                ['Web-Render', this.render(), 'Info-render'],
                ['Server', hosting?.text || nv, 'Info-server'],
                ['Offline nutzbar', nav.serviceWorker?.controller ? 'Ja' : 'Nein (erst nach dem nächsten Laden)', 'Info-offline'],
                ['Als App installiert', installiert ? 'Ja' : 'Nein (im Browser geöffnet)', 'Info-app'],
                ['Mod-API', `Version ${window.AstrieMods?.API_VERSION ?? '?'}`, 'Info-modapi']
            ] },
            { titel: 'Gerät', zeilen: [
                ['Gerät', geraet, 'Info-geraet'],
                ['Prozessor', nav.hardwareConcurrency ? `${nav.hardwareConcurrency} Threads` : nv, 'Info-cpu'],
                ['Arbeitsspeicher', nav.deviceMemory ? `mindestens ${nav.deviceMemory} GB` : nv, 'Info-ram'],
                ['Grafik', this.grafik(), 'Info-gpu'],
                ['Bildschirm', `${px(sw)} × ${px(sh)} Pixel · ${dprText}×${hzText}`, 'Info-bildschirm'],
                ['Touchscreen', nav.maxTouchPoints ? `Ja · ${nav.maxTouchPoints} Finger` : 'Nein', 'Info-touch'],
                ['Akku', akku, 'Info-akku'],
                ['Controller', this.controller(), 'Info-controller']
            ] },
            { titel: 'Speicher', zeilen: [
                ['Belegt', speicher.belegt, 'Info-speicher'],
                ['Dauerhaft gespeichert', speicher.dauerhaft, 'Info-dauerhaft']
            ] },
            { titel: 'Browser & Netz', zeilen: [
                ['Browser', this.browser(), 'Info-browser'],
                ['Sprache', nav.language || nv, 'Info-sprache'],
                ['Zeitzone', Intl.DateTimeFormat().resolvedOptions().timeZone || nv, 'Info-zeitzone'],
                ['Verbindung', `${nav.onLine ? 'Online' : 'Offline'}${verbindung?.effectiveType ? ` · ${verbindung.effectiveType.toUpperCase()}` : ''}${verbindung?.downlink ? ` · ~${verbindung.downlink} Mbit/s` : ''}`, 'Info-netz'],
                ['Sichere Verbindung', window.isSecureContext ? 'Ja (HTTPS oder localhost)' : 'Nein – ohne HTTPS fehlen Offline-Modus, Kamera und Mikrofon', 'Info-https']
            ] }
        ];
    },

    async alsText() {
        const gruppen = await this.sammeln();
        const zeilen = [`AstrieOS re-ive ${this.version()} (Early access)`, `Stand: ${new Date().toLocaleString((window.Sprache?.locale || 'de-DE'))}`];
        gruppen.forEach(g => {
            zeilen.push('', `[${g.titel}]`);
            g.zeilen.forEach(([name, wert]) => zeilen.push(`${name}: ${wert}`));
        });
        zeilen.push('', `User-Agent: ${navigator.userAgent}`);
        return zeilen.join('\n');
    },

    // ------------------------------------------------------------------ Seite in den Einstellungen

    async auffrischen() {
        if (!document.getElementById('Info-version')) return;
        const gruppen = await this.sammeln();
        gruppen.forEach(g => g.zeilen.forEach(([, wert, id]) => {
            const el = document.getElementById(id);
            if (el && el.textContent !== wert) el.textContent = wert;
        }));
        const kopf = document.querySelector('[data-info-kopf-version]');
        if (kopf) kopf.textContent = `Early access · Version ${this.version()}`;
        const unter = document.querySelector('[data-info-kopf-unter]');
        if (unter) unter.textContent = `${gruppen[1].zeilen[0][1]} · ${this.browser()}`;
    },

    async kopieren(knopf) {
        const text = await this.alsText();
        let ok = false;
        try {
            await navigator.clipboard.writeText(text);
            ok = true;
        } catch {
            // ohne HTTPS gibt es keine Zwischenablage-API: altes execCommand
            const feld = document.createElement('textarea');
            feld.value = text;
            feld.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
            document.body.append(feld);
            feld.select();
            try { ok = document.execCommand('copy'); } catch { ok = false; }
            feld.remove();
        }
        const label = knopf?.querySelector('span');
        if (label) {
            label.textContent = ok ? 'Kopiert!' : 'Ging nicht';
            window.clearTimeout(this._kopierTimer);
            this._kopierTimer = window.setTimeout(() => { label.textContent = 'Infos kopieren'; }, 1800);
        }
        if (typeof Sound !== 'undefined') Sound.play(ok ? 'default-select' : 'error');
    },

    init() {
        document.addEventListener('settings-template-ready', () => this._binden());
        ['astrie-hosting', 'astrie-render-change', 'astrie-touch', 'online', 'offline', 'gamepadconnected', 'gamepaddisconnected']
            .forEach(typ => window.addEventListener(typ, () => this.auffrischen()));
        // Auffrischen, sobald die Seite zu sehen ist (Seite wechseln)
        document.addEventListener('astrie-einstellungen-seite', event => { if (event.detail?.id === 'info') this.auffrischen(); });
        this._binden();
    },

    _binden() {
        const knopf = document.querySelector('[data-info-kopieren]');
        if (knopf && !knopf.dataset.gebunden) {
            knopf.dataset.gebunden = '1';
            knopf.addEventListener('click', () => this.kopieren(knopf));
        }
        // Beim Öffnen der Einstellungen auffrischen
        const root = document.querySelector('.Einstellungen-placeholder');
        if (root && !root.dataset.infoBeobachtet) {
            root.dataset.infoBeobachtet = '1';
            new MutationObserver(() => { if (root.classList.contains('Open')) this.auffrischen(); }).observe(root, { attributes: true, attributeFilter: ['class'] });
        }
        this.auffrischen();
    }
};

window.AstrieInfo = AstrieInfo;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => window.setTimeout(() => AstrieInfo.init(), 0));
else window.setTimeout(() => AstrieInfo.init(), 0);
