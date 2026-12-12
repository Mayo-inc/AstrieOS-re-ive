import sys, os, subprocess
from fontTools.ttLib import TTFont
# Aufruf: python teilen.py <Ordner mit GoogleSans-*.ttf> <Ordner mit pyftsubset>
src_dir, venv_bin = sys.argv[1], sys.argv[2]
LATEIN = [(0x0000,0x02FF),(0x0300,0x036F),(0x1E00,0x1EFF),(0x2000,0x206F),(0x2070,0x209F),(0x20A0,0x20CF),(0x2100,0x214F),
          (0x2150,0x218F),(0x2190,0x21FF),(0x2200,0x22FF),(0x2300,0x23FF),(0x25A0,0x25FF),(0x2600,0x26FF),(0x2700,0x27BF),
          (0xFB00,0xFB06),(0xFEFF,0xFEFF),(0xFFFD,0xFFFD)]
GRK = [(0x0370,0x03FF),(0x0400,0x052F),(0x1C80,0x1C8F),(0x1F00,0x1FFF),(0x2DE0,0x2DFF),(0xA640,0xA69F)]
# Kannada und Malayalam bleiben draußen (Systemschrift): AstrieOS braucht sie nur für Kaomojis wie ദ്ദി(•̀ ᗜ <) und
# (╭ರ_•́), die sonst bei jedem Start die ~400 KB große „weitere“-Datei pro Schnitt nachladen würden.
OHNE = [(0x0C80,0x0CFF),(0x0D00,0x0D7F)]
inside = lambda c, ranges: any(a <= c <= b for a, b in ranges)
def compress(cps):
    cps = sorted(cps); out = []
    for c in cps:
        if out and c == out[-1][1] + 1: out[-1][1] = c
        else: out.append([c, c])
    return out
fmt = lambda r: ', '.join(f'U+{a:04X}' if a == b else f'U+{a:04X}-{b:04X}' for a, b in r)
ranges = {}
for weight, name in [(400,'Regular'),(500,'Medium'),(600,'SemiBold'),(700,'Bold')]:
    path = os.path.join(src_dir, f'GoogleSans-{name}.ttf')
    cps = {c for c in TTFont(path).getBestCmap() if not inside(c, OHNE)}
    groups = {
        'latein': {c for c in cps if inside(c, LATEIN)},
        'griechisch-kyrillisch': {c for c in cps if inside(c, GRK)},
    }
    groups['weitere'] = cps - groups['latein'] - groups['griechisch-kyrillisch']
    for group, members in groups.items():
        r = compress(members)
        ranges.setdefault(group, r)
        out = os.path.join(src_dir, f'GoogleSans-{name}-{group}.woff2')
        subprocess.run([os.path.join(venv_bin, 'pyftsubset'), path, '--flavor=woff2', "--layout-features=*",
                        '--unicodes=' + ','.join(f'{a:X}-{b:X}' for a, b in r), '--output-file=' + out], check=True)
        print(f'{weight} {group:22} {len(members):5} Zeichen  {os.path.getsize(out)//1024:5} KB')
for group, r in ranges.items():
    print(f'RANGE {group}: {fmt(r)}')
