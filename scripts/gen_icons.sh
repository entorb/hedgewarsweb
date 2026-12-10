#!/bin/sh
# Generate PWA icons (gitignored public/icons/) from the original logo. Skips if present.
set -e
cd "$(dirname "$0")/.."

src=original/misc/hedgewars.png
out=public/icons
if [ ! -f "$src" ]; then
  echo "Missing $src: put the Hedgewars 1.0.3 source release in original/ (see README)." >&2
  exit 1
fi
[ -f "$out/maskable-512x512.png" ] && exit 0
mkdir -p "$out"
magick "$src" -resize 192x192 "$out/pwa-192x192.png"
magick "$src" "$out/pwa-512x512.png"
magick "$src" -resize 180x180 "$out/apple-touch-icon.png"
magick "$src" -resize 64x64 "$out/favicon.png"
# maskable: logo inside the 80% safe zone on opaque background
magick "$src" -resize 400x400 -background "#13124f" -gravity center -extent 512x512 "$out/maskable-512x512.png"
echo "icons generated in $out"
