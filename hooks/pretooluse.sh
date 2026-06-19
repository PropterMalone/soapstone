#!/usr/bin/env bash
# Soapstone PreToolUse hook — the "thin hook" surface.
# Reads the Claude Code PreToolUse payload on stdin, flattens the tool name + input
# into a text blob, asks the soapstone CLI for relevant gotchas, and prints them so
# they land in context BEFORE the tool runs. Stays silent when nothing matches
# (the match engine returns empty rather than forcing noise). Always exits 0 —
# this hook never blocks a tool call.
set -euo pipefail

input="$(cat)"

# Flatten tool_name + tool_input into one searchable blob (cap to keep it cheap).
blob="$(printf '%s' "$input" \
	| jq -r '[.tool_name, (.tool_input | tostring)] | join(" ")' 2>/dev/null \
	| head -c 4000 || true)"
[ -z "$blob" ] && exit 0

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out=""
if [ -f "$here/../src/cli.ts" ]; then
	out="$(node --import tsx "$here/../src/cli.ts" --text "$blob" 2>/dev/null || true)"
elif command -v soapstone >/dev/null 2>&1; then
	out="$(soapstone lookup --text "$blob" 2>/dev/null || true)"
fi
[ -z "$out" ] && exit 0

printf '🪧 soapstone — relevant gotchas before this action:\n%s\n' "$out"
exit 0
