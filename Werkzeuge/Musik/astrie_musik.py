#!/usr/bin/env python3
"""AstrieOS Musik-Helfer: sagt AstrieOS, welches Lied in anderen Programmen läuft (YouTube Music, Spotify, VLC …).

Damit zeigt AstrieOS die Lyrics auch zu Musik, die nicht im eigenen Mediaplayer spielt.
Nur für Linux: Er fragt „playerctl“ (MPRIS). Sonst braucht er nichts außer Python 3.8+.

  python3 astrie_musik.py                  starten (Strg+C beendet ihn)
  python3 astrie_musik.py --autostart      ab jetzt bei jeder Anmeldung mitstarten (und gleich starten)
  python3 astrie_musik.py --autostart-weg  das wieder abschalten
  python3 astrie_musik.py --erlauben https://mein-server.de    AstrieOS auf einer eigenen Adresse

Sicherheit: Er hört nur auf 127.0.0.1, andere Geräte erreichen ihn nicht. Er antwortet nur AstrieOS (Origin) und
schickt selbst nichts ins Internet. Außer Auskunft kann er nur: im laufenden Lied an eine Stelle springen, abspielen, anhalten, ein Lied vor und zurück.
Spielt LiMusic, liest er aus dessen Datenbank den Liedtext zum laufenden Lied, sonst nichts daraus, und er ändert nichts daran.
"""
import argparse
import http.server
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

PORT = 47810                                     # steht auch in JavaScript/Medien/Musik_helfer.js
ERLAUBT = {'https://astrieos.netlify.app'}
EIGENES_GERAET = re.compile(r'^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$')
FELDER = ['playerName', 'playerInstance', 'status', 'position', 'mpris:length', 'title', 'artist', 'album', 'mpris:artUrl']
TRENNER, ENDE = '\x1f', '\x1e'
FORMAT = TRENNER.join('{{%s}}' % f for f in FELDER) + ENDE


def playerctl(*werte):
    try:
        return subprocess.run(['playerctl', *werte], capture_output=True, text=True, errors='replace', timeout=3)
    except (OSError, subprocess.TimeoutExpired):
        return None


def zahl(text):
    try:
        return max(0.0, float(text) / 1e6)       # MPRIS rechnet in Mikrosekunden
    except ValueError:
        return 0.0


class Uhr:
    """Wo ist das Lied gerade wirklich?

    Viele Programme melden ihre Position nur ab und zu neu (LiMusic alle 3 Sekunden, andere nur ganze Sekunden) und nennen
    dazwischen die alte Zahl. Darum zählt nur der Moment, in dem die Zahl springt: Von dort läuft unsere Uhr weiter.
    Wir sehen den Sprung immer etwas zu spät, nie zu früh. Von den letzten Sprüngen stimmt also der, der am weitesten vorn liegt.
    """
    SPRUNG = 0.7                                 # so viel daneben heißt: Es wurde gespult

    def __init__(self, roh, jetzt, spielt, neu=False):
        self.roh, self.seit, self.schritt = roh, jetzt, 3.5
        self.spielt = spielt
        self.stelle = 0.0 if neu else roh        # gilt, solange es pausiert
        self.abstaende = [self.stelle - jetzt]   # Position minus Uhrzeit, je Sprung
        self.vorlaeufig = True                   # noch kein Sprung gesehen
        self.ziel = False                        # AstrieOS hat gerade selbst gespult: Die Stelle ist bekannt

    def zeit(self, jetzt):
        if not self.spielt:
            return self.stelle
        # Kommt lange nichts Neues, lädt das Programm wohl gerade nach: nicht endlos weiterzählen.
        return max(0.0, min(jetzt, self.seit + self.schritt * 1.5 + 1) + max(self.abstaende))

    def setzen(self, stelle, jetzt, genau=False):
        self.stelle, self.abstaende, self.vorlaeufig, self.seit = stelle, [stelle - jetzt], not genau, jetzt
        self.ziel = genau

    def messen(self, roh, jetzt, spielt):
        if spielt != self.spielt:
            stelle = self.zeit(jetzt)
            self.spielt = spielt
            self.setzen(stelle, jetzt)
        if abs(roh - self.roh) < 0.05:           # LiMusic zittert um Millionstel Sekunden, das ist kein Sprung
            return
        if spielt:
            abstand = roh - jetzt
            if self.ziel and -self.schritt - 0.5 < abstand - max(self.abstaende) < self.SPRUNG:
                # Die erste Meldung nach dem Spulen ist oft gerundet. Das Ziel kennen wir genauer.
                self.roh, self.seit, self.ziel = roh, jetzt, False
                return
            self.ziel = False
            if self.vorlaeufig or abs(abstand - max(self.abstaende)) > self.SPRUNG:
                self.abstaende = [abstand]
            else:
                self.abstaende = (self.abstaende + [abstand])[-16:]
            self.schritt = min(10.0, max(3.5, jetzt - self.seit))
            self.vorlaeufig = False
        else:
            self.stelle = roh
        self.roh, self.seit = roh, jetzt

    @property
    def pause(self):
        """So lange bis zum nächsten Blick: am Anfang oft, damit der erste Sprung genau sitzt, dann sparsam."""
        if not self.spielt:
            return 0.8
        return 0.1 if self.vorlaeufig or len(self.abstaende) < 3 else 0.2 if len(self.abstaende) < 6 else 0.4


class Spieler:
    """Schaut im Hintergrund nach, aber nur, solange AstrieOS fragt."""

    def __init__(self):
        self.sperre = threading.Condition()
        self.liste, self.uhren = {}, {}
        self.gefragt, self.laeuft, self.runde = 0.0, False, 0
        self.wechsel, self.gemessen = {}, 0.0    # Uhrzeit, zu der noch das Lied davor lief; Uhrzeit der letzten Messung

    def messen(self):
        vor, wand = time.monotonic(), time.time()
        antwort = playerctl('-a', 'metadata', '--format', FORMAT)
        jetzt = (vor + time.monotonic()) / 2
        neu = {x['id']: x for x in map(self.eintrag, (antwort.stdout if antwort else '').split(ENDE)) if x}
        with self.sperre:
            for k, x in neu.items():
                alt, uhr = self.liste.get(k), self.uhren.get(k)
                anders = alt is not None and (alt['titel'], alt['kuenstler']) != (x['titel'], x['kuenstler'])
                if anders:
                    self.wechsel[k] = self.gemessen
                elif uhr is None:
                    self.wechsel.pop(k, None)    # mitten im Lied dazugekommen: Wann es anfing, wissen wir nicht
                if uhr is None or anders:
                    # Beim Liedwechsel steht manchmal noch die Position des alten Lieds da.
                    self.uhren[k] = Uhr(x['roh'], jetzt, x['spielt'], neu=anders and (abs(x['roh'] - uhr.roh) < 0.05 or x['roh'] > 5))
                else:
                    uhr.messen(x['roh'], jetzt, x['spielt'])
            self.uhren = {k: u for k, u in self.uhren.items() if k in neu}
            self.liste, self.gemessen = neu, wand
            self.runde += 1
            self.sperre.notify_all()
            return min((u.pause for u in self.uhren.values()), default=0.8)

    def schauen(self):
        while True:
            try:
                pause = self.messen()
            except Exception as fehler:          # der Helfer soll weiterlaufen, auch wenn ein Programm Unsinn meldet
                print('Messen:', fehler, file=sys.stderr, flush=True)
                pause = 2.0
            with self.sperre:
                if time.monotonic() - self.gefragt > 10:
                    self.laeuft = False
                    self.liste, self.uhren = {}, {}
                    return
            time.sleep(pause)

    def lesen(self):
        with self.sperre:
            self.gefragt = time.monotonic()
            if not self.laeuft:
                self.laeuft = True
                runde = self.runde
                threading.Thread(target=self.schauen, daemon=True).start()
                self.sperre.wait_for(lambda: self.runde > runde, timeout=4)
            jetzt = time.monotonic()
            return [{**{f: w for f, w in x.items() if f != 'roh'}, 'zeit': round(self.uhren[k].zeit(jetzt), 3)} for k, x in self.liste.items()]

    @staticmethod
    def eintrag(satz):
        teile = satz.lstrip('\n').split(TRENNER)
        if len(teile) != len(FELDER):
            return None
        name, instanz, status, zeit, dauer, titel, kuenstler, album, bild = teile
        if name == 'playerctld' or not titel.strip():
            return None
        return {'id': instanz, 'name': name, 'spielt': status == 'Playing', 'roh': zahl(zeit), 'dauer': round(zahl(dauer), 3),
                'titel': titel.strip()[:300], 'kuenstler': kuenstler.strip()[:300], 'album': album.strip()[:300],
                # Nur Bilder aus dem Netz. Dateien auf dem PC (file://) gibt der Helfer nicht weiter.
                'bild': bild.strip() if bild.strip().startswith('https://') and len(bild) <= 1000 else ''}

    def gewechselt(self, instanz):
        with self.sperre:
            return self.wechsel.get(instanz)

    def springen(self, instanz, sekunden):
        if not any(x['id'] == instanz for x in self.lesen()):      # nur, was playerctl gerade selbst nennt
            return False
        antwort = playerctl('-p', instanz, 'position', f'{sekunden:.3f}')
        gut = bool(antwort and antwort.returncode == 0)
        with self.sperre:
            if gut and instanz in self.uhren:
                self.uhren[instanz].setzen(sekunden, time.monotonic(), genau=True)
        return gut

    BEFEHLE = ('play', 'pause', 'next', 'previous')

    def steuern(self, instanz, was):
        if was not in self.BEFEHLE or not any(x['id'] == instanz for x in self.lesen()):
            return False
        antwort = playerctl('-p', instanz, was)
        return bool(antwort and antwort.returncode == 0)


SPIELER = Spieler()


def limusic_text(lied, wechsel=None):
    """Der Text, den LiMusic selbst zum Lied gefunden hat, oft mit Zeiten für jedes Wort. Nichts da → None.

    LiMusic nennt über MPRIS keine Video-ID. Darum suchen wir das Lied über Titel und Länge, bei mehreren zählt der Künstler.
    Den Text findet LiMusic nach etwa einer Sekunde, den Titel trägt es aber erst nach 30 Sekunden ein. So lange zählt der
    Text, der direkt nach dem Liedwechsel dazukam (wechsel: Uhrzeit), und die Antwort sagt „sicher“: False.
    Die Datenbank gehört LiMusic: nur lesend öffnen, und nur die Tabellen mit Liedern und Texten.
    """
    datei = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share') / 'com.limusic.desktop' / 'limusic.sqlite'
    if not datei.is_file():
        return None
    db = None
    try:
        db = sqlite3.connect(f'file:{quote(str(datei))}?mode=ro', uri=True, timeout=1)
        zeilen = db.execute('SELECT s.song_json, l.lyrics FROM listen_songs s JOIN lyrics_cache l USING (video_id) '
                            "WHERE l.lyrics IS NOT NULL AND json_extract(s.song_json, '$.title') = ?", (lied['titel'],)).fetchall()
        beste, punkte = None, -1
        for song, text in zeilen:
            song = json.loads(song)
            laenge = 0
            for teil in str(song.get('duration') or '').split(':'):
                laenge = laenge * 60 + (int(teil) if teil.isdigit() else 0)
            if laenge and lied['dauer'] and abs(laenge - lied['dauer']) > 3:
                continue
            namen = [set(re.findall(r'\w+', str(n).lower())) for n in (song.get('artists') or '', lied['kuenstler'])]
            p = len(namen[0] & namen[1])
            if p > punkte and (p or not all(namen)):
                beste, punkte = text, p
        sicher = beste is not None
        if not sicher and wechsel and not zeilen:
            # Der neueste Eintrag ohne Titel. Alles ältere gehört zu einem Lied davor. fetched_at: Sekunden oder Millisekunden
            neu = db.execute('SELECT l.lyrics FROM lyrics_cache l WHERE NOT EXISTS (SELECT 1 FROM listen_songs s WHERE s.video_id = l.video_id) '
                             'AND (CASE WHEN l.fetched_at > 100000000000 THEN l.fetched_at / 1000.0 ELSE l.fetched_at + 0.999 END) BETWEEN ? AND ? '
                             'ORDER BY (CASE WHEN l.fetched_at > 100000000000 THEN l.fetched_at / 1000.0 ELSE l.fetched_at END) DESC LIMIT 1', (wechsel, wechsel + 20)).fetchone()
            beste = neu[0] if neu else None
        x = json.loads(beste) if beste else None
    except (sqlite3.Error, ValueError, TypeError, AttributeError) as fehler:      # andere LiMusic-Version: dann eben ohne
        print('LiMusic-Text:', fehler, file=sys.stderr, flush=True)
        return None
    finally:
        if db:
            db.close()
    if not isinstance(x, dict):
        return None
    if not sicher and lied['dauer'] and max((z.get('time_ms') or 0 for z in x.get('lines') or []), default=0) / 1000 > lied['dauer'] + 2:
        return None                              # länger als das Lied: gehört zu einem anderen
    aus = []
    for z in (x.get('lines') or [])[:3000]:
        if isinstance(z, dict):
            aus.append({'zeit': z.get('time_ms'), 'ende': z.get('end_time_ms'), 'text': str(z.get('text') or '')[:300],
                        'worte': [[w.get('start_ms'), w.get('end_ms'), str(w.get('text') or '')] for w in (z.get('words') or [])[:200] if isinstance(w, dict)]})
    return {'sicher': sicher, 'quelle': str(x.get('source') or '')[:60], 'synchron': x.get('synced') is True, 'instrumental': x.get('instrumental') is True, 'zeilen': aus}


class Anfrage(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 30

    def herkunft(self):
        """Nur AstrieOS darf fragen. Die Host-Prüfung hält fremde Seiten ab, die ihren Namen auf 127.0.0.1 umbiegen."""
        port = self.server.server_address[1]
        if self.headers.get('Host') not in (f'127.0.0.1:{port}', f'localhost:{port}'):
            return None
        herkunft = self.headers.get('Origin') or ''
        return herkunft if herkunft in ERLAUBT or EIGENES_GERAET.match(herkunft) else None

    def antworten(self, status, daten=None, herkunft=None, **kopf):
        inhalt = b'' if daten is None else json.dumps(daten, ensure_ascii=False).encode()
        self.send_response(status)
        if herkunft:
            self.send_header('Access-Control-Allow-Origin', herkunft)
        self.send_header('Vary', 'Origin')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(inhalt)))
        for name, wert in kopf.items():
            self.send_header(name.replace('_', '-'), wert)
        self.end_headers()
        self.wfile.write(inhalt)

    def ablehnen(self, status):
        self.close_connection = True
        self.antworten(status, {'fehler': status}, Connection='close')

    def do_OPTIONS(self):
        herkunft = self.herkunft()
        if not herkunft:
            return self.ablehnen(403)
        self.antworten(204, None, herkunft, Access_Control_Allow_Methods='GET, POST', Access_Control_Allow_Headers='Content-Type',
                       Access_Control_Allow_Private_Network='true', Access_Control_Max_Age='600')

    def do_GET(self):
        herkunft = self.herkunft()
        if not herkunft:
            return self.ablehnen(403)
        adresse = urlsplit(self.path)
        if adresse.path == '/text':
            instanz = parse_qs(adresse.query).get('id', [''])[0]
            lied = next((x for x in SPIELER.lesen() if x['id'] == instanz and x['name'].lower() == 'limusic'), None)
            text = limusic_text(lied, SPIELER.gewechselt(instanz)) if lied else None
            # Titel mitschicken: Hat das Lied inzwischen gewechselt, merkt AstrieOS es daran.
            return self.antworten(200, {'titel': lied['titel'] if lied else '', 'kuenstler': lied['kuenstler'] if lied else '', 'text': text}, herkunft)
        if self.path != '/musik':
            return self.ablehnen(404)
        self.antworten(200, {'astrie': 'musik', 'v': 5, 'spieler': SPIELER.lesen()}, herkunft)

    def do_POST(self):
        herkunft = self.herkunft()
        # application/json kann eine fremde Seite nicht ohne Vorab-Frage schicken, und die lehnen wir ab
        if not herkunft or self.headers.get_content_type() != 'application/json':
            return self.ablehnen(403)
        if self.path not in ('/springen', '/steuern'):
            return self.ablehnen(404)
        try:
            laenge = int(self.headers.get('Content-Length') or 0)
            if not 0 < laenge <= 1000:
                raise ValueError
            daten = json.loads(self.rfile.read(laenge))
            instanz = str(daten['id'])
            if self.path == '/steuern':
                return self.antworten(200, {'ok': SPIELER.steuern(instanz, str(daten['was']))}, herkunft)
            zeit = float(daten['zeit'])
            if not 0 <= zeit < 360000:           # fängt auch NaN ab
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.ablehnen(400)
        self.antworten(200, {'ok': SPIELER.springen(instanz, zeit)}, herkunft)

    def log_message(self, *_):
        pass                                     # sonst stünde jede Sekunde eine Zeile im Terminal


def autostart_datei():
    return Path(os.environ.get('XDG_CONFIG_HOME') or Path.home() / '.config') / 'autostart' / 'astrieos-musik.desktop'


def autostart(port, erlauben):
    """Kopiert sich an einen festen Platz: Der Download-Ordner wird irgendwann aufgeräumt."""
    ziel = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share') / 'astrieos' / 'astrie_musik.py'
    ziel.parent.mkdir(parents=True, exist_ok=True)
    if Path(__file__).resolve() != ziel.resolve():
        shutil.copyfile(__file__, ziel)
    werte = ['python3', str(ziel)] + (['--port', str(port)] if port != PORT else []) + [x for e in erlauben for x in ('--erlauben', e)]
    zitat = ' '.join('"' + re.sub(r'(["`$\\])', r'\\\\\1', w).replace('%', '%%') + '"' for w in werte)
    datei = autostart_datei()
    datei.parent.mkdir(parents=True, exist_ok=True)
    datei.write_text(f'[Desktop Entry]\nType=Application\nName=AstrieOS Musik-Helfer\nComment=Sagt AstrieOS, welches Lied gerade läuft\nExec={zitat}\nTerminal=false\nNoDisplay=true\n', encoding='utf-8')
    print(f'Autostart eingerichtet: {datei}')


def main():
    p = argparse.ArgumentParser(description='AstrieOS Musik-Helfer: Lyrics auch für YouTube Music, Spotify und Co.')
    p.add_argument('--port', type=int, default=PORT, help=argparse.SUPPRESS)      # nur zum Testen, AstrieOS fragt immer 47810
    p.add_argument('--erlauben', action='append', default=[], metavar='ADRESSE', help='AstrieOS auf einer eigenen Adresse, z. B. https://mein-server.de')
    p.add_argument('--autostart', action='store_true', help='bei jeder Anmeldung mitstarten')
    p.add_argument('--autostart-weg', action='store_true', help='Autostart wieder abschalten')
    a = p.parse_args()

    if a.autostart_weg:
        autostart_datei().unlink(missing_ok=True)
        print('Autostart ist aus.')
        return
    for adresse in a.erlauben:
        if not re.fullmatch(r'https?://[A-Za-z0-9.\-\[\]:]+', adresse):
            sys.exit(f'„{adresse}“ ist keine Adresse wie https://mein-server.de (ohne / am Ende).')
        ERLAUBT.add(adresse)
    if not shutil.which('playerctl'):
        sys.exit('„playerctl“ fehlt. Installieren:\n'
                 '  Fedora, Nobara:  sudo dnf install playerctl\n  Ubuntu, Mint:    sudo apt install playerctl\n  Arch, Manjaro:   sudo pacman -S playerctl')
    if a.autostart:
        autostart(a.port, a.erlauben)
    try:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', a.port), Anfrage)
    except OSError as fehler:
        sys.exit(f'Port {a.port} ist belegt. Läuft der Helfer schon? ({fehler.strerror})')
    server.daemon_threads = True
    print(f'Musik-Helfer läuft (127.0.0.1:{a.port}). In AstrieOS: Lyrics → Programme. Strg+C beendet ihn.', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nBeendet.')


if __name__ == '__main__':
    main()
