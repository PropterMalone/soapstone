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
});
