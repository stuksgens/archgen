// Tests the glossary panel (SPEC-008 BR-13) and the horizontal/vertical direction aliases (SPEC-007 BR-01a).
// The glossary is authored by the user or the AI; ArchGen only validates and draws it.

import { describe, expect, test } from "bun:test";
import { parseCliArgs } from "../src/cli/args.ts";
import { resolveLayoutOptions } from "../src/core/layout/options.ts";
import { renderArchitecture } from "../src/core/pipeline.ts";
import { parseArchDocument } from "../src/core/schema/parser.ts";

const DOC = {
  title: "Glossary demo",
  nodes: [{ id: "a", label: "A", values: [{ label: "p99", value: "180 ms" }] }, { id: "b", label: "B", badge: "PCI" }],
  edges: [{ from: "a", to: "b" }],
  glossary: [
    { term: "p99", meaning: "99% of requests finish at least this fast (latency percentile)." },
    { term: "PCI", meaning: "Payment card industry security standard." },
  ],
};

describe("glossary", () => {
  test("renders a Glossary panel with every term, escaped", async () => {
    const result = await renderArchitecture({ ...DOC, glossary: [{ term: "<b>x</b>", meaning: "a & b" }] }, { format: "svg" });
    expect(result.svg).toContain('id="glossary"');
    expect(result.svg).toContain("Glossary");
    expect(result.svg).not.toContain("<b>x</b>");
    expect(result.svg).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  test("makes the canvas taller and can be hidden", async () => {
    const shown = await renderArchitecture(DOC, { format: "svg" });
    const hidden = await renderArchitecture(DOC, { format: "svg", layout: { glossary: "hidden" } });
    const without = await renderArchitecture({ ...DOC, glossary: undefined }, { format: "svg" });
    expect(shown.height).toBeGreaterThan(without.height);
    expect(hidden.svg).not.toContain('id="glossary"');
    expect(hidden.height).toBe(without.height);
  });

  test("documents without a glossary are unchanged and parse without the field", () => {
    const { glossary: _omit, ...plain } = DOC;
    const parsed = parseArchDocument(plain);
    expect(parsed.ok && "glossary" in parsed.document).toBe(false);
  });

  test("validates limits and duplicates with field-level errors", () => {
    const tooMany = parseArchDocument({ ...DOC, glossary: Array.from({ length: 21 }, (_, i) => ({ term: `t${i}`, meaning: "m" })) });
    expect(tooMany.ok).toBe(false);
    const long = parseArchDocument({ ...DOC, glossary: [{ term: "x", meaning: "y".repeat(161) }] });
    expect(long.ok).toBe(false);
    const dup = parseArchDocument({ ...DOC, glossary: [{ term: "SLO", meaning: "a" }, { term: "slo", meaning: "b" }] });
    expect(dup.ok).toBe(false);
  });

  test("CLI --glossary accepts show/hidden only", () => {
    expect(parseCliArgs(["render", "a.json", "--glossary", "hidden"]).kind).toBe("render");
    expect(parseCliArgs(["render", "a.json", "--glossary", "nope"]).kind).toBe("error");
  });
});

describe("direction aliases", () => {
  test("horizontal/vertical (any case) map to RIGHT/DOWN in the document and in layout", () => {
    const horizontal = parseArchDocument({ ...DOC, direction: "Horizontal" });
    const vertical = parseArchDocument({ ...DOC, direction: "vertical", layout: { direction: "VERTICAL" } });
    expect(horizontal.ok && horizontal.document.direction).toBe("RIGHT");
    expect(vertical.ok && vertical.document.direction).toBe("DOWN");
    expect(vertical.ok && vertical.document.layout?.direction).toBe("DOWN");
    expect(resolveLayoutOptions({ direction: "vertical" }, "RIGHT")).toMatchObject({ ok: true, value: { direction: "DOWN" } });
    expect(resolveLayoutOptions({ direction: "sideways" }, "RIGHT").ok).toBe(false);
  });

  test("RIGHT/DOWN keep working and --direction accepts the new words", () => {
    expect(parseArchDocument({ ...DOC, direction: "DOWN" }).ok).toBe(true);
    const parsed = parseCliArgs(["render", "a.json", "--direction", "vertical"]);
    expect(parsed.kind === "render" && parsed.layout?.direction).toBe("DOWN");
  });

  test("vertical makes a chain taller than wide, horizontal the opposite", async () => {
    const chain = { title: "c", nodes: ["a", "b", "c", "d"].map((id) => ({ id, label: id })), edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "d" }] };
    const v = await renderArchitecture({ ...chain, direction: "vertical" }, { format: "svg" });
    const h = await renderArchitecture({ ...chain, direction: "horizontal" }, { format: "svg" });
    expect(v.height).toBeGreaterThan(v.width);
    expect(h.width).toBeGreaterThan(h.height);
  });
});
