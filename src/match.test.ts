import { describe, expect, it } from "vitest";
import { match } from "./match.js";
import type { Soapstone } from "./soapstone.js";

const putRecordNote: Soapstone = {
	id: "create-vs-put-cas",
	tier: ["protocol", "client"],
	body: "createRecord fails on a taken rkey; putRecord upserts; pass swapRecord for CAS.",
	anchors: [
		{ kind: "nsid", value: "com.atproto.repo.putRecord" },
		{ kind: "nsid", value: "com.atproto.repo.createRecord" },
		{ kind: "topic", value: "compare-and-swap" },
	],
	createdAt: "2026-06-19T00:00:00Z",
};

const getRecordNote: Soapstone = {
	id: "getrecord-not-found",
	tier: ["protocol", "client"],
	body: "Branch on the RecordNotFound error name, not the HTTP status.",
	anchors: [
		{ kind: "nsid", value: "com.atproto.repo.getRecord" },
		{ kind: "error", value: "RecordNotFound" },
	],
	createdAt: "2026-06-19T00:00:00Z",
};

const facetNote: Soapstone = {
	id: "facet-byte-offsets",
	tier: ["protocol"],
	body: "Facet byteStart/byteEnd are UTF-8 byte offsets, not characters.",
	anchors: [
		{ kind: "nsid", value: "app.bsky.richtext.facet" },
		{ kind: "topic", value: "facet" },
	],
	createdAt: "2026-06-19T00:00:00Z",
};

const handleNote: Soapstone = {
	id: "handle-label-cap",
	tier: ["ref-pds"],
	body: "Reference PDS caps the leftmost handle label at 18 chars.",
	anchors: [{ kind: "error", value: "Handle too long" }],
	createdAt: "2026-06-19T00:00:00Z",
};

const corpus = [putRecordNote, getRecordNote, facetNote, handleNote];

describe("match", () => {
	it("returns an exact nsid hit with a why label", () => {
		const res = match(corpus, { nsids: ["com.atproto.repo.putRecord"] });
		expect(res).toHaveLength(1);
		expect(res[0]?.soapstone.id).toBe("create-vs-put-cas");
		expect(res[0]?.why).toContain("nsid:com.atproto.repo.putRecord");
	});

	it("matches nsid case-insensitively", () => {
		const res = match(corpus, { nsids: ["COM.ATPROTO.REPO.GETRECORD"] });
		expect(res[0]?.soapstone.id).toBe("getrecord-not-found");
	});

	it("matches an error name", () => {
		const res = match(corpus, { errors: ["RecordNotFound"] });
		expect(res).toHaveLength(1);
		expect(res[0]?.soapstone.id).toBe("getrecord-not-found");
	});

	it("matches an error by containment either direction", () => {
		const res = match(corpus, { errors: ["Handle too long (InvalidHandle)"] });
		expect(res[0]?.soapstone.id).toBe("handle-label-cap");
	});

	it("falls back to topic via free text, scored below an exact hit", () => {
		const res = match(corpus, { text: "I'm building a facet for a post" });
		expect(res[0]?.soapstone.id).toBe("facet-byte-offsets");
		// topic-via-text is weaker than an exact nsid hit
		expect(res[0]?.score).toBeLessThan(10);
	});

	it("returns empty on no match — never forces a result", () => {
		expect(match(corpus, { nsids: ["com.example.nope"], text: "unrelated" })).toEqual([]);
	});

	it("ranks exact hits above text/topic fallback", () => {
		const res = match(corpus, {
			nsids: ["com.atproto.repo.getrecord"],
			text: "also mentions a facet somewhere",
		});
		expect(res[0]?.soapstone.id).toBe("getrecord-not-found");
		expect(res[0]?.score).toBeGreaterThan(res[1]?.score ?? 0);
	});

	it("caps results at the limit (default 3)", () => {
		// free text containing every note's anchor value
		const text =
			"com.atproto.repo.putrecord com.atproto.repo.getrecord app.bsky.richtext.facet handle too long";
		const res = match(corpus, { text });
		expect(res.length).toBeLessThanOrEqual(3);
	});

	it("honors an explicit limit", () => {
		const text = "com.atproto.repo.putrecord com.atproto.repo.getrecord app.bsky.richtext.facet";
		expect(match(corpus, { text }, { limit: 1 })).toHaveLength(1);
	});

	it("accumulates score across multiple anchors of one note", () => {
		const res = match(corpus, {
			nsids: ["com.atproto.repo.getrecord"],
			errors: ["RecordNotFound"],
		});
		// both the nsid and the error anchor fire
		expect(res[0]?.why).toHaveLength(2);
		expect(res[0]?.score).toBe(20);
	});

	// C3 — errorMatches false-positive guards.
	it("does not match on an empty error string", () => {
		expect(match(corpus, { errors: [""] })).toEqual([]);
	});

	it("does not containment-match a too-short error fragment", () => {
		// "long" is a substring of "Handle too long" but must NOT match — the threshold
		// blocks operands this short to kill stray-word false positives.
		const res = match(corpus, { errors: ["long"] });
		expect(res.some((m) => m.soapstone.id === "handle-label-cap")).toBe(false);
	});

	it("still matches an exact error name", () => {
		const res = match(corpus, { errors: ["RecordNotFound"] });
		expect(res[0]?.soapstone.id).toBe("getrecord-not-found");
	});

	it("matches containment in the reverse direction (anchor longer, ctx error a >=4 substring)", () => {
		// anchor "Handle too long" contains the >=4-char ctx error "Handle"
		const res = match(corpus, { errors: ["Handle"] });
		expect(res[0]?.soapstone.id).toBe("handle-label-cap");
	});

	// I5 — tie-breaks.
	it("breaks an equal-score tie by appraisal (higher first)", () => {
		const lowAppraisal: Soapstone = {
			id: "low",
			tier: ["client"],
			body: "low",
			anchors: [{ kind: "lib", value: "@x/y" }],
			appraisal: 1,
		};
		const highAppraisal: Soapstone = { ...lowAppraisal, id: "high", appraisal: 5 };
		const res = match([lowAppraisal, highAppraisal], { libs: ["@x/y"] });
		expect(res[0]?.soapstone.id).toBe("high");
	});

	it("breaks an equal score+appraisal tie by recency (newer first, undated last)", () => {
		const base = {
			tier: ["client"] as const,
			body: "b",
			anchors: [{ kind: "lib" as const, value: "@x/y" }],
		};
		const older: Soapstone = { ...base, id: "older", createdAt: "2026-01-01T00:00:00Z" };
		const newer: Soapstone = { ...base, id: "newer", createdAt: "2026-06-01T00:00:00Z" };
		const undated: Soapstone = { ...base, id: "undated" };
		const res = match([undated, older, newer], { libs: ["@x/y"] }, { limit: 3 });
		expect(res.map((m) => m.soapstone.id)).toEqual(["newer", "older", "undated"]);
	});

	// EXTRA — exact-hit scoring shape.
	it("scores a lib anchor exact hit at 10", () => {
		const libNote: Soapstone = {
			id: "lib-note",
			tier: ["client"],
			body: "use the agent, not bare fetch",
			anchors: [{ kind: "lib", value: "@atproto/api" }],
		};
		const res = match([libNote], { libs: ["@atproto/api"] });
		expect(res[0]?.score).toBe(10);
	});

	it("scores a single exact nsid hit at exactly 10", () => {
		const res = match(corpus, { nsids: ["com.atproto.repo.getrecord"] });
		expect(res[0]?.score).toBe(10);
	});

	it("scores an nsid anchor found only in free text as SCORE_TEXT (3), not SCORE_TOPIC", () => {
		// getRecordNote has an nsid anchor; hitting it via text (not the nsids array)
		// should score 3 (text fallback for an exact-kind anchor), distinct from topic's 2.
		const res = match(corpus, { text: "calling com.atproto.repo.getrecord here" });
		const hit = res.find((m) => m.soapstone.id === "getrecord-not-found");
		expect(hit?.score).toBe(3);
	});
});
