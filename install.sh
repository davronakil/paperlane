#!/bin/bash
# Builds Paperlane and puts it in your Applications folder.
#
#   ./install.sh
#   Double-click "Install Paperlane.command" in Finder
#
# Checks what it needs first. If Node.js is missing, a private copy is
# downloaded for the build only — it is not installed system-wide.

set -uo pipefail
cd "$(dirname "$0")"
ROOT="$PWD"

bold() { printf '\033[1m%s\033[0m\n' "$1"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
bad()  { printf '  \033[31m✗\033[0m %s\n' "$1"; }
note() { printf '    %s\n' "$1"; }

fail() { printf '\n'; bold "Stopped."; printf '%s\n\n' "$1"; exit 1; }

# Finder-launched Terminal windows start with a short PATH, so Homebrew and
# the official Node installer would otherwise be invisible.
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"

# Pinned so a given Paperlane checkout always builds with the same Node.
# Update this (and re-test) when bumping the toolchain.
NODE_BOOTSTRAP_VERSION="24.24.0"
NODE_MIN_MAJOR=22
NODE_MIN_MINOR=12

bold "Checking what's needed"

# ---- this has to be a Mac -------------------------------------------------
if [ "$(uname -s)" != "Darwin" ]; then
  bad "This installer builds a native macOS app"
  fail "Run it on a Mac with macOS 13 (Ventura) or newer."
fi

# ---- macOS version --------------------------------------------------------
if ! command -v sw_vers >/dev/null 2>&1; then
  bad "Could not read the macOS version"
  fail "Paperlane needs macOS 13 (Ventura) or newer."
fi
MACOS_VERSION=$(sw_vers -productVersion)
MAJOR=$(printf '%s' "$MACOS_VERSION" | cut -d. -f1)
if [ "$MAJOR" -lt 13 ]; then
  bad "macOS $MACOS_VERSION — Paperlane needs macOS 13 (Ventura) or newer"
  fail "Please update macOS first."
fi
ok "macOS $MACOS_VERSION"

# ---- Swift compiler (Command Line Tools is enough; full Xcode not needed) ---
# Ask swiftc directly: on a Mac with no tools this fails one way, and on one
# with a freshly installed Xcode whose licence is unsigned it fails another.
SWIFT_OUT=$(swiftc --version 2>&1)
SWIFT_RC=$?

if printf '%s' "$SWIFT_OUT" | grep -qi "license"; then
  bad "Xcode's licence has not been accepted yet"
  note "Run this (it will ask for your Mac password), then run the installer again:"
  note ""
  note "    sudo xcodebuild -license accept"
  fail "macOS will not compile anything until that is agreed to."
fi

if [ $SWIFT_RC -ne 0 ] || ! printf '%s' "$SWIFT_OUT" | grep -qi "swift version"; then
  bad "Apple's command line developer tools are not installed"
  note "A window should appear asking you to install them. Click Install,"
  note "wait for it to finish, then run the installer again."
  note ""
  note "If no window appears, run this yourself:"
  note ""
  note "    xcode-select --install"
  note ""
  note "It is a one-time download of about 1.5 GB. The full Xcode app, which"
  note "is far larger, is not needed."
  xcode-select --install >/dev/null 2>&1 || true
  fail "Paperlane's window and menus are a small native app that has to be compiled."
fi
ok "Swift compiler ($(printf '%s' "$SWIFT_OUT" | head -1 | sed 's/.*Apple //'))"

for tool in iconutil codesign; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    bad "$tool is missing"
    note "It ships with Apple's command line developer tools."
    note "Run:  xcode-select --install"
    fail "Then run the installer again."
  fi
done
ok "App packaging tools"

# ---- Node.js --------------------------------------------------------------
node_is_new_enough() {
  command -v node >/dev/null 2>&1 || return 1
  local major minor
  major=$(node -v | sed 's/v\([0-9]*\).*/\1/')
  minor=$(node -v | sed 's/v[0-9]*\.\([0-9]*\).*/\1/')
  [ "$major" -gt "$NODE_MIN_MAJOR" ] && return 0
  [ "$major" -eq "$NODE_MIN_MAJOR" ] && [ "$minor" -ge "$NODE_MIN_MINOR" ] && return 0
  return 1
}

bootstrap_node() {
  local arch tarball url cache extract_dir expected actual
  case "$(uname -m)" in
    arm64)  arch="arm64" ;;
    x86_64) arch="x64" ;;
    *)
      bad "This Mac's processor ($(uname -m)) is not supported"
      fail "Paperlane builds on Apple silicon and Intel Macs."
      ;;
  esac

  tarball="node-v${NODE_BOOTSTRAP_VERSION}-darwin-${arch}.tar.gz"
  url="https://nodejs.org/dist/v${NODE_BOOTSTRAP_VERSION}/${tarball}"
  cache="$HOME/Library/Caches/Paperlane"
  extract_dir="$cache/node-v${NODE_BOOTSTRAP_VERSION}-darwin-${arch}"

  if [ -x "$extract_dir/bin/node" ] && [ -x "$extract_dir/bin/npm" ]; then
    export PATH="$extract_dir/bin:$PATH"
    return 0
  fi

  if ! command -v curl >/dev/null 2>&1; then
    bad "curl is missing, so Node.js cannot be downloaded"
    fail "Install Node.js LTS from https://nodejs.org and run the installer again."
  fi

  note "Node.js is not installed (or is too old). Downloading a private copy"
  note "used only to build Paperlane — it will not change the rest of your Mac."
  mkdir -p "$cache"

  if ! curl -fsSL "$url" -o "$cache/$tarball"; then
    bad "Could not download Node.js"
    note "Check your internet connection, or install the LTS version from"
    note "https://nodejs.org, then run the installer again."
    fail "The interface is built with Node.js."
  fi

  if ! curl -fsSL "https://nodejs.org/dist/v${NODE_BOOTSTRAP_VERSION}/SHASUMS256.txt" \
      -o "$cache/SHASUMS256.txt"; then
    bad "Could not download the Node.js checksum list"
    rm -f "$cache/$tarball"
    fail "Refusing to use an unverified download. Try again in a moment."
  fi

  expected=$(awk -v f="$tarball" '$2 == f { print $1 }' "$cache/SHASUMS256.txt")
  if [ -z "$expected" ]; then
    bad "The Node.js checksum list did not mention $tarball"
    rm -f "$cache/$tarball"
    fail "Refusing to use an unverified download."
  fi

  if command -v shasum >/dev/null 2>&1; then
    actual=$(shasum -a 256 "$cache/$tarball" | awk '{ print $1 }')
  else
    actual=$(sha256sum "$cache/$tarball" | awk '{ print $1 }')
  fi
  if [ "$actual" != "$expected" ]; then
    bad "The Node.js download did not match its published checksum"
    rm -f "$cache/$tarball"
    fail "Refusing to use a corrupted or tampered download."
  fi

  rm -rf "$extract_dir"
  if ! tar -xzf "$cache/$tarball" -C "$cache"; then
    bad "Could not unpack Node.js"
    fail "Then run the installer again."
  fi
  rm -f "$cache/$tarball" "$cache/SHASUMS256.txt"

  if [ ! -x "$extract_dir/bin/node" ] || [ ! -x "$extract_dir/bin/npm" ]; then
    bad "The Node.js download unpacked, but node or npm is missing"
    fail "Install Node.js LTS from https://nodejs.org and run the installer again."
  fi

  export PATH="$extract_dir/bin:$PATH"
}

if node_is_new_enough; then
  ok "Node.js $(node -v)"
else
  if command -v node >/dev/null 2>&1; then
    note "Node $(node -v) is older than 22.12, which this build needs."
  fi
  bootstrap_node
  if ! node_is_new_enough; then
    bad "Node.js is still not available after the download"
    fail "Install the LTS version from https://nodejs.org and run the installer again."
  fi
  ok "Node.js $(node -v) (private copy for this build)"
fi

if ! command -v npm >/dev/null 2>&1; then
  bad "npm is missing even though Node.js is present"
  fail "Reinstall Node.js LTS from https://nodejs.org and run the installer again."
fi
ok "npm $(npm -v)"

# ---- build ----------------------------------------------------------------
LOG=$(mktemp -t paperlane-install)
trap 'rm -f "$LOG"' EXIT

# Build steps are chatty and some of the noise looks alarming without being a
# problem, so keep it in a log and only show it if something actually breaks.
step() {
  local label="$1"; shift
  printf '  %s… ' "$label"
  if "$@" >"$LOG" 2>&1; then
    printf '\033[32mdone\033[0m\n'
  else
    printf '\033[31mfailed\033[0m\n\n'
    cat "$LOG"
    fail "$label failed. The output above says why."
  fi
}

printf '\n'
bold "Building Paperlane"
if [ -f package-lock.json ]; then
  step "Fetching dependencies" npm ci
else
  step "Fetching dependencies" npm install
fi
step "Building the interface and the app" bash mac/build.sh
step "Installing to your Applications folder" bash mac/install.sh

DEST=""
if [ -f "$ROOT/build/install-location" ]; then
  DEST=$(cat "$ROOT/build/install-location")
fi
if [ -z "$DEST" ] || [ ! -d "$DEST" ]; then
  if [ -d /Applications/Paperlane.app ]; then
    DEST="/Applications/Paperlane.app"
  elif [ -d "$HOME/Applications/Paperlane.app" ]; then
    DEST="$HOME/Applications/Paperlane.app"
  fi
fi

printf '\n'
bold "Done"
if [ -n "$DEST" ]; then
  note "Paperlane is at $DEST"
else
  note "Paperlane is in your Applications folder"
fi
note "It shows up in Spotlight and under 'Open With' for any PDF."
note "Opening it now."
printf '\n'
if [ -n "$DEST" ]; then
  open -a "$DEST" 2>/dev/null || true
fi
