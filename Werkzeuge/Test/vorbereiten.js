// Ersatz für die Teile von AstrieOS, die der Mod-Kern anspricht – und eine eigene Datenbank, damit der Test nie an
// echte Mods kommt, auch wenn jemand die Seite von Hand öffnet.
const oeffnen = IDBFactory.prototype.open;
IDBFactory.prototype.open = function (name, version) { return oeffnen.call(this, `test_${name}`, version); };

window.TestHintergrund = 'eigener';
window.Nutzerspeicher = {
    werte: {},
    getSetting(name, sonst) { return this.werte[name] ?? sonst; },
    setSetting(name, wert) { this.werte[name] = wert; },
    ladeHintergrund(url) { window.TestHintergrund = url; },
    async _restoreSavedBackground() { window.TestHintergrund = 'eigener'; }
};
window.Popup = { confirm: async () => true, toast() {}, alert() {} };
