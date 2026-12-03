#!/bin/sh
# The extension's icons: a cream chat bubble with a dark outline and a few log lines (name in purple, words in ink),
# with the site's sparkle, on Twitch purple. Drawn big and scaled down; 16 px has its own simpler drawing so its
# lines land on whole pixels. Needs ImageMagick 7. Run from anywhere: sh extension/icons/make-icons.sh
set -eu
cd "$(dirname "$0")"

PURPLE='#9146ff'
CREAM='#faf9f5'
INK='#141413'

BIG="
fill '$PURPLE' roundrectangle 0,0 511,511 112,112
fill '$CREAM' stroke '$INK' stroke-width 18 stroke-linejoin round
path 'M120 140 H340 Q388 140 388 188 V316 Q388 364 340 364 H224 L136 432 L152 364 H120 Q72 364 72 316 V188 Q72 140 120 140 Z'
fill none stroke-width 24 stroke-linecap round
stroke '$PURPLE' line 124,206 172,206 line 124,252 156,252 line 124,298 188,298
stroke '$INK' line 208,206 336,206 line 192,252 300,252 line 224,298 284,298
stroke none fill '$CREAM'
path 'M436 40 Q436 84 480 84 Q436 84 436 128 Q436 84 392 84 Q436 84 436 40 Z'
"

SMALL="
fill '$PURPLE' roundrectangle 0,0 63,63 14,14
fill '$CREAM' path 'M14 12 H50 Q56 12 56 18 V38 Q56 44 50 44 H28 L16 54 L20 44 H14 Q8 44 8 38 V18 Q8 12 14 12 Z'
fill none stroke '$PURPLE' stroke-width 4 line 16,22 48,22 line 16,34 40,34
"

magick -size 512x512 xc:none -draw "$BIG" -resize 128x128 PNG32:icon-128.png
magick -size 512x512 xc:none -draw "$BIG" -resize 48x48 PNG32:icon-48.png
magick -size 64x64 xc:none -draw "$SMALL" -filter box -resize 16x16 PNG32:icon-16.png
