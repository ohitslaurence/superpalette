#!/bin/sh
# Package the extension into dist/superpalette-<version>.zip (store upload / sharing).
set -eu
cd "$(dirname "$0")/.."

FILES="manifest.json LICENSE background.js hotkeys.js settings.js palette.html palette.css palette.js options.html options.css options.js icons"

for f in background.js hotkeys.js settings.js palette.js options.js; do node --check "$f"; done
VERSION=$(node -p "require('./manifest.json').version")
PKG_VERSION=$(node -p "require('./package.json').version")
[ "$VERSION" = "$PKG_VERSION" ] || { echo "version mismatch: manifest $VERSION, package.json $PKG_VERSION" >&2; exit 1; }

mkdir -p dist
OUT="dist/superpalette-$VERSION.zip"
rm -f "$OUT"
zip -qr -X "$OUT" $FILES -x '*.DS_Store'
echo "Built $OUT ($(du -h "$OUT" | cut -f1 | tr -d ' '))"
