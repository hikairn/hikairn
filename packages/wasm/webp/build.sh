#!/bin/bash
# Compiles the decoder of Google with what reads heights. To run in the image of Emscripten: see `webp.yml`.
set -euo pipefail
VERSION=1.6.0
SUM=e4ab7009bf0629fd11982d4c2aa83964cf244cffba7347ecd39019a9e38c4564

folder=$(realpath "$(dirname "$0")")
cd "$(mktemp --directory)"
curl --fail --silent --show-error --location --retry 3 --output webp.tar.gz "https://storage.googleapis.com/downloads.webmproject.org/releases/webp/libwebp-$VERSION.tar.gz"
sha256sum --check <<< "$SUM  webp.tar.gz"
tar --extract --file=webp.tar.gz --strip-components=1

# Only what reads pictures. The files for processors of another kind leave themselves empty.
sources=$(ls src/dec/*.c src/dsp/*.c src/utils/*.c | grep --invert-match --extended-regexp 'enc|cost|ssim')
mkdir --parents "$folder/../dist"
# shellcheck disable=SC2086
emcc -O3 -DNDEBUG -msimd128 -msse4.1 -fno-strict-aliasing -ffinite-math-only -I. -Isrc "$folder/heights.c" $sources \
  --no-entry -sSTANDALONE_WASM -sALLOW_MEMORY_GROWTH -sEXPORTED_FUNCTIONS=_malloc,_free -o "$folder/../dist/webp.wasm"
