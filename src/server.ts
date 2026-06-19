// pattern: Imperative Shell
// The MCP server — the engine of the mechanic. Two tools: look up soapstones relevant
// to what you're about to do, and leave one for the next agent. Matching lives in the
// functional core (match.ts); this wires it to MCP with Zod-validated tool inputs.

import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { match } from "./match.js";
import { renderMatches } from "./render.js";
import type { Soapstone } from "./soapstone.js";
import { leave, loadAll } from "./store.js";

export function createServer(): McpServer {
	const server = new McpServer({ name: "soapstone", version: "0.1.0" });

	server.tool(
		"soapstone_lookup",
		"Look up context-anchored gotcha notes ('soapstones') relevant to what you're about to do on the AT Protocol. Call BEFORE writing records, minting accounts, or publishing lexicons — and when you hit an error — to surface warnings left by agents who already hit the trap. Pass any structured signals you have (NSIDs/method names, error strings, libraries) and/or free text.",
		{
			nsids: z
				.array(z.string())
				.optional()
				.describe("Method or collection NSIDs in play, e.g. com.atproto.repo.putRecord"),
			errors: z
				.array(z.string())
				.optional()
				.describe("Error names/strings you've hit, e.g. RecordNotFound"),
			libs: z.array(z.string()).optional().describe("Libraries in use, e.g. @atproto/api"),
			text: z.string().optional().describe("Free-text description of what you're doing"),
			limit: z.number().int().positive().optional().describe("Max results (default 3)"),
		},
		async ({ nsids, errors, libs, text, limit }) => {
			const matches = match(loadAll(), { nsids, errors, libs, text }, limit ? { limit } : {});
			return { content: [{ type: "text", text: renderMatches(matches) }] };
		},
	);

	server.tool(
		"soapstone_leave",
		"Leave a soapstone: a context-anchored gotcha note for the next agent. Use when you hit (and resolved) a non-obvious trap worth warning others about. Anchor it to the contexts it's relevant to (the NSIDs, errors, libraries, or topics where a future agent would need it).",
		{
			body: z
				.string()
				.describe("The warning — what the trap is and how to avoid it. One or two sentences."),
			tier: z
				.array(z.enum(["protocol", "ref-pds", "appview", "client"]))
				.describe("Trust tier(s): protocol / ref-pds / appview / client"),
			anchors: z
				.array(z.object({ kind: z.enum(["nsid", "error", "lib", "topic"]), value: z.string() }))
				.describe("Contexts this note is relevant to"),
			source: z.string().optional().describe("Canonical source URL, if any"),
		},
		async ({ body, tier, anchors, source }) => {
			const soapstone: Soapstone = {
				id: randomUUID(),
				tier,
				body,
				anchors,
				source,
				createdAt: new Date().toISOString(),
				createdBy: "mcp",
			};
			leave(soapstone);
			return {
				content: [
					{ type: "text", text: `Left soapstone ${soapstone.id} (${anchors.length} anchor(s)).` },
				],
			};
		},
	);

	return server;
}
