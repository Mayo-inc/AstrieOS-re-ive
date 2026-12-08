#!/usr/bin/env python3
"""Übersetzungen in die Sprachpakete Res/Sprachen/<code>.js schreiben und prüfen.

    python3 Werkzeuge/Sprachen/einpflegen.py stapel.json [stapel2.json …]
        stapel.json = { "deutscher Text": ["en", "es", "fr", "it", "pt-BR", "pl", "nl", "tr", "ru", "ja", "ko", "zh"] }
        Ein Eintrag darf statt Text ein Mehrzahl-Objekt sein: { "one": "{1} mod", "other": "{1} mods" }
        (Kategorien nach Intl.PluralRules: zero one two few many other).
    python3 Werkzeuge/Sprachen/einpflegen.py --status [texte.json]
        Zeigt pro Sprache, wie viele Schlüssel fehlen (texte.json aus extrahieren.py, sonst alle Pakete gegen en).
    python3 Werkzeuge/Sprachen/einpflegen.py --fehlend texte.json > offen.json
        Schlüssel aus texte.json, die noch in keinem Paket stehen.
"""
import json
import re
import sys
from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]
ORDNER = WURZEL / 'Res' / 'Sprachen'
CODES = ['en', 'es', 'fr', 'it', 'pt-BR', 'pl', 'nl', 'tr', 'ru', 'ja', 'ko', 'zh']
KOPF = ('// Sprachpaket für AstrieOS. Schlüssel = deutscher Originaltext, {1} {2} … sind Platzhalter.\n'
        '// Bearbeiten über Werkzeuge/Sprachen/einpflegen.py (sortiert und prüft die Platzhalter).\n')


def normal(s):
    return re.sub(r'\s+', ' ', s).strip()


def lesen(code):
    datei = ORDNER / f'{code}.js'
    if not datei.exists():
        return {}
    text = datei.read_text(encoding='utf-8')
    start, ende = text.index('{', text.index('Sprache.paket(')), text.rindex('}')
    return json.loads(text[start:ende + 1])


def schreiben(code, daten):
    ORDNER.mkdir(parents=True, exist_ok=True)
    inhalt = json.dumps(dict(sorted(daten.items(), key=lambda kv: kv[0].lower())), ensure_ascii=False, indent=1)
    (ORDNER / f'{code}.js').write_text(f"{KOPF}Sprache.paket('{code}', {inhalt});\n", encoding='utf-8')


def platzhalter(s):
    if isinstance(s, dict):
        return set().union(*(platzhalter(v) for v in s.values()))
    return set(re.findall(r'\{\d+\}', s))


def einpflegen(stapel_dateien):
    pakete = {c: lesen(c) for c in CODES}
    fehler = 0
    neu = 0
    for datei in stapel_dateien:
        stapel = json.loads(Path(datei).read_text(encoding='utf-8'))
        for de, uebers in stapel.items():
            de = normal(de)
            if not isinstance(uebers, list) or len(uebers) != len(CODES):
                print(f'✗ {datei}: „{de[:60]}“ braucht genau {len(CODES)} Übersetzungen', file=sys.stderr)
                fehler += 1
                continue
            soll = platzhalter(de)
            for code, wert in zip(CODES, uebers):
                if wert in (None, ''):
                    continue
                if platzhalter(wert) != soll:
                    print(f'✗ {code}: Platzhalter passen nicht: „{de[:60]}“ → „{str(wert)[:60]}“', file=sys.stderr)
                    fehler += 1
                    continue
                if de not in pakete[code]:
                    neu += 1
                pakete[code][de] = wert
    for code, daten in pakete.items():
        schreiben(code, daten)
    print(f'{neu} neue Einträge, {fehler} Fehler. Pakete: ' + ', '.join(f'{c} {len(pakete[c])}' for c in CODES))
    return fehler == 0


def status(texte_datei=None):
    pakete = {c: lesen(c) for c in CODES}
    soll = set(json.loads(Path(texte_datei).read_text(encoding='utf-8'))) if texte_datei else set(pakete['en'])
    for code in CODES:
        da = soll & set(pakete[code])
        print(f'{code:6} {len(da):5}/{len(soll)}')


if __name__ == '__main__':
    args = sys.argv[1:]
    if not args:
        print(__doc__)
    elif args[0] == '--status':
        status(args[1] if len(args) > 1 else None)
    elif args[0] == '--fehlend':
        texte = json.loads(Path(args[1]).read_text(encoding='utf-8'))
        alle = set().union(*(set(lesen(c)) for c in CODES))
        json.dump({k: v for k, v in texte.items() if normal(k) not in alle}, sys.stdout, ensure_ascii=False, indent=1)
    else:
        sys.exit(0 if einpflegen(args) else 1)
