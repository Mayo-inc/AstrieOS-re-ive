/**
 * Unnötige Intro-Animation: „Mayo-inc präsentiert“ → neues AstrieOS-re-ive!-Logo → Ladebildschirm.
 * Komplett unnötig, deshalb mit Absicht da. Vier Stile wie die Mockups vom 2026-12-07 (ui/Ui_css/Intro.css):
 *  - stempel       hell: Block fällt, quetscht, Buchstaben hüpfen, i-Punkt springt, Zoom ins Lila
 *  - sternenstaub  dunkel: Sterne formen die Schrift, Umlaufbahn mit Mond, Sog in den Kern
 *  - hitcircle     osu!-Vibe: Hitcircle auf dem i-Punkt, „300“, Kombo, Puls bei 150 BPM – mit den Standard-Hitsounds (ArgonPro/Argon)
 *  - kanal         Röhren-TV: Farbbalken, Farbsaum, Scanlines, Rauschen, KANAL 02
 * Einstellungen → Display → Ladebildschirm: „Unnötige Animation“ (introAnimation: zufall | <stil> | aus),
 * „Intro-Ton“ (introTon) und „Vorschau abspielen“. Läuft nicht bei Animationen „Ruhig“ oder „Bewegung reduzieren“.
 * Überspringen: Esc / Leertaste / Enter / Klick / Tippen / Controller-Taste. Testen: ?intro=<stil>|zufall|aus
 *
 * Läuft schon während des Ladens (eingebunden direkt nach dem Ladebildschirm-Markup) und liest die Einstellungen
 * deshalb selbst aus localStorage – Nutzerspeicher ist da noch nicht geladen.
 * Ton: Browser erlauben ihn beim Seitenstart oft erst nach einem Klick. Wer den Hitcircle selbst trifft, schaltet
 * ihn damit frei; sonst trifft der Auto-Cursor (hörbar, wenn der Browser es erlaubt).
 * Alles hier sind eigene, feste Texte – innerHTML bekommt nie Nutzerdaten.
 */
(() => {
    const STILE = ['stempel', 'sternenstaub', 'hitcircle', 'kanal'];
    const WAHL = ['zufall', ...STILE, 'aus'];
    const NAMEN = { zufall: 'Zufall', stempel: 'Stempel', sternenstaub: 'Sternenstaub', hitcircle: 'Hitcircle', kanal: 'Kanal 01', aus: 'Aus' };
    // Gesamtdauer bis zum Ausblenden (ms) – passend zu den Zeiten in Intro.css
    const DAUER = { stempel: 3950, sternenstaub: 4450, hitcircle: 3850, kanal: 3600 };
    const SPEICHER = 'astrieos_user_settings';

    // Mayo-inc-Logo (Res/Bild/Logo/Mayo-inc.svg) als einzelne Buchstaben, Löcher per evenodd
    const TEILE = {
        M: 'M276,363 L322,363 L335,390 L348,418 L361,445 L374,473 L391,509 L403,537 L406,546 L417,518 L429,492 L445,458 L461,425 L474,397 L490,364 L491,363 L534,363 L534,598 L501,598 L501,429 L502,416 L485,451 L471,480 L457,509 L441,542 L427,571 L415,596 L414,597 L396,597 L383,571 L372,548 L355,513 L343,488 L326,453 L314,428 L309,417 L309,427 L310,441 L310,598 L276,598 Z',
        a: 'M633,423 L651,423 L668,427 L680,433 L689,440 L698,451 L701,457 L702,427 L734,427 L734,598 L702,598 L701,568 L695,578 L686,588 L676,595 L660,601 L655,602 L632,602 L623,601 L608,596 L593,588 L580,577 L570,564 L563,550 L557,529 L557,501 L559,488 L564,474 L571,461 L579,451 L587,443 L597,436 L613,428 Z M635,453 L655,453 L671,458 L682,465 L692,475 L698,485 L702,496 L703,502 L703,524 L701,532 L696,544 L689,554 L682,561 L670,568 L655,572 L636,572 L624,569 L613,563 L603,554 L596,544 L591,533 L589,522 L589,501 L593,488 L599,476 L608,466 L622,457 Z',
        y: 'M739,427 L778,427 L782,436 L799,482 L816,528 L826,554 L827,560 L829,560 L830,554 L849,505 L868,456 L879,428 L880,427 L918,427 L908,451 L889,497 L871,540 L851,588 L835,626 L825,645 L818,654 L809,663 L796,670 L778,673 L740,673 L740,643 L774,642 L787,638 L793,633 L801,619 L808,602 L807,595 L785,541 L763,487 L743,438 Z',
        o: 'M982,423 L1006,423 L1018,425 L1031,429 L1045,436 L1057,445 L1066,454 L1073,464 L1081,479 L1085,492 L1086,499 L1086,526 L1083,539 L1078,552 L1071,564 L1063,574 L1056,581 L1042,591 L1031,596 L1017,600 L1002,602 L982,602 L960,596 L945,588 L934,579 L926,571 L919,561 L912,547 L907,531 L906,523 L906,508 L908,492 L912,478 L920,463 L927,454 L933,447 L943,439 L956,431 L972,425 Z M991,453 L1005,453 L1018,457 L1029,463 L1039,472 L1046,482 L1051,493 L1053,499 L1053,525 L1048,540 L1041,551 L1031,561 L1021,567 L1005,572 L991,572 L979,570 L970,566 L959,559 L949,548 L942,534 L940,528 L939,521 L939,503 L943,488 L950,476 L959,466 L973,457 L984,454 Z',
        strich: 'M1099,489 L1195,489 L1195,521 L1099,521 Z',
        i: 'M1217,427 L1249,427 L1249,598 L1217,598 Z',
        punkt: 'M1226,360 L1239,360 L1247,364 L1253,373 L1253,386 L1248,394 L1243,398 L1240,399 L1227,399 L1219,395 L1214,388 L1213,385 L1213,374 L1216,368 L1224,361 Z',
        n: 'M1356,423 L1375,423 L1390,427 L1402,433 L1414,443 L1421,453 L1427,465 L1431,482 L1431,598 L1398,598 L1397,489 L1393,476 L1387,466 L1379,459 L1368,454 L1361,453 L1348,453 L1338,456 L1329,461 L1321,468 L1316,476 L1313,486 L1312,492 L1311,598 L1278,598 L1278,427 L1310,427 L1311,452 L1317,443 L1326,434 L1336,428 L1349,424 Z',
        c: 'M1525,423 L1552,423 L1562,425 L1575,429 L1588,436 L1597,443 L1606,453 L1604,457 L1591,468 L1583,474 L1579,472 L1574,467 L1568,462 L1557,457 L1549,455 L1526,455 L1514,459 L1502,466 L1494,474 L1488,484 L1483,496 L1481,508 L1481,522 L1487,540 L1494,551 L1502,559 L1515,567 L1524,570 L1548,570 L1562,566 L1573,559 L1582,550 L1586,552 L1600,565 L1606,570 L1604,574 L1593,585 L1582,592 L1569,598 L1551,602 L1526,602 L1514,600 L1500,595 L1484,586 L1472,575 L1464,566 L1456,552 L1450,536 L1448,523 L1448,500 L1453,481 L1461,465 L1468,455 L1474,448 L1488,437 L1503,429 L1516,425 Z'
    };
    const NEU_LOGO = '/Res/Bild/Logo/Neu%20logo/new-re-ive-white.svg';
    const NEU_BOX = '355 138 1076 608'; // Inhalt des neuen Logos (die Datei hat viel leeren Rand)
    // Hitsounds wie Einstellungen → osu! → Standard-Hitsounds (Argon oder ArgonPro; bei „Klick (alt)“ ArgonPro)
    const tonOrdner = () => `/Res/Audio/Soundeffekt/osu!/gameplay/${gespeichert().osuStandardHitsounds === 'argon' ? 'Argon' : 'ArgonPro'}/`;
    const TOENE = ['normal-hitnormal', 'normal-hitclap', 'normal-hitfinish', 'drum-hitnormal'];
    const STERN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z" fill="currentColor"/></svg>';

    // ------------------------------------------------------------------ Einstellungen

    const gespeichert = () => {
        try { return JSON.parse(localStorage.getItem(SPEICHER) || '{}') || {}; } catch { return {}; }
    };
    const einstellung = (name, standard) => {
        const ns = window.Nutzerspeicher;
        if (ns?.getSetting) return ns.getSetting(name, standard);
        const e = gespeichert();
        return Object.prototype.hasOwnProperty.call(e, name) ? e[name] : standard;
    };
    const wahl = () => {
        const w = einstellung('introAnimation', 'zufall');
        return WAHL.includes(w) ? w : 'zufall';
    };
    const tonAn = () => einstellung('introTon', true) !== false;
    const ruhig = () => einstellung('animationen', 'normal') === 'ruhig'
        || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    // Gerät wie Touch.js / TV_modus.js, aber ohne sie (die sind beim Start noch nicht geladen)
    const geraet = () => {
        const p = new URLSearchParams(location.search);
        const e = gespeichert();
        const touch = p.get('touch');
        if (touch === 'an') return 'touch';
        if (touch !== 'aus') {
            const modus = e.touchModus || 'auto';
            const grob = window.matchMedia?.('(pointer: coarse)')?.matches;
            if (modus === 'an' || (modus === 'auto' && grob && Math.min(innerWidth, innerHeight) <= 600)) return 'touch';
        }
        if (p.get('tv') === 'an' || e.tvModus === 'an') return 'tv';
        return 'desktop';
    };

    // ------------------------------------------------------------------ Bausteine

    const mayo = (block = true) => `<svg viewBox="104 194 1661 564" aria-hidden="true">${block ? '<rect class="Io-block" x="104" y="194" width="1661" height="564" rx="6" fill="#796EFF"/>' : ''}<g>${
        Object.keys(TEILE).map((k, i) => `<path class="Io-b${k === 'punkt' ? ' Io-punkt' : ''}" style="--i:${i}" d="${TEILE[k]}" fill-rule="evenodd" fill="#fff"/>`).join('')}</g></svg>`;
    const neu = () => `<div class="Io-neu"><svg viewBox="${NEU_BOX}" aria-hidden="true"><image href="${NEU_LOGO}" width="1724" height="989"/></svg></div>`;
    const buchstaben = text => [...text].map((c, j) => `<span style="--j:${j}">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
    const hinweise = g => `<div class="Io-unnoetig">Einstellungen → Display → Ladebildschirm → Unnötige Animation</div>
        <div class="Io-skip">${g === 'touch' ? 'Tippen zum Überspringen' : g === 'tv' ? '<kbd>A</kbd> Überspringen' : '<kbd>Esc</kbd> Überspringen'}</div>`;

    const BAUEN = {
        stempel: g => {
            let staub = '';
            for (let k = 0; k < 14; k++) {
                const a = (k / 13) * Math.PI;
                staub += `<i style="--s:${2 + ((k * 7) % 5)};--x:calc(var(--u)*${(Math.cos(a) * (30 + (k % 3) * 8)).toFixed(1)});--y:calc(var(--u)*${(-Math.sin(a) * 4 - (k % 2) * 3).toFixed(1)})"></i>`;
            }
            return `<div class="Io-staub">${staub}</div><div class="Io-logo">${mayo()}</div>
                <div class="Io-funke" style="left:16%;top:30%;--d:2.1s">${STERN}</div>
                <div class="Io-funke" style="right:15%;top:62%;--d:2.25s">${STERN}</div>
                <div class="Io-funke" style="right:20%;top:24%;--d:2.4s;font-size:calc(var(--u)*2.5)">${STERN}</div>
                <div class="Io-praes">${buchstaben('präsentiert')}</div>${hinweise(g)}<div class="Io-vorhang"></div>${neu()}`;
        },
        sternenstaub: g => `<div class="Io-wrap">
                <div class="Io-bahn"><svg viewBox="0 0 200 72" preserveAspectRatio="none" aria-hidden="true"><ellipse class="Io-ganz" cx="100" cy="36" rx="99" ry="35"/><ellipse class="Io-bogen" cx="100" cy="36" rx="99" ry="35"/></svg><div class="Io-mond"></div></div>
                <div class="Io-logo">${mayo(false)}</div><div class="Io-praes">Mayo-inc präsentiert</div></div>
            <div class="Io-kern"></div>${neu()}<div class="Io-weiter">AstrieOS · Sternbilder werden ausgerichtet …</div>${hinweise(g)}`,
        hitcircle: g => {
            const dreiecke = [[8, 70, 9], [18, 20, 5], [78, 75, 12], [88, 15, 7], [60, 85, 4], [30, 88, 8], [92, 50, 5], [4, 40, 4]]
                .map(([x, y, s]) => `<i class="Io-dreieck" style="left:${x}%;top:${y}%;--s:${s * 2}"></i>`).join('');
            return `${dreiecke}<div class="Io-balken"></div><div class="Io-logo">${mayo()}</div>
                <div class="Io-hc"><div class="Io-anfl"></div><div class="Io-kreis">1</div><div class="Io-burst"></div><div class="Io-300">300</div><div class="Io-zeiger"></div></div>
                <div class="Io-ring2"></div>${neu()}<div class="Io-praes">Mayo-inc präsentiert · 150 BPM</div>
                <div class="Io-hud Io-score"><span data-io-score>0000000</span><small>100,00 %</small></div>
                <div class="Io-hud Io-combo"><span data-io-combo>0</span><small>×</small></div>
                <div class="Io-ton">${g === 'touch' ? 'Kreis antippen für Ton' : 'Kreis anklicken für Ton'}</div>${hinweise(g)}`;
        },
        kanal: g => `<div class="Io-roehre">
                <div class="Io-balken7">${['#c9c9c9', '#cfc85a', '#5ec8c4', '#5ac55c', '#b65bb4', '#b8524f', '#4f55b4'].map(f => `<i style="background:${f}"></i>`).join('')}</div>
                <div class="Io-ebene"><div class="Io-logo Io-rot">${mayo().replaceAll('#796EFF', '#ff3d6e').replaceAll('#fff', '#ff3d6e')}</div><div class="Io-logo Io-blau">${mayo().replaceAll('#796EFF', '#3de7ff').replaceAll('#fff', '#3de7ff')}</div><div class="Io-logo">${mayo()}</div>
                    <div class="Io-praes">${buchstaben('MAYO-INC PRÄSENTIERT_')}</div></div>
                <div class="Io-kanal2">${neu()}</div><div class="Io-rauschen"></div>
                <div class="Io-osd Io-l">▶ PLAY</div>
                <div class="Io-osd Io-r"><span class="Io-k1">KANAL 01</span><span class="Io-k2">KANAL 02 · ASTRIEOS</span></div>
                <div class="Io-osd Io-u" data-io-zeit>SP 00:00:00:00</div>
                <div class="Io-scan"></div><div class="Io-vign"></div></div>${hinweise(g)}`
    };

    // Sternenstaub: Sterne auf den Umrissen verteilen, Mond auf die Ellipse setzen (braucht das Element im DOM)
    const sternenstaubNachher = root => {
        const box = root.querySelector('.Io-logo');
        let html = '';
        box.querySelectorAll('.Io-b').forEach(pfad => {
            const laenge = pfad.getTotalLength();
            const anzahl = Math.max(4, Math.round(laenge / 55));
            for (let j = 0; j < anzahl; j++) {
                const pt = pfad.getPointAtLength(laenge * j / anzahl);
                const a = Math.random() * Math.PI * 2;
                const r = 40 + Math.random() * 70;
                html += `<i class="Io-p" style="left:${((pt.x - 104) / 1661 * 100).toFixed(2)}%;top:${((pt.y - 194) / 564 * 100).toFixed(2)}%;--x:calc(var(--u)*${(Math.cos(a) * r).toFixed(1)});--y:calc(var(--u)*${(Math.sin(a) * r * 0.7).toFixed(1)});--d:${(Math.random() * 0.55).toFixed(2)}s;--dur:${(0.9 + Math.random() * 0.5).toFixed(2)}s"></i>`;
            }
        });
        box.insertAdjacentHTML('beforeend', html);
        const bahn = root.querySelector('.Io-bahn');
        const w = bahn.offsetWidth, h = bahn.offsetHeight;
        const rx = w * 99 / 200, ry = h * 35 / 72, cx = w / 2, cy = h / 2;
        root.querySelector('.Io-mond').style.offsetPath = `path("M ${cx + rx},${cy} A ${rx},${ry} 0 1,0 ${cx - rx},${cy} A ${rx},${ry} 0 1,0 ${cx + rx},${cy}")`;
    };

    // ------------------------------------------------------------------ Ton (Web Audio, nur Hitcircle)

    const tonMachen = () => {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx || !tonAn()) return null;
        let ctx;
        try { ctx = new Ctx(); } catch { return null; }
        const puffer = {};
        const e = gespeichert();
        const laut = Math.max(0, Math.min(100, Number(e.effectVolume ?? 28))) / 100;
        const gain = ctx.createGain();
        gain.gain.value = Math.min(1, laut * 1.6);
        gain.connect(ctx.destination);
        const ordner = tonOrdner();
        TOENE.forEach(name => {
            fetch(`${ordner}${name}.wav`).then(r => r.arrayBuffer())
                .then(b => ctx.decodeAudioData(b)).then(p => { puffer[name] = p; }).catch(() => {});
        });
        return {
            ctx,
            laeuft: () => ctx.state === 'running',
            freischalten: () => ctx.resume?.().catch(() => {}),
            spielen(name, staerke = 1) {
                if (ctx.state !== 'running' || !puffer[name]) return;
                const quelle = ctx.createBufferSource();
                const g = ctx.createGain();
                g.gain.value = staerke;
                quelle.buffer = puffer[name];
                quelle.connect(g).connect(gain);
                quelle.start();
            },
            zu: () => window.setTimeout(() => ctx.close?.().catch(() => {}), 1500)
        };
    };

    // Hitcircle: Treffer-Zeiten (s) → Ton; Kombo/Score laufen mit
    const HIT_TOENE = [
        [0.8, 'treffer'],
        ...[0, 1, 2, 3, 4, 5, 7, 8].map((i, n) => [1.05 + i * 0.07 + 0.08, 'buchstabe', n]),
        [1.6, 'drum-hitnormal', 0.8], [2.0, 'normal-hitclap', 0.7], [2.4, 'drum-hitnormal', 0.8], [2.8, 'normal-hitclap', 0.7],
        [3.05, 'logo']
    ];

    // ------------------------------------------------------------------ Abspielen

    let laeuft = null;

    const abspielen = (stil = 'zufall', { vorschau = false } = {}) => {
        if (laeuft) return laeuft.versprechen;
        if (stil === 'zufall' || !STILE.includes(stil)) stil = STILE[Math.floor(Math.random() * STILE.length)];
        const g = geraet();
        const root = document.createElement('div');
        root.className = `Intro io-${g}`;
        root.dataset.intro = stil;
        root.setAttribute('role', 'presentation');
        root.setAttribute('aria-label', 'Intro – Mayo-inc präsentiert AstrieOS');
        root.innerHTML = BAUEN[stil](g);
        (document.body || document.documentElement).append(root);
        if (stil === 'sternenstaub') sternenstaubNachher(root);

        let start = performance.now();
        let fertigMelden;
        const versprechen = new Promise(resolve => { fertigMelden = resolve; });
        const ton = stil === 'hitcircle' ? tonMachen() : null;
        let naechsterTon = 0;
        let urteil = 0;          // 300/100/50 beim ersten Treffer
        let ende = 0;
        let rahmen = 0;
        let vorbei = false;

        const zeigen = t => {
            if (stil === 'hitcircle') {
                const c = t < 0.8 ? 0 : t < 1.05 ? 1 : t >= 3.05 ? 10 : Math.min(9, 2 + Math.floor((t - 1.05) / 0.07));
                const sc = c === 0 ? 0 : (urteil || 300) + (c - 1) * 300;
                const comboEl = root.querySelector('[data-io-combo]');
                const scoreEl = root.querySelector('[data-io-score]');
                if (comboEl.textContent !== String(c)) comboEl.textContent = String(c);
                const s = String(sc).padStart(7, '0');
                if (scoreEl.textContent !== s) scoreEl.textContent = s;
                root.classList.toggle('io-stumm', Boolean(ton) && !ton.laeuft() && t < 0.8);
                while (naechsterTon < HIT_TOENE.length && t >= HIT_TOENE[naechsterTon][0]) {
                    const [, was, extra] = HIT_TOENE[naechsterTon++];
                    if (!ton) continue;
                    if (was === 'treffer') { ton.spielen('normal-hitnormal'); ton.spielen('normal-hitclap', 0.8); }
                    else if (was === 'buchstabe') ton.spielen('normal-hitnormal', 0.45 + extra * 0.04);
                    else if (was === 'logo') { ton.spielen('normal-hitfinish'); ton.spielen('normal-hitnormal', 0.8); }
                    else ton.spielen(was, extra);
                }
            } else if (stil === 'kanal') {
                const el = root.querySelector('[data-io-zeit]');
                const s = `SP 00:00:${String(Math.floor(t)).padStart(2, '0')}:${String(Math.floor((t % 1) * 30)).padStart(2, '0')}`;
                if (el.textContent !== s) el.textContent = s;
            }
        };

        const tick = jetzt => {
            if (vorbei) return;
            const t = (jetzt - start) / 1000;
            zeigen(t);
            // Controller: irgendeine Taste überspringt
            const pads = navigator.getGamepads?.() || [];
            for (const pad of pads) if (pad?.buttons?.some(b => b.pressed)) return beenden();
            if (t * 1000 >= DAUER[stil]) return beenden();
            rahmen = requestAnimationFrame(tick);
        };

        // Hitcircle selbst treffen: Zeit bis zum Treffer überspringen, Ton freischalten
        const selbstTreffen = () => {
            const t = (performance.now() - start) / 1000;
            if (t >= 0.8) return false;
            const rest = 0.8 - t;
            urteil = rest < 0.12 ? 300 : rest < 0.3 ? 100 : 50;
            root.querySelector('.Io-300').textContent = String(urteil);
            root.classList.add('io-selbst');
            ton?.freischalten();
            const vor = rest * 1000;
            root.getAnimations({ subtree: true }).forEach(a => { a.currentTime = (a.currentTime || 0) + vor; });
            start -= vor;
            return true;
        };

        const druecken = event => {
            if (stil === 'hitcircle' && event.target.closest?.('.Io-kreis') && selbstTreffen()) {
                event.preventDefault();
                return;
            }
            ton?.freischalten();
            beenden();
        };
        const taste = event => {
            event.stopPropagation();
            if (['Escape', 'Enter', ' ', 'Spacebar'].includes(event.key)) {
                event.preventDefault();
                beenden();
            } else if (stil === 'hitcircle' && ['z', 'x', 'y'].includes(event.key.toLowerCase())) {
                // osu!-Tasten treffen den Kreis
                if (!selbstTreffen()) beenden();
            }
        };

        function beenden() {
            if (vorbei) return;
            vorbei = true;
            cancelAnimationFrame(rahmen);
            window.removeEventListener('keydown', taste, true);
            root.classList.add('io-weg');
            ton?.zu();
            window.setTimeout(() => {
                root.remove();
                laeuft = null;
                window.dispatchEvent(new CustomEvent('astrie-intro-fertig', { detail: { stil, vorschau } }));
                fertigMelden();
            }, 360);
        }

        root.addEventListener('pointerdown', druecken);
        window.addEventListener('keydown', taste, true);
        // Standbild zum Testen/Vergleichen mit den Mockups: ?introZeit=<Sekunden>
        const standbild = parseFloat(new URLSearchParams(location.search).get('introZeit'));
        if (!vorschau && Number.isFinite(standbild)) {
            const einfrieren = () => {
                root.getAnimations({ subtree: true }).forEach(an => { an.pause(); an.currentTime = standbild * 1000; });
                naechsterTon = HIT_TOENE.length;
                zeigen(standbild);
            };
            einfrieren();
            window.addEventListener('load', () => requestAnimationFrame(einfrieren), { once: true });
            document.fonts?.ready?.then(() => requestAnimationFrame(einfrieren));
        } else {
            rahmen = requestAnimationFrame(tick);
        }
        laeuft = { stil, versprechen, beenden };
        return versprechen;
    };

    // ------------------------------------------------------------------ Einstellungen-Zeilen

    const zeigenEinstellung = () => {
        const stil = document.getElementById('Intro-stil');
        if (stil && stil.textContent !== NAMEN[wahl()]) stil.textContent = NAMEN[wahl()];
        const tonEl = document.getElementById('Intro-ton');
        const t = tonAn() ? 'an' : 'aus';
        if (tonEl && tonEl.textContent !== t) tonEl.textContent = t;
    };
    const setzen = w => {
        if (!WAHL.includes(w)) return;
        window.Nutzerspeicher?.setSetting?.('introAnimation', w);
        zeigenEinstellung();
    };
    const knopf = (id, los) => {
        const k = document.getElementById(id)?.closest('.Placeholder-btn');
        if (!k || k.dataset.introBinden) return;
        k.dataset.introBinden = '1';
        k.setAttribute('role', 'button');
        k.tabIndex = 0;
        const drueck = () => { los(); try { window.Sound?.play?.('default-select'); } catch { /* nur Beiwerk */ } };
        k.addEventListener('click', drueck);
        k.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); drueck(); }
        });
    };
    const binden = () => {
        knopf('Intro-stil', () => setzen(WAHL[(WAHL.indexOf(wahl()) + 1) % WAHL.length]));
        knopf('Intro-ton', () => { window.Nutzerspeicher?.setSetting?.('introTon', !tonAn()); zeigenEinstellung(); });
        knopf('Intro-vorschau', () => {
            const w = wahl();
            abspielen(w === 'aus' ? 'zufall' : w, { vorschau: true });
        });
        zeigenEinstellung();
    };

    window.Intro = { STILE, WAHL, NAMEN, wahl, setzen, tonAn, abspielen, laeuft: () => Boolean(laeuft) };
    document.addEventListener('settings-template-ready', binden);
    document.addEventListener('DOMContentLoaded', binden, { once: true });
    window.addEventListener('astrie-account-changed', zeigenEinstellung);

    // ------------------------------------------------------------------ Start

    const test = new URLSearchParams(location.search).get('intro');
    const gewaehlt = WAHL.includes(test) ? test : wahl();
    const overlay = document.querySelector('.Ladenoverlay');
    if (gewaehlt !== 'aus' && overlay && !overlay.classList.contains('fertig') && (test || !ruhig())) abspielen(gewaehlt);
})();
