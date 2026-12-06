// Tests attached notes (SPEC-007 BR-08) and group label pills kept readable over edges (BR-07a).
// Notes must sit beside their target without overlapping nodes, groups' siblings or other notes.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { solveLayoutWithReport } from "../src/core/layout/elk-solver.ts";
import { renderArchitecture } from "../src/core/pipeline.ts";
import { parseArchDocument } from "../src/core/schema/parser.ts";
import type { Rect } from "../src/core/schema/types.ts";

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function load(raw: unknown) {
  const parsed = parseArchDocument(raw);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed));
  return parsed.document;
}

const DOC = {
  version: 1,
  title: "Attached notes",
  direction: "RIGHT",
  groups: [{ id: "core", label: "Core" }],
  nodes: [
    { id: "api", label: "API" },
    { id: "svc", label: "Service", groupId: "core" },
    { id: "db", label: "Database", groupId: "core" },
  ],
  edges: [{ from: "api", to: "svc" }, { from: "svc", to: "db" }],
  notes: [
    { id: "n1", title: "On node", text: "Explains the service in a sentence or two so the box has some height.", attachTo: "svc" },
    { id: "n2", title: "On group", text: "The whole group shares a pipeline.", attachTo: "core" },
    { id: "n3", text: "General remark without target." },
  ],
};

describe("attached notes", () => {
  test("sit beside their target without overlapping nodes or each other", async () => {
    const { layout } = await solveLayoutWithReport(load(DOC), { mode: "full", direction: "RIGHT", detail: "normal", notes: "attached" } as never);
    const attached = layout.notes.filter((n) => n.attachTo);
    expect(attached.map((n) => n.id).sort()).toEqual(["n1", "n2"]);
    for (const note of attached) {
      for (const node of layout.nodes) expect(overlap(note, node)).toBe(false);
      for (const other of layout.notes) if (other.id !== note.id) expect(overlap(note, other)).toBe(false);
      expect(note.connector?.length).toBeGreaterThanOrEqual(2);
    }
    const onGroup = attached.find((n) => n.id === "n2")!;
    const group = layout.groups.find((g) => g.id === "core")!;
    expect(overlap(onGroup, group)).toBe(false);
  });

  test("notes without attachTo stay in the bottom row without widening the canvas", async () => {
    const { layout } = await solveLayoutWithReport(load(DOC), { mode: "full", direction: "RIGHT", detail: "normal", notes: "attached" } as never);
    const general = layout.notes.find((n) => n.id === "n3")!;
    const graphBottom = Math.max(...layout.nodes.map((n) => n.y + n.height));
    expect(general.y).toBeGreaterThan(graphBottom);
    expect(general.x + general.width).toBeLessThanOrEqual(layout.width);
  });

  test("no edge crosses a card or an attached note", async () => {
    const { quality } = await solveLayoutWithReport(load(DOC), { mode: "full", direction: "RIGHT", detail: "normal", notes: "attached" } as never);
    expect(quality.edgeNodeCrossings).toBe(0);
  });

  test("the default (below) output is unchanged and has no connectors", async () => {
    const { layout } = await solveLayoutWithReport(load(DOC), { mode: "full", direction: "RIGHT", detail: "normal", notes: "below" } as never);
    expect(layout.notes.every((n) => n.connector === undefined)).toBe(true);
  });

  test("escapes note text in the SVG and renders through the public pipeline", async () => {
    const result = await renderArchitecture(
      { ...DOC, notes: [{ id: "x", text: "<script>alert(1)</script>", attachTo: "svc" }] },
      { format: "svg", layout: { notes: "attached" } },
    );
    expect(result.svg).not.toContain("<script>");
    expect(result.svg).toContain("note-link-x");
  });
});

describe("group label pills", () => {
  test("template 04 has no edge running over a pill that is drawn underneath", async () => {
    const raw = JSON.parse(readFileSync(new URL("../examples/templates/04-network-topology.arch.json", import.meta.url), "utf8"));
    const { quality, layout } = await solveLayoutWithReport(load(raw), { mode: "full", direction: "RIGHT", detail: "normal", notes: "below" } as never);
    expect(quality.edgeGroupLabelOverlaps).toBe(0);
    // Pills still crossed by an edge are drawn on top of it, so the label text stays readable.
    const masked = layout.groups.filter((g) => g.labelOnTop);
    const result = await renderArchitecture(raw, { format: "svg" });
    for (const group of masked) expect(result.svg.indexOf(`id="group-label-${group.id}"`)).toBeGreaterThan(result.svg.indexOf('id="edge-'));
  });
});
