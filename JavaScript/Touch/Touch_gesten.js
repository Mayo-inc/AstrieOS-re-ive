/* Touch-Gesten in den Apps: nach links oder rechts wischen = nächste oder vorige „Seite“. Gilt für alle Designs.
 *
 *   Einstellungen   in einem Bereich: nächster/voriger Bereich (Reihenfolge der Übersicht), vor dem ersten: Übersicht
 *   Konto           nächster/voriger Reiter
 *   Mediaplayer     auf Cover, Titel oder kleinem Player: nächstes/voriges Lied; unten: Lyrics / Als Nächstes. Hoch und runter: Touch_musik.js
 *   Designs         können eigene Zonen melden: design.wischZone(ziel) → { teil, los(richtung) } oder null
 *
 * richtung: 1 = weiter (nach links gewischt), -1 = zurück. Die Erkennung selbst macht Touch.wischen (Touch.js).
 * Damit der Browser die Bewegung nicht selbst nimmt, haben die Zonen in Touch.css touch-action: pan-y. */
(() => {
    const T = () => window.Touch;
    // Hier hat seitliches Ziehen schon eine andere Bedeutung
    const NICHT = 'input, select, textarea, [contenteditable="true"], [role="slider"], .On-halten, .Mediaplayer-hit-circle, .Mediaplayer-visualizer';

    /** Liegt zwischen Ziel und Zone etwas, das man selbst seitlich scrollen kann (Chips, Reiter …)? */
    const scrolltSeitlich = (ziel, zone) => {
        for (let n = ziel; n && n !== zone; n = n.parentElement) {
            if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
        }
        return false;
    };

    const nachbar = (liste, aktuell, richtung) => liste[liste.indexOf(aktuell) + richtung];

    const einstellungen = ziel => {
        const teil = ziel.closest('.Einstellungen-placeholder.Open .Os-seite.an');
        const orbit = window.Orbit;
        if (!teil || !orbit?._osSeite || orbit.osSeiteAktiv === 'uebersicht' || teil.closest('.Os-sucht')) return null;
        return {
            teil,
            los: richtung => {
                const ids = ['uebersicht', ...[...document.querySelectorAll('.Einstellungen-placeholder .Os-kachel')].map(k => k.dataset.bereich)];
                const id = nachbar(ids, orbit.osSeiteAktiv, richtung);
                if (!id) return false;
                T().seiteVonLinks = richtung < 0;
                orbit._osSeite(id);
                T().seiteVonLinks = false;
                return true;
            }
        };
    };

    const konto = ziel => {
        const teil = ziel.closest('.On.Open .On-inhalt');
        const orbit = window.Orbit;
        if (!teil || !orbit?._ncAnsicht) return null;
        return {
            teil,
            los: richtung => {
                const ids = [...document.querySelectorAll('.On.Open .On-reiter [data-reiter]')].map(b => b.dataset.reiter);
                const id = ids.includes(orbit.ncAnsicht) && nachbar(ids, orbit.ncAnsicht, richtung);
                if (!id) return false;
                orbit._ncAnsicht(id);
                hinein(teil, richtung);
                return true;
            }
        };
    };

    const player = ziel => {
        if (!ziel.closest('.Mediaplayer-placeholder.Open :is(.Mediaplayer-cover, .Mediaplayer-title-wrap, .Mediaplayer-arthur)')) return null;
        const mp = window.Mediaplayer;
        if (!mp?.step || (mp.tracks?.length || 0) < 2) return null;
        const teil = document.querySelector('.Mediaplayer-placeholder.Open .Mediaplayer-cover');
        return { teil, los: richtung => { mp.step(richtung); hinein(teil, richtung); return true; } };
    };

    /** Kleiner Player der Bibliothek: Lied. Unterer Teil des großen: Lyrics ↔ Als Nächstes */
    const musik = ziel => {
        const mini = ziel.closest('.Mu.touch .Mu-mini'), unten = !mini && ziel.closest('.Mediaplayer-placeholder.Open .Mh-unten'), mp = window.Mediaplayer;
        if (mini && mp?.step && (mp.tracks?.length || 0) > 1) return { teil: mini.querySelector('.Mu-mini-auf'), los: richtung => { mp.step(richtung); hinein(mini.querySelector('.Mu-mini-auf'), richtung); return true; } };
        if (unten) return { teil: unten.querySelector('.Mh-feld'), los: richtung => window.TouchMusik?.blaettern(richtung) && (hinein(unten.querySelector('.Mh-feld'), richtung), true) };
        return null;
    };

    const ruhig = () => document.documentElement.classList.contains('anim-ruhig') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    /** Neuer Inhalt kommt von der Seite, zu der man blättert. */
    const hinein = (teil, richtung) => {
        if (!teil || ruhig()) return;
        teil.animate([{ translate: `${richtung * 48}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.2, .9, .25, 1)' });
    };

    const zoneFuer = ziel => {
        const t = T();
        if (!t?.aktiv || !(ziel instanceof Element) || ziel.closest(NICHT)) return null;
        const zone = einstellungen(ziel) || konto(ziel) || player(ziel) || musik(ziel) || t._designs?.[t.design]?.wischZone?.(ziel) || null;
        return zone && !scrolltSeitlich(ziel, zone.teil) ? zone : null;
    };

    let zone = null;
    let gewischt = false;
    const loslassen = () => {
        if (!zone) return;
        zone.teil?.style.removeProperty('translate');
        zone = null;
    };

    const start = () => {
        T().wischen(document.documentElement, {
            richtung: 'seite', schwelle: 70,
            abbrechen: event => {
                if (!event.isPrimary) return true;
                loslassen();
                zone = zoneFuer(event.target);
                return !zone;
            },
            beiStart: () => { gewischt = true; },
            // Der Inhalt geht etwas mit dem Finger mit
            beiZug: (weg, dx) => { if (zone?.teil && !ruhig()) zone.teil.style.translate = `${Math.max(-60, Math.min(60, dx * 0.35))}px 0`; },
            beiEnde: (geschafft, weg, tempo, dx) => {
                const z = zone;
                const teil = z?.teil;
                const rest = teil?.style.translate;
                loslassen();
                window.setTimeout(() => { gewischt = false; }, 80);
                const gewechselt = geschafft && z?.los(dx < 0 ? 1 : -1);
                // Nichts mehr da oder zu kurz gewischt: zurückfedern
                if (!gewechselt && rest && !ruhig()) teil.animate([{ translate: rest }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.34, 1.4, .5, 1)' });
            }
        });
        // Wischen ist kein Antippen: der Klick danach zählt nicht
        document.addEventListener('click', event => {
            if (!gewischt) return;
            event.preventDefault();
            event.stopPropagation();
        }, true);
    };

    window.TouchGesten = { hinein };
    if (window.Touch) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
