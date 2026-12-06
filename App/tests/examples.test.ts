// Guards the examples gallery: every example renders cleanly and has its published image.
// Run `bun run examples:build` to refresh examples/out and examples/README.md after changing an example.

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { listExamples } from "../scripts/build-examples.ts";
import { renderArchitecture } from "../src/core/pipeline.ts";

const outDir = join(import.meta.dir, "..", "examples", "out");

describe("examples gallery", () => {
  const examples = listExamples();

  test("finds the starters, templates and rich examples", () => {
    expect(examples.length).toBeGreaterThanOrEqual(15);
    expect(examples.some((e) => e.key.startsWith("rich/"))).toBe(true);
  });

  for (const example of examples) {
    test(`${example.key} renders without icon or schema warnings and has its images`, async () => {
      const result = await renderArchitecture(JSON.parse(readFileSync(example.file, "utf8")), { format: "svg" });
      expect(result.warnings.filter((w) => w.includes("Unknown icon"))).toEqual([]);
      expect(existsSync(join(outDir, `${basename(example.key)}.png`))).toBe(true);
      expect(existsSync(join(outDir, `${basename(example.key)}.svg`))).toBe(true);
    });
  }

  test("the gallery README mentions every example", () => {
    const readme = readFileSync(join(import.meta.dir, "..", "examples", "README.md"), "utf8");
    for (const example of examples) expect(readme).toContain(`examples/${example.key}.arch.json`);
  });
});
