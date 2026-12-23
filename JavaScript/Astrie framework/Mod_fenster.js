// Fenster „Mod Loader“ und „Modding Bibliothek“. Wird erst beim Öffnen geladen (AstrieRuntime, siehe ui.js).
//
// Mod Loader: installierte Mods an/aus, Reihenfolge (ziehen oder ↑ ↓), entfernen.
// Modding Bibliothek: findet Mods auf GitHub und GitLab über das Topic „astrieos-mod“.
//   Installierbar ist nur, was ein Release hat; installiert wird der Code dieses Release-Tags.
//   Suche, Releases und mod.json kommen direkt aus den APIs (CORS erlaubt). Die Zip-Downloads blockieren
//   beide für Browser (GitHub: kein CORS auf codeload, GitLab: 406), darum laufen sie über /__mod-quelle/…
//   (Netlify-Proxy, siehe netlify.toml).
(() => {
    const neu = (tag, klasse, text) => {
        const element = document.createElement(tag);
        if (klasse) element.className = klasse;
        if (text !== undefined) element.textContent = text;
        return element;
    };

    const knopf = (text, klasse, aktion) => {
        const button = neu('button', klasse, text);
        button.type = 'button';
        if (aktion) button.addEventListener('click', aktion);
        return button;
    };

    const oeffnen = url => window.open(url, '_blank', 'noopener,noreferrer');

    // Platzhalter-Cover: Farbverlauf aus dem Namen + erster Buchstabe.
    const platzhalter = (element, name) => {
        let hash = 0;
        for (const zeichen of name) hash = (hash * 31 + zeichen.codePointAt(0)) | 0;
        const farbton = Math.abs(hash) % 360;
        element.classList.add('ist-platzhalter');
        element.style.setProperty('--farbton', farbton);
        element.textContent = [...name.trim()][0]?.toUpperCase() || '?';
    };

    const coverBild = (element, url, name) => {
        if (!url) return platzhalter(element, name);
        const bild = neu('img');
        bild.alt = '';
        bild.loading = 'lazy';
        bild.decoding = 'async';
        bild.referrerPolicy = 'no-referrer';
        bild.addEventListener('error', () => { bild.remove(); platzhalter(element, name); }, { once: true });
        bild.src = url;
        element.append(bild);
    };

    // ================================================================== Mod Loader

    const ModLoader = {
        _wurzel: null,
        _ziehen: null,
        _spaeter: false,

        mount(root, signal) {
            const wurzel = root.querySelector('.Modl');
            if (!wurzel) return;
            this._wurzel = wurzel;
            const render = () => this.render();
            window.addEventListener('astrie-mods-changed', render, { signal });
            wurzel.querySelector('[data-modl-bibliothek]')?.addEventListener('click', () => window.openModBibliothek?.(), { signal });
            this._bindZiehen(wurzel.querySelector('[data-modl-liste]'), signal);
            signal.addEventListener('abort', () => { if (this._wurzel === wurzel) this._wurzel = null; });
            render();
            window.AstrieMods?.init().then(render);
        },

        render() {
            const wurzel = this._wurzel;
            if (!wurzel) return;
            if (this._ziehen) { this._spaeter = true; return; }
            const mods = window.AstrieMods?.liste() || [];
            const liste = wurzel.querySelector('[data-modl-liste]');
            wurzel.querySelector('[data-modl-leer]').hidden = mods.length > 0;
            const aktiv = mods.filter(e => e.paket.aktiv).length;
            wurzel.querySelector('[data-modl-zahl]').textContent = mods.length ? `${aktiv} von ${mods.length} an` : '';

            // Fokus nach dem Neuzeichnen wiederherstellen (z. B. nach ↑ ↓).
            const fokus = document.activeElement?.closest?.('.Modl-zeile') && {
                mod: document.activeElement.closest('.Modl-zeile').dataset.mod,
                aktion: document.activeElement.dataset.aktion
            };
            liste.replaceChildren(...mods.map((eintrag, index) => this._zeile(eintrag, index, mods.length)));
            if (fokus) {
                const zeile = liste.querySelector(`.Modl-zeile[data-mod="${CSS.escape(fokus.mod)}"]`);
                const ziel = zeile?.querySelector(`[data-aktion="${fokus.aktion}"]:not(:disabled)`) || zeile?.querySelector('[data-aktion="schalter"]');
                ziel?.focus();
            }
        },

        _zeile(eintrag, index, anzahl) {
            const mods = window.AstrieMods;
            const { manifest, quelle } = eintrag.paket;
            const zeile = neu('li', 'Modl-zeile');
            zeile.dataset.mod = eintrag.id;
            zeile.dataset.zustand = eintrag.zustand;
            zeile.draggable = true;

            const griff = neu('span', 'Modl-griff', '⠿');
            griff.setAttribute('aria-hidden', 'true');
            griff.title = 'Ziehen zum Verschieben';
            const nummer = neu('span', 'Modl-nr', String(index + 1));
            const cover = neu('span', 'Modl-cover');
            coverBild(cover, mods.coverUrl(eintrag.id), manifest.name);

            const info = neu('div', 'Modl-info');
            const herkunft = (quelle ? ` · ${quelle.plattform === 'github' ? 'GitHub' : 'GitLab'}` : '')
                + (eintrag.paket.modpack ? ` · Modpack „${eintrag.paket.modpack.name}“` : '');
            info.append(
                neu('strong', '', manifest.name),
                neu('small', '', `${manifest.version} · ${mods.SPRACHEN[manifest.sprache]} · ${manifest.autor}${herkunft}`),
                neu('span', 'Modl-status', eintrag.status)
            );

            const schalter = knopf('', 'Modl-schalter', () => mods.setAktiv(eintrag.id, !eintrag.paket.aktiv));
            schalter.dataset.aktion = 'schalter';
            schalter.setAttribute('role', 'switch');
            schalter.setAttribute('aria-checked', String(Boolean(eintrag.paket.aktiv)));
            schalter.setAttribute('aria-label', `${manifest.name} ${eintrag.paket.aktiv ? 'ausschalten' : 'einschalten'}`);
            schalter.append(neu('span'));

            const hoch = knopf('↑', 'Modl-pfeil', () => mods.verschieben(eintrag.id, index - 1));
            hoch.dataset.aktion = 'hoch';
            hoch.disabled = index === 0;
            hoch.setAttribute('aria-label', `${manifest.name} nach oben`);
            const runter = knopf('↓', 'Modl-pfeil', () => mods.verschieben(eintrag.id, index + 1));
            runter.dataset.aktion = 'runter';
            runter.disabled = index === anzahl - 1;
            runter.setAttribute('aria-label', `${manifest.name} nach unten`);
            const pfeile = neu('span', 'Modl-pfeile');
            pfeile.append(hoch, runter);

            const entfernen = knopf('Löschen', 'Modl-loeschen', async () => {
                const ok = window.Popup?.confirm
                    ? await window.Popup.confirm(`„${manifest.name}“ und alle gespeicherten Daten der Mod löschen?`, { title: 'Mod löschen', confirmLabel: 'Löschen', danger: true, type: 'warning' })
                    : window.confirm(`„${manifest.name}“ löschen?`);
                if (ok) mods.entfernen(eintrag.id);
            });
            entfernen.dataset.aktion = 'loeschen';

            zeile.append(griff, nummer, cover, info, schalter, pfeile, entfernen);
            return zeile;
        },

        // Ziehen & Ablegen. Die Zielposition zählt ohne die gezogene Zeile – genau so erwartet es verschieben().
        _bindZiehen(liste, signal) {
            const markierung = () => liste.querySelectorAll('.ist-ziel-vor, .ist-ziel-nach').forEach(z => z.classList.remove('ist-ziel-vor', 'ist-ziel-nach'));
            const zielIndex = y => {
                const zeilen = [...liste.querySelectorAll('.Modl-zeile')].filter(z => z.dataset.mod !== this._ziehen);
                const index = zeilen.findIndex(z => {
                    const r = z.getBoundingClientRect();
                    return y < r.top + r.height / 2;
                });
                return { zeilen, index: index < 0 ? zeilen.length : index };
            };
            const ende = () => {
                markierung();
                liste.querySelector('.ist-gezogen')?.classList.remove('ist-gezogen');
                this._ziehen = null;
                if (this._spaeter) { this._spaeter = false; this.render(); }
            };
            liste.addEventListener('dragstart', event => {
                const zeile = event.target.closest?.('.Modl-zeile');
                if (!zeile) return;
                this._ziehen = zeile.dataset.mod;
                zeile.classList.add('ist-gezogen');
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', zeile.dataset.mod);
            }, { signal });
            liste.addEventListener('dragover', event => {
                if (!this._ziehen) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                markierung();
                const { zeilen, index } = zielIndex(event.clientY);
                if (zeilen[index]) zeilen[index].classList.add('ist-ziel-vor');
                else zeilen[zeilen.length - 1]?.classList.add('ist-ziel-nach');
            }, { signal });
            liste.addEventListener('drop', event => {
                if (!this._ziehen) return;
                event.preventDefault();
                const id = this._ziehen;
                const { index } = zielIndex(event.clientY);
                ende();
                window.AstrieMods.verschieben(id, index);
            }, { signal });
            liste.addEventListener('dragend', ende, { signal });
        }
    };

    // ================================================================== Modding Bibliothek

    const ModBibliothek = {
        TOPIC: 'astrieos-mod',
        // Kategorien = weitere Topics „astrieos-<name>“.
        KATEGORIEN: {
            effekte: 'Effekte', sound: 'Sound', design: 'Design', werkzeug: 'Werkzeug',
            spiel: 'Spiel', osu: 'osu!', spass: 'Spaß', untertitel: 'Untertitel'
        },
        CACHE_KEY: 'astrieos.modBibliothek.v1',
        LISTE_MS: 10 * 60 * 1000,
        DETAIL_MS: 6 * 60 * 60 * 1000,
        TIMEOUT_MS: 15000,
        PARALLEL: 4,
        PROXY: '/__mod-quelle/',

        _wurzel: null,
        _signal: null,
        repos: [],
        filter: { text: '', plattform: 'alle', tag: '' },
        _meldungen: {},
        _githubGesperrtBis: 0,
        _laedt: false,

        mount(root, signal) {
            const wurzel = root.querySelector('.Modb');
            if (!wurzel) return;
            this._wurzel = wurzel;
            this._signal = signal;
            signal.addEventListener('abort', () => { if (this._wurzel === wurzel) this._wurzel = this._signal = null; });

            wurzel.querySelector('[data-modb-kategorien]').textContent =
                Object.keys(this.KATEGORIEN).map(k => `astrieos-${k}`).join(', ');
            const suche = wurzel.querySelector('[data-modb-suche]');
            suche.addEventListener('input', () => { this.filter.text = suche.value.trim().toLowerCase(); this._renderRaster(); }, { signal });
            wurzel.querySelectorAll('[data-modb-plattform]').forEach(button => button.addEventListener('click', () => {
                this.filter.plattform = button.dataset.modbPlattform;
                wurzel.querySelectorAll('[data-modb-plattform]').forEach(b => b.setAttribute('aria-checked', String(b === button)));
                this._renderRaster();
            }, { signal }));
            wurzel.querySelector('[data-modb-neu]').addEventListener('click', () => this.laden(true), { signal });
            const hilfe = wurzel.querySelector('[data-modb-hilfe]');
            hilfe.addEventListener('click', () => {
                const text = wurzel.querySelector('[data-modb-hilfe-text]');
                text.hidden = !text.hidden;
                hilfe.setAttribute('aria-expanded', String(!text.hidden));
            }, { signal });
            // Installiert/Update-Anzeige aktuell halten.
            window.addEventListener('astrie-mods-changed', () => this._renderRaster(), { signal });

            this.laden(false);
        },

        /** Für die TV-Ansicht (JavaScript/TV/TV_ansichten.js): laden ohne Fenster. Ein Platzhalter-Element hält
         *  das Nachladen der Details am Laufen; jede neue Karte meldet „astrie-modb-aktualisiert“. */
        tvLaden() {
            if (!this._wurzel) this._wurzel = neu('div');
            return this.laden(false);
        },

        // ------------------------------------------------------------ Laden

        async laden(erzwingen) {
            if (this._laedt) { this._renderRaster(); return; }
            this._laedt = true;
            const signal = this._signal; // das Fenster, für das geladen wird – es kann mittendrin zugehen
            const cache = this._cache();
            try {
                if (!erzwingen && cache.liste && Date.now() - cache.liste.zeit < this.LISTE_MS) {
                    this.repos = cache.liste.repos;
                } else {
                    this._status('Suche Mods auf GitHub und GitLab …');
                    this._meldungen = {};
                    const [github, gitlab] = await Promise.allSettled([this._githubListe(), this._gitlabListe()]);
                    if (signal?.aborted) return; // nichts merken: Abgebrochen heißt nicht „keine Mods“
                    const alt = cache.liste?.repos || [];
                    const nimm = (ergebnis, plattform) => {
                        if (ergebnis.status === 'fulfilled') return ergebnis.value;
                        this._meldungen[plattform] = ergebnis.reason?.message || String(ergebnis.reason);
                        return alt.filter(r => r.plattform === plattform); // lieber alte Daten als gar keine
                    };
                    this.repos = [...nimm(github, 'github'), ...nimm(gitlab, 'gitlab')]
                        .sort((a, b) => (b.aktualisiert || '').localeCompare(a.aktualisiert || ''));
                    this._speichern({ ...cache, liste: { zeit: Object.keys(this._meldungen).length ? 0 : Date.now(), repos: this.repos } }); // 0: beim nächsten Öffnen neu versuchen
                }
                this.repos.forEach(repo => {
                    const detail = cache.details?.[repo.schluessel];
                    repo.detail = !erzwingen && detail && detail.stand === repo.aktualisiert && Date.now() - detail.zeit < this.DETAIL_MS ? detail : null;
                });
                this._renderTags();
                this._renderRaster();
                await this._detailsLaden(signal);
            } finally {
                this._laedt = false;
                if (signal?.aborted && this._wurzel) this.laden(false); // inzwischen neu geöffnet
                else {
                    this._renderRaster();
                    window.dispatchEvent(new CustomEvent('astrie-modb-aktualisiert'));
                }
            }
        },

        async _detailsLaden(signal) {
            const offen = this.repos.filter(r => !r.detail);
            const arbeiter = Array.from({ length: Math.min(this.PARALLEL, offen.length) }, async () => {
                while (offen.length && this._wurzel && !signal?.aborted) {
                    const repo = offen.shift();
                    try {
                        const detail = await this._detail(repo);
                        if (signal?.aborted) return;
                        repo.detail = detail;
                        if (!repo.detail.unvollstaendig) {
                            const cache = this._cache();
                            cache.details = { ...cache.details, [repo.schluessel]: repo.detail };
                            this._speichern(cache);
                        }
                    } catch (error) {
                        if (signal?.aborted) return;
                        repo.detail = { fehler: error.message, release: null, manifest: null, unvollstaendig: true };
                    }
                    this._renderKarte(repo);
                }
            });
            await Promise.all(arbeiter);
        },

        async _detail(repo) {
            const detail = { stand: repo.aktualisiert, zeit: Date.now(), release: null, manifest: null };
            try {
                detail.release = repo.plattform === 'github' ? await this._githubRelease(repo) : await this._gitlabRelease(repo);
            } catch (error) {
                detail.releaseFehler = error.message;
                detail.unvollstaendig = true;
            }
            // mod.json vom Release-Tag (sonst vom Standard-Zweig, nur für Anzeige/Cover).
            detail.ref = detail.release?.tag || repo.standardZweig;
            try {
                detail.manifest = await this._manifest(repo, detail.ref);
            } catch (error) {
                // Kaputter Inhalt bleibt bis zum nächsten Release so. Alles andere (Netz, Server) beim nächsten Öffnen neu versuchen.
                detail.manifestFehler = error.inhalt ? error.message : 'Die mod.json war gerade nicht erreichbar.';
                if (!error.inhalt) detail.unvollstaendig = true;
            }
            return detail;
        },

        // ------------------------------------------------------------ GitHub

        async _githubListe() {
            const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(`topic:${this.TOPIC}`)}&sort=updated&per_page=50`;
            const daten = await this._json(url, 'github');
            return (daten.items || []).map(r => ({
                schluessel: `github:${r.full_name}`,
                plattform: 'github',
                repo: r.full_name,
                name: r.name,
                beschreibung: r.description || '',
                autor: r.owner?.login || '',
                sterne: r.stargazers_count || 0,
                topics: r.topics || [],
                url: r.html_url,
                standardZweig: r.default_branch || 'main',
                aktualisiert: r.pushed_at || r.updated_at || '',
                avatar: ''
            })).filter(r => /^[\w.-]+\/[\w.-]+$/.test(r.repo) && r.url?.startsWith('https://github.com/'));
        },

        async _githubRelease(repo) {
            if (Date.now() < this._githubGesperrtBis) throw new Error(this._limitText());
            try {
                const r = await this._json(`https://api.github.com/repos/${repo.repo}/releases/latest`, 'github');
                return { tag: r.tag_name, name: r.name || r.tag_name, datum: r.published_at || '', url: r.html_url };
            } catch (error) {
                if (error.status === 404) return null; // kein Release
                throw error;
            }
        },

        // ------------------------------------------------------------ GitLab

        async _gitlabListe() {
            const url = `https://gitlab.com/api/v4/projects?topic=${encodeURIComponent(this.TOPIC)}&order_by=last_activity_at&sort=desc&per_page=50`;
            const daten = await this._json(url, 'gitlab');
            return (Array.isArray(daten) ? daten : []).map(p => ({
                schluessel: `gitlab:${p.id}`,
                plattform: 'gitlab',
                repo: p.path_with_namespace,
                projektId: p.id,
                name: p.name,
                beschreibung: p.description || '',
                autor: p.namespace?.name || p.namespace?.path || '',
                sterne: p.star_count || 0,
                topics: p.topics || p.tag_list || [],
                url: p.web_url,
                standardZweig: p.default_branch || 'main',
                aktualisiert: p.last_activity_at || '',
                avatar: /^https:\/\/gitlab\.com\//.test(p.avatar_url || '') ? p.avatar_url : ''
            })).filter(p => Number.isInteger(p.projektId) && p.url?.startsWith('https://gitlab.com/'));
        },

        async _gitlabRelease(repo) {
            const liste = await this._json(`https://gitlab.com/api/v4/projects/${repo.projektId}/releases?per_page=1&order_by=released_at&sort=desc`, 'gitlab');
            const r = Array.isArray(liste) ? liste[0] : null;
            if (!r?.tag_name) return null;
            return { tag: r.tag_name, name: r.name || r.tag_name, datum: r.released_at || '', url: r._links?.self || `${repo.url}/-/releases` };
        },

        // ------------------------------------------------------------ mod.json, Cover, Download

        async _manifest(repo, ref) {
            const url = repo.plattform === 'github'
                ? `https://raw.githubusercontent.com/${repo.repo}/${this._refPfad(ref)}/mod.json`
                : `https://gitlab.com/api/v4/projects/${repo.projektId}/repository/files/mod.json/raw?ref=${encodeURIComponent(ref)}`;
            const antwort = await this._fetch(url);
            if (antwort.status === 404) return null;
            if (!antwort.ok) throw new Error(`mod.json: HTTP ${antwort.status}`);
            const text = await antwort.text();
            const kaputt = grund => Object.assign(new Error(grund), { inhalt: true });
            if (text.length > 64 * 1024) throw kaputt('mod.json ist zu groß.');
            let roh;
            try { roh = JSON.parse(text); } catch { throw kaputt('mod.json ist kein gültiges JSON.'); }
            if (!roh || typeof roh !== 'object') throw kaputt('mod.json ist kein gültiges JSON.');
            const t = (wert, max) => typeof wert === 'string' ? wert.trim().slice(0, max) : '';
            const mods = window.AstrieMods;
            const cover = t(roh.cover, 200).replace(/^\.?\//, '');
            return {
                id: t(roh.id, 64).toLowerCase(),
                name: t(roh.name, 60),
                version: t(roh.version, 20),
                autor: t(roh.autor, 60),
                beschreibung: t(roh.beschreibung, 300),
                sprache: mods?.SPRACHEN[t(roh.sprache, 8).toLowerCase()] ? t(roh.sprache, 8).toLowerCase() : '',
                erlaubnisse: Array.isArray(roh.erlaubnisse) ? roh.erlaubnisse.map(String).filter(e => mods?.ERLAUBNISSE[e]) : [],
                cover: cover && !cover.split('/').includes('..') && /\.(png|jpe?g|gif|webp|avif)$/i.test(cover) ? cover : ''
            };
        },

        _coverUrl(repo) {
            const { manifest, ref } = repo.detail || {};
            if (manifest?.cover && ref) {
                const pfad = manifest.cover.split('/').map(encodeURIComponent).join('/');
                return repo.plattform === 'github'
                    ? `https://raw.githubusercontent.com/${repo.repo}/${this._refPfad(ref)}/${pfad}`
                    : `${repo.url}/-/raw/${this._refPfad(ref)}/${pfad}`;
            }
            return repo.avatar || '';
        },

        _refPfad(ref) {
            return String(ref).split('/').map(encodeURIComponent).join('/');
        },

        _downloadUrl(repo, tag) {
            if (repo.plattform === 'github') return `${this.PROXY}github/${repo.repo}/zip/refs/tags/${this._refPfad(tag)}`;
            return `${this.PROXY}gitlab/${repo.projektId}/${encodeURIComponent(tag)}`;
        },

        async installieren(repo, button) {
            const release = repo.detail?.release;
            if (!release || !window.AstrieMods) return;
            const text = button.textContent;
            button.disabled = true;
            button.textContent = 'Lädt …';
            const meldung = window.Benachrichtigungen?.zeigen({
                titel: `${repo.name} wird geladen …`,
                text: `Release ${release.tag} von ${repo.plattform === 'gitlab' ? 'GitLab' : 'GitHub'}`,
                quelle: 'Modding Bibliothek',
                icon: this._coverUrl(repo),
                fortschritt: 'unbestimmt',
                ton: false
            });
            const fortschritt = (geladen, gesamt) => {
                const mb = zahl => (zahl / 1048576).toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: 1 });
                window.Benachrichtigungen?.aktualisieren(meldung, gesamt
                    ? { fortschritt: geladen / gesamt, fortschrittText: `${mb(geladen)} von ${mb(gesamt)} MB` }
                    : { fortschritt: 'unbestimmt', fortschrittText: `${mb(geladen)} MB` });
            };
            try {
                // Kein festes Zeitlimit (große Mods brauchen länger) – abgebrochen wird nur, wenn 60 s lang nichts ankommt.
                const stillstand = new AbortController();
                let wecker = null;
                const nochDa = () => {
                    clearTimeout(wecker);
                    wecker = setTimeout(() => stillstand.abort(new DOMException('Zeitüberschreitung', 'TimeoutError')), 60000);
                };
                nochDa();
                const antwort = await fetch(this._downloadUrl(repo, release.tag), { signal: stillstand.signal });
                const typ = antwort.headers.get('content-type') || '';
                if (!antwort.ok || typ.includes('text/html')) {
                    if (typ.includes('text/html')) {
                        throw new Error('Downloads laufen über einen Proxy (/__mod-quelle). Selbst gehostet geht das mit dem AstrieOS-Server (Werkzeuge/Server) oder „netlify dev“, nicht mit einem einfachen statischen Server.');
                    }
                    if (antwort.status === 404) throw new Error(`Release ${release.tag} wurde nicht gefunden.`);
                    throw new Error(`Download fehlgeschlagen (HTTP ${antwort.status}).`);
                }
                const blob = await this._lesenBis(antwort, AstrieMods.GRENZEN.modpackBytes, (geladen, gesamt) => { nochDa(); fortschritt(geladen, gesamt); })
                    .finally(() => clearTimeout(wecker));
                window.Benachrichtigungen?.aktualisieren(meldung, { titel: `${repo.name} wird installiert …`, fortschritt: 'unbestimmt', fortschrittText: '' });
                const datei = new File([blob], `${repo.name}-${release.tag}.zip`, { type: 'application/zip' });
                const id = await AstrieMods.installieren(datei, {
                    quelle: { plattform: repo.plattform, repo: repo.repo, tag: release.tag, url: repo.url }
                });
                const name = AstrieMods.mods.get(id)?.paket.manifest.name || repo.name;
                if (id && meldung) {
                    window.Benachrichtigungen.aktualisieren(meldung, { fertig: true, typ: 'erfolg', titel: 'Mod installiert', text: `„${name}“ ${release.tag} ist installiert.`, fortschrittText: 'Fertig' });
                } else if (id) {
                    window.Popup?.toast?.(`„${name}“ ${release.tag} ist installiert.`, { title: 'Mod installiert', type: 'success' });
                } else {
                    window.Benachrichtigungen?.loeschen(meldung);
                }
            } catch (error) {
                console.warn('[Modding Bibliothek] Installation fehlgeschlagen:', error);
                const grund = error.name === 'TimeoutError' ? 'Der Download ist hängen geblieben (60 Sekunden lang kamen keine Daten).' : error.message;
                if (meldung) {
                    window.Benachrichtigungen.aktualisieren(meldung, { fertig: true, typ: 'fehler', titel: 'Mod konnte nicht installiert werden', text: grund, fortschritt: null, dauer: 9000 });
                } else {
                    window.Popup?.alert?.(grund, { title: 'Mod konnte nicht installiert werden', type: 'error' });
                }
            } finally {
                button.disabled = false;
                button.textContent = text;
                this._renderKarte(repo);
            }
        },

        // Antwort lesen, aber höchstens `max` Bytes (Content-Length kann fehlen).
        async _lesenBis(antwort, max, beiFortschritt) {
            const gesamt = Number(antwort.headers.get('content-length')) || 0;
            const zuGross = () => new Error(`Das Paket ist größer als ${AstrieMods._groesseText(max)}.`);
            if (gesamt > max) throw zuGross();
            if (!antwort.body) return antwort.blob();
            const reader = antwort.body.getReader();
            let teile = [];
            let summe = 0;
            let seitBlob = 0;
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                summe += value.byteLength;
                beiFortschritt?.(summe, gesamt);
                if (summe > max) {
                    reader.cancel().catch(() => {});
                    throw zuGross();
                }
                teile.push(value);
                // Alle 64 MB zu einem Blob zusammenfassen – der Browser kann ihn auf die Festplatte auslagern,
                // statt mehrere GB Einzelteile im Arbeitsspeicher zu halten.
                seitBlob += value.byteLength;
                if (seitBlob >= 64 * 1024 * 1024) {
                    teile = [new Blob(teile)];
                    seitBlob = 0;
                }
            }
            return new Blob(teile, { type: 'application/zip' });
        },

        // ------------------------------------------------------------ Netz

        _fetch(url, optionen = {}) {
            const signale = [this._signal, AbortSignal.timeout?.(this.TIMEOUT_MS)].filter(Boolean);
            const signal = signale.length > 1 && AbortSignal.any ? AbortSignal.any(signale) : signale[0];
            return fetch(url, { ...optionen, signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        },

        async _json(url, plattform) {
            const headers = plattform === 'github' ? { Accept: 'application/vnd.github+json' } : {};
            let antwort;
            try {
                antwort = await this._fetch(url, { headers });
            } catch (error) {
                if (error.name === 'AbortError' && this._signal?.aborted) throw error;
                throw new Error(error.name === 'TimeoutError' ? 'antwortet nicht' : 'nicht erreichbar (offline?)');
            }
            if (plattform === 'github' && (antwort.status === 403 || antwort.status === 429) && antwort.headers.get('x-ratelimit-remaining') === '0') {
                this._githubGesperrtBis = Number(antwort.headers.get('x-ratelimit-reset')) * 1000 || Date.now() + 60000;
                throw new Error(this._limitText());
            }
            if (!antwort.ok) {
                const error = new Error(`HTTP ${antwort.status}`);
                error.status = antwort.status;
                throw error;
            }
            return antwort.json();
        },

        _limitText() {
            const zeit = new Date(this._githubGesperrtBis).toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' });
            return `GitHub-Limit erreicht, wieder ab ${zeit}`;
        },

        _cache() {
            try { return JSON.parse(localStorage.getItem(this.CACHE_KEY)) || {}; } catch { return {}; }
        },

        _speichern(cache) {
            // Details von Repos, die es nicht mehr gibt, nicht ewig mitschleppen.
            const schluessel = new Set(this.repos.map(r => r.schluessel));
            if (cache.details) cache.details = Object.fromEntries(Object.entries(cache.details).filter(([k]) => schluessel.has(k)));
            try { localStorage.setItem(this.CACHE_KEY, JSON.stringify(cache)); } catch { /* Speicher voll: ohne Cache weiter */ }
        },

        // ------------------------------------------------------------ Anzeige

        _status(text) {
            const status = this._wurzel?.querySelector('[data-modb-status]');
            if (status) status.textContent = text;
        },

        _kategorien(repo) {
            return repo.topics
                .filter(t => t.startsWith('astrieos-') && t !== this.TOPIC)
                .map(t => t.slice('astrieos-'.length))
                .filter(Boolean);
        },

        _renderTags() {
            const leiste = this._wurzel?.querySelector('[data-modb-tags]');
            if (!leiste) return;
            const alle = [...new Set(this.repos.flatMap(r => this._kategorien(r)))].sort();
            if (this.filter.tag && !alle.includes(this.filter.tag)) this.filter.tag = '';
            leiste.hidden = !alle.length;
            const chip = (tag, text) => {
                const button = knopf(text, 'Modb-tag', () => {
                    this.filter.tag = tag;
                    this._renderTags();
                    this._renderRaster();
                });
                button.setAttribute('aria-pressed', String(this.filter.tag === tag));
                return button;
            };
            leiste.replaceChildren(chip('', 'Alle'), ...alle.map(tag => chip(tag, this.KATEGORIEN[tag] || tag)));
        },

        _sichtbar() {
            const { text, plattform, tag } = this.filter;
            return this.repos.filter(repo => {
                if (plattform !== 'alle' && repo.plattform !== plattform) return false;
                if (tag && !this._kategorien(repo).includes(tag)) return false;
                if (!text) return true;
                const m = repo.detail?.manifest;
                return [repo.name, repo.repo, repo.beschreibung, repo.autor, m?.name, m?.beschreibung, ...repo.topics]
                    .some(feld => String(feld || '').toLowerCase().includes(text));
            });
        },

        _renderRaster() {
            const raster = this._wurzel?.querySelector('[data-modb-raster]');
            if (!raster) return;
            const sichtbar = this._sichtbar();
            raster.replaceChildren(...sichtbar.map(repo => this._karte(repo)));

            const teile = [];
            if (this._laedt && !this.repos.length) teile.push('Suche Mods auf GitHub und GitLab …');
            else if (!this.repos.length) teile.push(`Noch keine Mods gefunden. Repos mit dem Topic „${this.TOPIC}“ erscheinen hier – siehe „Mod veröffentlichen“.`);
            else if (!sichtbar.length) teile.push('Keine Mod passt zur Suche.');
            else teile.push(`${sichtbar.length} ${sichtbar.length === 1 ? 'Mod' : 'Mods'}`);
            const namen = { github: 'GitHub', gitlab: 'GitLab' };
            Object.entries(this._meldungen).forEach(([plattform, text]) => teile.push(`${namen[plattform]}: ${text}`));
            this._status(teile.join(' · '));
        },

        _renderKarte(repo) {
            window.dispatchEvent(new CustomEvent('astrie-modb-aktualisiert', { detail: { repo: repo.schluessel } }));
            const alt = this._wurzel?.querySelector(`.Modb-karte[data-repo="${CSS.escape(repo.schluessel)}"]`);
            alt?.replaceWith(this._karte(repo));
        },

        _karte(repo) {
            const detail = repo.detail;
            const manifest = detail?.manifest;
            const release = detail?.release;
            const name = manifest?.name || repo.name;
            const mods = window.AstrieMods;

            const karte = neu('article', 'Modb-karte');
            karte.dataset.repo = repo.schluessel;

            const cover = neu('div', 'Modb-cover');
            coverBild(cover, detail ? this._coverUrl(repo) : repo.avatar, name);
            const plattform = neu('span', 'Modb-plattform', repo.plattform === 'github' ? 'GitHub' : 'GitLab');
            cover.append(plattform);

            const inhalt = neu('div', 'Modb-inhalt');
            const titel = neu('h3', '', name);
            const meta = [
                manifest?.autor || repo.autor,
                repo.sterne ? `★ ${repo.sterne}` : '',
                manifest?.sprache ? mods.SPRACHEN[manifest.sprache] : '',
                release ? release.tag : ''
            ].filter(Boolean).join(' · ');
            inhalt.append(titel, neu('p', 'Modb-meta', meta));
            const beschreibung = manifest?.beschreibung || repo.beschreibung;
            if (beschreibung) inhalt.append(neu('p', 'Modb-beschreibung', beschreibung));

            const kategorien = this._kategorien(repo);
            if (kategorien.length) {
                const chips = neu('div', 'Modb-chips');
                kategorien.forEach(k => chips.append(neu('span', 'Modb-chip', this.KATEGORIEN[k] || k)));
                inhalt.append(chips);
            }
            if (manifest?.erlaubnisse.length) {
                inhalt.append(neu('p', 'Modb-erlaubnisse', `Darf: ${manifest.erlaubnisse.map(e => mods.ERLAUBNISSE[e].name).join(', ')}`));
            }

            const aktionen = neu('div', 'Modb-aktionen');
            aktionen.append(this._installKnopf(repo));
            const ref = release?.tag || repo.standardZweig;
            const quellcode = repo.plattform === 'github'
                ? `${repo.url}/tree/${this._refPfad(ref)}`
                : `${repo.url}/-/tree/${this._refPfad(ref)}`;
            const ansehen = knopf('Quellcode ansehen', 'Modb-knopf Modb-knopf-leise', () => oeffnen(quellcode));
            ansehen.title = `${repo.repo} (${ref}) auf ${repo.plattform === 'github' ? 'GitHub' : 'GitLab'} öffnen`;
            aktionen.append(ansehen);
            inhalt.append(aktionen);

            const hinweis = this._hinweis(repo);
            if (hinweis) inhalt.append(neu('p', 'Modb-hinweis', hinweis));

            karte.append(cover, inhalt);
            return karte;
        },

        _installKnopf(repo) {
            const detail = repo.detail;
            const release = detail?.release;
            const manifest = detail?.manifest;
            const button = knopf('', 'Modb-knopf');
            if (!detail) {
                button.textContent = 'Prüfe Release …';
                button.disabled = true;
                return button;
            }
            if (!release) {
                button.textContent = detail.releaseFehler ? 'Release unbekannt' : 'Kein Release';
                button.disabled = true;
                button.title = detail.releaseFehler || 'Installierbar sind nur Mods mit einem Release.';
                return button;
            }
            if (!manifest) {
                button.textContent = detail.unvollstaendig ? 'mod.json unbekannt' : 'Keine mod.json';
                button.disabled = true;
                return button;
            }
            const installiert = manifest.id && window.AstrieMods?.mods.get(manifest.id);
            const aktuell = installiert && (installiert.paket.quelle?.tag === release.tag
                || (!installiert.paket.quelle && installiert.paket.manifest.version === manifest.version));
            if (aktuell) {
                button.textContent = 'Installiert';
                button.disabled = true;
                return button;
            }
            button.textContent = installiert ? `Update auf ${release.tag}` : 'Installieren';
            button.addEventListener('click', () => this.installieren(repo, button));
            return button;
        },

        _hinweis(repo) {
            const detail = repo.detail;
            if (!detail) return '';
            if (detail.releaseFehler) return detail.releaseFehler;
            if (detail.release && !detail.manifest) {
                return detail.manifestFehler || `Im Release ${detail.release.tag} liegt keine mod.json im obersten Ordner.`;
            }
            if (detail.fehler) return detail.fehler;
            return '';
        }
    };

    window.ModLoader = ModLoader;
    window.ModBibliothek = ModBibliothek;
})();
