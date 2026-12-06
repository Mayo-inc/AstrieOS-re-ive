/* Orbit – Einstellungen und Nutzercenter als echte Fenster (nur in Orbit).
 *
 * Im klassischen Desktop bleiben beide Overlays über allem. In Orbit sind sie Fenster wie jede App:
 * verschieben, Größe ändern, minimieren, werfen – und Sternbilder & Tiling gelten auch für sie (wie bei Hyprland).
 * Dafür wird das vorhandene Element nur in den Fensterkörper umgehängt (Klasse `Of-im-fenster`) und beim
 * Schließen an seinen alten Platz zurückgelegt – IDs, Klicks und Logik bleiben dieselben.
 * Ist die Fenstervorlage noch nicht geladen, öffnet einmal das Overlay (die Vorlage lädt dabei nach).
 * Erweitert window.Orbit (nach Orbit_einstellungen.js und Orbit_nutzercenter.js laden). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const wm = () => window.WindowManager;
    const TOPBAR = name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const spielerRegler = () => {
        const anbinden = () => window.Mediaplayer?.attachSettingsControls?.();
        if (window.Mediaplayer) anbinden();
        else window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js').then(anbinden).catch(() => {});
    };

    const FENSTER = {
        einstellungen: {
            titel: 'Einstellungen', icon: TOPBAR('settings'), breite: 1180, hoehe: 760,
            element: () => document.querySelector('.Einstellungen-placeholder'),
            auf: () => spielerRegler(),
            // Orbit gerade ausgeschaltet → als Overlay offen lassen (man war ja mittendrin)
            zu: el => { if (Orbit.aktiv) el.classList.remove('Open'); }
        },
        nutzercenter: {
            titel: 'Nutzercenter', icon: TOPBAR('person'), breite: 1180, hoehe: 800,
            element: () => Orbit.nc,
            auf: el => el.setAttribute('aria-modal', 'false'),
            zu: el => { el.setAttribute('aria-modal', 'true'); Orbit._ncZu?.(); }
        }
    };
    const heim = new Map(); // Fenster-ID → { el, parent, next }

    const vorlageLaden = () => window.AstrieRuntime?.ensureWindowShell?.().catch(() => null) || Promise.resolve(null);

    Object.assign(Orbit, {
        /** Liegt das Element gerade in seinem Fenster? */
        alsFenster(id) {
            return Boolean(heim.has(id) && wm()?.windows?.[id]);
        },

        /** Öffnet das Fenster oder holt es nach vorn. false, wenn es (noch) nicht als Fenster geht. */
        fensterOeffnen(id) {
            const def = FENSTER[id];
            const manager = wm();
            if (!def || !this.aktiv || !manager) return false;
            if (window.TVModus?.aktiv) return false; // TV-Modus: Vollbild-Ansicht statt Fenster
            if (manager.windows[id]) {
                manager.windows[id].minimized ? manager.restoreWindow(id) : manager.focusWindow(id);
                return true;
            }
            if (!manager.template) {
                vorlageLaden();
                return false;
            }
            const el = def.element();
            if (!el) return false;
            heim.set(id, { el, parent: el.parentNode, next: el.nextSibling });
            el.style.transition = 'none';
            el.hidden = false;
            el.classList.add('Of-im-fenster', 'Open');
            const win = manager.createWindow({ id, title: def.titel, icon: def.icon, content: el, width: def.breite, height: def.hoehe });
            if (!win) {
                this._fensterHeim(id);
                return false;
            }
            win.content.classList.add('Of-fenster', `Of-${id}`);
            requestAnimationFrame(() => el.style.removeProperty('transition'));
            def.auf?.(el);
            return true;
        },

        /** Wie ein Leisten-Knopf: klein → zurückholen, vorne → schließen, sonst nach vorn. */
        fensterUmschalten(id) {
            const manager = wm();
            const win = manager?.windows?.[id];
            if (!win || !heim.has(id)) return this.fensterOeffnen(id);
            if (win.minimized) manager.restoreWindow(id);
            else if (manager._activeId === id) manager.closeWindow(id);
            else manager.focusWindow(id);
            return true;
        },

        fensterSchliessen(id) {
            if (this.alsFenster(id)) wm().closeWindow(id);
        },

        /** Element zurück an seinen Platz (ohne Übergang, sonst blitzt das Overlay kurz auf). */
        _fensterHeim(id) {
            const platz = heim.get(id);
            if (!platz) return null;
            heim.delete(id);
            const { el, parent, next } = platz;
            el.style.transition = 'none';
            el.classList.remove('Of-im-fenster');
            if (parent?.isConnected) parent.insertBefore(el, next?.parentNode === parent ? next : null);
            else document.body.append(el);
            return el;
        },

        _fensterZu(id) {
            if (!heim.has(id)) return;
            // Inhalt bleibt sichtbar, solange das Fenster ausblendet (WindowManager räumt nach 160 ms ab)
            window.setTimeout(() => {
                const el = this._fensterHeim(id);
                if (!el) return;
                FENSTER[id].zu(el);
                void el.offsetWidth;
                el.style.removeProperty('transition');
                this._aktualisieren?.();
            }, 130);
        }
    });

    // ------------------------------------------------------------------ Einhängen

    window.addEventListener('astrie-window-closed', event => Orbit._fensterZu(event.detail?.id));

    // Einstellungen: in Orbit als Fenster, sonst wie immer das Overlay
    const klassisch = window.placeholder_setting;
    if (typeof klassisch === 'function') {
        window.placeholder_setting = function (...args) {
            if (Orbit.aktiv && Orbit.fensterUmschalten('einstellungen')) return;
            if (Orbit.aktiv && wm() && !wm().template && !window.TVModus?.aktiv) {
                // Vorlage lädt noch: kurz warten, dann gleich als Fenster
                vorlageLaden().then(vorlage => {
                    if (!(vorlage && Orbit.fensterOeffnen('einstellungen'))) klassisch.apply(this, args);
                });
                return;
            }
            return klassisch.apply(this, args);
        };
    }

    const anwenden = Orbit.anwenden;
    Orbit.anwenden = function (modus) {
        anwenden.call(this, modus);
        if (this.aktiv) {
            vorlageLaden().then(() => {
                // Beim Wechsel zu Orbit offene Einstellungen gleich ins Fenster holen
                const el = FENSTER.einstellungen.element();
                if (this.aktiv && el?.classList.contains('Open') && !heim.has('einstellungen')) this.fensterOeffnen('einstellungen');
            });
        } else {
            Object.keys(FENSTER).forEach(id => this.fensterSchliessen(id));
        }
    };
    if (Orbit.aktiv) vorlageLaden();
})();
