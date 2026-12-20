#!/usr/bin/env python3
"""Liefert den Tempo-Test aus und speichert die Ergebnisse. Aufruf: server.py ORDNER [PORT] [ADRESSE]"""
import functools, http.server, json, pathlib, sys, time


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.wasm': 'application/wasm'}

    def end_headers(self):
        # Nur „isolierte“ Seiten bekommen eine genaue Uhr.
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        laenge = int(self.headers.get('Content-Length', 0))
        if self.path not in ('/ergebnis', '/zwischenstand') or laenge > 1_000_000:
            return self.send_error(404)
        daten = json.loads(self.rfile.read(laenge))
        if self.path == '/zwischenstand':
            print(json.dumps(daten, ensure_ascii=False), flush=True)
            self.send_response(204)
            return self.end_headers()
        datei = pathlib.Path(self.directory).parent / f'ergebnis-{int(time.time() * 1000)}.json'
        datei.write_text(json.dumps(daten, indent=1, ensure_ascii=False))
        print(f'Ergebnis: {datei}', flush=True)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *_):
        pass


ordner = sys.argv[1]
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8095
adresse = sys.argv[3] if len(sys.argv) > 3 else '127.0.0.1'
print(f'Tempo-Test: http://localhost:{port}/', flush=True)
http.server.ThreadingHTTPServer((adresse, port), functools.partial(Handler, directory=ordner)).serve_forever()
