import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Soapstone } from "./soapstone.js";
import { leave, loadAll, seedSoapstones } from "./store.js";

let dir: string;
let storePath: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "soapstone-test-"));
	storePath = join(dir, "store.json");
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const note: Soapstone = {
	id: "test-note",
	tier: ["client"],
	body: "test body",
	anchors: [{ kind: "nsid", value: "com.example.thing" }],
};

describe("store", () => {
	it("loads the bundled seed corpus", () => {
		const seed = seedSoapstones();
		expect(seed.length).toBeGreaterThan(10);
		expect(seed.every((s) => s.id && s.anchors.length > 0)).toBe(true);
	});

	it("round-trips a left soapstone through the user layer", () => {
		expect(loadAll(storePath).some((s) => s.id === "test-note")).toBe(false);
		leave(note, storePath);
		const all = loadAll(storePath);
		expect(all.some((s) => s.id === "test-note")).toBe(true);
		// seed is still present alongside the user layer
		expect(all.length).toBe(seedSoapstones().length + 1);
	});

	it("treats a missing user store as empty, not an error", () => {
		expect(loadAll(join(dir, "does-not-exist.json"))).toEqual(seedSoapstones());
	});
});
