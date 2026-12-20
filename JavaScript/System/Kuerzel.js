/* Tastenkürzel – Daten und Prüfung für die Seite „Einstellungen → Tastenkürzel“ (Apps/Kuerzel_seite.js).
 *
 * AstrieOS läuft im Browser: Der echte Fenster-Manager (Hyprland, GNOME, KDE …) bekommt jede Taste zuerst.
 * Vorlagen pro System sagen, welche Kürzel dort wahrscheinlich schon weg sind; der Rekorder prüft, was wirklich
 * ankommt (3 Sekunden warten – kommt nichts, nimmt es das System).
 *
 * Gespeichert pro Konto als Einstellung „kuerzel“:
 *   { vorlagen: ['hyprland', …], eigene: ['Super+Enter', …], getestet: { 'Strg+,': { ok, zeit } },
 *     konsoleLeiste: 'Esc Tab …', menueKnopf: true }   (die letzten zwei: Tastenleiste der Konsole am Handy) */
(() => {
    'use strict';

    const EINSTELLUNG = 'kuerzel';
    const T = (text, ...werte) => window.Sprache?.t?.(text, ...werte) ?? werte.reduce((t, w, i) => t.replaceAll(`{${i + 1}}`, w), text);

    /** Alle Kürzel, nach Bereich. */
    const APP_KUERZEL = {
        desktop: [
            ['Alle Apps (Expressive) · Kern (Orbit)', 'Strg+Leertaste'], ['Erste App der Leiste (2 bis 9 geht auch)', 'Strg+Alt+1'],
            ['Nächste Arbeitsfläche', 'Strg+Alt+→'], ['Vorige Arbeitsfläche', 'Strg+Alt+←'],
            ['Nächstes Fenster (Expressive)', 'Strg+Alt+↓'], ['Voriges Fenster (Expressive)', 'Strg+Alt+↑'],
            ['Einstellungen', 'Strg+,'], ['Fenster schließen', 'Alt+F4']
        ],
        konsole: [
            ['Neuer Tab', 'Strg+Umschalt+T'], ['Bereich teilen', 'Strg+Umschalt+Enter'], ['Befehl abbrechen', 'Strg+C'],
            ['Lua beenden', 'Strg+D'], ['Bildschirm leeren', 'Strg+L'], ['Schrift größer / kleiner', 'Strg+Plus'], ['Konsolen-Menü', 'Strg·Strg']
        ],
        code: [
            ['Überall suchen', 'Umschalt·Umschalt'], ['Aktionen', 'Strg·Strg'], ['Speichern', 'Strg+S'], ['Ausführen', 'Strg+Enter'],
            ['Suchen', 'Strg+F'], ['Ersetzen', 'Strg+H'], ['Datei suchen', 'Strg+P'], ['Im Projekt suchen', 'Strg+Umschalt+F'],
            ['Zeile kommentieren', 'Strg+/'], ['Zeile verdoppeln', 'Strg+D'], ['Vorschläge', 'Strg+Leertaste']
        ]
    };

    // Vorlagen: welche Kürzel das System wahrscheinlich selbst nimmt. „*“ = jede Taste.
    const BUCHSTABEN = 'abcdefghijklmnopqrstuvwxyz'.split('');
    const ZIFFERN = '1234567890'.split('');
    const F = n => Array.from({ length: n }, (_, i) => `F${i + 1}`);
    const VORLAGEN = [
        { id: 'hyprland', name: 'Hyprland', muster: ['Super+*', ...F(10), 'F12'] },
        { id: 'mangowm', name: 'mangowm / dwl', muster: ['Alt+*', ...ZIFFERN.slice(0, 9).map(z => `Strg+${z}`), 'Strg+←', 'Strg+→', 'Strg+Alt+←', 'Strg+Alt+→', 'Strg+Alt+↑', 'Strg+Alt+↓', 'Strg+Umschalt+←', 'Strg+Umschalt+→', 'Strg+Umschalt+↑', 'Strg+Umschalt+↓'] },
        { id: 'sway', name: 'Sway / i3', muster: ['Super+*'] },
        { id: 'kde', name: 'KDE Plasma', muster: ['Super+*', 'Alt+Tab', 'Alt+F1', 'Alt+F2', 'Alt+F3', 'Alt+F4', 'Strg+F1', 'Strg+F2', 'Strg+F3', 'Strg+F4', 'Strg+Alt+T', 'Strg+Alt+L', 'Strg+Alt+Entf', 'Strg+Esc'] },
        { id: 'gnome', name: 'GNOME', muster: ['Super+*', 'Alt+Tab', 'Alt+F2', 'Alt+F4', 'Strg+Alt+T', 'Strg+Alt+←', 'Strg+Alt+→', 'Strg+Alt+↑', 'Strg+Alt+↓'] },
        { id: 'windows', name: 'Windows', muster: ['Super+*', 'Alt+Tab', 'Alt+F4', 'Strg+Alt+Entf', 'Strg+Umschalt+Esc', 'Strg+Esc'] },
        { id: 'macos', name: 'macOS', muster: ['Super+Leertaste', 'Super+Tab', 'Super+Q', 'Super+H', 'Super+M', 'Super+W', 'Super+`', 'Strg+↑', 'Strg+↓', 'Strg+←', 'Strg+→'] }
    ];
    // Nimmt der Browser selbst (lässt sich in einer Webseite nicht abfangen)
    const BROWSER = ['Strg+W', 'Strg+T', 'Strg+N', 'Strg+Umschalt+N', 'Strg+Umschalt+T', 'Strg+Tab', 'Strg+Umschalt+Tab', 'Strg+Umschalt+W', 'F11'];
    // Deutsche Tastatur: Strg+Alt+Taste ist AltGr – ergibt ein Zeichen statt eines Kürzels
    const ALTGR = { q: '@', e: '€', m: 'µ', 2: '²', 3: '³', 7: '{', 8: '[', 9: ']', 0: '}', 'ß': '\\', '+': '~', '<': '|' };

    // Zusatztasten der Konsole am Handy („Leiste anpassen“)
    const KONSOLE_LEISTE = 'Esc Tab Strg ↑ ↓ ← → | ~ / -';

    const TASTEN_NAME = { Control: 'Strg', Shift: 'Umschalt', Alt: 'Alt', Meta: 'Super', ' ': 'Leer', Enter: 'Enter', Escape: 'Esc',
        ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Delete: 'Entf', Backspace: '⌫', Tab: 'Tab' };

    const Kuerzel = {
        EINSTELLUNG, APP_KUERZEL, VORLAGEN, BROWSER, TASTEN_NAME, KONSOLE_LEISTE,

        laden() {
            const roh = window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, null);
            const g = roh && typeof roh === 'object' ? roh : {};
            const k = {
                vorlagen: Array.isArray(g.vorlagen) ? g.vorlagen.filter(id => VORLAGEN.some(v => v.id === id)) : [],
                eigene: Array.isArray(g.eigene) ? g.eigene.map(String).slice(0, 200) : [],
                getestet: g.getestet && typeof g.getestet === 'object' ? g.getestet : {},
                konsoleLeiste: typeof g.konsoleLeiste === 'string' && g.konsoleLeiste.trim() ? g.konsoleLeiste.slice(0, 120) : KONSOLE_LEISTE,
                menueKnopf: g.menueKnopf !== false && g.handy?.knopf !== false         // handy.knopf: so hieß es früher
            };
            return k;
        },

        speichern(aenderung) {
            const k = { ...this.laden(), ...aenderung };
            window.Nutzerspeicher?.setSetting?.(EINSTELLUNG, k);
            window.dispatchEvent(new CustomEvent('astrie-kuerzel', { detail: k }));
            return k;
        },

        name(taste) {
            if (taste == null) return '';
            if (taste === ' ') return (window.Sprache?.locale || 'de').toLowerCase().startsWith('de') ? 'Leer' : T('Leertaste');
            return TASTEN_NAME[taste] || (String(taste).length === 1 ? String(taste).toUpperCase() : String(taste));
        },

        /** KeyboardEvent → „Strg+Umschalt+K“ (Schreibweise wie in den Vorlagen) */
        kombi(event) {
            const teile = [];
            if (event.metaKey) teile.push('Super');
            if (event.ctrlKey) teile.push('Strg');
            if (event.altKey) teile.push('Alt');
            if (event.shiftKey) teile.push('Umschalt');
            let k = event.key;
            if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'OS'].includes(k)) return teile.join('+');
            if (/^Digit\d$/.test(event.code)) k = event.code.slice(5);
            else if (/^Key[A-Z]$/.test(event.code)) k = event.code.slice(3);
            k = TASTEN_NAME[k] || (k.length === 1 ? k.toUpperCase() : k);
            if (k === 'Leer') k = 'Leertaste';
            return [...teile, k].join('+');
        },

        /** Konflikt einer Tastenkombination: null = frei, sonst { art: 'belegt'|'altgr'|'browser', text } */
        konflikt(kombi, k = this.laden()) {
            if (!kombi || kombi.includes('·')) return null; // Doppel-Tipper halten nichts gedrückt
            const teile = kombi.split('+');
            const taste = teile[teile.length - 1].toLowerCase();
            const mods = teile.slice(0, -1);
            if (BROWSER.includes(kombi)) return { art: 'browser', text: T('Browser: {1}', kombi) };
            for (const id of k.vorlagen) {
                const v = VORLAGEN.find(x => x.id === id);
                const treffer = v?.muster.find(m => {
                    if (m === kombi) return true;
                    if (!m.endsWith('+*')) return false;
                    const mm = m.slice(0, -2).split('+');
                    return mm.length === mods.length && mm.every(x => mods.includes(x));
                });
                if (treffer) return { art: 'belegt', text: `${v.name}: ${treffer.replace('+*', '+…')}` };
            }
            if (k.eigene?.includes(kombi)) return { art: 'belegt', text: T('Eigene Liste: {1}', kombi) };
            if (mods.includes('Strg') && mods.includes('Alt') && this.deutsch() && ALTGR[taste]) {
                return { art: 'altgr', text: T('AltGr: ergibt „{1}“', ALTGR[taste]) };
            }
            return null;
        },

        deutsch() {
            const sprache = (navigator.language || '').toLowerCase();
            return sprache.startsWith('de') || (window.Sprache?.locale || '').toLowerCase().startsWith('de');
        },

        /** Wie viele Kürzel eine Vorlage ungefähr belegt (für „58 belegt“) */
        anzahlBelegt(vorlage) {
            return vorlage.muster.reduce((n, m) => n + (m.endsWith('+*') ? BUCHSTABEN.length + ZIFFERN.length + 6 : 1), 0);
        },

        /** Vermutete Vorlagen aus dem Gerät (nur Startwert, der Nutzer wählt selbst) */
        vermuten() {
            const p = `${navigator.userAgentData?.platform || ''} ${navigator.platform || ''} ${navigator.userAgent || ''}`.toLowerCase();
            if (p.includes('mac')) return ['macos'];
            if (p.includes('win')) return ['windows'];
            if (p.includes('linux') || p.includes('x11')) return ['hyprland'];
            return [];
        },

        // ------------------------------------------------------------------ Rekorder

        /** Wartet auf ein Kürzel. erwartet = 'Super+Enter' → prüft, ob genau das ankommt. → Promise<{ ok, kombi }> */
        aufnehmen({ erwartet = null, ms = 3000, signal } = {}) {
            return new Promise(fertig => {
                let ende = null;
                const zu = ergebnis => {
                    if (ende) return;
                    ende = ergebnis;
                    document.removeEventListener('keydown', taste, true);
                    window.clearTimeout(uhr);
                    this.nimmt = false;
                    fertig(ergebnis);
                };
                const taste = event => {
                    const kombi = this.kombi(event);
                    if (!kombi || ['Super', 'Strg', 'Alt', 'Umschalt'].includes(kombi)) return; // Modifikator allein: weiter warten
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.key === 'Escape' && !erwartet) return zu({ ok: false, abbruch: true });
                    zu({ ok: !erwartet || kombi === erwartet, kombi });
                };
                this.nimmt = true;
                document.addEventListener('keydown', taste, true);
                const uhr = window.setTimeout(() => zu({ ok: false, kombi: erwartet, nichts: true }), ms);
                signal?.addEventListener('abort', () => zu({ ok: false, abbruch: true }), { once: true });
            });
        },

        nimmt: false
    };

    window.Kuerzel = Kuerzel;
})();
