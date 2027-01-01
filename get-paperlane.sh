#!/bin/bash
# Download Paperlane and install it. Does not require git.
#
#   curl -fsSL https://raw.githubusercontent.com/davronakil/paperlane/main/get-paperlane.sh -o /tmp/get-paperlane.sh
#   bash /tmp/get-paperlane.sh
#
# Optional:
#   PAPERLANE_REF=main                 branch or tag to download
#   PAPERLANE_ARCHIVE_URL=...          override the source tarball URL
#   PAPERLANE_SRC_DIR=...              where to unpack the source

set -uo pipefail

bold() { printf '\033[1m%s\033[0m\n' "$1"; }
bad()  { printf '  \033[31m✗\033[0m %s\n' "$1"; }
note() { printf '    %s\n' "$1"; }
fail() { printf '\n'; bold "Stopped."; printf '%s\n\n' "$1"; exit 1; }

if [ "$(uname -s)" != "Darwin" ]; then
  bad "Paperlane is a native macOS app"
  fail "Run this installer on a Mac with macOS 13 (Ventura) or newer."
fi

if ! command -v curl >/dev/null 2>&1; then
  bad "curl is missing"
  fail "macOS normally includes curl. Reinstall Command Line Tools, then try again."
fi
if ! command -v tar >/dev/null 2>&1; then
  bad "tar is missing"
  fail "macOS normally includes tar. Reinstall Command Line Tools, then try again."
fi

REF="${PAPERLANE_REF:-main}"
ARCHIVE_URL="${PAPERLANE_ARCHIVE_URL:-https://github.com/davronakil/paperlane/archive/refs/heads/${REF}.tar.gz}"
SRC_ROOT="${PAPERLANE_SRC_DIR:-$HOME/Library/Caches/Paperlane/src}"
WORKDIR=$(mktemp -d -t paperlane-src)
trap 'rm -rf "$WORKDIR"' EXIT

bold "Downloading Paperlane"
note "$ARCHIVE_URL"
if ! curl -fsSL "$ARCHIVE_URL" -o "$WORKDIR/paperlane.tar.gz"; then
  # Tags are served from a different archive path than branches.
  TAG_URL="https://github.com/davronakil/paperlane/archive/refs/tags/${REF}.tar.gz"
  if [ -z "${PAPERLANE_ARCHIVE_URL:-}" ] && curl -fsSL "$TAG_URL" -o "$WORKDIR/paperlane.tar.gz"; then
    ARCHIVE_URL="$TAG_URL"
  else
    bad "Could not download the Paperlane source"
    fail "Check the internet connection and that '$REF' exists, then try again."
  fi
fi

if ! tar -tzf "$WORKDIR/paperlane.tar.gz" >/dev/null 2>&1; then
  bad "The download was not a source archive"
  fail "Try again in a moment."
fi

rm -rf "$SRC_ROOT"
mkdir -p "$SRC_ROOT"
if ! tar -xzf "$WORKDIR/paperlane.tar.gz" -C "$SRC_ROOT" --strip-components=1; then
  bad "Could not unpack the Paperlane source"
  fail "Try again in a moment."
fi

if [ ! -f "$SRC_ROOT/install.sh" ]; then
  bad "The download did not contain install.sh"
  fail "The archive layout may have changed. Clone the repo and run ./install.sh instead."
fi

chmod +x "$SRC_ROOT/install.sh" "$SRC_ROOT/uninstall.sh" \
  "$SRC_ROOT/mac/build.sh" "$SRC_ROOT/mac/install.sh" 2>/dev/null || true

printf '\n'
bold "Installing from $SRC_ROOT"
note "This builds Paperlane on your Mac. It is not a prebuilt download."
printf '\n'

# Keep the source after install so a later update can reuse the folder.
trap - EXIT
rm -rf "$WORKDIR"

exec bash "$SRC_ROOT/install.sh"
