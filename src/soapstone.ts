// pattern: Functional Core
// Core types for the soapstone mechanic: a soapstone is a context-anchored note
// left by one agent for the next. Anchors are the index — the contexts a note is
// relevant to. A QueryContext describes what an agent is about to do; match.ts
// scores soapstones against it. No I/O here.

// Trust tier, mirroring the atproto-soapstone field manual's tags. A note may span
// tiers (e.g. a protocol fact that also implies a client-correctness rule).
export type Tier = "protocol" | "ref-pds" | "appview" | "client";

// The kinds of context a note can be anchored to. nsid/error/lib are exact-match
// keys (high precision); topic is a free concept tag matched fuzzily against text.
export type AnchorKind = "nsid" | "error" | "lib" | "topic";

export interface Anchor {
	kind: AnchorKind;
	value: string;
}

export interface Soapstone {
	id: string;
	tier: Tier[];
	body: string;
	/** Canonical source URL backing the note. */
	source?: string;
	anchors: Anchor[];
	/** Reserved for the appraisal layer; inert in the MVP (defaults to 0 in ranking). */
	appraisal?: number;
	/** ISO-8601; used as a recency tie-break in ranking. */
	createdAt?: string;
	/** Free string now; a DID/handle once the atproto substrate lands. */
	createdBy?: string;
}

// What an agent is about to do. nsids/errors/libs are structured signals (an agent,
// hook, or CLI extracts them); text is free context (a command, a file excerpt) used
// for the secondary fallback match.
export interface QueryContext {
	nsids?: string[];
	errors?: string[];
	libs?: string[];
	text?: string;
}

export interface Match {
	soapstone: Soapstone;
	score: number;
	/** Which anchors fired, for transparency and debugging the relevance fn. */
	why: string[];
}
