// Collects every release archive in dist/release and writes the combined SHA256SUMS.txt.
// Usage: bun run scripts/release/checksums.ts <dir-with-archives>

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatChecksums } from "./manifests.ts";

const dir = process.argv[2] ?? join(import.meta.dir, "..", "..", "dist", "release");
const archives = readdirSync(dir).filter((name) => name.endsWith(".zip") || name.endsWith(".tar.gz"));
if (archives.length === 0) throw new Error(`No archives found in ${dir}`);
const entries = archives.map((fileName) => ({
  fileName,
  sha256: createHash("sha256").update(readFileSync(join(dir, fileName))).digest("hex"),
}));
writeFileSync(join(dir, "SHA256SUMS.txt"), formatChecksums(entries), "utf8");
console.log(`Wrote SHA256SUMS.txt (${entries.length} archives)`);
