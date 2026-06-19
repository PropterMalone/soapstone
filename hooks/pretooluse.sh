#!/usr/bin/env bash
# Soapstone PreToolUse hook — the "thin hook" surface.
# Reads the Claude Code PreToolUse payload on stdin, flattens the tool name + input
# into a text blob, asks the soapstone CLI for relevant gotchas, and prints them so
# they land in context BEFORE the tool runs. Stays silent on stdout when nothing
# matches (the match engine returns empty rather than forcing noise). Always exits 0 —
# this hook never blocks a tool call.
#
# Set SOAPSTONE_DEBUG=1 for stderr breadcrumbs about which backend resolved.
set -euo pipefail

dbg() { [ -n "${SOAPSTONE_DEBUG:-}" ] && printf 'soapstone-hook: %s\n' "$1" >&2 || true; }

input="$(cat)"

if ! command -v jq >/dev/null 2>&1; then
	dbg "jq missing — cannot flatten payload"
	exit 0
fi

# Flatten tool_name + tool_input into one searchable blob (cap to keep it cheap).
blob="$(printf '%s' "$input" \
	| jq -r '[.tool_name, (.tool_input | tostring)] | join(" ")' 2>/dev/null \
	| head -c 4000 || true)"
[ -z "$blob" ] && exit 0

# Resolve symlinks so the relative dist/src lookups work when the hook is symlinked in.
here="$(cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" && pwd)"
out=""
if [ -f "$here/../dist/cli.js" ]; then
	dbg "using built CLI: $here/../dist/cli.js"
	out="$(node "$here/../dist/cli.js" --text "$blob" 2>/dev/null || true)"
elif [ -f "$here/../src/cli.ts" ]; then
	dbg "using source CLI via tsx: $here/../src/cli.ts"
	out="$(node --import tsx "$here/../src/cli.ts" --text "$blob" 2>/dev/null || true)"
elif command -v soapstone >/dev/null 2>&1; then
	dbg "using soapstone on PATH"
	out="$(soapstone lookup --text "$blob" 2>/dev/null || true)"
else
	dbg "no soapstone backend found"
fi
[ -z "$out" ] && exit 0

printf '🪧 soapstone — relevant gotchas before this action:\n%s\n' "$out"
exit 0
