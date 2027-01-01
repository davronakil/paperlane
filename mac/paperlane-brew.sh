#!/bin/bash
# Launcher installed by the Homebrew formula as `paperlane`.
# Homebrew's install sandbox cannot write to Applications, so the first run
# of this command links the built app into Applications, registers it, and
# opens it. Later runs just open that copy.
#
#   paperlane              link if needed, then open
#   paperlane --install    link and register, do not open
#   paperlane --uninstall  remove only a symlink this launcher created
#   paperlane file.pdf     open that PDF in Paperlane

set -euo pipefail

APP_SRC="@PAPERLANE_APP@"
LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister

if [ ! -d "$APP_SRC" ] || [ ! -x "$APP_SRC/Contents/MacOS/Paperlane" ]; then
  echo "Paperlane is not installed at $APP_SRC" >&2
  echo "Reinstall with: brew reinstall davronakil/paperlane/paperlane" >&2
  exit 1
fi

is_our_link() {
  local dest="$1"
  [ -L "$dest" ] || return 1
  local target
  target=$(readlink "$dest")
  [ "$target" = "$APP_SRC" ]
}

is_real_app() {
  local dest="$1"
  [ -d "$dest" ] && [ ! -L "$dest" ]
}

choose_link_dest() {
  if is_our_link "/Applications/Paperlane.app"; then
    DEST="/Applications/Paperlane.app"
    return
  fi
  if is_our_link "$HOME/Applications/Paperlane.app"; then
    DEST="$HOME/Applications/Paperlane.app"
    return
  fi
  # Leave a copy that was installed some other way (./install.sh) alone.
  if is_real_app "/Applications/Paperlane.app" || is_real_app "$HOME/Applications/Paperlane.app"; then
    DEST=""
    return
  fi
  if [ -d /Applications ] && [ -w /Applications ]; then
    DEST="/Applications/Paperlane.app"
    return
  fi
  mkdir -p "$HOME/Applications"
  DEST="$HOME/Applications/Paperlane.app"
}

register() {
  local dest="$1"
  [ -n "$dest" ] || return 0
  [ -x "$LSREGISTER" ] && "$LSREGISTER" -f "$dest" >/dev/null 2>&1 || true
}

link_app() {
  choose_link_dest
  if [ -z "${DEST}" ]; then
    return 0
  fi
  mkdir -p "$(dirname "$DEST")"
  ln -sfn "$APP_SRC" "$DEST"
  register "$DEST"
}

uninstall_link() {
  local dest
  for dest in "/Applications/Paperlane.app" "$HOME/Applications/Paperlane.app"; do
    if is_our_link "$dest"; then
      [ -x "$LSREGISTER" ] && "$LSREGISTER" -u "$dest" >/dev/null 2>&1 || true
      rm -f "$dest"
      echo "Removed $dest"
    fi
  done
}

launch_target() {
  if is_our_link "/Applications/Paperlane.app"; then
    printf '%s\n' "/Applications/Paperlane.app"
  elif is_our_link "$HOME/Applications/Paperlane.app"; then
    printf '%s\n' "$HOME/Applications/Paperlane.app"
  else
    printf '%s\n' "$APP_SRC"
  fi
}

case "${1:-}" in
  --uninstall)
    uninstall_link
    exit 0
    ;;
  --install)
    link_app
    if [ -n "${DEST:-}" ]; then
      echo "Paperlane is at $DEST"
    else
      echo "Paperlane is already in Applications. Launch the Homebrew build with: paperlane"
    fi
    exit 0
    ;;
esac

link_app
TARGET=$(launch_target)
if [ "$#" -gt 0 ]; then
  exec open -a "$TARGET" "$@"
fi
exec open -a "$TARGET"
