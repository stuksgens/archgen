// Generates THIRD-PARTY-LICENSES.md and the embedded licenses JSON from installed production dependencies.
// Run with "bun run licenses:generate" after changing dependencies or the icon catalog.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { formatLicensesMarkdown } from "../src/core/licenses/licenses.ts";
import { collectLicenseEntries } from "./license-collector.ts";

// Ref: SPEC-003 [BR-01, BR-02]
const appDir = resolve(import.meta.dir, "..");
const entries = collectLicenseEntries(appDir);

const jsonPath = join(appDir, "src", "generated", "licenses.json");
const markdownPath = join(appDir, "..", "THIRD-PARTY-LICENSES.md");

mkdirSync(dirname(jsonPath), { recursive: true });
writeFileSync(jsonPath, `${JSON.stringify(entries, null, 2)}\n`, "utf8");
writeFileSync(markdownPath, formatLicensesMarkdown(entries), "utf8");

console.log(`Wrote ${entries.length} license entries to ${jsonPath} and ${markdownPath}`);
