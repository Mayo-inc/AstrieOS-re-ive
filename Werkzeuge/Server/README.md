# AstrieOS selbst hosten

AstrieOS braucht keinen Build. Ein Server muss nur die Dateien ausliefern. Der kleine Server hier
(`astrie_server.py`, nur Python, keine Pakete) macht dazu dasselbe wie Netlify:

- die richtigen Cache-Header (Updates kommen sofort an)
- die Sicherheitsregel für Mods (CSP für den Mod-Worker)
- den Proxy für die **Modding Bibliothek** (Mods von GitHub/GitLab herunterladen)
- auf Wunsch **HTTPS**, damit andere Geräte im Heimnetz alles nutzen können

Im Early-access-Wasserzeichen unten links steht dann, woher AstrieOS kommt:

| Wasserzeichen | Bedeutung |
|---|---|
| `Server: Netlify` | Die offizielle Seite |
| `Server: Docker · localhost` | Docker auf diesem Rechner |
| `Server: Docker · Heimnetz (192.168.1.20)` | Docker auf einem anderen Rechner im WLAN |
| `Server: Handy · …` | Läuft auf einem Android-Handy (Termux) |
| `Server: Eigener Server · …` | `astrie_server.py` direkt gestartet |
| `Server: Localhost` | Ein anderer Server auf diesem Gerät (z. B. `python3 -m http.server`) |
| `… · ohne HTTPS` | Über `http://` auf einem anderen Gerät: Passwörter, Offline-Modus, Kamera und Mikrofon gehen nicht (siehe unten) |

---

## Mit Docker (am einfachsten)

Im Ordner von AstrieOS:

```sh
docker compose up -d
```

Fertig: **http://localhost:8080**. Andere Geräte im selben WLAN öffnen `http://<IP dieses Rechners>:8080`
(die IP zeigt z. B. `ip a`, unter Windows `ipconfig`).

| Was | Befehl |
|---|---|
| Stoppen | `docker compose down` |
| Update | `git pull && docker compose up -d --build` |
| Log ansehen | `docker compose logs -f` |
| Anderer Port | in `compose.yaml` `"8080:8080"` → `"9000:8080"` |

**„unknown shorthand flag: 'd' in -d“** oder **„unknown command: docker compose“**? Dann fehlt das Compose-Plugin
(Docker selbst ist da). Nachinstallieren und Docker starten:

| System | Befehl |
|---|---|
| Arch, Garuda, Manjaro | `sudo pacman -S docker-compose docker-buildx` |
| Debian, Ubuntu, Mint | `sudo apt install docker-compose-plugin docker-buildx-plugin` (aus dem Docker-Repo) bzw. `docker-compose-v2` (Ubuntu) |
| Fedora | `sudo dnf install docker-compose-plugin` (aus dem Docker-Repo) |
| Windows, macOS | ist in Docker Desktop schon dabei |

Danach `sudo systemctl enable --now docker`. **„Cannot connect to the Docker daemon“** heißt: Docker läuft nicht
(eben der Befehl), oder dein Nutzer darf nicht. Dann `sudo` davor schreiben oder einmal
`sudo usermod -aG docker $USER` und neu anmelden.

Ohne Compose geht es auch:

```sh
docker build -t astrieos .
docker run -d -p 8080:8080 --name astrieos --restart unless-stopped astrieos
```

Das Image ist klein (Python-Alpine, ~60 MB plus AstrieOS) und läuft auch auf dem **Raspberry Pi** (arm64/armv7).

### HTTPS in Docker

In `compose.yaml`:

```yaml
    environment:
      ASTRIE_HTTPS: "1"
      ASTRIE_NAMEN: "192.168.1.20"   # IP (oder Name) des Rechners – für das Zertifikat
```

Dann `docker compose up -d` und **https**://192.168.1.20:8080 öffnen. Das Zertifikat erstellt der Server
selbst. Es liegt im Volume `astrie-daten` und bleibt bei Updates gleich.

---

## Ohne Docker (Python)

Python 3.8 oder neuer reicht:

```sh
python3 Werkzeuge/Server/astrie_server.py
```

| Option | Wirkung |
|---|---|
| `--port 9000` | anderer Port (Standard 8080) |
| `--https` | HTTPS mit selbst erstelltem Zertifikat (braucht `openssl`) |
| `--namen 192.168.1.20,mein-pc.local` | weitere IPs/Namen fürs Zertifikat |
| `--zertifikat cert.pem --schluessel key.pem` | eigenes Zertifikat statt des selbst erstellten |
| `--nur-dieses-geraet` | nur über localhost erreichbar, nicht im WLAN |
| `--art docker\|handy\|lokal` | was das Wasserzeichen zeigt (sonst automatisch) |
| `--protokoll` | jede Anfrage ausgeben |

Dieselben Einstellungen gehen auch als Umgebungsvariablen: `ASTRIE_PORT`, `ASTRIE_HTTPS=1`, `ASTRIE_NAMEN`,
`ASTRIE_HOSTING`, `ASTRIE_DATEN` (Ordner fürs Zertifikat, Standard `~/.astrie-server`).

Beim Start zeigt der Server die Adressen an, unter denen AstrieOS erreichbar ist.

---

## Auf dem Handy hosten

### Android (Termux) – geht

Das Handy wird selbst zum Server, für sich und für andere Geräte im WLAN.

1. **Termux** aus [F-Droid](https://f-droid.org/packages/com.termux/) installieren (die Play-Store-Version ist veraltet).
2. In Termux:
   ```sh
   pkg update && pkg install python git openssl-tool
   git clone --depth 1 https://github.com/Mayo-inc/AstrieOS-re-ive.git
   cd AstrieOS-re-ive
   python Werkzeuge/Server/astrie_server.py
   ```
3. Im Handy-Browser **http://localhost:8080** öffnen. Auf dem Handy selbst geht über localhost alles,
   auch Passwörter und Offline-Modus.
4. Damit Android den Server nicht schlafen legt: in Termux vorher `termux-wake-lock` (oder in der
   Termux-Benachrichtigung „Acquire wakelock“). Kostet etwas Akku.

Update: `cd AstrieOS-re-ive && git pull`. Den Server stoppt Strg + C (in Termux: Lautstärke runter + C).
Platz: etwa 100 MB.

### iPhone / iPad – nicht wirklich

iOS hält Apps im Hintergrund an. Ein Server (z. B. mit a-Shell) läuft nur, solange die App vorne offen ist.
Das iPhone kann AstrieOS aber ganz normal **öffnen**, von Netlify oder von einem Server im Heimnetz.

---

## Gut zu wissen

### Warum HTTPS für andere Geräte?

Browser erlauben manche Dinge nur auf „sicheren“ Seiten. Sicher ist `https://` oder `localhost`, aber
**nicht** `http://192.168…`. Ohne HTTPS gehen auf anderen Geräten:

- **Passwörter** nicht (Konten mit Passwort lassen sich nicht anmelden, die Verschlüsselung fehlt)
- **Offline-Modus** nicht (kein Service Worker)
- **Kamera** (Face-Tracking) und **Mikrofon** (Lip-Sync) nicht

AstrieOS zeigt dann einmal eine Warnung, und im Wasserzeichen steht „ohne HTTPS“.

Mit `--https` (bzw. `ASTRIE_HTTPS=1`) erstellt der Server ein eigenes Zertifikat. Der Browser warnt beim ersten
Besuch einmal („Verbindung nicht sicher“), weil das Zertifikat nicht von einer bekannten Stelle kommt:
**Erweitert → Trotzdem fortfahren**. Danach gehen Passwörter, Kamera und Mikrofon. Den Offline-Modus erlaubt
Chrome nur mit einem echten Zertifikat. Wer das will, nimmt z. B. einen Reverse-Proxy wie Caddy mit eigener
Domain, oder `mkcert` und gibt das Zertifikat mit `--zertifikat`/`--schluessel` an.

### Deine Daten bleiben im Browser

Der Server liefert nur die App aus. Konten, Dateien, Musik und Einstellungen speichert **jeder Browser
selbst** (IndexedDB). Darum:

- Jedes Gerät hat seine eigenen Daten, auch wenn alle denselben Server benutzen.
- `localhost:8080`, `192.168.1.20:8080` und Netlify zählen als **verschiedene** Seiten mit eigenen Daten.
- Umziehen geht mit **Sicherung**: Einstellungen → Allgemein → „Sicherung exportieren“ (`.astrie`-Datei), auf dem anderen Gerät „Sicherung importieren“.

### Zusammen gestalten (Raum-Code)

Der Server vermittelt auch die Räume für **Einstellungen → Zusammen gestalten**. Dafür gibt es `/__raum/…`:

| Weg | Was |
|---|---|
| `GET /__raum/ping` | Ist der Server da? |
| `POST /__raum/neu` | Neuer Raum, Antwort `{"code": "STERN-42"}` |
| `GET /__raum/<code>/strom?geraet=<id>` | Server-Sent Events: wer da ist und Nachrichten an dieses Gerät |
| `POST /__raum/<code>/senden` | `{"von", "an", "daten"}` an ein Gerät oder alle (`an` leer) |

Der Server sieht nur, wer welchem Raum beitritt, und hilft beim Aufbau der Verbindung. Danach reden die Geräte direkt per WebRTC miteinander.
Sperrt ein Browser WebRTC (z. B. Helium), leitet der Server die Nachrichten weiter.
Räume liegen nur im Arbeitsspeicher: höchstens 64 Räume mit je 12 Leuten. Leere Räume verschwinden nach 15 Minuten.
Ohne Server geht es auch, dann per QR-Code von Gerät zu Gerät.

### Ins Internet stellen?

Geht, aber besser nicht direkt mit diesem Server. Er ist für zu Hause gebaut. Fürs Internet einen
Reverse-Proxy davor (Caddy, nginx, Traefik) mit echtem HTTPS-Zertifikat. Der Proxy für die Modding Bibliothek
lässt nur Release-Zips von GitHub und GitLab durch und ist kein offener Proxy.
