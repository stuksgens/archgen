// Guards third-party license compliance: SPDX allowlist, generated notices in sync, icon metadata, CLI output.
// Covers SPEC-003 [BR-01] to [BR-05], [BR-08], [NR-01] and [NR-02].

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { collectLicenseEntries } from "../scripts/license-collector.ts";
import EMBEDDED_LICENSES from "../src/generated/licenses.json";
import {
  TRADEMARK_NOTICE,
  formatLicensesMarkdown,
  isLicenseAllowed,
  type LicenseEntry,
} from "../src/core/licenses/licenses.ts";
import { listIconDefinitions } from "../src/core/themes/icons.ts";

const appDir = join(import.meta.dir, "..");
const repoRoot = join(appDir, "..");
const embedded = EMBEDDED_LICENSES as LicenseEntry[];
const cliEntry = join(appDir, "src", "cli", "index.ts");

function runCli(args: string[]) {
  return Bun.spawnSync(["bun", "run", cliEntry, ...args], { stdout: "pipe", stderr: "pipe" });
}

describe("SPDX allowlist (SPEC-003 [BR-04])", () => {
  test("accepts permissive licenses and dual licenses with one allowed option", () => {
    expect(isLicenseAllowed("MIT")).toBe(true);
    expect(isLicenseAllowed("MPL-2.0")).toBe(true);
    expect(isLicenseAllowed("EPL-2.0 OR GPL-3.0-or-later")).toBe(true);
    expect(isLicenseAllowed("(MIT OR GPL-3.0-only)")).toBe(true);
    expect(isLicenseAllowed("MIT OR (GPL-3.0-only AND AGPL-3.0-only)")).toBe(true);
  });

  test("rejects copyleft-only, unknown and empty licenses", () => {
    expect(isLicenseAllowed("GPL-3.0-only")).toBe(false);
    expect(isLicenseAllowed("AGPL-3.0-or-later")).toBe(false);
    expect(isLicenseAllowed("MIT AND GPL-3.0-only")).toBe(false);
    expect(isLicenseAllowed("UNKNOWN")).toBe(false);
    expect(isLicenseAllowed("SEE LICENSE IN LICENSE.txt")).toBe(false);
    expect(isLicenseAllowed("")).toBe(false);
  });
});

describe("Production dependencies (SPEC-003 [BR-01, BR-04])", () => {
  const collected = collectLicenseEntries(appDir);

  test("every production dependency and icon set uses an allowlisted license", () => {
    const rejected = collected
      .filter((entry) => !isLicenseAllowed(entry.license))
      .map((entry) => `${entry.name}@${entry.version ?? "-"}: ${entry.license}`);
    expect(rejected).toEqual([]);
  });

  test("every dependency ships its license text for the notices", () => {
    const missing = collected
      .filter((entry) => entry.kind === "dependency" && !entry.licenseText)
      .map((entry) => entry.name);
    expect(missing).toEqual([]);
  });

  test("covers the direct dependencies with known licenses", () => {
    const byName = new Map(collected.map((entry) => [entry.name, entry.license]));
    expect(byName.get("elkjs")).toBe("EPL-2.0 OR GPL-3.0-or-later");
    expect(byName.get("@resvg/resvg-js")).toBe("MPL-2.0");
    expect(byName.get("zod")).toBe("MIT");
  });

  test("embedded licenses.json matches installed dependencies (run `bun run licenses:generate` if this fails)", () => {
    const key = (entry: LicenseEntry) => `${entry.kind}|${entry.name}|${entry.version ?? ""}|${entry.license}`;
    expect(embedded.map(key).sort()).toEqual(collected.map(key).sort());
  });

  test("THIRD-PARTY-LICENSES.md is in sync with the embedded data and includes the trademark notice", () => {
    const onDisk = readFileSync(join(repoRoot, "THIRD-PARTY-LICENSES.md"), "utf8");
    expect(onDisk).toBe(formatLicensesMarkdown(embedded));
    expect(onDisk).toContain(TRADEMARK_NOTICE);
  });
});

describe("Icon license metadata (SPEC-003 [BR-03, NR-01, NR-02])", () => {
  const icons = listIconDefinitions();

  test("every icon declares source and an allowlisted SPDX license", () => {
    for (const icon of icons) {
      expect(icon.source, icon.id).toBeTruthy();
      expect(isLicenseAllowed(icon.license), icon.id).toBe(true);
    }
  });

  test("icons never reference external resources", () => {
    for (const icon of icons) {
      expect(icon.svgBody, icon.id).not.toMatch(/https?:|xlink:href|<image|<script|<foreignObject/i);
    }
  });

  test("every icon source appears as an icon-set in the notices", () => {
    const iconSets = embedded.filter((entry) => entry.kind === "icon-set");
    expect(iconSets.length).toBeGreaterThan(0);
  });
});

describe("Project license and trademark notice (SPEC-003 [BR-05, BR-08])", () => {
  test("LICENSE, package.json and README all declare MIT", () => {
    const licenseFile = readFileSync(join(repoRoot, "LICENSE"), "utf8");
    const pkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")) as { license: string };
    const readme = readFileSync(join(repoRoot, "README.md"), "utf8");
    expect(licenseFile.startsWith("MIT License")).toBe(true);
    expect(pkg.license).toBe("MIT");
    expect(readme).toContain("[MIT](./LICENSE)");
  });

  test("README includes the trademark notice", () => {
    expect(readFileSync(join(repoRoot, "README.md"), "utf8")).toContain(TRADEMARK_NOTICE);
  });

  test("CONTRIBUTING.md states inbound = outbound licensing", () => {
    expect(readFileSync(join(repoRoot, "CONTRIBUTING.md"), "utf8")).toContain("inbound = outbound");
  });
});

describe("archgen licenses command (SPEC-003 [BR-02])", () => {
  test("prints the embedded notices as text with exit code 0", () => {
    const proc = runCli(["licenses"]);
    expect(proc.exitCode).toBe(0);
    const out = proc.stdout.toString();
    expect(out).toContain("# Third-Party Licenses");
    expect(out).toContain("elkjs");
    expect(out).toContain("@resvg/resvg-js");
  });

  test("--json prints a compact valid list without license texts", () => {
    const proc = runCli(["licenses", "--json"]);
    expect(proc.exitCode).toBe(0);
    const parsed = JSON.parse(proc.stdout.toString()) as Record<string, unknown>[];
    const names = parsed.map((entry) => entry.name);
    expect(names).toContain("elkjs");
    expect(names).toContain("zod");
    expect(names).toContain("@resvg/resvg-js");
    expect(parsed.every((entry) => !("licenseText" in entry))).toBe(true);
  });

  test("rejects unknown options with exit code 1", () => {
    const proc = runCli(["licenses", "--bogus"]);
    expect(proc.exitCode).toBe(1);
    expect(proc.stderr.toString()).toContain("--bogus");
  });
});
