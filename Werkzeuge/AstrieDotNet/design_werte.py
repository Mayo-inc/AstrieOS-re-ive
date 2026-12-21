#!/usr/bin/env python3
"""Holt die Farben der Touch-Designs aus dem CSS und schreibt sie für die Engine nach Astrie.Spiel/Designs.g.cs.

Das CSS bleibt die einzige Liste (ui/Ui_css/Touch_*.css, die --tm-* Werte). Das Skript wertet sie so aus wie der
Browser: Blöcke unter :root mit passenden Klassen, nach Spezifität und Reihenfolge, var() aufgelöst. Regeln mit
„oklch(from var(--tm-quelle) …)“ (eigene Farbe / Material You) gehen als Formel mit, die Engine rechnet sie aus.

    python3 Werkzeuge/AstrieDotNet/design_werte.py            schreiben
    python3 Werkzeuge/AstrieDotNet/design_werte.py --pruefen  nur vergleichen (testen.py macht das auch)
"""
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CSS = [REPO / 'ui/Ui_css' / f for f in ('Touch_material.css', 'Touch_orbit.css', 'Touch_sticker.css', 'Touch_expressive.css')]
ZIEL = REPO / 'Werkzeuge/AstrieDotNet/Astrie.Spiel/Designs.g.cs'
DESIGNS = ['material', 'expressive', 'orbit', 'sticker']


def regeln(text):
    """(Selektor, {Name: Wert}) in Reihenfolge, auch aus @supports-Blöcken."""
    text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
    aus, i = [], 0
    while True:
        auf = text.find('{', i)
        if auf < 0:
            return aus
        kopf = re.split(r'[;}]', text[i:auf])[-1].strip()  # nach dem Ende eines @supports-Blocks
        if kopf.startswith('@'):
            i = auf + 1  # in den Block hinein, seine Regeln kommen gleich
            continue
        tiefe, j = 1, auf + 1
        while tiefe:
            tiefe += {'{': 1, '}': -1}.get(text[j], 0)
            j += 1
        werte = dict(re.findall(r'(--[\w-]+)\s*:\s*([^;]+?)\s*(?:;|$)', text[auf + 1:j - 1]))
        aus.append((kopf, werte))
        i = j


def passt(selektor, klassen):
    """Spezifität, wenn der Selektor auf :root mit diesen Klassen passt, sonst None. Nur die Formen aus den Touch-CSS."""
    beste = None
    for teil in re.split(r',(?![^(]*\))', selektor):  # Kommas in :is(…) gehören zum Teil
        teil = teil.strip()
        if not teil.startswith(':root'):
            continue
        rest, spez = teil[5:], 1
        ok = True
        while rest and ok:
            if m := re.match(r'\.([\w-]+)', rest):
                ok = m[1] in klassen
                spez += 1
            elif m := re.match(r':is\(([^)]*)\)', rest):
                ok = any(k.strip().lstrip('.') in klassen for k in m[1].split(','))
                spez += 1
            else:
                ok = False
                break
            rest = rest[m.end():]
        if ok and not rest:
            beste = max(beste or 0, spez)
    return beste


def zustand(alle, design, dunkel, eigene):
    klassen = {'touch', f'touch-{design}'} | ({'tm-dunkel'} if dunkel else set()) | ({'tm-eigene-farbe'} if eigene else set())
    treffer = [(spez, nr, werte) for nr, (sel, werte) in enumerate(alle) if (spez := passt(sel, klassen)) is not None]
    werte = {}
    for _, _, w in sorted(treffer, key=lambda t: (t[0], t[1])):
        werte.update(w)
    return werte


def farbe(wert, werte, tiefe=0):
    """('fest', r, g, b, a) oder ('quelle', L, C, Drehung, a) oder None."""
    wert = wert.strip()
    if tiefe > 8:
        return None
    if m := re.fullmatch(r'var\((--[\w-]+)\)', wert):
        return farbe(werte[m[1]], werte, tiefe + 1) if m[1] in werte else None
    if m := re.fullmatch(r'#([0-9a-fA-F]{3,8})', wert):
        h = m[1]
        if len(h) in (3, 4):
            h = ''.join(c * 2 for c in h)
        if len(h) == 6:
            h += 'ff'
        return ('fest', *(int(h[k:k + 2], 16) for k in (0, 2, 4, 6)))
    if m := re.fullmatch(r'rgb\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[/,]\s*([\d.]+%?))?\s*\)', wert):
        a = m[4] or '1'
        a = float(a[:-1]) / 100 if a.endswith('%') else float(a)
        return ('fest', int(m[1]), int(m[2]), int(m[3]), round(a * 255))
    if wert == 'white':
        return ('fest', 255, 255, 255, 255)
    if m := re.fullmatch(r'oklch\(from var\(--tm-quelle\)\s+([\d.]+)\s+([\d.]+)\s+(h|calc\(h\s*([+-])\s*([\d.]+)\))\s*\)', wert):
        drehung = 0.0 if m[3] == 'h' else float(m[5]) * (1 if m[4] == '+' else -1)
        return ('quelle', float(m[1]), float(m[2]), drehung, 255)
    if m := re.fullmatch(r'color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%\s*,\s*transparent\s*\)', wert):
        f = farbe(m[1], werte, tiefe + 1)
        return f[:4] + (round(f[4] * float(m[2]) / 100),) if f else None
    return None


def erzeugen():
    alle = [r for pfad in CSS for r in regeln(pfad.read_text(encoding='utf-8'))]
    fest, quelle = [], []
    for design in DESIGNS:
        for dunkel in (False, True):
            ohne = zustand(alle, design, dunkel, False)
            mit = zustand(alle, design, dunkel, True)
            for name in sorted(n for n in ohne if n.startswith('--tm-')):
                if (f := farbe(ohne[name], ohne)) and f[0] == 'fest':
                    fest.append(f'        ("{design}", {str(dunkel).lower()}, "{name[5:]}", new({f[1]}, {f[2]}, {f[3]}, {f[4]})),')
            for name in sorted(n for n in mit if n.startswith('--tm-')):
                f = farbe(mit[name], mit)
                if f and f[0] == 'quelle':
                    quelle.append(f'        ("{design}", {str(dunkel).lower()}, "{name[5:]}", {f[1]}f, {f[2]}f, {f[3]}f),')
    zeilen = [
        '// Erzeugt von Werkzeuge/AstrieDotNet/design_werte.py aus ui/Ui_css/Touch_*.css. Nicht von Hand ändern:',
        '// Farben im CSS ändern und das Skript laufen lassen. testen.py prüft, dass beides zusammenpasst.',
        'namespace AstrieOS.Spiele;',
        '',
        'public sealed partial class Design',
        '{',
        '    /// <summary>Feste Farben je Design und Schema (--tm-Name ohne „--tm-“).</summary>',
        '    private static readonly (string Design, bool Dunkel, string Name, Farbe Farbe)[] Fest =',
        '    [',
        *fest,
        '    ];',
        '',
        '    /// <summary>Mit eigener Farbe (Material You): oklch(from Quelle L C h + Drehung).</summary>',
        '    private static readonly (string Design, bool Dunkel, string Name, float L, float C, float Drehung)[] AusQuelle =',
        '    [',
        *quelle,
        '    ];',
        '}',
        '',
    ]
    return '\n'.join(zeilen)


if __name__ == '__main__':
    neu = erzeugen()
    if '--pruefen' in sys.argv:
        alt = ZIEL.read_text(encoding='utf-8') if ZIEL.exists() else ''
        print('passt' if alt == neu else 'veraltet: design_werte.py laufen lassen')
        sys.exit(0 if alt == neu else 1)
    ZIEL.write_text(neu, encoding='utf-8')
    print(f'{ZIEL.relative_to(REPO)}: {neu.count(chr(10))} Zeilen')
