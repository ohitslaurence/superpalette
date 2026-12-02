#!/bin/sh
# Package the extension into dist/superpalette-<version>.zip (store upload / sharing).
set -eu
cd "$(dirname "$0")/.."

FILES="manifest.json background.js hotkeys.js palette.html palette.css palette.js icons"

for f in background.js hotkeys.js palette.js; do node --check "$f"; done
VERSION=$(node -p "require('./manifest.json').version")

mkdir -p dist
OUT="dist/superpalette-$VERSION.zip"
rm -f "$OUT"
zip -qr -X "$OUT" $FILES -x '*.DS_Store'
echo "Built $OUT ($(du -h "$OUT" | cut -f1 | tr -d ' '))"
