// Builds the standalone binary for the current OS, packages it with LICENSE/README and prints its checksum.
// Run with "bun run build:portable"; CI runs it on native runners because resvg ships per-OS native code.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { archiveName, formatChecksums, type PortableTarget } from "./manifests.ts";

const appDir = join(import.meta.dir, "..", "..");
const repoDir = join(appDir, "..");
const version = (JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")) as { version: string }).version;

function currentTarget(): PortableTarget {
  if (process.platform === "win32") return "windows-x64";
  if (process.platform === "linux") return "linux-x64";
  return process.arch === "arm64" ? "macos-arm64" : "macos-x64";
}

function run(cmd: string[], cwd: string): void {
  const result = Bun.spawnSync(cmd, { cwd, stdout: "inherit", stderr: "inherit" });
  if (result.exitCode !== 0) throw new Error(`Command failed: ${cmd.join(" ")}`);
}

const target = currentTarget();
const exe = target.startsWith("windows") ? "archgen.exe" : "archgen";
const stage = join(appDir, "dist", "stage");
const releaseDir = join(appDir, "dist", "release");

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
mkdirSync(releaseDir, { recursive: true });

run(["bun", "build", "./src/cli/index.ts", "--compile", "--external", "web-worker", "--outfile", join(stage, "archgen")], appDir);

// Ref: SPEC-006 [BR-04] — ship only the whitelisted public files (never private folders).
copyFileSync(join(repoDir, "LICENSE"), join(stage, "LICENSE"));
copyFileSync(join(repoDir, "README.md"), join(stage, "README.md"));
copyFileSync(join(repoDir, "THIRD-PARTY-LICENSES.md"), join(stage, "THIRD-PARTY-LICENSES.md"));
if (!existsSync(join(stage, exe))) throw new Error(`Expected ${exe} in ${stage}`);

const archive = archiveName(version, target);
const archivePath = join(releaseDir, archive);
rmSync(archivePath, { force: true });
const files = [exe, "LICENSE", "README.md", "THIRD-PARTY-LICENSES.md"];
// On Windows use the system bsdtar (it writes zip); Git's GNU tar cannot, and mistakes "E:" for a host.
if (target.startsWith("windows")) run([join(process.env.SystemRoot ?? "C:\Windows", "System32", "tar.exe"), "-a", "-cf", archivePath, ...files], stage);
else run(["tar", "-czf", archivePath, ...files], stage);

const sha256 = createHash("sha256").update(readFileSync(archivePath)).digest("hex");
writeFileSync(join(releaseDir, `${archive}.sha256`), formatChecksums([{ fileName: archive, sha256 }]), "utf8");
console.log(`Built ${archive} (${sha256})`);
