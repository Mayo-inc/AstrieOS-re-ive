// Beispiel-Mod: ein Widget auf dem lebendigen Desktop von Orbit.
// Erlaubnis „widget“ in mod.json. Das Widget ist nur Inhalt (Text, Zahl, Balken, Knöpfe) – AstrieOS zeichnet es.

const tag = () => new Date().toISOString().slice(0, 10);
let daten = { besuche: 0, seit: tag(), heute: 0, tag: tag() };

async function zeigen() {
    const naechster = Math.ceil((daten.besuche + 1) / 10) * 10;
    await astrie.widget.zeigen({
        titel: 'Besucher-Zähler',
        zahl: daten.besuche,
        einheit: daten.besuche === 1 ? 'Besuch' : 'Besuche',
        untertitel: `Noch ${naechster - daten.besuche} bis ${naechster}`,
        fortschritt: (daten.besuche % 10) / 10,
        zeilen: [
            { text: 'Heute', wert: String(daten.heute) },
            { text: 'Gezählt seit', wert: new Date(daten.seit).toLocaleDateString('de-DE') }
        ],
        knoepfe: [{ id: 'nochmal', text: '+1' }, { id: 'reset', text: 'Zurücksetzen' }],
        farbe: '#8fe3a8'
    });
}

async function zaehlen() {
    daten.besuche += 1;
    if (daten.tag !== tag()) { daten.tag = tag(); daten.heute = 0; }
    daten.heute += 1;
    await astrie.speicher.schreiben('daten', daten);
    await zeigen();
}

astrie.on('start', async () => {
    daten = { ...daten, ...((await astrie.speicher.lesen('daten')) || {}) };
    await zaehlen();
});

astrie.on('widget.knopf', async ({ knopf }) => {
    if (knopf === 'nochmal') return zaehlen();
    if (knopf === 'reset') {
        daten = { besuche: 0, seit: tag(), heute: 0, tag: tag() };
        await astrie.speicher.schreiben('daten', daten);
        await zeigen();
        await astrie.toast('Zähler zurückgesetzt.', 'success');
    }
});
