#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
destination="${1:-$root/artifacts}"
mkdir -p "$destination"
destination="$(cd "$destination" && pwd)"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
release="v0.13.1-hex.7"
payload="$stage/payload"
mkdir -p "$payload/engine"

python_url="https://www.python.org/ftp/python/3.14.2/python-3.14.2-embed-amd64.zip"
fish_url="https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip"
curl -fL --retry 3 "${PYTHON_EMBED_URL:-$python_url}" -o "$stage/python.zip"
curl -fL --retry 3 "${STOCKFISH_URL:-$fish_url}" -o "$stage/stockfish.zip"
(
  cd "$stage"
  shasum -a 256 -c <<'SUMS'
f05e28d161c6b15af64a7cb7f08b4a22b3a6b03eee71baee24ea557b3bdd5798  python.zip
3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7  stockfish.zip
SUMS
)
unzip -q "$stage/python.zip" -d "$payload"
unzip -p "$stage/stockfish.zip" stockfish/stockfish-windows-x86-64-universal.exe > "$payload/engine/stockfish.exe"
unzip -p "$stage/stockfish.zip" stockfish/Copying.txt > "$payload/STOCKFISH-COPYING.txt"
unzip -p "$stage/stockfish.zip" stockfish/AUTHORS > "$payload/STOCKFISH-AUTHORS.txt"
cp LICENSE "$payload/OPEN-CHESS-LICENSE.txt"
for file in launch.pyw native_uci.py chess.ico SOURCES.txt; do
  cp "desktop/windows/$file" "$payload/"
done
env -u VITE_SUPABASE_URL -u VITE_SUPABASE_ANON_KEY VITE_OPEN_CHESS_NATIVE=1 npm run build
mv dist "$payload/web"
cd desktop/windows
makensis -V2 "-DRELEASE=$release" "-DARTIFACT=$destination/Hex-International-Chess-${release}-win-x64.exe" "-DPAYLOAD=$payload" installer.nsi
