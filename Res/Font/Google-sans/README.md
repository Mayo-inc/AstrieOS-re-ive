# Google Sans als WOFF2

Die `.ttf`-Dateien sind die Quellen (je ~2 MB, über 20 Schriftsysteme). Geladen werden nur die `.woff2`-Teile,
je Schnitt drei Stück (siehe `Res/Font/font.css`):

| Teil | Inhalt | Größe |
|---|---|---|
| `-latein.woff2` | Latein, Satzzeichen, Pfeile, Symbole | ~42 KB, wird immer geladen |
| `-griechisch-kyrillisch.woff2` | Griechisch, Kyrillisch | ~28 KB, nur bei Bedarf |
| `-weitere.woff2` | Armenisch, Hebräisch, Indische Schriften, Thai, Äthiopisch … (ohne Kannada und Malayalam, die nur in Kaomojis vorkommen) | ~400 KB, nur bei Bedarf |

Neu erzeugen (z. B. nach einem Schrift-Update):

```sh
python3 -m venv /tmp/fonts && /tmp/fonts/bin/pip install fonttools brotli
/tmp/fonts/bin/python teilen.py . /tmp/fonts/bin
```

Das Skript gibt am Ende die `unicode-range`-Zeilen aus, die in `font.css` stehen.
