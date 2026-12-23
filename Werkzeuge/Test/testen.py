#!/usr/bin/env python3
"""Testet das Mod-System (mods.js) unsichtbar in jedem gefundenen Browser. Braucht nur Python.

    python3 Werkzeuge/Test/testen.py                      alle gefundenen Browser
    python3 Werkzeuge/Test/testen.py firefox /pfad/chrome nur diese

Jeder Browser bekommt ein eigenes, leeres Profil. Ende mit Code 0, wenn alles bestanden ist.
"""
import hashlib
import http.server
import json
import os
import queue
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'Server'))
import astrie_server  # noqa: E402

BROWSER = ['firefox', 'waterfox', 'chromium', 'chromium-browser', 'google-chrome', 'helium', 'brave-browser', 'microsoft-edge']
ZEITLIMIT = 240
LAEUFE = {}          # Lauf → Queue mit dem Ergebnis
FREMDE = []          # wer den „fremden“ Server erreicht hat


class Handler(astrie_server.Handler):
    """Der echte AstrieOS-Server, dazu ein Briefkasten für Ergebnisse."""

    def log_error(self, *args):
        pass                                     # z. B. favicon.ico

    def do_POST(self):
        teile = urllib.parse.urlsplit(self.path)
        if teile.path != '/__test/ergebnis':
            return super().do_POST()
        lauf = urllib.parse.parse_qs(teile.query).get('lauf', [''])[0]
        roh = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        self.send_response(204)
        self.end_headers()
        if lauf in LAEUFE:
            LAEUFE[lauf].put(json.loads(roh))


class OhneCsp(Handler):
    """Wie `python3 -m http.server`: ohne Schutz-Header. Spielt auch den fremden Server."""

    def send_header(self, name, wert):
        if name != 'Content-Security-Policy':
            super().send_header(name, wert)

    def do_GET(self):
        if self.path.startswith('/fremd.js'):
            FREMDE.append(self.path)
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(b'export default 1;')
            return
        super().do_GET()


def sdk_abgleich():
    """Jede Funktion aus der API-Tabelle im Kern muss es in allen fünf Sprachen geben, mit derselben API-Version."""
    def lesen(pfad):
        return (astrie_server.WURZEL / pfad).read_text(encoding='utf-8')
    kern = lesen('JavaScript/Astrie framework/Mod_kern.js')
    api = kern[kern.index('    API: {'):]
    methoden = re.findall(r"^        '([\w.]+)': \{", api, re.M)
    version = re.search(r'API_VERSION: (\d+)', kern)[1]
    worker = lesen('JavaScript/Astrie framework/Mod_worker.js')
    js, lua = worker.split('const PRELUDE', 1)
    quellen = {
        'JavaScript': (js, r'apiVersion: (\d+)'),
        'Lua': (lua, r'apiVersion = (\d+)'),
        'Java': (lesen('Res/Mods/hallo-java/src/main/java/astrie/Astrie.java'), r'API_VERSION = (\d+)'),
        'C#': (lesen('Werkzeuge/AstrieDotNet/Astrie.Sdk/Astrie.cs'), r'ApiVersion = (\d+)'),
        'C++': (lesen('Res/Mods/hallo-cpp/sdk/astrie.hpp'), r'API_VERSION = (\d+)'),
    }
    ergebnis = []
    for sprache, (text, muster) in quellen.items():
        # Java und C# rufen über das astrie-Objekt auf, dort heißt taste.kuerzel „tastenkuerzel“
        fehlt = [m for m in methoden if not re.search(rf"""['"]{re.escape(m)}['"]""", text)
                 and not (m == 'taste.kuerzel' and '"tastenkuerzel"' in text)]
        hat = re.search(muster, text)[1]
        fehler = [f'fehlt: {", ".join(fehlt)}'] if fehlt else []
        if hat != version:
            fehler.append(f'API-Version {hat} statt {version}')
        ergebnis.append({'name': f'{sprache}: alle {len(methoden)} Funktionen', 'fehler': '\n'.join(fehler) or None})
    stand = re.search(r"const STAND = '(\w+)'", worker)[1]
    echt = hashlib.sha256((astrie_server.WURZEL / 'Res/Laufzeit/DotNet/dotnet.js').read_bytes()).hexdigest()[:8]
    ergebnis.append({'name': '.NET-Laufzeit: Stempel passt zur Datei', 'fehler': None if stand == echt else f'{stand} statt {echt} – bauen.sh laufen lassen'})
    # Web und Android haben die Shader der Spiel-Engine doppelt. Laufen sie auseinander, sieht ein Spiel verschieden aus.
    zeichner = lesen('JavaScript/Astrie framework/Spiel_zeichner.js')
    android = lesen('Werkzeuge/AstrieDotNet/Astrie.Spiel.Maui/Android/GlPlattform.cs')
    js_shader = [s.strip() for s in re.findall(r'`(#version 300 es.*?)`', zeichner, re.S)]
    cs_shader = [s.strip() for s in re.findall(r'"""\n(#version 300 es.*?)"""', android, re.S)]
    ergebnis.append({'name': 'Spiele: gleiche Shader im Web und auf Android', 'fehler': None if len(js_shader) == 2 and js_shader == cs_shader else 'Spiel_zeichner.js und GlPlattform.cs sind verschieden'})
    # Die Engine färbt mit den Werten der Touch-Designs. Ändert sich das CSS, muss Designs.g.cs neu erzeugt werden.
    werte = subprocess.run([sys.executable, str(astrie_server.WURZEL / 'Werkzeuge/AstrieDotNet/design_werte.py'), '--pruefen'], capture_output=True, text=True)
    ergebnis.append({'name': 'Engine: Design-Werte passen zum Touch-CSS', 'fehler': None if werte.returncode == 0 else werte.stdout.strip() or werte.stderr.strip()})
    return ergebnis


def server(klasse):
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), klasse)
    s.handle_error = lambda *_: None             # Browser bricht beim Beenden Verbindungen ab
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]


def ist_firefox(browser):
    """Firefox oder ein Abkömmling mit derselben Engine und denselben Startoptionen"""
    return any(name in Path(browser).name for name in ('firefox', 'waterfox'))


def lauf(browser, name, adresse):
    """Öffnet die Testseite und wartet auf ihr Ergebnis: [{ name, fehler }]"""
    LAEUFE[name] = queue.Queue()
    with tempfile.TemporaryDirectory(prefix='astrie-test-', ignore_cleanup_errors=True) as profil:
        if ist_firefox(browser):
            befehl = [browser, '--headless', '--no-remote', '--profile', profil, adresse]
        else:
            befehl = [browser, '--headless=new', f'--user-data-dir={profil}', '--no-first-run', '--no-default-browser-check', adresse]
        prozess = subprocess.Popen(befehl, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        try:
            return LAEUFE[name].get(timeout=ZEITLIMIT)
        except queue.Empty:
            return [{'name': 'Testseite', 'fehler': f'kein Ergebnis nach {ZEITLIMIT} s'}]
        finally:
            for zeichen in (signal.SIGTERM, signal.SIGKILL):
                try:
                    os.killpg(prozess.pid, zeichen)
                    prozess.wait(5)
                except (ProcessLookupError, subprocess.TimeoutExpired):
                    pass


def main():
    gefunden = []
    for b in sys.argv[1:] or BROWSER:
        pfad = shutil.which(b)
        if pfad:
            gefunden.append(pfad)
        elif sys.argv[1:]:
            sys.exit(f'Browser nicht gefunden: {b}')
    if not gefunden:
        sys.exit('Kein Browser gefunden. Pfad angeben: testen.py /pfad/zum/browser')

    mit, ohne = server(Handler), server(OhneCsp)
    aufgaben = []
    for i, b in enumerate(gefunden):
        fremd = urllib.parse.quote(f'http://127.0.0.1:{ohne}/fremd.js?{i}', safe='')
        seite = 'Werkzeuge/Test/mods.html'
        aufgaben.append((b, f'{i}a', f'http://localhost:{mit}/{seite}?melden={i}a&fremd={fremd}'))
        aufgaben.append((b, f'{i}b', f'http://localhost:{ohne}/{seite}?melden={i}b&ohne-csp'))
    with ThreadPoolExecutor(2) as pool:
        ergebnisse = list(pool.map(lambda a: lauf(*a), aufgaben))

    schlecht = 0
    gruppen = [('SDKs', sdk_abgleich())]
    gruppen += [(Path(b).name, ergebnisse[2 * i] + ergebnisse[2 * i + 1]) for i, b in enumerate(gefunden)]
    for titel, liste in gruppen:
        print(f'\n{titel}')
        for e in liste:
            print(f"  {'✕' if e['fehler'] else '✓'} {e['name']}")
            if e['fehler']:
                schlecht += 1
                print('      ' + e['fehler'].replace('\n', '\n      '))
    if FREMDE:
        schlecht += 1
        print(f'\n✕ Eine Mod hat den fremden Server erreicht: {FREMDE}')
    # Chromium und Firefox verhalten sich verschieden: Fehlt einer, sagt „bestanden“ weniger aus.
    if not sys.argv[1:]:
        hat_firefox = [ist_firefox(b) for b in gefunden]
        for name, da in (('Firefox (oder Waterfox)', any(hat_firefox)), ('Chromium (Chrome, Helium, Brave, Edge …)', not all(hat_firefox))):
            if not da:
                print(f'\n! Nicht geprüft: {name} – auf diesem Rechner nicht gefunden')
    print(f"\n{'Alles bestanden.' if not schlecht else f'{schlecht} Fehler.'}")
    sys.exit(1 if schlecht else 0)


if __name__ == '__main__':
    main()
