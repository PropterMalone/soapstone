// pattern: Imperative Shell
// Persistence for soapstones. The effective corpus is the bundled seed (read-only,
// ships with the package) UNION a writable user layer at ~/.soapstone/store.json that
// `leave` appends to. Substrate is deliberately a flat JSON file for the MVP — the
// plan defers the atproto-vs-DB decision until the anchor+surface loop is proven.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Soapstone } from "./soapstone.js";

const SEED_URL = new URL("../seed/atproto.json", import.meta.url);

export function userStorePath(): string {
	return join(homedir(), ".soapstone", "store.json");
}

function readJsonArray(path: string): Soapstone[] {
	try {
		const raw = readFileSync(path, "utf8");
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? (parsed as Soapstone[]) : [];
	} catch {
		// Missing/unreadable user store is normal (nothing left yet) — not an error.
		return [];
	}
}

export function seedSoapstones(): Soapstone[] {
	return JSON.parse(readFileSync(SEED_URL, "utf8")) as Soapstone[];
}

// The full corpus: seed first, then the user layer (so user notes sort after seed on
// equal score+recency, but that's a tie-break only — score dominates).
export function loadAll(storePath: string = userStorePath()): Soapstone[] {
	return [...seedSoapstones(), ...readJsonArray(storePath)];
}

// Append a soapstone to the writable user layer, creating the dir/file on first use.
export function leave(soapstone: Soapstone, storePath: string = userStorePath()): void {
	const existing = readJsonArray(storePath);
	existing.push(soapstone);
	mkdirSync(dirname(storePath), { recursive: true });
	writeFileSync(storePath, `${JSON.stringify(existing, null, "\t")}\n`, "utf8");
}
