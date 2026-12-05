// Beispiel-Mod für den Big-Screen-Modus (TV-Modus) – Doku: JavaScript/Astrie framework/MODDING-TV.md
//
//  - astrie.on('tv')               TV-Modus an/aus → begrüßen, Widget auffrischen
//  - astrie.on('controller')       Controller verbunden/getrennt → Name im Widget
//  - astrie.on('controller.taste') jeder Tastendruck (Erlaubnis „controller“) → zählen, Konami-Code
//  - astrie.tv.info()              Zustand beim Start
//  - astrie.widget.zeigen()        Karte auf der TV-Startseite („Von deinen Mods“) und auf dem Orbit-Desktop

const KONAMI = ['HOCH', 'HOCH', 'RUNTER', 'RUNTER', 'LINKS', 'RECHTS', 'LINKS', 'RECHTS', 'B', 'A'];
const NAMEN = { xbox: 'Xbox', playstation: 'PlayStation', nintendo: 'Nintendo', standard: 'Controller' };

let tv = { aktiv: false, controller: [], art: null };
let daten = { tasten: 0, lieblings: {}, konami: 0 };
let letzte = [];
let speichernTimer = 0;

function lieblingstaste() {
    const [taste, anzahl] = Object.entries(daten.lieblings).sort((a, b) => b[1] - a[1])[0] || [];
    return taste ? `${taste} (${anzahl}×)` : '–';
}

async function zeigen() {
    const controller = tv.controller[0] || 'keiner verbunden';
    await astrie.widget.zeigen({
        titel: 'TV-Begleiter',
        zahl: daten.tasten,
        einheit: daten.tasten === 1 ? 'Tastendruck' : 'Tastendrücke',
        untertitel: tv.aktiv ? 'Du bist im TV-Modus 📺' : 'Starte den TV-Modus mit deinem Controller',
        zeilen: [
            { text: 'Controller', wert: controller },
            { text: 'Lieblingstaste', wert: lieblingstaste() },
            { text: 'Konami-Codes', wert: String(daten.konami) }
        ],
        fortschritt: (daten.tasten % 100) / 100,
        farbe: tv.art === 'playstation' ? '#6fa8ff' : tv.art === 'xbox' ? '#7ee08a' : '#e0a0ff',
        knoepfe: [{ id: 'reset', text: 'Zurücksetzen' }, { id: 'hallo', text: 'Hallo!' }]
    });
}

// Speichern gebündelt: nicht bei jedem Tastendruck (Grenze: der Speicher ist für Daten, nicht für Spam)
function spaeterSpeichern() {
    clearTimeout(speichernTimer);
    speichernTimer = setTimeout(() => astrie.speicher.schreiben('daten', daten), 1500);
}

astrie.on('start', async () => {
    daten = { ...daten, ...((await astrie.speicher.lesen('daten')) || {}) };
    tv = await astrie.tv.info();
    await zeigen();
});

astrie.on('tv', async ({ aktiv }) => {
    tv = await astrie.tv.info();
    if (aktiv) {
        await astrie.toast('Willkommen auf dem großen Bildschirm!', 'success');
        try { await astrie.audio.abspielen('notification-done'); } catch (fehler) { astrie.warn(fehler.message); }
    }
    await zeigen();
});

astrie.on('controller', async ({ ereignis, name, art }) => {
    tv = await astrie.tv.info();
    if (ereignis === 'verbunden') astrie.log(`${name} verbunden (${NAMEN[art] || art})`);
    await zeigen();
});

astrie.on('controller.taste', async ({ taste }) => {
    daten.tasten += 1;
    daten.lieblings[taste] = (daten.lieblings[taste] || 0) + 1;
    letzte = [...letzte, taste].slice(-KONAMI.length);
    if (letzte.join() === KONAMI.join()) {
        daten.konami += 1;
        letzte = [];
        await astrie.toast('↑ ↑ ↓ ↓ ← → ← → B A – Konami-Code! 🎮', 'success');
        try { await astrie.audio.abspielen('notification-done'); } catch { /* Audio ausgeschaltet */ }
    }
    spaeterSpeichern();
    // Widget höchstens alle ~0,6 s auffrischen (Grenze: 20 Aktualisierungen pro 10 s)
    if (!zeigen.wartet) {
        zeigen.wartet = true;
        setTimeout(async () => { zeigen.wartet = false; await zeigen(); }, 600);
    }
});

astrie.on('widget.knopf', async ({ knopf }) => {
    if (knopf === 'reset') {
        daten = { tasten: 0, lieblings: {}, konami: 0 };
        await astrie.speicher.schreiben('daten', daten);
    }
    if (knopf === 'hallo') await astrie.toast(tv.aktiv ? 'Hallo vom Sofa! 🛋️' : 'Hallo vom Desktop!', 'info');
    await zeigen();
});

astrie.on('stopp', () => astrie.speicher.schreiben('daten', daten));
