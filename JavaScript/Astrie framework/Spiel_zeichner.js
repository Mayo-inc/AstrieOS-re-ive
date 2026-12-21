// Astrie framework – Zeichner der Spiel-Engine (WebGL2). Läuft im Mod-Worker, lädt nur für Spiele.
// Gegenstelle in C#: Werkzeuge/AstrieDotNet/Astrie.Spiel.Web/WebPlattform.cs.
// Ein Sprite ist eine Instanz aus 40 Byte (Aufbau: struct Sprite in Astrie.Spiel/Stift.cs).

const SPRITE_BYTES = 40;
const SCHRIFT = '/Res/Font/Google-sans/GoogleSans-Bold-latein.woff2';

const VERTEX = `#version 300 es
layout(location = 0) in vec2 mitte;
layout(location = 1) in vec2 groesse;
layout(location = 2) in float drehung;
layout(location = 3) in vec4 ausschnitt;
layout(location = 4) in vec4 farbe;
uniform vec2 flaeche;
uniform float skala;
out vec2 uv;
out vec2 lokal;
out vec4 ton;
flat out vec4 form;   // halbe Größe, Eckenradius, Linienbreite
flat out float istForm;
flat out float kante;  // Formen: 1 / Breite des Übergangs in Spiel-Einheiten (1 Pixel, bei Schatten breiter)
flat out float weich;  // 1 = weicher Rand (Schatten), sonst 0
void main() {
    vec2 ecke = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    istForm = ausschnitt.x < 0.0 ? 1.0 : 0.0;
    float w = ausschnitt.y * istForm;
    kante = skala / max(w * skala, 1.0);
    weich = w * skala > 1.0 ? 1.0 : 0.0;
    vec2 p = (ecke - 0.5) * (groesse + istForm * (2.0 / skala + w));   // Formen: Platz für weiche Kanten
    lokal = p;
    form = vec4(groesse * 0.5, ausschnitt.zw);
    float c = cos(drehung), s = sin(drehung);
    p = mitte + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    gl_Position = vec4(p.x / flaeche.x * 2.0 - 1.0, 1.0 - p.y / flaeche.y * 2.0, 0.0, 1.0);
    uv = mix(ausschnitt.xy, ausschnitt.zw, ecke);
    ton = vec4(farbe.rgb * farbe.a, farbe.a);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D bild;
uniform float skala;
in vec2 uv;
in vec2 lokal;
in vec4 ton;
flat in vec4 form;
flat in float istForm;
flat in float kante;
flat in float weich;
out vec4 ergebnis;
void main() {
    if (istForm < 0.5) { ergebnis = texture(bild, uv) * ton; return; }
    vec2 q = abs(lokal) - form.xy + form.z;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - form.z;
    if (form.w > 0.0) d = abs(d + form.w * 0.5) - form.w * 0.5;
    float a = clamp(0.5 - d * kante, 0.0, 1.0);
    if (weich > 0.5) a = a * a * (3.0 - 2.0 * a);
    ergebnis = ton * a;
}`;

/** Schrift für stift.Text. Muss vor der Sperre des Workers laufen. Ohne sie gilt die Systemschrift. */
export async function schriftLaden() {
    try {
        const schrift = new FontFace('AstrieSpiel', await (await fetch(SCHRIFT)).arrayBuffer());
        self.fonts.add(await schrift.load());
    } catch {}
}

/** beiKontext(weg): Die Grafikkarte wurde uns weggenommen (true) oder ist wieder da (false). */
export function erstelleZeichner(canvas, beiKontext = () => {}) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Dieses Gerät oder dieser Browser kann gerade kein WebGL2.');

    const bilder = new Map();   // Nummer → { textur, laden } – laden() legt die Textur neu an
    const textCanvas = new OffscreenCanvas(1, 1);
    const text2d = textCanvas.getContext('2d', { willReadFrequently: true });
    let naechstesBild = 1;
    let uniforms = null;
    let weg = false;
    let skala = 1;              // Pixel pro Spiel-Einheit
    let puffer = new Uint8Array(1024 * SPRITE_BYTES);
    let stapelPuffer = new Int32Array(64);
    let stapelZahlen = new Float32Array(stapelPuffer.buffer); // dieselben Bytes: Ausschnitt als Kommazahlen

    function aufbauen() {
        const programm = gl.createProgram();
        for (const [art, quelle] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
            const shader = gl.createShader(art);
            gl.shaderSource(shader, quelle);
            gl.compileShader(shader);
            gl.attachShader(programm, shader);
        }
        gl.linkProgram(programm);
        if (!gl.getProgramParameter(programm, gl.LINK_STATUS) && !gl.isContextLost()) {
            const logs = gl.getAttachedShaders(programm).map(s => gl.getShaderInfoLog(s)).join('\n');
            throw new Error(`Shader: ${gl.getProgramInfoLog(programm)}\n${logs}`);
        }
        gl.useProgram(programm);
        uniforms = { flaeche: gl.getUniformLocation(programm, 'flaeche'), skala: gl.getUniformLocation(programm, 'skala') };
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        for (let i = 0; i < 5; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribDivisor(i, 1);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // Farben haben Alpha schon eingerechnet
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        bilder.forEach(bild => bild.laden());
    }

    canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault(); // sonst kommt die Grafik nie zurück
        weg = true;
        beiKontext(true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
        aufbauen();
        weg = false;
        beiKontext(false);
    });

    function neuesBild(hochladen, nummer = naechstesBild++) {
        const bild = { textur: null, laden() {
            bild.textur = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, bild.textur);
            hochladen();
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        } };
        bilder.set(nummer, bild);
        bild.laden();
        return nummer;
    }

    const bildAnlegen = (breite, hoehe, rgba, nummer) =>
        neuesBild(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, breite, hoehe, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba), nummer);

    /** Text in der echten Auflösung malen, damit er scharf ist. Gibt { nummer, breite, hoehe } in Spiel-Einheiten zurück. */
    function textAnlegen(text, groesse) {
        const px = Math.max(1, Math.min(512, groesse * skala));
        const schrift = `700 ${px}px AstrieSpiel, system-ui, sans-serif`;
        text2d.font = schrift;
        const breite = Math.min(4096, Math.ceil(text2d.measureText(text).width) + 4);
        const hoehe = Math.ceil(px * 1.3) + 2;
        const nummer = neuesBild(() => {
            textCanvas.width = breite;
            textCanvas.height = hoehe;
            text2d.font = schrift;
            text2d.textAlign = 'center';
            text2d.textBaseline = 'middle';
            text2d.fillStyle = '#fff';
            text2d.fillText(text, breite / 2, hoehe / 2);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textCanvas);
        });
        const einheit = groesse / px;
        return { nummer, breite: breite * einheit, hoehe: hoehe * einheit };
    }

    /** Startpunkt der Instanzen verschieben (WebGL2 kennt kein „baseInstance“). */
    function abSprite(nummer) {
        const o = nummer * SPRITE_BYTES;
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, SPRITE_BYTES, o);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, SPRITE_BYTES, o + 8);
        gl.vertexAttribPointer(2, 1, gl.FLOAT, false, SPRITE_BYTES, o + 16);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, SPRITE_BYTES, o + 20);
        gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, SPRITE_BYTES, o + 36);
    }

    /**
     * sprites: Uint8Array. stapel: Int32Array mit je 6 Zahlen (Bild, Anzahl, Ausschnitt x, y, Breite, Höhe; der
     * Ausschnitt als float32 in denselben Bytes, Breite < 0 = keiner), siehe struct Stapel in Astrie.Spiel/Stift.cs.
     */
    function zeichnenRoh(sprites, spriteBytes, stapel, stapelLaenge, hintergrund, breite, hoehe) {
        if (weg) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor((hintergrund & 255) / 255, (hintergrund >> 8 & 255) / 255, (hintergrund >> 16 & 255) / 255, 1);
        gl.disable(gl.SCISSOR_TEST);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!spriteBytes) return;
        const zahlen = stapel.buffer === stapelPuffer.buffer ? stapelZahlen : new Float32Array(stapel.buffer, stapel.byteOffset, stapel.length);
        gl.uniform2f(uniforms.flaeche, breite, hoehe);
        gl.uniform1f(uniforms.skala, canvas.width / breite);
        gl.bufferData(gl.ARRAY_BUFFER, sprites, gl.STREAM_DRAW, 0, spriteBytes);
        let start = 0;
        const s = canvas.width / breite;
        for (let i = 0; i < stapelLaenge; i += 6) {
            if (zahlen[i + 4] < 0) gl.disable(gl.SCISSOR_TEST);
            else {
                gl.enable(gl.SCISSOR_TEST);
                const x = Math.floor(zahlen[i + 2] * s), y = Math.floor(zahlen[i + 3] * s);
                const r = Math.ceil((zahlen[i + 2] + zahlen[i + 4]) * s), u = Math.ceil((zahlen[i + 3] + zahlen[i + 5]) * s);
                gl.scissor(x, canvas.height - u, Math.max(0, r - x), Math.max(0, u - y));
            }
            abSprite(start);
            gl.bindTexture(gl.TEXTURE_2D, bilder.get(stapel[i])?.textur ?? null);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stapel[i + 1]);
            start += stapel[i + 1];
        }
    }

    aufbauen();
    bildAnlegen(1, 1, new Uint8Array([255, 255, 255, 255]), 0); // Nummer 0: Formen, das Bild wird nie gelesen

    return {
        gl,
        bildAnlegen,
        textAnlegen,
        zeichnenRoh,
        /** Neue Auflösung. `breite` sind Spiel-Einheiten. Löscht das Bild, danach sofort neu zeichnen. */
        groesse(pixelBreite, pixelHoehe, breite) {
            canvas.width = pixelBreite;
            canvas.height = pixelHoehe;
            skala = pixelBreite / breite;
        },
        /** Modul „spiel“ für runtime.setModuleImports. Die Ansichten aus C# gelten nur während des Aufrufs. */
        importe: {
            bildErstellen: (breite, hoehe, rgba) => bildAnlegen(breite, hoehe, rgba.slice()),
            textErstellen(text, groesse, masse) {
                const t = textAnlegen(text, groesse);
                masse.set(new Float64Array([t.breite, t.hoehe]));
                return t.nummer;
            },
            bildFreigeben(nummer) {
                gl.deleteTexture(bilder.get(nummer)?.textur ?? null);
                bilder.delete(nummer);
            },
            zeichnen(sprites, stapel, hintergrund, breite, hoehe) {
                if (puffer.length < sprites.byteLength) puffer = new Uint8Array(sprites.byteLength * 2);
                if (stapelPuffer.length < stapel.length) {
                    stapelPuffer = new Int32Array(stapel.length * 2);
                    stapelZahlen = new Float32Array(stapelPuffer.buffer);
                }
                sprites.copyTo(puffer);
                stapel.copyTo(stapelPuffer);
                zeichnenRoh(puffer, sprites.byteLength, stapelPuffer, stapel.length, hintergrund, breite, hoehe);
            }
        }
    };
}
