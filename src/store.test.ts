import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Soapstone } from "./soapstone.js";
import { deleteById, leave, loadAll, seedSoapstones } from "./store.js";

let dir: string;
let storePath: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "soapstone-test-"));
	storePath = join(dir, "store.json");
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
	vi.restoreAllMocks();
});

const note: Soapstone = {
	id: "test-note",
	tier: ["client"],
	body: "test body",
	source: "https://example.com/x",
	anchors: [{ kind: "nsid", value: "com.example.thing" }],
	appraisal: 2,
	createdAt: "2026-06-19T00:00:00Z",
	createdBy: "tester",
};

describe("store", () => {
	it("loads the bundled seed corpus", () => {
		const seed = seedSoapstones();
		expect(seed.length).toBeGreaterThan(10);
		expect(seed.every((s) => s.id && s.anchors.length > 0)).toBe(true);
	});

	it("round-trips a left soapstone preserving ALL fields", () => {
		expect(loadAll(storePath).some((s) => s.id === "test-note")).toBe(false);
		leave(note, storePath);
		const all = loadAll(storePath);
		const got = all.find((s) => s.id === "test-note");
		expect(got).toEqual(note);
		expect(all.length).toBe(seedSoapstones().length + 1);
	});

	it("treats a missing user store as empty (seed only), not an error", () => {
		expect(loadAll(join(dir, "does-not-exist.json"))).toEqual(seedSoapstones());
	});

	// C2 — load-time validation: drop bad entries, keep good ones, never crash.
	it("drops an invalid entry and keeps the valid one plus seed", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const valid = { ...note };
		const malformed = { id: "bad", tier: ["client"], body: "no anchors" }; // missing anchors
		writeFileSync(storePath, JSON.stringify([valid, malformed]), "utf8");
		const all = loadAll(storePath);
		expect(all.some((s) => s.id === "test-note")).toBe(true);
		expect(all.some((s) => s.id === "bad")).toBe(false);
		expect(all.length).toBe(seedSoapstones().length + 1);
		expect(warn).toHaveBeenCalled();
	});

	// I2 — dedup by id, first-occurrence-wins.
	it("dedups by id when the same note is left twice", () => {
		leave(note, storePath);
		leave(note, storePath);
		const all = loadAll(storePath);
		expect(all.filter((s) => s.id === "test-note")).toHaveLength(1);
		expect(all.length).toBe(seedSoapstones().length + 1);
	});

	// I1 — corrupt store handling.
	it("backs up a corrupt store on leave() and writes a fresh parseable store", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		writeFileSync(storePath, "{ this is not json", "utf8");
		leave(note, storePath);
		// a .corrupt-* backup exists preserving the bad data
		const backups = readdirSync(dir).filter((f) => f.includes(".corrupt-"));
		expect(backups.length).toBe(1);
		expect(readFileSync(join(dir, backups[0] as string), "utf8")).toBe("{ this is not json");
		// the new store parses and contains the left note
		const parsed = JSON.parse(readFileSync(storePath, "utf8"));
		expect(Array.isArray(parsed)).toBe(true);
		expect(parsed.some((s: Soapstone) => s.id === "test-note")).toBe(true);
		expect(warn).toHaveBeenCalled();
	});

	it("returns seed-only without throwing when loadAll hits a corrupt store", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		writeFileSync(storePath, "not json at all", "utf8");
		expect(() => loadAll(storePath)).not.toThrow();
		expect(loadAll(storePath)).toEqual(seedSoapstones());
		expect(warn).toHaveBeenCalled();
	});

	// I6 — deleteById (retract).
	it("deletes a user note by id", () => {
		leave(note, storePath);
		expect(deleteById("test-note", storePath)).toBe(true);
		expect(loadAll(storePath).some((s) => s.id === "test-note")).toBe(false);
	});

	it("returns false deleting an id that is not in the user layer", () => {
		expect(deleteById("nope", storePath)).toBe(false);
	});
});
