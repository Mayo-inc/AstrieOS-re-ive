/* Rückblick – dein AstrieOS-Jahr (oder -Monat): Hörzeit, wann du hörst, Top 5, Kiai-Times, Beatmaps und Erfolge.
 * Als Übersicht im Fenster und als Story (Handy: startet direkt als Story).
 *
 * Die Zahlen sammelt UserStatus (JavaScript/Apps/Erfolgen.js, `rbMonate` / `rbTitel`) pro Kalendermonat –
 * alles bleibt im Browser. Teilen erzeugt ein Bild (1080 × 1920) der aktuellen Story-Seite.
 * Vorlage fürs Aussehen: App-Mockup „Idee 1 – Rückblick“. Aussehen: ui/Ui_css/Rueckblick.css. */
(() => {
    // Monats- und Tagesnamen in der Sprache von AstrieOS (Deutsch: Januar …, Mo …)
    const LOCALE = window.Sprache?.locale || 'de-DE';
    const namen = (anzahl, datum, optionen) => Array.from({ length: anzahl }, (_, i) => new Intl.DateTimeFormat(LOCALE, optionen).format(datum(i)));
    const MONATE = namen(12, i => new Date(2024, i, 1), { month: 'long' });
    const TAGE = namen(7, i => new Date(2024, 0, 1 + i), { weekday: 'short' }).map(t => t.replace(/\.$/, ''));   // 1. Jan. 2024 = Montag
    const TAGE_LANG = namen(7, i => new Date(2024, 0, 1 + i), { weekday: 'long' });
    // Ganze Sätze übersetzen (Sprache.t), auch wenn AstrieOS gerade Deutsch spricht: dann nur {1} … einsetzen
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const punkt = satz => `${satz}${['ja', 'zh'].includes(window.Sprache?.code) ? '。' : '.'}`;
    const TAGE_ADVERB = ['montags', 'dienstags', 'mittwochs', 'donnerstags', 'freitags', 'samstags', 'sonntags'];
    const STILE = {
        wellen: 'Wellen', gerade: 'Geradeaus', 'gerade-wellen': 'Geradeaus mit Wellen', feuerwerk: 'Feuerwerk',
        'gerade-drehen': 'Drehende Säule', wand: 'Wand-Explosion', takt: 'Taktsalven', spirale: 'Spirale', regen: 'Sternschnuppen'
    };
    const COVER = [
        ['#ff8fc0', '#7b4bc4'], ['#7ad7e8', '#2f6fe0'], ['#ffd479', '#e0782f'], ['#6fe0b0', '#2fa57a'], ['#e0a0ff', '#5d3fc4']
    ];
    const STORY_DAUER = 7000;
    const STD = 3_600_000;

    const zahl = n => Math.round(n || 0).toLocaleString((window.Sprache?.locale || 'de-DE'));
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const hash = text => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    const ruhig = () => Boolean(window.Animationen?.ruhig?.() ?? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    /** 48 Std. 12 Min. · 12 Min. */
    function dauerLang(ms) {
        const min = Math.floor((ms || 0) / 60_000);
        if (min < 60) return T('{1} Min.', min);
        return T('{1} Std. {2} Min.', zahl(Math.floor(min / 60)), min % 60);
    }
    /** 9:48 Std. · 42 Min. */
    function dauerKurz(ms) {
        const min = Math.floor((ms || 0) / 60_000);
        if (min < 1) return T('< 1 Min.');
        if (min < 60) return T('{1} Min.', min);
        return T('{1}:{2} Std.', Math.floor(min / 60), String(min % 60).padStart(2, '0'));
    }

    // ------------------------------------------------------------------ Auswertung

    const Auswertung = {
        /** Zeitraum: { modus: 'jahr'|'monat', jahr, monat (0–11) } */
        schluessel(z) {
            return z.modus === 'jahr' ? `${z.jahr}-` : `${z.jahr}-${String(z.monat + 1).padStart(2, '0')}`;
        },

        vorher(z) {
            if (z.modus === 'jahr') return { ...z, jahr: z.jahr - 1 };
            return z.monat === 0 ? { ...z, jahr: z.jahr - 1, monat: 11 } : { ...z, monat: z.monat - 1 };
        },

        nachher(z) {
            if (z.modus === 'jahr') return { ...z, jahr: z.jahr + 1 };
            return z.monat === 11 ? { ...z, jahr: z.jahr + 1, monat: 0 } : { ...z, monat: z.monat + 1 };
        },

        grenzen(z) {
            const von = z.modus === 'jahr' ? new Date(z.jahr, 0, 1) : new Date(z.jahr, z.monat, 1);
            const bis = z.modus === 'jahr' ? new Date(z.jahr + 1, 0, 1) : new Date(z.jahr, z.monat + 1, 1);
            return [von.getTime(), bis.getTime()];
        },

        name(z) {
            return z.modus === 'jahr' ? String(z.jahr) : `${MONATE[z.monat]}${z.jahr !== new Date().getFullYear() ? ` ${z.jahr}` : ''}`;
        },

        /** Alle Monate des Zeitraums zusammenzählen. */
        rechnen(snap, z) {
            const praefix = this.schluessel(z);
            const monate = Object.entries(snap.rbMonate || {}).filter(([key]) => key.startsWith(praefix)).map(([, monat]) => monat);
            const r = { ms: 0, tage: Array(7).fill(0), stunden: Array(24).fill(0), titel: {}, maps: {}, kiai: 0, sterne: 0, stile: {}, kiaiLang: null };
            monate.forEach(m => {
                r.ms += m.ms;
                m.tage.forEach((ms, i) => { r.tage[i] += ms; });
                m.stunden.forEach((ms, i) => { r.stunden[i] += ms; });
                Object.entries(m.titel).forEach(([key, t]) => {
                    const ziel = r.titel[key] || (r.titel[key] = { ms: 0, n: 0 });
                    ziel.ms += t.ms;
                    ziel.n += t.n;
                });
                Object.entries(m.maps).forEach(([key, sb]) => { r.maps[key] = r.maps[key] || sb; });
                r.kiai += m.kiai;
                r.sterne += m.sterne;
                Object.entries(m.stile).forEach(([stil, n]) => { r.stile[stil] = (r.stile[stil] || 0) + n; });
                if (m.kiaiLang && (!r.kiaiLang || m.kiaiLang.ms > r.kiaiLang.ms)) r.kiaiLang = m.kiaiLang;
            });
            const meta = snap.rbTitel || {};
            r.top = Object.entries(r.titel)
                .filter(([, t]) => t.ms >= 1000 || t.n > 0)
                .sort((a, b) => b[1].ms - a[1].ms || b[1].n - a[1].n)
                .slice(0, 5)
                .map(([key, t]) => ({ key, ...t, meta: meta[key] || { t: key, a: '', typ: 'audio' } }));
            r.mapsAnzahl = Object.keys(r.maps).length;
            r.mitStoryboard = Object.values(r.maps).filter(Boolean).length;
            const lieblingsTag = r.tage.indexOf(Math.max(...r.tage));
            r.lieblingsTag = r.ms ? lieblingsTag : -1;
            r.lieblingsStunde = r.ms ? r.stunden.indexOf(Math.max(...r.stunden)) : -1;
            const stil = Object.entries(r.stile).sort((a, b) => b[1] - a[1])[0];
            r.lieblingsStil = stil ? STILE[stil[0]] || stil[0] : '';
            r.erfolge = this.erfolge(snap, z);
            return r;
        },

        erfolge(snap, z) {
            const [von, bis] = this.grenzen(z);
            const defs = window.UserStatus?.achievementDefinitions || [];
            const freigeschaltet = defs
                .map(def => ({ def, zeit: Number(snap.achievements?.[def.id]) }))
                .filter(e => Number.isFinite(e.zeit) && e.zeit >= von && e.zeit < bis)
                .sort((a, b) => b.zeit - a.zeit);
            // „Fast geschafft“: der offene Erfolg mit dem meisten Fortschritt
            let naechster = null;
            defs.filter(def => !snap.achievements?.[def.id]).forEach(def => {
                try {
                    const p = def.progress(snap);
                    const anteil = p.target ? Math.min(1, p.current / p.target) : 0;
                    if (anteil > 0 && anteil < 1 && (!naechster || anteil > naechster.anteil)) naechster = { def, anteil };
                } catch { /* Fortschritt ist optional */ }
            });
            return { neu: freigeschaltet.length, zuletzt: freigeschaltet[0] || null, naechster, gesamt: snap.unlockedCount || 0, von: snap.totalCount || defs.length };
        },

        /** Frühester Monat mit Daten (für den ‹-Pfeil). */
        fruehester(snap) {
            const keys = Object.keys(snap.rbMonate || {}).filter(key => snap.rbMonate[key].ms > 0 || snap.rbMonate[key].kiai > 0).sort();
            if (!keys.length) return null;
            const [jahr, monat] = keys[0].split('-').map(Number);
            return { jahr, monat: monat - 1 };
        }
    };

    // ------------------------------------------------------------------ Texte

    const Text = {
        hoerzeit(r, vorher, z) {
            if (!r.ms) return 'Starte Musik im Mediaplayer – ab jetzt zählt der Rückblick mit.';
            const tage = Math.floor(r.ms / 86_400_000);
            let satz;
            if (tage >= 2) satz = T('Das sind {1} ganze Tage Musik', zahl(tage));
            else if (tage === 1) satz = T('Das ist ein ganzer Tag Musik');
            else if (r.ms >= 45 * 60_000) {
                const alben = Math.round(r.ms / (45 * 60_000));
                satz = alben === 1 ? T('Das ist ungefähr ein ganzes Album') : T('Das sind ungefähr {1} Alben am Stück', zahl(alben));
            } else {
                const lieder = Math.max(1, Math.round(r.ms / 210_000));
                satz = lieder === 1 ? T('Das ist ungefähr ein Lied') : T('Das sind ungefähr {1} Lieder', zahl(lieder));
            }
            if (vorher?.ms >= 60_000) {
                const prozent = Math.round((r.ms - vorher.ms) / vorher.ms * 100);
                const jahr = z.modus === 'jahr';
                const wann = jahr ? `${z.jahr - 1}` : MONATE[Auswertung.vorher(z).monat];
                if (prozent > 0) return T(jahr ? '{1} – {2} % mehr als {3}.' : '{1} – {2} % mehr als im {3}.', satz, zahl(prozent), wann);
                if (prozent < 0) return T(jahr ? '{1} – {2} % weniger als {3}.' : '{1} – {2} % weniger als im {3}.', satz, zahl(-prozent), wann);
                return T(jahr ? '{1} – genauso viel wie {2}.' : '{1} – genauso viel wie im {2}.', satz, wann);
            }
            return punkt(satz);
        },

        wann(r) {
            if (r.lieblingsTag < 0) return 'Noch keine Hörzeit in diesem Zeitraum';
            return `Am liebsten ${TAGE_ADVERB[r.lieblingsTag]} – meistens nach ${r.lieblingsStunde} Uhr`;
        },

        quelle(eintrag) {
            const m = eintrag.meta;
            const wie = `${zahl(eintrag.n)}×`;
            if (m.typ === 'osu') return m.m ? `Mapper: ${m.m} · ${wie}` : `osu! · ${wie}`;
            return m.a ? `${m.a} · ${wie}` : `Lokale Datei · ${wie}`;
        },

        kiai(r) {
            return r.kiai ? `${zahl(r.sterne)} Sterne aufgestiegen` : 'Noch keine – spiel eine osu!-Beatmap';
        },

        maps(r) {
            if (!r.mapsAnzahl) return 'Noch keine Beatmap gehört';
            return r.mitStoryboard ? `davon ${zahl(r.mitStoryboard)} mit Storyboard` : 'noch keine mit Storyboard';
        },

        datum(zeit) {
            const d = new Date(zeit);
            return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long' }).format(d);
        }
    };

    // ------------------------------------------------------------------ App

    const Rueckblick = {
        mount(root, signal) {
            const app = root.querySelector('.Rb');
            if (!app) return undefined;
            const jetzt = new Date();
            const ansicht = {
                app,
                z: { modus: 'jahr', jahr: jetzt.getFullYear(), monat: jetzt.getMonth() },
                zuletzt: 0,
                story: null
            };
            const q = name => app.querySelector(`[data-rb="${name}"]`);
            ansicht.q = q;

            app.querySelectorAll('[data-rb-modus]').forEach(knopf => knopf.addEventListener('click', () => {
                const heute = new Date();
                ansicht.z = { modus: knopf.dataset.rbModus, jahr: heute.getFullYear(), monat: heute.getMonth() };
                window.Sound?.play?.('default-select');
                this.zeichnen(ansicht, true);
            }, { signal }));
            app.querySelectorAll('[data-rb-schritt]').forEach(knopf => knopf.addEventListener('click', () => {
                ansicht.z = Number(knopf.dataset.rbSchritt) < 0 ? Auswertung.vorher(ansicht.z) : Auswertung.nachher(ansicht.z);
                this.zeichnen(ansicht, true);
            }, { signal }));
            app.querySelector('[data-rb-story]')?.addEventListener('click', () => this.storyAuf(ansicht), { signal });

            // Live mitzählen, aber höchstens alle 5 s neu zeichnen (UserStatus meldet jede Sekunde)
            const abmelden = window.UserStatus?.subscribe?.(() => {
                if (Date.now() - ansicht.zuletzt > 5000 && !ansicht.story) this.zeichnen(ansicht);
            });
            this.zeichnen(ansicht, true);
            // Am Handy gleich als Story (wie im Mockup), ✕ führt zur Übersicht
            if (window.Touch?.aktiv) this.storyAuf(ansicht);
            return () => {
                abmelden?.();
                this.storyZu(ansicht, true);
            };
        },

        _snap() {
            return window.UserStatus?.snapshot?.() || { rbMonate: {}, rbTitel: {}, achievements: {} };
        },

        zeichnen(ansicht, neu = false) {
            ansicht.zuletzt = Date.now();
            const { q, app, z } = ansicht;
            const snap = this._snap();
            const r = Auswertung.rechnen(snap, z);
            const vorher = Auswertung.rechnen(snap, Auswertung.vorher(z));
            ansicht.r = r;

            app.querySelectorAll('[data-rb-modus]').forEach(knopf => {
                const an = knopf.dataset.rbModus === z.modus;
                knopf.classList.toggle('an', an);
                knopf.setAttribute('aria-pressed', String(an));
            });
            const heute = new Date();
            const naechster = Auswertung.nachher(z);
            const frueh = Auswertung.fruehester(snap);
            const zurueck = Auswertung.vorher(z);
            app.querySelector('[data-rb-schritt="1"]').disabled = naechster.jahr > heute.getFullYear()
                || (z.modus === 'monat' && naechster.jahr === heute.getFullYear() && naechster.monat > heute.getMonth());
            app.querySelector('[data-rb-schritt="-1"]').disabled = !frueh || zurueck.jahr < frueh.jahr
                || (z.modus === 'monat' && zurueck.jahr === frueh.jahr && zurueck.monat < frueh.monat);

            q('hoer-label').textContent = z.modus === 'jahr' ? `Deine Hörzeit ${z.jahr}` : `Deine Hörzeit im ${Auswertung.name(z)}`;
            q('hoerzeit').textContent = dauerLang(r.ms);
            q('hoer-text').textContent = Text.hoerzeit(r, vorher, z);
            q('kiai').textContent = zahl(r.kiai);
            q('kiai-text').textContent = Text.kiai(r);
            q('maps').textContent = zahl(r.mapsAnzahl);
            q('maps-text').textContent = Text.maps(r);
            q('wann-text').textContent = Text.wann(r);
            this._saeulen(q('saeulen'), r, neu);
            this._top(q('top'), r);
            this._erfolge(q, r, z);
            app.querySelector('[data-rb-story]').disabled = false;
        },

        _saeulen(box, r, neu) {
            const max = Math.max(...r.tage);
            if (neu || box.children.length !== 7) {
                box.replaceChildren(...TAGE.map(tag => {
                    const s = el('div', 'Rb-saeule');
                    const platz = el('span', 'Rb-saeule-platz');
                    platz.append(el('i'));
                    s.append(platz, el('span', null, tag));
                    return s;
                }));
            }
            const hoehen = r.tage.map(ms => (max ? Math.max(4, Math.round(ms / max * 100)) : 6));
            [...box.children].forEach((s, i) => {
                s.classList.toggle('top', max > 0 && r.tage[i] === max);
                s.classList.toggle('leer', !r.tage[i]);
                s.title = `${TAGE_LANG[i]}: ${dauerLang(r.tage[i])}`;
                const balken = s.querySelector('i');
                if (neu && !ruhig()) {
                    balken.style.height = '0%';
                    requestAnimationFrame(() => requestAnimationFrame(() => { balken.style.height = `${hoehen[i]}%`; }));
                } else balken.style.height = `${hoehen[i]}%`;
            });
        },

        _cover(knoten, eintrag) {
            const farben = COVER[hash(eintrag.key) % COVER.length];
            knoten.style.backgroundImage = `linear-gradient(135deg, ${farben[0]}, ${farben[1]})`;
            // Echtes Cover, wenn der Mediaplayer den Titel geladen hat
            const mp = window.Mediaplayer;
            const track = eintrag.meta.id && mp?.tracks?.find?.(t => t.id === eintrag.meta.id);
            if (!track) return;
            const files = track.files || [];
            const gewollt = (track.beatmap?.backgroundFilename || '').split('/').pop().toLowerCase();
            const bild = (gewollt && files.find(f => f.name.toLowerCase().split('/').pop() === gewollt))
                || files.find(f => /\.(png|jpe?g|webp|gif)$/i.test(f.name));
            if (bild && typeof mp.assetUrl === 'function') knoten.style.backgroundImage = `url("${mp.assetUrl(track, bild)}")`;
        },

        _top(box, r) {
            if (!r.top.length) {
                box.replaceChildren(el('p', 'Rb-leer', 'Hier stehen bald deine meistgehörten Titel – mit Zeit und wie oft sie liefen.'));
                return;
            }
            box.replaceChildren(...r.top.map((eintrag, i) => {
                const spielbar = Boolean(eintrag.meta.id);
                const zeile = el(spielbar ? 'button' : 'div', 'Rb-zeile');
                if (spielbar) {
                    zeile.type = 'button';
                    zeile.title = `„${eintrag.meta.t}“ abspielen`;
                    zeile.addEventListener('click', () => this.abspielen(eintrag.meta));
                }
                const cover = el('i', 'Rb-cover');
                this._cover(cover, eintrag);
                const text = el('div', 'Rb-zeile-text');
                text.append(el('b', null, eintrag.meta.t || eintrag.key), el('span', null, Text.quelle(eintrag)));
                zeile.append(el('em', null, String(i + 1)), cover, text, el('span', 'Rb-min', dauerKurz(eintrag.ms)));
                return zeile;
            }));
        },

        _erfolge(q, r, z) {
            const e = r.erfolge;
            const zeile = q('erfolge');
            const unter = q('erfolge-text');
            const wann = z.modus === 'jahr' ? `${z.jahr}` : `im ${Auswertung.name(z)}`;
            if (e.neu) {
                const fett = el('b', null, e.neu === 1 ? '1 neuer Erfolg' : `${zahl(e.neu)} neue Erfolge`);
                zeile.replaceChildren(fett, ` – zuletzt „${e.zuletzt.def.title}“ am ${Text.datum(e.zuletzt.zeit)}`);
            } else {
                zeile.replaceChildren(el('b', null, 'Noch kein neuer Erfolg'), ` ${wann}`);
            }
            unter.textContent = e.naechster
                ? `Fast geschafft: „${e.naechster.def.title}“ · ${Math.round(e.naechster.anteil * 100)} %`
                : `${zahl(e.gesamt)} von ${zahl(e.von)} Erfolgen insgesamt`;
        },

        async abspielen(meta) {
            try {
                await window.openMusikplayerPanel?.();
                const mp = window.Mediaplayer;
                for (let i = 0; i < 30 && !mp?.tracks?.length; i++) await new Promise(fertig => setTimeout(fertig, 100));
                const index = mp?.tracks?.findIndex(t => t.id === meta.id) ?? -1;
                if (index >= 0) mp.select(index, true);
                else window.Benachrichtigungen?.zeigen?.({ titel: 'Rückblick', text: `„${meta.t}“ ist nicht mehr in deiner Bibliothek.`, dauer: 4000 });
            } catch (fehler) {
                console.error('[Rückblick] Titel startet nicht:', fehler);
            }
        },

        // ------------------------------------------------------------------ Story

        _seiten(ansicht) {
            const { r, z } = ansicht;
            const name = Auswertung.name(z);
            const seiten = [];
            const vorher = Auswertung.rechnen(this._snap(), Auswertung.vorher(z));
            seiten.push({
                ton: 'ende', label: 'Rückblick', gross: z.modus === 'jahr' ? String(z.jahr) : MONATE[z.monat],
                satz: z.modus === 'jahr' ? 'Dein Jahr auf AstrieOS.' : 'Dein Monat auf AstrieOS.',
                extra: 'Tippe rechts für weiter, links für zurück. Gedrückt halten = anhalten.'
            });
            seiten.push({
                ton: 'hoeren', label: 'Hörzeit', gross: r.ms >= STD ? T('{1} Std.', zahl(Math.floor(r.ms / STD))) : dauerLang(r.ms),
                satz: r.ms ? 'hast du Musik gehört.' : 'Musik – da ist noch Luft nach oben.',
                extra: Text.hoerzeit(r, vorher, z)
            });
            if (r.ms) {
                seiten.push({
                    ton: 'wann', label: 'Wann du hörst', gross: TAGE_LANG[r.lieblingsTag], groesse: 'klein',
                    satz: `ist dein Musiktag – meistens nach ${r.lieblingsStunde} Uhr.`,
                    extra: `${dauerLang(r.tage[r.lieblingsTag])} nur ${TAGE_ADVERB[r.lieblingsTag]}.`
                });
            }
            if (r.top.length) {
                const erster = r.top[0];
                seiten.push({
                    ton: 'top', label: 'Dein Lieblingstitel', gross: erster.meta.t, groesse: 'klein',
                    satz: punkt(T('lief {1}× – insgesamt {2}', zahl(erster.n), dauerKurz(erster.ms)).replace(/[.。]$/, '')),
                    liste: r.top.slice(1).map(e => e.meta.t)
                });
            }
            if (r.kiai) {
                const lang = r.kiaiLang ? r.top.find(e => e.key === r.kiaiLang.key)?.meta.t || this._snap().rbTitel?.[r.kiaiLang.key]?.t || r.kiaiLang.key : '';
                const teile = [];
                if (lang) teile.push(['Deine längste Kiai: ', ['b', `„${lang}“`], ` – ${zahl(Math.round(r.kiaiLang.ms / 1000))} Sekunden Sternenregen.`]);
                if (r.lieblingsStil) teile.push([`Lieblingsstil: ${r.lieblingsStil}`]);
                seiten.push({
                    ton: 'kiai', label: 'Kiai-Time', gross: zahl(r.kiai),
                    satz: 'Mal hat es bei dir so richtig geknallt.',
                    extraTeile: teile.length ? teile : [[`${zahl(r.sterne)} Sterne sind aufgestiegen.`]]
                });
            }
            if (r.mapsAnzahl) {
                seiten.push({
                    ton: 'maps', label: 'Beatmaps', gross: zahl(r.mapsAnzahl),
                    satz: r.mapsAnzahl === 1 ? 'Beatmap hast du gehört.' : 'verschiedene Beatmaps hast du gehört.',
                    extra: r.mitStoryboard ? `${zahl(r.mitStoryboard)} davon mit Storyboard – und ${zahl(r.sterne)} Kiai-Sterne.` : `${zahl(r.sterne)} Kiai-Sterne sind dabei aufgestiegen.`
                });
            }
            const e = r.erfolge;
            seiten.push({
                ton: 'erfolge', label: 'Erfolge', gross: zahl(e.neu),
                satz: e.neu === 1 ? 'neuer Erfolg freigeschaltet.' : 'neue Erfolge freigeschaltet.',
                extra: e.zuletzt ? `Zuletzt „${e.zuletzt.def.title}“ am ${Text.datum(e.zuletzt.zeit)}.` : (e.naechster ? `Fast geschafft: „${e.naechster.def.title}“.` : `${zahl(e.gesamt)} von ${zahl(e.von)} insgesamt.`)
            });
            seiten.push({
                ton: 'ende', label: name, gross: 'Danke!', groesse: 'mittel',
                satz: z.modus === 'jahr' ? `Bis zum Rückblick ${z.jahr + 1}.` : 'Bis zum nächsten Monat.',
                extra: 'Mit „Teilen“ wird jede Seite zum Bild.',
                ende: true
            });
            return seiten;
        },

        storyAuf(ansicht) {
            if (ansicht.story) return;
            if (!ansicht.r) this.zeichnen(ansicht);
            const box = ansicht.q('story');
            const handy = el('div', 'Rb-handy');
            handy.tabIndex = -1;
            handy.setAttribute('role', 'dialog');
            handy.setAttribute('aria-label', 'Rückblick als Story');
            const st = el('div', 'Rb-st');
            const segmente = el('div', 'Rb-segmente');
            const wer = el('div', 'Rb-wer');
            const bild = el('i');
            const konto = window.Nutzerspeicher?.getAktivesKonto?.();
            if (konto?.profilbildUrl) bild.style.backgroundImage = `url("${String(konto.profilbildUrl).replace(/"/g, '%22')}")`;
            const z = ansicht.z;
            wer.append(bild, el('span', null, `Dein Rückblick · ${Auswertung.name(z)}`));
            const zu = el('button', 'Rb-zu', '✕');
            zu.type = 'button';
            zu.setAttribute('aria-label', 'Story schließen');
            const sterne = el('div');
            [[14, 17, 22], [80, 13, 30], [62, 21, 14], [84, 80, 16], [12, 78, 12]].forEach(([x, y, g]) => {
                const s = el('span', 'Rb-stern');
                Object.assign(s.style, { left: `${x}%`, top: `${y}%`, fontSize: `${g}px`, animationDelay: `${(x * 37 % 30) / 10}s` });
                sterne.append(s);
            });
            const mitte = el('div', 'Rb-mitte');
            mitte.setAttribute('aria-live', 'polite');
            const unten = el('div', 'Rb-unten');
            const teilen = el('button', 'Rb-st-knopf', 'Teilen');
            const weiter = el('button', 'Rb-st-knopf an', 'Weiter ›');
            teilen.type = weiter.type = 'button';
            unten.append(teilen, weiter);
            st.append(sterne, mitte);
            handy.append(st, segmente, wer, zu, unten);
            box.replaceChildren(handy);
            box.hidden = false;

            const story = { box, handy, st, segmente, mitte, weiter, seiten: this._seiten(ansicht), index: 0, ab: new AbortController() };
            ansicht.story = story;
            const signal = story.ab.signal;
            story.segmente.replaceChildren(...story.seiten.map(() => el('i')));
            story.segmente.addEventListener('animationend', () => this._blaettern(ansicht, 1), { signal });

            zu.addEventListener('click', () => this.storyZu(ansicht), { signal });
            weiter.addEventListener('click', () => (story.seiten[story.index].ende ? this.storyZu(ansicht) : this._blaettern(ansicht, 1)), { signal });
            teilen.addEventListener('click', () => this.teilen(ansicht), { signal });
            box.addEventListener('click', event => { if (event.target === box) this.storyZu(ansicht); }, { signal });
            // Tippen links/rechts = blättern, halten = anhalten
            let druck = null;
            st.addEventListener('pointerdown', event => {
                druck = { zeit: Date.now(), x: event.clientX };
                handy.classList.add('pause');
            }, { signal });
            const los = event => {
                handy.classList.remove('pause');
                if (!druck || event.type !== 'pointerup') { druck = null; return; }
                const kurz = Date.now() - druck.zeit < 300;
                druck = null;
                if (!kurz) return;
                const rect = handy.getBoundingClientRect();
                this._blaettern(ansicht, event.clientX - rect.left < rect.width / 3 ? -1 : 1);
            };
            ['pointerup', 'pointercancel', 'pointerleave'].forEach(typ => st.addEventListener(typ, los, { signal }));
            handy.addEventListener('keydown', event => {
                if (event.key === 'ArrowRight' || event.key === ' ') this._blaettern(ansicht, 1);
                else if (event.key === 'ArrowLeft') this._blaettern(ansicht, -1);
                else if (event.key === 'Escape') this.storyZu(ansicht);
                else return;
                event.preventDefault();
                event.stopPropagation();
            }, { signal });
            window.Sound?.play?.('menu-open');
            this._seite(ansicht);
            handy.focus({ preventScroll: true });
        },

        storyZu(ansicht, still = false) {
            const story = ansicht.story;
            if (!story) return;
            story.ab.abort();
            story.box.hidden = true;
            story.box.replaceChildren();
            ansicht.story = null;
            if (!still) {
                window.Sound?.play?.('menu-close');
                this.zeichnen(ansicht);
            }
        },

        _blaettern(ansicht, richtung) {
            const story = ansicht.story;
            if (!story) return;
            const ziel = story.index + richtung;
            if (ziel < 0) { this._seite(ansicht); return; }
            if (ziel >= story.seiten.length) {
                // Letzte Seite bleibt stehen (Segment voll), bis „Fertig“ oder ✕
                story.segmente.children[story.index]?.classList.replace('jetzt', 'voll');
                return;
            }
            story.index = ziel;
            this._seite(ansicht);
        },

        _seite(ansicht) {
            const story = ansicht.story;
            const seite = story.seiten[story.index];
            [...story.segmente.children].forEach((seg, i) => {
                seg.className = i < story.index ? 'voll' : '';
                // Neustart der Animation erzwingen
                if (i === story.index) { void seg.offsetWidth; seg.className = 'jetzt'; }
            });
            story.segmente.style.setProperty('--rb-dauer', `${STORY_DAUER}ms`);
            story.st.className = `Rb-st ton-${seite.ton}`;
            if (!ruhig()) { void story.st.offsetWidth; story.st.classList.add('neu'); }

            const gross = el('b', seite.groesse || (seite.gross.length > 9 ? 'klein' : seite.gross.length > 5 ? 'mittel' : null), seite.gross);
            const teile = [el('small', null, seite.label), gross, el('p', null, seite.satz)];
            if (seite.liste?.length) {
                const ol = el('ol');
                ol.start = 2;
                ol.style.counterReset = 'rb 1';
                ol.append(...seite.liste.map(titel => el('li', null, titel)));
                teile.push(ol);
            } else if (seite.extraTeile) {
                const span = el('span');
                seite.extraTeile.forEach((zeile, i) => {
                    if (i) span.append(el('br'));
                    zeile.forEach(stueck => span.append(Array.isArray(stueck) ? el(stueck[0], null, stueck[1]) : stueck));
                });
                teile.push(span);
            } else if (seite.extra) teile.push(el('span', null, seite.extra));
            story.mitte.replaceChildren(...teile);
            story.weiter.textContent = seite.ende ? 'Fertig' : 'Weiter ›';
        },

        // ------------------------------------------------------------------ Teilen (Bild der aktuellen Seite)

        async teilen(ansicht) {
            const story = ansicht.story;
            if (!story) return;
            story.handy.classList.add('pause');
            const seite = story.seiten[story.index];
            try {
                const blob = await this._bild(seite, ansicht);
                const datei = new File([blob], `AstrieOS-Rueckblick-${Auswertung.name(ansicht.z).replace(/\s+/g, '-')}.png`, { type: 'image/png' });
                if (navigator.canShare?.({ files: [datei] })) {
                    await navigator.share({ files: [datei], title: 'Mein AstrieOS-Rückblick' });
                } else {
                    const url = URL.createObjectURL(blob);
                    const a = el('a');
                    a.href = url;
                    a.download = datei.name;
                    document.body.append(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 5000);
                    window.Benachrichtigungen?.zeigen?.({ titel: 'Rückblick', text: 'Das Bild wurde heruntergeladen.', dauer: 4000 });
                }
            } catch (fehler) {
                if (fehler?.name !== 'AbortError') console.error('[Rückblick] Teilen ging nicht:', fehler);
            } finally {
                story.handy?.classList.remove('pause');
            }
        },

        async _bild(seite, ansicht) {
            await document.fonts?.ready;
            const B = 1080, H = 1920;
            const canvas = el('canvas');
            canvas.width = B;
            canvas.height = H;
            const c = canvas.getContext('2d');
            const stil = getComputedStyle(ansicht.story.st);
            const oben = stil.getPropertyValue('--rb-st-oben').trim() || '#3a1d63';
            const licht = stil.getPropertyValue('--rb-st-licht').trim() || '#ff8fc066';
            let g = c.createLinearGradient(0, 0, B * 0.6, H);
            g.addColorStop(0, oben);
            g.addColorStop(0.7, '#120a1d');
            g.addColorStop(1, '#120a1d');
            c.fillStyle = g;
            c.fillRect(0, 0, B, H);
            g = c.createRadialGradient(B / 2, H * 0.3, 0, B / 2, H * 0.3, B * 0.9);
            g.addColorStop(0, licht);
            g.addColorStop(1, 'transparent');
            c.fillStyle = g;
            c.fillRect(0, 0, B, H);
            const stern = (x, y, r) => {
                c.save();
                c.fillStyle = '#ffe9a8';
                c.shadowColor = '#ffd479';
                c.shadowBlur = r;
                c.beginPath();
                [[0, -1], [0.22, -0.22], [1, 0], [0.22, 0.22], [0, 1], [-0.22, 0.22], [-1, 0], [-0.22, -0.22]]
                    .forEach(([dx, dy], i) => c[i ? 'lineTo' : 'moveTo'](x + dx * r, y + dy * r));
                c.fill();
                c.restore();
            };
            [[0.14, 0.17, 34], [0.8, 0.13, 46], [0.62, 0.21, 22], [0.84, 0.8, 24], [0.12, 0.78, 18]].forEach(([x, y, r]) => stern(x * B, y * H, r));

            const schrift = (gewicht, groesse) => `${gewicht} ${groesse}px Google-sans, "Google Sans", system-ui, sans-serif`;
            const umbrechen = (text, breite) => {
                const zeilen = [];
                let zeile = '';
                String(text).split(/\s+/).forEach(wort => {
                    const probe = zeile ? `${zeile} ${wort}` : wort;
                    if (c.measureText(probe).width > breite && zeile) { zeilen.push(zeile); zeile = wort; } else zeile = probe;
                });
                if (zeile) zeilen.push(zeile);
                return zeilen;
            };
            const links = 90, breite = B - 180;
            let y = H * 0.3;
            c.fillStyle = '#ffd479';
            c.font = schrift(700, 40);
            c.letterSpacing = '5px';
            c.fillText(seite.label.toUpperCase(), links, y);
            c.letterSpacing = '0px';
            const groesse = { klein: 120, mittel: 190 }[seite.groesse || (seite.gross.length > 9 ? 'klein' : seite.gross.length > 5 ? 'mittel' : '')] || 270;
            c.fillStyle = '#fff';
            c.font = schrift(700, groesse);
            y += 40;
            umbrechen(seite.gross, breite).slice(0, 3).forEach(zeile => { y += groesse * 0.98; c.fillText(zeile, links, y); });
            c.font = schrift(400, 64);
            y += 40;
            umbrechen(seite.satz, breite).forEach(zeile => { y += 82; c.fillText(zeile, links, y); });
            const extra = seite.liste?.length ? seite.liste.map((t, i) => `${i + 2}  ${t}`).join('\n')
                : seite.extraTeile ? seite.extraTeile.map(z => z.map(s => (Array.isArray(s) ? s[1] : s)).join('')).join('\n')
                    : (seite.ende ? '' : seite.extra || '');
            if (extra) {
                c.fillStyle = '#ffffffaa';
                c.font = schrift(400, 44);
                y += 30;
                extra.split('\n').forEach(absatz => umbrechen(absatz, breite).forEach(zeile => { y += 64; c.fillText(zeile, links, y); }));
            }
            // Fuß: Logo-Stern + Name
            c.fillStyle = '#ffffffcc';
            c.font = schrift(600, 40);
            stern(links + 18, H - 128, 20);
            c.fillText(`AstrieOS · Rückblick ${Auswertung.name(ansicht.z)}`, links + 56, H - 114);
            return new Promise((fertig, fehler) => canvas.toBlob(blob => (blob ? fertig(blob) : fehler(new Error('Bild leer'))), 'image/png'));
        }
    };

    window.Rueckblick = Rueckblick;
    window.RueckblickAuswertung = Auswertung;
})();
