// Astrie framework – Desktop-Verknüpfungen von Mods.
//
// Eine Mod mit der Erlaubnis „desktop“ legt mit astrie.desktop.verknuepfung({ id, name, bild }) ein Symbol
// auf den Desktop (Re-ive!: Spalte links unter der Topbar, Orbit: Reihe oben in der Mitte). Ein Klick schickt
// der Mod das Ereignis „desktop.verknuepfung“ ({ id }) – was dann passiert, entscheidet die Mod.
// Wie Widgets gibt es Verknüpfungen nur, solange die Mod läuft. Daten: AstrieMods.verknuepfungen (Mod_kern.js).
const AstrieModDesktop = {
    leiste: null,

    init() {
        window.addEventListener('astrie-mod-verknuepfungen', () => this.zeichnen());
        window.addEventListener('astrie-mods-changed', () => this.zeichnen());
    },

    zeichnen() {
        const liste = window.AstrieMods?.alleVerknuepfungen?.() || [];
        if (!liste.length) {
            this.leiste?.remove();
            this.leiste = null;
            return;
        }
        if (!this.leiste) {
            this.leiste = document.createElement('nav');
            this.leiste.className = 'Astrie-dt-symbole';
            this.leiste.setAttribute('aria-label', 'Verknüpfungen von Mods');
            // Hinter die Fenster, über den Hintergrund (und über den lebendigen Desktop von Orbit)
            document.querySelector('.Desktop-hintergrund')?.after(this.leiste) || document.body.prepend(this.leiste);
        }
        this.leiste.replaceChildren(...liste.map(v => this._symbol(v)));
    },

    _symbol(v) {
        const knopf = document.createElement('button');
        knopf.type = 'button';
        knopf.className = 'Astrie-dt-symbol';
        knopf.title = v.beschreibung ? `${v.name} – ${v.beschreibung}` : `${v.name} (Mod „${v.mod}“)`;
        if (v.farbe) knopf.style.setProperty('--dt-farbe', v.farbe);
        const bild = document.createElement('span');
        bild.className = 'Astrie-dt-bild';
        if (v.bild) {
            const img = document.createElement('img');
            img.src = v.bild;
            img.alt = '';
            img.draggable = false;
            bild.append(img);
        } else {
            bild.textContent = (v.name.trim()[0] || '?').toUpperCase();
        }
        const name = document.createElement('span');
        name.className = 'Astrie-dt-name';
        name.textContent = v.name;
        knopf.append(bild, name);
        knopf.addEventListener('click', () => {
            knopf.animate([{ transform: 'scale(0.92)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
            window.AstrieMods._sound()?.play?.('default-select');
            if (!window.AstrieMods.verknuepfungOeffnen(v.modId, v.id)) {
                window.Popup?.toast?.(`„${v.mod}“ reagiert gerade nicht auf die Verknüpfung.`, { title: v.name, type: 'warning' });
            }
        });
        return knopf;
    }
};

window.AstrieModDesktop = AstrieModDesktop;
AstrieModDesktop.init();
