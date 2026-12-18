/* AstrieOS – Hintergrund von selbst wechseln (Einstellungen › Desktop › Deine Hintergründe).
 *
 *   HintergrundWechsel.werte             { takt: 'aus' | 'start' | '15' | '60' | '180' | 'tag', aus: 'alle' | 'favoriten' }
 *   HintergrundWechsel.setzen({ takt })  ändern
 *   HintergrundWechsel.jetzt()           sofort einen anderen nehmen → true, wenn es einen gab
 *   HintergrundWechsel.naechster()       Date des nächsten Wechsels oder null
 *
 * Gemischt wie ein Kartenstapel: Erst wenn alle dran waren, kommt einer zum zweiten Mal. Der Zeitpunkt des letzten Wechsels steht in
 * den Einstellungen, damit Neuladen und mehrere Tabs nicht durcheinanderkommen. Wählt der Nutzer selbst, beginnt die Zeit von vorn. */
(() => {
    const ns = () => window.Nutzerspeicher;
    const TAKTE = ['aus', 'start', '15', '60', '180', 'tag'];
    const EIN_TAG = 86400000;
    let stapel = [], letzter = null, laeuft = false;
    const gesperrt = () => !document.querySelector('.Gretter-ui.fertig');

    const Wechsel = {
        TAKTE,
        get werte() {
            const w = ns()?.getSetting?.('hintergrundWechsel', null) || {};
            return { takt: TAKTE.includes(w.takt) ? w.takt : 'aus', aus: w.aus === 'favoriten' ? 'favoriten' : 'alle' };
        },
        get zeit() { return Number(ns()?.getSetting?.('hintergrundWechselZeit', 0)) || 0; },
        _zeitSetzen() { ns()?.setSetting?.('hintergrundWechselZeit', Date.now()); },
        setzen(neu) {
            ns()?.setSetting?.('hintergrundWechsel', { ...this.werte, ...neu });
            stapel = [];
            this._zeitSetzen();
        },
        auswahl() {
            const liste = ns()?.ladeWallpaperListe?.() || [];
            return this.werte.aus === 'favoriten' ? liste.filter(w => w.favorit) : liste;
        },
        naechster() {
            const { takt } = this.werte, zeit = this.zeit;
            if (!zeit || this.auswahl().length < 2) return null;
            if (takt === 'tag') return new Date(new Date(zeit).setHours(24, 0, 0, 0));
            return Number(takt) ? new Date(zeit + Number(takt) * 60000) : null;
        },

        async jetzt() {
            if (laeuft || !ns()) return false;
            laeuft = true;
            try {
                const da = this.auswahl().filter(w => !w.isCurrent), ids = new Set(da.map(w => w.id));
                stapel = stapel.filter(id => ids.has(id));
                if (!stapel.length) {
                    stapel = [...ids];
                    for (let i = stapel.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [stapel[i], stapel[j]] = [stapel[j], stapel[i]]; }
                }
                // Fehlt eine Datei, ist einfach der nächste dran.
                while (stapel.length) {
                    const id = stapel.pop();
                    window.WebWallpaper?.freigeben?.(id);
                    if (!await ns().setzeWallpaperAlsAktiv(id)) continue;
                    letzter = id;
                    this._zeitSetzen();
                    window.Hintergruende?.zeichnen?.();
                    return true;
                }
                return false;
            } finally { laeuft = false; }
        },

        pruefen() {
            const wann = this.naechster();
            // Nicht, wenn niemand hinsieht oder gerade jemand an den Reglern dreht
            if (!wann || Date.now() < wann || Date.now() - this.zeit < 0 || document.hidden || gesperrt() || window.WebWallpaper?.ansicht) return;
            this.jetzt();
        }
    };

    window.addEventListener('astrie-background-changed', () => {
        const id = ns()?.hintergrundLaden?.().wallpaperId || null;
        if (laeuft || id === letzter) { letzter = id; return; }
        const erster = letzter === null;
        letzter = id;
        if (!erster && Wechsel.werte.takt !== 'aus') Wechsel._zeitSetzen();
    });
    window.addEventListener('astrie-session-started', () => {
        const { takt } = Wechsel.werte;
        if (takt === 'start') Wechsel.jetzt();
        else if (takt !== 'aus' && Date.now() - Wechsel.zeit > 30 * EIN_TAG) Wechsel._zeitSetzen();      // lange weg gewesen oder Uhr verstellt
        else Wechsel.pruefen();
    });
    window.setInterval(() => Wechsel.pruefen(), 15000);
    document.addEventListener('visibilitychange', () => Wechsel.pruefen());
    window.HintergrundWechsel = Wechsel;
})();
