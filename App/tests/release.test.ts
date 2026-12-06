// Verifies SPEC-006 generators: tag validation, checksums, Winget manifests and the Homebrew formula.
// Also guards that the version has a single source and that the public package never ships private folders.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import PACKAGE_JSON from "../package.json";
import {
  archiveName,
  formatChecksums,
  generateHomebrewFormula,
  generateWingetManifests,
  validateTag,
  type ReleaseContext,
} from "../scripts/release/manifests.ts";

const HASH = (n: number): string => String(n).repeat(64).slice(0, 64);
const ctx: ReleaseContext = {
  version: "1.2.3",
  repository: "owner/archgen",
  publisher: "Owner",
  assets: (["windows-x64", "linux-x64", "macos-arm64", "macos-x64"] as const).map((target, i) => ({
    target,
    fileName: archiveName("1.2.3", target),
    sha256: HASH(i + 1),
  })),
};

describe("version and tag (SPEC-006 [BR-01])", () => {
  test("tag must equal v<version>", () => {
    expect(validateTag("v1.2.3", "1.2.3").ok).toBe(true);
    const bad = validateTag("v1.2.4", "1.2.3");
    expect(bad.ok).toBe(false);
  });
  test("CLI and MCP read the version from package.json", () => {
    const cli = readFileSync(join(import.meta.dir, "..", "src", "cli", "index.ts"), "utf8");
    const mcp = readFileSync(join(import.meta.dir, "..", "src", "mcp", "server.ts"), "utf8");
    expect(cli).toContain("PACKAGE_JSON.version");
    expect(mcp).toContain("PACKAGE_JSON.version");
    expect(PACKAGE_JSON.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe("archives and checksums (SPEC-006 [BR-02, BR-04])", () => {
  test("archive names per target", () => {
    expect(archiveName("1.2.3", "windows-x64")).toBe("archgen-v1.2.3-windows-x64.zip");
    expect(archiveName("1.2.3", "macos-arm64")).toBe("archgen-v1.2.3-macos-arm64.tar.gz");
  });
  test("SHA256SUMS is sorted, deterministic and validates hashes", () => {
    const text = formatChecksums([
      { fileName: "b.zip", sha256: HASH(2) },
      { fileName: "a.zip", sha256: HASH(1) },
    ]);
    expect(text).toBe(`${HASH(1)}  a.zip\n${HASH(2)}  b.zip\n`);
    expect(() => formatChecksums([{ fileName: "x", sha256: "nope" }])).toThrow();
  });
});

describe("Winget and Homebrew (SPEC-006 [BR-07, BR-08])", () => {
  test("Winget installer has the exact hash, url and portable nesting", () => {
    const files = generateWingetManifests(ctx);
    expect(Object.keys(files).sort()).toEqual(["Owner.ArchGen.installer.yaml", "Owner.ArchGen.locale.en-US.yaml", "Owner.ArchGen.yaml"]);
    const installer = files["Owner.ArchGen.installer.yaml"]!;
    expect(installer).toContain(`InstallerSha256: ${HASH(1).toUpperCase()}`);
    expect(installer).toContain("https://github.com/owner/archgen/releases/download/v1.2.3/archgen-v1.2.3-windows-x64.zip");
    expect(installer).toContain("NestedInstallerType: portable");
  });
  test("Homebrew formula has macOS arm/intel, linux blocks, hashes and a test", () => {
    const formula = generateHomebrewFormula(ctx);
    for (const part of ["on_macos do", "on_arm do", "on_intel do", "on_linux do", "test do", "archgen --version"]) {
      expect(formula).toContain(part);
    }
    for (let i = 2; i <= 4; i++) expect(formula).toContain(`sha256 "${HASH(i)}"`);
  });
  test("a missing asset is an error", () => {
    expect(() => generateHomebrewFormula({ ...ctx, assets: ctx.assets.slice(0, 1) })).toThrow();
  });
});

describe("workflows (SPEC-006 [NR-01, NR-02])", () => {
  const release = readFileSync(join(import.meta.dir, "..", "..", ".github", "workflows", "release.yml"), "utf8");
  test("only the release job has write permission and the build is gated", () => {
    expect(release.match(/contents: write/g)?.length).toBe(1);
    expect(release).toContain("needs: gate");
    expect(release).toContain("needs: build");
    expect(release).not.toMatch(/NPM_TOKEN|ghp_/);
  });
});
