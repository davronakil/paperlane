#!/bin/bash
# Double-click this file in Finder to install Paperlane.
# macOS opens .command files in Terminal.

cd "$(dirname "$0")" || exit 1

# Clear the download quarantine on this folder so the helper scripts can run.
# The first launch of this file itself may still need right-click → Open.
xattr -dr com.apple.quarantine . >/dev/null 2>&1 || true

chmod +x ./install.sh ./uninstall.sh ./mac/build.sh ./mac/install.sh 2>/dev/null || true

./install.sh
status=$?

printf '\n'
if [ -t 0 ]; then
  read -n 1 -s -r -p "Press any key to close this window."
  printf '\n'
fi
exit "$status"
