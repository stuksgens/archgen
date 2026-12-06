// Builds the numbered legend (explicit notes plus truncated-text overflow) and places the yellow markers.
// Pure geometry: markers sit on the top-right corner of their target so they never cover card text.

import type {
  ArchDocument,
  ArchGlossaryEntry,
  LayoutGraph,
  LayoutMarker,
  LegendItem,
  LegendLayout,
  Rect,
} from "../schema/types.ts";
import type { OverflowItem } from "./card.ts";
import { CHAR_WIDTH, textWidthPx, wrapText } from "./card.ts";

// Ref: SPEC-008 [BR-05, BR-06, BR-07]
export const MARKER_RADIUS = 10;
const MARKER_STEP = 22;
const LEGEND_TOP = 38;
const LEGEND_PAD = 14;
const LEGEND_TEXT_INDENT = 30;
const LEGEND_LINE = 14;
const LEGEND_TITLE_LINE = 17;
const LEGEND_ITEM_GAP = 10;
const LEGEND_MIN_WIDTH = 360;
const LEGEND_MAX_WIDTH = 1000;
const LEGEND_CHAR_WIDTH = CHAR_WIDTH.chip;

export interface LegendEntry {
  marker?: number;
  title?: string;
  text: string;
  source: "note" | "overflow";
  targetId?: string;
}

/**
 * @summary Builds legend entries with deterministic numbering: attached notes first, then truncation overflow.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function buildLegendEntries(
  doc: ArchDocument,
  placement: "below" | "markers" | "hidden",
  overflow: OverflowItem[],
): LegendEntry[] {
  // Ref: SPEC-008 [BR-05, BR-06, BR-07, BR-12]
  const entries: LegendEntry[] = [];
  let counter = 0;
  if (placement === "markers") {
    for (const note of doc.notes) {
      const entry: LegendEntry = { title: note.title, text: note.text, source: "note" };
      if (note.attachTo !== undefined) {
        entry.marker = ++counter;
        entry.targetId = note.attachTo;
      }
      entries.push(entry);
    }
  }
  for (const item of overflow) {
    entries.push({ marker: ++counter, title: item.title, text: item.text, source: "overflow", targetId: item.nodeId });
  }
  return entries;
}

/**
 * @summary Places one numbered marker per numbered entry on the target's top-right corner (stacking leftwards).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function placeMarkers(entries: LegendEntry[], rects: Map<string, Rect>): LayoutMarker[] {
  // Ref: SPEC-008 [BR-05]
  const stacked = new Map<string, number>();
  const markers: LayoutMarker[] = [];
  for (const entry of entries) {
    if (entry.marker === undefined || entry.targetId === undefined) continue;
    const rect = rects.get(entry.targetId);
    if (!rect) continue;
    const slot = stacked.get(entry.targetId) ?? 0;
    stacked.set(entry.targetId, slot + 1);
    markers.push({
      number: entry.marker,
      x: rect.x + rect.width - MARKER_RADIUS - slot * MARKER_STEP,
      y: rect.y,
      targetId: entry.targetId,
    });
  }
  return markers;
}

/**
 * @summary Lays out the legend panel (wrapped, never truncated) at the given position and width budget.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function layoutLegend(
  entries: LegendEntry[],
  x: number,
  y: number,
  availableWidth: number,
  panelTitle = "Notes",
): LegendLayout | undefined {
  // Ref: SPEC-008 [BR-06, NR-01]
  if (entries.length === 0) return undefined;
  const width = Math.max(LEGEND_MIN_WIDTH, Math.min(LEGEND_MAX_WIDTH, availableWidth));
  const textWidth = width - LEGEND_PAD - LEGEND_TEXT_INDENT - LEGEND_PAD;

  const items: LegendItem[] = [];
  let cursor = LEGEND_TOP;
  for (const entry of entries) {
    const lines = wrapText(entry.text, textWidth, LEGEND_CHAR_WIDTH, Number.POSITIVE_INFINITY).lines;
    const height = (entry.title ? LEGEND_TITLE_LINE : 0) + lines.length * LEGEND_LINE;
    items.push({ marker: entry.marker, title: entry.title, lines, source: entry.source, y: cursor, height });
    cursor += height + LEGEND_ITEM_GAP;
  }
  return { x, y, width, height: cursor - LEGEND_ITEM_GAP + LEGEND_PAD, title: panelTitle, items };
}

/**
 * @summary Lays out the glossary panel: one entry per term, meaning wrapped, same look as the legend.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function layoutGlossary(entries: ArchGlossaryEntry[], x: number, y: number, availableWidth: number): LegendLayout | undefined {
  // Ref: SPEC-008 [BR-13]
  const asEntries: LegendEntry[] = entries.map((entry) => ({ title: entry.term, text: entry.meaning, source: "note" }));
  return layoutLegend(asEntries, x, y, availableWidth, "Glossary");
}

/**
 * @summary Collects the rectangles of nodes and groups so markers can find their targets.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function targetRects(layout: Pick<LayoutGraph, "nodes" | "groups">): Map<string, Rect> {
  const rects = new Map<string, Rect>();
  for (const group of layout.groups) rects.set(group.id, group);
  for (const node of layout.nodes) rects.set(node.id, node);
  return rects;
}

/**
 * @summary Returns the widest wrapped legend line in pixels (used by tests to prove nothing overflows).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function widestLegendLine(legend: LegendLayout): number {
  let widest = 0;
  for (const item of legend.items) {
    for (const line of item.lines) widest = Math.max(widest, textWidthPx(line, LEGEND_CHAR_WIDTH));
  }
  return widest;
}
