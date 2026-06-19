import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildLeaveResult, buildRetractResult } from "./server.js";
import type { Soapstone } from "./soapstone.js";
import { deleteById, leave, loadAll, seedSoapstones } from "./store.js";

let dir: string;
let storePath: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "soapstone-server-"));
	storePath = join(dir, "store.json");
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const leaveInput = {
	body: "createRecord fails on a taken rkey; putRecord upserts.",
	tier: ["protocol"] as Soapstone["tier"],
	anchors: [{ kind: "nsid", value: "com.atproto.repo.putRecord" }] as Soapstone["anchors"],
	source: undefined,
};

describe("buildLeaveResult", () => {
	it("persists and reports the new soapstone id", () => {
		const res = buildLeaveResult(leaveInput, {
			leave: (s) => leave(s, storePath),
			now: () => "2026-06-19T00:00:00Z",
			id: () => "fixed-id",
		});
		expect(res.content[0]?.text).toContain("fixed-id");
		expect(loadAll(storePath).some((s) => s.id === "fixed-id")).toBe(true);
	});

	it("returns a structured error instead of throwing when leave fails", () => {
		const res = buildLeaveResult(leaveInput, {
			leave: () => {
				throw new Error("disk full");
			},
			now: () => "2026-06-19T00:00:00Z",
			id: () => "fixed-id",
		});
		expect(res.content[0]?.text).toBe("soapstone: could not save: disk full");
	});
});

describe("buildRetractResult", () => {
	it("retracts a user note then reports gone", () => {
		leave({ ...leaveInput, id: "user-note", createdBy: "mcp" } as Soapstone, storePath);
		const res = buildRetractResult("user-note", {
			deleteById: (id) => deleteById(id, storePath),
			seedIds: () => new Set(seedSoapstones().map((s) => s.id)),
		});
		expect(res.content[0]?.text).toBe("retracted user-note");
		expect(loadAll(storePath).some((s) => s.id === "user-note")).toBe(false);
	});

	it("reports a missing id", () => {
		const res = buildRetractResult("nope", {
			deleteById: (id) => deleteById(id, storePath),
			seedIds: () => new Set(seedSoapstones().map((s) => s.id)),
		});
		expect(res.content[0]?.text).toBe("no user soapstone with id nope");
	});

	it("refuses to retract a seed id and leaves the seed intact", () => {
		const seedId = seedSoapstones()[0]?.id as string;
		const before = seedSoapstones().length;
		const res = buildRetractResult(seedId, {
			deleteById: (id) => deleteById(id, storePath),
			seedIds: () => new Set(seedSoapstones().map((s) => s.id)),
		});
		expect(res.content[0]?.text).toContain("immutable");
		expect(seedSoapstones().length).toBe(before);
		expect(loadAll(storePath).some((s) => s.id === seedId)).toBe(true);
	});
});
