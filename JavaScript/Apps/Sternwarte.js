/* Sternwarte – der echte Himmel über dir: Sterne, Sternbilder, Planeten und Mond für deinen Ort und jede Uhrzeit.
 *
 * Desktop: Seitenleiste „Heute Nacht“ (Ort + Wetter, Mond, „Jetzt zu sehen“) und eine runde Himmelskarte
 *          (Zenit in der Mitte, Norden oben, Osten links) mit Zeitleiste von Sonnenunter- bis -aufgang.
 * Handy:   Hochhalten – Kompass und Lagesensor drehen die Ansicht mit (ohne Sensor: mit dem Finger ziehen).
 *          Unten ein Blatt mit dem, was im Zielkreis steht, und „Als Sternbild in Orbit“.
 * Rechnen: JavaScript/Apps/Astronomie.js. Sterne & Sternbilder: Res/Lib/himmel/himmel.json
 *          (aus d3-celestial, gebaut mit Werkzeuge/Sternwarte/himmel_bauen.py).
 * Ort: gespeichert als Einstellung „sternwarteOrt“, ohne Wahl geraten aus der Zeitzone. Ortssuche und Wetter
 *      kommen von Open-Meteo (Koordinaten auf 0,1° gerundet). Aussehen: ui/Ui_css/Sternwarte.css. */
(() => {
    const A = window.Astronomie;
    const { sin, cos, RAD } = A;
    const MIN = 60_000, STD = 3_600_000;
    const EINSTELLUNG_ORT = 'sternwarteOrt';
    const EINSTELLUNG_ANZEIGE = 'sternwarteAnzeige';

    // ------------------------------------------------------------------ Wissen

    const PLANETEN = {
        merkur: { name: 'Merkur', zeichen: '☿', farbe: '#d9cbb3', text: 'Der flinkste Planet – nur kurz nach Sonnenuntergang oder vor Sonnenaufgang tief am Horizont zu erwischen.' },
        venus: { name: 'Venus', zeichen: '♀', farbe: '#fff3d6', text: 'Abendstern oder Morgenstern: nach Sonne und Mond das Hellste am Himmel. Ihre dichten Wolken spiegeln das Sonnenlicht.' },
        mars: { name: 'Mars', zeichen: '♂', farbe: '#ff9a6b', text: 'Der rote Planet. Seine Farbe kommt von rostigem Staub auf der Oberfläche.' },
        jupiter: { name: 'Jupiter', zeichen: '♃', farbe: '#ffe2a8', text: 'Der größte Planet. Schon im Fernglas siehst du seine vier großen Monde als Pünktchen daneben.' },
        saturn: { name: 'Saturn', zeichen: '♄', farbe: '#f2dca0', text: 'Der Ringplanet. Für die Ringe reicht schon ein kleines Teleskop.' }
    };

    const STERNBILDER = {
        Ori: ['Orion, der Jäger', 'Die drei Sterne in der Mitte sind sein Gürtel – such sie zuerst. Darunter hängt sein Schwert mit dem Orionnebel.'],
        UMa: ['Großer Bär', 'Seine sieben hellsten Sterne sind der Große Wagen. Verlängere die hintere Kante fünfmal – dort steht der Polarstern.'],
        UMi: ['Kleiner Bär', 'Am Ende seiner Deichsel sitzt der Polarstern. Er steht fast genau über dem Nordpol, alles andere dreht sich um ihn.'],
        Cas: ['Kassiopeia, die Königin', 'Ein großes „W“ gegenüber vom Großen Wagen. Bei uns geht sie nie unter.'],
        Cyg: ['Schwan', 'Fliegt mitten durch die Milchstraße und heißt auch „Kreuz des Nordens“. Deneb am Schwanz gehört zum Sommerdreieck.'],
        Lyr: ['Leier', 'Klein, aber mit Wega, einem der hellsten Sterne. Wega, Deneb und Atair bilden das Sommerdreieck.'],
        Aql: ['Adler', 'Atair blitzt zwischen zwei schwächeren Sternen – er dreht sich in unter neun Stunden einmal um sich selbst.'],
        Sco: ['Skorpion', 'Mit dem roten Antares als Herz. Bei uns im Sommer nur knapp über dem Südhorizont.'],
        Leo: ['Löwe', 'Ein rückwärts gedrehtes Fragezeichen ist seine Mähne, Regulus sitzt am Ende. Das Frühlingssternbild schlechthin.'],
        Gem: ['Zwillinge', 'Kastor und Pollux sind die Köpfe der Zwillinge. Pollux ist der hellere, ein oranger Riese.'],
        Tau: ['Stier', 'Aldebaran ist sein rotes Auge, die Plejaden sitzen auf seinem Rücken, das „V“ im Gesicht sind die Hyaden.'],
        Aur: ['Fuhrmann', 'Ein großes Fünfeck mit der hellen, gelblichen Kapella. Im Winter steht er fast genau über dir.'],
        Per: ['Perseus, der Held', 'Hier liegt Algol, der „Dämonenstern“: Alle 2,9 Tage wird er für ein paar Stunden dunkler.'],
        And: ['Andromeda', 'Neben ihr schwebt die Andromeda-Galaxie – 2,5 Millionen Lichtjahre weit, das Fernste, was du ohne Fernglas sehen kannst.'],
        Peg: ['Pegasus, das Flügelpferd', 'Das große Herbstviereck ist sein Körper. Innen drin sieht man in der Stadt fast keinen Stern.'],
        Boo: ['Bärenhüter', 'Folge dem Bogen der Wagendeichsel – er führt zu Arktur, dem orangen, hellsten Stern des Nordhimmels.'],
        Vir: ['Jungfrau', 'Spica ist ihr blauweißer Stern. Dahinter liegen Tausende Galaxien – leider zu schwach fürs Auge.'],
        CMa: ['Großer Hund', 'Mit Sirius, dem hellsten Stern am Nachthimmel. Tief am Horizont funkelt er oft in allen Farben.'],
        CMi: ['Kleiner Hund', 'Fast nur Prokyon – mit Sirius und Beteigeuze bildet er das Wintersechseck… nein: das Winterdreieck.'],
        Cru: ['Kreuz des Südens', 'Das kleinste Sternbild und das Wahrzeichen des Südhimmels.'],
        Sgr: ['Schütze', 'Seine hellsten Sterne sehen aus wie eine Teekanne. Dahinter liegt das Zentrum der Milchstraße.'],
        Dra: ['Drache', 'Windet sich zwischen den beiden Bären. Vor 4800 Jahren war sein Stern Thuban der Polarstern.'],
        Her: ['Herkules', 'Im „Schlussstein“ hängt der Kugelsternhaufen M13 – über 300.000 Sterne auf einem Fleck.'],
        Cep: ['Kepheus, der König', 'Sieht aus wie ein Haus mit spitzem Dach, gleich neben Kassiopeia.'],
        Ari: ['Widder', 'Nur drei hellere Sterne, aber ein Tierkreiszeichen: Sonne, Mond und Planeten ziehen hier durch.'],
        Cnc: ['Krebs', 'Schwach, aber in der Mitte liegt die Krippe – ein Sternhaufen, der bei dunklem Himmel als Nebelfleck leuchtet.'],
        CrB: ['Nördliche Krone', 'Ein kleiner Halbkreis aus Sternen. Hier wartet T Coronae Borealis auf ihren nächsten Ausbruch.'],
        Del: ['Delphin', 'Klein und niedlich – er springt gleich neben dem Sommerdreieck.'],
        Cen: ['Zentaur', 'Hier liegt Alpha Centauri, das nächste Sternsystem – nur 4,4 Lichtjahre entfernt.'],
        Cet: ['Walfisch', 'Groß und schwach. Sein Stern Mira wird alle elf Monate hell und wieder unsichtbar.'],
        Eri: ['Eridanus, der Fluss', 'Ein langer Fluss aus Sternen, der bei Rigel im Orion entspringt.'],
        Oph: ['Schlangenträger', 'Das „13. Tierkreiszeichen“ – die Sonne zieht jedes Jahr durch ihn hindurch.'],
        Lep: ['Hase', 'Hockt zu Füßen des Orion und versteckt sich vor dem Großen Hund.'],
        Aqr: ['Wassermann', 'Ein Tierkreiszeichen aus schwachen Sternen, im Herbst tief im Süden.'],
        Cap: ['Steinbock', 'Ein großes, flaches Dreieck aus Sternen – im Spätsommer tief im Süden.'],
        Lib: ['Waage', 'Früher die Scheren des Skorpions – heute ein eigenes Tierkreiszeichen.'],
        Psc: ['Fische', 'Zwei Fische an einem langen Band. Hier liegt der Frühlingspunkt, an dem die Sonne im März steht.'],
        Hya: ['Wasserschlange', 'Das größte Sternbild am Himmel – sie windet sich über ein Viertel des Horizonts.'],
        Mon: ['Einhorn', 'Unsichtbar für die meisten, aber es liegt mitten im Wintersechseck in der Milchstraße.']
    };
    const LABEL_NAME = { UMa: 'Großer Wagen' };
    // Himmelsrichtungen auf der Karte (N, NO, O, SO, S, SW, W, NW) – je Sprache die üblichen Kürzel
    const KUERZEL = {
        de: ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'], en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
        es: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'], fr: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
        it: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'], 'pt-BR': ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'],
        pl: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], nl: ['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'],
        tr: ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'], ru: ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'],
        ja: ['北', '北東', '東', '南東', '南', '南西', '西', '北西'], ko: ['북', '북동', '동', '남동', '남', '남서', '서', '북서'],
        zh: ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
    };
    const kuerzel = () => KUERZEL[window.Sprache?.code] || KUERZEL.de;
    const BEKANNT = ['Ori', 'UMa', 'Cas', 'Cyg', 'Lyr', 'Leo', 'Sco', 'Gem', 'Tau', 'Aur', 'Peg', 'Boo', 'CMa', 'Sgr', 'Vir', 'Per', 'And', 'Cru', 'Aql', 'Cen', 'UMi', 'Her'];

    // Sterne: Bezeichnung → [deutscher Name, Lichtjahre, Text]
    const STERNE = {
        'α CMa': ['Sirius', 8.6, 'Der hellste Stern am Nachthimmel – und einer der nächsten.'],
        'α Car': ['Canopus', 310, 'Der zweithellste Stern, ein weißer Überriese am Südhimmel.'],
        'α Boo': ['Arktur', 37, 'Ein oranger Riese und der hellste Stern des Nordhimmels.'],
        'α Lyr': ['Wega', 25, 'Blauweiß und schnell drehend. In 12.000 Jahren wird sie unser Polarstern.'],
        'α Aur': ['Kapella', 43, 'Eigentlich vier Sterne: zwei gelbe Riesen und zwei rote Zwerge.'],
        'β Ori': ['Rigel', 860, 'Ein blauer Überriese, rund 100.000-mal so hell wie die Sonne.'],
        'α CMi': ['Prokyon', 11.5, 'Ganz nah – und mit einem winzigen Weißen Zwerg als Begleiter.'],
        'α Ori': ['Beteigeuze', 550, 'Roter Riese im Orion – so groß, dass er bis über die Marsbahn reichen würde.'],
        'α Aql': ['Atair', 17, 'Dreht sich so schnell, dass er am Äquator deutlich breiter ist.'],
        'α Tau': ['Aldebaran', 65, 'Das rote Auge des Stiers, ein oranger Riese.'],
        'α Vir': ['Spica', 250, 'Zwei heiße blaue Sterne, die sich in vier Tagen umkreisen.'],
        'α Sco': ['Antares', 550, 'Der „Gegen-Mars“: ein roter Überriese, fast so rot wie der Planet.'],
        'β Gem': ['Pollux', 34, 'Ein oranger Riese – und er hat einen eigenen Planeten.'],
        'α Gem': ['Kastor', 51, 'In Wahrheit sechs Sterne: drei Doppelsterne.'],
        'α PsA': ['Fomalhaut', 25, 'Der „einsame Stern des Herbstes“, tief im Süden.'],
        'α Cyg': ['Deneb', 2600, 'Einer der leuchtstärksten Sterne, die man mit bloßem Auge sieht.'],
        'α Leo': ['Regulus', 79, 'Das Herz des Löwen – er liegt fast genau auf der Sonnenbahn.'],
        'α UMi': ['Polarstern', 430, 'Steht fast genau über dem Nordpol – alle anderen Sterne drehen sich um ihn.'],
        'β Per': ['Algol', 90, 'Der „Dämonenstern“: Alle 2,9 Tage verdeckt ihn sein Begleiter für ein paar Stunden.'],
        'ζ UMa': ['Mizar', 83, 'Mit guten Augen siehst du daneben Alkor – der Augentest der Antike.'],
        'α UMa': ['Dubhe', 123, 'Einer der beiden „Zeigersterne“ zum Polarstern.'],
        'η UMa': ['Alkaid', 104, 'Das Ende der Wagendeichsel.'],
        'γ Ori': ['Bellatrix', 250, 'Die „Kriegerin“ – Orions linke Schulter.'],
        'ε Ori': ['Alnilam', 2000, 'Der mittlere der drei Gürtelsterne.'],
        'ζ Ori': ['Alnitak', 1200, 'Der östliche Gürtelstern. Gleich daneben liegt der Pferdekopfnebel.'],
        'δ Ori': ['Mintaka', 1200, 'Der westliche Gürtelstern, fast genau auf dem Himmelsäquator.'],
        'κ Ori': ['Saiph', 650, 'Orions rechtes Knie.'],
        'α And': ['Alpheratz', 97, 'Die Ecke, an der Andromeda und Pegasus sich treffen.'],
        'α Cas': ['Schedar', 230, 'Der hellste Stern im „W“ der Kassiopeia.'],
        'α Ari': ['Hamal', 66, 'Der hellste Stern im Widder.'],
        'β Leo': ['Denebola', 36, 'Der Schwanz des Löwen.'],
        'α Peg': ['Markab', 140, 'Eine Ecke des Herbstvierecks.'],
        'α Cen': ['Alpha Centauri', 4.4, 'Das nächste Sternsystem – das Licht ist nur gut vier Jahre unterwegs.'],
        'α Cru': ['Acrux', 320, 'Der Fuß des Kreuzes des Südens.'],
        'β Cen': ['Hadar', 390, 'Zeigt zusammen mit Alpha Centauri auf das Kreuz des Südens.'],
        'α Eri': ['Achernar', 140, 'Das Ende des Flusses Eridanus – und einer der plattesten Sterne überhaupt.']
    };

    const DEEP = [
        { id: 'plejaden', art: 'haufen', name: 'Plejaden', ra: 56.75, dec: 24.12, farbe: '#7ad7e8', zeichen: '7', zusatz: 'Siebengestirn',
          text: 'Ein junger Sternhaufen, 440 Lichtjahre entfernt. Mit bloßem Auge siehst du sechs oder sieben Sterne, im Fernglas Dutzende.', lj: 440 },
        { id: 'andromeda', art: 'galaxie', name: 'Andromeda-Galaxie', ra: 10.68, dec: 41.27, farbe: '#c9b8ff', zeichen: 'M31', zusatz: 'Nachbargalaxie',
          text: 'Unsere Nachbargalaxie mit rund einer Billion Sternen. Bei dunklem Himmel ein länglicher Nebelfleck.', lj: 2_500_000 },
        { id: 'orionnebel', art: 'nebel', name: 'Orionnebel', ra: 83.82, dec: -5.39, farbe: '#ff9ec8', zeichen: 'M42', zusatz: 'Sternentstehung',
          text: 'Eine Wolke, in der gerade neue Sterne entstehen. Im Fernglas ein grünlicher Schleier in Orions Schwert.', lj: 1350 }
    ];
    const ART_NAME = { planet: 'Planet', mond: 'Mond', stern: 'Stern', sternbild: 'Sternbild', haufen: 'Sternhaufen', galaxie: 'Galaxie', nebel: 'Gasnebel', sonne: 'Sonne' };

    // Ort ohne Standort: aus der Zeitzone raten
    const ORTE = {
        'Europe/Berlin': ['Berlin', 52.52, 13.40], 'Europe/Vienna': ['Wien', 48.21, 16.37], 'Europe/Zurich': ['Zürich', 47.37, 8.54],
        'Europe/Busingen': ['Zürich', 47.37, 8.54], 'Europe/Luxembourg': ['Luxemburg', 49.61, 6.13], 'Europe/London': ['London', 51.51, -0.13],
        'Europe/Paris': ['Paris', 48.86, 2.35], 'Europe/Amsterdam': ['Amsterdam', 52.37, 4.9], 'Europe/Brussels': ['Brüssel', 50.85, 4.35],
        'Europe/Rome': ['Rom', 41.9, 12.5], 'Europe/Madrid': ['Madrid', 40.42, -3.7], 'Europe/Warsaw': ['Warschau', 52.23, 21.01],
        'Europe/Prague': ['Prag', 50.08, 14.44], 'Europe/Stockholm': ['Stockholm', 59.33, 18.07], 'Europe/Oslo': ['Oslo', 59.91, 10.75],
        'Europe/Copenhagen': ['Kopenhagen', 55.68, 12.57], 'Europe/Helsinki': ['Helsinki', 60.17, 24.94], 'Europe/Istanbul': ['Istanbul', 41.01, 28.98],
        'Europe/Moscow': ['Moskau', 55.76, 37.62], 'Europe/Kyiv': ['Kyjiw', 50.45, 30.52], 'Europe/Kiev': ['Kyjiw', 50.45, 30.52],
        'Europe/Budapest': ['Budapest', 47.5, 19.04], 'Europe/Lisbon': ['Lissabon', 38.72, -9.14], 'Europe/Athens': ['Athen', 37.98, 23.73],
        'America/New_York': ['New York', 40.71, -74.01], 'America/Chicago': ['Chicago', 41.88, -87.63], 'America/Denver': ['Denver', 39.74, -104.99],
        'America/Los_Angeles': ['Los Angeles', 34.05, -118.24], 'America/Sao_Paulo': ['São Paulo', -23.55, -46.63], 'America/Toronto': ['Toronto', 43.65, -79.38],
        'Asia/Tokyo': ['Tokio', 35.68, 139.69], 'Asia/Shanghai': ['Peking', 39.9, 116.4], 'Asia/Kolkata': ['Neu-Delhi', 28.61, 77.21],
        'Asia/Dubai': ['Dubai', 25.2, 55.27], 'Australia/Sydney': ['Sydney', -33.87, 151.21], 'Africa/Johannesburg': ['Johannesburg', -26.2, 28.05]
    };

    // ------------------------------------------------------------------ Hilfen

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const klemmen = (x, a, b) => Math.min(b, Math.max(a, x));
    const uhr = ms => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
    // Ganze Sätze übersetzen (Sprache.t); ohne Sprache nur {1} … einsetzen
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const zahl = (n, stellen = 0) => Number(n).toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: stellen, minimumFractionDigits: stellen });
    const vek = (ra, dec) => [cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec)];
    const runden = x => Math.round(x * 10) / 10;

    function lichtSatz(lj) {
        if (!lj) return '';
        const jahr = new Date().getFullYear() - lj;
        const weit = lj >= 1_000_000 ? T('{1} Millionen Lichtjahre', zahl(lj / 1_000_000, 1)) : T('{1} Lichtjahre', zahl(lj, lj < 20 ? 1 : 0));
        let seit;
        if (lj >= 1_000_000) seit = T('seit {1} Millionen Jahren unterwegs – da gab es noch keine Menschen', zahl(lj / 1_000_000, 1));
        else if (jahr > 1900) seit = T('seit {1} unterwegs', Math.round(jahr));
        else if (jahr > 1500) seit = T('seit dem Jahr {1} unterwegs', Math.round(jahr));
        else if (jahr > 500) seit = T('seit dem Mittelalter unterwegs');
        else if (jahr > 0) seit = T('seit der Antike unterwegs');
        else if (jahr > -10_000) seit = T('seit {1} v. Chr. unterwegs', zahl(Math.round(-jahr + 1)));
        else seit = T('seit der letzten Eiszeit unterwegs');
        return T('{1} entfernt. Das Licht, das du siehst, ist {2}.', weit, seit);
    }

    function wetterText(code, wolken) {
        if (code >= 95) return 'Gewitter';
        if (code >= 85) return 'Schneeschauer';
        if (code >= 80) return 'Regenschauer';
        if (code >= 71) return 'Schnee';
        if (code >= 61) return 'Regen';
        if (code >= 51) return 'Nieselregen';
        if (code === 45 || code === 48) return 'Nebel';
        if (wolken < 15) return 'klar';
        if (wolken < 40) return 'fast klar';
        if (wolken < 75) return 'teils bewölkt';
        return 'bewölkt';
    }

    // ------------------------------------------------------------------ Daten

    let himmelPromise = null;
    function himmelLaden() {
        himmelPromise ||= fetch('/Res/Lib/himmel/himmel.json').then(antwort => {
            if (!antwort.ok) throw new Error(`Sterndaten fehlen (${antwort.status})`);
            return antwort.json();
        }).then(daten => {
            const bezNorm = bez => String(bez || '').replace(/^([α-ω])\d/, '$1');
            const sterne = daten.sterne.map(([ra, dec, hell, bv], i) => {
                const n = daten.namen[i];
                const bez = n ? bezNorm(n[1]) : '';
                const info = STERNE[bez];
                return { art: 'stern', ra, dec, v: vek(ra, dec), hell, bv, name: info?.[0] || n?.[0] || '', bez: n?.[1] || '', info };
            });
            const nachId = {};
            const sternbilder = daten.sternbilder.filter(sb => {
                // „Ser“ (Schlange) steht zweimal in den Daten – Linien zusammenführen
                if (nachId[sb.id]) { nachId[sb.id].linien.push(...sb.linien); return false; }
                nachId[sb.id] = sb;
                return true;
            }).map(sb => ({
                art: 'sternbild', id: sb.id, name: sb.name, rang: sb.rang, ra: sb.label[0], dec: sb.label[1], v: vek(sb.label[0], sb.label[1]),
                linien: sb.linien.map(linie => linie.map(([ra, dec]) => vek(ra, dec))), rohLinien: sb.linien,
                titel: STERNBILDER[sb.id]?.[0] || sb.name, text: STERNBILDER[sb.id]?.[1] || ''
            }));
            return { sterne, sternbilder };
        }).catch(fehler => {
            himmelPromise = null;
            throw fehler;
        });
        return himmelPromise;
    }

    // ------------------------------------------------------------------ Projektion

    /** Umrechnungsbasis für Zeit + Ort (Sternzeit und Breite als sin/cos) */
    function basis(ms, ort) {
        const lst = A.norm(A.sternzeitGreenwich(ms) + ort.lon);
        return { lst, sinL: sin(lst), cosL: cos(lst), sinP: sin(ort.lat), cosP: cos(ort.lat) };
    }
    /** Äquatorialer Einheitsvektor → [Ost, Nord, Oben] */
    function hor(v, b) {
        const c = b.cosL * v[0] + b.sinL * v[1];
        const s = b.sinL * v[0] - b.cosL * v[1];
        return [-s, v[2] * b.cosP - b.sinP * c, v[2] * b.sinP + b.cosP * c];
    }
    const horAus = (alt, az) => A.vektor(alt, az);

    // ------------------------------------------------------------------ App

    const Sternwarte = {
        async mount(root, signal) {
            const app = root.querySelector('.Sw');
            if (!app) return undefined;
            const q = name => app.querySelector(`[data-sw="${name}"]`);
            const anzeige = { sternbilder: true, planeten: true, namen: false, ...(window.Nutzerspeicher?.getSetting?.(EINSTELLUNG_ANZEIGE, null) || {}) };
            const s = {
                app, q, signal, anzeige,
                ort: this._ortLaden(),
                t: Date.now(), jetzt: true,
                auswahl: null,
                handy: false,
                blick: { az: 180, alt: 30 }, sensor: null, matrix: null,
                treffer: [], linien: []
            };
            app._sternwarte = s; // zum Nachsehen in den DevTools
            s.canvas = q('leinwand');
            s.ctx = s.canvas.getContext('2d');

            app.querySelectorAll('[data-sw-chip]').forEach(knopf => {
                const art = knopf.dataset.swChip;
                const setzen = () => { knopf.classList.toggle('an', s.anzeige[art]); knopf.setAttribute('aria-pressed', String(s.anzeige[art])); };
                setzen();
                knopf.addEventListener('click', () => {
                    s.anzeige[art] = !s.anzeige[art];
                    setzen();
                    window.Nutzerspeicher?.setSetting?.(EINSTELLUNG_ANZEIGE, s.anzeige);
                    window.Sound?.play?.('default-select');
                    this.zeichnen(s);
                }, { signal });
            });
            q('spur').addEventListener('input', () => {
                const [von, bis] = s.spanne;
                s.t = von + (bis - von) * Number(q('spur').value) / 1000;
                s.jetzt = Math.abs(s.t - Date.now()) < 2 * MIN;
                this._zeitAnzeigen(s);
                this.zeichnen(s);
                clearTimeout(s.listeTimer);
                s.listeTimer = setTimeout(() => this.seiteAktualisieren(s), 120);
            }, { signal });
            q('jetzt').addEventListener('click', () => this.zeitSetzen(s, Date.now(), true), { signal });
            q('ort').addEventListener('click', () => this.ortDialog(s, true), { signal });
            this._ortDialogBinden(s);
            this._zeigenBinden(s);
            this._blattBinden(s);

            const groesse = new ResizeObserver(() => this._groesse(s));
            groesse.observe(app);
            const takt = setInterval(() => {
                if (!s.jetzt) return;
                s.t = Date.now();
                this._zeitAnzeigen(s);
                this.seiteAktualisieren(s);
                this.zeichnen(s);
            }, 30_000);
            signal.addEventListener('abort', () => {
                groesse.disconnect();
                clearInterval(takt);
                this._sensorAus(s);
                window.RenderKern?.stop?.('sternwarte-blick');
            });

            try {
                s.himmel = await himmelLaden();
            } catch (fehler) {
                console.error('[Sternwarte]', fehler);
                q('liste').replaceChildren(el('p', 'Sw-leer', 'Die Sterndaten konnten nicht geladen werden. Bist du offline? Beim ersten Öffnen braucht die Sternwarte einmal Internet.'));
                return undefined;
            }
            if (signal.aborted) return undefined;
            s.objekte = this._objekte(s);
            this._groesse(s);
            this.zeitSetzen(s, Date.now(), true);
            this._wetter(s);
            return undefined;
        },

        // ------------------------------------------------------------------ Ort & Wetter

        _ortLaden() {
            const gespeichert = window.Nutzerspeicher?.getSetting?.(EINSTELLUNG_ORT, null);
            if (gespeichert && Number.isFinite(gespeichert.lat) && Number.isFinite(gespeichert.lon)) return gespeichert;
            let zone = '';
            try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* egal */ }
            const [name, lat, lon] = ORTE[zone] || ORTE['Europe/Berlin'];
            return { name, lat, lon, geraten: true };
        },

        _ortSetzen(s, ort) {
            s.ort = ort;
            window.Nutzerspeicher?.setSetting?.(EINSTELLUNG_ORT, ort);
            s.wetter = null;
            this.zeitSetzen(s, s.jetzt ? Date.now() : s.t, s.jetzt);
            this._wetter(s);
        },

        _ortText(s) {
            const ort = s.ort;
            const w = s.wetter;
            const wetter = w ? ` · ${T(w.text)}, ${String(Math.round(w.temp)).replace('-', '−')} °C` : '';
            return `${T('über {1}', ort.name || T('deinem Standort'))}${wetter}`;
        },

        async _wetter(s) {
            const ort = s.ort;
            const schluessel = `${runden(ort.lat)},${runden(ort.lon)}`;
            this._wetterCache ||= new Map();
            const alt = this._wetterCache.get(schluessel);
            if (alt && Date.now() - alt.zeit < 30 * MIN) { s.wetter = alt.wetter; this._ortZeigen(s); return; }
            this._ortZeigen(s);
            if (!navigator.onLine) return;
            try {
                const url = `https://api.open-meteo.com/v1/forecast?latitude=${runden(ort.lat)}&longitude=${runden(ort.lon)}&current=temperature_2m,cloud_cover,weather_code&timezone=auto`;
                const antwort = await fetch(url, { signal: AbortSignal.timeout?.(8000) });
                if (!antwort.ok) return;
                const daten = await antwort.json();
                const c = daten.current || {};
                if (!Number.isFinite(c.temperature_2m)) return;
                const wetter = { temp: c.temperature_2m, wolken: c.cloud_cover, text: wetterText(Number(c.weather_code) || 0, Number(c.cloud_cover) || 0) };
                this._wetterCache.set(schluessel, { zeit: Date.now(), wetter });
                if (s.ort !== ort || s.signal.aborted) return;
                s.wetter = wetter;
                this._ortZeigen(s);
            } catch { /* Wetter ist nur Zierde */ }
        },

        _ortZeigen(s) {
            const knopf = s.q('ort');
            knopf.textContent = this._ortText(s);
            knopf.title = `${s.ort.geraten ? 'Ort geraten aus deiner Zeitzone' : 'Dein Ort'} (${zahl(s.ort.lat, 1)}°, ${zahl(s.ort.lon, 1)}°) – ändern`;
        },

        ortDialog(s, auf) {
            const dialog = s.q('ort-dialog');
            dialog.hidden = !auf;
            if (auf) {
                s.q('treffer').replaceChildren();
                s.q('suche').value = '';
                setTimeout(() => s.q('suche').focus(), 30);
            }
        },

        _ortDialogBinden(s) {
            const { q, signal } = s;
            q('ort-zu').addEventListener('click', () => this.ortDialog(s, false), { signal });
            q('ort-dialog').addEventListener('click', event => { if (event.target === q('ort-dialog')) this.ortDialog(s, false); }, { signal });
            q('ort-dialog').addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); this.ortDialog(s, false); } }, { signal });
            q('standort').addEventListener('click', () => {
                if (!navigator.geolocation) { q('standort').textContent = 'Standort geht hier nicht'; return; }
                q('standort').textContent = 'Suche Standort …';
                navigator.geolocation.getCurrentPosition(pos => {
                    const lat = pos.coords.latitude, lon = pos.coords.longitude;
                    // Name: nächste bekannte Stadt in 40 km Umkreis, sonst „deinem Standort“
                    let name = 'deinem Standort', bester = 40;
                    Object.values(ORTE).forEach(([stadt, la, lo]) => {
                        const km = Math.hypot((la - lat) * 111, (lo - lon) * 111 * cos(lat));
                        if (km < bester) { bester = km; name = stadt; }
                    });
                    q('standort').textContent = 'Meinen Standort verwenden';
                    this._ortSetzen(s, { name, lat: runden(lat * 10) / 10, lon: runden(lon * 10) / 10 });
                    this.ortDialog(s, false);
                }, fehler => {
                    q('standort').textContent = fehler.code === 1 ? 'Standort nicht erlaubt' : 'Standort nicht gefunden';
                }, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * MIN });
            }, { signal });
            let warten = 0;
            q('suche').addEventListener('input', () => {
                clearTimeout(warten);
                const text = q('suche').value.trim();
                if (text.length < 2) { q('treffer').replaceChildren(); return; }
                warten = setTimeout(async () => {
                    try {
                        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=6&language=de&format=json`;
                        const daten = await (await fetch(url, { signal: AbortSignal.timeout?.(8000) })).json();
                        if (q('suche').value.trim() !== text) return;
                        const liste = (daten.results || []).map(ort => {
                            const knopf = el('button', null, ort.name);
                            knopf.type = 'button';
                            knopf.append(el('span', null, ` · ${[ort.admin1, ort.country].filter(Boolean).join(', ')}`));
                            knopf.addEventListener('click', () => {
                                this._ortSetzen(s, { name: ort.name, lat: runden(ort.latitude * 10) / 10, lon: runden(ort.longitude * 10) / 10 });
                                this.ortDialog(s, false);
                            });
                            return knopf;
                        });
                        q('treffer').replaceChildren(...(liste.length ? liste : [el('p', 'Sw-leer', 'Nichts gefunden.')]));
                    } catch {
                        q('treffer').replaceChildren(el('p', 'Sw-leer', 'Ortssuche braucht Internet.'));
                    }
                }, 300);
            }, { signal });
        },

        // ------------------------------------------------------------------ Objekte & Zeit

        _objekte(s) {
            const planeten = A.PLANETEN.map(id => ({ art: 'planet', id, ...PLANETEN[id], pos: ms => A.planet(id, ms) }));
            const mond = { art: 'mond', id: 'mond', name: 'Mond', zeichen: '☾', farbe: '#f3ecd2', pos: ms => A.mond(ms) };
            const sonne = { art: 'sonne', id: 'sonne', name: 'Sonne', pos: ms => A.sonne(ms) };
            const deep = DEEP.map(d => ({ ...d, v: vek(d.ra, d.dec) }));
            return { planeten, mond, sonne, deep };
        },

        /** Höhe/Azimut eines Objekts zur Zeit ms */
        lage(s, obj, ms = s.t) {
            if (obj.pos) return A.lage(obj.pos(ms), ms, s.ort);
            return A.horizont(obj.ra, obj.dec, ms, s.ort);
        },

        _ereignisse(s, obj, von, bis, hoehe = -0.567) {
            const pos = obj.pos || (() => ({ ra: obj.ra, dec: obj.dec }));
            return A.aufUnter(pos, s.ort, von, bis, obj.art === 'mond' ? 0.125 : hoehe, 10);
        },

        /** Die Nacht um ms: [Sonnenuntergang, Sonnenaufgang]; am Tag die kommende Nacht. */
        nacht(s, ms) {
            const von = ms - 18 * STD, bis = ms + 30 * STD;
            const unter = [], auf = [];
            const dt = 6 * MIN;
            let vorher = A.lage(A.sonne(von), von, s.ort).alt + 0.833;
            for (let t = von + dt; t <= bis; t += dt) {
                const jetzt = A.lage(A.sonne(t), t, s.ort).alt + 0.833;
                if ((vorher > 0) !== (jetzt > 0)) {
                    const zeit = t - dt + dt * (vorher / (vorher - jetzt));
                    (jetzt > 0 ? auf : unter).push(zeit);
                }
                vorher = jetzt;
            }
            const letzterUnter = unter.filter(t => t <= ms).pop();
            const naechsterAuf = auf.find(t => t > ms);
            const sonneUnten = A.lage(A.sonne(ms), ms, s.ort).alt < -0.833;
            if (sonneUnten && letzterUnter && naechsterAuf) return [letzterUnter, naechsterAuf];
            const kommenderUnter = unter.find(t => t > ms);
            if (kommenderUnter) {
                const danach = auf.find(t => t > kommenderUnter);
                if (danach) return [kommenderUnter, danach];
            }
            return null; // Polarnacht oder Mitternachtssonne
        },

        zeitSetzen(s, ms, jetzt = false) {
            const nacht = this.nacht(s, ms);
            s.nachtSpanne = nacht;
            s.spanne = nacht ? [nacht[0] - 30 * MIN, nacht[1] + 30 * MIN] : [ms - 2 * STD, ms + 12 * STD];
            const [von, bis] = s.spanne;
            if (jetzt && (ms < von || ms > bis) && nacht && !s.handy) {
                // Tagsüber: gleich die kommende Nacht zeigen (anderthalb Stunden nach Sonnenuntergang)
                s.t = nacht[0] + 90 * MIN;
                s.jetzt = false;
            } else {
                s.t = ms;
                s.jetzt = jetzt;
            }
            this._spurFarben(s);
            this._zeitAnzeigen(s);
            this.seiteAktualisieren(s);
            this.zeichnen(s);
        },

        _zeitAnzeigen(s) {
            const { q } = s;
            const [von, bis] = s.spanne;
            q('spur').value = String(Math.round(klemmen((s.t - von) / (bis - von), 0, 1) * 1000));
            q('zeit-von').textContent = s.nachtSpanne ? `${uhr(s.nachtSpanne[0])} ☾` : uhr(von);
            q('zeit-jetzt').textContent = s.jetzt ? T('Jetzt · {1}', uhr(s.t)) : uhr(s.t);
            q('jetzt').hidden = s.jetzt;
            q('spur').setAttribute('aria-valuetext', s.jetzt ? `Jetzt, ${uhr(s.t)}` : uhr(s.t));
            const sonne = A.lage(A.sonne(s.t), s.t, s.ort).alt;
            q('titel').textContent = sonne < -6 ? (s.jetzt ? 'Heute Nacht' : `Heute Nacht · ${uhr(s.t)}`) : sonne < 0 ? 'Dämmerung' : 'Am Tag';
            this._himmelFarbe(s, sonne);
        },

        /** Farbe der Zeitleiste: Sonnenhöhe von links nach rechts */
        _spurFarben(s) {
            const [von, bis] = s.spanne;
            const stopps = [];
            for (let i = 0; i <= 16; i++) {
                const t = von + (bis - von) * i / 16;
                const alt = A.lage(A.sonne(t), t, s.ort).alt;
                stopps.push(`${this._himmelsfarbe(alt)[0]} ${Math.round(i / 16 * 100)}%`);
            }
            s.q('spur').style.setProperty('--sw-spur', `linear-gradient(90deg, ${stopps.join(', ')})`);
        },

        /** [Horizont-Farbe, Zenit-Farbe] nach Sonnenhöhe */
        _himmelsfarbe(alt) {
            const stufen = [[-90, '#0b0814', '#0b0814'], [-18, '#0b0814', '#0b0814'], [-12, '#2a1d4a', '#0b0814'], [-6, '#5a2f6a', '#141033'],
                [-1, '#ff9d6b', '#2b2a5e'], [4, '#ffc38a', '#3d5fa8'], [12, '#9cc4ef', '#3567b3'], [90, '#9cc4ef', '#3567b3']];
            let i = 0;
            while (i < stufen.length - 2 && alt > stufen[i + 1][0]) i++;
            const [a0, h0, z0] = stufen[i], [a1, h1, z1] = stufen[i + 1];
            const f = klemmen((alt - a0) / (a1 - a0), 0, 1);
            const mix = (x, y) => {
                const p = c => [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16));
                const [r, g, b] = p(x).map((wert, k) => Math.round(wert + (p(y)[k] - wert) * f));
                return `#${[r, g, b].map(wert => wert.toString(16).padStart(2, '0')).join('')}`;
            };
            return [mix(h0, h1), mix(z0, z1)];
        },

        _himmelFarbe(s, sonne) {
            const [horizont, zenit] = this._himmelsfarbe(sonne);
            const nacht = sonne < -15;
            s.app.style.setProperty('--sw-himmel', nacht
                ? 'radial-gradient(circle at 50% 120%, #2a1d4a, #0b0814 70%)'
                : `radial-gradient(circle at 50% 120%, ${horizont}, ${zenit} 75%)`);
            s.app.style.setProperty('--sw-handy-himmel', nacht
                ? 'linear-gradient(#0a1022, #1a1530 60%, #2b2120 85%, #3a2a1c)'
                : `linear-gradient(${zenit}, ${horizont} 85%, #3a2a1c)`);
            s.sonneHoehe = sonne;
        },

        // ------------------------------------------------------------------ Seitenleiste

        seiteAktualisieren(s) {
            if (!s.objekte) return;
            this._mondKarte(s);
            this._liste(s);
            this._ortZeigen(s);
        },

        _mondKarte(s) {
            const m = A.mond(s.t);
            const prozent = Math.round(m.beleuchtet * 100);
            s.q('mond-name').textContent = `${T(A.mondPhaseName(m.elong))} · ${prozent} %`;
            const tag = new Date(s.t);
            tag.setHours(0, 0, 0, 0);
            const e = this._ereignisse(s, s.objekte.mond, tag.getTime(), tag.getTime() + 24 * STD);
            const teile = [];
            if (e.auf) teile.push(T('Aufgang {1}', uhr(e.auf)));
            if (e.unter) teile.push(T('Untergang {1}', uhr(e.unter)));
            s.q('mond-zeiten').textContent = teile.length ? teile.join(' · ') : T(e.immer ? 'Den ganzen Tag über dem Horizont' : 'Geht heute nicht auf');
            const c = s.q('mond-bild').getContext('2d');
            c.clearRect(0, 0, 104, 104);
            // Nordhalbkugel: zunehmend rechts hell; Südhalbkugel umgekehrt
            const rechts = (m.elong < 180) === (s.ort.lat >= 0);
            c.save();
            c.shadowColor = '#fff3c4';
            c.shadowBlur = 16;
            this._mondMalen(c, 52, 52, 40, m.beleuchtet, rechts ? 0 : Math.PI, '#1b1526');
            c.restore();
        },

        /** Mond mit Phase: winkel = Richtung zur Sonne (0 = rechts) */
        _mondMalen(c, x, y, r, k, winkel, dunkel = '#16111f') {
            c.save();
            c.translate(x, y);
            c.rotate(winkel);
            c.beginPath();
            c.arc(0, 0, r, 0, Math.PI * 2);
            c.fillStyle = dunkel;
            c.fill();
            c.shadowBlur = 0;
            const verlauf = c.createRadialGradient(r * 0.4, -r * 0.2, r * 0.1, 0, 0, r);
            verlauf.addColorStop(0, '#fff6d8');
            verlauf.addColorStop(1, '#d8cfa9');
            c.beginPath();
            c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
            c.ellipse(0, 0, Math.max(0.01, r * Math.abs(1 - 2 * k)), r, 0, Math.PI / 2, -Math.PI / 2, k < 0.5);
            c.fillStyle = verlauf;
            c.fill();
            c.restore();
        },

        /** „Jetzt zu sehen“: Planeten, Plejaden und bekannte Sternbilder, die (bald) gut stehen */
        jetztZuSehen(s) {
            const t = s.t;
            const ende = s.nachtSpanne ? Math.max(s.nachtSpanne[1], t + STD) : t + 10 * STD;
            const eintraege = [];
            const pruefen = (obj, prio) => {
                const l = this.lage(s, obj, t);
                const spaeter = this.lage(s, obj, t + 30 * MIN);
                const steigt = spaeter.alt > l.alt;
                let em = '', unter = '';
                const ri = A.richtung(l.az);
                if (l.alt < 5) {
                    const gut = this._ereignisse(s, obj, t, ende, 12);
                    if (!gut.auf || gut.auf > ende) return;
                    const az = this.lage(s, obj, gut.auf).az;
                    em = T('ab {1}', uhr(gut.auf));
                    unter = T('steigt im {1} auf', T(A.richtung(az)));
                    prio -= (gut.auf - t) / STD; // was bald aufgeht, kommt zuerst
                } else {
                    const e = this._ereignisse(s, obj, t, ende);
                    if (l.alt > 75) unter = T('fast genau über dir');
                    else if (l.alt < 20) unter = T(steigt ? 'steigt im {1} auf' : 'tief im {1}', T(ri));
                    else if (l.alt > 50) unter = T('hoch im {1}', T(ri));
                    else unter = T(steigt ? 'im {1}' : 'sinkt im {1}', T(ri));
                    if (e.unter && e.unter < ende) em = T('bis {1}', uhr(e.unter));
                    else em = l.alt > 30 ? 'gut' : 'ganze Nacht';
                    if (steigt && l.alt < 15) {
                        const gut = this._ereignisse(s, obj, t, ende, 15);
                        if (gut.auf) em = T('ab {1}', uhr(gut.auf));
                    }
                }
                eintraege.push({ obj, unter, em, prio: prio + (l.alt >= 5 ? 20 : 0), alt: l.alt });
            };
            s.objekte.planeten.forEach(p => {
                const hell = p.pos(t).hell;
                if (p.id === 'merkur' && hell > 1) return;
                pruefen(p, 10 - hell);
            });
            const sichtbarePlaneten = eintraege.filter(e => e.alt > 0);
            if (sichtbarePlaneten.length) {
                const hellster = sichtbarePlaneten.reduce((a, b) => (a.obj.pos(t).hell < b.obj.pos(t).hell ? a : b));
                if (hellster.obj.pos(t).hell < -1.5 && !/tief|sinkt/.test(hellster.unter)) hellster.unter = T('hellster Punkt im {1}', T(A.richtung(this.lage(s, hellster.obj).az)));
            }
            const plejaden = s.objekte.deep[0];
            pruefen(plejaden, 4);
            const pl = eintraege.find(e => e.obj === plejaden);
            if (pl) pl.unter = `${T(plejaden.zusatz)}, ${pl.unter}`;
            const sternbilder = BEKANNT.map(id => s.himmel.sternbilder.find(sb => sb.id === id)).filter(Boolean);
            const vorher = eintraege.length;
            sternbilder.forEach((sb, i) => {
                if (eintraege.length - vorher >= 3) return;
                const l = this.lage(s, sb, t);
                if (l.alt < 18 && this.lage(s, sb, t + 30 * MIN).alt < l.alt) return;
                pruefen(sb, 3 - i / 100);
            });
            const planeten = eintraege.filter(e => e.obj.art === 'planet').sort((a, b) => b.prio - a.prio).slice(0, 3);
            const rest = eintraege.filter(e => e.obj.art !== 'planet').sort((a, b) => b.prio - a.prio);
            const sternbild = rest.find(e => e.obj.art === 'sternbild');
            const auswahl = [...planeten, ...rest].sort((a, b) => b.prio - a.prio).slice(0, 5);
            if (sternbild && !auswahl.includes(sternbild)) auswahl.splice(4, 1, sternbild);
            return auswahl.sort((a, b) => b.prio - a.prio);
        },

        _liste(s) {
            const box = s.q('liste');
            const titel = box.previousElementSibling;
            if (titel) titel.textContent = s.jetzt ? 'Jetzt zu sehen' : `Um ${uhr(s.t)} zu sehen`;
            const eintraege = this.jetztZuSehen(s);
            s.listeObjekte = eintraege.map(e => e.obj);
            if (!eintraege.length) {
                box.replaceChildren(el('p', 'Sw-leer', s.sonneHoehe > -3 ? 'Noch zu hell – zieh die Zeit in die Nacht.' : 'Gerade nichts Besonderes – aber jeder Stern zählt.'));
                return;
            }
            box.replaceChildren(...eintraege.map(e => {
                const knopf = el('button', `Sw-objekt${s.auswahl === e.obj ? ' an' : ''}`);
                knopf.type = 'button';
                knopf.setAttribute('role', 'listitem');
                const zeichen = el('i');
                const farbe = e.obj.art === 'sternbild' ? '#e0a0ff' : e.obj.farbe || '#fff';
                zeichen.style.background = `${farbe}33`;
                zeichen.style.color = farbe;
                if (e.obj.art === 'sternbild') zeichen.append(el('span', 'Sw-stern-zeichen'));
                else zeichen.textContent = e.obj.zeichen || '';
                if ((e.obj.zeichen || '').length > 2) zeichen.style.fontSize = '11px';
                const text = el('div', 'Sw-objekt-text');
                text.append(el('b', null, e.obj.art === 'sternbild' ? LABEL_NAME[e.obj.id] || e.obj.name : e.obj.name), el('span', null, e.unter));
                knopf.append(zeichen, text, el('em', null, e.em));
                knopf.addEventListener('click', () => {
                    if (s.auswahl === e.obj) { this.waehlen(s, null); return; }
                    // Steht es gerade unter dem Horizont? Dann die Zeit dorthin drehen, wo es gut zu sehen ist.
                    if (e.alt < 5 && /^ab /.test(e.em)) {
                        const gut = this._ereignisse(s, e.obj, s.t, s.t + 16 * STD, 15);
                        if (gut.auf) {
                            s.auswahl = e.obj;
                            this.zeitSetzen(s, gut.auf + 15 * MIN);
                            this.waehlen(s, e.obj);
                            return;
                        }
                    }
                    this.waehlen(s, e.obj);
                });
                return knopf;
            }));
        },

        // ------------------------------------------------------------------ Zeichnen

        _groesse(s) {
            const rect = s.app.getBoundingClientRect();
            const handy = Boolean(window.Touch?.aktiv) || rect.width < 640;
            s.app.classList.toggle('schmal', !handy && rect.width < 900);
            if (handy !== s.handy) {
                s.handy = handy;
                s.app.classList.toggle('handy', handy);
                ['kompass', 'ziel', 'blatt'].forEach(name => { s.q(name).hidden = !handy; });
                if (handy) this._sensorAn(s);
                else this._sensorAus(s);
                if (handy && s.objekte) this.zeitSetzen(s, Date.now(), true);
            }
            const himmel = s.q('himmel').getBoundingClientRect();
            const dpr = Math.min(2.5, window.devicePixelRatio || 1);
            s.b = himmel.width;
            s.h = himmel.height;
            s.canvas.width = Math.round(himmel.width * dpr);
            s.canvas.height = Math.round(himmel.height * dpr);
            s.dpr = dpr;
            this.zeichnen(s);
        },

        zeichnen(s) {
            if (!s.himmel || !s.b) return;
            window.RenderKern ? RenderKern.once(`sternwarte-${s.id ||= Math.random().toString(36).slice(2)}`, () => this._malen(s)) : this._malen(s);
        },

        _malen(s) {
            const { ctx: c, b: B, h: H } = s;
            c.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
            c.clearRect(0, 0, B, H);
            s.treffer = [];
            s.linien = [];
            const bas = basis(s.t, s.ort);
            const sonneP = A.sonne(s.t);
            const sonneH = hor(vek(sonneP.ra, sonneP.dec), bas);
            const sonneAlt = Math.asin(sonneH[2]) / RAD;
            // Grenzhelligkeit: in der Dämmerung verschwinden schwache Sterne
            let grenze = sonneAlt < -15 ? 5.5 : sonneAlt < -12 ? 4.6 : sonneAlt < -9 ? 3.6 : sonneAlt < -6 ? 2.6 : sonneAlt < -3 ? 1.4 : sonneAlt < 0 ? 0.3 : -1.6;
            // Beim Hochhalten am Tag trotzdem die hellen Sterne zeigen (gedämpft) – sonst ist da nur Blau
            if (s.handy) grenze = Math.max(grenze, 3.4);
            s.grenze = grenze;

            let proj;
            if (s.handy) {
                proj = this._arProjektion(s);
                if (!proj) return;
            } else {
                const R = Math.max(80, Math.min(B, H) / 2 - 34);
                const cx = B / 2, cy = H / 2 - 10;
                s.karte = { R, cx, cy };
                proj = h => {
                    if (h[2] < -0.02) return null;
                    const zen = Math.acos(klemmen(h[2], -1, 1));
                    const r = zen / (Math.PI / 2) * R;
                    const hor2 = Math.hypot(h[0], h[1]) || 1e-9;
                    return [cx - r * h[0] / hor2, cy - r * h[1] / hor2];
                };
                this._karteGrund(s, c, R, cx, cy, sonneH, sonneAlt);
            }
            s.proj = proj;
            const skala = s.handy ? 1.25 : klemmen((s.karte?.R || 300) / 320, 0.85, 1.3);

            // Sternbild-Linien (beim Hochhalten immer – daran erkennt man, was im Zielkreis steht)
            if (s.anzeige.sternbilder || s.handy) {
                s.himmel.sternbilder.forEach(sb => {
                    const gewaehlt = s.auswahl === sb || s.ziel === sb;
                    const alpha = gewaehlt ? 'ff' : sb.rang === 1 ? 'aa' : sb.rang === 2 ? '55' : '2a';
                    c.strokeStyle = `#e0a0ff${alpha}`;
                    c.lineWidth = gewaehlt ? 2.2 : sb.rang === 1 ? 1.4 : 1.1;
                    c.beginPath();
                    sb.linien.forEach(linie => {
                        let vorher = null;
                        linie.forEach(v => {
                            const p = proj(hor(v, bas));
                            if (p && vorher) {
                                c.moveTo(vorher[0], vorher[1]);
                                c.lineTo(p[0], p[1]);
                                s.linien.push([vorher[0], vorher[1], p[0], p[1], sb]);
                            }
                            vorher = p;
                        });
                    });
                    c.stroke();
                });
            }

            // Sterne
            const tag = sonneAlt > -6;
            s.himmel.sterne.forEach(st => {
                if (st.hell > grenze + 0.5) return;
                const h = hor(st.v, bas);
                const p = proj(h);
                if (!p || p[0] < -10 || p[1] < -10 || p[0] > B + 10 || p[1] > H + 10) return;
                const sichtbar = klemmen((grenze - st.hell) / 1.2 + 0.35, 0.2, 1) * (h[2] < 0.12 ? 0.55 + h[2] * 3.7 : 1);
                const r = klemmen(3.1 - 0.5 * st.hell, 0.75, 5) * skala;
                c.globalAlpha = klemmen(sichtbar, 0.08, 1) * (s.handy && tag ? 0.7 : 1);
                c.fillStyle = st.bv < 0 ? '#bcd4ff' : st.bv < 0.4 ? '#f4f6ff' : st.bv < 0.9 ? '#fff4e0' : st.bv < 1.4 ? '#ffd2a1' : '#ffb38a';
                c.beginPath();
                c.arc(p[0], p[1], r, 0, Math.PI * 2);
                c.fill();
                if (st.name || st.hell < 2.2) s.treffer.push({ x: p[0], y: p[1], r: Math.max(7, r + 4), obj: st, prio: 1 });
                if (s.anzeige.namen && st.name && st.hell < 2.3 && !tag) {
                    c.globalAlpha = 0.6;
                    c.fillStyle = '#fff';
                    c.font = `500 ${Math.round(11 * Math.min(1.2, skala))}px Google-sans, system-ui, sans-serif`;
                    c.fillText(T(st.name), p[0] + r + 4, p[1] + 4);
                }
            });
            c.globalAlpha = 1;

            // Sternbild-Namen (beim Hochhalten steht der Name am Zielkreis)
            if (s.anzeige.sternbilder && !s.handy) {
                s.himmel.sternbilder.forEach(sb => {
                    if (sb.rang > (s.anzeige.namen ? 2 : 1) && s.auswahl !== sb) return;
                    const p = proj(hor(sb.v, bas));
                    if (!p) return;
                    const gross = sb.rang === 1 || s.auswahl === sb;
                    c.font = `700 ${Math.round((gross ? 14 : 12) * Math.min(1.15, skala))}px Google-sans, system-ui, sans-serif`;
                    c.fillStyle = s.auswahl === sb ? '#e0a0ff' : gross ? '#e0a0ffdd' : '#e0a0ff99';
                    const name = T(LABEL_NAME[sb.id] || sb.name);
                    const breite = c.measureText(name).width;
                    c.fillText(name, p[0] - breite / 2, p[1]);
                    s.treffer.push({ x: p[0], y: p[1] - 5, r: Math.max(14, breite / 2), obj: sb, prio: 0 });
                });
            }

            // Plejaden & Co.
            s.objekte.deep.forEach(d => {
                const p = proj(hor(d.v, bas));
                if (!p) return;
                if (d.id !== 'plejaden' && !s.anzeige.namen && s.auswahl !== d) return;
                c.font = `700 ${Math.round(12 * Math.min(1.15, skala))}px Google-sans, system-ui, sans-serif`;
                c.fillStyle = d.farbe;
                c.globalAlpha = tag ? 0.4 : 1;
                c.fillText(T(d.name), p[0] + 16, p[1] - 6);
                c.globalAlpha = 1;
                s.treffer.push({ x: p[0], y: p[1], r: 16, obj: d, prio: 2 });
            });

            // Sonne, Mond, Planeten
            const sp = proj(sonneH);
            if (sp && sonneH[2] > -0.01) {
                const glow = c.createRadialGradient(sp[0], sp[1], 0, sp[0], sp[1], 40 * skala);
                glow.addColorStop(0, '#fff6d0');
                glow.addColorStop(0.25, '#ffd479aa');
                glow.addColorStop(1, '#ffd47900');
                c.fillStyle = glow;
                c.beginPath();
                c.arc(sp[0], sp[1], 40 * skala, 0, Math.PI * 2);
                c.fill();
                s.treffer.push({ x: sp[0], y: sp[1], r: 18, obj: s.objekte.sonne, prio: 3 });
            }
            const m = A.mond(s.t);
            const mondL = A.lage(m, s.t, s.ort);
            const mp = proj(horAus(mondL.alt, mondL.az));
            if (mp) {
                const r = 13 * skala;
                const ziel = sp || this._richtungAuf(proj, sonneH, mp);
                const winkel = ziel ? Math.atan2(ziel[1] - mp[1], ziel[0] - mp[0]) : 0;
                c.save();
                c.shadowColor = '#fff3c466';
                c.shadowBlur = 18;
                this._mondMalen(c, mp[0], mp[1], r, m.beleuchtet, winkel, tag ? '#ffffff22' : '#0f0b1a');
                c.restore();
                s.treffer.push({ x: mp[0], y: mp[1], r: r + 6, obj: s.objekte.mond, prio: 3 });
            }
            s.objekte.planeten.forEach(pl => {
                const pos = pl.pos(s.t);
                if (pos.hell > grenze + 1.2) return;
                const p = proj(hor(vek(pos.ra, pos.dec), bas));
                if (!p) return;
                const r = klemmen(3.4 - 0.55 * pos.hell, 2.6, 6.5) * skala;
                c.fillStyle = `${pl.farbe}22`;
                c.beginPath();
                c.arc(p[0], p[1], r * 2.3, 0, Math.PI * 2);
                c.fill();
                c.fillStyle = pl.farbe;
                c.beginPath();
                c.arc(p[0], p[1], r, 0, Math.PI * 2);
                c.fill();
                if (s.anzeige.planeten) {
                    c.font = `700 ${Math.round(13 * Math.min(1.15, skala))}px Google-sans, system-ui, sans-serif`;
                    c.fillStyle = '#ffd479';
                    c.fillText(T(pl.name), p[0] + r + 6, p[1] + r + 12);
                }
                s.treffer.push({ x: p[0], y: p[1], r: r + 9, obj: pl, prio: 3 });
            });

            // Auswahl-Ring
            const gewaehlt = s.auswahl && s.auswahl.art !== 'sternbild' ? s.treffer.find(t => t.obj === s.auswahl) : null;
            if (gewaehlt) {
                c.strokeStyle = '#ffffffcc';
                c.lineWidth = 1.6;
                c.beginPath();
                c.arc(gewaehlt.x, gewaehlt.y, gewaehlt.r + 6, 0, Math.PI * 2);
                c.stroke();
            }
            if (s.handy) this._arVorne(s, c, bas);
            else {
                this._kompassRand(s, c);
                this._tippStellen(s);
            }
        },

        /** Richtung von Punkt a zu einem Objekt, das außerhalb der Karte liegt (Sonne unter dem Horizont) */
        _richtungAuf(proj, h, von) {
            if (!von) return null;
            // In der Karte: Azimut der Sonne zeigt den Weg
            const az = Math.atan2(h[0], h[1]);
            return [von[0] - Math.sin(az) * 100, von[1] - Math.cos(az) * 100];
        },

        _karteGrund(s, c, R, cx, cy, sonneH, sonneAlt) {
            // Dämmerungsschein am Horizont in Richtung Sonne
            if (sonneAlt > -18) {
                const az = Math.atan2(sonneH[0], sonneH[1]);
                const x = cx - Math.sin(az) * R, y = cy - Math.cos(az) * R;
                const staerke = klemmen((sonneAlt + 18) / 18, 0, 1);
                const glow = c.createRadialGradient(x, y, 0, x, y, R * 1.1);
                glow.addColorStop(0, `rgba(255, 157, 107, ${0.45 * staerke})`);
                glow.addColorStop(1, 'rgba(255, 157, 107, 0)');
                c.save();
                c.beginPath();
                c.arc(cx, cy, R, 0, Math.PI * 2);
                c.clip();
                c.fillStyle = glow;
                c.fillRect(cx - R, cy - R, R * 2, R * 2);
                c.restore();
            }
            c.lineWidth = 1;
            [[1, '#ffffff14'], [2 / 3, '#ffffff0d'], [1 / 3, '#ffffff0d']].forEach(([f, farbe]) => {
                c.strokeStyle = farbe;
                c.beginPath();
                c.arc(cx, cy, R * f, 0, Math.PI * 2);
                c.stroke();
            });
        },

        _kompassRand(s, c) {
            const { R, cx, cy } = s.karte;
            c.font = '700 12px Google-sans, system-ui, sans-serif';
            c.fillStyle = '#ffffff88';
            const k = kuerzel();
            [[k[0], 0, -1], [k[4], 0, 1], [k[2], -1, 0], [k[6], 1, 0]].forEach(([text, dx, dy]) => {
                const w = c.measureText(text).width;
                c.fillText(text, cx + dx * (R + 16) - w / 2, cy + dy * (R + 16) + 4);
            });
        },

        // ------------------------------------------------------------------ Auswählen & Infos

        _trefferBei(s, x, y) {
            let bester = null, abstand = Infinity;
            s.treffer.forEach(t => {
                const d = Math.hypot(t.x - x, t.y - y);
                if (d > t.r) return;
                const wert = d - t.prio * 6;
                if (wert < abstand) { abstand = wert; bester = t.obj; }
            });
            if (bester) return bester;
            // Auf eine Sternbild-Linie getippt?
            let linie = null, nah = 9;
            s.linien.forEach(([x1, y1, x2, y2, sb]) => {
                const dx = x2 - x1, dy = y2 - y1;
                const f = klemmen(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
                const d = Math.hypot(x1 + f * dx - x, y1 + f * dy - y);
                if (d < nah) { nah = d; linie = sb; }
            });
            return linie;
        },

        _zeigenBinden(s) {
            const { canvas, signal } = s;
            let druck = null;
            canvas.addEventListener('pointerdown', event => {
                druck = { x: event.clientX, y: event.clientY, blick: { ...s.blick }, zeit: Date.now() };
                if (s.handy && !s.sensorAktiv) canvas.setPointerCapture(event.pointerId);
            }, { signal });
            canvas.addEventListener('pointermove', event => {
                const rect = canvas.getBoundingClientRect();
                if (druck && s.handy && !s.sensorAktiv) {
                    const grad = 64 / s.h;
                    s.blick.az = A.norm(druck.blick.az - (event.clientX - druck.x) * grad);
                    s.blick.alt = klemmen(druck.blick.alt + (event.clientY - druck.y) * grad, -20, 89);
                    this.zeichnen(s);
                    return;
                }
                if (event.pointerType === 'mouse') canvas.classList.toggle('zeigt', Boolean(this._trefferBei(s, event.clientX - rect.left, event.clientY - rect.top)));
            }, { signal });
            canvas.addEventListener('pointerup', event => {
                if (!druck) return;
                const bewegt = Math.hypot(event.clientX - druck.x, event.clientY - druck.y) > 8;
                druck = null;
                if (bewegt) return;
                const rect = canvas.getBoundingClientRect();
                const obj = this._trefferBei(s, event.clientX - rect.left, event.clientY - rect.top);
                this.waehlen(s, obj === s.auswahl ? null : obj);
            }, { signal });
            canvas.addEventListener('pointercancel', () => { druck = null; }, { signal });
            s.app.addEventListener('keydown', event => {
                if (event.target.closest('input, .Sw-ort-dialog')) return;
                if (event.key === 'Escape' && s.auswahl) { this.waehlen(s, null); event.stopPropagation(); }
            }, { signal });
        },

        waehlen(s, obj) {
            s.auswahl = obj || null;
            if (obj) window.Sound?.play?.('default-select');
            this._liste(s);
            this.zeichnen(s);
            if (s.handy) this._blattZeigen(s, obj || s.ziel, true);
        },

        /** Infotext + Details zu einem Objekt (für Tipp-Karte und Blatt) */
        info(s, obj) {
            const l = this.lage(s, obj);
            const ende = s.t + 16 * STD;
            const zeilen = [];
            let titel = obj.name, text = '', zustand = '';
            const spaeter = this.lage(s, obj, s.t + 30 * MIN);
            const steigt = spaeter.alt > l.alt;
            const ri = T(A.richtung(l.az));
            if (l.alt < 0) {
                const e = this._ereignisse(s, obj, s.t, ende);
                if (e.anfangOben) zustand = steigt ? T('Geht gerade im {1} auf.', ri) : T('Geht gerade im {1} unter.', ri);
                else zustand = e.auf ? T('Gerade unter dem Horizont – geht um {1} im {2} auf.', uhr(e.auf), T(A.richtung(this.lage(s, obj, e.auf).az))) : T('Heute nicht über dem Horizont.');
            } else if (l.alt > 75) zustand = T('Steht fast genau über dir.');
            else if (l.alt < 20) zustand = steigt ? T('Steigt gerade im {1} auf.', ri) : T('Steht tief im {1} und geht bald unter.', ri);
            else if (l.alt > 50) zustand = T('Steht hoch im {1}.', ri);
            else zustand = steigt ? T('Steigt im {1}.', ri) : T('Sinkt langsam im {1}.', ri);
            zeilen.push(['Höhe', `${Math.round(l.alt)}°`], ['Richtung', `${ri} (${Math.round(l.az)}°)`]);
            if (obj.art === 'planet') {
                const p = obj.pos(s.t);
                text = `${T(obj.text)} ${T('Gerade {1} Millionen km entfernt – sein Licht braucht {2} Minuten zu dir.', zahl(p.abstand * 149.6, 0), zahl(p.abstand * 8.317, 0))}`;
                zeilen.push(['Helligkeit', `${zahl(p.hell, 1)} mag`]);
            } else if (obj.art === 'mond') {
                const m = A.mond(s.t);
                titel = `Mond · ${A.mondPhaseName(m.elong)}`;
                text = `${Math.round(m.beleuchtet * 100)} % beleuchtet, ${zahl(m.erdradien * 6371, 0)} km entfernt.`;
            } else if (obj.art === 'sonne') {
                text = 'Unser Stern. Bitte nie direkt hineinschauen – schon gar nicht mit Fernglas oder Teleskop.';
            } else if (obj.art === 'stern') {
                titel = obj.name || obj.bez;
                const info = obj.info;
                const bild = s.himmel.sternbilder.find(sb => sb.id === String(obj.bez).split(' ')[1]);
                const bildName = bild ? T(STERNBILDER[bild.id]?.[0]?.split(',')[0] || bild.name) : '';
                text = info ? `${T(info[2])} ${lichtSatz(info[1])}`
                    : bild ? T('Ein Stern im Sternbild {1} mit der Helligkeit {2} – je kleiner die Zahl, desto heller.', bildName, zahl(obj.hell, 1))
                        : T('Ein Stern mit der Helligkeit {1} – je kleiner die Zahl, desto heller.', zahl(obj.hell, 1));
                if (obj.bez) zeilen.push(['Bezeichnung', obj.bez]);
                zeilen.push(['Helligkeit', `${zahl(obj.hell, 1)} mag`]);
            } else if (obj.art === 'sternbild') {
                titel = obj.titel;
                text = obj.text || 'Eines der 88 Sternbilder, in die der Himmel aufgeteilt ist.';
            } else {
                text = `${T(obj.text)} ${obj.lj ? lichtSatz(obj.lj) : ''}`.trim();
            }
            if (l.alt >= 0 || obj.art !== 'sternbild') {
                const e = this._ereignisse(s, obj, s.t, ende);
                if (e.immer) zeilen.push(['Untergang', 'geht hier nie unter']);
                else {
                    // in zeitlicher Reihenfolge
                    [['Aufgang', e.auf], ['Untergang', e.unter]].filter(([, t]) => t).sort((x, y) => x[1] - y[1])
                        .forEach(([name, t]) => zeilen.push([name, uhr(t)]));
                }
            }
            return { titel, text, zustand, zeilen, art: ART_NAME[obj.art] || '' };
        },

        _tippStellen(s) {
            const tipp = s.q('tipp');
            const obj = s.auswahl;
            if (!obj || s.handy) { tipp.hidden = true; return; }
            const treffer = s.treffer.find(t => t.obj === obj);
            let x, y;
            if (treffer) ({ x, y } = treffer);
            else {
                const p = s.proj(hor(obj.v || vek(obj.pos(s.t).ra, obj.pos(s.t).dec), basis(s.t, s.ort)));
                if (!p) { tipp.hidden = true; return; }
                [x, y] = p;
            }
            if (tipp.dataset.fuer !== `${obj.art}:${obj.id || obj.name || obj.bez}` || tipp.hidden) this._tippFuellen(s, tipp, obj);
            const breite = 240, hoehe = tipp.offsetHeight || 140;
            const links = x + 24 + breite < s.b - 10 ? x + 24 : x - 24 - breite;
            tipp.style.left = `${klemmen(links, 10, s.b - breite - 10)}px`;
            tipp.style.top = `${klemmen(y - hoehe / 2, 64, s.h - hoehe - 90)}px`;
        },

        _tippFuellen(s, tipp, obj) {
            const i = this.info(s, obj);
            tipp.dataset.fuer = `${obj.art}:${obj.id || obj.name || obj.bez}`;
            const teile = [el('b', null, i.titel), document.createTextNode(i.text)];
            const klein = el('small', null, `${i.zustand} ${i.zeilen.filter(([k]) => k === 'Aufgang' || k === 'Untergang').map(([k, v]) => T(`${k} {1}`, v)).join(' · ')}`.trim());
            teile.push(klein);
            if (obj.art === 'sternbild') {
                const knopf = el('button', 'Sw-pille an klein', 'Als Orbit-Sternbild');
                knopf.type = 'button';
                knopf.addEventListener('click', () => this.alsOrbitSternbild(s, obj, knopf));
                teile.push(knopf);
            }
            tipp.replaceChildren(...teile);
            tipp.hidden = false;
        },

        // ------------------------------------------------------------------ Orbit

        /** SVG-Pfad (24 × 24) aus den Linien eines Sternbilds – für das Symbol in der Orbit-Leiste */
        _formPfad(sb) {
            const [ra0, dec0] = [sb.ra, sb.dec];
            const punkte = sb.rohLinien.map(linie => linie.map(([ra, dec]) => {
                let d = ra - ra0;
                if (d > 180) d -= 360;
                if (d < -180) d += 360;
                return [-d * cos(dec0), -(dec - dec0)];
            }));
            const alle = punkte.flat();
            const xs = alle.map(p => p[0]), ys = alle.map(p => p[1]);
            const minX = Math.min(...xs), minY = Math.min(...ys);
            const groesse = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
            const k = 20 / groesse;
            const ox = 2 + (20 - (Math.max(...xs) - minX) * k) / 2, oy = 2 + (20 - (Math.max(...ys) - minY) * k) / 2;
            return punkte.map(linie => linie.map(([x, y], i) => `${i ? 'L' : 'M'}${(ox + (x - minX) * k).toFixed(1)} ${(oy + (y - minY) * k).toFixed(1)}`).join('')).join('').slice(0, 900);
        },

        alsOrbitSternbild(s, sb, knopf) {
            const orbit = window.Orbit;
            if (!orbit?.sternbildAusHimmel) {
                window.Benachrichtigungen?.zeigen?.({ titel: 'Sternwarte', text: 'Orbit ist hier nicht verfügbar.', dauer: 4000 });
                return;
            }
            const name = (LABEL_NAME[sb.id] || sb.name).slice(0, 24);
            const ergebnis = orbit.sternbildAusHimmel({ name, form: this._formPfad(sb), himmel: sb.id });
            if (!ergebnis) {
                window.Benachrichtigungen?.zeigen?.({ titel: 'Sternwarte', text: 'Orbit hat schon 9 Sternbilder – lösch eins, dann passt dieses hinein.', dauer: 5000 });
                return;
            }
            if (knopf) knopf.textContent = ergebnis.schonDa ? 'Ist schon in Orbit ✓' : 'In Orbit ✓';
            window.Sound?.play?.('default-select');
            const text = ergebnis.aktiv
                ? `„${name}“ ist jetzt ein Sternbild in deiner Orbit-Leiste – zieh Fenster darauf.`
                : `„${name}“ wartet in Orbit auf dich (Einstellungen → Display → Desktop → Orbit).`;
            window.Benachrichtigungen?.zeigen?.({ titel: 'Neues Orbit-Sternbild', text, quelle: 'Sternwarte', dauer: 6000 });
        },

        // ------------------------------------------------------------------ Handy: Hochhalten

        _blattBinden(s) {
            const { q, signal } = s;
            q('mehr').addEventListener('click', () => {
                const mehr = s.q('blatt').querySelector('.Sw-mehr');
                mehr.hidden = !mehr.hidden;
                q('mehr').textContent = mehr.hidden ? 'Mehr' : 'Weniger';
            }, { signal });
            q('orbit').addEventListener('click', () => {
                const obj = s.blattObjekt;
                if (obj?.art === 'sternbild') this.alsOrbitSternbild(s, obj, q('orbit'));
                else if (obj) { s.auswahl = obj === s.auswahl ? null : obj; this.zeichnen(s); this._blattZeigen(s, obj, true); }
            }, { signal });
            q('sensor').addEventListener('click', async () => {
                try {
                    const antwort = await window.DeviceOrientationEvent?.requestPermission?.();
                    if (antwort === 'granted') { q('sensor').hidden = true; this._sensorAus(s); this._sensorAn(s, true); }
                } catch { q('sensor').textContent = 'Sensoren nicht erlaubt – ziehen geht auch'; }
            }, { signal });
        },

        _blattZeigen(s, obj, erzwingen = false) {
            const blatt = s.q('blatt');
            if (!obj) {
                blatt.querySelector('small').textContent = 'Himmel';
                blatt.querySelector('h2').textContent = s.sensorAktiv ? 'Halte dein Handy hoch' : 'Zieh den Himmel';
                blatt.querySelector('p').textContent = s.sensorAktiv
                    ? 'Richte es auf den Himmel – was im Kreis steht, erscheint hier.'
                    : 'Mit dem Finger drehst du dich um. Was im Kreis steht, erscheint hier.';
                blatt.querySelector('.Sw-mehr').hidden = true;
                s.q('mehr').hidden = true;
                s.q('orbit').hidden = true;
                s.blattObjekt = null;
                s.blattSchluessel = '';
                return;
            }
            const schluessel = `${obj.art}:${obj.id || obj.name || obj.bez}`;
            if (!erzwingen && s.blattSchluessel === schluessel && Date.now() - s.blattZeit < 5000) return;
            s.blattSchluessel = schluessel;
            s.blattZeit = Date.now();
            s.blattObjekt = obj;
            const i = this.info(s, obj);
            blatt.querySelector('small').textContent = i.art;
            blatt.querySelector('h2').textContent = i.titel;
            blatt.querySelector('p').textContent = `${i.zustand} ${i.text}`.trim();
            const mehr = blatt.querySelector('.Sw-mehr');
            mehr.replaceChildren(...i.zeilen.map(([k, v]) => {
                const zeile = el('div');
                zeile.append(el('span', null, k), el('span', null, v));
                return zeile;
            }));
            s.q('mehr').hidden = false;
            s.q('mehr').textContent = mehr.hidden ? 'Mehr' : 'Weniger';
            const orbit = s.q('orbit');
            orbit.hidden = false;
            orbit.textContent = obj.art === 'sternbild' ? 'Als Sternbild in Orbit' : (s.auswahl === obj ? 'Loslassen' : 'Festhalten');
        },

        _sensorAn(s, erlaubt = false) {
            if (s.sensor) return;
            if (!window.isSecureContext || !('DeviceOrientationEvent' in window)) { this._ohneSensor(s); return; }
            // Erst lauschen: Android-Chrome liefert ohne Nachfrage, obwohl es requestPermission inzwischen auch kennt.
            // Nur wenn nichts kommt und der Browser fragen will (iOS), gibt es den Knopf „Sensoren erlauben“.
            const fragen = typeof DeviceOrientationEvent.requestPermission === 'function' && !erlaubt;
            const absolut = 'ondeviceorientationabsolute' in window;
            const typ = absolut ? 'deviceorientationabsolute' : 'deviceorientation';
            s.sensor = event => {
                if (event.alpha == null || event.beta == null) return;
                let alpha = event.alpha;
                if (!absolut) {
                    if (Number.isFinite(event.webkitCompassHeading)) alpha = 360 - event.webkitCompassHeading;
                    else if (!event.absolute) { /* relativ: besser als nichts */ }
                }
                const ziel = this._matrixAus(alpha, event.beta, event.gamma || 0);
                s.matrix = s.matrix ? this._glaetten(s.matrix, ziel, 0.22) : ziel;
                if (!s.sensorAktiv) {
                    s.sensorAktiv = true;
                    this._blattZeigen(s, null);
                }
                this.zeichnen(s);
            };
            window.addEventListener(typ, s.sensor, { signal: s.signal });
            s.sensorTyp = typ;
            // Kommt nichts (Laptop, kein Sensor, keine Erlaubnis), geht es mit dem Finger
            setTimeout(() => {
                if (s.sensorAktiv || !s.handy || s.signal.aborted) return;
                if (fragen) s.q('sensor').hidden = false;
                this._ohneSensor(s);
            }, 1500);
        },

        _sensorAus(s) {
            if (s.sensor) window.removeEventListener(s.sensorTyp, s.sensor);
            s.sensor = null;
            s.sensorAktiv = false;
            s.matrix = null;
        },

        _ohneSensor(s) {
            s.sensorAktiv = false;
            this._blattZeigen(s, null);
            this.zeichnen(s);
        },

        /** Drehmatrix Gerät → Erde (Spalten: Geräte-x, -y, -z in Ost/Nord/Oben), nach W3C Z-X'-Y'' */
        _matrixAus(alpha, beta, gamma) {
            const cA = cos(alpha), sA = sin(alpha), cB = cos(beta), sB = sin(beta), cG = cos(gamma), sG = sin(gamma);
            let m = [
                [cA * cG - sA * sB * sG, -sA * cB, cA * sG + sA * sB * cG],
                [sA * cG + cA * sB * sG, cA * cB, sA * sG - cA * sB * cG],
                [-cB * sG, sB, cB * cG]
            ];
            // Bildschirm gedreht (Querformat): Geräteachsen mitdrehen
            const winkel = (screen.orientation?.angle ?? window.orientation ?? 0) * RAD;
            if (winkel) {
                const c = Math.cos(winkel), s2 = Math.sin(winkel);
                m = m.map(z => [z[0] * c + z[1] * s2, -z[0] * s2 + z[1] * c, z[2]]);
            }
            return m;
        },

        _glaetten(alt, neu, f) {
            const spalte = (m, j) => [m[0][j], m[1][j], m[2][j]];
            const mischen = (a, b) => a.map((x, i) => x + (b[i] - x) * f);
            const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
            let z = norm(mischen(spalte(alt, 2), spalte(neu, 2)));
            let y = mischen(spalte(alt, 1), spalte(neu, 1));
            const d = y[0] * z[0] + y[1] * z[1] + y[2] * z[2];
            y = norm(y.map((x, i) => x - d * z[i]));
            const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
            return [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]];
        },

        /** Matrix aus Blickrichtung (ohne Sensor) */
        _matrixAusBlick(az, alt) {
            const f = A.vektor(alt, az);
            const z = f.map(x => -x);
            const oben = [0, 0, 1];
            const d = oben[0] * f[0] + oben[1] * f[1] + oben[2] * f[2];
            let y = oben.map((x, i) => x - d * f[i]);
            const l = Math.hypot(...y) || 1;
            y = y.map(x => x / l);
            const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
            return [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]];
        },

        _arProjektion(s) {
            const M = s.sensorAktiv && s.matrix ? s.matrix : this._matrixAusBlick(s.blick.az, s.blick.alt);
            s.aktuelleMatrix = M;
            const B = s.b, H = s.h;
            const f = (H / 2) / Math.tan(32 * RAD);
            const cx = B / 2, cy = H * 0.4;
            s.ar = { f, cx, cy, M };
            return h => {
                const dx = M[0][0] * h[0] + M[1][0] * h[1] + M[2][0] * h[2];
                const dy = M[0][1] * h[0] + M[1][1] * h[1] + M[2][1] * h[2];
                const dz = M[0][2] * h[0] + M[1][2] * h[1] + M[2][2] * h[2];
                if (dz > -0.08) return null;
                return [cx + f * dx / -dz, cy - f * dy / -dz];
            };
        },

        /** Boden, Horizontlinie, Kompass und Zielkreis (Handy) */
        _arVorne(s, c, bas) {
            const proj = s.proj;
            const huegel = az => 1.1 * Math.sin(az * 3 * RAD) + 0.7 * Math.sin((az * 7 + 40) * RAD) + 0.4 * Math.sin((az * 13 + 10) * RAD) + 0.6;
            c.fillStyle = '#120d0c';
            for (let az = 0; az < 360; az += 4) {
                for (let alt = -90; alt < 0; alt += 10) {
                    const oben1 = alt + 10 >= 0 ? huegel(az) : alt + 10, oben2 = alt + 10 >= 0 ? huegel(az + 4) : alt + 10;
                    const ecken = [[alt, az], [alt, az + 4.4], [oben2, az + 4.4], [oben1, az]].map(([a, z]) => proj(horAus(a, z)));
                    if (ecken.some(p => !p)) continue;
                    c.beginPath();
                    ecken.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1]));
                    c.fill();
                }
            }
            c.strokeStyle = '#ffb36b88';
            c.lineWidth = 1;
            c.beginPath();
            let vorher = null;
            for (let az = 0; az <= 360; az += 2) {
                const p = proj(horAus(huegel(az), az));
                if (p && vorher) c.lineTo(p[0], p[1]);
                else if (p) c.moveTo(p[0], p[1]);
                vorher = p;
            }
            c.stroke();
            // Himmelsrichtungen am Horizont
            c.font = '700 13px Google-sans, system-ui, sans-serif';
            c.fillStyle = '#ffffffaa';
            kuerzel().forEach((name, i) => {
                const p = proj(horAus(4, i * 45));
                if (p) c.fillText(name, p[0] - c.measureText(name).width / 2, p[1]);
            });

            // Blickrichtung (Kompass) und was im Zielkreis steht
            const M = s.aktuelleMatrix;
            const vorn = [-M[0][2], -M[1][2], -M[2][2]];
            const az = A.norm(Math.atan2(vorn[0], vorn[1]) / RAD);
            const hoehe = Math.asin(klemmen(vorn[2], -1, 1)) / RAD;
            const kompass = s.q('kompass').children;
            kompass[0].textContent = A.richtungKurz(az - 45);
            kompass[1].firstElementChild.textContent = `${A.richtungKurz(az)} · ${Math.round(az)}°${Math.abs(hoehe) > 8 ? ` · ${hoehe > 0 ? '↑' : '↓'}${Math.round(Math.abs(hoehe))}°` : ''}`;
            kompass[2].textContent = A.richtungKurz(az + 45);
            const ziel = this._imZiel(s);
            s.ziel = ziel;
            const label = ziel ? (ziel.art === 'sternbild' ? (LABEL_NAME[ziel.id] || ziel.name) : ziel.name || ziel.bez) : '';
            s.q('ziel').firstElementChild.textContent = label;
            const zeigen = s.auswahl || ziel;
            if (zeigen) this._blattZeigen(s, zeigen);
            else if (s.blattObjekt) this._blattZeigen(s, null);
        },

        _imZiel(s) {
            const { cx, cy } = s.ar;
            let bester = null, abstand = Infinity;
            s.treffer.forEach(t => {
                if (t.obj.art === 'sternbild') return;
                if (t.obj.art === 'stern' && !t.obj.info && t.obj.hell > 1.5) return; // nur bekannte Sterne – sonst lieber das Sternbild
                const d = Math.hypot(t.x - cx, t.y - cy);
                const grenze = t.obj.art === 'planet' || t.obj.art === 'mond' ? 60 : t.obj.art === 'stern' ? 26 : 40;
                if (d < grenze && d - t.prio * 10 < abstand) { abstand = d - t.prio * 10; bester = t.obj; }
            });
            if (bester) return bester;
            // Sonst: das Sternbild, dessen Linien dem Zielkreis am nächsten sind
            let sb = null, nah = 80;
            s.linien.forEach(([x1, y1, x2, y2, bild]) => {
                if (bild.rang > 2) return;
                const d = Math.min(Math.hypot(x1 - cx, y1 - cy), Math.hypot(x2 - cx, y2 - cy), Math.hypot((x1 + x2) / 2 - cx, (y1 + y2) / 2 - cy));
                if (d < nah) { nah = d; sb = bild; }
            });
            return sb;
        }
    };

    window.Sternwarte = Sternwarte;
})();
