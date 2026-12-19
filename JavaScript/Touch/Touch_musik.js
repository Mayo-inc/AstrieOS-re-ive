/* Touch – der große Player am Handy, für alle vier Designs.
 * Das Panel des Mediaplayers (ui/mediaplayer.html) bringt Cover, Titel, Zeit und Knöpfe schon mit, jedes Design zieht es anders an.
 * Hier kommt dazu, was die Musik-App kann: Herz, Wiederholen, Lyrics, „Als Nächstes“, Einschlafen/Tempo und der Farbverlauf aus dem Cover.
 * Die Bibliothek ist das Fenster „musik“ (Apps/Musik.js), der Player liegt darüber. */
(() => {
    const ICON = n => `/Res/Bild/Icon/Mediaplayer/${n}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const touch = () => document.documentElement.classList.contains('touch');
    const panel = () => document.querySelector('.Mediaplayer-placeholder');

    const TouchMusik = {
        _bauen() {
            const P = panel(), { T, el, knopf, zeichen, textfeld, reglerBlatt } = window.Musik.teile;
            if (!P || this.teile) return Boolean(P);
            const X = window.MusikExtras, t = this.teile = {};
            P.classList.add('Mh');
            window.AstrieRuntime.loadStyle('/ui/Ui_css/Musik.css');

            t.herz = knopf('Mu-rund Mu-herz Mh-herz', 'herz', '', () => { const x = this._lied(); if (x) { X.herz(x.id); window.Sound?.play?.('default-select'); } });
            t.wieder = el('button', 'Mediaplayer-maincore-btn');
            t.wieder.type = 'button';
            t.wieder.dataset.mhWieder = '';
            t.wieder.append(el('img'));
            t.wieder.addEventListener('click', () => { X.wieder = (X.wieder + 1) % 3; });
            P.querySelector('.Mediaplayer-maincore-right').append(t.wieder);

            const unten = el('div', 'Mh-unten'), reiter = el('div', 'Mu-reiter'), feld = el('div', 'Mh-feld');
            const wahl = (text, name, fn) => { const k = el('button', '', text); k.type = 'button'; k.addEventListener('click', fn); t[name] = k; return k; };
            reiter.setAttribute('role', 'group');
            reiter.setAttribute('aria-label', T('Ansicht'));
            reiter.append(wahl(T('Lyrics'), 'rText', () => this._reiter(true)), wahl(T('Als Nächstes'), 'rFolge', () => this._reiter(false)));
            t.text = el('div', 'Mu-text');
            t.folge = el('div', 'Mu-folge');
            feld.append(t.text, t.folge);
            unten.append(reiter, feld);
            P.append(t.herz, unten);
            t.ansicht = textfeld(t.text, undefined, () => T('Gerade läuft nichts'));

            // Blatt von unten
            t.schleier = el('div', 'Mh-schleier');
            t.schleier.hidden = true;
            t.schleier.addEventListener('click', () => this._blatt(false));
            t.blatt = el('section', 'Mh-blatt');
            t.blatt.hidden = true;
            t.blatt.setAttribute('role', 'dialog');
            t.blatt.setAttribute('aria-label', T('Einschlafen, Überblenden und Tempo'));
            const r = {}, reihe = (name, hilfe) => { r[name] = el('div', 'Mu-reihe'); r[name].setAttribute('role', 'group'); r[name].setAttribute('aria-label', hilfe); return r[name]; };
            r.blende = el('input', 'Mu-regler');
            Object.assign(r.blende, { type: 'range', min: '0', max: '12', step: '1' });
            r.blendetext = el('span');
            const label = el('label');
            label.append(el('b', '', T('Überblenden')), r.blende, r.blendetext);
            t.blatt.append(el('b', '', T('Musik ausschalten nach')), reihe('schlafwahl', T('Musik ausschalten nach')), label, el('b', '', T('Tempo')), reihe('tempowahl', T('Tempo')));
            t.blattZeigen = reglerBlatt(n => r[n]);
            t.blatt.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); this._blatt(false); } });
            P.append(t.schleier, t.blatt);

            // Rechts in die Leiste: Bibliothek und mehr. Die Leiste setzt Touch.js beim ersten Öffnen davor.
            t.biblio = knopf('Mh-leiste', null, T('Bibliothek'), () => this.bibliothek());
            t.biblio.append(zeichen('liste', 24));
            t.mehr = knopf('Mh-leiste', 'regler', T('Einschlafen, Überblenden und Tempo'), () => this._blatt(true));

            const auffrischen = () => { if (this.offen()) this.zeigen(); };
            for (const art of ['astrie-musik', 'astrie-titel', 'astrie-musikhelfer']) window.addEventListener(art, auffrischen);
            window.addEventListener('astrie-lyrics', e => { if (!e.detail?.zeile) auffrischen(); });
            window.addEventListener('astrie-touch', () => this._blatt(false));
            for (const art of ['play', 'pause']) window.Mediaplayer.audio.addEventListener(art, auffrischen);
            // Zugeklappt braucht niemand die Ebene über den Fenstern
            new MutationObserver(() => { if (this.offen()) this.zeigen(); else { this._blatt(false); window.setTimeout(() => { if (!this.offen()) this._ebene(''); }, 260); window.Lyrics?.takt(); } }).observe(P, { attributes: true, attributeFilter: ['class'] });
            this._reiter(true);
            this._wischen(P);
            return true;
        },

        /** Nach unten wischen: Auf dem Cover, dem Titel oder der Leiste geht der Player zu, auf dem Blatt das Blatt. Er folgt dem Finger. */
        _wischen(P) {
            const t = this.teile, oben = '.Touch-appleiste, .Mediaplayer-cover, .Mediaplayer-title-wrap, .Mediaplayer-arthur', nicht = 'input, .Mediaplayer-hit-circle, .Mediaplayer-gameplay, .Mediaplayer-visualizer';
            const folgen = (teil, beiStart, weg, zurueck) => ({
                richtung: 'runter', schwelle: 110, beiStart,
                beiZug: w => { teil.style.transition = 'none'; teil.style.translate = `0 ${w}px`; },
                beiEnde: (geschafft, w) => {
                    teil.style.removeProperty('transition');
                    teil.style.removeProperty('translate');
                    const ruhig = document.documentElement.classList.contains('anim-ruhig') || matchMedia('(prefers-reduced-motion: reduce)').matches;
                    if (!geschafft) { if (ruhig) zurueck?.(); else teil.animate([{ translate: `0 ${w}px` }, { translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(.2, .9, .25, 1)' }).finished.then(() => zurueck?.(), () => {}); return; }
                    if (ruhig) { weg(); return; }
                    const a = teil.animate([{ translate: `0 ${w}px` }, { translate: '0 100%' }], { duration: 200, easing: 'cubic-bezier(.3, 0, .8, .6)', fill: 'forwards' });
                    // Erst schließen, wenn er unten ist. Seine eigene Bewegung beim Zugehen sieht dann niemand mehr.
                    a.finished.then(() => { weg(); window.setTimeout(() => a.cancel(), 260); }, () => {});
                }
            });
            // Dahinter liegt die Bibliothek oder die Startseite. Die Startseite ist sonst ausgeblendet, solange eine App offen ist.
            const startseite = an => { if (!window.Touch.offeneFenster().length) document.documentElement.classList.toggle('touch-app-offen', !an); };
            window.Touch.wischen(P, {
                ...folgen(P, () => startseite(true), () => { P.classList.remove('Open'); window.Touch.ohneAuftritt(() => window.Touch._pruefen()); }, () => { if (this.offen()) startseite(false); }),
                abbrechen: e => !this.offen() || !t.blatt.hidden || P.scrollTop > 0 || !e.target.closest(oben) || e.target.closest(nicht)
            });
            window.Touch.wischen(t.blatt, { ...folgen(t.blatt, null, () => this._blatt(false)), abbrechen: e => t.blatt.scrollTop > 0 || e.target.closest('input') });
        },
        /** Seitlich wischen: Lyrics ↔ Als Nächstes. false = dort geht es nicht weiter. */
        blaettern(richtung) {
            const text = !this.teile.text.hidden;
            if (text !== richtung > 0) return false;
            this._reiter(!text);
            return true;
        },

        /** Ebene des Players und der Kiai-Effekte darüber. Nie an <html> setzen: Dann rechnet der Browser die Gestaltung der ganzen Oberfläche neu (am Handy 60 ms). */
        _ebene(z) {
            for (const n of [panel(), ...document.querySelectorAll('.Osu-kiai-layer, .Osu-kiai-licht')]) if (n && n.style.getPropertyValue('--mh-z') !== z) { if (z) n.style.setProperty('--mh-z', z); else n.style.removeProperty('--mh-z'); }
        },
        offen() { return touch() && Boolean(panel()?.classList.contains('Open')); },
        _lied() { const mp = window.Mediaplayer; return mp?.tracks[mp.currentIndex]; },

        zeigen() {
            if (!touch() || !window.Mediaplayer?.bound || !window.Musik?.teile || !this._bauen() || !this.offen()) return;
            const { T } = window.Musik.teile, X = window.MusikExtras, P = panel(), t = this.teile, x = this._lied();
            // Über der Bibliothek, aber nur so hoch wie nötig: Mitteilungen und Popups bleiben darüber.
            const fenster = Object.values(window.WindowManager?.windows || {}).filter(w => !w.minimized && w.id !== 'lyrics').map(w => Number(w.outline.style.zIndex) || 0);
            const z = Math.max(45000, ...fenster.map(n => n + 1));
            this._ebene(String(z));
            // Die Leiste mit dem ← setzt Touch.js bei seiner nächsten Prüfung davor. Gleich anstoßen, sonst rutscht alles einmal nach unten.
            if (!P.querySelector(':scope > .Touch-appleiste')) window.Touch?._pruefen?.();
            const leiste = P.querySelector(':scope > .Touch-appleiste');
            if (leiste && t.mehr.parentNode !== leiste) leiste.append(t.biblio, t.mehr);

            t.herz.hidden = !x;
            const ist = Boolean(x && X.istFav(x.id));
            t.herz.setAttribute('aria-pressed', String(ist));
            t.herz.setAttribute('aria-label', ist ? T('Aus Favoriten nehmen') : T('Zu Favoriten'));
            const wie = X.wieder, bild = t.wieder.firstChild, quelle = ICON(wie === 2 ? 'repeat_one' : 'repeat');
            if (!bild.src.endsWith(quelle)) bild.src = quelle;
            bild.alt = '';
            t.wieder.setAttribute('aria-pressed', String(wie > 0));
            t.wieder.setAttribute('aria-label', [T('Wiederholen: aus'), T('Wiederholen: alle'), T('Wiederholen: dieses Lied')][wie]);
            P.querySelector('[data-player-shuffle]')?.setAttribute('aria-pressed', String(X.zufall));
            t.mehr.classList.toggle('aktiv', Boolean(X.schlafRest() || X.schlafArt === 'ende'));
            if (!t.folge.hidden) this._folge();
            this._verlauf(x);
            // „Expressive“ setzt Welle, Zeiten und Cover-Form selbst ein
            window.Touch?._designs?.[window.Touch.design]?._playerZeigen?.();
        },
        async _verlauf(x) {
            const url = x ? await window.MusikExtras.bild(x, 'weich') : '';
            if (this._lied() === x) panel()?.style.setProperty('--mh-bild', url ? `url("${url}")` : 'none');
        },

        _reiter(text) {
            const t = this.teile;
            t.rText.setAttribute('aria-pressed', String(text));
            t.rFolge.setAttribute('aria-pressed', String(!text));
            t.text.hidden = !text;
            t.folge.hidden = text;
            if (text) t.ansicht.mitte(false); else this._folge();
            window.Lyrics?.takt();
        },
        _folge() {
            const { T, el, fremd, knopf, cover, ton } = window.Musik.teile, X = window.MusikExtras, mp = window.Mediaplayer, t = this.teile;
            const liste = X.vorschau(20).map(({ id, selbst }) => {
                const x = mp.tracks.find(y => y.id === id), z = el('div', 'Mu-zeile klein'), hinter = el('span', 'Mu-verlauf'), los = el('button', 'Mu-los'), namen = el('span', 'Mu-namen');
                z.dataset.form = ['keks', 'klee', 'sonne', 'blume'][ton(x.id) % 4];
                los.type = 'button';
                namen.append(fremd(el('b', '', x.title)), fremd(el('span', '', x.artist || T('Unbekannt'))));
                los.append(cover(x, 'Mu-bild', hinter), namen);
                los.setAttribute('aria-label', T('{1} von {2} abspielen', x.title, x.artist || T('Unbekannt')));
                los.addEventListener('click', () => { X.folge = X.folge.filter(y => y !== id); const nr = mp.tracks.indexOf(x); if (nr >= 0) mp.select(nr, true); });
                z.append(hinter, los);
                if (selbst) z.append(knopf('Mu-rund', 'weg', T('Aus der Warteschlange nehmen'), () => X.ausreihen(id)));
                return z;
            });
            if (X.zufall && mp.tracks.length > 1) liste.push(el('p', 'Mu-hinweis', T('Danach geht es zufällig weiter.')));
            else if (X.wieder === 2) liste.push(el('p', 'Mu-hinweis', T('Dieses Lied wird wiederholt.')));
            else if (!liste.length) liste.push(el('p', 'Mu-hinweis', T('Danach kommt nichts mehr.')));
            t.folge.replaceChildren(...liste);
        },

        _blatt(auf) {
            const t = this.teile;
            if (!t || t.blatt.hidden === !auf) return;
            t.blatt.hidden = t.schleier.hidden = !auf;
            // Passt alles hinein, gehört das Ziehen der Geste, sonst dem Scrollen
            if (auf) { t.blattZeigen(); t.blatt.style.touchAction = t.blatt.scrollHeight > t.blatt.clientHeight + 1 ? 'pan-y' : 'none'; t.blatt.querySelector('button')?.focus({ preventScroll: true }); } else if (this.offen()) t.mehr.focus({ preventScroll: true });
        },
        /** Zurück-Taste und ←: erst das Blatt zu. false = der Player selbst soll zu. */
        zurueck() { if (!this.teile || this.teile.blatt.hidden) return false; this._blatt(false); return true; },
        /** Zur Bibliothek, egal ob der Player von dort oder von der Startseite kam */
        bibliothek() { panel()?.classList.remove('Open'); return window.openMusikplayerPanel?.(); }
    };
    window.TouchMusik = TouchMusik;
    // Auch wenn andere Wege das Panel öffnen (Konsole, Mods), gehört der Rest dazu.
    window.addEventListener('astrie-app-mounted', e => { if (e.detail?.appId === 'musikplayer') TouchMusik.zeigen(); });
    window.addEventListener('astrie-touch', e => { if (e.detail?.aktiv) TouchMusik.zeigen(); else panel()?.style.removeProperty('--mh-bild'); });
})();
