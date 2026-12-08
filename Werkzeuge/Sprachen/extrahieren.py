#!/usr/bin/env python3
"""Sammelt die deutschen Oberflächen-Texte aus JavaScript/ und ui/ (+ index.html).

    python3 Werkzeuge/Sprachen/extrahieren.py [Dateien/Ordner …] > texte.json

Ausgabe: { "deutscher Text": ["Datei:Zeile", …] }. Template-Literale werden zu Mustern: `${n} Mods` → "{1} Mods".
Gefunden wird mit Heuristik (Groß-/Kleinschreibung, Leerzeichen, Umlaute, bekannte Wörter); Selektoren, Pfade,
CSS-Klassen, Ereignisnamen und console-Ausgaben fallen raus. Was trotzdem falsch hineinrutscht, schadet nicht:
ein Schlüssel ohne Übersetzung wird einfach nie benutzt.
"""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]
STANDARD = [WURZEL / 'index.html', WURZEL / 'JavaScript', WURZEL / 'ui']
AUSLASSEN = ('ui/Test ui', 'Mod_worker.js')

# kleingeschriebene deutsche Einzelwörter, die als Wert in der Oberfläche stehen
KLEIN = set('''an aus ein und oder läuft wartet fehler bereit gestoppt pausiert aktiv inaktiv immer nie heute gestern
morgen jetzt gerade eben unbekannt keine kein keiner leer voll niedrig mittel hoch normal schnell langsam ruhig zufall
oben unten links rechts mitte groß klein automatisch manuell deaktiviert aktiviert gesperrt offen privat öffentlich
neu alt fertig lädt laden geladen gespeichert online offline verbunden getrennt sekunden minuten stunden tage
'''.split())

ZEILE_RAUS = re.compile(r'console\.|querySelector|classList|addEventListener|removeEventListener|dataset\.|getAttribute|'
                        r'setAttribute\(\s*[\'"](?:class|id|data-|role|type|src|href|style)|localStorage|sessionStorage|'
                        r'importScripts|import\(|\.matches\(|closest\(|getElementById|\.toggle\(|\.contains\(|'
                        r'dispatchEvent|new (?:Custom)?Event\(|postMessage|\.style\.|createElement\(|\.play\(|caches\.')


def ist_text(s, template=False):
    s = s.strip()
    if len(s) < 2 or len(s) > 2000:
        return False
    fest = re.sub(r'\{\d+\}', '', s) if template else s
    buchstaben = re.findall(r'[A-Za-zÄÖÜäöüß]', fest)
    if len(buchstaben) < 2:
        return False
    if re.search(r'^[/#.\[@:]|^\w+://|\.(js|css|html|svg|png|jpe?g|webp|json|mp3|ogg|wav|osz|zip|md)\b|_24dp|=>|^data:|^astrie://', s):
        return False
    if re.search(r'[{};]\s*$|^\s*[<{]|<\/?[a-z]+[ >]', s) and not template:
        return False
    if re.fullmatch(r'[a-z0-9_\-.:]+', fest.strip()):
        return fest.strip() in KLEIN or bool(re.search(r'[äöüß]', fest))
    if re.fullmatch(r'[A-Za-z0-9_\-]+', fest.strip()) and re.search(r'[a-z][A-Z]|_|-[a-z]', fest.strip()):
        return False  # camelCase, snake_case, kebab-case
    if re.fullmatch(r'[A-Z0-9_]+', fest.strip()):
        return False  # KONSTANTE
    if re.search(r'(px|em|rem|vh|vw|%|deg|ms|s)\b.*(px|em|rem|vh|vw|%|deg|ms)\b', s) and not re.search(r'[äöüß]', s):
        return False  # CSS-Werte
    if re.search(r'\b(rgba?|hsla?|var|calc|translate|rotate|scale|cubic-bezier|linear-gradient)\(', s):
        return False
    return True


def js_strings(quelle):
    """Liefert (Zeile, Text, ist_template) für jedes String-Literal. Kommentare und Regex-Literale werden übersprungen."""
    i, n, zeile = 0, len(quelle), 1
    letztes = ''  # letztes bedeutsames Zeichen/Token (entscheidet Regex vs. Division)
    while i < n:
        c = quelle[i]
        if c == '\n':
            zeile += 1
            i += 1
            continue
        if c in ' \t\r':
            i += 1
            continue
        if quelle.startswith('//', i):
            j = quelle.find('\n', i)
            i = n if j < 0 else j
            continue
        if quelle.startswith('/*', i):
            j = quelle.find('*/', i + 2)
            j = n if j < 0 else j + 2
            zeile += quelle.count('\n', i, j)
            i = j
            continue
        if c == '/' and (letztes == '' or letztes in '(,=:[!&|?{};+-*%<>~^' or letztes in ('return', 'typeof', 'case', 'in', 'of')):
            # Regex-Literal
            j, klasse = i + 1, False
            while j < n and quelle[j] != '\n':
                if quelle[j] == '\\':
                    j += 2
                    continue
                if quelle[j] == '[':
                    klasse = True
                elif quelle[j] == ']':
                    klasse = False
                elif quelle[j] == '/' and not klasse:
                    break
                j += 1
            i = j + 1
            while i < n and quelle[i].isalpha():
                i += 1
            letztes = ')'
            continue
        if c in '\'"':
            j, teile = i + 1, []
            while j < n and quelle[j] != c and quelle[j] != '\n':
                if quelle[j] == '\\' and j + 1 < n:
                    teile.append({'n': '\n', 't': '\t'}.get(quelle[j + 1], quelle[j + 1]))
                    j += 2
                    continue
                teile.append(quelle[j])
                j += 1
            yield zeile, ''.join(teile), False
            i = j + 1
            letztes = ')'
            continue
        if c == '`':
            start_zeile = zeile
            j, teile, nr = i + 1, [], 0
            while j < n and quelle[j] != '`':
                if quelle[j] == '\\' and j + 1 < n:
                    teile.append({'n': '\n', 't': '\t'}.get(quelle[j + 1], quelle[j + 1]))
                    j += 2
                    continue
                if quelle.startswith('${', j):
                    tiefe, k = 1, j + 2
                    while k < n and tiefe:
                        if quelle[k] == '{':
                            tiefe += 1
                        elif quelle[k] == '}':
                            tiefe -= 1
                        elif quelle[k] == '`':  # verschachteltes Template: bis zum Ende überspringen
                            k = quelle.find('`', k + 1)
                            if k < 0:
                                k = n
                        k += 1
                    innen = quelle[j + 2:k - 1]
                    # verschachtelte Strings im Ausdruck auch sammeln
                    for z, t, tp in js_strings(innen):
                        yield start_zeile + quelle.count('\n', i, j) + z - 1, t, tp
                    nr += 1
                    teile.append('{%d}' % nr)
                    zeile += quelle.count('\n', j, k)
                    j = k
                    continue
                if quelle[j] == '\n':
                    zeile += 1
                teile.append(quelle[j])
                j += 1
            yield start_zeile, ''.join(teile), nr > 0
            i = j + 1
            letztes = ')'
            continue
        m = re.match(r'[A-Za-z_$À-￿][\w$À-￿]*', quelle[i:i + 64])
        if m:
            letztes = m.group(0)
            i += len(letztes)
            continue
        if c.isdigit():
            m = re.match(r'[\d.xXa-fA-FeEn_]+', quelle[i:])
            i += len(m.group(0))
            letztes = ')'
            continue
        letztes = c
        i += 1


class HtmlText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.texte, self.stapel = [], []

    def handle_starttag(self, tag, attrs):
        if tag not in ('br', 'img', 'input', 'meta', 'link', 'source', 'hr', 'use', 'path', 'circle', 'ellipse', 'rect'):
            self.stapel.append(tag)
        for name, wert in attrs:
            if name in ('title', 'placeholder', 'aria-label', 'alt', 'data-tip') and wert:
                self.texte.append((self.getpos()[0], wert))
            if name == 'value' and tag == 'input' and wert and dict(attrs).get('type') in ('button', 'submit'):
                self.texte.append((self.getpos()[0], wert))

    def handle_endtag(self, tag):
        while self.stapel:
            if self.stapel.pop() == tag:
                break

    def handle_data(self, data):
        if any(t in ('script', 'style', 'pre', 'code', 'textarea', 'svg') for t in self.stapel):
            return
        if data.strip():
            self.texte.append((self.getpos()[0], data))


def normal(s):
    return re.sub(r'\s+', ' ', s).strip()


def sammeln(pfade):
    ergebnis = {}

    def merken(datei, zeile, text):
        text = normal(text)
        ergebnis.setdefault(text, [])
        if len(ergebnis[text]) < 4:
            ergebnis[text].append(f'{datei.relative_to(WURZEL)}:{zeile}')

    dateien = []
    for p in pfade:
        p = Path(p).resolve()
        dateien += sorted(p.rglob('*')) if p.is_dir() else [p]
    for datei in dateien:
        rel = str(datei.relative_to(WURZEL))
        if any(a in rel for a in AUSLASSEN) or datei.suffix not in ('.js', '.html'):
            continue
        quelle = datei.read_text(encoding='utf-8')
        if datei.suffix == '.html':
            h = HtmlText()
            h.feed(quelle)
            for zeile, text in h.texte:
                if ist_text(text):
                    merken(datei, zeile, text)
            # Inline-Skripte
            for m in re.finditer(r'<script>(.*?)</script>', quelle, re.S):
                basis = quelle.count('\n', 0, m.start(1))
                for zeile, text, tp in js_strings(m.group(1)):
                    if ist_text(text, tp):
                        merken(datei, basis + zeile, text)
            continue
        zeilen = quelle.split('\n')
        for zeile, text, tp in js_strings(quelle):
            z = zeilen[zeile - 1] if zeile - 1 < len(zeilen) else ''
            if ZEILE_RAUS.search(z) and not re.search(r'[äöüß]|\s\w+\s', text):
                continue
            if re.search(r'console\.(log|warn|error|info|debug)\(', z):
                continue
            if ist_text(text, tp):
                merken(datei, zeile, text)
    return ergebnis


if __name__ == '__main__':
    pfade = sys.argv[1:] or STANDARD
    json.dump(sammeln(pfade), sys.stdout, ensure_ascii=False, indent=1, sort_keys=True)
