#!/usr/bin/env python3
"""Baut Res/Lib/himmel/himmel.json für die Sternwarte aus den Daten von d3-celestial (BSD-3, Olaf Frohn).

Aufruf:  python3 -I Werkzeuge/Sternwarte/himmel_bauen.py ORDNER_MIT_D3_CELESTIAL_DATEN
Der Ordner braucht stars.6.json, starnames.json, constellations.json und constellations.lines.json
(https://github.com/ofrohn/d3-celestial/tree/master/data).

Ergebnis (Winkel in Grad, RA 0–360):
  sterne:      [[ra, dec, hell, farbe(B-V)], …] bis Helligkeit 5.5, hellste zuerst
  namen:       {index: [deutscher Name, Bezeichnung (z. B. „α Ori“)]}
  sternbilder: [{id, name, rang, label: [ra, dec], linien: [[[ra, dec], …], …]}]"""
import json, sys
from pathlib import Path

GRENZE = 5.5
ordner = Path(sys.argv[1])
ziel = Path(__file__).resolve().parents[2] / 'Res' / 'Lib' / 'himmel' / 'himmel.json'
lade = lambda name: json.loads((ordner / name).read_text(encoding='utf-8'))

ra360 = lambda ra: round(ra % 360, 3)
sterne_roh = lade('stars.6.json')['features']
namen_roh = lade('starnames.json')
sterne, namen = [], {}
for f in sorted(sterne_roh, key=lambda f: f['properties']['mag']):
    mag = f['properties']['mag']
    if mag > GRENZE:
        continue
    ra, dec = f['geometry']['coordinates']
    try:
        bv = round(float(f['properties'].get('bv') or 0.6), 2)
    except ValueError:
        bv = 0.6
    i = len(sterne)
    sterne.append([ra360(ra), round(dec, 3), round(mag, 2), bv])
    n = namen_roh.get(str(f['id']))
    if n:
        name = (n.get('de') or n.get('name') or '').replace('‎', '').strip()
        bez = f"{n.get('desig') or n.get('flam') or ''} {n.get('c') or ''}".strip()
        if name or (bez and mag < 3.5):
            namen[i] = [name, bez]

infos = {f['id']: f for f in lade('constellations.json')['features']}
sternbilder = []
for f in lade('constellations.lines.json')['features']:
    info = infos.get(f['id'])
    if not info:
        continue
    p = info['properties']
    linien = [[[ra360(ra), round(dec, 3)] for ra, dec in linie] for linie in f['geometry']['coordinates']]
    lra, ldec = info['geometry']['coordinates']
    sternbilder.append({'id': f['id'], 'name': (p.get('de') or p.get('name')).replace('\u2005', ' '), 'rang': int(p.get('rank') or 3),
                        'label': [ra360(lra), round(ldec, 2)], 'linien': linien})

ziel.write_text(json.dumps({'quelle': 'd3-celestial (BSD-3-Clause, Olaf Frohn) – Hipparcos/Yale Bright Star', 'grenze': GRENZE,
                            'sterne': sterne, 'namen': namen, 'sternbilder': sternbilder},
                           ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'{ziel}: {len(sterne)} Sterne, {len(namen)} Namen, {len(sternbilder)} Sternbilder, {ziel.stat().st_size // 1024} KB')
