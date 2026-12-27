#!/bin/bash
# Build-WebPDecoder.sh
#
# Builds the WebP decoder the site reads gallery pictures with (#9101):
# jSquash's decoder, built the way jSquash builds it, on libwebp 1.6.0.
#
#     bash scripts/dev/Build-WebPDecoder.sh <emsdk folder> <inputs folder> <out folder>
#
# WHY IT IS BUILT HERE. The decoder in jSquash's npm package (@jsquash/webp
# 1.5.0, the newest) is libwebp 1.1.0, older than the fix for CVE-2023-4863
# in libwebp's lossless decoder (1.3.2), so the site could not open a
# lossless WebP or one with see-through parts, and those pictures went on the
# gallery at full size. This builds the same decoder on libwebp 1.6.0.
#
# WHAT IT TAKES. The inputs folder holds three files, each held to its
# sha256 below, so the decoder is the same whoever builds it (two builds, in
# different folders, gave the same bytes, measured 14 December):
#   - libwebp-1.6.0.tar.gz, Google's release, from
#     https://storage.googleapis.com/downloads.webmproject.org/releases/webp/libwebp-1.6.0.tar.gz
#   - webp_dec.cpp, jSquash's packages/webp/codec/dec/webp_dec.cpp at
#     commit da47a2be (the decoder's three functions over libwebp);
#   - pre.js, jSquash's packages/webp/codec/pre.js at that commit (the same
#     file the npm package was built with).
# The emsdk folder is Emscripten's SDK at 4.0.21, installed and activated:
#     git clone --depth 1 --branch 4.0.21 https://github.com/emscripten-core/emsdk.git
#     ./emsdk install 4.0.21 && ./emsdk activate 4.0.21
#
# WHAT IT RUNS. jSquash's own steps (its tools/cpp.Dockerfile and
# packages/webp/codec/Makefile at that commit), for the decoder only:
# libwebp's CMake build with its tools left out, then webp_dec.cpp compiled
# and linked against libwebp.a. One flag of jSquash's is left out:
# TEXTDECODER=0, which Emscripten 4 refuses (the decoder has no text to
# decode). It writes webp_dec.js and webp_dec.wasm to the out folder and
# says their sha256; scripts/dev/Build-PictureCodecs.js takes them from
# there and holds them to those sha256.
#
# Linux, or a Linux cloud session: the inputs folder is downloaded data, and
# this only reads it (tar unpacks libwebp into a new scratch folder).
set -euo pipefail

if [ $# -ne 3 ]; then
  echo "Name the emsdk folder, the folder holding the three inputs, and the out folder (see the top of this script)." >&2
  exit 2
fi
emsdk=$(cd "$1" && pwd)
from=$(cd "$2" && pwd)
mkdir -p "$3"
out=$(cd "$3" && pwd)

held() {
  local got
  got=$(sha256sum "$from/$1" | cut -d' ' -f1)
  if [ "$got" != "$2" ]; then
    echo "$from/$1 is not the file this builds from (its sha256 is $got, not $2)" >&2
    exit 1
  fi
}
held libwebp-1.6.0.tar.gz e4ab7009bf0629fd11982d4c2aa83964cf244cffba7347ecd39019a9e38c4564
held webp_dec.cpp f00636614a3094172589e17665d0df297592579ecd5712674b3828385a349286
held pre.js b4d7da800804a2390eefa7805bb5f4e20cf349681334eb9a1715d2c58a1822b2

# shellcheck disable=SC1091
source "$emsdk/emsdk_env.sh" >/dev/null 2>&1
if ! emcc --version | head -1 | grep -q ' 4\.0\.21 '; then
  echo "the emsdk at $emsdk is not Emscripten 4.0.21: $(emcc --version | head -1)" >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/libwebp" "$work/dec"
tar -xzf "$from/libwebp-1.6.0.tar.gz" --strip-components 1 -C "$work/libwebp"
cp "$from/webp_dec.cpp" "$work/dec/webp_dec.cpp"
cp "$from/pre.js" "$work/pre.js"

# jSquash's flags (tools/cpp.Dockerfile), less TEXTDECODER=0.
export CFLAGS="-O3 -flto"
export CXXFLAGS="$CFLAGS -std=c++17"
export LDFLAGS="$CFLAGS -s PTHREAD_POOL_SIZE=navigator.hardwareConcurrency -s FILESYSTEM=0 -s ALLOW_MEMORY_GROWTH=1"

cd "$work"
emcmake cmake \
  -DCMAKE_DISABLE_FIND_PACKAGE_Threads=1 \
  -DWEBP_BUILD_ANIM_UTILS=0 \
  -DWEBP_BUILD_CWEBP=0 \
  -DWEBP_BUILD_DWEBP=0 \
  -DWEBP_BUILD_GIF2WEBP=0 \
  -DWEBP_BUILD_IMG2WEBP=0 \
  -DWEBP_BUILD_VWEBP=0 \
  -DWEBP_BUILD_WEBPINFO=0 \
  -DWEBP_BUILD_WEBPMUX=0 \
  -DWEBP_BUILD_EXTRAS=0 \
  -B libwebp/build/baseline \
  libwebp >/dev/null
emmake make -C libwebp/build/baseline -j4 >/dev/null
# shellcheck disable=SC2086
em++ -c $CXXFLAGS -I libwebp -o dec/webp_dec.o dec/webp_dec.cpp
# shellcheck disable=SC2086
emcc $LDFLAGS --pre-js pre.js --bind -s ENVIRONMENT=web,worker -s EXPORT_ES6=1 \
  -s DYNAMIC_EXECUTION=0 -s MODULARIZE=1 -o dec/webp_dec.js dec/webp_dec.o libwebp/build/baseline/libwebp.a

cp dec/webp_dec.js dec/webp_dec.wasm "$out/"
cd "$out"
sha256sum webp_dec.js webp_dec.wasm
