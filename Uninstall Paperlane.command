#!/bin/bash
# Double-click this file in Finder to remove Paperlane.

cd "$(dirname "$0")" || exit 1
xattr -dr com.apple.quarantine . >/dev/null 2>&1 || true
chmod +x ./uninstall.sh 2>/dev/null || true

./uninstall.sh
status=$?

printf '\n'
if [ -t 0 ]; then
  read -n 1 -s -r -p "Press any key to close this window."
  printf '\n'
fi
exit "$status"
