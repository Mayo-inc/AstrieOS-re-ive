# AstrieOS selbst hosten – ohne Netlify.
#   docker compose up -d            (mit compose.yaml, empfohlen)
#   docker build -t astrieos . && docker run -d -p 8080:8080 --name astrieos astrieos
# → http://localhost:8080 · Anleitung: Werkzeuge/Server/README.md
#
# Im Container läuft Werkzeuge/Server/astrie_server.py (nur Python, keine Pakete): dieselben Header wie
# netlify.toml, Proxy für die Modding Bibliothek und auf Wunsch HTTPS (ASTRIE_HTTPS=1).
FROM python:3.13-alpine

# openssl nur für das selbst erstellte HTTPS-Zertifikat
RUN apk add --no-cache openssl \
 && adduser -D -H -u 10001 astrie \
 && mkdir -p /daten && chown astrie /daten

WORKDIR /app
COPY --chown=astrie . /app

# Das Wasserzeichen zeigt „Server: Docker · …“
ENV ASTRIE_HOSTING=docker \
    ASTRIE_PORT=8080 \
    ASTRIE_DATEN=/daten \
    PYTHONUNBUFFERED=1

USER astrie
EXPOSE 8080
VOLUME /daten

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD python3 -c "import os, ssl, urllib.request as u; s = 'https' if os.environ.get('ASTRIE_HTTPS') in ('1', 'ja', 'true') else 'http'; u.urlopen(f'{s}://127.0.0.1:{os.environ[\"ASTRIE_PORT\"]}/version.json', timeout=4, context=ssl._create_unverified_context())" || exit 1

CMD ["python3", "/app/Werkzeuge/Server/astrie_server.py"]
