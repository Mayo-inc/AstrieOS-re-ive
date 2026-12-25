/* Zusammen gestalten – Oberfläche (Kern: Zusammen.js).
 * Start-Dialog, Raum-Pille + Leute-Liste, „Ohne Server verbinden“ (QR hin, QR zurück, Symbole), Antwort am Handy,
 * Offline-/Kaboom-Hinweis, Konflikt-Blatt, Verlauf & Schnappschüsse, Raum verlassen. Baut auf dem Sicherung-Dialog (.Sg) auf.
 */
(function () {
    'use strict';

    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const Z = () => window.Zusammen;
    const S = () => window.Sicherung;
    const el = (tag, klasse, text) => {
        const e = document.createElement(tag);
        if (klasse) e.className = klasse;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    };
    const knopf = (text, klasse, fn) => {
        const k = el('button', klasse, text);
        k.type = 'button';
        if (fn) k.addEventListener('click', fn);
        return k;
    };
    const svg = pfad => `<svg viewBox="0 0 24 24" aria-hidden="true">${pfad}</svg>`;
    const ICON = {
        leute: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 13.8c1.6.6 2.7 2.4 3 5.2"/>'),
        qr: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h1M20 14h1"/>'),
        haken: svg('<path d="m5 12 5 5 9-10"/>'),
        schild: svg('<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.3 7.5 9.5 4.3-1.2 7.5-4.9 7.5-9.5V6z"/><path d="m8.8 12.2 2.3 2.3 4.3-4.6"/>'),
        warnung: svg('<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4.5M12 17.4v.1"/>'),
        wlanAus: svg('<path d="M3 3l18 18M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 4.6-2.6M19 12.9a10 10 0 0 0-2.3-1.6M2 9.3a15 15 0 0 1 4-2.5M22 9.3a15 15 0 0 0-11-4.2"/><circle cx="12" cy="19.5" r=".6"/>'),
        kamera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
        datei: svg('<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>'),
        uhr: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
        tuer: svg('<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>'),
        einladen: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7M14 17.5h7"/>'),
        rad: svg('<path d="M12 3a9 9 0 1 0 9 9"/>')
    };

    const zeit = z => { try { return new Date(z).toLocaleTimeString(window.Sprache?.locale || 'de-DE', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
    const dauer = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const symbolHtml = i => {
        const [name, pfad] = Z().SYMBOLE[i] || ['?', ''];
        return `<span class="Zm-sym" title="${T(name)}" aria-label="${T(name)}">${svg(pfad)}</span>`;
    };
    // Jede Person eine eigene Farbe (aus der Geräte-ID) – die Akzentfarbe teilen ja alle im Raum
    const personFarbe = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 70% 68%)`; };
    const avatar = p => {
        const a = el('span', `Zm-av${p.weg ? ' weg' : ''}${p.bild ? ' bild' : ''}`, p.bild ? '' : (p.name || '?').trim().charAt(0).toUpperCase());
        a.style.setProperty('--zm-av', personFarbe(p.id));
        if (p.bild) { const img = el('img'); img.src = p.bild; img.alt = ''; img.draggable = false; a.append(img); }
        if (p.weg) a.insertAdjacentHTML('beforeend', `<i>${ICON.wlanAus}</i>`);
        return a;
    };
    const wertText = (k, w) => {
        if (w === null || w === undefined) return T('Standard');
        if (k === 'hintergrund') return w.art === 'url' ? T('Bild aus AstrieOS') : T('Eigenes Bild');
        if (typeof w === 'boolean') return w ? T('An') : T('Aus');
        if (typeof w === 'number') return String(w);
        if (typeof w === 'string') return w.length > 28 ? `${w.slice(0, 27)}…` : w;
        return T('Geändert');
    };
    const istFarbe = w => typeof w === 'string' && /^#[0-9a-f]{3,8}$/i.test(w);

    /** QR-Code scharf zeichnen; px = Kantenlänge in Pixeln (CSS skaliert ihn dann passend). */
    function qrMalen(canvas, text, px = 480) {
        if (!window.QR) return false;
        try { QR.zeichnen(canvas, text, { stufe: 'L', rand: 2, px, farbe: '#111', hintergrund: '#fff' }); return true; } catch { return false; }
    }

    // ------------------------------------------------------------------ UI

    const ZusammenUI = {
        /** In der nativen Hülle zeichnet sie Räume selbst (Nativ.js): hier dann nur noch die Mitteilungen. */
        nativ: false,

        // -------------------------------------------------- Start-Dialog

        async oeffnen() {
            if (this.nativ) { window.AstrieNativ?.zusammenZeigen?.(); return; }
            const z = Z();
            if (!z || !window.SetupTeilen?.intern) return;
            if (z.aktiv()) { this.raumDialog(); return; }
            const d = S()._dialog(T('Zusammen gestalten'), T('Gestaltet euer Aussehen gemeinsam – live auf allen Geräten'));
            d.huelle.classList.add('Zm');
            const server = await z.serverDa();
            const karten = el('div', 'Zm-start');

            const auf = el('button', 'Zm-wahl');
            auf.type = 'button';
            auf.innerHTML = `<span class="Zm-wahl-ico">${ICON.leute}</span><b></b><small></small>`;
            auf.querySelector('b').textContent = T('Raum öffnen');
            auf.querySelector('small').textContent = server ? T('Andere kommen mit dem Raum-Code oder per QR-Code dazu') : T('Andere kommen per QR-Code dazu – ganz ohne Server');
            auf.addEventListener('click', async () => {
                auf.disabled = true;
                await z.raumOeffnen();
                if (z.raum.art === 'server') this.raumDialog(); else this.ohneServer();
            });

            const bei = el('div', 'Zm-wahl Zm-beitreten');
            bei.innerHTML = `<span class="Zm-wahl-ico">${ICON.tuer}</span><b></b><small></small>`;
            bei.querySelector('b').textContent = T('Raum beitreten');
            bei.querySelector('small').textContent = server ? T('Raum-Code eingeben oder QR-Code scannen') : T('QR-Code vom anderen Bildschirm scannen');
            const reihe = el('div', 'Zm-codereihe');
            const feld = el('input', 'Zm-code');
            feld.placeholder = 'STERN-42';
            feld.maxLength = 11;
            feld.autocapitalize = 'characters';
            feld.spellcheck = false;
            feld.setAttribute('aria-label', T('Raum-Code'));
            const los = knopf(T('Beitreten'), 'Sg-knopf haupt');
            const fehler = el('small', 'Zm-fehler');
            const beitreten = async () => {
                fehler.textContent = '';
                try { await z.beitreten(feld.value); this.raumDialog(); } catch (f) { fehler.textContent = f.message || String(f); }
            };
            los.addEventListener('click', beitreten);
            feld.addEventListener('keydown', e => { if (e.key === 'Enter') beitreten(); });
            if (server) reihe.append(feld, los);
            reihe.append(knopf(T('QR scannen'), 'Sg-knopf', () => this.scannen()));
            bei.append(reihe, fehler);
            karten.append(auf, bei);
            d.inhalt.append(karten, this._sicherheit());
            d.fuss.append(this._serverZeile(server), knopf(T('Schließen'), 'Sg-knopf', () => S()._schliessen()));
        },

        _sicherheit() {
            const box = el('div', 'Zm-hinweise');
            [
                [ICON.schild, T('Geteilt wird nur das Aussehen – wie bei „Setup teilen“. Konto, Dateien und Musik bleiben bei dir.')],
                [ICON.uhr, T('Dein jetziges Aussehen wird gemerkt. Beim Verlassen kannst du es zurückholen.')]
            ].forEach(([ico, text]) => {
                const z = el('div', 'Zm-hinweis');
                z.innerHTML = ico;
                z.append(el('span', '', text));
                box.append(z);
            });
            const stun = el('label', 'Zm-stun');
            const box2 = el('input');
            box2.type = 'checkbox';
            box2.checked = localStorage.getItem('astrieos_zusammen_stun') === 'an';
            box2.addEventListener('change', () => localStorage.setItem('astrieos_zusammen_stun', box2.checked ? 'an' : 'aus'));
            stun.append(box2, el('span', '', T('Auch über das Internet verbinden (STUN-Server von Google – sieht dabei deine IP-Adresse)')));
            box.append(stun);
            return box;
        },

        _serverZeile(server) {
            const z = el('div', `Zm-server${server ? ' an' : ''}`);
            z.innerHTML = ICON.schild;
            z.append(el('span', '', server ? T('Heimnetz-Server erreichbar · Raum-Code geht') : T('Vermittlungs-Server nicht erreichbar · Notfall-Weg aktiv')));
            return z;
        },

        // -------------------------------------------------- Raum-Dialog (mit Server)

        raumDialog() {
            const z = Z();
            if (!z.raum) return this.oeffnen();
            const d = S()._dialog(T('Raum {1}', z.raum.code), z.raum.art === 'server' ? T('Andere geben diesen Code ein oder scannen den QR-Code') : T('Verbunden ohne Server'));
            d.huelle.classList.add('Zm');
            const oben = el('div', 'Zm-raumkopf');
            if (z.raum.art === 'server') {
                const links = el('div', 'Zm-codegross');
                links.append(el('small', '', T('Raum-Code')), el('b', '', z.raum.code));
                links.append(el('span', 'Zm-leise', T('Im selben WLAN: AstrieOS öffnen → Zusammen gestalten → Raum beitreten')));
                const c = el('canvas', 'Zm-qr klein');
                qrMalen(c, `${location.origin}/#raum=${z.raum.code}`, 320);
                oben.append(links, c);
            }
            const liste = el('div', 'Zm-leute');
            const malen = () => this._leuteListe(liste);
            malen();
            const ab = this._abo(malen);
            d.inhalt.append(oben, liste);
            const ohne = knopf(T('Ohne Server verbinden'), 'Sg-knopf', () => { ab(); this.ohneServer(); });
            const verlauf = knopf(T('Verlauf'), 'Sg-knopf', () => { ab(); this.verlauf(); });
            const weg = knopf(T('Raum verlassen'), 'Sg-knopf', () => { ab(); this.verlassenFragen(); });
            d.fuss.append(el('span', 'Sg-summe'), verlauf, ohne, weg, knopf(T('Fertig'), 'Sg-knopf haupt', () => { ab(); S()._schliessen(); }));
        },

        /** Neu malen, solange der Dialog offen ist. */
        _abo(fn) {
            const h = () => { if (!document.body.contains(S()._d?.huelle || null)) { window.removeEventListener('astrie-zusammen', h); return; } fn(); };
            window.addEventListener('astrie-zusammen', h);
            const t = window.setInterval(() => { if (!S()._d) window.clearInterval(t); else fn(); }, 1000);
            return () => { window.removeEventListener('astrie-zusammen', h); window.clearInterval(t); };
        },

        _leuteListe(ziel) {
            const z = Z();
            if (!z.raum) { ziel.replaceChildren(); return; }
            const g = z.gastgeber();
            const zeilen = [];
            const ich = { id: z.id, ...z.ich(), client: z.netz.client, weg: false };
            const reihe = (p, unter, rechts, klasse = '') => {
                const r = el('div', `Zm-person ${klasse}`);
                const t = el('div', 'Zm-person-t');
                const name = el('b', '', p.id === z.id ? T('{1} (du)', p.name) : p.name);
                if (p.freund) name.append(el('span', 'Zm-freund', T('Freund')));
                if (p.client) name.append(el('span', 'Zm-freund Zm-client', p.client === 'app' ? T('App') : T('Web')));
                t.append(name, el('small', '', unter));
                r.append(avatar(p), t);
                if (p.banner) { r.classList.add('mit-banner'); r.style.setProperty('--zm-banner', `url("${p.banner}")`); }
                if (rechts) r.append(rechts);
                return r;
            };
            const badge = () => el('span', 'Zm-badge', T('Gastgeber'));
            zeilen.push(reihe(ich, g === z.id ? T('leitet den Raum') : T('dabei'), g === z.id ? badge() : null, 'ich'));
            const jetzt = Date.now();
            const alle = [...z.leute.values()].filter(p => p.name).sort((a, b) => a.beitritt - b.beitritt);
            for (const p of alle) {
                if (!z.erlaubt.has(p.id)) {
                    if (p.weg) continue;
                    const r = el('div', 'Zm-aktionen');
                    if (g === z.id) {
                        r.append(knopf(T('Ablehnen'), 'Sg-knopf klein', () => z.ablehnen(p.id)), knopf(T('Reinlassen'), 'Sg-knopf haupt klein', () => z.reinlassen(p.id)));
                    }
                    zeilen.push(reihe(p, g === z.id ? T('möchte mitmachen') : T('wartet aufs Reinlassen'), r, 'wartet'));
                    continue;
                }
                let unter;
                if (p.weg) unter = T('Verbindung weg seit {1} · versucht neu …', dauer(jetzt - (p.wegSeit || p.zuletzt)));
                else if (z.leitungen.get(p.id)?.offen) unter = T('verbunden · direkt');
                else if (p.ueber === '_server') unter = T('verbunden · über den Heimnetz-Server');
                else if (p.ueber && z.leute.get(p.ueber)) unter = T('verbunden · über {1}', z.leute.get(p.ueber).name);
                else unter = T('verbunden');
                let rechts;
                if (g === p.id) rechts = badge();
                else if (p.weg) { rechts = el('span', 'Zm-dreh'); rechts.innerHTML = ICON.rad; }
                else rechts = el('i', 'Zm-punkt');
                // Freund werden: nur wer sich über die direkte Leitung ausgewiesen hat
                if (p.karte && !p.freund && !p.weg && window.FreundeUI) {
                    const box = el('div', 'Zm-aktionen');
                    const gefragt = z._freundAnfragen.has(p.id);
                    const k = knopf(gefragt ? T('Gefragt …') : T('Freund werden'), 'Sg-knopf klein', () => { if (z.freundWerden(p.id)) { k.textContent = T('Gefragt …'); k.disabled = true; } });
                    k.disabled = gefragt;
                    box.append(k, rechts);
                    rechts = box;
                }
                zeilen.push(reihe(p, unter, rechts, p.weg ? 'weg' : ''));
            }
            if (alle.some(p => p.weg && z.erlaubt.has(p.id))) {
                const weg = alle.filter(p => p.weg && z.erlaubt.has(p.id));
                zeilen.push(el('p', 'Zm-fussnote', T('Was bis {1} geändert wurde, ist bei allen gespeichert. Kommt {2} zurück, gleicht Astrie alles automatisch ab.', zeit(Math.max(...weg.map(p => p.zuletzt))), weg.map(p => p.name).join(', '))));
            }
            if (z.neustart?.size) {
                const n = el('div', 'Zm-neustart');
                n.append(el('span', '', z.neustart.size === 1 ? T('1 Änderung wirkt erst nach dem Neuladen') : T('{1} Änderungen wirken erst nach dem Neuladen', z.neustart.size)),
                    knopf(T('Neu laden'), 'Sg-knopf klein', () => location.reload()));
                zeilen.push(n);
            }
            ziel.replaceChildren(...zeilen);
        },

        // -------------------------------------------------- Ohne Server (q1)

        async ohneServer() {
            const z = Z();
            const d = S()._dialog(T('Ohne Server verbinden'), T('Für Leute im selben Raum. Die Verbindung läuft direkt und verschlüsselt von Gerät zu Gerät.'));
            d.huelle.classList.add('Zm', 'Zm-breit');
            const schritte = el('div', 'Zm-schritte');
            const spalte = (nr, titel) => {
                const s = el('div', 'Zm-schritt');
                const k = el('div', 'Zm-schritt-kopf');
                const n = el('span', 'Zm-nr', String(nr));
                k.append(n, el('b', '', titel));
                s.append(k);
                s._nr = n;
                return s;
            };
            const s1 = spalte(1, T('Handy scannt diesen Code'));
            const s2 = spalte(2, T('Antwort-Code zur Webcam halten'));
            const s3 = spalte(3, T('Symbole vergleichen'));
            schritte.append(s1, s2, s3);
            const fertig = s => { s.classList.add('fertig'); s.classList.remove('jetzt'); s._nr.innerHTML = ICON.haken; };
            const jetzt = s => { [s1, s2, s3].forEach(x => x.classList.toggle('jetzt', x === s)); };

            // 1 · Einladung
            const qrBox = el('div', 'Zm-qrbox');
            const c = el('canvas', 'Zm-qr');
            qrBox.append(c);
            const info1 = el('p', 'Zm-text');
            const neu = knopf(T('Neue Einladung'), 'Sg-knopf klein');
            s1.append(qrBox, info1, neu);
            let einladung = null;
            const einladen = async () => {
                try { einladung = await z.einladen(); } catch (f) { info1.textContent = f.message || String(f); qrBox.hidden = true; return; }
                qrMalen(c, einladung.link, 560);
                info1.textContent = T('Darin steckt die Einladung zu Raum {1}. Gilt 2 Minuten und nur für ein Gerät.', z.raum.code);
                jetzt(s2);
            };
            neu.addEventListener('click', einladen);

            // 2 · Antwort lesen (Webcam, einfügen oder Datei)
            const kam = el('div', 'Zm-kamera');
            const video = el('video');
            video.muted = true;
            video.playsInline = true;
            const rahmen = el('div', 'Zm-rahmen');
            const live = el('span', 'Zm-live', T('Webcam'));
            kam.append(video, rahmen, live);
            const info2 = el('p', 'Zm-text', T('Das Handy zeigt jetzt seinen eigenen Code. Danach sind beide Geräte verbunden.'));
            const wege = el('div', 'Zm-wege');
            const einfuegen = knopf(T('Code einfügen'), 'Sg-knopf klein');
            const dateiK = knopf(T('Datei öffnen'), 'Sg-knopf klein');
            const kamK = knopf(T('Webcam an'), 'Sg-knopf klein');
            wege.append(kamK, einfuegen, dateiK);
            const fehler = el('small', 'Zm-fehler');
            s2.append(kam, info2, wege, fehler);

            // 3 · Symbole
            const sym = el('div', 'Zm-symbole leer');
            sym.innerHTML = [0, 1, 2, 3].map(() => '<span class="Zm-sym"></span>').join('');
            const info3 = el('p', 'Zm-text', T('Siehst du auf beiden Geräten dieselben 4 Symbole? Dann hört niemand mit.'));
            const ja = knopf(T('Ja, gleich'), 'Sg-knopf haupt');
            const nein = knopf(T('Nein'), 'Sg-knopf');
            ja.disabled = nein.disabled = true;
            const knoepfe = el('div', 'Zm-janein');
            knoepfe.append(nein, ja);
            s3.append(sym, info3, knoepfe);

            const hinweis = el('div', 'Zm-notiz');
            hinweis.innerHTML = ICON.warnung;
            hinweis.append(el('span', '', T('Keine Webcam? Den Antwort-Code einfügen oder als Datei schicken (USB, Bluetooth) – oder über den Heimnetz-Server verbinden.')));
            d.inhalt.append(schritte, hinweis);
            const server = await z.serverDa();
            d.fuss.append(this._serverZeile(server));
            if (server && z.raum?.art !== 'server') d.fuss.append(knopf(T('Mit Raum-Code versuchen'), 'Sg-knopf', async () => { stop(); await z.verlassen({ behalten: true, still: true }); this.oeffnen(); }));
            d.fuss.append(knopf(T('Fertig'), 'Sg-knopf haupt', () => { stop(); S()._schliessen(); }));

            let scanner = null;
            const stop = () => { scanner?.stop?.(); scanner = null; kam.classList.remove('an'); kamK.textContent = T('Webcam an'); };
            this._kameraWache(d, stop);
            const antwort = async text => {
                fehler.textContent = '';
                try {
                    const { leitung, name } = await z.antwortAnnehmen(text);
                    stop();
                    fertig(s1); fertig(s2); jetzt(s3);
                    info2.textContent = T('Antwort von {1} gelesen ✓', name);
                    await this._symboleZeigen(leitung, sym, ja, nein, info3, () => { fertig(s3); info3.textContent = T('{1} ist jetzt dabei.', name); einladen(); });
                } catch (f) {
                    fehler.textContent = f.message || String(f);
                }
            };
            const kameraStarten = async () => {
                if (!window.QRLesen) { fehler.textContent = T('QR-Lesen ist nicht geladen.'); return; }
                try {
                    scanner = await QRLesen.starten(video, { gefunden: t => { if (/^astrie-antwort:/.test(t)) antwort(t); } });
                    if (S()._d !== d) { stop(); return; }
                    kam.classList.add('an');
                    kamK.textContent = T('Webcam aus');
                } catch (f) {
                    fehler.textContent = T('Keine Webcam ({1}). Füge den Code ein oder öffne ihn als Datei.', f.message || f.name || f);
                }
            };
            kamK.addEventListener('click', () => (scanner ? stop() : kameraStarten()));
            einfuegen.addEventListener('click', async () => {
                let text = '';
                try { text = await navigator.clipboard.readText(); } catch { /* kein Zugriff */ }
                if (!/^astrie-antwort:/.test(text.trim())) text = window.prompt(T('Antwort-Code einfügen')) || '';
                if (text) antwort(text);
            });
            dateiK.addEventListener('click', () => {
                const i = el('input');
                i.type = 'file';
                i.accept = '.txt,.astrie-code,text/plain';
                i.onchange = async () => { const f = i.files?.[0]; if (f && f.size < 20000) antwort(await f.text()); };
                i.click();
            });
            const zu = d.huelle.querySelector('.Sg-zu');
            zu?.addEventListener('click', stop, { capture: true });
            await einladen();
            kameraStarten();
        },

        /** Kamera aus, sobald der Dialog weg ist – egal ob per ×, Esc, Klick daneben oder ein anderer Dialog. */
        _kameraWache(d, stop) {
            const t = window.setInterval(() => {
                if (S()._d !== d || document.hidden) { stop(); }
                if (S()._d !== d) window.clearInterval(t);
            }, 400);
        },

        async _symboleZeigen(leitung, sym, ja, nein, info, ok) {
            // Warten, bis die Leitung steht (dann sind beide Fingerabdrücke bekannt)
            for (let i = 0; i < 100 && !leitung.offen && !leitung.zu; i++) await new Promise(r => window.setTimeout(r, 150));
            if (!leitung.offen) { info.textContent = T('Die Verbindung kam nicht zustande. Seid ihr im selben WLAN? Sonst „Auch über das Internet verbinden“ einschalten.'); return; }
            const s = await Z().symbole(leitung);
            if (!s) return;
            sym.classList.remove('leer');
            sym.innerHTML = s.map(symbolHtml).join('');
            ja.disabled = nein.disabled = false;
            ja.onclick = () => { ja.disabled = nein.disabled = true; Z().bestaetigen(leitung); ok?.(); };
            nein.onclick = () => {
                ja.disabled = nein.disabled = true;
                Z().trennen(leitung);
                info.textContent = T('Getrennt. Jemand könnte dazwischenhängen – versucht es noch einmal, am besten nebeneinander.');
            };
        },

        // -------------------------------------------------- Gast: Einladung geöffnet (am Handy)

        async linkOeffnen(hash) {
            const z = Z();
            if (hash.startsWith('#raum=')) {
                const code = decodeURIComponent(hash.slice(6));
                try { await z.beitreten(code); this.raumDialog(); } catch (f) { this._meldung(T('Beitreten ging nicht'), f.message || String(f)); }
                return;
            }
            let e;
            try { e = await z.einladungLesen(hash); } catch (f) { this._meldung(T('Die Einladung ist kaputt'), f.message || String(f)); return; }
            const d = S()._dialog(T('Raum beitreten'), T('Schritt {1} von 3', 1));
            d.huelle.classList.add('Zm', 'Zm-gast');
            const karte = el('div', 'Zm-gefunden');
            const ok = el('span', 'Zm-okkreis');
            ok.innerHTML = ICON.haken;
            const t = el('div', '');
            t.append(el('b', '', T('Raum {1} gefunden', e.code)), el('small', '', `${e.name} · ${e.leute === 1 ? T('1 Person') : T('{1} Leute', e.leute)} · ${T('ohne Server')}`));
            karte.append(ok, t);
            d.inhalt.append(karte, el('p', 'Zm-text', T('Halte gleich dein Handy vor die Webcam von {1}. Dein Antwort-Code erscheint, wenn du auf „Weiter“ tippst.', e.name)));
            d.fuss.append(knopf(T('Abbrechen'), 'Sg-knopf', () => S()._schliessen()), knopf(T('Weiter'), 'Sg-knopf haupt', () => this._antwortZeigen(e)));
        },

        async _antwortZeigen(e) {
            const z = Z();
            const d = S()._dialog(T('Halte das hier vor die Webcam von {1}', e.name), T('Dein Antwort-Code für Raum {1}', e.code));
            d.huelle.classList.add('Zm', 'Zm-gast');
            d.titel.prepend(el('small', 'Zm-schritt-nr', T('Schritt {1} von 3', 2)));
            const c = el('canvas', 'Zm-qr gross');
            const box = el('div', 'Zm-qrbox weiss');
            box.append(c);
            const wach = el('small', 'Zm-leise Zm-wach', '');
            const sym = el('div', 'Zm-symbole leer');
            sym.innerHTML = [0, 1, 2, 3].map(() => '<span class="Zm-sym"></span>').join('');
            const symBox = el('div', 'Zm-symbox');
            const info = el('p', 'Zm-text', T('Gleich danach: stimmen die Symbole?'));
            const ja = knopf(T('Ja, gleich'), 'Sg-knopf haupt');
            const nein = knopf(T('Nein'), 'Sg-knopf');
            ja.disabled = nein.disabled = true;
            const jn = el('div', 'Zm-janein');
            jn.append(nein, ja);
            symBox.append(info, sym, jn);
            d.inhalt.append(box, wach, symBox);
            let text = '';
            const alsDatei = knopf(T('Als Datei'), 'Sg-knopf', () => {
                const a = el('a');
                a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
                a.download = `antwort-${e.code}.astrie-code`;
                a.click();
                window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
            });
            const kopieren = knopf(T('Kopieren'), 'Sg-knopf', async () => { try { await navigator.clipboard.writeText(text); kopieren.textContent = T('Kopiert ✓'); } catch { /* egal */ } });
            d.fuss.append(alsDatei, kopieren, knopf(T('Hilfe'), 'Sg-knopf', () => this._meldung(T('So geht es'), T('Halte den Code ruhig vor die Webcam des anderen Geräts, etwa 20–40 cm entfernt. Klappt es nicht: „Kopieren“ oder „Als Datei“ und auf dem anderen Gerät „Code einfügen“.'))));
            let sperre = null;
            try { sperre = await navigator.wakeLock?.request?.('screen'); wach.textContent = T('Bildschirm bleibt an, bis ihr verbunden seid'); } catch { /* egal */ }
            try {
                const a = await z.einladungAnnehmen(e);
                text = a.text;
                qrMalen(c, text, 640);
                await this._symboleZeigen(a.leitung, sym, ja, nein, info, () => {
                    try { sperre?.release?.(); } catch { /* egal */ }
                    this._meldung(T('Verbunden ✓'), T('Du bist jetzt in Raum {1}. Was ihr ändert, sehen alle sofort.', e.code));
                    S()._schliessen();
                });
            } catch (f) {
                info.textContent = f.message || String(f);
            }
        },

        // -------------------------------------------------- Selbst scannen (Handy → Einladung oder Raum-Link)

        async scannen() {
            const d = S()._dialog(T('QR-Code scannen'), T('Code vom anderen Bildschirm scannen'));
            d.huelle.classList.add('Zm', 'Zm-gast');
            const kam = el('div', 'Zm-kamera gross an');
            const video = el('video');
            video.muted = true;
            video.playsInline = true;
            kam.append(video, el('div', 'Zm-rahmen'));
            const fehler = el('small', 'Zm-fehler');
            d.inhalt.append(kam, fehler);
            let scanner = null;
            const stop = () => { scanner?.stop?.(); scanner = null; };
            this._kameraWache(d, stop);
            d.fuss.append(knopf(T('Abbrechen'), 'Sg-knopf', () => { stop(); S()._schliessen(); }));
            d.huelle.querySelector('.Sg-zu')?.addEventListener('click', stop, { capture: true });
            try {
                scanner = await QRLesen.starten(video, {
                    rueckseite: true,
                    gefunden: t => {
                        const m = t.match(/#(zusammen|raum|setup|freund)=.+$/);
                        if (!m) return;
                        stop();
                        if (m[1] === 'freund') { window.FreundeUI?.linkOeffnen?.(m[0]); return; }
                        if (m[1] === 'setup') { S()._schliessen(); window.SetupTeilen?.ausLink?.(m[0].slice(7)); return; }
                        this.linkOeffnen(m[0]);
                    }
                });
                if (S()._d !== d) stop();
            } catch (f) {
                fehler.textContent = T('Keine Kamera ({1}).', f.message || f.name || f);
            }
        },

        // -------------------------------------------------- Pille oben + Leute-Liste

        _pille() {
            if (this.nativ) return;
            const z = Z();
            let p = document.querySelector('.Zm-pille');
            if (!z.raum) { p?.remove(); document.querySelector('.Zm-pop')?.remove(); return; }
            if (!p) {
                p = knopf('', 'Zm-pille');
                p.addEventListener('click', () => this._popUmschalten());
                document.body.append(p);
                requestAnimationFrame(() => p.classList.add('Open'));
            }
            const erlaubt = [...z.leute.values()].filter(x => x.name && z.erlaubt.has(x.id));
            const da = erlaubt.filter(x => !x.weg).length + 1;
            const alle = erlaubt.length + 1;
            p.classList.toggle('allein', Boolean(z._allein));
            const status = el('span', 'Zm-pille-t', alle > 1 ? T('Raum {1} · {2} von {3} da', z.raum.code, da, alle) : T('Raum {1} · wartet auf andere', z.raum.code));
            const avs = el('span', 'Zm-avs');
            [{ ...z.ich(), id: z.id }, ...erlaubt].slice(0, 4).forEach(x => avs.append(avatar(x)));
            p.replaceChildren(el('i', 'Zm-licht'), status, avs);
            if (document.querySelector('.Zm-pop')) this._popMalen();
        },

        _popUmschalten() {
            const alt = document.querySelector('.Zm-pop');
            if (alt) { alt.remove(); return; }
            const pop = el('div', 'Zm-pop');
            pop.setAttribute('role', 'dialog');
            document.body.append(pop);
            this._popMalen();
            const zu = e => { if (!pop.contains(e.target) && !e.target.closest('.Zm-pille')) { pop.remove(); document.removeEventListener('pointerdown', zu, true); } };
            document.addEventListener('pointerdown', zu, true);
        },

        _popMalen() {
            const z = Z();
            const pop = document.querySelector('.Zm-pop');
            if (!pop || !z.raum) return;
            const kopf = el('div', 'Zm-pop-kopf');
            kopf.append(el('b', '', T('Raum {1}', z.raum.code)));
            const ein = knopf('', 'Zm-einladen', () => { pop.remove(); z.raum.art === 'server' ? this.raumDialog() : this.ohneServer(); });
            ein.innerHTML = ICON.einladen;
            ein.append(el('span', '', T('Einladen')));
            kopf.append(ein);
            const liste = el('div', 'Zm-leute');
            this._leuteListe(liste);
            const fuss = el('div', 'Zm-pop-fuss');
            fuss.append(knopf(T('Verlauf & Schnappschüsse'), 'Zm-link', () => { pop.remove(); this.verlauf(); }),
                knopf(T('Verlassen'), 'Zm-link rot', () => { pop.remove(); this.verlassenFragen(); }));
            pop.replaceChildren(kopf, liste, fuss);
        },

        // -------------------------------------------------- Offline / Kaboom

        _banner(art, titel, text, { dauer: ms = 0 } = {}) {
            if (this.nativ) { if (art === 'kaboom') this._meldung(titel, text); return; }
            let b = document.querySelector('.Zm-banner');
            if (!b) { b = el('div', 'Zm-banner'); b.setAttribute('role', 'status'); document.body.append(b); }
            b.className = `Zm-banner ${art}`;
            const ico = el('span', 'Zm-banner-ico');
            ico.innerHTML = art === 'kaboom' ? '<b>💥</b>' : ICON.wlanAus;
            const t = el('div', '');
            t.append(el('b', '', titel), el('small', '', text));
            b.replaceChildren(ico, t);
            requestAnimationFrame(() => b.classList.add('Open'));
            window.clearTimeout(this._bannerTimer);
            if (ms) this._bannerTimer = window.setTimeout(() => this._bannerWeg(), ms);
        },

        _bannerWeg() {
            const b = document.querySelector('.Zm-banner');
            if (!b) return;
            b.classList.remove('Open');
            window.setTimeout(() => b.remove(), 300);
        },

        _alleinZeigen() {
            const a = Z()._allein;
            if (!a) return;
            const n = a.eigene.size;
            const geraet = document.documentElement.classList.contains('touch-an') || window.Touch?.aktiv ? T('diesem Handy') : T('diesem Gerät');
            const titel = a.netz ? T('Niemand erreichbar · du kannst weitermachen') : T('Offline · du kannst weitermachen');
            this._banner('offline', titel, n === 0 ? T('Was du jetzt änderst, wird später mit den anderen abgeglichen') : n === 1 ? T('1 Änderung nur auf {1}', geraet) : T('{1} Änderungen nur auf {2}', n, geraet));
        },

        // -------------------------------------------------- Konflikt (t2 #2)

        konflikt() {
            if (this.nativ) return;
            const z = Z();
            const c = z.konflikte[0];
            document.querySelector('.Zm-blatt')?.remove();
            if (!c) return;
            const b = el('div', 'Zm-blatt');
            b.setAttribute('role', 'dialog');
            const griff = el('i', 'Zm-griff');
            const kopf = el('div', 'Zm-blatt-kopf');
            kopf.innerHTML = ICON.warnung;
            kopf.append(el('b', '', T('{1}: ihr habt beide geändert', z.name(c.k))));
            const gewinnt = z.doc[c.k]?.g === z.id ? 'meins' : 'deins';
            const karte = (e, wer, gewinner) => {
                const k = el('div', `Zm-wahlkarte${gewinner ? ' an' : ''}`);
                const bild = el('div', 'Zm-vorschau');
                if (c.k === 'hintergrund' && e.w) {
                    if (e.w.art === 'url') bild.style.backgroundImage = `url("${e.w.url.replace(/"/g, '')}")`;
                    else if (z._bilder.get(e.w.hash)) bild.style.backgroundImage = `url("${URL.createObjectURL(z._bilder.get(e.w.hash))}")`;
                } else if (istFarbe(e.w)) bild.style.background = e.w;
                else bild.append(el('span', '', wertText(c.k, e.w)));
                const name = el('b', '', wer);
                if (gewinner) name.insertAdjacentHTML('beforeend', ` ${ICON.haken}`);
                k.append(bild, name, el('small', '', `${wertText(c.k, e.w)} · ${zeit(e.z)}`));
                return k;
            };
            const karten = el('div', 'Zm-wahlkarten');
            karten.append(karte(c.meins, T('Deine'), gewinnt === 'meins'), karte(c.deins, c.deins.n || '?', gewinnt === 'deins'));
            const reihe = el('div', 'Zm-janein');
            const andere = gewinnt === 'meins' ? T('Die von {1} nehmen', c.deins.n || '?') : T('Meine nehmen');
            reihe.append(knopf(andere, 'Sg-knopf', () => { z.konfliktLoesen(c.k, gewinnt === 'meins' ? 'deins' : 'meins'); this.konflikt(); }),
                knopf(T('Passt so'), 'Sg-knopf haupt', () => { z.konfliktLoesen(c.k, gewinnt); this.konflikt(); }));
            const mehr = z.konflikte.length > 1 ? el('small', 'Zm-leise', T('Noch {1} weitere', z.konflikte.length - 1)) : null;
            const verlauf = knopf(T('Verlauf & Schnappschüsse'), 'Zm-link', () => { b.remove(); this.verlauf(); });
            b.append(griff, kopf, karten, reihe);
            if (mehr) b.append(mehr);
            b.append(verlauf);
            document.body.append(b);
            requestAnimationFrame(() => b.classList.add('Open'));
        },

        // -------------------------------------------------- Verlauf & Schnappschüsse

        verlauf() {
            const z = Z();
            const d = S()._dialog(T('Verlauf & Schnappschüsse'), z.raum ? T('Raum {1}', z.raum.code) : '');
            d.huelle.classList.add('Zm');
            const schnapp = el('div', 'Zm-schnapp');
            schnapp.append(el('h4', '', T('Schnappschüsse')));
            if (!z.schnappschuesse.length) schnapp.append(el('p', 'Zm-leise', T('Noch keine')));
            [...z.schnappschuesse].map((s, i) => [s, i]).reverse().forEach(([s, i]) => {
                const r = el('div', 'Zm-zeile');
                r.append(el('span', 'Zm-zeit', zeit(s.z)), el('span', 'Zm-was', s.grund), knopf(T('Zurück zu diesem Stand'), 'Sg-knopf klein', () => {
                    z.schnappschussZurueck(i);
                    S()._schliessen();
                    this._meldung(T('Zurückgesprungen'), T('Alle im Raum sehen jetzt den Stand von {1}.', zeit(s.z)));
                }));
                schnapp.append(r);
            });
            const liste = el('div', 'Zm-verlauf');
            liste.append(el('h4', '', T('Änderungen')));
            if (!z.verlauf.length) liste.append(el('p', 'Zm-leise', T('Noch nichts geändert')));
            [...z.verlauf].reverse().slice(0, 80).forEach(v => {
                const r = el('div', 'Zm-zeile');
                const was = el('span', 'Zm-was');
                was.append(el('b', '', v.g === z.id ? T('Du') : v.n || '?'), document.createTextNode(` · ${z.name(v.k)} → ${wertText(v.k, v.w)}`));
                if (istFarbe(v.w)) { const f = el('i', 'Zm-farbpunkt'); f.style.background = v.w; was.append(f); }
                r.append(el('span', 'Zm-zeit', zeit(v.z)), was);
                liste.append(r);
            });
            d.inhalt.append(schnapp, liste);
            d.fuss.append(el('span', 'Sg-summe'), knopf(T('Fertig'), 'Sg-knopf haupt', () => S()._schliessen()));
        },

        // -------------------------------------------------- Verlassen

        verlassenFragen() {
            const z = Z();
            const d = S()._dialog(T('Raum verlassen?'), T('Die anderen machen ohne dich weiter.'));
            d.huelle.classList.add('Zm');
            d.inhalt.append(el('p', 'Zm-text', T('Möchtest du das gemeinsame Aussehen behalten oder dein Aussehen von vorher zurückholen?')));
            d.fuss.append(
                knopf(T('Abbrechen'), 'Sg-knopf', () => S()._schliessen()),
                knopf(T('Mein altes zurück'), 'Sg-knopf', async () => { S()._schliessen(); await z.verlassen({ behalten: false }); }),
                knopf(T('Behalten'), 'Sg-knopf haupt', async () => { S()._schliessen(); await z.verlassen({ behalten: true }); })
            );
        },

        _meldung(titel, text, aktionen) {
            window.Benachrichtigungen?.zeigen?.({ titel, text, typ: 'info', art: 'zusammen', quelle: T('Zusammen'), ton: false, aktionen });
        },

        // -------------------------------------------------- Ereignisse vom Kern

        _ereignis(d) {
            const z = Z();
            switch (d.typ) {
                case 'raum':
                case 'leute':
                case 'leitung':
                    this._pille();
                    if (d.neu && z.erlaubt.has(d.neu.id) && d.neu.id !== z.id) this._meldung(T('{1} ist dabei', d.neu.name), T('Raum {1}', z.raum?.code || ''));
                    break;
                case 'klopft':
                    this._pille();
                    this._meldung(T('{1} möchte mitmachen', d.person.name), T('Raum {1}', z.raum.code), [
                        { text: T('Reinlassen'), run: () => z.reinlassen(d.person.id) },
                        { text: T('Ablehnen'), run: () => z.ablehnen(d.person.id) }
                    ]);
                    break;
                case 'rein':
                    this._meldung(T('Du bist drin ✓'), T('Raum {1} · was ihr ändert, sehen alle sofort.', z.raum?.code || ''));
                    this._pille();
                    break;
                case 'abgelehnt':
                    this._meldung(T('Nicht reingelassen'), T('{1} hat abgelehnt.', d.von || '?'));
                    break;
                case 'gastgeber':
                    this._meldung(d.alt ? T('{1} ist weg (WLAN?)', d.alt.name) : T('Gastgeber gewechselt'), T('Du leitest jetzt den Raum'), [
                        { text: T('Rolle abgeben'), run: () => { const p = z.rolleAbgeben(); if (p) this._meldung(T('Rolle abgegeben'), T('{1} leitet jetzt den Raum', p.name)); } }
                    ]);
                    this._pille();
                    break;
                case 'allein':
                    this._alleinZeigen();
                    this._pille();
                    break;
                case 'setze':
                    if (z._allein && d.lokal) this._alleinZeigen();
                    break;
                case 'wieder':
                    this._pille();
                    break;
                case 'kaboom': {
                    const n = d.eigene + d.fremde;
                    this._banner('kaboom', T('WLAN ging kaboom.'), n === 1 ? T('Alles gerettet · 1 Änderung zusammengeführt') : T('Alles gerettet · {1} Änderungen zusammengeführt', n), { dauer: 7000 });
                    if (z.konflikte.length) this.konflikt();
                    break;
                }
                case 'konflikte':
                    if (d.entschieden) {
                        this.konflikt();
                        this._meldung(T('{1} hat entschieden', d.entschieden.von || '?'), T('{1} ist jetzt bei allen gleich.', z.name(d.entschieden.k)));
                    } else if (!z._wiedersehen && z.konflikte.length && !document.querySelector('.Zm-blatt')) this.konflikt();
                    break;
                case 'neustart':
                    if (!this._neustartGemeldet) {
                        this._neustartGemeldet = true;
                        this._meldung(T('Manches wirkt erst nach dem Neuladen'), T('Zum Beispiel Desktop oder Orbit. Der Raum bleibt dabei offen.'), [{ text: T('Neu laden'), run: () => location.reload() }]);
                    }
                    break;
                case 'freundFrage': {
                    const p = d.person;
                    this._meldung(T('{1} möchte dein Freund sein', p.name), T('Dann kann {1} dir verschlüsselte Setups schicken und kommt ohne Klopfen in deine Räume.', p.name), [
                        { text: T('Ansehen'), run: () => window.FreundeUI?.annehmenFragen(p.karte, { bild: p.bild, fertig: ja => z.freundAntworten(p.id, ja) }) },
                        { text: T('Ablehnen'), run: () => z.freundAntworten(p.id, false) }
                    ]);
                    break;
                }
                case 'freundNeu':
                    this._meldung(T('{1} ist jetzt dein Freund ✓', d.person.name), T('Ihr findet euch unter Einstellungen → Freunde.'));
                    break;
                case 'freundNein':
                    this._meldung(T('{1} möchte gerade nicht', d.person.name), T('Ihr könnt es später nochmal versuchen.'));
                    break;
                case 'freundRein':
                    this._meldung(T('{1} ist reingekommen', d.person.name), T('Freund – Unterschrift geprüft, ohne Klopfen.'));
                    break;
                case 'gesperrt':
                    this._meldung(T('Direkte Verbindung blockiert'), T('Dein Browser sperrt WebRTC (das machen manche Datenschutz-Browser wie Helium). Über den Heimnetz-Server läuft trotzdem alles, nur etwas langsamer.'));
                    break;
                case 'verlassen':
                    this._bannerWeg();
                    document.querySelector('.Zm-blatt')?.remove();
                    this._meldung(T('Raum verlassen'), T('Dein Aussehen bleibt, wie es gerade ist.'));
                    break;
                default:
            }
            if (!z.raum) { this._pille(); this._bannerWeg(); }
            else if (!z._allein && document.querySelector('.Zm-banner.offline')) this._bannerWeg();
        }
    };

    ZusammenUI.wertText = wertText;
    ZusammenUI.istFarbe = istFarbe;
    window.ZusammenUI = ZusammenUI;
    window.addEventListener('astrie-zusammen', e => ZusammenUI._ereignis(e.detail || {}));

    // Einstellungen → Allgemein → Daten
    const knoepfeBinden = () => {
        document.querySelectorAll('[data-zusammen]').forEach(k => {
            if (k.dataset.gebunden) return;
            k.dataset.gebunden = '1';
            k.addEventListener('click', () => ZusammenUI.oeffnen());
        });
    };
    knoepfeBinden();
    document.addEventListener('settings-template-ready', knoepfeBinden);

    // Kern-Befehl (Orbit)
    const befehl = () => {
        if (!window.Orbit?._befehle || Orbit._zusammenBefehl) return;
        Orbit._zusammenBefehl = true;
        const alt = Orbit._befehle;
        Orbit._befehle = function () {
            return [...alt.call(this), {
                titel: 'Zusammen gestalten', unter: 'Mit anderen Geräten live am Aussehen arbeiten',
                icon: '/Res/Bild/Icon/EInstellungen/description_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
                worte: 'zusammen gestalten raum code freunde live gemeinsam qr verbinden handy collab together', los: () => ZusammenUI.oeffnen()
            }];
        };
    };
    befehl();
})();
