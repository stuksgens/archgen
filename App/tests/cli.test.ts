// Integration tests executing the ArchGen CLI for render, themes, icons, and error handling.
// Covers SPEC-001 [BR-08] and [NR-04].

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempDir = mkdtempSync(join(tmpdir(), "archgen-cli-test-"));
const cliEntry = join(import.meta.dir, "..", "src", "cli", "index.ts");

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function runCli(args: string[]) {
  return Bun.spawnSync(["bun", "run", cliEntry, ...args], {
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
  });
}

describe("ArchGen CLI Integration (SPEC-001 [BR-08])", () => {
  test("lists available themes and icons with exit code 0", () => {
    const themesProc = runCli(["themes"]);
    expect(themesProc.exitCode).toBe(0);
    const themesOut = themesProc.stdout.toString();
    expect(themesOut).toContain("aws-light");
    expect(themesOut).toContain("aws-dark");

    const iconsProc = runCli(["icons"]);
    expect(iconsProc.exitCode).toBe(0);
    const iconsOut = iconsProc.stdout.toString();
    expect(iconsOut).toContain("aws:lambda");
    expect(iconsOut).toContain("generic:default");
  });

  test("renders both SVG and PNG files from a JSON input", () => {
    const inputPath = join(tempDir, "sample.arch.json");
    const svgOut = join(tempDir, "diagram.svg");
    const pngOut = join(tempDir, "diagram.png");

    writeFileSync(
      inputPath,
      JSON.stringify({
        title: "CLI E2E Diagram",
        nodes: [
          { id: "a", label: "Client", icon: "generic:client" },
          { id: "b", label: "Lambda", icon: "aws:lambda" },
        ],
        edges: [{ from: "a", to: "b", label: "Invoke" }],
      }),
    );

    const svgProc = runCli(["render", inputPath, "-o", svgOut, "--theme", "aws-light"]);
    expect(svgProc.exitCode).toBe(0);
    expect(readFileSync(svgOut, "utf8")).toContain("<svg");

    const pngProc = runCli(["render", inputPath, "-o", pngOut, "--theme", "aws-dark"]);
    expect(pngProc.exitCode).toBe(0);
    const pngBytes = readFileSync(pngOut);
    expect(pngBytes[0]).toBe(0x89);
    expect(pngBytes[1]).toBe(0x50);
  });

  test("exits with code 1 and actionable stderr on invalid input", () => {
    const badInput = join(tempDir, "bad.arch.json");
    writeFileSync(badInput, JSON.stringify({ title: "Missing Nodes" }));

    const proc = runCli(["render", badInput, "-o", join(tempDir, "bad.svg")]);
    expect(proc.exitCode).toBe(1);
    expect(proc.stderr.toString().length).toBeGreaterThan(0);
  });

  test("bootstraps agent skills via archgen init --target all", () => {
    const initDir = join(tempDir, "init-project");
    const proc = runCli(["init", "--dir", initDir, "--target", "all"]);
    expect(proc.exitCode).toBe(0);
    const out = proc.stdout.toString();
    expect(out).toContain("[created] antigravity:");
    expect(out).toContain("[created] claude:");
    expect(out).toContain("[created] cursor:");
  });
});

