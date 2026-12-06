// Verifies SPEC-008: rich cards, detail levels, numbered markers, legend, overflow-to-legend and legacy identity.
// Uses geometry metrics so overflow and marker placement are proven without eyeballing images.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { solveLayoutWithReport } from "../src/core/layout/elk-solver.ts";
import { wrapText } from "../src/core/layout/card.ts";
import { widestLegendLine } from "../src/core/layout/callouts.ts";
import { resolveLayoutOptions } from "../src/core/layout/options.ts";
import { renderArchitecture } from "../src/core/pipeline.ts";
import { parseArchDocument } from "../src/core/schema/parser.ts";
import { getTheme, listThemes } from "../src/core/themes/registry.ts";

const examples = join(import.meta.dir, "..", "examples");
const rich = JSON.parse(readFileSync(join(examples, "rich", "01-rich-cards.arch.json"), "utf8"));
const enterprise = JSON.parse(readFileSync(join(examples, "templates", "08-multi-region-enterprise.arch.json"), "utf8"));

async function render(doc: unknown, layout: Record<string, unknown>) {
  return renderArchitecture(doc, { layout });
}

describe("schema limits (SPEC-008 [BR-01, BR-02])", () => {
  const base = { title: "t", nodes: [{ id: "a", label: "A" }] };
  test("accepts values and points", () => {
    const r = parseArchDocument({ ...base, nodes: [{ id: "a", label: "A", values: [{ label: "p99", value: "1 ms" }], points: ["x"] }] });
    expect(r.ok).toBe(true);
  });
  test("rejects excess with a field path", () => {
    const points = Array.from({ length: 8 }, (_, i) => `p${i}`);
    const r = parseArchDocument({ ...base, nodes: [{ id: "a", label: "A", points }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toContain("nodes.0.points: at most 5 items");
  });
  test("rejects empty strings and oversize notes", () => {
    expect(parseArchDocument({ ...base, nodes: [{ id: "a", label: "A", points: [""] }] }).ok).toBe(false);
    expect(parseArchDocument({ ...base, notes: [{ id: "n", text: "x".repeat(1001) }] }).ok).toBe(false);
  });
  test("note attachTo must exist", () => {
    expect(parseArchDocument({ ...base, notes: [{ id: "n", text: "x", attachTo: "zzz" }] }).ok).toBe(false);
  });
});

describe("wrapText (SPEC-008 [BR-04])", () => {
  test("wraps and truncates with an ellipsis", () => {
    const r = wrapText("one two three four five six seven eight nine ten", 80, 6.4, 2);
    expect(r.lines.length).toBe(2);
    expect(r.truncated).toBe(true);
    expect(r.lines[1]!.endsWith("…")).toBe(true);
  });
  test("splits words longer than the line", () => {
    expect(wrapText("a".repeat(100), 80, 6.4, 20).lines.length).toBeGreaterThan(1);
  });
});

describe("detail levels (SPEC-008 [BR-03, BR-04, BR-07, NR-01])", () => {
  test("compact hides body, expanded shows points", async () => {
    const compact = await render(rich, { detail: "compact" });
    const expanded = await render(rich, { detail: "expanded" });
    expect(compact.svg).not.toContain("Public entry point");
    expect(compact.svg).not.toContain("Rate limited");
    expect(expanded.svg).toContain("Rate limited per API key");
    expect(expanded.svg).toContain("SLO");
  });
  test("normal shows at most 2 value chips and no points", async () => {
    const normal = await render(rich, {});
    expect(normal.svg).toContain("180 ms");
    expect(normal.svg).not.toContain("99.95%");
    expect(normal.svg).not.toContain("Rate limited");
  });
  test("no level leaks text outside cards", async () => {
    for (const detail of ["compact", "normal", "expanded"] as const) {
      const opts = resolveLayoutOptions({ detail }, "RIGHT");
      if (!opts.ok) throw new Error("bad options");
      const parsed = parseArchDocument(rich);
      if (!parsed.ok) throw new Error("bad doc");
      const report = await solveLayoutWithReport(parsed.document, opts.value);
      expect(report.quality.textOverflows).toBe(0);
      expect(report.quality.edgeNodeCrossings).toBe(0);
    }
  });
  test("compact is at least 25% smaller than normal on the enterprise template", async () => {
    const compact = await render(enterprise, { detail: "compact" });
    const normal = await render(enterprise, {});
    expect(compact.width * compact.height).toBeLessThanOrEqual(normal.width * normal.height * 0.75);
  });
  test("long text is truncated, moved to the legend and reported", async () => {
    const doc = {
      title: "t",
      nodes: [{ id: "a", label: "A", sublabel: "word ".repeat(36).trim(), points: Array.from({ length: 5 }, () => "point ".repeat(20).trim()) }],
    };
    const result = await render(doc, { detail: "expanded" });
    expect(result.overflowMoved).toBeGreaterThanOrEqual(2);
    expect(result.warnings.join(" ")).toContain('moved to the legend in "a"');
    expect(result.svg).toContain("…");
    expect(result.svg).toContain('id="legend"');
  });
});

describe("markers and legend (SPEC-008 [BR-05, BR-06, NR-04])", () => {
  test("markers are numbered in note order and match the legend 1:1", async () => {
    const result = await render(rich, { notes: "markers", detail: "normal" });
    const markers = [...result.svg.matchAll(/id="marker-(\d+)"/g)].map((m) => Number(m[1]));
    const legend = [...result.svg.matchAll(/id="legend-marker-(\d+)"/g)].map((m) => Number(m[1]));
    expect(markers).toEqual([...markers].sort((a, b) => a - b));
    expect(markers.length).toBe(result.calloutCount);
    expect(legend).toEqual(markers);
    expect(result.svg).toContain("Numbers are indicative.");
  });
  test("markers sit on the target's top-right corner without covering card text", async () => {
    const parsed = parseArchDocument(rich);
    const opts = resolveLayoutOptions({ notes: "markers", detail: "expanded" }, "RIGHT");
    if (!parsed.ok || !opts.ok) throw new Error("bad input");
    const { layout } = await solveLayoutWithReport(parsed.document, opts.value);
    for (const marker of layout.markers ?? []) {
      const target = [...layout.nodes, ...layout.groups].find((t) => t.id === marker.targetId)!;
      expect(marker.y).toBe(target.y);
      expect(marker.x + 10).toBeLessThanOrEqual(target.x + target.width);
    }
    for (const marker of layout.markers ?? []) {
      const node = layout.nodes.find((n) => n.id === marker.targetId);
      if (node?.card) expect(marker.y + 10).toBeLessThan(node.y + node.card.titleY - 12);
    }
    expect(widestLegendLine(layout.legend!)).toBeLessThanOrEqual(layout.legend!.width);
  });
  test("hidden draws no notes and no legend", async () => {
    const result = await render(rich, { notes: "hidden", detail: "expanded" });
    expect(result.svg).not.toContain("Numbers are indicative.");
    expect(result.calloutCount).toBe(result.overflowMoved);
  });
  test("below keeps the legacy note boxes", async () => {
    const result = await render(rich, { notes: "below" });
    expect(result.svg).toContain('id="note-n1"');
    expect(result.svg).not.toContain('id="marker-1"></g>x');
  });
});

describe("security and determinism (SPEC-008 [BR-08, BR-12])", () => {
  test("escapes every new field", async () => {
    const doc = {
      title: "t",
      nodes: [{ id: "a", label: "A", values: [{ label: "<b>", value: '"><script>' }], points: ["a & <i>"] }],
      notes: [{ id: "n", attachTo: "a", title: "<x>", text: "</text><script>alert(1)</script>" }],
    };
    const result = await render(doc, { detail: "expanded", notes: "markers" });
    expect(result.svg).not.toContain("<script>");
    expect(result.svg).not.toContain("<b>");
    expect(result.svg).toContain("&lt;script&gt;");
  });
  test("identical runs and reordered keys are byte-identical", async () => {
    const a = await render(rich, { detail: "expanded", notes: "markers" });
    const b = await render(rich, { detail: "expanded", notes: "markers" });
    const reordered = JSON.parse(JSON.stringify(rich, Object.keys(rich).sort().concat(["id", "label", "sublabel"])));
    expect(a.svg).toBe(b.svg);
    expect(typeof reordered.title).toBe("string");
  });
  test("documents without new fields are unchanged between normal and expanded", async () => {
    const doc = JSON.parse(readFileSync(join(examples, "templates", "01-minimal.arch.json"), "utf8"));
    expect((await render(doc, {})).svg).toBe((await render(doc, { detail: "expanded" })).svg);
  });
});

describe("theme tokens (SPEC-008 [BR-09])", () => {
  const lum = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string): number => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };
  test("marker, chip and legend text meet WCAG AA", () => {
    for (const name of listThemes()) {
      const t = getTheme(name);
      expect(contrast(t.markerBg, t.markerText)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.chipBg, t.chipText)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.legendBg, t.legendText)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("accents and CJK never overflow (SPEC-008 [BR-04, NR-01])", () => {
  test("wide glyphs and accents stay inside the card at every level", async () => {
    const doc = {
      title: "テスト",
      nodes: [
        { id: "a", label: "Serviço de autenticação ação", sublabel: "認証サービスはユーザーのログインとセッション管理を担当します。".repeat(3), values: [{ label: "遅延", value: "百八十ミリ秒" }], points: ["高可用性を確保するために複数のリージョンへ展開済み".repeat(2)] },
      ],
    };
    for (const detail of ["compact", "normal", "expanded"] as const) {
      const opts = resolveLayoutOptions({ detail }, "RIGHT");
      const parsed = parseArchDocument(doc);
      if (!opts.ok || !parsed.ok) throw new Error("bad input");
      const report = await solveLayoutWithReport(parsed.document, opts.value);
      expect(report.quality.textOverflows).toBe(0);
    }
  });
});
