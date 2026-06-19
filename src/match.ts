// pattern: Functional Core
// The relevance engine's public orchestration: normalize the query, score every
// soapstone (scoring.ts), rank, and cap. Pure.
//
// A zero-score query returns nothing — we never force an irrelevant result, because a
// false soapstone is worse than silence (it trains the agent to ignore the channel).

import { type NormalizedContext, scoreSoapstone } from "./scoring.js";
import type { Match, QueryContext, Soapstone } from "./soapstone.js";

const DEFAULT_LIMIT = 3;

export interface MatchOptions {
	/** Max results returned. Capped so the agent is never flooded. */
	limit?: number;
}

function lower(values: string[] | undefined): string[] {
	return (values ?? []).map((v) => v.toLowerCase());
}

function normalize(context: QueryContext): NormalizedContext {
	return {
		nsids: lower(context.nsids),
		errors: lower(context.errors),
		libs: lower(context.libs),
		text: (context.text ?? "").toLowerCase(),
	};
}

function rank(a: Match, b: Match): number {
	if (b.score !== a.score) return b.score - a.score;
	const apprA = a.soapstone.appraisal ?? 0;
	const apprB = b.soapstone.appraisal ?? 0;
	if (apprB !== apprA) return apprB - apprA;
	// Recency tie-break: newer first; missing dates sort last. ISO-8601 sorts
	// lexicographically, so a direct string compare is correct and locale-free.
	const dateA = a.soapstone.createdAt;
	const dateB = b.soapstone.createdAt;
	if (dateA === dateB) return 0;
	if (dateA === undefined) return 1;
	if (dateB === undefined) return -1;
	return dateA < dateB ? 1 : -1;
}

export function match(
	soapstones: Soapstone[],
	context: QueryContext,
	options: MatchOptions = {},
): Match[] {
	const ctx = normalize(context);
	const matched = soapstones
		.map((s) => scoreSoapstone(s, ctx))
		.filter((m): m is Match => m !== null);
	matched.sort(rank);
	return matched.slice(0, options.limit ?? DEFAULT_LIMIT);
}
