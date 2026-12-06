// Generates the README diagram images (SVG + PNG, both themes) from the checkout-flow example.
// Uses the real ArchGen pipeline so the README always shows what the tool actually produces.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { renderArchitecture } from "../src/core/pipeline.ts";
import type { ThemeName } from "../src/core/schema/types.ts";

const appDir = resolve(import.meta.dir, "..");
const imgDir = join(appDir, "..", ".doc", "img");

/**
 * @summary Renders the checkout-flow example into `.doc/img/` for both official themes.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export async function buildReadmeAssets(): Promise<string[]> {
  // Ref: SPEC-004 [BR-03]
  mkdirSync(imgDir, { recursive: true });
  const example = JSON.parse(readFileSync(join(appDir, "examples", "templates", "11-checkout-flow.arch.json"), "utf8")) as unknown;
  const variants: [string, ThemeName][] = [
    ["white", "archgen-white"],
    ["black", "archgen-black"],
  ];

  const written: string[] = [];
  for (const [suffix, theme] of variants) {
    const svg = await renderArchitecture(example, { theme, format: "svg" });
    writeFileSync(join(imgDir, `checkout-flow-${suffix}.svg`), svg.svg, "utf8");
    const png = await renderArchitecture(example, { theme, format: "png", scale: 2 });
    if (png.png) writeFileSync(join(imgDir, `checkout-flow-${suffix}.png`), png.png);
    written.push(`checkout-flow-${suffix}.svg`, `checkout-flow-${suffix}.png`);
  }
  return written;
}

if (import.meta.main) {
  const files = await buildReadmeAssets();
  console.log(`Wrote ${files.length} images to ${imgDir}`);
  process.exit(0); // elkjs keeps the event loop alive, same as the CLI entrypoint.
}
