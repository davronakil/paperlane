#!/bin/bash
# Copies build/Paperlane.app into Applications, replacing any previous copy.
# Prefers /Applications when that folder is writable; otherwise uses
# ~/Applications so a standard (non-admin) account can still install.
set -euo pipefail

cd "$(dirname "$0")/.."
SRC="$PWD/build/Paperlane.app"
LOCATION_FILE="$PWD/build/install-location"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "Paperlane can only be installed on macOS."
  exit 1
fi

[ -d "$SRC" ] || { echo "No build found — run 'npm run app' first."; exit 1; }
[ -x "$SRC/Contents/MacOS/Paperlane" ] || {
  echo "The build is incomplete — run 'npm run app' first."
  exit 1
}

choose_dest() {
  if [ -d /Applications ] && [ -w /Applications ]; then
    DEST="/Applications/Paperlane.app"
    return
  fi
  mkdir -p "$HOME/Applications"
  if [ -w "$HOME/Applications" ]; then
    DEST="$HOME/Applications/Paperlane.app"
    echo "    /Applications is not writable, so Paperlane will go in ~/Applications"
    return
  fi
  echo "Neither /Applications nor ~/Applications is writable."
  exit 1
}

choose_dest

WAS_RUNNING=0
if pgrep -f "Paperlane.app/Contents/MacOS/Paperlane" > /dev/null; then
  WAS_RUNNING=1
  echo "==> Quitting the running copy"
  osascript -e 'quit app "Paperlane"' 2>/dev/null || true
  sleep 1
  pkill -f "Paperlane.app/Contents/MacOS/Paperlane" 2>/dev/null || true
  sleep 1
fi

echo "==> Installing to $DEST"
rm -rf "$DEST"
cp -R "$SRC" "$DEST"
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

# Leave a single copy: drop the other Applications location if we can.
if [ "$DEST" = "/Applications/Paperlane.app" ]; then
  rm -rf "$HOME/Applications/Paperlane.app" 2>/dev/null || true
elif [ -w /Applications ]; then
  rm -rf /Applications/Paperlane.app 2>/dev/null || true
fi

# Tell Launch Services about it now rather than whenever it next notices.
LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
[ -x "$LSREGISTER" ] && "$LSREGISTER" -f "$DEST"

mkdir -p "$(dirname "$LOCATION_FILE")"
printf '%s\n' "$DEST" > "$LOCATION_FILE"

if [ "$WAS_RUNNING" = "1" ]; then
  echo "==> Reopening"
  open -a "$DEST"
  echo "Installed and reopened."
else
  echo "Installed. Open it with:  open -a Paperlane"
fi
