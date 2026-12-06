// Generates Winget manifests and the Homebrew formula from SHA256SUMS.txt of a release directory.
// Usage: bun run scripts/release/generate-manifests.ts <release-dir> <owner/repo> <winget-publisher> [out-dir]

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateHomebrewFormula, generateWingetManifests, type PortableTarget, type ReleaseAsset } from "./manifests.ts";

const [releaseDir, repository, publisher, outArg] = process.argv.slice(2);
if (!releaseDir || !repository || !publisher) {
  console.error("Usage: generate-manifests.ts <release-dir> <owner/repo> <publisher> [out-dir]");
  process.exit(2);
}
const appDir = join(import.meta.dir, "..", "..");
const version = (JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")) as { version: string }).version;
const targets: PortableTarget[] = ["windows-x64", "linux-x64", "macos-arm64", "macos-x64"];

const sums = new Map<string, string>();
for (const line of readFileSync(join(releaseDir, "SHA256SUMS.txt"), "utf8").split("\n")) {
  const [hash, name] = line.split(/\s+/);
  if (hash && name) sums.set(name, hash);
}
const assets: ReleaseAsset[] = targets.map((target) => {
  const fileName = [...sums.keys()].find((name) => name.includes(`-${target}.`));
  if (!fileName) throw new Error(`SHA256SUMS.txt has no archive for ${target}`);
  return { target, fileName, sha256: sums.get(fileName)! };
});

const out = outArg ?? join(releaseDir, "manifests");
const context = { version, repository, publisher, assets };
mkdirSync(join(out, "winget"), { recursive: true });
mkdirSync(join(out, "Formula"), { recursive: true });
for (const [name, content] of Object.entries(generateWingetManifests(context))) {
  writeFileSync(join(out, "winget", name), content, "utf8");
}
writeFileSync(join(out, "Formula", "archgen.rb"), generateHomebrewFormula(context), "utf8");
console.log(`Wrote manifests to ${out}`);
