// Kiai-Zähler: zählt Kiai-Starts und teilt den Stand mit anderen Mods.
// Kanal „zaehler“ → { kiai }, auf „zaehler.frage“ antwortet die Mod nur der fragenden Mod.
let kiai = 0;

const melden = an => astrie.mods.senden('zaehler', { kiai }, an);

astrie.on('start', async () => {
    kiai = (await astrie.speicher.lesen('kiai')) || 0;
    await melden();
});

astrie.on('kiai', async ({ type }) => {
    if (type !== 'start') return;
    kiai += 1;
    await astrie.speicher.schreiben('kiai', kiai);
    await melden();
});

astrie.on('nachricht', async ({ von, kanal }) => {
    if (kanal === 'zaehler.frage') await melden(von);
});
