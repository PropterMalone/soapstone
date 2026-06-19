import { describe, expect, it } from "vitest";
import { safeParseSoapstone } from "./schema.js";

const valid = {
	id: "x",
	tier: ["protocol"],
	body: "a warning",
	anchors: [{ kind: "nsid", value: "com.atproto.repo.putRecord" }],
};

describe("safeParseSoapstone", () => {
	it("accepts a minimal valid soapstone", () => {
		const r = safeParseSoapstone(valid);
		expect(r.ok).toBe(true);
	});

	it("rejects a missing anchors field with a reason", () => {
		const { anchors: _omit, ...noAnchors } = valid;
		const r = safeParseSoapstone(noAnchors);
		expect(r.ok).toBe(false);
		if (!r.ok) expect(r.reason).toContain("anchors");
	});

	it("rejects an empty anchor value", () => {
		const r = safeParseSoapstone({ ...valid, anchors: [{ kind: "nsid", value: "" }] });
		expect(r.ok).toBe(false);
	});

	it("rejects an empty body", () => {
		expect(safeParseSoapstone({ ...valid, body: "" }).ok).toBe(false);
	});

	it("rejects a non-url source", () => {
		expect(safeParseSoapstone({ ...valid, source: "not a url" }).ok).toBe(false);
	});

	it("accepts the full bundled-seed shape (with source/createdAt/createdBy)", () => {
		const r = safeParseSoapstone({
			...valid,
			source: "https://atproto.com/specs/handle",
			createdAt: "2026-06-19T00:00:00Z",
			createdBy: "seed",
			appraisal: 0,
		});
		expect(r.ok).toBe(true);
	});
});
