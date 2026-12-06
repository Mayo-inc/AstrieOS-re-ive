/**
 * Animationen – eine Stufe für alles (Einstellungen → Display → Grafik → „Animationen“):
 *  - Ruhig:     fast keine Bewegung (wie „Bewegung reduzieren“). Kein Vollbild-Erfolg, kein Takt-Puls.
 *  - Normal:    so wie bisher (Standard).
 *  - Verspielt: Extra-Animationen überall – Fenster federn, Listen kommen gestaffelt herein, Symbole hüpfen,
 *               Widgets schweben … (ui/Ui_css/Animationen.css). Reine Zierde, alles optional.
 * Setzt `anim-ruhig` / `anim-verspielt` auf <html> und meldet Änderungen als `astrie-animationen`.
 * Die System-Einstellung „Bewegung reduzieren“ gewinnt immer.
 */
const Animationen = {
    EINSTELLUNG: 'animationen',
    STUFEN: ['ruhig', 'normal', 'verspielt'],
    NAMEN: { ruhig: 'Ruhig', normal: 'Normal', verspielt: 'Verspielt' },

    stufe() {
        const wert = window.Nutzerspeicher?.getSetting?.(this.EINSTELLUNG, 'normal');
        return this.STUFEN.includes(wert) ? wert : 'normal';
    },

    _systemRuhig() {
        return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    },

    /** Möglichst wenig Bewegung? (eigene Stufe oder System) */
    ruhig() {
        return this.stufe() === 'ruhig' || this._systemRuhig();
    },

    verspielt() {
        return this.stufe() === 'verspielt' && !this._systemRuhig();
    },

    setzen(stufe) {
        if (!this.STUFEN.includes(stufe)) return;
        window.Nutzerspeicher?.setSetting?.(this.EINSTELLUNG, stufe);
        this.anwenden();
    },

    weiter() {
        const i = this.STUFEN.indexOf(this.stufe());
        this.setzen(this.STUFEN[(i + 1) % this.STUFEN.length]);
    },

    anwenden() {
        const stufe = this.stufe();
        const root = document.documentElement;
        root.classList.toggle('anim-ruhig', stufe === 'ruhig');
        root.classList.toggle('anim-verspielt', stufe === 'verspielt');
        const span = document.getElementById('Animationen-stufe');
        if (span && span.textContent !== this.NAMEN[stufe]) span.textContent = this.NAMEN[stufe];
        if (this._zuletzt !== stufe) {
            this._zuletzt = stufe;
            window.dispatchEvent(new CustomEvent('astrie-animationen', { detail: { stufe } }));
        }
    },

    _binden() {
        const knopf = document.getElementById('Animationen-stufe')?.closest('.Placeholder-btn');
        if (knopf && !knopf.dataset.animBinden) {
            knopf.dataset.animBinden = '1';
            knopf.setAttribute('role', 'button');
            knopf.tabIndex = 0;
            const weiter = () => {
                this.weiter();
                try { window.Sound?.play?.('default-select'); } catch { /* nur Beiwerk */ }
            };
            knopf.addEventListener('click', weiter);
            knopf.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    weiter();
                }
            });
        }
        this.anwenden();
    },

    init() {
        this.anwenden();
        document.addEventListener('settings-template-ready', () => this._binden());
        // Gespeicherte Einstellungen sind erst nach Nutzerspeicher/Kontowechsel/Import sicher da.
        ['DOMContentLoaded'].forEach(name => document.addEventListener(name, () => this._binden(), { once: true }));
        window.addEventListener('astrie-account-changed', () => this.anwenden());
        window.addEventListener('storage', () => this.anwenden());
        this._binden();
    }
};

window.Animationen = Animationen;
Animationen.init();
