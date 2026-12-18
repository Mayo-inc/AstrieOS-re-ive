/* AstrieOS – Live-Daten (zurzeit: Wetter) für den Desktop und für Wallpaper.
 *
 *   LiveDaten.an / LiveDaten.setzen(true)      Hauptschalter, anfangs aus
 *   LiveDaten.ort / LiveDaten.ortSetzen(o)     { name, breite, laenge }, vom Nutzer gewählt, nie automatisch ermittelt
 *   LiveDaten.suchen('Hamburg')                → Vorschläge
 *   LiveDaten.wetter()                         → { grad, text, code, tag, wind, feuchte, ort } oder null
 *   LiveDaten.antwort(url)                     → { status, text }: beantwortet die Wetter-Anfrage eines Wallpapers
 *
 * Wallpaper haben kein Internet (CSP in Web_wallpaper.js). Fragen sie Open-Meteo, dann fragt AstrieOS an ihrer Stelle:
 * nur diese eine Adresse, nur bekannte Angaben und immer für den Ort des Nutzers. Was im Wallpaper als Ort steht, zählt nicht.
 * So kann ein Wallpaper über die Anfrage nichts nach außen schicken. Open-Meteo sieht nur den Ort, auf etwa einen Kilometer gerundet. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const ns = () => window.Nutzerspeicher;
    const VORHERSAGE = 'https://api.open-meteo.com/v1/forecast', SUCHE = 'https://geocoding-api.open-meteo.com/v1/search';
    const FRISCH = 20 * 60000;

    /** Wettercodes der WMO, zusammengefasst */
    const CODES = [[0, 'Klar'], [1, 'Meist klar'], [2, 'Teils bewölkt'], [3, 'Bewölkt'], [48, 'Nebel'], [57, 'Nieselregen'], [61, 'Leichter Regen'], [67, 'Regen'], [77, 'Schnee'], [82, 'Schauer'], [86, 'Schneeschauer'], [99, 'Gewitter']];
    const wetterText = code => T((CODES.find(([bis]) => code <= bis) || CODES[3])[1]);

    /** Was ein Wallpaper bei Open-Meteo erfragen darf. Ort und alles Unbekannte fallen weg. */
    const ANGABEN = /^(current|current_weather|hourly|daily|minutely_15|timezone|timeformat|forecast_days|forecast_hours|past_days|past_hours|temperature_unit|wind_speed_unit|windspeed_unit|precipitation_unit)$/;
    const WERT = /^[a-z0-9_,/+]{1,700}$/i;

    const gefragt = new Map();          // Adresse → { zeit, antwort (Promise) }
    function holen(url) {
        const da = gefragt.get(url);
        if (da && Date.now() - da.zeit < FRISCH) return da.antwort;
        if (gefragt.size > 30) gefragt.clear();
        const antwort = fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(12000) }).then(async a => ({ status: a.status, text: (await a.text()).slice(0, 300000) }));
        gefragt.set(url, { zeit: Date.now(), antwort });
        antwort.then(a => { if (a.status !== 200) gefragt.delete(url); }, () => gefragt.delete(url));
        return antwort;
    }
    const rund = x => Math.round(Number(x) * 100) / 100;

    const LiveDaten = {
        get an() { return ns()?.getSetting?.('hintergrundLiveDaten', false) === true; },
        get ort() {
            const o = ns()?.getSetting?.('hintergrundOrt', null);
            return o && Number.isFinite(o.breite) && Number.isFinite(o.laenge) ? o : null;
        },
        setzen(an) { ns()?.setSetting?.('hintergrundLiveDaten', Boolean(an)); this._melden(); },
        ortSetzen(o) {
            ns()?.setSetting?.('hintergrundOrt', o ? { name: String(o.name).slice(0, 80), breite: rund(o.breite), laenge: rund(o.laenge) } : null);
            this._melden();
        },
        _melden() { window.dispatchEvent(new CustomEvent('astrie-live-daten')); },

        /** Orte mit diesem Namen, höchstens fünf */
        async suchen(name) {
            const frage = String(name || '').trim().slice(0, 80);
            if (frage.length < 2) return [];
            const { status, text } = await holen(`${SUCHE}?name=${encodeURIComponent(frage)}&count=5&format=json&language=${encodeURIComponent((document.documentElement.lang || 'de').slice(0, 2))}`);
            if (status !== 200) throw new Error(T('Die Ortssuche antwortet gerade nicht.'));
            return (JSON.parse(text).results || []).filter(o => Number.isFinite(o?.latitude) && Number.isFinite(o?.longitude))
                .map(o => ({ name: String(o.name), wo: [o.admin1, o.country].filter(Boolean).join(', '), breite: o.latitude, laenge: o.longitude }));
        },

        async wetter() {
            const o = this.ort;
            if (!this.an || !o) return null;
            const { status, text } = await holen(`${VORHERSAGE}?latitude=${o.breite}&longitude=${o.laenge}&current=temperature_2m,weather_code,is_day,wind_speed_10m,relative_humidity_2m&timezone=auto`);
            if (status !== 200) throw new Error(T('Das Wetter antwortet gerade nicht.'));
            const w = JSON.parse(text).current || {};
            return { grad: Math.round(w.temperature_2m), text: wetterText(w.weather_code), code: w.weather_code, tag: w.is_day === 1, wind: w.wind_speed_10m, feuchte: w.relative_humidity_2m, ort: o.name };
        },

        /** Anfrage eines Wallpapers. Alles andere als Wetter und Ortssuche bei Open-Meteo wird abgelehnt. */
        async antwort(adresse) {
            const o = this.ort, nein = { status: 403, text: '{"error":true}' };
            if (!this.an || !o) return nein;
            let u;
            try { u = new URL(String(adresse)); } catch { return nein; }
            const ziel = u.origin + u.pathname;
            // Die Ortssuche beantworten wir selbst: Es gibt immer nur den Ort des Nutzers.
            if (ziel === SUCHE) return { status: 200, text: JSON.stringify({ results: [{ id: 1, name: o.name, latitude: o.breite, longitude: o.laenge, country: '', country_code: '', admin1: '' }] }) };
            if (ziel !== VORHERSAGE) return nein;
            const neu = new URLSearchParams({ latitude: o.breite, longitude: o.laenge });
            for (const [k, w] of u.searchParams) if (ANGABEN.test(k) && WERT.test(w)) neu.append(k, w);
            return holen(`${VORHERSAGE}?${neu}`);
        }
    };
    window.LiveDaten = LiveDaten;
})();
