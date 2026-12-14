#!/bin/sh
# Local-dev only: download the British Islands dump once, import, then serve.
# Later starts reuse photon_data and skip the download.
set -eu
set -o pipefail

DATA=/photon
DUMP="$DATA/photon-dump-british-islands-1.0-latest.jsonl.zst"
URL=https://download1.graphhopper.com/public/europe/british-islands/photon-dump-british-islands-1.0-latest.jsonl.zst
MARKER="$DATA/.imported"
JAR=/opt/photon.jar

mkdir -p "$DATA"
cd "$DATA"

if [ ! -f "$MARKER" ] || [ ! -d "$DATA/photon_data" ]; then
  if [ -f "$DUMP" ] && ! zstd -t "$DUMP" >/dev/null 2>&1; then
    echo "photon: dump failed checksum, downloading again"
    rm -f "$DUMP"
  fi
  if [ ! -s "$DUMP" ]; then
    echo "photon: downloading British Islands dump (~1.0 GB)"
    curl -fL --retry 5 --retry-delay 5 -o "$DUMP.part" "$URL"
    zstd -t "$DUMP.part"
    mv "$DUMP.part" "$DUMP"
  else
    echo "photon: reusing downloaded dump"
  fi
  echo "photon: importing dump"
  rm -rf "$DATA/photon_data"
  zstd --stdout -d "$DUMP" | java -Xmx3G -jar "$JAR" import -data-dir "$DATA" -import-file -
  test -d "$DATA/photon_data"
  touch "$MARKER"
  echo "photon: import finished"
else
  echo "photon: reusing existing index"
fi

exec java -Xmx2G -jar "$JAR" serve -data-dir "$DATA" -listen-ip 0.0.0.0 -listen-port 2322
