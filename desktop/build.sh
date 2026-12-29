#!/usr/bin/env bash
# Builds the Windows setup file on Linux, macOS or Windows (Git Bash).
# Needs: node 22+, NSIS (makensis), and a Windows .ico made from app/img/icon.png.
set -euo pipefail
cd "$(dirname "$0")"
V=$(node -p "require('./package.json').version")
[ -d node_modules/@electron/packager ] || npm install --ignore-scripts --no-audit --no-fund
rm -rf stage dist && mkdir -p stage dist
cp -r main.js preload.js ../app stage/
node -e "const p=require('./package.json');delete p.devDependencies;delete p.scripts;require('fs').writeFileSync('stage/package.json',JSON.stringify(p,null,2))"
node pack.mjs
SRC="$(pwd)/dist/Pearl ERP One Traders-win32-x64"
find "$SRC/locales" -name '*.pak' ! -name 'en-US.pak' ! -name 'en-GB.pak' ! -name 'hi.pak' -delete
rm -f "$SRC/dxcompiler.dll" "$SRC/dxil.dll" # only for 3D graphics in web pages, which the app does not use
cp ../LICENSE "$SRC/LICENSE-Pearl-ERP-One-Traders.txt"
mkdir -p ../release
makensis -V2 -DVERSION="$V" -DSRC="$SRC" -DICON="$(pwd)/icon.ico" -DOUT="$(cd ../release && pwd)/Pearl-ERP-One-Traders-Setup-$V.exe" installer.nsi
ls -lh ../release
