// Beispiel-Mod für AstrieOS. Alles läuft über `astrie` – mehr gibt es in einer Mod nicht.

astrie.on('start', async () => {
    const starts = ((await astrie.speicher.lesen('starts')) ?? 0) + 1;
    await astrie.speicher.schreiben('starts', starts);
    astrie.log(`Gestartet zum ${starts}. Mal`);
    await astrie.toast(`Hallo! Das ist mein ${starts}. Start.`);
});

astrie.on('kiai', async ({ type }) => {
    if (type !== 'start') return;
    try {
        await astrie.untertitel.zeigen('Kiai!', 1500);
        await astrie.effekt.blitz('#bd82eb', 250);
    } catch (error) {
        // z. B. wenn „Flashing lights“ in den Einstellungen aus ist.
        astrie.warn(error.message);
    }
});

astrie.on('fenster.geoeffnet', ({ title }) => astrie.log(`Fenster geöffnet: ${title}`));
