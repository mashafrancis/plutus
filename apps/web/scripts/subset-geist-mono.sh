#!/usr/bin/env bash
# Rebuild the Geist Mono webfont used by the Plutus UI.
# Downloads the pinned vercel/geist-font release, subsets the variable
# upright face to Latin plus the currency and UI symbols the app paints,
# and prints the fallback metrics that belong in src/styles/index.css.
set -euo pipefail

VERSION="1.10.0"
ZIP_URL="https://github.com/vercel/geist-font/releases/download/v${VERSION}/geist-font-v${VERSION}.zip"
UNICODES="U+0000-024F,U+2000-206F,U+20A0-20CF,U+2190-21FF,U+2212,U+2248,U+2260-2265,U+232B"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src/assets/fonts"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/geist-mono-subset.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

need() {
	command -v "$1" >/dev/null 2>&1 || {
		echo "subset-geist-mono: missing $1" >&2
		exit 1
	}
}

need curl
need unzip
need python3

if command -v uvx >/dev/null 2>&1; then
	pyftsubset() { uvx --from 'fonttools[woff]' pyftsubset "$@"; }
	metrics_python() { uvx --from 'fonttools[woff]' python "$@"; }
elif python3 -c 'import fontTools, brotli' >/dev/null 2>&1; then
	pyftsubset() { python3 -m fontTools.subset "$@"; }
	metrics_python() { python3 "$@"; }
else
	python3 -m venv "$WORK/venv"
	"$WORK/venv/bin/pip" install -q 'fonttools[woff]' brotli
	pyftsubset() { "$WORK/venv/bin/pyftsubset" "$@"; }
	metrics_python() { "$WORK/venv/bin/python" "$@"; }
fi

mkdir -p "$OUT"
echo "Downloading Geist ${VERSION}"
curl -fsSL -o "$WORK/geist-font.zip" "$ZIP_URL"
unzip -q "$WORK/geist-font.zip" -d "$WORK/src"

src="$WORK/src/geist-font/GeistMono/webfonts/GeistMono[wght].woff2"
ofl="$WORK/src/geist-font/OFL.txt"
dest="$OUT/GeistMono-Variable.woff2"
if [[ ! -f "$src" || ! -f "$ofl" ]]; then
	echo "subset-geist-mono: unexpected zip layout" >&2
	find "$WORK/src" -maxdepth 3 -type d >&2
	exit 1
fi

metrics_python - "$ROOT/src/assets/fonts/GeistSans-Variable.woff2" "$WORK/unicodes.txt" "$UNICODES" <<'PY'
import sys
from fontTools.ttLib import TTFont

sans_path, out_path, ranges = sys.argv[1], sys.argv[2], sys.argv[3]
unicodes = set(TTFont(sans_path).getBestCmap())
for part in ranges.split(","):
    if "-" in part[2:]:
        start, end = part.split("-")
        unicodes.update(range(int(start[2:], 16), int(end, 16) + 1))
    else:
        unicodes.add(int(part[2:], 16))
with open(out_path, "w", encoding="utf8") as handle:
    handle.write(",".join(f"U+{code:04X}" for code in sorted(unicodes)))
PY

pyftsubset "$src" \
	--unicodes-file="$WORK/unicodes.txt" \
	--layout-features='*' \
	--flavor=woff2 \
	--output-file="$dest"
cp "$ofl" "$OUT/GeistSans-OFL.txt"
echo "wrote $dest ($(wc -c < "$dest") bytes)"

metrics_python - "$dest" <<'PY'
import os
import sys
from fontTools.ttLib import TTFont

subset_path = sys.argv[1]
font = TTFont(subset_path)
upem = font["head"].unitsPerEm
cmap = font.getBestCmap()
hmtx = font["hmtx"]
advance = hmtx[cmap[ord("0")]][0]
hhea = font["hhea"]
os2 = font["OS/2"]
print(f"Geist Mono subset unitsPerEm={upem}")
print(f"Geist Mono advance={advance} ({advance / upem:.4f} em)")
print(f"Geist Mono hhea ascent={hhea.ascent} descent={hhea.descent} lineGap={hhea.lineGap}")
print(f"Geist Mono OS/2 typo ascent={os2.sTypoAscender} descent={os2.sTypoDescender} lineGap={os2.sTypoLineGap}")
print(f"Geist Mono OS/2 win ascent={os2.usWinAscent} descent={os2.usWinDescent}")

candidates = [
    ("Menlo", "/System/Library/Fonts/Menlo.ttc"),
    ("Menlo", "/System/Library/Fonts/Supplemental/Menlo.ttc"),
    ("Consolas", "/Library/Fonts/Consolas.ttf"),
    ("Consolas", "C:/Windows/Fonts/consola.ttf"),
    ("DejaVu Sans Mono", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"),
    ("DejaVu Sans Mono", "/usr/share/fonts/TTF/DejaVuSansMono.ttf"),
    ("Courier New", "/System/Library/Fonts/Supplemental/Courier New.ttf"),
    ("Courier New", "C:/Windows/Fonts/cour.ttf"),
    ("Liberation Mono", "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf"),
    ("Monaco", "/System/Library/Fonts/Monaco.ttf"),
]

def open_local(path):
    if path.endswith(".ttc"):
        return TTFont(path, fontNumber=0)
    return TTFont(path)

def local_metrics(path):
    local = open_local(path)
    local_upem = local["head"].unitsPerEm
    local_hmtx = local["hmtx"]
    glyph = local.getBestCmap()[ord("0")]
    local_advance = local_hmtx[glyph][0]
    local_hhea = local["hhea"]
    return {
        "advance": local_advance / local_upem,
        "ascent": local_hhea.ascent / local_upem,
        "descent": abs(local_hhea.descent) / local_upem,
        "line_gap": local_hhea.lineGap / local_upem,
    }

target_advance = advance / upem
target_ascent = hhea.ascent / upem
target_descent = abs(hhea.descent) / upem
target_gap = hhea.lineGap / upem

print()
print("Fallback overrides. size-adjust scales the local face so its advance")
print("matches Geist Mono. Overrides are relative to that adjusted em.")
seen = set()
for name, path in candidates:
    if name in seen or not os.path.exists(path):
        continue
    seen.add(name)
    metrics = local_metrics(path)
    size_adjust = target_advance / metrics["advance"]
    print(f"{name} from {path}")
    print(f"  local advance={metrics['advance']:.4f} em ascent={metrics['ascent']:.4f} descent={metrics['descent']:.4f} lineGap={metrics['line_gap']:.4f}")
    print(f"  size-adjust: {size_adjust * 100:.2f}%;")
    print(f"  ascent-override: {target_ascent / size_adjust * 100:.2f}%;")
    print(f"  descent-override: {target_descent / size_adjust * 100:.2f}%;")
    print(f"  line-gap-override: {target_gap / size_adjust * 100:.2f}%;")
if not seen:
    print("No local fallback font found. Compute overrides from Menlo, Consolas, DejaVu Sans Mono, Courier New, Liberation Mono, or Monaco.")
PY
