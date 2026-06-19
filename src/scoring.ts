// pattern: Functional Core
// Scoring internals for the relevance engine, split out of match.ts so the public
// orchestration (normalize → score → rank → cap) stays small and its three importers
// don't ride on the scoring weights. Pure.
//
// Design intent: exact-key anchors (nsid/error/lib) are the high-precision primary
// signal; topic/free-text is a weaker secondary fallback so it can't dominate.

import type { Anchor, Match, Soapstone } from "./soapstone.js";

const SCORE_EXACT = 10; // structured nsid/lib/error hit
const SCORE_TEXT = 3; // an exact-anchor value found in free text
const SCORE_TOPIC = 2; // a topic tag found in free text

export interface NormalizedContext {
	nsids: string[];
	errors: string[];
	libs: string[];
	text: string;
}

// Containment requires the shorter operand to be MORE than this many chars. The spec's
// prose says ">= 4" but its binding test requires "long" (4 chars) NOT to containment-match
// "Handle too long"; reconciled to "strictly greater than 4" so the test holds. "Handle" (6)
// still matches in reverse, and exact equality is unaffected.
const MIN_CONTAIN_LEN = 4;

// Error signals are messier than NSIDs: an agent's observed error
// ("Handle too long (InvalidHandle)") and an anchor ("Handle too long") often overlap
// without being equal, so match on containment in either direction. But exact equality
// always wins, and containment only fires when both are non-empty and the SHORTER operand
// is > 4 chars — else "" matches everything and "long" matches "Handle too long".
function errorMatches(ctxErrors: string[], anchorValue: string): boolean {
	if (anchorValue.length === 0) return false;
	return ctxErrors.some((e) => {
		if (e.length === 0) return false;
		if (e === anchorValue) return true;
		const shorter = Math.min(e.length, anchorValue.length);
		if (shorter <= MIN_CONTAIN_LEN) return false;
		return e.includes(anchorValue) || anchorValue.includes(e);
	});
}

// Score one anchor against the context. Structured matches take precedence over text
// fallback, so each anchor contributes at most once. Returns null if it didn't fire.
function scoreAnchor(
	anchor: Anchor,
	ctx: NormalizedContext,
): { points: number; why: string } | null {
	const value = anchor.value.toLowerCase();

	if (anchor.kind === "nsid" && ctx.nsids.includes(value)) {
		return { points: SCORE_EXACT, why: `nsid:${anchor.value}` };
	}
	if (anchor.kind === "lib" && ctx.libs.includes(value)) {
		return { points: SCORE_EXACT, why: `lib:${anchor.value}` };
	}
	if (anchor.kind === "error" && errorMatches(ctx.errors, value)) {
		return { points: SCORE_EXACT, why: `error:${anchor.value}` };
	}
	if (value.length > 0 && ctx.text && ctx.text.includes(value)) {
		const points = anchor.kind === "topic" ? SCORE_TOPIC : SCORE_TEXT;
		return { points, why: `${anchor.kind}:${anchor.value} (text)` };
	}
	return null;
}

// Score a whole soapstone; null if no anchor fired (score 0 → never surfaced).
export function scoreSoapstone(s: Soapstone, ctx: NormalizedContext): Match | null {
	let score = 0;
	const why: string[] = [];
	for (const anchor of s.anchors) {
		const hit = scoreAnchor(anchor, ctx);
		if (hit) {
			score += hit.points;
			why.push(hit.why);
		}
	}
	return score > 0 ? { soapstone: s, score, why } : null;
}
