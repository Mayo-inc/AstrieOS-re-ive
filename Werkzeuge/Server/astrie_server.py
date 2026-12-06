#!/usr/bin/env python3
"""AstrieOS selbst hosten – ohne Netlify, nur mit Python (keine Pakete nötig).

Läuft überall, wo Python 3.8+ läuft: PC, Raspberry Pi, Docker (siehe /Dockerfile) und am Handy (Android mit Termux).
Macht dasselbe wie netlify.toml:
  - Cache-Header (version.json nie cachen, Service Worker immer nachfragen, Res/ einen Tag)
  - Sicherheitsregel (CSP) für den Mod-Worker
  - Proxy für die Modding Bibliothek (/__mod-quelle/…) – nur Release-Zips von GitHub/GitLab, kein allgemeiner Proxy
Dazu:
  - Header „X-Astrie-Hosting“ (docker | handy | lokal), damit das Early-access-Wasserzeichen zeigt, woher AstrieOS kommt
  - Range-Anfragen (Spulen in Audio/Video)
  - optional HTTPS mit selbst erstelltem Zertifikat (--https), damit andere Geräte im Heimnetz alles nutzen können

Aufruf:  python3 Werkzeuge/Server/astrie_server.py [--port 8080] [--https] [--nur-dieses-geraet]
Anleitung: Werkzeuge/Server/README.md
"""
import argparse
import http.server
import ipaddress
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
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
BLOCK = 256 * 1024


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
        elif not pfad.startswith('/__mod-quelle/'):
            self.send_header('Cache-Control', 'no-cache')
        if pfad == '/JavaScript/Astrie framework/Mod_worker.js':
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
        if self.path.startswith('/__mod-quelle/'):
            return self._mod_quelle()
        if self._versteckt():
            return self.send_error(404)
        if self.headers.get('Range') and self._bereich():
            return
        super().do_GET()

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
        anfrage = urllib.request.Request(ziel, headers={'User-Agent': 'AstrieOS-Server', 'Accept': 'application/zip, */*'})
        try:
            antwort = urllib.request.urlopen(anfrage, timeout=60)
        except urllib.error.HTTPError as fehler:
            return self.send_error(fehler.code if fehler.code in (403, 404, 406, 429) else 502)
        except (urllib.error.URLError, OSError):
            return self.send_error(502, 'Quelle nicht erreichbar')
        with antwort:
            self.send_response(200)
            self.send_header('Content-Type', antwort.headers.get('Content-Type', 'application/zip'))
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
