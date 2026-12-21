(() => {
    // Boot-Log: schoene Namen für bekannte Dateien (sonst steht der Dateiname da)
    const NAMEN = {
        'Render_kern.js': 'Render-Kern', 'Window_system.js': 'Fenster-Manager', 'Fensterleiste.js': 'Fensterleiste', 'Taskleiste.js': 'Taskleiste', 'Taskleiste_extras.js': 'Taskleiste', 'Taskleiste_flaechen.js': 'Arbeitsflächen',
        'Ui_runtime.js': 'UI-Laufzeit', 'Erfolgen.js': 'Erfolge', 'Soundeffekt.js': 'Soundeffekte', 'Nutzerspeicher.js': 'Nutzerspeicher',
        'Osu.js': 'osu!-Engine', 'Gretter.js': 'Gretter', 'Orbit.js': 'Orbit', 'Orbit_sternbilder.js': 'Sternbilder',
        'Orbit_takt.js': 'Kern im Takt', 'Orbit_wurf.js': 'Fenster werfen', 'Wurfphysik.js': 'Wurfphysik', 'Sicherung.js': 'Sicherung (.astrie)', 'Hosting.js': 'Hosting',
        'Benachrichtigen.js': 'Benachrichtigungen', 'Debug-menu.js': 'Debug-Menü', 'Nutzerkonto.js': 'Konten',
        'Main_render.js': '<lila>Astrie framework</lila> · Render', 'Video_waechter.js': '<lila>Astrie framework</lila> · Video-Wächter', 'Messung.js': '<lila>Astrie framework</lila> · Messung',
        'Mod_kern.js': '<lila>Astrie framework</lila> · Mod-Kern (Lua, Java, C#, C++)', 'font.css': 'Schriften'
    };
    // Lore: pro Boot zwei bis drei davon, zufällig verteilt
    const LORE = [
        ['ok', 'Sternbilder ausgerichtet (eins zeigte verkehrt herum)'],
        ['warn', 'Kern hat wieder von Kiai geträumt'],
        ['ok', 'Mond hat seine Umlaufbahn wiedergefunden'],
        ['ok', '3 verlorene Sterne aus dem Papierkorb gerettet'],
        ['info', 'Astrie sagt hallo ദ്ദി(•̀ ᗜ <)'],
        ['ok', 'Kaffee für den Render-Kern gekocht'],
        ['warn', 'Ein Fenster wollte geworfen werden – später'],
        ['info', 're-ive! erinnert sich an nichts. Das ist normal.'],
        ['ok', 'Bildübergabe vermessen, Firefox hat sich entschuldigt'],
        ['warn', 'Gretter zählt die Planeten nach … stimmt noch'],
        ['info', 'Heute ist ein guter Tag zum Abheben'],
        ['ok', 'Konfetti für Erfolge vorgewärmt']
    ];
    // Ganz selten: Zeilen, die niemand erklären will
    const RAETSEL = [
        'Signal aus Sternbild 7 empfangen … ignoriert',
        'Etwas im Kern hat zurückgeschaut',
        'Wer hat das Licht im Gretter angelassen?',
        'Sie war schon einmal hier. Version 0.0.0.'
    ];
    const ABSTAND_MS = 34;   // Boot-Log: so schnell kommen die Zeilen
    const NACHLAUF_MAX = 1400; // so lange darf das Boot-Log das Ende höchstens hinauszögern

    const start = () => {
        const overlay = document.querySelector('.Ladenoverlay');
        if (!overlay || overlay.dataset.loadingTracked === 'true') return;
        overlay.dataset.loadingTracked = 'true';

        const number = document.getElementById('Laden-nummer');
        const file = document.getElementById('text-file');
        const stil = overlay.dataset.stil || 'klassisch';
        const orbitDatei = overlay.querySelector('.Laden-orbit [data-laden-datei]');
        const orbitProzent = overlay.querySelector('.Laden-orbit [data-laden-prozent]');
        const mond = overlay.querySelector('.Laden-orbit-mond');
        const bogen = overlay.querySelector('.Laden-orbit-bogen');
        const log = stil === 'bootlog' ? bootlog(overlay) : null;
        const resources = [
            ...document.querySelectorAll('img[src]:not([loading="lazy"])'),
            ...document.querySelectorAll('link[rel="stylesheet"][href]'),
            ...document.querySelectorAll('script[src]:not([async]):not([defer])')
        ];
        const total = resources.length;
        let loaded = 0;
        let finishStarted = false;

        const setProgress = (value, name) => {
            if (number) number.textContent = `${value}%`;
            if (file && name) file.textContent = name;
            overlay.style.setProperty('--laden', String(value / 100));
            if (stil === 'expressive') {
                const schritt = value < 30 ? 'Formen werden ausgeschnitten' : value < 70 ? 'Musik wird gestimmt' : value < 100 ? 'Fenster werden geputzt' : 'Fertig!';
                const x = overlay.querySelector('.Laden-xd'), text = x?.querySelector('[data-laden-schritt]');
                if (x) x.querySelector('[data-laden-prozent]').textContent = `${value} %`;
                if (text && text.dataset.ladenSchritt !== schritt) { text.dataset.ladenSchritt = schritt; text.textContent = window.Sprache?.t?.(schritt) ?? schritt; }
            }
            if (stil === 'orbit') {
                if (orbitProzent) orbitProzent.textContent = `${value} %`;
                if (orbitDatei && name) orbitDatei.textContent = name;
                mondSetzen(mond, value / 100);
                bogen?.setAttribute('stroke-dasharray', `${value} 100`);
            }
        };

        const resourceName = element => {
            const source = element.currentSrc || element.src || element.href || '';
            try {
                return new URL(source, document.baseURI).pathname.split('/').pop() || 'Ressource';
            } catch {
                return 'Ressource';
            }
        };

        const waitForResource = element => new Promise(resolve => {
            let settled = false;
            const name = resourceName(element);
            const settle = () => {
                if (settled) return;
                settled = true;
                element.removeEventListener('load', onLoad);
                element.removeEventListener('error', onError);
                loaded++;
                setProgress(Math.min(100, Math.round(loaded / Math.max(total, 1) * 100)), name);
                log?.datei(name);
                resolve();
            };
            const onLoad = () => {
                if (element.tagName === 'IMG' && typeof element.decode === 'function') {
                    element.decode().catch(() => {}).then(settle);
                } else {
                    settle();
                }
            };
            const onError = settle;

            element.addEventListener('load', onLoad, { once: true });
            element.addEventListener('error', onError, { once: true });

            if (element.tagName === 'IMG' && element.complete) {
                onLoad();
            } else if (element.tagName === 'LINK' && (element.sheet !== null || document.readyState !== 'loading')) {
                // The loading script is parser-blocking and runs after the page's stylesheets settle.
                settle();
            } else if (element.tagName === 'SCRIPT' && (element.readyState === 'complete' || element.readyState === undefined)) {
                // Classic scripts before this script have already executed in document order.
                settle();
            }
        });

        // Versteckt (Tab im Hintergrund, WebView der nativen Hülle) kommt kein Bild: nicht darauf warten, sonst bleibt
        // „astrie-bereit“ und alles in RenderKern.nachStart() bis zum ersten Zeigen liegen.
        const nextFrame = () => new Promise(resolve => {
            if (typeof requestAnimationFrame === 'function' && document.visibilityState !== 'hidden') requestAnimationFrame(() => resolve());
            else window.setTimeout(resolve, 16);
        });

        const finish = async () => {
            if (finishStarted) return;
            finishStarted = true;
            await Promise.all(resources.map(waitForResource));

            setProgress(100, 'Schriftarten werden geladen …');
            try {
                if (document.fonts?.ready) await document.fonts.ready;
            } catch (error) {
                console.warn('[Ladenoverlay] Schriftarten konnten nicht vollständig geladen werden:', error);
            }

            log?.zeile('ok', 'Schriften geladen');
            if (log) await log.fertig();
            await nextFrame();
            setProgress(100, 'Fertig');
            window.setTimeout(() => {
                overlay.classList.add('fertig');
                // Für die Ladezeit-Messung (Debug-Menü › Leistung) und RenderKern.nachStart().
                performance.mark?.('astrie-bereit');
                window.dispatchEvent(new Event('astrie-bereit'));
            }, 100);
        };

        if (total === 0) setProgress(100, 'Schriftarten werden geladen …');
        finish();
    };

    // Mond auf der Umlaufbahn: Ellipse (rx 98, ry 40) um -18° gedreht, Mitte 105/105 im 210er-SVG (300 px groß)
    const mondSetzen = (mond, anteil) => {
        if (!mond) return;
        const t = anteil * Math.PI * 2;
        const a = -18 * Math.PI / 180;
        const x = 98 * Math.cos(t);
        const y = 40 * Math.sin(t);
        const massstab = 300 / 210;
        mond.style.setProperty('--mond-x', `${((105 + x * Math.cos(a) - y * Math.sin(a)) * massstab).toFixed(1)}px`);
        mond.style.setProperty('--mond-y', `${((105 + x * Math.sin(a) + y * Math.cos(a)) * massstab).toFixed(1)}px`);
    };

    // Boot-Log: Zeilen kommen über eine Warteschlange, damit man sie lesen kann; Lore wird zufällig eingestreut.
    const bootlog = overlay => {
        const ziel = overlay.querySelector('.Laden-bootlog-zeilen');
        const version = overlay.querySelector('[data-laden-version]');
        const v = document.querySelector('meta[name="astrieos-version"]')?.content;
        if (version && v) version.textContent = `re-ive! ${v}`;
        const schlange = [];
        let timer = 0;
        let fertigMelden = null;
        const MARKEN = { ok: '[  ok  ]', info: '[ info ]', warn: '[ warn ]', raetsel: '[ ???? ]' };

        const schreiben = ([art, text]) => {
            const zeile = document.createElement('div');
            const marke = document.createElement('span');
            marke.className = art;
            marke.textContent = MARKEN[art];
            zeile.append(marke, ' ');
            // <lila>…</lila> und <grau>…</grau> sind die einzigen Auszeichnungen (eigene Texte, kein innerHTML)
            text.split(/(<lila>.*?<\/lila>|<grau>.*?<\/grau>)/).forEach(teil => {
                const m = teil.match(/^<(lila|grau)>(.*)<\/\1>$/);
                if (!m) return teil && zeile.append(teil);
                const span = document.createElement('span');
                span.className = m[1];
                span.textContent = m[2];
                zeile.append(span);
            });
            ziel.append(zeile);
            while (ziel.childElementCount > 60) ziel.firstElementChild.remove();
        };
        const pumpe = () => {
            timer = 0;
            const naechste = schlange.shift();
            if (naechste) schreiben(naechste);
            if (schlange.length) timer = window.setTimeout(pumpe, ABSTAND_MS);
            else fertigMelden?.();
        };
        const zeile = (art, text) => {
            schlange.push([art, text]);
            if (!timer) timer = window.setTimeout(pumpe, schlange.length === 1 ? 0 : ABSTAND_MS);
        };

        // Lore-Zeilen an zufälligen Stellen einstreuen
        const lore = [...LORE].sort(() => Math.random() - 0.5).slice(0, 2 + (Math.random() < 0.5 ? 1 : 0));
        if (Math.random() < 0.15) lore.push(['raetsel', RAETSEL[Math.floor(Math.random() * RAETSEL.length)]]);
        let dateien = 0;
        zeile('ok', '<lila>Astrie framework</lila> 2 gestartet');
        return {
            zeile,
            datei(name) {
                dateien++;
                const schoen = NAMEN[name];
                const symbol = name.match(/^(.+?)_\d+dp_/);
                if (schoen) zeile('ok', `${schoen} <grau>${name}</grau>`);
                else if (symbol) zeile('ok', `Symbol ${symbol[1].replace(/_/g, ' ')} <grau>svg</grau>`);
                else zeile('ok', name);
                if (lore.length && Math.random() < 0.09 * Math.min(1, dateien / 6)) zeile(...lore.shift());
            },
            fertig() {
                lore.forEach(eintrag => zeile(...eintrag));
                lore.length = 0;
                zeile('info', 'Willkommen zurück.');
                return new Promise(resolve => {
                    const ende = () => { fertigMelden = null; resolve(); };
                    fertigMelden = ende;
                    if (!timer && !schlange.length) ende();
                    window.setTimeout(() => {
                        // Zu lang? Rest auf einmal schreiben, nicht den Start aufhalten
                        if (!fertigMelden) return;
                        window.clearTimeout(timer);
                        timer = 0;
                        schlange.splice(0).forEach(schreiben);
                        ende();
                    }, NACHLAUF_MAX);
                });
            }
        };
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
        start();
    }
})();
