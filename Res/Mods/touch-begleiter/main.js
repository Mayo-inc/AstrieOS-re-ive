// Beispiel-Mod für die Touch-Oberfläche (Handy) – Doku: JavaScript/Astrie framework/MODDING-TOUCH.md
//
//  - astrie.desktop.verknuepfung()  eigene „App“: am Handy in der App-Liste (Gruppe „Mods“), in der Suche
//                                    und im Design Sticker als Kachel auf der Startseite
//  - astrie.on('desktop.verknuepfung') Antippen der App
//  - astrie.on('touch')              Touch-Oberfläche an/aus oder Design gewechselt
//  - astrie.touch.info()             Zustand beim Start
//  - astrie.widget.zeigen()          Karte: am Handy unter „Von deinen Mods“ (App-Liste, Sticker-Startseite)

const DESIGN_FARBE = { material: '#8fb8ff', orbit: '#b49cff', sticker: '#ffd24a' };

let touch = { aktiv: false, design: null };
let daten = { tipps: 0, wechsel: 0 };

async function zeigen() {
    await astrie.widget.zeigen({
        titel: 'Touch-Begleiter',
        zahl: daten.tipps,
        einheit: daten.tipps === 1 ? 'Tipp' : 'Tipps',
        untertitel: touch.aktiv ? `Du bist am Handy · ${touch.designName}` : 'Am Desktop – am Handy wird es spannender',
        zeilen: [
            { text: 'Design', wert: touch.designName || '–' },
            { text: 'Design-Wechsel', wert: String(daten.wechsel) },
            { text: 'Geteilter Bildschirm', wert: touch.geteilt ? 'ja' : 'nein' }
        ],
        farbe: DESIGN_FARBE[touch.design] || '#8fe3a8',
        bild: 'assets/icon.svg',
        knoepfe: [{ id: 'reset', text: 'Zurücksetzen' }]
    });
}

async function appAnlegen() {
    await astrie.desktop.verknuepfung({
        id: 'start',
        name: 'Begleiter',
        bild: 'assets/icon.svg',
        beschreibung: 'Antippen zählt mit',
        farbe: '#ffd24a'
    });
}

astrie.on('start', async () => {
    daten = { ...daten, ...((await astrie.speicher.lesen('daten')) || {}) };
    touch = await astrie.touch.info();
    await appAnlegen();
    await zeigen();
});

astrie.on('touch', async ({ aktiv, design }) => {
    const vorher = touch.design;
    touch = await astrie.touch.info();
    if (aktiv && vorher && design !== vorher) {
        daten.wechsel += 1;
        await astrie.speicher.schreiben('daten', daten);
        await astrie.toast(`Neues Design: ${touch.designName} ✨`, 'success');
    }
    await zeigen();
});

astrie.on('desktop.verknuepfung', async ({ id }) => {
    if (id !== 'start') return;
    daten.tipps += 1;
    await astrie.speicher.schreiben('daten', daten);
    touch = await astrie.touch.info();
    await astrie.toast(touch.aktiv ? `Hallo vom Handy! (${daten.tipps}×)` : `Hallo vom Desktop! (${daten.tipps}×)`, 'info');
    await zeigen();
});

astrie.on('widget.knopf', async ({ knopf }) => {
    if (knopf !== 'reset') return;
    daten = { tipps: 0, wechsel: 0 };
    await astrie.speicher.schreiben('daten', daten);
    await zeigen();
});
