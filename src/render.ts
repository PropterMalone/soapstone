// pattern: Functional Core
// Render matched soapstones to text for the MCP tool result and the CLI. Pure.

import type { Match } from "./soapstone.js";

export function renderMatches(matches: Match[]): string {
	if (matches.length === 0) {
		return "No soapstones for this context.";
	}
	return matches
		.map((m, i) => {
			const s = m.soapstone;
			const head = `${i + 1}. [${s.tier.join(", ")}] ${s.body}`;
			const src = s.source ? `\n   source: ${s.source}` : "";
			return `${head}${src}\n   (matched: ${m.why.join(", ")})`;
		})
		.join("\n\n");
}
