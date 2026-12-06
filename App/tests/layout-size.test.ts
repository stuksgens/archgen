// Tests aspect/size options, the contained layout mode, PNG budget, quality metrics and option catalog.
// Covers SPEC-007 [BR-01] to [BR-05], [BR-07], [BR-10] to [BR-13], [NR-01], [NR-04] and [NR-07].

import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { solveLayoutWithReport } from "../src/core/layout/elk-solver.ts";
import {
  displaySize,
  effectiveScale,
  parseAspect,
  resolveLayoutOptions,
} from "../src/core/layout/options.ts";
import { describeOptions } from "../src/core/options-catalog.ts";
import { ArchValidationError, renderArchitecture } from "../src/core/pipeline.ts";
import { parseArchDocument } from "../src/core/schema/parser.ts";
import { listIconDefinitions, resolveIcon } from "../src/core/themes/icons.ts";
import { buildSkillMarkdown } from "../src/skills/templates.ts";
import { createArchGenMcpServer } from "../src/mcp/server.ts";

const examplesDir = join(import.meta.dir, "..", "examples");
const templatesDir = join(examplesDir, "templates");

function loadExample(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}
const templateFiles = readdirSync(templatesDir).filter((f) => f.endsWith(".arch.json"));

function pngWidth(png: Uint8Array): number {
  return new DataView(png.buffer, png.byteOffset).getUint32(16);
}

describe("parseAspect (SPEC-007 [BR-01])", () => {
  test("accepts W:H, numbers and presets", () => {
    expect(parseAspect("16:9")).toEqual({ ok: true, value: 16 / 9 });
    expect(parseAspect("wide")).toEqual({ ok: true, value: 16 / 9 });
    expect(parseAspect("Standard")).toEqual({ ok: true, value: 4 / 3 });
    expect(parseAspect("square")).toEqual({ ok: true, value: 1 });
    expect(parseAspect(1.5)).toEqual({ ok: true, value: 1.5 });
    expect(parseAspect("2")).toEqual({ ok: true, value: 2 });
  });

  test("rejects zero, out of range and garbage with an actionable message", () => {
    for (const bad of ["0:5", "9:0", "abc", "", 0, -1, 10, 0.1, Number.NaN]) {
      const result = parseAspect(bad as string | number);
      expect(result.ok, String(bad)).toBe(false);
      if (!result.ok) expect(result.error).toContain("W:H");
    }
  });
});

describe("resolveLayoutOptions (SPEC-007 [BR-01, BR-02, NR-05])", () => {
  test("defaults to full mode using the document direction", () => {
    expect(resolveLayoutOptions(undefined, "DOWN")).toEqual({
      ok: true,
      value: { mode: "full", targetAspect: undefined, maxWidth: undefined, maxHeight: undefined, direction: "DOWN", detail: "normal", notes: "below" },
    });
  });

  test("contained defaults to 16:9 and AUTO direction; an aspect alone implies contained", () => {
    const contained = resolveLayoutOptions({ mode: "contained" }, "RIGHT");
    expect(contained.ok && contained.value.targetAspect).toBeCloseTo(16 / 9);
    expect(contained.ok && contained.value.direction).toBe("AUTO");
    const implied = resolveLayoutOptions({ aspect: "4:3" }, "RIGHT");
    expect(implied.ok && implied.value.mode).toBe("contained");
  });

  test("reports an error per field and rejects aspect with mode full", () => {
    const result = resolveLayoutOptions({ mode: "full", aspect: "16:9", maxWidth: 10, maxHeight: 99999 }, "RIGHT");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.startsWith("layout.aspect"))).toBe(true);
      expect(result.errors.some((e) => e.startsWith("layout.maxWidth"))).toBe(true);
      expect(result.errors.some((e) => e.startsWith("layout.maxHeight"))).toBe(true);
    }
  });
});

describe("effectiveScale and displaySize (SPEC-007 [BR-05, BR-11, NR-07])", () => {
  test("small diagrams keep the requested scale without warnings", () => {
    expect(effectiveScale({ layoutWidth: 1800, layoutHeight: 442, scale: 2 })).toEqual({ ok: true, scale: 2, warnings: [] });
  });

  test("the 12 MP default budget reduces the scale of very wide diagrams and warns", () => {
    const result = effectiveScale({ layoutWidth: 5594, layoutHeight: 858, scale: 2 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.scale).toBeGreaterThan(1.5);
      expect(result.scale).toBeLessThan(1.7);
      expect(5594 * 858 * result.scale ** 2).toBeLessThanOrEqual(12_000_000);
      expect(result.warnings[0]).toContain("scaled from 2.00x");
    }
  });

  test("max megapixels is capped at the 32 MP hard ceiling", () => {
    const result = effectiveScale({ layoutWidth: 8000, layoutHeight: 8000, scale: 4, maxMegapixels: 500 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(8000 * 8000 * result.scale ** 2).toBeLessThanOrEqual(32_000_000);
      expect(result.warnings.some((w) => w.includes("capped at 32"))).toBe(true);
    }
  });

  test("the per-side cap applies even when the area budget allows it", () => {
    const result = effectiveScale({ layoutWidth: 20000, layoutHeight: 200, scale: 2, maxMegapixels: 32 });
    expect(result.ok && 20000 * result.scale).toBeLessThanOrEqual(16384);
  });

  test("a diagram too large even at the minimum scale is refused with advice to use SVG", () => {
    const result = effectiveScale({ layoutWidth: 60000, layoutHeight: 60000, scale: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("SVG");
  });

  test("max width/height scale the output down without distortion", () => {
    const result = effectiveScale({ layoutWidth: 2000, layoutHeight: 1000, scale: 2, maxWidth: 1000 });
    expect(result).toEqual({ ok: true, scale: 0.5, warnings: [] });
    expect(displaySize(2000, 1000, 1000, undefined)).toEqual({ width: 1000, height: 500 });
    expect(displaySize(2000, 1000, undefined, undefined)).toEqual({ width: 2000, height: 1000 });
  });
});

describe("Full mode regression (SPEC-007 [BR-02, NR-01])", () => {
  test("payment architecture template (aws-dark) SVG is byte-identical to the pre-SPEC-007 output", async () => {
    const result = await renderArchitecture(loadExample(join(examplesDir, "templates", "10-payment-architecture.arch.json")), {
      theme: "aws-dark",
      format: "svg",
    });
    const hash = createHash("sha256").update(result.svg).digest("hex");
    expect(hash).toBe("9c9e08910ccc641c99fbda6ecd50d41a8fe1ebcabf5cd62731a431cd84e2a93f");
  });

  test("explicit mode full renders the same as no layout options", async () => {
    const doc = loadExample(join(templatesDir, "03-database-topology.arch.json"));
    const plain = await renderArchitecture(doc);
    const explicit = await renderArchitecture(doc, { layout: { mode: "full" } });
    expect(explicit.svg).toBe(plain.svg);
    expect(plain.layoutMode).toBe("full");
  });
});

describe("Layout quality across the template gallery (SPEC-007 [BR-03, BR-07, BR-10, BR-12])", () => {
  for (const file of templateFiles) {
    test(`${file}: no unrouted edges or edges through nodes/groups, contained never worse on label overlaps`, async () => {
      const parsed = parseArchDocument(loadExample(join(templatesDir, file)));
      if (!parsed.ok) throw new Error(parsed.errors.join("; "));
      const full = await solveLayoutWithReport(parsed.document);
      const resolved = resolveLayoutOptions({ mode: "contained", aspect: "16:9" }, parsed.document.direction);
      if (!resolved.ok) throw new Error("unreachable");
      const contained = await solveLayoutWithReport(parsed.document, resolved.value);

      for (const report of [full, contained]) {
        expect(report.quality.missingRoutes).toBe(0);
        expect(report.quality.edgeNodeCrossings).toBe(0);
        expect(report.quality.edgeGroupCrossings).toBe(0);
      }
      expect(contained.quality.edgeGroupLabelOverlaps).toBe(0);
      expect(contained.quality.edgeGroupLabelOverlaps).toBeLessThanOrEqual(full.quality.edgeGroupLabelOverlaps);
    });
  }

  test("contained brings the tall network topology much closer to the target aspect", async () => {
    const doc = loadExample(join(templatesDir, "04-network-topology.arch.json"));
    const full = await renderArchitecture(doc);
    const contained = await renderArchitecture(doc, { layout: { mode: "contained", aspect: "16:9" } });
    const distance = (aspect: number) => Math.abs(Math.log(aspect / (16 / 9)));
    expect(distance(contained.achievedAspect)).toBeLessThan(distance(full.achievedAspect));
  });

  test("an unreachable aspect never fails: it returns the best layout with a warning", async () => {
    const result = await renderArchitecture(loadExample(join(examplesDir, "templates", "10-payment-architecture.arch.json")), {
      layout: { mode: "contained", aspect: "1:1" },
    });
    expect(result.svg.startsWith("<svg")).toBe(true);
    expect(result.warnings.some((w) => w.includes("requested aspect 1.00:1"))).toBe(true);
  });

  test("the canvas is wide enough for a very long title (no clipping)", async () => {
    const result = await renderArchitecture({
      title: "A very long diagram title that used to overflow the canvas on narrow graphs",
      nodes: [{ id: "a", label: "A" }],
    });
    expect(result.width).toBeGreaterThanOrEqual(Math.ceil(73 * 11.6) + 80);
  });

  test("contained layouts are deterministic and independent of key order", async () => {
    const original = loadExample(join(templatesDir, "06-microservices.arch.json")) as Record<string, unknown>;
    const reordered = Object.fromEntries(Object.entries(original).reverse());
    const options = { layout: { mode: "contained" as const, aspect: "16:9" } };
    const a = await renderArchitecture(original, options);
    const b = await renderArchitecture(original, options);
    const c = await renderArchitecture(reordered, options);
    expect(b.svg).toBe(a.svg);
    expect(c.svg).toBe(a.svg);
  });
});

describe("Pipeline size handling (SPEC-007 [BR-01, BR-05, BR-11, BR-11a])", () => {
  test("an invalid layout block raises a validation error naming the field", async () => {
    const doc = { title: "t", nodes: [{ id: "a", label: "A" }], layout: { aspect: "0:5" } };
    await expect(renderArchitecture(doc)).rejects.toBeInstanceOf(ArchValidationError);
    await expect(renderArchitecture(doc)).rejects.toThrow("layout.aspect");
  });

  test("unknown keys in the layout block are rejected", () => {
    const parsed = parseArchDocument({ title: "t", nodes: [{ id: "a", label: "A" }], layout: { aspekt: "16:9" } });
    expect(parsed.ok).toBe(false);
  });

  test("render options override the document layout block", async () => {
    const doc = { title: "t", nodes: [{ id: "a", label: "A" }], layout: { mode: "contained" } };
    const result = await renderArchitecture(doc, { layout: { mode: "full" } });
    expect(result.layoutMode).toBe("full");
  });

  test("PNG respects maxWidth and the megapixel budget, warning when it reduces the scale", async () => {
    const doc = loadExample(join(templatesDir, "08-multi-region-enterprise.arch.json"));
    const budgeted = await renderArchitecture(doc, { format: "png", scale: 2 });
    expect(budgeted.effectiveScale).toBeLessThan(2);
    expect(budgeted.warnings.some((w) => w.includes("PNG scaled from"))).toBe(true);
    expect(pngWidth(budgeted.png!) * Math.round(budgeted.height * budgeted.effectiveScale!)).toBeLessThanOrEqual(12_100_000);

    const limited = await renderArchitecture(doc, { format: "png", layout: { maxWidth: 1600 } });
    expect(pngWidth(limited.png!)).toBeLessThanOrEqual(1600);
  });

  test("SVG keeps the viewBox and shrinks width/height to maxWidth", async () => {
    const doc = loadExample(join(templatesDir, "02-three-tier.arch.json"));
    const result = await renderArchitecture(doc, { layout: { maxWidth: 800 } });
    expect(result.svg).toMatch(/width="800" height="\d+" viewBox="0 0 \d+ \d+"/);
  });
});

describe("Icon catalog standardization (SPEC-007 [BR-13])", () => {
  const icons = listIconDefinitions();

  test("every icon has a description and aliases are unique and well-formed", () => {
    const seen = new Map<string, string>();
    for (const icon of icons) {
      expect(icon.description.length, icon.id).toBeGreaterThan(5);
      for (const alias of icon.aliases) {
        expect(alias, `${icon.id} alias`).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
        expect(seen.has(alias), `alias "${alias}" used by ${seen.get(alias)} and ${icon.id}`).toBe(false);
        seen.set(alias, icon.id);
      }
    }
  });

  test("aliases never shadow another icon's own short name", () => {
    const shortNames = new Set(icons.map((icon) => icon.id.split(":")[1]!));
    for (const icon of icons) {
      for (const alias of icon.aliases) {
        if (shortNames.has(alias)) expect(icon.id.split(":")[1]).toBe(alias);
      }
    }
  });

  test("documented aliases resolve deterministically and unknown names still fall back", () => {
    expect(resolveIcon("postgres").icon.id).toBe("generic:database");
    expect(resolveIcon("redis").icon.id).toBe("generic:cache");
    expect(resolveIcon("k8s").icon.id).toBe("aws:ecs");
    expect(resolveIcon("aws:cdn").icon.id).toBe("aws:cloudfront");
    const unknown = resolveIcon("totally-unknown-thing");
    expect(unknown.icon.id).toBe("generic:default");
    expect(unknown.matchedBy).toBe("fallback");
  });
});

describe("Options catalog for agents (SPEC-007 [BR-13])", () => {
  test("describes themes, icons, layout and render limits from the live code", () => {
    const catalog = describeOptions();
    expect(catalog.themes.map((t) => t.name)).toEqual(expect.arrayContaining(["archgen-white", "archgen-black"]));
    expect(catalog.themes.find((t) => t.name === "aws-light")?.status).toBe("legacy-alias");
    expect(catalog.icons.length).toBe(listIconDefinitions().length);
    expect(catalog.layout.modes.find((m) => m.default)?.name).toBe("full");
    expect(catalog.render.maxMegapixels).toEqual({ default: 12, max: 32 });
    expect(catalog.render.maxPixelsPerSide).toBe(16384);
  });

  test("the generated skill documents the layout block and lists icon meanings", () => {
    const skill = buildSkillMarkdown();
    expect(skill).toContain("## Size and Layout Options");
    expect(skill).toContain('"mode": "contained"');
    expect(skill).toContain("`generic:database`: Generic database or data store");
    expect(skill).toContain("list_options");
  });

  test("the CLI prints the catalog as text and as JSON", () => {
    const entry = join(import.meta.dir, "..", "src", "cli", "index.ts");
    const text = Bun.spawnSync(["bun", "run", entry, "options"], { stdout: "pipe", stderr: "pipe" });
    expect(text.exitCode).toBe(0);
    expect(text.stdout.toString()).toContain("generic:database: Generic database or data store");
    const json = Bun.spawnSync(["bun", "run", entry, "options", "--json"], { stdout: "pipe", stderr: "pipe" });
    expect(json.exitCode).toBe(0);
    expect(JSON.parse(json.stdout.toString()).layout.modes).toHaveLength(2);
  });

  test("the CLI rejects invalid size flags with exit code 1", () => {
    const entry = join(import.meta.dir, "..", "src", "cli", "index.ts");
    const input = join(templatesDir, "01-minimal.arch.json");
    for (const flags of [["--aspect", "0:5"], ["--layout", "huge"], ["--max-width", "abc"], ["--max-megapixels", "0"]]) {
      const proc = Bun.spawnSync(["bun", "run", entry, "render", input, "-o", join(import.meta.dir, "..", "out", "never.svg"), ...flags], {
        env: process.env,
    stdout: "pipe",
        stderr: "pipe",
      });
      expect(proc.exitCode, flags.join(" ")).toBe(1);
    }
  });

  test("the MCP server exposes list_options and accepts layout parameters", async () => {
    const server = createArchGenMcpServer();
    const client = new Client({ name: "layout-test", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toContain("list_options");
      const res = await client.callTool({ name: "list_options", arguments: {} });
      const text = (res.content as { text: string }[])[0]!.text;
      expect(JSON.parse(text).render.maxMegapixels.default).toBe(12);

      const bad = await client.callTool({
        name: "render_architecture_diagram",
        arguments: {
          document: { title: "t", nodes: [{ id: "a", label: "A" }] },
          outputPath: join(import.meta.dir, "..", "out", "never-mcp.svg"),
          layout: { mode: "full", aspect: "16:9" },
        },
      });
      expect(bad.isError).toBe(true);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
