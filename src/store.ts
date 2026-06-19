// pattern: Imperative Shell
// Persistence for soapstones. The effective corpus is the bundled seed (read-only,
// ships with the package) UNION a writable user layer at ~/.soapstone/store.json that
// `leave` appends to. Substrate is deliberately a flat JSON file for the MVP — the
// plan defers the atproto-vs-DB decision until the anchor+surface loop is proven.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { safeParseSoapstone } from "./schema.js";
import type { Soapstone } from "./soapstone.js";

const SEED_URL = new URL("../seed/atproto.json", import.meta.url);

export function userStorePath(): string {
	return join(homedir(), ".soapstone", "store.json");
}

// Validate parsed entries; drop+warn on bad ones rather than crashing every lookup
// (one malformed entry would otherwise blow up scoreSoapstone/renderMatches).
function validateEntries(parsed: unknown[], where: string): Soapstone[] {
	const valid: Soapstone[] = [];
	for (const entry of parsed) {
		const result = safeParseSoapstone(entry);
		if (result.ok) {
			valid.push(result.value);
		} else {
			const id = entry && typeof entry === "object" && "id" in entry ? String(entry.id) : "(no id)";
			console.warn(`soapstone: dropped invalid entry ${id} in ${where}: ${result.reason}`);
		}
	}
	return valid;
}

// Distinguish a missing store (normal — nothing left yet) from a present-but-corrupt one.
// On corrupt JSON we back the file up to a timestamped sibling and proceed with an empty
// array, so the bad data is preserved on disk and no lookup crashes.
function readUserStore(path: string): Soapstone[] {
	if (!existsSync(path)) return [];
	let raw: string;
	try {
		raw = readFileSync(path, "utf8");
	} catch {
		// Present per existsSync but unreadable (perms, races) — treat as empty, don't crash.
		return [];
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		backupCorruptStore(path, "unparseable JSON");
		return [];
	}
	if (!Array.isArray(parsed)) {
		backupCorruptStore(path, "top-level value is not an array");
		return [];
	}
	return validateEntries(parsed, path);
}

function backupCorruptStore(path: string, reason: string): void {
	const backup = `${path}.corrupt-${Date.now()}`;
	try {
		renameSync(path, backup);
		console.warn(`soapstone: corrupt store (${reason}); backed up to ${backup}`);
	} catch {
		console.warn(`soapstone: corrupt store (${reason}) at ${path}; could not back it up`);
	}
}

export function seedSoapstones(): Soapstone[] {
	const raw = readFileSync(SEED_URL, "utf8");
	const parsed = JSON.parse(raw);
	if (!Array.isArray(parsed)) {
		throw new Error(`soapstone: bundled seed invalid at ${SEED_URL.pathname}: not an array`);
	}
	const valid: Soapstone[] = [];
	for (const entry of parsed) {
		const result = safeParseSoapstone(entry);
		if (!result.ok) {
			const id = entry && typeof entry === "object" && "id" in entry ? String(entry.id) : "(no id)";
			throw new Error(
				`soapstone: bundled seed invalid at ${SEED_URL.pathname}: entry ${id}: ${result.reason}`,
			);
		}
		valid.push(result.value);
	}
	return valid;
}

// The full corpus: seed first, then the user layer. Deduped by id, first-occurrence-wins,
// so the seed beats a user note reusing a seed id (seed sorts after user only on a tie,
// but score dominates anyway).
export function loadAll(storePath: string = userStorePath()): Soapstone[] {
	const combined = [...seedSoapstones(), ...readUserStore(storePath)];
	const seen = new Set<string>();
	const deduped: Soapstone[] = [];
	for (const s of combined) {
		if (seen.has(s.id)) continue;
		seen.add(s.id);
		deduped.push(s);
	}
	return deduped;
}

// Atomic write: serialize to a sibling .tmp then rename over the target, so a crash
// mid-write can't leave a half-written store.
function writeStore(storePath: string, entries: Soapstone[]): void {
	mkdirSync(dirname(storePath), { recursive: true });
	const tmp = `${storePath}.tmp`;
	writeFileSync(tmp, `${JSON.stringify(entries, null, "\t")}\n`, "utf8");
	renameSync(tmp, storePath);
}

// Append a soapstone to the writable user layer, creating the dir/file on first use.
// A corrupt existing store is backed up (not silently overwritten) before we proceed.
export function leave(soapstone: Soapstone, storePath: string = userStorePath()): void {
	const existing = readUserStore(storePath);
	existing.push(soapstone);
	writeStore(storePath, existing);
}

// Delete a user-layer soapstone by id. Returns true if an entry was found and removed.
// Operates on the USER layer only — seed entries are immutable and live outside this file.
export function deleteById(id: string, storePath: string = userStorePath()): boolean {
	const existing = readUserStore(storePath);
	const remaining = existing.filter((s) => s.id !== id);
	if (remaining.length === existing.length) return false;
	writeStore(storePath, remaining);
	return true;
}
