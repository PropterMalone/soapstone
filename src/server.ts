// pattern: Imperative Shell
// The MCP server — the engine of the mechanic. Three tools: look up soapstones relevant
// to what you're about to do, leave one for the next agent, and retract one you left.
// Matching lives in the functional core (match.ts); this wires it to MCP with
// Zod-validated, capped tool inputs.

import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { match } from "./match.js";
import { renderMatches } from "./render.js";
import type { Soapstone } from "./soapstone.js";
import { deleteById, leave, loadAll, seedSoapstones } from "./store.js";

type TextResult = { content: { type: "text"; text: string }[] };

function text(s: string): TextResult {
	return { content: [{ type: "text", text: s }] };
}

interface LeaveInput {
	body: string;
	tier: Soapstone["tier"];
	anchors: Soapstone["anchors"];
	source?: string;
}

// Build the soapstone and persist it; surface a structured error result instead of
// throwing out of the tool (a thrown error is a worse agent experience than a message).
export function buildLeaveResult(
	input: LeaveInput,
	deps: { leave: typeof leave; now: () => string; id: () => string } = {
		leave,
		now: () => new Date().toISOString(),
		id: randomUUID,
	},
): TextResult {
	const soapstone: Soapstone = {
		id: deps.id(),
		tier: input.tier,
		body: input.body,
		anchors: input.anchors,
		source: input.source,
		createdAt: deps.now(),
		createdBy: "mcp",
	};
	try {
		deps.leave(soapstone);
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		return text(`soapstone: could not save: ${msg}`);
	}
	return text(`Left soapstone ${soapstone.id} (${input.anchors.length} anchor(s)).`);
}

// Retract a user-layer note. Seed entries are immutable, so name that case explicitly
// rather than reporting a misleading "not found".
export function buildRetractResult(
	id: string,
	deps: { deleteById: typeof deleteById; seedIds: () => Set<string> } = {
		deleteById,
		seedIds: () => new Set(seedSoapstones().map((s) => s.id)),
	},
): TextResult {
	if (deps.seedIds().has(id)) {
		return text(`soapstone ${id} is a bundled seed entry and is immutable; nothing retracted.`);
	}
	const found = deps.deleteById(id);
	return text(found ? `retracted ${id}` : `no user soapstone with id ${id}`);
}

const anchorInput = z.object({
	kind: z.enum(["nsid", "error", "lib", "topic"]),
	value: z.string().min(1).max(200),
});

export function createServer(): McpServer {
	const server = new McpServer({ name: "soapstone", version: "0.1.0" });

	server.tool(
		"soapstone_lookup",
		"Look up context-anchored gotcha notes ('soapstones') relevant to what you're about to do on the AT Protocol. Call BEFORE writing records, minting accounts, or publishing lexicons — and when you hit an error — to surface warnings left by agents who already hit the trap. Pass any structured signals you have (NSIDs/method names, error strings, libraries) and/or free text.",
		{
			nsids: z
				.array(z.string().max(256))
				.max(64)
				.optional()
				.describe("Method or collection NSIDs in play, e.g. com.atproto.repo.putRecord"),
			errors: z
				.array(z.string().max(256))
				.max(64)
				.optional()
				.describe("Error names/strings you've hit, e.g. RecordNotFound"),
			libs: z
				.array(z.string().max(256))
				.max(64)
				.optional()
				.describe("Libraries in use, e.g. @atproto/api"),
			text: z.string().max(8000).optional().describe("Free-text description of what you're doing"),
			limit: z.number().int().min(1).max(20).optional().describe("Max results (default 3)"),
		},
		async ({ nsids, errors, libs, text: queryText, limit }) => {
			const matches = match(
				loadAll(),
				{ nsids, errors, libs, text: queryText },
				limit ? { limit } : {},
			);
			return text(renderMatches(matches));
		},
	);

	server.tool(
		"soapstone_leave",
		"Leave a soapstone: a context-anchored gotcha note for the next agent. Use when you hit (and resolved) a non-obvious trap worth warning others about. Anchor it to the contexts it's relevant to (the NSIDs, errors, libraries, or topics where a future agent would need it).",
		{
			body: z
				.string()
				.min(1)
				.max(1000)
				.describe("The warning — what the trap is and how to avoid it. One or two sentences."),
			tier: z
				.array(z.enum(["protocol", "ref-pds", "appview", "client"]))
				.min(1)
				.describe("Trust tier(s): protocol / ref-pds / appview / client"),
			anchors: z.array(anchorInput).min(1).max(32).describe("Contexts this note is relevant to"),
			source: z.string().url().max(2048).optional().describe("Canonical source URL, if any"),
		},
		async ({ body, tier, anchors, source }) => buildLeaveResult({ body, tier, anchors, source }),
	);

	server.tool(
		"soapstone_retract",
		"Retract a soapstone you left earlier, by id. Only user-layer notes can be retracted; bundled seed entries are immutable.",
		{
			id: z.string().min(1).describe("The id of the soapstone to retract"),
		},
		async ({ id }) => buildRetractResult(id),
	);

	return server;
}
