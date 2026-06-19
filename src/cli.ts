// pattern: Imperative Shell
// Thin CLI the Claude Code hook calls: `soapstone lookup --nsid X --error Y [--json]`.
// Same core as the MCP server, shaped for shell use. Prints nothing actionable when
// there's no match (the hook stays quiet rather than injecting noise).

import { parseArgs } from "node:util";
import { match } from "./match.js";
import { renderMatches } from "./render.js";
import { loadAll } from "./store.js";

const { values } = parseArgs({
	allowPositionals: true, // tolerate a leading "lookup" subcommand
	options: {
		nsid: { type: "string", multiple: true },
		error: { type: "string", multiple: true },
		lib: { type: "string", multiple: true },
		text: { type: "string" },
		limit: { type: "string" },
		json: { type: "boolean" },
	},
});

const matches = match(
	loadAll(),
	{ nsids: values.nsid, errors: values.error, libs: values.lib, text: values.text },
	values.limit ? { limit: Number(values.limit) } : {},
);

if (values.json) {
	process.stdout.write(`${JSON.stringify(matches, null, 2)}\n`);
} else if (matches.length > 0) {
	process.stdout.write(`${renderMatches(matches)}\n`);
}
