// pattern: Functional Core
// The single source of truth for what a valid Soapstone is on the wire and on disk.
// Mirrors the `Soapstone` type in soapstone.ts. Reused by store-read validation (drop
// bad entries instead of crashing every lookup) and the server's leave input. Pure.

import { z } from "zod";
import type { Soapstone } from "./soapstone.js";

const anchorSchema = z.object({
	kind: z.enum(["nsid", "error", "lib", "topic"]),
	value: z.string().min(1).max(200),
});

export const soapstoneSchema: z.ZodType<Soapstone> = z.object({
	id: z.string().min(1),
	tier: z.array(z.enum(["protocol", "ref-pds", "appview", "client"])).min(1),
	body: z.string().min(1).max(1000),
	source: z.string().url().max(2048).optional(),
	anchors: z.array(anchorSchema).min(1).max(32),
	appraisal: z.number().optional(),
	createdAt: z.string().optional(),
	createdBy: z.string().optional(),
});

export function safeParseSoapstone(
	value: unknown,
): { ok: true; value: Soapstone } | { ok: false; reason: string } {
	const result = soapstoneSchema.safeParse(value);
	if (result.success) return { ok: true, value: result.data };
	const reason = result.error.issues
		.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
		.join("; ");
	return { ok: false, reason };
}
