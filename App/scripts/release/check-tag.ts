// Fails when the pushed git tag does not match the App/package.json version.
// Usage: bun run scripts/release/check-tag.ts <tag> (e.g. v0.2.0)

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateTag } from "./manifests.ts";

const tag = process.argv[2] ?? "";
const version = (JSON.parse(readFileSync(join(import.meta.dir, "..", "..", "package.json"), "utf8")) as { version: string }).version;
const result = validateTag(tag, version);
if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}
console.log(`Tag ${tag} matches package version ${version}.`);
