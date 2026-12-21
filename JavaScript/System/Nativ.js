/* Nativ – AstrieOS als Inhalt der nativen Hülle (github.com/Mayo-inc/AstrieOS-native, Huelle/).
 *
 * Die Hülle ist eine Android-App, die Startseite, App-Liste, Übersicht und Schnelleinstellungen selbst zeichnet.
 * Die Apps selbst bleiben die aus dem Web: Die Hülle lädt diese Seite offline aus der App (?nativ=1) in ein WebView
 * und zeigt es, sobald eine App vorn ist. Diese Datei ist die Brücke dazwischen. Im Browser tut sie nichts.
 *
 * Hülle → Web (über evaluateJavascript):  AstrieNativ.oeffnen(id), .heim(), .beenden(id), .zurueck(), .design(name, schema)
 * Web → Hülle (Abruf an /_nativ/…, den die Hülle abfängt):  bereit, zu {id}, zurueck {erledigt}
 *
 * Im Nativ-Modus ist der Touch-Modus immer an, der Heimbalken gehört der Hülle (sie zeichnet ihn unter dem WebView),
 * und Updates kommen mit der App statt über den Service Worker. */
(() => {
    const p = new URLSearchParams(location.search);
    if (!p.has('nativ')) return;

    const melden = (befehl, daten = {}) => {
        fetch(`/_nativ/${befehl}?d=${encodeURIComponent(JSON.stringify(daten))}`).catch(() => { /* Hülle weg: egal */ });
    };

    const T = () => window.Touch;
    const design = () => T()?._designs?.[T().design];
    // Welches Fenster oder Overlay gehört zu welcher App der Hülle? Erst nach dem Öffnen bekannt.
    const offen = new Map();   // id → { win } | { el }
    let vorn = null;           // id der App, die die Hülle gerade zeigt
    let bereit = false;

    const nochOffen = eintrag => {
        if (eintrag?.win) {
            const w = window.WindowManager?.windows?.[eintrag.win];
            return Boolean(w && !w.minimized);
        }
        return Boolean(eintrag?.el && T()?.offeneOverlays?.().includes(eintrag.el));
    };

    /** Nach dem Start einer App warten, bis ihr Fenster oder Overlay oben liegt, und es sich merken. */
    const zuordnen = (id, vorher) => {
        const start = performance.now();
        const schauen = () => {
            if (vorn !== id) return;
            const oben = T()?._oben?.();
            const neu = oben && (oben.win?.id || oben.el) !== (vorher?.win?.id || vorher?.el);
            if (neu || (oben && !vorher)) {
                offen.set(id, oben.win ? { win: oben.win.id } : { el: oben.el });
                return;
            }
            if (performance.now() - start < 4000) window.setTimeout(schauen, 60);
            else if (!T()?.appOffen?.()) melden('zu', { id }); // Die App hat nichts geöffnet (etwa eine Mod-Verknüpfung)
        };
        window.setTimeout(schauen, 0);
    };

    window.AstrieNativ = {
        aktiv: true,

        oeffnen(id) {
            const t = T();
            if (!t) return;
            const app = design()?._app?.(id) || (window.Menue?.apps?.() || []).find(a => a.id === id);
            if (!app) { melden('zu', { id }); return; }
            vorn = id;
            // Schon offen: nur nach vorn holen (minimierte Fenster zurück, Overlays sind noch da)
            const da = offen.get(id);
            if (da?.win && window.WindowManager?.windows?.[da.win]) {
                t.offeneFenster().filter(w => w.id !== da.win).forEach(w => window.WindowManager.minimizeWindow(w.id));
                t.offeneOverlays().filter(el => el !== da.el).forEach(el => t._overlayZu(el));
                const wm = window.WindowManager;
                if (wm.windows[da.win].minimized) wm.restoreWindow(da.win);
                wm.focusWindow(da.win);
                t._maximieren?.(da.win);
                t._pruefen?.();
                return;
            }
            // Wie am Handy: nur eine App vorn, die anderen laufen im Hintergrund weiter
            if (t.appOffen()) t.heim();
            const vorher = t._oben();
            try {
                const r = app.los?.();
                r?.catch?.(fehler => console.error('[Nativ] App startet nicht:', fehler));
            } catch (fehler) {
                console.error('[Nativ] App startet nicht:', fehler);
            }
            window.Menue?.zuletztMerken?.({ id: app.id, name: app.name }, 'app');
            zuordnen(id, vorher);
        },

        /** Zur Startseite der Hülle: Apps laufen minimiert weiter. */
        heim() {
            vorn = null;
            T()?.heim?.();
        },

        /** In der Übersicht weggewischt: wirklich schließen. */
        beenden(id) {
            const eintrag = offen.get(id);
            offen.delete(id);
            if (vorn === id) vorn = null;
            if (eintrag?.win) window.WindowManager?.closeWindow?.(eintrag.win);
            else if (eintrag?.el) T()?._overlayZu?.(eintrag.el);
            T()?._pruefen?.();
        },

        /** Zurück-Taste: erst eine Ebene in der App. Ging das nicht, schließt die Hülle die App (zur Startseite). */
        zurueck() {
            const erledigt = Boolean(T()?.zurueckInApp?.());
            melden('zurueck', { erledigt });
        },

        /** Design und Farbschema der Hülle übernehmen, damit Apps und Hülle gleich aussehen. */
        design(name, schema) {
            const t = T();
            if (!t) return;
            if (schema && t.schema?.() !== schema) t.schemaSetzen?.(schema);
            if (name && t.design !== name) t.designSetzen?.(name);
        }
    };

    document.documentElement.classList.add('nativ');

    const start = () => {
        const t = T();
        if (!t) return;
        // Den Heimbalken zeichnet die Hülle unter dem WebView. Die Fenster reichen darum bis ganz unten.
        t.HEIMBALKEN = 0;
        t.anwenden?.();
        AstrieNativ.design(p.get('design'), p.get('schema'));
        // Schließt sich die vordere App im Web (✕, Zurück in der App), soll die Hülle zur Startseite.
        window.setInterval(() => {
            if (!vorn || !offen.has(vorn)) return;
            if (!nochOffen(offen.get(vorn))) {
                const id = vorn;
                offen.delete(id);
                vorn = null;
                melden('zu', { id });
            }
        }, 300);
        anmelden();
    };

    /** Die Hülle ist schon der Startbildschirm: Ein Konto ohne Passwort startet gleich. Mit Passwort bleibt der
     *  Anmeldebildschirm stehen, bis es eingegeben ist (die Hülle zeigt ihn dann in der ersten App). */
    const anmelden = async () => {
        const g = window.GretterManager;
        for (let i = 0; i < 100 && g && !g.initialized; i++) await new Promise(r => window.setTimeout(r, 50));
        if (g?.initialized && !g.ausgeblendet()) {
            try { await g.startSession(); } catch (fehler) { console.warn('[Nativ] Anmelden:', fehler); }
        }
        if (!bereit) { bereit = true; melden('bereit'); }
    };
    if (document.readyState === 'complete') window.setTimeout(start, 0);
    else window.addEventListener('load', () => window.setTimeout(start, 0), { once: true });
})();
