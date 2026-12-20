/* Orbit – Nutzercenter im Orbit-Stil.
 *
 * In Orbit öffnet das Konto in der Leiste (und „Konto ↗“ in den Einstellungen) dieses Nutzercenter statt des
 * klassischen. Zwei Ansichten:
 *   Übersicht: Banner, Profilbild, Name, Zeit in AstrieOS (mit Woche), kleine Rekorde, Erfolge, Konten als
 *              Planeten, Speicher auf diesem Gerät (inkl. „dauerhaft speichern“), Konto löschen (halten).
 *   Profil:    Banner/Bild ändern (Klick oder Bild draufziehen), Name, Kontofarbe, „Startet mit“, Anmeldung
 *              (Passwort, Hinweis) – rechts live, wie der Gretter und die Leiste das Konto zeigen.
 * Sicherheit: Konten mit Passwort wechselt man über den Gretter; Passwort ändern/entfernen braucht das alte;
 * nach dem Löschen wird gesperrt.
 * Konto-Felder (Nutzerspeicher.aktualisiereKonto): farbe, desktop, passwortHinweis. Die Kontofarbe wird
 * zu --orbit-konto (Orbit-Akzent, wenn Material You aus ist) und färbt den Planeten im Gretter.
 * Erweitert window.Orbit (Orbit.js und Orbit_gretter.js müssen vorher geladen sein). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const STANDARD_BILD = '/Res/Bild/Logo/AddText_07-03-07.27.32.png';
    const STANDARD_BANNER = '/Res/Bild/Hintergrund/Default-Banner.png';
    const FARBEN = [['', 'Standard', '#bd82eb'], ['#ff7ac6', 'Pink'], ['#7aa2ff', 'Blau'], ['#f5c66b', 'Gold'], ['#8fe3a8', 'Grün'], ['#ff8a5c', 'Orange']];
    const HALTEN_MS = 1500;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const P = {
        x: '<path d="M7 7l10 10M17 7L7 17"/>',
        stift: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
        wechsel: '<path d="M7 7h11l-3-3"/><path d="M17 17H6l3 3"/>',
        schloss: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
        offen: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.8"/>',
        wurf: '<path d="M4 18c4-8 9-11 16-12"/><path d="m16 4 4 2-2 4"/>',
        fenster: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 9h18"/>',
        stern: '<path d="m12 3 2.6 5.6 6.1.7-4.5 4.1 1.2 6L12 16.5 6.6 19.4l1.2-6L3.3 9.3l6.1-.7z"/>',
        musik: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
        pokal: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3"/><path d="M12 13v4M8 20h8"/>',
        kamera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
        bild: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
        auge: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
        export: '<path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 21h14"/>',
        haken: '<path d="m5 12 5 5 9-10"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        tuer: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4"/><path d="M6 12h10"/>'
    };
    const ic = (n, klasse = 'On-i') => `<svg class="${klasse}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;
    const ns = () => window.Nutzerspeicher;
    const status = () => window.UserStatus?.snapshot?.() || null;
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };
    const toast = (text, titel, typ = 'info') => window.Benachrichtigungen?.zeigen?.({ titel, text, typ, quelle: 'Nutzercenter', ton: false });
    const dauer = ms => {
        const min = Math.floor((ms || 0) / 60000);
        if (min < 1) return '<b>&lt; 1</b><small>min</small>';
        const h = Math.floor(min / 60);
        return h ? `<b>${h}<small>h</small> ${String(min % 60).padStart(2, '0')}<small>min</small></b>` : `<b>${min}<small>min</small></b>`;
    };
    const kurzDauer = ms => {
        const min = Math.round((ms || 0) / 60000);
        return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
    };
    const tagSchluessel = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const wann = wert => {
        if (typeof wert !== 'number') return '';
        const tage = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(wert).setHours(0, 0, 0, 0)) / 86400000);
        if (tage <= 0) return 'heute';
        if (tage === 1) return 'gestern';
        return new Date(wert).toLocaleDateString((window.Sprache?.locale || 'de-DE'), { day: 'numeric', month: 'short' });
    };
    const mb = bytes => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1).replace('.', ',')} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : bytes >= 1e3 ? `${Math.round(bytes / 1e3)} KB` : `${bytes} B`;
    const initial = konto => (konto?.username || 'G').trim().charAt(0).toUpperCase() || 'G';
    const farbeVon = konto => konto?.farbe || '#bd82eb';

    /** Grobe Größe eines gespeicherten Werts (Blobs, Puffer, Texte, Objekte bis Tiefe 4). */
    const groesse = (wert, tiefe = 0) => {
        if (wert == null || tiefe > 4) return 0;
        if (wert instanceof Blob) return wert.size;
        if (wert instanceof ArrayBuffer) return wert.byteLength;
        if (ArrayBuffer.isView(wert)) return wert.byteLength;
        if (typeof wert === 'string') return wert.length;
        if (typeof wert !== 'object') return 8;
        let summe = 0;
        for (const kind of Array.isArray(wert) ? wert : Object.values(wert)) summe += groesse(kind, tiefe + 1);
        return summe;
    };

    Object.assign(Orbit, {
        ncOffen: false,
        ncAnsicht: 'uebersicht',

        // ------------------------------------------------------------------ Öffnen / Schließen

        nutzercenterUmschalten(ansicht) {
            // Als Fenster (Orbit_fenster.js): klein → zurückholen, hinten → nach vorn, vorne → schließen
            if (this.ncOffen && this.alsFenster?.('nutzercenter')) {
                const manager = window.WindowManager;
                const win = manager.windows.nutzercenter;
                if (ansicht || win.minimized || manager._activeId !== 'nutzercenter') return this.nutzercenterOeffnen(ansicht);
                return this.nutzercenterSchliessen();
            }
            this.ncOffen && !ansicht ? this.nutzercenterSchliessen() : this.nutzercenterOeffnen(ansicht);
        },

        nutzercenterOeffnen(ansicht) {
            if (!this.aktiv && !window.Touch?.aktiv && !window.Expressive?.aktiv) return; // Touch und Expressive nutzen es auch
            if (!this.nc) this._ncBauen();
            if (this.offen) this.kernSchliessen?.();
            // Schon als Fenster offen: nur nach vorn holen – ungespeicherte Eingaben bleiben
            if (this.ncOffen && this.alsFenster?.('nutzercenter')) {
                this.fensterOeffnen('nutzercenter');
                if (ansicht && ansicht !== this.ncAnsicht) this._ncAnsicht(ansicht, { leise: true });
                this._aktualisieren?.();
                return;
            }
            const warOffen = this.ncOffen;
            this.ncOffen = true;
            this.nc.hidden = false;
            this._ncAnsicht(ansicht || 'uebersicht', { leise: true });
            this._ncEntwurfLaden();
            this._ncRendern();
            const fenster = Boolean(this.fensterOeffnen?.('nutzercenter'));
            if (!fenster) {
                requestAnimationFrame(() => this.nc.classList.add('Open'));
                if (!warOffen) ton('menu-open');
            }
            this._aktualisieren?.();
            window.setTimeout(() => this.nc.querySelector(fenster ? '.On-pille' : '.On-zu')?.focus({ preventScroll: true }), 60);
        },

        nutzercenterSchliessen() {
            if (!this.ncOffen) return;
            if (this.alsFenster?.('nutzercenter')) return this.fensterSchliessen('nutzercenter'); // → _ncZu
            this.ncOffen = false;
            this.nc.classList.remove('Open');
            ton('menu-close');
            this._ncHaltenAbbrechen?.();
            window.setTimeout(() => { if (!this.ncOffen) this.nc.hidden = true; }, 240);
            this._aktualisieren?.();
        },

        /** Das Fenster wurde geschlossen (Orbit_fenster.js) – nur noch aufräumen, Ton kam vom Fenster. */
        _ncZu() {
            if (!this.nc) return;
            this.ncOffen = false;
            this.nc.classList.remove('Open');
            this.nc.hidden = true;
            this._ncHaltenAbbrechen?.();
            this._aktualisieren?.();
        },

        _ncAnsicht(ansicht, { leise = false } = {}) {
            this.ncAnsicht = ansicht === 'profil' ? 'profil' : 'uebersicht';
            this.nc.classList.toggle('bearbeiten', this.ncAnsicht === 'profil');
            this.nc.querySelectorAll('[data-reiter]').forEach(r => {
                const an = r.dataset.reiter === this.ncAnsicht;
                r.classList.toggle('an', an);
                r.setAttribute('aria-selected', String(an));
            });
            if (!leise) ton('default-select');
            if (this.ncAnsicht === 'profil') this._ncVorschau();
        },

        // ------------------------------------------------------------------ Aufbau

        _ncBauen() {
            const nc = document.createElement('div');
            nc.className = 'On';
            nc.hidden = true;
            nc.setAttribute('role', 'dialog');
            nc.setAttribute('aria-modal', 'true');
            nc.setAttribute('aria-label', 'Nutzercenter');
            nc.innerHTML = `
<div class="On-fenster">
  <div class="On-banner" data-bild-ziel="banner"><img alt=""><span class="On-banner-hinweis">${ic('bild')}Banner ändern <span>– klicken oder Bild hierher ziehen</span></span></div>
  <div class="On-oben">
    <button type="button" class="On-pille On-nur-uebersicht" data-aktion="profil">${ic('stift')}Profil bearbeiten</button>
    <button type="button" class="On-rund On-zu" data-aktion="zu" aria-label="Nutzercenter schließen (Esc)" title="Schließen (Esc)">${ic('x')}</button>
  </div>
  <div class="On-avatar" data-bild-ziel="profilbild"><img alt=""><i class="On-status"></i><span class="On-kamera">${ic('kamera')}Ändern</span></div>
  <div class="On-kopfzeile">
    <div class="On-name"><h1 data-lauftext="immer"></h1><div class="On-unter"></div></div>
    <div class="On-chips"></div>
    <div class="On-rechts On-nur-uebersicht">
      <button type="button" class="On-pille leise" data-aktion="wechseln">${ic('wechsel')}Konto wechseln</button>
      <button type="button" class="On-pille leise" data-aktion="sperren">${ic('tuer')}Sperren</button>
    </div>
  </div>
  <div class="On-reiter" role="tablist">
    <button type="button" role="tab" data-reiter="uebersicht">Übersicht</button>
    <button type="button" role="tab" data-reiter="profil">Profil</button>
    <button type="button" data-aktion="erfolge">Erfolge <span class="On-zahl"></span> ↗</button>
  </div>
  <div class="On-inhalt">
    <section class="On-uebersicht"></section>
    <section class="On-profil">
      <form class="On-form" novalidate>
        <label class="On-feld"><span class="On-label">Name</span>
          <span class="On-eingabe"><input name="name" maxlength="24" autocomplete="off" spellcheck="false"><small class="On-zaehler"></small></span>
          <span class="On-hinweis">Lange Namen laufen in Leiste und Gretter langsam hin und her.</span></label>
        <div class="On-zwei">
          <div class="On-feld"><span class="On-label">Kontofarbe</span>
            <div class="On-farben" role="radiogroup" aria-label="Kontofarbe">
              ${FARBEN.map(([wert, name, anzeige]) => `<button type="button" role="radio" class="On-farbe" data-farbe="${wert}" title="${name}" aria-label="${name}" style="--f:${anzeige || wert}"></button>`).join('')}
              <label class="On-farbe eigene" title="Eigene Farbe"><input type="color" name="eigeneFarbe" aria-label="Eigene Farbe">+</label>
            </div>
            <span class="On-hinweis">Färbt deinen Planeten im Gretter und – ohne Material You – ganz Orbit.</span></div>
          <div class="On-feld"><span class="On-label">Startet mit</span>
            <div class="On-segment" data-gruppe="desktop">
              <button type="button" data-wert="expressive">Expressive</button>
              <button type="button" data-wert="orbit"><i class="On-punkt"></i>Orbit</button>
              <button type="button" data-wert="re-ive">Re-ive! (klassisch)</button>
            </div>
            <span class="On-hinweis">Wählt im Gretter den Desktop vor, sobald du dieses Konto anklickst.</span></div>
        </div>
        <div class="On-feld"><span class="On-label">Anmeldung</span>
          <div class="On-segment schmal" data-gruppe="passwort">
            <button type="button" data-wert="ohne">Ohne Passwort</button>
            <button type="button" data-wert="mit">${ic('schloss')}Mit Passwort</button>
          </div></div>
        <div class="On-zwei On-pw-felder">
          <div class="On-feld"><span class="On-eingabe"><input name="passwort" type="password" autocomplete="new-password"><button type="button" class="On-auge" data-aktion="auge" aria-label="Passwort zeigen">${ic('auge')}</button></span>
            <span class="On-staerke"><i></i><i></i><i></i><i></i><em></em></span></div>
          <div class="On-feld"><span class="On-eingabe"><input name="hinweis" maxlength="80" placeholder="Passwort-Hinweis (freiwillig)" autocomplete="off"></span>
            <span class="On-hinweis">Steht im Gretter, wenn das Passwort falsch war – für alle sichtbar, also nie das Passwort selbst.</span></div>
        </div>
        <label class="On-feld On-alt-pw"><span class="On-label">Aktuelles Passwort</span>
          <span class="On-eingabe"><input name="altesPasswort" type="password" autocomplete="current-password" placeholder="Zum Ändern oder Entfernen nötig"></span></label>
      </form>
      <aside class="On-vorschau">
        <div class="On-vs-titel">So sieht dich der Gretter <span class="On-live">LIVE</span></div>
        <div class="On-gretter"></div>
        <div class="On-leiste-vs">Und in der Leiste:<span class="On-mini"><i></i><b class="On-mini-uhr"></b><span class="On-mini-av"><img alt=""></span></span></div>
      </aside>
      <div class="On-fuss">
        <span class="On-meldung"></span>
        <button type="button" class="On-pille leise" data-aktion="abbrechen">Abbrechen</button>
        <button type="button" class="On-pille haupt" data-aktion="speichern">Speichern</button>
      </div>
    </section>
  </div>
</div>`;
            document.body.append(nc);
            this.nc = nc;
            this.ncForm = nc.querySelector('.On-form');

            nc.addEventListener('click', event => {
                if (event.target === nc && !this.alsFenster?.('nutzercenter')) return this.nutzercenterSchliessen();
                const knopf = event.target.closest('[data-aktion], [data-reiter], [data-farbe], [data-wert], [data-konto]');
                if (!knopf || !nc.contains(knopf)) return;
                if (knopf.dataset.reiter) return this._ncAnsicht(knopf.dataset.reiter);
                if (knopf.dataset.konto) return this._ncWechseln(knopf.dataset.konto);
                if (knopf.dataset.farbe !== undefined) return this._ncEntwurf({ farbe: knopf.dataset.farbe });
                if (knopf.dataset.wert) {
                    const gruppe = knopf.closest('[data-gruppe]')?.dataset.gruppe;
                    if (gruppe === 'desktop') return this._ncEntwurf({ desktop: knopf.dataset.wert });
                    if (gruppe === 'passwort') return this._ncEntwurf({ modus: knopf.dataset.wert });
                }
                switch (knopf.dataset.aktion) {
                    case 'zu': return this.nutzercenterSchliessen();
                    case 'profil': return this._ncAnsicht('profil');
                    case 'wechseln': return this._ncSperren();
                    case 'sperren': return this._ncSperren(ns()?.getAktiveKontoId?.());
                    case 'erfolge':
                        if (!this.alsFenster?.('nutzercenter')) this.nutzercenterSchliessen(); // als Fenster: beide nebeneinander
                        return window.openwindow_trophy?.();
                    case 'neu': return this._ncNeuesKonto();
                    case 'dauerhaft': return this._ncDauerhaft();
                    case 'exportieren': return window.Sicherung?.exportieren?.();
                    case 'importieren': return window.Sicherung?.importieren?.();
                    case 'auge': {
                        const feld = this.ncForm.elements.passwort;
                        feld.type = feld.type === 'password' ? 'text' : 'password';
                        return;
                    }
                    case 'abbrechen': this._ncEntwurfLaden(); this._ncMeldung(''); return this._ncAnsicht('uebersicht');
                    case 'speichern': return this._ncSpeichern();
                    default: return;
                }
            });
            nc.addEventListener('keydown', event => {
                if (event.key === 'Escape' && !this.alsFenster?.('nutzercenter')) {
                    event.preventDefault();
                    event.stopPropagation();
                    this.nutzercenterSchliessen();
                }
            });
            this.ncForm.addEventListener('input', event => {
                const f = this.ncForm.elements;
                if (event.target === f.eigeneFarbe) return this._ncEntwurf({ farbe: f.eigeneFarbe.value });
                this._ncEntwurf({ name: f.name.value, passwort: f.passwort.value, hinweis: f.hinweis.value });
            });
            this.ncForm.addEventListener('submit', event => { event.preventDefault(); this._ncSpeichern(); });

            // Bilder: Klick (in „Profil“) oder Bild draufziehen
            nc.querySelectorAll('[data-bild-ziel]').forEach(ziel => {
                ziel.addEventListener('click', () => {
                    if (this.ncAnsicht !== 'profil') return;
                    window.Nutzerkonto?.waehleBildDatei?.(ziel.dataset.bildZiel);
                });
                ziel.addEventListener('dragover', event => {
                    if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
                    event.preventDefault();
                    ziel.classList.add('ziehen');
                });
                ziel.addEventListener('dragleave', () => ziel.classList.remove('ziehen'));
                ziel.addEventListener('drop', event => {
                    ziel.classList.remove('ziehen');
                    const datei = [...(event.dataTransfer?.files || [])].find(f => f.type.startsWith('image/'));
                    if (!datei) return;
                    event.preventDefault();
                    window.Nutzerkonto?.bearbeiteProfilbild?.(datei, ziel.dataset.bildZiel);
                });
            });
        },

        // ------------------------------------------------------------------ Übersicht

        _ncRendern() {
            if (!this.nc || !this.ncOffen) return;
            const konto = ns()?.getAktivesKonto?.();
            if (!konto) return;
            const s = status();
            const bild = konto.profilbildUrl || STANDARD_BILD;
            const banner = konto.bannerUrl || STANDARD_BANNER;
            const img = this.nc.querySelector('.On-avatar img');
            if (img.getAttribute('src') !== bild) img.src = bild;
            const bimg = this.nc.querySelector('.On-banner img');
            if (bimg.getAttribute('src') !== banner) bimg.src = banner;
            this.nc.style.setProperty('--konto', farbeVon(konto));
            this.nc.querySelector('.On-name h1').textContent = konto.username || 'Gast!';
            const seit = konto.createdAt || s?.firstSeen;
            this.nc.querySelector('.On-unter').textContent = [
                seit ? `Dabei seit ${new Date(seit).toLocaleDateString((window.Sprache?.locale || 'de-DE'), { day: 'numeric', month: 'long', year: new Date(seit).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}` : '',
                s?.visits ? `${s.visits}. Besuch` : ''
            ].filter(Boolean).join(' · ');
            const desktop = konto.desktop || ns()?.getSetting?.('desktopManager', 're-ive');
            this.nc.querySelector('.On-chips').innerHTML = `
                <span class="On-chip"><span class="On-dot"></span>Angemeldet</span>
                <span class="On-chip">${ic(konto.passwordHash ? 'schloss' : 'offen')}${konto.passwordHash ? 'Mit Passwort' : 'Ohne Passwort'}</span>
                <span class="On-chip akzent"><span class="On-dot konto"></span>${{ orbit: 'Orbit', expressive: 'Expressive' }[Orbit.modusPruefen(desktop)] || 'Re-ive!'}</span>`;
            this.nc.querySelector('.On-reiter .On-zahl').textContent = s ? `${s.unlockedCount}/${s.totalCount}` : '';
            this.nc.querySelector('.On-uebersicht').innerHTML = this._ncUebersichtHtml(konto, s);
            this._ncHaltenBinden();
            this._ncSpeicherZeigen();
            if (this.ncAnsicht === 'profil') this._ncVorschau();
        },

        _ncUebersichtHtml(konto, s) {
            const d = s || {};
            // Woche: die letzten 7 Tage bis heute
            const heute = new Date();
            const tage = Array.from({ length: 7 }, (_, i) => { const t = new Date(heute); t.setDate(t.getDate() - 6 + i); return t; });
            const werte = tage.map(t => d.aktivProTag?.[tagSchluessel(t)] || 0);
            const max = Math.max(...werte, 1);
            const woche = tage.map((t, i) => `<div class="${i === 6 ? 'heute' : ''}" title="${kurzDauer(werte[i])}"><i style="height:${Math.max(4, Math.round(40 * werte[i] / max))}px"></i>${t.toLocaleDateString((window.Sprache?.locale || 'de-DE'), { weekday: 'short' }).slice(0, 2)}</div>`).join('');

            const meist = Object.entries(d.musikTitel || {}).sort((a, b) => b[1] - a[1])[0];
            // Erfolge: als Nächstes (größter Fortschritt), zuletzt freigeschaltet
            const defs = window.UserStatus?.achievementDefinitions || [];
            const naechster = defs.filter(a => !d.achievements?.[a.id] && a.category !== 'Geheim').map(a => {
                let p = null;
                try { p = a.progress?.(d); } catch { p = null; }
                return p && p.target ? { a, p, q: Math.min(0.99, (p.current || 0) / p.target) } : null;
            }).filter(Boolean).sort((x, y) => y.q - x.q)[0];
            const geschafft = defs.filter(a => d.achievements?.[a.id]);
            const zuletzt = [...geschafft].sort((x, y) => (Number(d.achievements[y.id]) || 0) - (Number(d.achievements[x.id]) || 0)).slice(0, 2);
            const quote = d.totalCount ? d.unlockedCount / d.totalCount : 0;
            const umfang = 2 * Math.PI * 33;

            const konten = ns()?.getAlleKonten?.() || [];
            const aktivId = konto.id;
            const andere = konten.filter(k => k.id !== aktivId);
            const planet = (k, x, y, an) => `<button type="button" class="On-planet${an ? ' an' : ''}" style="left:${x}%;top:${y}%;--pf:${farbeVon(k)}" ${an ? 'disabled' : `data-konto="${esc(k.id)}"`} title="${an ? 'Das bist du' : `Zu „${esc(k.username || 'Gast!')}“ wechseln${k.passwordHash ? ' (mit Passwort)' : ''}`}">
                <span class="On-pa">${k.profilbildUrl ? `<img src="${esc(k.profilbildUrl)}" alt="">` : esc(initial(k))}</span><span class="On-pn">${esc(k.username || 'Gast!')}${an ? ' · du' : ''}${!an && k.passwordHash ? ' 🔒' : ''}</span></button>`;
            const planeten = [planet(konto, 50, 78, true), ...andere.slice(0, 7).map((k, i, a) => {
                const winkel = Math.PI + (i + 1) * Math.PI / (a.length + 1);
                // eine Seite pro Planet: einzelne Planeten nicht direkt über den Kern
                const w = a.length === 1 ? Math.PI * 1.22 : winkel;
                return planet(k, 50 + 40 * Math.cos(w), 50 + 32 * Math.sin(w), false);
            })].join('');

            return `
<div class="On-karte On-zeit">
  <h4>Deine Zeit in AstrieOS</h4>
  <div class="On-zahlen">
    <div class="On-zk hell">${dauer(d.activeMilliseconds)}<span>aktiv insgesamt</span></div>
    <div class="On-zk"><b>${d.visits || 1}</b><span>Besuche</span></div>
    <div class="On-zk">${dauer(d.longestSessionMilliseconds)}<span>längste Sitzung</span></div>
    <div class="On-zk"><b>${d.musicStarts || 0}</b><span>Lieder gestartet</span></div>
  </div>
  <div class="On-woche-titel">Aktive Zeit pro Tag · heute ${kurzDauer(werte[6])}</div>
  <div class="On-woche">${woche}</div>
</div>
<div class="On-karte On-rekorde">
  <h4>Kleine Rekorde</h4>
  <div class="On-rz"><span class="On-ico">${ic('wurf')}</span>Meldungen geworfen<b>${d.bnGeworfen || 0}</b></div>
  <div class="On-rz"><span class="On-ico">${ic('fenster')}</span>Fenster geworfen<b>${d.orbitFensterWuerfe || 0}</b></div>
  <div class="On-rz"><span class="On-ico">${ic('stern')}</span>Kiai-Sterne gesehen<b>${(d.kiaiStars || 0).toLocaleString((window.Sprache?.locale || 'de-DE'))}</b></div>
  <div class="On-rz"><span class="On-ico">${ic('musik')}</span>Meistgehört<b class="lang" data-lauftext="hover">${meist ? esc(meist[0]) : '–'}</b></div>
</div>
<div class="On-karte On-erfolge">
  <h4>Erfolge<button type="button" data-aktion="erfolge">Alle ansehen →</button></h4>
  <div class="On-erf-kopf">
    <div class="On-ring"><svg viewBox="0 0 78 78"><circle class="spur" cx="39" cy="39" r="33"/><circle class="wert" cx="39" cy="39" r="33" stroke-dasharray="${(umfang * quote).toFixed(1)} 999"/></svg><b>${Math.round(quote * 100)}%</b></div>
    <p><strong>${d.unlockedCount || 0} von ${d.totalCount || defs.length}</strong> freigeschaltet.${naechster ? `<br>Als Nächstes: <strong>${esc(naechster.a.title)}</strong> – ${naechster.p.current || 0} / ${naechster.p.target}.` : ''}</p>
  </div>
  ${zuletzt.map(a => `<div class="On-erf"><span class="On-medaille${a.category === 'Orbit' ? ' orbit' : ''}">${ic(a.category === 'Orbit' ? 'stern' : 'pokal')}</span><div><b>${esc(a.title)}</b><span>${esc(a.description)}</span></div><em>${wann(d.achievements[a.id])}</em></div>`).join('') || '<p class="On-leise">Noch keiner – das ändert sich schnell. ✦</p>'}
</div>
<div class="On-spalte">
  <div class="On-karte On-konten">
    <h4>Konten auf diesem Gerät<button type="button" data-aktion="neu">${ic('plus', 'On-i klein')}Neu</button></h4>
    <div class="On-system"><div class="On-bahn"></div><div class="On-mk"></div>${planeten}</div>
    <div class="On-tipp">${andere.length ? 'Klick auf einen Planeten wechselt das Konto – mit Passwort geht es über den Gretter.' : 'Nur du hier. Mit „Neu“ kommt ein weiteres Konto dazu.'}</div>
  </div>
  <div class="On-karte On-speicher">
    <h4>Speicher auf diesem Gerät<button type="button" data-aktion="importieren" title="Eine .astrie-Sicherung einlesen (oder hierher ziehen)">Importieren</button><button type="button" data-aktion="exportieren" title="Als .astrie-Datei sichern – zum Teilen oder als Backup">${ic('export', 'On-i klein')}Exportieren</button></h4>
    <div class="On-balken"></div>
    <div class="On-leg"><span class="On-leise">Wird gemessen …</span></div>
    <div class="On-dauerhaft"></div>
  </div>
  <div class="On-gefahr">
    <div class="t"><b>Konto löschen</b><span>Profil und Erfolge dieses Kontos sind dann weg.</span></div>
    <button type="button" class="On-halten"><span>Halten zum Löschen</span></button>
  </div>
</div>`;
        },

        // ------------------------------------------------------------------ Speicher

        async _ncSpeicherMessen() {
            if (this._ncSpeicher && Date.now() - this._ncSpeicher.zeit < 30000) return this._ncSpeicher;
            const kategorien = { musik: 0, skins: 0, hintergruende: 0, mods: 0, dateien: 0, einstellungen: 0, sonst: 0 };
            try {
                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    kategorien.einstellungen += (key.length + (localStorage.getItem(key) || '').length) * 2;
                }
            } catch { /* localStorage gesperrt */ }
            const zuordnung = { astrieos_mediaplayer: 'musik', astrieos_wallpaper_files: 'hintergruende', astrieos_mods: 'mods', astrieos_dateien: 'dateien' };
            let namen = [];
            try { namen = (await indexedDB.databases?.() || []).map(d => d.name).filter(Boolean); } catch { namen = []; }
            for (const name of namen) {
                const db = await new Promise(resolve => {
                    const anfrage = indexedDB.open(name);
                    anfrage.onsuccess = () => resolve(anfrage.result);
                    anfrage.onerror = () => resolve(null);
                    anfrage.onblocked = () => resolve(null);
                });
                if (!db) continue;
                try {
                    for (const store of [...db.objectStoreNames]) {
                        // Eintrag für Eintrag (Cursor) statt getAll(): Bei vielen Beatmaps hielt getAll() den
                        // Bildschirm ~130 ms am Stück an (Handy); so ist jeder Eintrag ein eigener kleiner Schritt.
                        const summe = await new Promise(resolve => {
                            let bytes = 0;
                            const a = db.transaction(store).objectStore(store).openCursor();
                            a.onsuccess = () => {
                                const zeiger = a.result;
                                if (!zeiger) return resolve(bytes);
                                bytes += groesse(zeiger.value, 1);
                                zeiger.continue();
                            };
                            a.onerror = () => resolve(bytes);
                        });
                        const art = store === 'osu-skins' ? 'skins' : (zuordnung[name] || 'sonst');
                        kategorien[art] += summe;
                    }
                } catch { /* ignorieren */ } finally { db.close(); }
            }
            let schaetzung = {};
            try { schaetzung = await navigator.storage?.estimate?.() || {}; } catch { schaetzung = {}; }
            let dauerhaft = null;
            try { dauerhaft = await navigator.storage?.persisted?.(); } catch { dauerhaft = null; }
            this._ncSpeicher = { zeit: Date.now(), kategorien, quota: schaetzung.quota || 0, usage: schaetzung.usage || 0, dauerhaft };
            return this._ncSpeicher;
        },

        async _ncSpeicherZeigen() {
            const karte = this.nc?.querySelector('.On-speicher');
            if (!karte) return;
            const m = await this._ncSpeicherMessen();
            if (!this.ncOffen || !karte.isConnected) return;
            const k = m.kategorien;
            const teile = [
                ['Musik & Maps', k.musik, 'var(--orbit-akzent)'],
                ['Hintergründe', k.hintergruende, '#ff7ac6'],
                ['Mods', k.mods, '#7aa2ff'],
                ['osu!-Skins', k.skins, '#f5c66b'],
                ['Dateien', k.dateien, '#8fe3a8'],
                ['Einstellungen', k.einstellungen + k.sonst, 'rgb(255 255 255 / 0.55)']
            ];
            const summe = teile.reduce((a, t) => a + t[1], 0);
            const frei = m.quota ? Math.max(0, m.quota - Math.max(m.usage, summe)) : 0;
            karte.querySelector('.On-balken').innerHTML = teile.filter(t => t[1] > 0).map(t => `<i style="flex:${Math.max(t[1], summe * 0.012)};background:${t[2]}" title="${t[0]}: ${mb(t[1])}"></i>`).join('')
                + (frei ? `<i class="frei" style="flex:${Math.min(frei, summe * 3 + 1)}"></i>` : '');
            karte.querySelector('.On-leg').innerHTML = teile.filter(t => t[1] > 0).map(t => `<div><i style="background:${t[2]}"></i>${t[0]}<b>${mb(t[1])}</b></div>`).join('')
                + `<div class="ganz"><span class="On-leise">Zusammen ${mb(summe)}${m.quota ? ` · frei ${mb(frei)}` : ''}</span></div>`;
            const dauerhaft = karte.querySelector('.On-dauerhaft');
            if (m.dauerhaft === true) dauerhaft.innerHTML = `<span class="On-ok">${ic('haken', 'On-i klein')}Dauerhaft gespeichert – der Browser räumt hier nicht von selbst auf.</span>`;
            else if (m.dauerhaft === false) dauerhaft.innerHTML = `<button type="button" class="On-pille leise klein" data-aktion="dauerhaft">${ic('schloss', 'On-i klein')}Dauerhaft speichern</button><span class="On-leise">Sonst darf der Browser bei vollem Speicher aufräumen.</span>`;
            else dauerhaft.innerHTML = '';
        },

        async _ncDauerhaft() {
            let ok = false;
            try { ok = await navigator.storage?.persist?.(); } catch { ok = false; }
            this._ncSpeicher = null;
            toast(ok ? 'Der Browser löscht deine AstrieOS-Daten jetzt nicht mehr von selbst.' : 'Der Browser hat abgelehnt – oft klappt es, wenn AstrieOS als Lesezeichen oder App gespeichert ist.',
                ok ? 'Dauerhaft gespeichert' : 'Nicht erlaubt', ok ? 'erfolg' : 'warnung');
            this._ncSpeicherZeigen();
        },

        // ------------------------------------------------------------------ Konten

        _ncWechseln(id) {
            const konten = ns()?.getAlleKonten?.() || [];
            const ziel = konten.find(k => k.id === id);
            if (!ziel || id === ns()?.getAktiveKontoId?.()) return;
            if (ziel.passwordHash) return this._ncSperren(id);
            if (ns().wechsleKonto(id)) {
                ton('default-select');
                window.Nutzerkonto?.aktualisiereKontoDashboard?.();
                window.Nutzerkonto?.ladeUndZeigeBenutzerdaten?.();
            }
        },

        /** Gretter zeigen (Sperren / Konto wechseln) – optional mit vorgewähltem Konto. */
        _ncSperren(kontoId) {
            const G = window.GretterManager;
            if (!G?.root) return;
            this.nutzercenterSchliessen();
            if (kontoId) G.selectedAccountId = kontoId;
            G.renderAccounts();
            const input = G.root.querySelector('.Input-passwort');
            if (input) input.value = '';
            const fehler = G.root.querySelector('[data-gretter-error]');
            if (fehler) fehler.textContent = '';
            G.root.classList.remove('fertig');
            window.setTimeout(() => input?.focus({ preventScroll: true }), 350);
        },

        async _ncNeuesKonto() {
            const name = await window.Popup?.prompt?.('Wie soll das neue Konto heißen?', {
                title: 'Neues Konto', inputLabel: 'Name', value: `Nutzer${Math.floor(Math.random() * 1000)}`, confirmLabel: 'Erstellen'
            });
            if (!name || !name.trim()) return;
            const konto = ns()?.erstelleKonto?.(name.trim().slice(0, 24));
            if (!konto) return window.Popup?.alert?.('Der Name ist schon vergeben oder ungültig.', { title: 'Konto nicht erstellt', type: 'warning' });
            ns().wechsleKonto(konto.id);
            window.Nutzerkonto?.aktualisiereKontoDashboard?.();
            window.Nutzerkonto?.ladeUndZeigeBenutzerdaten?.();
            toast(`„${konto.username}“ ist da. Gib ihm ein Bild und eine Farbe!`, 'Konto erstellt', 'erfolg');
            this._ncEntwurfLaden();
            this._ncAnsicht('profil');
        },

        // Konto löschen: halten
        _ncHaltenBinden() {
            const knopf = this.nc.querySelector('.On-halten');
            if (!knopf) return;
            const start = () => {
                if (this._ncHalten) return;
                const beginn = performance.now();
                knopf.classList.add('haelt');
                const schritt = () => {
                    const q = Math.min(1, (performance.now() - beginn) / HALTEN_MS);
                    knopf.style.setProperty('--halten', q.toFixed(3));
                    if (q >= 1) {
                        this._ncHaltenAbbrechen();
                        this._ncLoeschen();
                        return;
                    }
                    this._ncHalten = requestAnimationFrame(schritt);
                };
                this._ncHalten = requestAnimationFrame(schritt);
            };
            const stopp = () => this._ncHaltenAbbrechen();
            knopf.addEventListener('pointerdown', event => { event.preventDefault(); start(); });
            ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(typ => knopf.addEventListener(typ, stopp));
            knopf.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) { event.preventDefault(); start(); } });
            knopf.addEventListener('keyup', event => { if (event.key === 'Enter' || event.key === ' ') stopp(); });
        },

        _ncHaltenAbbrechen() {
            if (this._ncHalten) cancelAnimationFrame(this._ncHalten);
            this._ncHalten = 0;
            const knopf = this.nc?.querySelector('.On-halten');
            knopf?.classList.remove('haelt');
            knopf?.style.setProperty('--halten', '0');
        },

        _ncLoeschen() {
            const konto = ns()?.getAktivesKonto?.();
            if (!konto) return;
            if ((ns().getAlleKonten() || []).length <= 1) {
                return toast('Das letzte Konto auf diesem Gerät bleibt erhalten.', 'Nicht gelöscht', 'warnung');
            }
            if (!ns().loescheKonto(konto.id)) return toast('Das Konto konnte nicht gelöscht werden.', 'Nicht gelöscht', 'fehler');
            window.Nutzerkonto?.aktualisiereKontoDashboard?.();
            toast(`Konto „${konto.username}“ wurde gelöscht.`, 'Konto gelöscht', 'erfolg');
            // Nicht einfach im nächsten Konto weitermachen – das könnte ein Passwort haben.
            this._ncSperren();
        },

        // ------------------------------------------------------------------ Profil bearbeiten

        _ncEntwurfLaden() {
            const konto = ns()?.getAktivesKonto?.();
            if (!konto || !this.ncForm) return;
            this._ncEntwurfKonto = konto.id;
            this.ncEntwurf = {
                name: konto.username || '',
                farbe: konto.farbe || '',
                desktop: konto.desktop || ns()?.getSetting?.('desktopManager', 're-ive') || 're-ive',
                modus: konto.passwordHash ? 'mit' : 'ohne',
                passwort: '',
                hinweis: konto.passwortHinweis || ''
            };
            const f = this.ncForm.elements;
            f.name.value = this.ncEntwurf.name;
            f.passwort.value = '';
            f.passwort.type = 'password';
            f.hinweis.value = this.ncEntwurf.hinweis;
            f.altesPasswort.value = '';
            this._ncEntwurf({});
        },

        _ncEntwurf(aenderung) {
            if (!this.ncEntwurf) return;
            Object.assign(this.ncEntwurf, aenderung);
            const e = this.ncEntwurf;
            const konto = ns()?.getAktivesKonto?.();
            const f = this.ncForm.elements;
            this.nc.querySelector('.On-zaehler').textContent = `${e.name.length} / 24`;
            this.nc.querySelectorAll('.On-farbe[data-farbe]').forEach(k => {
                const an = (k.dataset.farbe || '') === (e.farbe || '');
                k.classList.toggle('an', an);
                k.setAttribute('aria-checked', String(an));
            });
            const eigene = this.nc.querySelector('.On-farbe.eigene');
            const istEigene = Boolean(e.farbe) && !FARBEN.some(([w]) => w === e.farbe);
            eigene.classList.toggle('an', istEigene);
            if (istEigene) eigene.style.setProperty('--f', e.farbe);
            if (e.farbe && f.eigeneFarbe.value !== e.farbe) f.eigeneFarbe.value = e.farbe;
            this.nc.querySelectorAll('[data-gruppe="desktop"] button').forEach(k => k.classList.toggle('an', k.dataset.wert === e.desktop));
            this.nc.querySelectorAll('[data-gruppe="passwort"] button').forEach(k => k.classList.toggle('an', k.dataset.wert === e.modus));
            this.nc.classList.toggle('mit-pw', e.modus === 'mit');
            f.passwort.placeholder = konto?.passwordHash ? 'Neues Passwort (leer = bleibt gleich)' : 'Passwort';
            // Altes Passwort nötig, wenn ein bestehendes geändert oder entfernt wird
            const altNoetig = Boolean(konto?.passwordHash) && (e.modus === 'ohne' || Boolean(e.passwort));
            this.nc.classList.toggle('alt-pw', altNoetig);
            // Stärke
            const pw = e.passwort;
            const punkte = !pw ? 0 : Math.min(4, (pw.length >= 6) + (pw.length >= 10) + (/[A-ZÄÖÜ]/.test(pw) && /[a-zäöüß]/.test(pw)) + (/[0-9]/.test(pw) || /[^\wäöüß]/i.test(pw)));
            const staerke = this.nc.querySelector('.On-staerke');
            staerke.querySelectorAll('i').forEach((i, n) => i.classList.toggle('an', n < Math.max(pw ? 1 : 0, punkte)));
            staerke.dataset.stufe = String(punkte);
            staerke.querySelector('em').textContent = pw ? ['Sehr kurz', 'Schwach', 'Okay', 'Gut', 'Stark'][punkte] : '';
            this._ncVorschau();
        },

        _ncVorschau() {
            const box = this.nc?.querySelector('.On-gretter');
            const e = this.ncEntwurf;
            const konto = ns()?.getAktivesKonto?.();
            if (!box || !e || !konto) return;
            const farbe = e.farbe || '#bd82eb';
            this.nc.style.setProperty('--entwurf', farbe);
            const jetzt = new Date();
            const andere = (ns().getAlleKonten() || []).filter(k => k.id !== konto.id).slice(0, 4);
            const s = status();
            const mitPw = e.modus === 'mit' && (konto.passwordHash || e.passwort);
            const planet = (k, x, y, an) => `<span class="On-planet${an ? ' an' : ''}" style="left:${x}%;top:${y}%;--pf:${an ? farbe : farbeVon(k)}"><span class="On-pa">${(an ? konto.profilbildUrl : k.profilbildUrl) ? `<img src="${esc(an ? konto.profilbildUrl : k.profilbildUrl)}" alt="">` : esc(initial(an ? { username: e.name } : k))}</span>${an ? '' : `<span class="On-pn">${esc(k.username || 'Gast!')}</span>`}</span>`;
            box.classList.toggle('orbit', e.desktop === 'orbit');
            box.classList.toggle('xd', Orbit.modusPruefen(e.desktop) === 'expressive');
            box.innerHTML = `
<div class="On-g-uhr">${jetzt.toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' })}</div>
<div class="On-g-datum">${jetzt.toLocaleDateString((window.Sprache?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
<div class="On-g-bahn"></div><div class="On-g-kern"></div>
${andere.map((k, i, a) => { const w = Math.PI + (i + 1) * Math.PI / (a.length + 1); return planet(k, 50 + 38 * Math.cos(w), 47 + 16 * Math.sin(w), false); }).join('')}
${planet(null, 50, 58, true)}
<div class="On-g-login"><b data-lauftext="immer">${esc(e.name || 'Gast!')}</b><span>${mitPw ? 'Mit Passwort' : 'Ohne Passwort – einfach starten'}${s ? ` · ${s.unlockedCount} Erfolge` : ''}</span>
<div class="On-g-pw">${mitPw ? 'Passwort …' : 'Kein Passwort nötig'}</div>
${mitPw && e.hinweis ? `<small>Hinweis bei falschem Passwort: ${esc(e.hinweis)}</small>` : ''}
<em>Desktop: ${{ orbit: 'Orbit [in-dev]', expressive: 'Expressive' }[Orbit.modusPruefen(e.desktop)] || 'Re-ive!'}</em></div>`;
            const mini = this.nc.querySelector('.On-mini');
            mini.querySelector('.On-mini-uhr').textContent = jetzt.toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' });
            const mimg = mini.querySelector('img');
            const bild = konto.profilbildUrl || STANDARD_BILD;
            if (mimg.getAttribute('src') !== bild) mimg.src = bild;
        },

        _ncMeldung(text, art = '') {
            const m = this.nc?.querySelector('.On-meldung');
            if (!m) return;
            m.className = `On-meldung ${art}`;
            m.innerHTML = text;
        },

        async _ncSpeichern() {
            const konto = ns()?.getAktivesKonto?.();
            const e = this.ncEntwurf;
            if (!konto || !e) return;
            const f = this.ncForm.elements;
            const name = e.name.trim();
            const fehler = (text, feld) => { this._ncMeldung(`⚠ ${esc(text)}`, 'fehler'); feld?.focus(); ton('notification-error'); };
            if (!name) return fehler('Der Name darf nicht leer sein.', f.name);
            if ((ns().getAlleKonten() || []).some(k => k.id !== konto.id && k.username === name)) return fehler('Diesen Namen hat schon ein anderes Konto.', f.name);
            const hatPw = Boolean(konto.passwordHash);
            if (e.modus === 'mit' && !hatPw && !e.passwort) return fehler('Gib ein Passwort ein – oder wähle „Ohne Passwort“.', f.passwort);
            if (e.modus === 'mit' && e.passwort && e.passwort.length < 4) return fehler('Das Passwort braucht mindestens 4 Zeichen.', f.passwort);
            const pwAendern = hatPw && (e.modus === 'ohne' || Boolean(e.passwort));
            if (pwAendern) {
                const ok = await ns().verifiziereKontoPasswort(konto.id, f.altesPasswort.value);
                if (!ok) return fehler('Das aktuelle Passwort stimmt nicht.', f.altesPasswort);
            }
            ns().aktualisiereKonto(konto.id, { username: name, farbe: e.farbe || '', desktop: e.desktop, passwortHinweis: e.modus === 'mit' ? e.hinweis : '' });
            try {
                if (e.modus === 'ohne' && hatPw) await ns().setKontoPasswort(konto.id, '');
                else if (e.modus === 'mit' && e.passwort) await ns().setKontoPasswort(konto.id, e.passwort);
            } catch (grund) {
                return fehler(grund?.message || 'Das Passwort konnte nicht gespeichert werden.', f.passwort);
            }
            window.Nutzerkonto?.aktualisiereKontoDashboard?.();
            window.Nutzerkonto?.ladeUndZeigeBenutzerdaten?.();
            window.GretterManager?.renderAccounts?.();
            this._ncKontofarbe();
            ton('notification-done');
            this._ncEntwurfLaden();
            this._ncRendern();
            this._ncMeldung(`${ic('haken', 'On-i klein')} Gespeichert.`, 'ok');
        }
    });

    // ------------------------------------------------------------------ Kontofarbe, Gretter-Hinweise

    /** Kontofarbe → --orbit-konto (Orbit-Akzent, solange Material You aus ist). */
    Orbit._ncKontofarbe = function () {
        const farbe = ns()?.getAktivesKonto?.()?.farbe;
        if (farbe) document.documentElement.style.setProperty('--orbit-konto', farbe);
        else document.documentElement.style.removeProperty('--orbit-konto');
        window.dispatchEvent(new CustomEvent('astrie-kontofarbe', { detail: { farbe: farbe || null } }));
    };

    const gretterEinhaengen = () => {
        const G = window.GretterManager;
        if (!G) return;
        // Passwort-Hinweis nach falschem Passwort (sobald der Gretter da ist)
        const fehler = G.root?.querySelector('[data-gretter-error]');
        if (fehler && !fehler.dataset.ncHinweis) {
            fehler.dataset.ncHinweis = 'ja';
            new MutationObserver(() => {
                if ((window.Sprache ? Sprache.roh(fehler) : fehler.textContent) !== 'Das Passwort stimmt nicht.') return;
                const hinweis = (window.Nutzerspeicher?.getAlleKonten?.() || []).find(k => k.id === G.selectedAccountId)?.passwortHinweis;
                if (hinweis) fehler.textContent = `Das Passwort stimmt nicht. Hinweis: ${hinweis}`;
            }).observe(fehler, { childList: true, characterData: true, subtree: true });
        }
        if (G._ncEingehaengt) return;
        G._ncEingehaengt = true;
        // Planeten in Kontofarbe; „Startet mit“ wählt den Desktop vor, sobald ein Konto gewählt wird
        const renderAccounts = G.renderAccounts;
        G.renderAccounts = function () {
            renderAccounts.call(this);
            const konten = window.Nutzerspeicher?.getAlleKonten?.() || [];
            window.OrbitGretter?.planeten?.forEach((knopf, id) => {
                const farbe = konten.find(k => k.id === id)?.farbe;
                if (farbe) knopf.style.setProperty('--og-farbe', farbe);
                else knopf.style.removeProperty('--og-farbe');
            });
            const gewaehlt = konten.find(k => k.id === this.selectedAccountId);
            if (gewaehlt && this._ncLetzteWahl !== gewaehlt.id) {
                this._ncLetzteWahl = gewaehlt.id;
                if (gewaehlt.desktop && gewaehlt.desktop !== this.selectedDesktop) this.waehleDesktop(gewaehlt.desktop);
            }
        };
        if (G.root) G.renderAccounts();
    };

    // ------------------------------------------------------------------ Einhängen

    // In Orbit öffnet das Konto das neue Nutzercenter
    const altUser = window.placeholder_user;
    window.placeholder_user = function (...args) {
        if (Orbit.aktiv || window.Touch?.aktiv || window.Expressive?.aktiv) return Orbit.nutzercenterUmschalten();
        return altUser?.apply(this, args);
    };
    const befehle = Orbit._befehle;
    Orbit._befehle = function () {
        return [...befehle.call(this),
            { titel: 'Nutzercenter', unter: 'Profil, Zeit, Erfolge, Konten und Speicher', icon: '/Res/Bild/Icon/Topbar/person_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', worte: 'nutzercenter konto profil account ich statistik speicher', los: () => this.nutzercenterOeffnen() },
            { titel: 'Profil bearbeiten', unter: 'Name, Bild, Banner, Kontofarbe, Passwort', icon: '/Res/Bild/Icon/Nutzercenter/person_edit_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', worte: 'profil bearbeiten name bild banner farbe kontofarbe passwort', los: () => this.nutzercenterOeffnen('profil') },
            { titel: 'Sicherung exportieren', unter: '.astrie-Datei – zum Teilen oder als Backup', icon: '/Res/Bild/Icon/EInstellungen/description_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', worte: 'sicherung export exportieren backup teilen astrie speichern daten', los: () => window.Sicherung?.exportieren?.() },
            { titel: 'Sicherung importieren', unter: '.astrie-Datei einlesen', icon: '/Res/Bild/Icon/EInstellungen/description_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', worte: 'sicherung import importieren backup wiederherstellen astrie laden daten', los: () => window.Sicherung?.importieren?.() },
            { titel: 'Sperren', unter: 'Zurück zum Gretter', icon: '/Res/Bild/Icon/Topbar/person_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', worte: 'sperren abmelden lock sperrbildschirm gretter konto wechseln', los: () => this._ncSperren(window.Nutzerspeicher?.getAktiveKontoId?.()) }
        ];
    };

    window.addEventListener('astrie-account-changed', () => {
        Orbit._ncKontofarbe();
        Orbit._ncSpeicher = null;
        if (Orbit.ncOffen) {
            // Entwurf nur bei einem anderen Konto neu laden – ein neues Profilbild löscht keine ungespeicherten Eingaben
            if (Orbit._ncEntwurfKonto !== window.Nutzerspeicher?.getAktiveKontoId?.()) Orbit._ncEntwurfLaden();
            Orbit._ncRendern();
        }
    });
    window.UserStatus?.subscribe?.(() => {
        // Zahlen live, aber höchstens alle 5 s neu zeichnen (die Übersicht ist kein Ticker)
        if (!Orbit.ncOffen || Orbit.ncAnsicht !== 'uebersicht' || Date.now() - (Orbit._ncZuletzt || 0) < 5000) return;
        if (Orbit.nc?.querySelector('.On-halten.haelt')) return;
        Orbit._ncZuletzt = Date.now();
        Orbit._ncRendern();
    });
    const anwenden = Orbit.anwenden;
    Orbit.anwenden = function (modus) {
        anwenden.call(this, modus);
        if (!this.aktiv && !window.Touch?.aktiv && !window.Expressive?.aktiv) this.nutzercenterSchliessen();
    };
    document.addEventListener('gretter-template-ready', () => window.setTimeout(gretterEinhaengen, 0));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { gretterEinhaengen(); Orbit._ncKontofarbe(); }, { once: true });
    else { gretterEinhaengen(); Orbit._ncKontofarbe(); }
    window.setTimeout(gretterEinhaengen, 1500);
    window.addEventListener('astrie-session-started', gretterEinhaengen);
})();
