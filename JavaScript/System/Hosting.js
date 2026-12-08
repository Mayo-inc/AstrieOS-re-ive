/* Hosting: Woher kommt AstrieOS gerade? Netlify, Docker, ein Handy oder ein anderer eigener Server.
 * Zeigt es im Early-access-Wasserzeichen („Server: …“).
 *
 * Erkennung (ein HEAD auf /version.json, geht am Service Worker vorbei):
 *   - Header „X-Astrie-Hosting“ setzt der eigene Server (Werkzeuge/Server/astrie_server.py): docker | handy | lokal
 *   - Netlify erkennt man an „X-Nf-Request-Id“ / „Server: Netlify“ (auch mit eigener Domain), sonst an *.netlify.app
 *   - Wo: dieses Gerät (localhost), Heimnetz (private IP, *.local) oder Internet
 * Ohne HTTPS auf einem anderen Gerät gehen Passwörter, Offline-Modus, Kamera und Mikrofon nicht – das steht dann dabei.
 */
const AstrieHosting = {
    info: null,

    NAMEN: { netlify: 'Netlify', docker: 'Docker', handy: 'Handy', lokal: 'Eigener Server' },

    async erkennen() {
        const host = location.hostname;
        let art = null;
        try {
            const antwort = await fetch('/version.json', { method: 'HEAD', cache: 'no-store' });
            const eigen = antwort.headers.get('x-astrie-hosting');
            if (eigen) art = eigen.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
            else if (antwort.headers.has('x-nf-request-id') || /netlify/i.test(antwort.headers.get('server') || '')) art = 'netlify';
        } catch {
            // offline: dann nur über den Namen
        }
        if (!art && /\.netlify\.app$/i.test(host)) art = 'netlify';
        const ort = this._ort(host);
        this.info = {
            art: art || 'unbekannt',
            ort,                                   // 'geraet' | 'netz' | 'internet'
            host,
            sicher: window.isSecureContext,        // false = http:// auf einem anderen Gerät
            text: ''
        };
        this.info.text = this._text(this.info);
        this.info.kurz = this._kurz(this.info);
        this._zeigen();
        window.dispatchEvent(new CustomEvent('astrie-hosting', { detail: this.info }));
        return this.info;
    },

    _ort(host) {
        const h = host.replace(/^\[|\]$/g, '');
        if (h === 'localhost' || h === '::1' || /^127\./.test(h) || h === '') return 'geraet';
        if (/\.(local|lan|home|fritz\.box|home\.arpa)$/i.test(h) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(h) || /^f[cd][0-9a-f]{2}:/i.test(h)) return 'netz';
        return 'internet';
    },

    _text({ art, ort, host, sicher }) {
        if (art === 'netlify') return 'Netlify';
        const t = (x, ...w) => (window.Sprache ? Sprache.t(x, ...w) : x.replace(/\{(\d+)\}/g, (_, i) => w[i - 1]));
        const wo = ort === 'geraet' ? 'localhost' : ort === 'netz' ? t('Heimnetz ({1})', host) : host;
        let text;
        if (art === 'unbekannt') text = ort === 'geraet' ? 'Localhost' : `${t('Selbst gehostet')} · ${wo}`;
        else text = `${t(this.NAMEN[art] || art)} · ${wo}`;
        if (!sicher) text += ` ${t('· ohne HTTPS')}`;
        return text;
    },

    /** Kurz für enge Stellen (Touch-Schnelleinstellungen): „Netlify“, „Handy“, „Localhost“ … */
    _kurz({ art, ort, sicher }) {
        let kurz = this.NAMEN[art] || (art === 'unbekannt' ? (ort === 'geraet' ? 'Localhost' : 'Selbst gehostet') : art);
        if (!sicher) kurz += ' (ohne HTTPS)';
        return kurz;
    },

    _zeigen() {
        const ziel = document.getElementById('Early-access-server');
        if (!ziel) return;
        ziel.textContent = this.info.text;
        ziel.title = this.info.sicher
            ? 'Woher AstrieOS gerade geladen wird'
            : 'Ohne HTTPS erlaubt der Browser auf diesem Gerät keine Passwörter, keinen Offline-Modus, keine Kamera und kein Mikrofon. Den Server mit --https starten (Werkzeuge/Server/README.md).';
        if (!this.info.sicher) this._warnen();
    },

    /** Einmal pro Sitzung, sobald Meldungen gehen: sonst wundert man sich, warum das Passwort „falsch“ ist. */
    _warnen() {
        if (sessionStorage.getItem('astrie-hosting-gewarnt')) return;
        const los = () => {
            if (!window.Popup?.toast) return void setTimeout(los, 1500);
            sessionStorage.setItem('astrie-hosting-gewarnt', '1');
            window.Popup.toast('Ohne HTTPS gehen hier keine Passwörter, kein Offline-Modus, keine Kamera und kein Mikrofon. Am Server: --https.', { title: 'Unsichere Verbindung', type: 'warning' });
        };
        setTimeout(los, 2500);
    }
};

window.AstrieHosting = AstrieHosting;
AstrieHosting.erkennen();
