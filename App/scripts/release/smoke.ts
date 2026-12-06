// Smoke-tests a compiled archgen binary in an isolated temp folder (no node_modules, no repo access).
// Usage: bun run scripts/release/smoke.ts [binary] [expected-version] [sample.arch.json] (defaults: dist/stage build)

import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const appDir = join(import.meta.dir, "..", "..");
const args = process.argv.slice(2);
const binary = args[0] ?? join(appDir, "dist", "stage", process.platform === "win32" ? "archgen.exe" : "archgen");
const expectedVersion =
  args[1] ?? (JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")) as { version: string }).version;
const sample = args[2] ?? join(appDir, "examples", "templates", "11-checkout-flow.arch.json");

// Ref: SPEC-006 [BR-03, NR-04]
const dir = mkdtempSync(join(tmpdir(), "archgen-smoke-"));
const exe = join(dir, basename(binary));
copyFileSync(binary, exe);
copyFileSync(sample, join(dir, "sample.arch.json"));

function run(args: string[]): string {
  const result = Bun.spawnSync([exe, ...args], { cwd: dir, env: { PATH: process.env.PATH ?? "" } });
  if (result.exitCode !== 0) throw new Error(`"archgen ${args.join(" ")}" failed: ${result.stderr.toString()}`);
  return result.stdout.toString();
}

const failures: string[] = [];
function check(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures.push(name);
    console.error(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

check("--version matches package.json", () => {
  if (!run(["--version"]).includes(expectedVersion)) throw new Error("version mismatch");
});
check("themes", () => void run(["themes"]));
check("icons", () => void run(["icons"]));
check("options", () => void run(["options", "--json"]));
check("render png", () => {
  run(["render", "sample.arch.json", "-o", "smoke.png", "--theme", "aws-dark"]);
  const png = readFileSync(join(dir, "smoke.png"));
  if (png[0] !== 0x89 || png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) throw new Error("not a PNG");
});
check("init creates skills", () => {
  const repo = join(dir, "repo");
  mkdirSync(repo);
  run(["init", "--dir", repo, "--target", "all"]);
  for (const file of [".agents/skills/archgen/SKILL.md", ".claude/skills/archgen/SKILL.md"]) {
    if (!existsSync(join(repo, file))) throw new Error(`missing ${file}`);
  }
});

if (failures.length > 0) process.exit(1);
console.log("Smoke test passed.");
