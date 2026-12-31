#!/bin/bash
# Removes Paperlane from Applications. Does not delete this source folder
# or the private Node.js copy used to build it.
set -uo pipefail

bold() { printf '\033[1m%s\033[0m\n' "$1"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
note() { printf '    %s\n' "$1"; }

if [ "$(uname -s)" != "Darwin" ]; then
  bold "Stopped."
  printf 'Uninstall Paperlane on the Mac where it was installed.\n\n'
  exit 1
fi

bold "Removing Paperlane"

if pgrep -f "Paperlane.app/Contents/MacOS/Paperlane" > /dev/null; then
  osascript -e 'quit app "Paperlane"' 2>/dev/null || true
  sleep 1
  pkill -f "Paperlane.app/Contents/MacOS/Paperlane" 2>/dev/null || true
  sleep 1
fi

LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
removed=0

for dest in "/Applications/Paperlane.app" "$HOME/Applications/Paperlane.app"; do
  if [ -d "$dest" ]; then
    [ -x "$LSREGISTER" ] && "$LSREGISTER" -u "$dest" >/dev/null 2>&1 || true
    rm -rf "$dest"
    ok "Removed $dest"
    removed=1
  fi
done

if [ "$removed" = "0" ]; then
  note "Paperlane was not in /Applications or ~/Applications."
else
  printf '\n'
  bold "Done"
  note "Paperlane is off this Mac. Your PDFs were not touched."
fi
printf '\n'
