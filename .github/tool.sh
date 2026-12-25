#!/usr/bin/env bash
# Gets a tool from the people who make it, and stops if it is not the file that we know.
#   tool.sh <address of the archive> <its sha256>
set -euo pipefail

place=$(mktemp -d)
curl -sSfL --retry 3 -o "$place/archive" "$1"
echo "$2  $place/archive" | sha256sum --check
tar xzf "$place/archive" -C "$place"
find "$place" -type f -name 'cargo-*' -exec install -m 755 {} "$HOME/.cargo/bin/" \;
