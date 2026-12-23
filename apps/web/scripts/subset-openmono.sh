#!/usr/bin/env bash
# Rebuild the OpenMono webfonts used by the Plutus UI.
# Downloads the pinned release, subsets four upright weights to Latin plus
# the currency and UI symbols the app actually paints, and prints the
# fallback metrics that belong in src/styles/index.css.
set -euo pipefail

VERSION="1.002"
ZIP_URL="https://github.com/anomalyco/openmono/releases/download/v${VERSION}/OpenMonoAll.zip"
# Plan range plus U+2248 (≈) and U+232B (⌫), both painted by the UI.
UNICODES="U+0000-024F,U+2000-206F,U+20A0-20CF,U+2190-21FF,U+2212,U+2248,U+2260-2265,U+232B"
FEATURES="kern,calt,liga,cv01,cv02,cv03,cv04"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src/assets/fonts"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/openmono-subset.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

need() {
	command -v "$1" >/dev/null 2>&1 || {
		echo "subset-openmono: missing $1" >&2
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
echo "Downloading OpenMono ${VERSION}"
curl -fsSL -o "$WORK/OpenMonoAll.zip" "$ZIP_URL"
unzip -q "$WORK/OpenMonoAll.zip" -d "$WORK/src"

ttf_dir="$WORK/src/OpenMono-${VERSION}/ttf"
ofl="$WORK/src/OpenMono-${VERSION}/OFL.txt"
if [[ ! -d "$ttf_dir" || ! -f "$ofl" ]]; then
	echo "subset-openmono: unexpected zip layout" >&2
	find "$WORK/src" -maxdepth 3 -type d >&2
	exit 1
fi

subset_one() {
	local weight="$1"
	local name="$2"
	local src="$ttf_dir/OpenMono-${name}.ttf"
	local dest="$OUT/OpenMono-${weight}.woff2"
	if [[ ! -f "$src" ]]; then
		echo "subset-openmono: missing $src" >&2
		exit 1
	fi
	pyftsubset "$src" \
		--unicodes="$UNICODES" \
		--layout-features="$FEATURES" \
		--flavor=woff2 \
		--no-hinting \
		--desubroutinize \
		--output-file="$dest"
	echo "wrote $dest ($(wc -c < "$dest") bytes)"
}

subset_one 400 Regular
subset_one 500 Medium
subset_one 600 SemiBold
subset_one 700 Bold
cp "$ofl" "$OUT/OFL.txt"

metrics_python - "$OUT/OpenMono-400.woff2" <<'PY'
import os
import sys
from fontTools.ttLib import TTFont

subset_path = sys.argv[1]
font = TTFont(subset_path)
upem = font["head"].unitsPerEm
hmtx = font["hmtx"]
advance = hmtx["zero"][0] if "zero" in hmtx.metrics else hmtx["space"][0]
hhea = font["hhea"]
os2 = font["OS/2"]
ascent = hhea.ascent
descent = hhea.descent
line_gap = hhea.lineGap
print(f"OpenMono subset unitsPerEm={upem}")
print(f"OpenMono advance={advance} ({advance / upem:.4f} em)")
print(f"OpenMono hhea ascent={ascent} descent={descent} lineGap={line_gap}")
print(f"OpenMono OS/2 typo ascent={os2.sTypoAscender} descent={os2.sTypoDescender} lineGap={os2.sTypoLineGap}")
print(f"OpenMono OS/2 win ascent={os2.usWinAscent} descent={os2.usWinDescent}")

candidates = [
    ("Menlo", "/System/Library/Fonts/Menlo.ttc"),
    ("Menlo", "/System/Library/Fonts/Supplemental/Menlo.ttc"),
    ("Consolas", "/Library/Fonts/Consolas.ttf"),
    ("Consolas", "C:/Windows/Fonts/consola.ttf"),
    ("DejaVu Sans Mono", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"),
    ("DejaVu Sans Mono", "/usr/share/fonts/TTF/DejaVuSansMono.ttf"),
    ("Courier New", "/System/Library/Fonts/Supplemental/Courier New.ttf"),
    ("Courier New", "C:/Windows/Fonts/cour.ttf"),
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
    glyph = "zero" if "zero" in local_hmtx.metrics else "space"
    local_advance = local_hmtx[glyph][0]
    local_hhea = local["hhea"]
    return {
        "upem": local_upem,
        "advance": local_advance / local_upem,
        "ascent": local_hhea.ascent / local_upem,
        "descent": abs(local_hhea.descent) / local_upem,
        "line_gap": local_hhea.lineGap / local_upem,
    }

target_advance = advance / upem
target_ascent = ascent / upem
target_descent = abs(descent) / upem
target_gap = line_gap / upem

print()
print("Fallback overrides. size-adjust scales the local face so its advance")
print("matches OpenMono. Overrides are relative to that adjusted em.")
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
    print("No local fallback font found. Compute overrides from Menlo, Consolas, DejaVu Sans Mono, Courier New, or Monaco.")
PY
