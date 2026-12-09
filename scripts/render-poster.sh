#!/usr/bin/env bash
# Renders scripts/poster.html and scripts/poster-dark.html to docs/media/poster{,-dark}.png (1920x1080) with headless Chrome.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
chrome="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
"$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1920,1080 --virtual-time-budget=6000 \
  --screenshot="$root/docs/media/poster.png" "file://$root/scripts/poster.html"
"$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1920,1080 --virtual-time-budget=6000 \
  --screenshot="$root/docs/media/poster-dark.png" "file://$root/scripts/poster-dark.html"
# Link-preview card: 1200x630 layout, rendered at 2x for sharp text.
"$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
  --window-size=1200,630 --virtual-time-budget=6000 \
  --screenshot="$root/docs/media/og.png" "file://$root/scripts/og.html"
