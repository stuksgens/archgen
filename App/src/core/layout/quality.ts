// Measures objective layout quality: aspect ratio, edges crossing nodes/groups/labels and unrouted edges.
// Pure geometry used to choose between candidate layouts and to guard visual regressions in tests.

import type { LayoutGraph, LayoutNode, Point, Rect } from "../schema/types.ts";
import { CHAR_WIDTH, textWidthPx } from "./card.ts";

// Ref: SPEC-007 [BR-07, BR-07a]
export interface LayoutQuality {
  aspect: number;
  edgeNodeCrossings: number;
  edgeGroupCrossings: number;
  edgeGroupLabelOverlaps: number;
  missingRoutes: number;
  /** Cards whose wrapped text would exceed the card's text area (must stay 0, BUS-03). */
  textOverflows: number;
}

function segmentHitsRect(a: Point, b: Point, rect: Rect, pad: number): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  return maxX > rect.x + pad && minX < rect.x + rect.width - pad && maxY > rect.y + pad && minY < rect.y + rect.height - pad;
}

/**
 * @summary Rectangle of a group label pill, honouring its alignment (left by default).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function groupLabelPill(group: LayoutGraph["groups"][number]): Rect {
  const paddingLeft = group.icon ? 32 : 12;
  const width = Math.max(90, Math.ceil(group.label.length * 7.2) + paddingLeft + 14);
  const x =
    group.labelAlign === "right"
      ? group.x + group.width - 12 - width
      : group.labelAlign === "center"
        ? group.x + Math.round((group.width - width) / 2)
        : group.x + 12;
  return { x, y: group.y + 10, width, height: 24 };
}

/**
 * @summary Moves a group label pill to the right or centre when an edge would run over it on the left.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function assignGroupLabelAlignments(layout: Pick<LayoutGraph, "groups" | "edges">): void {
  // Ref: SPEC-007 [BR-07a]
  const hits = (group: LayoutGraph["groups"][number]): number => {
    const pill = groupLabelPill(group);
    let count = 0;
    for (const edge of layout.edges) {
      for (let i = 0; i < edge.points.length - 1; i++) {
        if (segmentHitsRect(edge.points[i]!, edge.points[i + 1]!, pill, 0)) {
          count++;
          break;
        }
      }
    }
    return count;
  };
  for (const group of layout.groups) {
    let best = hits(group);
    for (const align of ["right", "center"] as const) {
      if (best === 0) break;
      const count = hits({ ...group, labelAlign: align });
      if (count < best) {
        best = count;
        group.labelAlign = align;
      }
    }
    if (best > 0) group.labelOnTop = true;
  }
}

function cardOverflows(node: LayoutNode): boolean {
  const card = node.card;
  const avail = node.width - (card?.detail === "compact" ? 72 : 80);
  if (!card) {
    return (
      textWidthPx(node.label, CHAR_WIDTH.title) > avail ||
      (node.sublabel !== undefined && textWidthPx(node.sublabel, CHAR_WIDTH.sublabel) > avail)
    );
  }
  return (
    textWidthPx(card.title, CHAR_WIDTH.title) > avail ||
    card.sublabelLines.some((line) => textWidthPx(line, CHAR_WIDTH.sublabel) > avail) ||
    card.chips.some((chip) => chip.x + chip.width > avail) ||
    card.points.some((point) => point.lines.some((line) => textWidthPx(line, CHAR_WIDTH.point) > avail - 10))
  );
}

/**
 * @summary Computes aspect ratio and edge-routing quality counters for a solved layout.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function measureLayoutQuality(layout: LayoutGraph): LayoutQuality {
  const parentOf = new Map<string, string | undefined>();
  for (const node of layout.nodes) parentOf.set(node.id, node.groupId);
  for (const group of layout.groups) parentOf.set(group.id, group.parentId);

  const isInside = (id: string, groupId: string): boolean => {
    let current: string | undefined = id;
    while (current !== undefined) {
      if (current === groupId) return true;
      current = parentOf.get(current);
    }
    return false;
  };

  let edgeNodeCrossings = 0;
  let edgeGroupCrossings = 0;
  let edgeGroupLabelOverlaps = 0;
  let missingRoutes = 0;

  for (const edge of layout.edges) {
    if (edge.points.length < 2) {
      missingRoutes++;
      continue;
    }
    const hitNodes = new Set<string>();
    const hitGroups = new Set<string>();
    const hitLabels = new Set<string>();
    for (let i = 0; i < edge.points.length - 1; i++) {
      const a = edge.points[i]!;
      const b = edge.points[i + 1]!;
      for (const node of layout.nodes) {
        if (node.id !== edge.from && node.id !== edge.to && segmentHitsRect(a, b, node, 1)) hitNodes.add(node.id);
      }
      // Ref: SPEC-007 [BR-08] — attached notes are obstacles too.
      for (const note of layout.notes) {
        if (note.connector && segmentHitsRect(a, b, note, 1)) hitNodes.add(`note:${note.id}`);
      }
      for (const group of layout.groups) {
        const owns = isInside(edge.from, group.id) || isInside(edge.to, group.id);
        if (!owns && segmentHitsRect(a, b, group, 1)) hitGroups.add(group.id);
        if (!group.labelOnTop && segmentHitsRect(a, b, groupLabelPill(group), 0)) hitLabels.add(group.id);
      }
    }
    edgeNodeCrossings += hitNodes.size;
    edgeGroupCrossings += hitGroups.size;
    edgeGroupLabelOverlaps += hitLabels.size;
  }

  const textOverflows = layout.nodes.filter(cardOverflows).length;

  return {
    textOverflows,
    aspect: layout.width / layout.height,
    edgeNodeCrossings,
    edgeGroupCrossings,
    edgeGroupLabelOverlaps,
    missingRoutes,
  };
}
