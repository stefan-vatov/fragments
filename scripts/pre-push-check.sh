#!/usr/bin/env bash
# The pre-push run of `pnpm run check` (prek.toml).
#
# `check` builds the plugin. A checkout may be symlinked into a live vault, so a
# root `main.js` build would hot-reload the user's running Obsidian; the bundle
# goes to a throwaway directory instead, as AGENTS.md requires.
set -euo pipefail

root="$(mktemp -d "${TMPDIR:-/tmp}/fragments-check.XXXXXX")"
trap 'rm -rf "$root"' EXIT

FRAGMENTS_BUILD_OUTFILE="$root/build/main.js" pnpm run check
