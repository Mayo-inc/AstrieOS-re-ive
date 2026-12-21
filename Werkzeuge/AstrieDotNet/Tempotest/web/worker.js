// Misst Spiellogik (C#, interpretiert wie bei einer Mod) und Zeichnen getrennt, wie später im Mod-Worker.
import { erstelleZeichner } from './Spiel_zeichner.js';

const SZENEN = ['Objekte', 'Daten', 'Kollision'];
const ANZAHLEN = [500, 2000, 5000, 10000];
const BREITE = 1280, HOEHE = 720;
const AUFWAERMEN_MS = 1500, MESSEN_BILDER = 200, MESSEN_MS = 3000, FPS_MS = 3000;

const median = liste => [...liste].sort((a, b) => a - b)[liste.length >> 1];
const naechstesBild = () => new Promise(requestAnimationFrame);

// Nicht self.onmessage: Damit hält sich die .NET-Laufzeit für einen Neben-Thread und startet nie.
self.addEventListener('message', async ({ data }) => {
    try { await testen(data.flaeche); }
    catch (error) { postMessage({ fehler: String(error?.stack || error) }); }
});

async function testen(flaeche) {
    const zeichner = erstelleZeichner(flaeche);
    const { gl } = zeichner;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const grafik = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);

    const ladeStart = performance.now();
    const { dotnet } = await import('./_framework/dotnet.js');
    const runtime = await dotnet.create();
    let jsZeit = 0;
    zeichner.groesse(BREITE, HOEHE, BREITE);
    runtime.setModuleImports('spiel', {
        ...zeichner.importe,
        menue() {},
        zeichnen(...args) {
            const start = performance.now();
            zeichner.importe.zeichnen(...args);
            jsZeit += performance.now() - start;
        }
    });
    const host = (await runtime.getAssemblyExports('TempoHost')).Host;
    const bruecke = (await runtime.getAssemblyExports('Astrie.Spiel.Web')).AstrieOS.Spiele.SpielBruecke;
    host.SpielLaden(new Uint8Array(await (await fetch('Testspiel.dll')).arrayBuffer()));
    const laden = performance.now() - ladeStart;

    const pixel = new Uint8Array(4);
    const zeilen = [];
    const laeufe = SZENEN.flatMap((name, szene) => ANZAHLEN.map(anzahl => ({ name, szene, anzahl })));
    for (const anzahl of ANZAHLEN) laeufe.push({ name: 'Objekte in JS', szene: -1, anzahl });

    for (const { name, szene, anzahl } of laeufe) {
        postMessage({ status: `${name}, ${anzahl} Sprites …` });
        let bild;
        if (szene >= 0) {
            host.Starten(szene, anzahl, BREITE, HOEHE);
            bild = bruecke.Bild;
        } else {
            bild = jsSpiel(anzahl, zeichner, ms => { jsZeit += ms; });
        }
        let t = 0;
        // Der Interpreter übersetzt heiße Schleifen erst nach einer Weile.
        // Jedes Bild abwarten: Ohne Bremse staut sich die Arbeit, bis der Browser den Kontext wegnimmt.
        for (const ende = performance.now() + AUFWAERMEN_MS; performance.now() < ende;) {
            bild(t += 16.667);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        }

        const logik = [], zeichnen = [], ganz = [];
        for (const ende = performance.now() + MESSEN_MS; ganz.length < MESSEN_BILDER && performance.now() < ende;) {
            jsZeit = 0;
            const start = performance.now();
            bild(t += 16.667);
            const nachBild = performance.now();
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // wartet auf die Grafikkarte
            logik.push(nachBild - start - jsZeit);
            zeichnen.push(jsZeit);
            ganz.push(performance.now() - start);
        }

        // Echter Bildtakt
        await naechstesBild();
        const takte = [];
        let letzter = await naechstesBild();
        const beginn = letzter;
        while (letzter - beginn < FPS_MS) {
            bild(t += 16.667);
            const jetzt = await naechstesBild();
            takte.push(jetzt - letzter);
            letzter = jetzt;
        }
        // Ist wirklich etwas auf dem Bild? Sonst misst der Test Leerlauf.
        bild(t += 16.667);
        const alles = new Uint8Array(BREITE * HOEHE * 4);
        gl.readPixels(0, 0, BREITE, HOEHE, gl.RGBA, gl.UNSIGNED_BYTE, alles);
        let gefuellt = 0;
        for (let i = 0; i < alles.length; i += 4) if (alles[i] > 60) gefuellt++;
        const glFehler = gl.getError();
        if (gl.isContextLost() || glFehler || !gefuellt) throw new Error(`${name} ${anzahl}: nichts gezeichnet (WebGL-Fehler ${glFehler}).`);

        const zeile = {
            szene: name, anzahl, logik: median(logik), zeichnen: median(zeichnen), ganz: median(ganz),
            fps: Math.round(takte.length * 1000 / (letzter - beginn)),
            p95: takte.sort((a, b) => a - b)[Math.floor(takte.length * 0.95)],
            gefuellt: Math.round(gefuellt / (BREITE * HOEHE) * 1000) / 10
        };
        zeilen.push(zeile);
        postMessage({ zeile });
    }
    postMessage({ fertig: { grafik, laden: Math.round(laden), isoliert: self.crossOriginIsolated, zeilen } });
}

/** Szene „Objekte“ in JavaScript: zeigt, was die Sprache kostet und was das Zeichnen. */
function jsSpiel(anzahl, zeichner, jsZeitMelden) {
    class Springer {
        constructor() {
            this.x = Math.random() * BREITE; this.y = Math.random() * HOEHE;
            this.tx = (Math.random() - 0.5) * 400; this.ty = (Math.random() - 0.5) * 400;
            this.drehung = 0; this.drehtempo = (Math.random() - 0.5) * 6;
            this.farbe = (Math.random() * 0xffffff | 0x505050 | 0xff000000) >>> 0;
        }
        update(dt) {
            this.x += this.tx * dt; this.y += this.ty * dt; this.drehung += this.drehtempo * dt;
            if (this.x < 0) { this.x = 0; this.tx = -this.tx; } else if (this.x > BREITE) { this.x = BREITE; this.tx = -this.tx; }
            if (this.y < 0) { this.y = 0; this.ty = -this.ty; } else if (this.y > HOEHE) { this.y = HOEHE; this.ty = -this.ty; }
        }
        zeichnen(f, u, o) {
            f[o] = this.x; f[o + 1] = this.y; f[o + 2] = 32; f[o + 3] = 32; f[o + 4] = this.drehung;
            f[o + 5] = 0; f[o + 6] = 0; f[o + 7] = 1; f[o + 8] = 1; u[o + 9] = this.farbe;
        }
    }
    const dinge = Array.from({ length: anzahl }, () => new Springer());
    const floats = new Float32Array(anzahl * 10);
    const uints = new Uint32Array(floats.buffer);
    const bytes = new Uint8Array(floats.buffer);
    const stapel = new Int32Array(6); // Bild 1: der Kreis aus dem ersten C#-Lauf, ohne Ausschnitt
    stapel[0] = 1;
    stapel[1] = anzahl;
    new Float32Array(stapel.buffer).set([0, 0, -1, -1], 2);
    let letzte = 0;
    return t => {
        const dt = Math.min((t - letzte) / 1000, 0.1);
        letzte = t;
        for (const d of dinge) d.update(dt);
        for (let i = 0; i < anzahl; i++) dinge[i].zeichnen(floats, uints, i * 10);
        const start = performance.now();
        zeichner.zeichnenRoh(bytes, bytes.length, stapel, 6, 0x1c1212, BREITE, HOEHE);
        jsZeitMelden(performance.now() - start);
    };
}
