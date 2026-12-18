#!/usr/bin/env python3
"""AstrieOS selbst hosten – ohne Netlify, nur mit Python (keine Pakete nötig).

Läuft überall, wo Python 3.8+ läuft: PC, Raspberry Pi, Docker (siehe /Dockerfile) und am Handy (Android mit Termux).
Macht dasselbe wie netlify.toml:
  - Cache-Header (version.json nie cachen, Service Worker immer nachfragen, Res/ einen Tag)
  - Sicherheitsregel (CSP) für den Mod-Worker
  - Proxy für die Modding Bibliothek (/__mod-quelle/…) – nur Release-Zips von GitHub/GitLab, kein allgemeiner Proxy
  - Angaben zu einem Workshop-Link (/__workshop) – schickt nur die Nummer an Steam
  - Wallhaven (/__wallhaven/…) – suchen, Angaben und Bild, kein allgemeiner Proxy
Dazu:
  - Header „X-Astrie-Hosting“ (docker | handy | lokal), damit das Early-access-Wasserzeichen zeigt, woher AstrieOS kommt
  - Range-Anfragen (Spulen in Audio/Video)
  - optional HTTPS mit selbst erstelltem Zertifikat (--https), damit andere Geräte im Heimnetz alles nutzen können
  - Räume für „Zusammen gestalten“ (/__raum/…): vermittelt nur, bis sich die Geräte direkt (WebRTC) sehen;
    klappt das nicht, reicht er die Nachrichten weiter. Nichts wird gespeichert, alles liegt nur im Arbeitsspeicher.

Aufruf:  python3 Werkzeuge/Server/astrie_server.py [--port 8080] [--https] [--nur-dieses-geraet]
Anleitung: Werkzeuge/Server/README.md
"""
import argparse
import http.server
import ipaddress
import json
import os
import queue
import random
import re
import shutil
import socket
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]

# Wie netlify.toml
MOD_WORKER_CSP = "default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self'"
CACHE = {
    '/version.json': 'no-store',
    '/version.js': 'no-cache',
    '/service-worker.js': 'no-cache',
}

# Modding Bibliothek: genau diese zwei Formen, sonst nichts (kein offener Proxy)
GITHUB = re.compile(r'^/__mod-quelle/github/([A-Za-z0-9_.-]{1,100})/([A-Za-z0-9_.-]{1,100})/zip/refs/tags/([A-Za-z0-9_.~%+-][A-Za-z0-9_.~%+/-]{0,250})$')
GITLAB = re.compile(r'^/__mod-quelle/gitlab/([0-9]{1,12})/([A-Za-z0-9_.~%+-]{1,250})$')
WORKSHOP = 'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/'
# Wallhaven: nur die Suche mit bekannten Angaben, ein Bild nach Nummer und seine Datei
WALLHAVEN_ANGABEN = re.compile(r'^(q|categories|purity|sorting|order|topRange|atleast|ratios|colors|page|seed)$')
WALLHAVEN_INFO = re.compile(r'^/__wallhaven/info/([a-z0-9]{4,10})$')
WALLHAVEN_BILD = re.compile(r'^/__wallhaven/bild/([a-z0-9]{2})/(wallhaven-[a-z0-9]{4,10}\.(?:jpg|png))$')
BLOCK = 256 * 1024

# Räume für „Zusammen gestalten“
RAUM_CODE = re.compile(r'^[A-Z]{3,8}-[0-9]{2}$')
GERAET_ID = re.compile(r'^[A-Za-z0-9_-]{6,40}$')
RAUM_WOERTER = ['STERN', 'MOND', 'KOMET', 'ORBIT', 'NEBEL', 'PLANET', 'SONNE', 'NOVA', 'LUNA', 'VEGA', 'ATLAS', 'POLAR']
RAUM_MAX, RAUM_LEUTE, NACHRICHT_MAX = 64, 12, 4 * 1024 * 1024


class Raeume:
    """Raum-Code → { geraet-id: Queue }. Nur im Arbeitsspeicher; leere Räume verschwinden nach 15 Minuten."""

    def __init__(self):
        self.sperre = threading.Lock()
        self.raeume = {}  # code → {'leute': {id: Queue}, 'leer_seit': float|None}

    def aufraeumen(self):
        jetzt = time.time()
        for code in [c for c, r in self.raeume.items() if not r['leute'] and r['leer_seit'] and jetzt - r['leer_seit'] > 900]:
            del self.raeume[code]

    def neu(self):
        with self.sperre:
            self.aufraeumen()
            if len(self.raeume) >= RAUM_MAX:
                return None
            while True:
                code = f'{random.choice(RAUM_WOERTER)}-{random.randint(10, 99)}'
                if code not in self.raeume:
                    self.raeume[code] = {'leute': {}, 'leer_seit': time.time()}
                    return code

    def betreten(self, code, geraet):
        with self.sperre:
            raum = self.raeume.get(code)
            if raum is None or (geraet not in raum['leute'] and len(raum['leute']) >= RAUM_LEUTE):
                return None
            alt = raum['leute'].get(geraet)
            if alt:
                alt.put(None)  # alte Verbindung desselben Geräts beenden
            q = queue.Queue(maxsize=512)
            raum['leute'][geraet] = q
            raum['leer_seit'] = None
            andere = [g for g in raum['leute'] if g != geraet]
        self.senden(code, '_server', None, {'typ': 'da', 'geraet': geraet}, ausser=geraet)
        return q, andere

    def verlassen(self, code, geraet, q):
        with self.sperre:
            raum = self.raeume.get(code)
            if not raum or raum['leute'].get(geraet) is not q:
                return
            del raum['leute'][geraet]
            if not raum['leute']:
                raum['leer_seit'] = time.time()
        self.senden(code, '_server', None, {'typ': 'weg', 'geraet': geraet})

    def senden(self, code, von, an, daten, ausser=None):
        with self.sperre:
            raum = self.raeume.get(code)
            if not raum or (von != '_server' and von not in raum['leute']):
                return False
            ziele = [q for g, q in raum['leute'].items() if g != von and g != ausser and (an is None or g == an)]
        zeile = json.dumps({'von': von, 'daten': daten}, separators=(',', ':'))
        for q in ziele:
            try:
                q.put_nowait(zeile)
            except queue.Full:
                pass  # Gerät hängt hinterher – es holt sich den Stand beim Wiederverbinden
        return True


RAEUME = Raeume()


def hosting_art():
    """docker | handy | lokal – oder was in ASTRIE_HOSTING steht."""
    art = os.environ.get('ASTRIE_HOSTING', '').strip().lower()
    if art:
        return re.sub(r'[^a-z0-9-]', '', art)[:24] or 'lokal'
    if Path('/.dockerenv').exists():
        return 'docker'
    if 'com.termux' in os.environ.get('PREFIX', '') or os.environ.get('ANDROID_ROOT'):
        return 'handy'
    return 'lokal'


class Handler(http.server.SimpleHTTPRequestHandler):
    server_version = 'AstrieOS'
    protocol_version = 'HTTP/1.1'  # Keep-Alive: ~80 Skripte über wenige Verbindungen statt einer pro Datei
    sys_version = ''

    def version_string(self):
        return 'AstrieOS'
    art = 'lokal'
    protokoll = False

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
        '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2',
        '.webmanifest': 'application/manifest+json', '.md': 'text/markdown; charset=utf-8', '.osz': 'application/zip',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WURZEL), **kwargs)

    # ------------------------------------------------------------------ Header

    def _pfad(self):
        return urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)

    def end_headers(self):
        pfad = self._pfad()
        self.send_header('X-Astrie-Hosting', self.art)
        self.send_header('X-Content-Type-Options', 'nosniff')
        if pfad in CACHE:
            self.send_header('Cache-Control', CACHE[pfad])
        elif pfad.startswith('/Res/'):
            self.send_header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
        elif not pfad.startswith(('/__mod-quelle/', '/__raum/', '/__wallhaven/')):
            self.send_header('Cache-Control', 'no-cache')
        if pfad in ('/JavaScript/Astrie framework/Mod_worker.js', '/JavaScript/Apps/Konsole_lua.js'):
            self.send_header('Content-Security-Policy', MOD_WORKER_CSP)
        super().end_headers()

    def log_message(self, format, *args):
        if self.protokoll:
            super().log_message(format, *args)

    def log_error(self, format, *args):
        super().log_message(format, *args)

    # ------------------------------------------------------------------ Anfragen

    def _versteckt(self):
        """.git, .idea, .netlify … nie ausliefern."""
        return any(teil.startswith('.') for teil in self._pfad().split('/') if teil)

    def do_GET(self):
        if self.path.startswith('/__raum/'):
            return self._raum_get()
        if self.path.startswith('/__mod-quelle/'):
            return self._mod_quelle()
        if self.path.startswith('/__wallhaven/'):
            return self._wallhaven()
        if self._versteckt():
            return self.send_error(404)
        if self.headers.get('Range') and self._bereich():
            return
        super().do_GET()

    def do_POST(self):
        if self.path.startswith('/__raum/'):
            return self._raum_post()
        if urllib.parse.urlsplit(self.path).path == '/__workshop':
            return self._workshop()
        self.send_error(405)

    def _workshop(self):
        """Titel, Art und Vorschaubild zu einer Workshop-Nummer. Die Anfrage an Steam bauen wir selbst, weitergereicht wird nichts."""
        try:
            laenge = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            laenge = 0
        if not 0 < laenge <= 500:
            self.close_connection = True
            return self.send_error(400)
        felder = urllib.parse.parse_qs(self.rfile.read(laenge).decode('ascii', 'replace'))
        nummer = (felder.get('publishedfileids[0]') or [''])[0]
        if not re.fullmatch(r'[0-9]{6,20}', nummer):
            return self.send_error(400)
        daten = urllib.parse.urlencode({'itemcount': 1, 'publishedfileids[0]': nummer}).encode()
        try:
            with urllib.request.urlopen(urllib.request.Request(WORKSHOP, daten, {'User-Agent': 'AstrieOS-Server'}), timeout=10) as antwort:
                self._json(200, json.loads(antwort.read(2 * 1024 * 1024)))
        except (urllib.error.URLError, OSError, ValueError):
            self.send_error(502, 'Steam nicht erreichbar')

    # ------------------------------------------------------------------ Räume (Zusammen gestalten)

    def _json(self, code, daten):
        roh = json.dumps(daten).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(roh)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(roh)

    def _raum_get(self):
        teile = urllib.parse.urlsplit(self.path)
        pfad, frage = teile.path, urllib.parse.parse_qs(teile.query)
        if pfad == '/__raum/ping':
            return self._json(200, {'ok': True, 'version': 1})
        t = re.fullmatch(r'/__raum/([A-Z0-9-]{1,12})/strom', pfad)
        geraet = (frage.get('geraet') or [''])[0]
        if not t or not RAUM_CODE.match(t[1]) or not GERAET_ID.match(geraet):
            return self.send_error(404)
        drin = RAEUME.betreten(t[1], geraet)
        if not drin:
            return self._json(404, {'fehler': 'raum'})
        q, andere = drin
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'close')
        self.send_header('X-Accel-Buffering', 'no')
        self.end_headers()
        self.close_connection = True
        try:
            self.wfile.write(f'data: {json.dumps({"von": "_server", "daten": {"typ": "hallo", "andere": andere}})}\n\n'.encode())
            self.wfile.flush()
            while True:
                try:
                    zeile = q.get(timeout=15)
                except queue.Empty:
                    self.wfile.write(b': warte\n\n')  # Lebenszeichen, damit nichts dazwischen die Leitung kappt
                    self.wfile.flush()
                    continue
                if zeile is None:
                    break
                self.wfile.write(f'data: {zeile}\n\n'.encode())
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            RAEUME.verlassen(t[1], geraet, q)

    def _raum_post(self):
        pfad = urllib.parse.urlsplit(self.path).path
        if pfad == '/__raum/neu':
            code = RAEUME.neu()
            return self._json(200, {'code': code}) if code else self._json(503, {'fehler': 'voll'})
        t = re.fullmatch(r'/__raum/([A-Z0-9-]{1,12})/senden', pfad)
        laenge = int(self.headers.get('Content-Length') or 0)
        if not t or not RAUM_CODE.match(t[1]) or laenge <= 0 or laenge > NACHRICHT_MAX:
            return self.send_error(400)
        try:
            n = json.loads(self.rfile.read(laenge))
            von, an = n['von'], n.get('an')
            if not GERAET_ID.match(von) or (an is not None and not GERAET_ID.match(an)):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        ok = RAEUME.senden(t[1], von, an, n.get('daten'))
        self._json(200 if ok else 404, {'ok': ok})

    def do_HEAD(self):
        if self._versteckt():
            return self.send_error(404)
        super().do_HEAD()

    def _bereich(self):
        """Range: bytes=a-b (ein Bereich) → 206. Sonst normal weiter."""
        datei = Path(self.translate_path(self.path))
        treffer = re.fullmatch(r'bytes=(\d*)-(\d*)', self.headers.get('Range', '').strip())
        if not treffer or not datei.is_file():
            return False
        groesse = datei.stat().st_size
        anfang, ende = treffer.groups()
        if anfang == '':
            if ende == '':
                return False
            anfang, ende = max(0, groesse - int(ende)), groesse - 1
        else:
            anfang, ende = int(anfang), min(int(ende) if ende else groesse - 1, groesse - 1)
        if anfang > ende or anfang >= groesse:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{groesse}')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return True
        laenge = ende - anfang + 1
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(str(datei)))
        self.send_header('Content-Range', f'bytes {anfang}-{ende}/{groesse}')
        self.send_header('Content-Length', str(laenge))
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()
        with open(datei, 'rb') as f:
            f.seek(anfang)
            while laenge > 0:
                stueck = f.read(min(BLOCK, laenge))
                if not stueck:
                    break
                self.wfile.write(stueck)
                laenge -= len(stueck)
        return True

    def _mod_quelle(self):
        pfad = urllib.parse.urlsplit(self.path).path
        if '..' in pfad:
            return self.send_error(400)
        if (t := GITHUB.match(pfad)):
            ziel = f'https://codeload.github.com/{t[1]}/{t[2]}/zip/refs/tags/{t[3]}'
        elif (t := GITLAB.match(pfad)):
            ziel = f'https://gitlab.com/api/v4/projects/{t[1]}/repository/archive.zip?sha={t[2]}'
        else:
            return self.send_error(404, 'Nur Release-Zips von GitHub und GitLab')
        self._weiterreichen(ziel, {'Accept': 'application/zip, */*'}, 'application/zip')

    def _wallhaven(self):
        teile = urllib.parse.urlsplit(self.path)
        kopf = {}
        if teile.path == '/__wallhaven/suche':
            frage = [(k, w[:300]) for k, w in urllib.parse.parse_qsl(teile.query) if WALLHAVEN_ANGABEN.match(k)]
            ziel = f'https://wallhaven.cc/api/v1/search?{urllib.parse.urlencode(frage)}'
        elif (t := WALLHAVEN_INFO.match(teile.path)):
            ziel = f'https://wallhaven.cc/api/v1/w/{t[1]}'
        elif (t := WALLHAVEN_BILD.match(teile.path)):
            ziel = f'https://w.wallhaven.cc/full/{t[1]}/{t[2]}'
        else:
            return self.send_error(404)
        schluessel = self.headers.get('X-API-Key', '')
        if '/api/' in ziel and re.fullmatch(r'[A-Za-z0-9]{10,64}', schluessel):
            kopf['X-API-Key'] = schluessel
        self._weiterreichen(ziel, kopf, 'application/octet-stream')

    def _weiterreichen(self, ziel, kopf, art):
        anfrage = urllib.request.Request(ziel, headers={'User-Agent': 'AstrieOS-Server', **kopf})
        try:
            antwort = urllib.request.urlopen(anfrage, timeout=60)
        except urllib.error.HTTPError as fehler:
            return self.send_error(fehler.code if fehler.code in (401, 403, 404, 406, 429) else 502)
        except (urllib.error.URLError, OSError):
            return self.send_error(502, 'Quelle nicht erreichbar')
        with antwort:
            self.send_response(200)
            self.send_header('Content-Type', antwort.headers.get('Content-Type', art))
            for kopf in ('Content-Length', 'Content-Disposition'):
                if antwort.headers.get(kopf):
                    self.send_header(kopf, antwort.headers[kopf])
            if not antwort.headers.get('Content-Length'):
                # Länge unbekannt: Ende = Verbindung schließen
                self.send_header('Connection', 'close')
                self.close_connection = True
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            try:
                shutil.copyfileobj(antwort, self.wfile, BLOCK)
            except (BrokenPipeError, ConnectionResetError):
                pass


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


# ------------------------------------------------------------------ Adressen & HTTPS

def netz_ips():
    """IPs dieses Geräts im Heimnetz (ohne 127.x)."""
    ips = set()
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(('10.255.255.255', 1))  # schickt nichts, wählt nur die Netzwerkkarte
            ips.add(s.getsockname()[0])
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    return sorted(ip for ip in ips if not ipaddress.ip_address(ip).is_loopback)


def zertifikat(ordner, ips, extra=()):
    """Selbst erstelltes Zertifikat (einmal, dann wiederverwendet). Braucht openssl."""
    ordner.mkdir(parents=True, exist_ok=True)
    cert, key = ordner / 'astrie-cert.pem', ordner / 'astrie-key.pem'
    if cert.exists() and key.exists():
        return cert, key
    if not shutil.which('openssl'):
        sys.exit('Für --https fehlt openssl (Termux: pkg install openssl-tool, Debian/Ubuntu: apt install openssl).\n'
                 'Oder ein eigenes Zertifikat angeben: --zertifikat cert.pem --schluessel key.pem')
    namen = ['DNS:localhost', 'IP:127.0.0.1'] + [f'IP:{ip}' for ip in ips]
    rechner = re.sub(r'[^A-Za-z0-9.-]', '', socket.gethostname())
    if rechner:
        namen += [f'DNS:{rechner}', f'DNS:{rechner}.local']
    for name in extra:  # --namen / ASTRIE_NAMEN, z. B. die echte IP des Rechners, wenn der Server in Docker läuft
        try:
            namen.append(f'IP:{ipaddress.ip_address(name)}')
        except ValueError:
            if re.fullmatch(r'[A-Za-z0-9.-]{1,253}', name):
                namen.append(f'DNS:{name}')
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '825',
                    '-keyout', str(key), '-out', str(cert), '-subj', '/CN=AstrieOS selbst gehostet',
                    '-addext', 'subjectAltName=' + ','.join(dict.fromkeys(namen))],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    key.chmod(0o600)
    return cert, key


def main():
    p = argparse.ArgumentParser(description='AstrieOS selbst hosten (statt Netlify).')
    p.add_argument('--port', type=int, default=int(os.environ.get('ASTRIE_PORT', 8080)))
    p.add_argument('--https', action='store_true', default=os.environ.get('ASTRIE_HTTPS', '') in ('1', 'ja', 'true'),
                   help='HTTPS mit selbst erstelltem Zertifikat – nötig, damit andere Geräte Passwörter, Offline-Modus, Kamera und Mikrofon nutzen können')
    p.add_argument('--zertifikat', help='eigenes Zertifikat (PEM) statt des selbst erstellten')
    p.add_argument('--schluessel', help='Schlüssel zum eigenen Zertifikat (PEM)')
    p.add_argument('--daten', default=os.environ.get('ASTRIE_DATEN', str(Path.home() / '.astrie-server')),
                   help='Ordner für das selbst erstellte Zertifikat')
    p.add_argument('--namen', default=os.environ.get('ASTRIE_NAMEN', ''),
                   help='weitere IPs/Namen fürs Zertifikat, mit Komma getrennt (z. B. 192.168.1.20,mein-pc.local)')
    p.add_argument('--nur-dieses-geraet', action='store_true', help='nur über localhost erreichbar, nicht im Heimnetz')
    p.add_argument('--art', default=None, help='was das Wasserzeichen zeigt: docker | handy | lokal (sonst automatisch)')
    p.add_argument('--protokoll', action='store_true', help='jede Anfrage ausgeben')
    a = p.parse_args()

    Handler.art = re.sub(r'[^a-z0-9-]', '', (a.art or '').lower())[:24] or hosting_art()
    Handler.protokoll = a.protokoll
    host = '127.0.0.1' if a.nur_dieses_geraet else '0.0.0.0'
    try:
        server = Server((host, a.port), Handler)
    except OSError as fehler:
        sys.exit(f'Port {a.port} geht nicht ({fehler.strerror}). Anderer Port: --port 8081')

    ips = [] if a.nur_dieses_geraet else netz_ips()
    schema = 'http'
    if a.https or a.zertifikat:
        cert, key = (Path(a.zertifikat), Path(a.schluessel or a.zertifikat)) if a.zertifikat else zertifikat(Path(a.daten), ips, [n.strip() for n in a.namen.split(',') if n.strip()])
        kontext = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        kontext.load_cert_chain(cert, key)
        server.socket = kontext.wrap_socket(server.socket, server_side=True)
        schema = 'https'

    print(f'\n  AstrieOS läuft  (Hosting: {Handler.art}, Ordner: {WURZEL})\n')
    print(f'  Auf diesem Gerät:  {schema}://localhost:{a.port}')
    if Handler.art == 'docker':
        print(f'  Im Heimnetz:       {schema}://<IP dieses Rechners>:{a.port}')
    for ip in ips if Handler.art != 'docker' else []:
        print(f'  Im Heimnetz:       {schema}://{ip}:{a.port}')
    if schema == 'http' and not a.nur_dieses_geraet:
        print('\n  Hinweis: Über http:// gehen auf ANDEREN Geräten Passwörter, Offline-Modus, Kamera und Mikrofon nicht')
        print('  (der Browser erlaubt das nur mit HTTPS). Lösung: mit --https starten.')
    if schema == 'https' and not a.zertifikat:
        print('\n  Selbst erstelltes Zertifikat: Der Browser warnt beim ersten Besuch einmal („nicht sicher“).')
        print('  „Erweitert“ → „Trotzdem fortfahren“ – danach läuft alles.')
    print('\n  Beenden: Strg + C\n', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n  Tschüss!')
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
