// Solves hierarchical container positioning and orthogonal edge routing via ELK.js.
// Transforms a validated ArchDocument into absolute canvas coordinates for deterministic rendering.

import ELK, { type ElkExtendedEdge, type ElkNode } from "elkjs";
import type {
  ArchDocument,
  ArchGroup,
  ArchNode,
  ArchNote,
  LayoutEdge,
  LayoutGraph,
  LayoutGroup,
  LayoutNode,
  LayoutNote,
  Point,
  DetailLevel,
} from "../schema/types.ts";
import { collectAttachedNotes, noteElkParts, NOTE_EDGE_PREFIX, splitAttachableNotes } from "./attached-notes.ts";
import { buildLegendEntries, layoutGlossary, layoutLegend, placeMarkers, targetRects } from "./callouts.ts";
import { computeCard, type OverflowItem } from "./card.ts";
import { measureEdgeLabel, measureHeaderWidth, measureNoteBox } from "./measure.ts";
import type { ResolvedLayoutOptions } from "./options.ts";
import { assignGroupLabelAlignments, measureLayoutQuality, type LayoutQuality } from "./quality.ts";

const CANVAS_PADDING = 40;
const HEADER_HEIGHT_WITH_SUBTITLE = 76;
const HEADER_HEIGHT_SIMPLE = 52;
const NOTES_GAP = 28;
const NOTE_SPACING = 16;

interface ElkContainerNode extends ElkNode {
  children?: ElkContainerNode[];
}

// Ref: SPEC-007 [BR-03, BR-03a]
export interface ElkBuildOptions {
  direction: "RIGHT" | "DOWN";
  /** Enables ELK graph wrapping guided by `targetAspect`. */
  wrap: boolean;
  /** Uses tighter (but readable) spacing. Floors: nodeNode 20, layers 44, edgeNode 16. */
  tight: boolean;
  /** Smallest readable spacing, used by the compact detail level (SPEC-008 [BR-03]). */
  dense?: boolean;
  targetAspect?: number;
  /** Card detail level (SPEC-008); defaults to "normal". */
  detail?: DetailLevel;
  /** Notes whose space is reserved next to their target (SPEC-007 [BR-08]). */
  attachedNotes?: ArchNote[];
}

// Ref: SPEC-008 [BR-03, BR-05]
export interface ContentOptions {
  detail: DetailLevel;
  notes: "below" | "attached" | "markers" | "hidden";
  glossary?: "show" | "hidden";
}

/**
 * @summary Builds the ELK graph (groups, measured node cards, labeled edges) for a validated document.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function buildElkHierarchy(
  doc: ArchDocument,
  build: ElkBuildOptions = { direction: doc.direction, wrap: false, tight: false },
): ElkContainerNode {
  const groupNodeMap = new Map<string, ElkContainerNode>();

  for (const group of doc.groups) {
    groupNodeMap.set(group.id, {
      id: group.id,
      layoutOptions: {
        "elk.padding": build.dense ? "[top=38,left=16,bottom=16,right=16]" : "[top=44,left=24,bottom=24,right=24]",
        "elk.spacing.nodeNode": build.dense ? "16" : build.tight ? "20" : "28",
        "elk.layered.spacing.nodeNodeBetweenLayers": build.dense ? "36" : build.tight ? "44" : "56",
      },
      children: [],
    });
  }

  const rootChildren: ElkContainerNode[] = [];

  for (const group of doc.groups) {
    const elkGroup = groupNodeMap.get(group.id)!;
    if (group.parentId) {
      const parent = groupNodeMap.get(group.parentId);
      if (parent && parent.children) {
        parent.children.push(elkGroup);
        continue;
      }
    }
    rootChildren.push(elkGroup);
  }

  for (const node of doc.nodes) {
    const dims = computeCard(node, build.detail ?? "normal");
    const elkNode: ElkContainerNode = {
      id: node.id,
      width: dims.width,
      height: dims.height,
    };
    if (node.groupId) {
      const parent = groupNodeMap.get(node.groupId);
      if (parent && parent.children) {
        parent.children.push(elkNode);
        continue;
      }
    }
    rootChildren.push(elkNode);
  }

  const edges: ElkExtendedEdge[] = doc.edges.map((edge, idx) => {
    const elkEdge: ElkExtendedEdge = {
      id: edge.id ?? `edge-${idx}`,
      sources: [edge.from],
      targets: [edge.to],
    };
    if (edge.label) {
      const labelDims = measureEdgeLabel(edge.label);
      elkEdge.labels = [
        {
          text: edge.label,
          width: labelDims.width,
          height: labelDims.height,
        },
      ];
    }
    return elkEdge;
  });

  // Ref: SPEC-007 [BR-08] — reserve the note's space inside the target's container.
  for (const note of build.attachedNotes ?? []) {
    const parts = noteElkParts(note);
    const target = doc.nodes.find((n) => n.id === note.attachTo);
    const containerId = target ? target.groupId : doc.groups.find((g) => g.id === note.attachTo)?.parentId;
    const container = containerId ? groupNodeMap.get(containerId) : undefined;
    (container?.children ?? rootChildren).push(parts.node);
    edges.push(parts.edge);
  }

  const rootOptions: Record<string, string> = {
    "elk.algorithm": "layered",
    "elk.direction": build.direction,
    "elk.edgeRouting": "ORTHOGONAL",
    "elk.hierarchyHandling": "INCLUDE_CHILDREN",
    "elk.spacing.nodeNode": build.dense ? "18" : build.tight ? "24" : "36",
    "elk.layered.spacing.nodeNodeBetweenLayers": build.dense ? "40" : build.tight ? "48" : "72",
    "elk.spacing.edgeEdge": build.tight ? "12" : "16",
    "elk.spacing.edgeNode": build.dense ? "14" : build.tight ? "16" : "24",
    "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
  };
  if (build.wrap && build.targetAspect !== undefined) {
    rootOptions["elk.layered.wrapping.strategy"] = "MULTI_EDGE";
    rootOptions["elk.aspectRatio"] = String(build.targetAspect);
  }

  return {
    id: "root",
    layoutOptions: rootOptions,
    children: rootChildren,
    edges,
  };
}

function collectAbsoluteGeometry(
  elkNode: ElkNode,
  offsetX: number,
  offsetY: number,
  depth: number,
  groupLookup: Map<string, ArchGroup>,
  nodeLookup: Map<string, ArchNode>,
  groupsOut: LayoutGroup[],
  nodesOut: LayoutNode[],
  containerOffsets: Map<string, Point>,
): void {
  const children = elkNode.children ?? [];
  for (const child of children) {
    const absX = offsetX + (child.x ?? 0);
    const absY = offsetY + (child.y ?? 0);
    const width = child.width ?? 0;
    const height = child.height ?? 0;

    const archGroup = groupLookup.get(child.id);
    if (archGroup) {
      groupsOut.push({
        id: archGroup.id,
        label: archGroup.label,
        icon: archGroup.icon,
        parentId: archGroup.parentId,
        x: absX,
        y: absY,
        width,
        height,
        depth,
      });
      containerOffsets.set(archGroup.id, { x: absX, y: absY });
      collectAbsoluteGeometry(
        child,
        absX,
        absY,
        depth + 1,
        groupLookup,
        nodeLookup,
        groupsOut,
        nodesOut,
        containerOffsets,
      );
      continue;
    }

    const archNode = nodeLookup.get(child.id);
    if (archNode) {
      nodesOut.push({
        id: archNode.id,
        label: archNode.label,
        sublabel: archNode.sublabel,
        icon: archNode.icon,
        groupId: archNode.groupId,
        badge: archNode.badge,
        x: absX,
        y: absY,
        width,
        height,
      });
    }
  }
}

function computeMidpoint(points: Point[]): Point | undefined {
  if (points.length < 2) return undefined;
  let totalLength = 0;
  const lengths: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1]!.x - points[i]!.x;
    const dy = points[i + 1]!.y - points[i]!.y;
    const seg = Math.hypot(dx, dy);
    lengths.push(seg);
    totalLength += seg;
  }

  let target = totalLength / 2;
  for (let i = 0; i < lengths.length; i++) {
    const seg = lengths[i]!;
    if (target <= seg || i === lengths.length - 1) {
      const ratio = seg === 0 ? 0.5 : target / seg;
      return {
        x: points[i]!.x + (points[i + 1]!.x - points[i]!.x) * ratio,
        y: points[i]!.y + (points[i + 1]!.y - points[i]!.y) * ratio,
      };
    }
    target -= seg;
  }
  return points[0];
}

function edgeOrigin(elkEdge: ElkExtendedEdge, containerOffsets: Map<string, Point>, rootOffset: Point): Point {
  const containerId = (elkEdge as ElkExtendedEdge & { container?: string }).container;
  return (containerId ? containerOffsets.get(containerId) : undefined) ?? rootOffset;
}

function routePoints(elkEdge: ElkExtendedEdge, containerOffsets: Map<string, Point>, rootOffset: Point): Point[] {
  const origin = edgeOrigin(elkEdge, containerOffsets, rootOffset);
  const points: Point[] = [];
  for (const section of elkEdge.sections ?? []) {
    points.push({ x: origin.x + section.startPoint.x, y: origin.y + section.startPoint.y });
    for (const bend of section.bendPoints ?? []) {
      points.push({ x: origin.x + bend.x, y: origin.y + bend.y });
    }
    points.push({ x: origin.x + section.endPoint.x, y: origin.y + section.endPoint.y });
  }
  return points;
}

function extractLayoutEdges(
  laidOut: ElkNode,
  doc: ArchDocument,
  containerOffsets: Map<string, Point>,
  rootOffset: Point,
): LayoutEdge[] {
  const edgeMeta = new Map<string, ArchDocument["edges"][number]>();
  doc.edges.forEach((edge, idx) => {
    edgeMeta.set(edge.id ?? `edge-${idx}`, edge);
  });

  const elkEdges = (laidOut.edges ?? []).filter((edge) => !edge.id.startsWith(NOTE_EDGE_PREFIX));
  return elkEdges.map((elkEdge) => {
    const meta = edgeMeta.get(elkEdge.id);
    const origin = edgeOrigin(elkEdge, containerOffsets, rootOffset);
    const points = routePoints(elkEdge, containerOffsets, rootOffset);

    let labelPosition: Point | undefined;
    const firstLabel = elkEdge.labels?.[0];
    if (firstLabel && firstLabel.x !== undefined && firstLabel.y !== undefined) {
      labelPosition = {
        x: origin.x + firstLabel.x + (firstLabel.width ?? 0) / 2,
        y: origin.y + firstLabel.y + (firstLabel.height ?? 0) / 2,
      };
    } else if (meta?.label) {
      labelPosition = computeMidpoint(points);
    }

    return {
      id: elkEdge.id,
      from: meta?.from ?? elkEdge.sources[0] ?? "",
      to: meta?.to ?? elkEdge.targets[0] ?? "",
      label: meta?.label,
      style: meta?.style ?? "solid",
      bidirectional: meta?.bidirectional ?? false,
      points,
      labelPosition,
    };
  });
}

function layoutNotesRow(doc: ArchDocument, startY: number, minWidth: number): { notes: LayoutNote[]; maxX: number; maxY: number } {
  if (doc.notes.length === 0) {
    return { notes: [], maxX: minWidth, maxY: startY };
  }

  const notes: LayoutNote[] = [];
  let cursorX = CANVAS_PADDING;
  let rowMaxHeight = 0;

  for (const note of doc.notes) {
    const measured = measureNoteBox(note);
    notes.push({
      id: note.id,
      title: note.title,
      text: note.text,
      attachTo: note.attachTo,
      x: cursorX,
      y: startY + NOTES_GAP,
      width: measured.width,
      height: measured.height,
    });
    cursorX += measured.width + NOTE_SPACING;
    rowMaxHeight = Math.max(rowMaxHeight, measured.height);
  }

  const notesRight = cursorX - NOTE_SPACING + CANVAS_PADDING;
  return {
    notes,
    maxX: Math.max(minWidth, notesRight),
    maxY: startY + NOTES_GAP + rowMaxHeight,
  };
}

/** Collects every text that was truncated at the given detail level, in document order. */
function collectOverflow(doc: ArchDocument, detail: DetailLevel): OverflowItem[] {
  return doc.nodes.flatMap((node) => computeCard(node, detail).overflow);
}

async function layoutCandidate(
  doc: ArchDocument,
  build: ElkBuildOptions,
  content: ContentOptions = { detail: "normal", notes: "below" },
): Promise<LayoutGraph> {
  const elk = new ELK();
  // Ref: SPEC-007 [BR-08]
  const split = content.notes === "attached" ? splitAttachableNotes(doc) : { attached: [], rest: doc.notes };
  const elkGraph = buildElkHierarchy(doc, { ...build, attachedNotes: split.attached });
  const laidOut = await elk.layout(elkGraph);

  const headerHeight = doc.subtitle ? HEADER_HEIGHT_WITH_SUBTITLE : HEADER_HEIGHT_SIMPLE;
  const rootOffset: Point = {
    x: CANVAS_PADDING,
    y: CANVAS_PADDING + headerHeight,
  };

  const groupLookup = new Map(doc.groups.map((g) => [g.id, g]));
  const nodeLookup = new Map(doc.nodes.map((n) => [n.id, n]));
  const containerOffsets = new Map<string, Point>([["root", rootOffset]]);

  const groups: LayoutGroup[] = [];
  const nodes: LayoutNode[] = [];

  collectAbsoluteGeometry(
    laidOut,
    rootOffset.x,
    rootOffset.y,
    0,
    groupLookup,
    nodeLookup,
    groups,
    nodes,
    containerOffsets,
  );

  // Ref: SPEC-008 [BR-03, BR-04] — attach pre-computed rich content to the nodes that need it.
  for (const node of nodes) {
    const archNode = nodeLookup.get(node.id);
    const card = archNode ? computeCard(archNode, content.detail).card : undefined;
    if (card) node.card = card;
  }

  const edges = extractLayoutEdges(laidOut, doc, containerOffsets, rootOffset);
  assignGroupLabelAlignments({ groups, edges });

  // Ref: SPEC-007 [BR-12] — the canvas must also fit the title and subtitle.
  const headerWidth = CANVAS_PADDING * 2 + measureHeaderWidth(doc.title, doc.subtitle);
  const graphWidth = Math.max((laidOut.width ?? 320) + CANVAS_PADDING * 2, headerWidth);
  const graphBottom = rootOffset.y + (laidOut.height ?? 180);

  const attachedLayout = collectAttachedNotes(laidOut, split.attached, rootOffset, (edge) => routePoints(edge as ElkExtendedEdge, containerOffsets, rootOffset));
  const rowDoc = content.notes === "below" ? doc : content.notes === "attached" ? { ...doc, notes: split.rest } : { ...doc, notes: [] };
  const notesResult = layoutNotesRow(rowDoc, graphBottom, Math.max(graphWidth, 560));

  // Ref: SPEC-008 [BR-05, BR-06, BR-07]
  const entries = buildLegendEntries(doc, content.notes === "attached" ? "hidden" : content.notes, collectOverflow(doc, content.detail));
  const legendTop = notesResult.maxY + (entries.length > 0 ? NOTES_GAP : 0);
  const legend = layoutLegend(entries, CANVAS_PADDING, legendTop, Math.max(graphWidth, 560) - CANVAS_PADDING * 2);
  const markers = placeMarkers(entries, targetRects({ nodes, groups }));

  // Ref: SPEC-008 [BR-13] — the glossary panel goes below the legend (or the notes row).
  const glossaryTop = (legend ? legend.y + legend.height : notesResult.maxY) + NOTES_GAP;
  const glossary = content.glossary === "hidden" || !doc.glossary?.length
    ? undefined
    : layoutGlossary(doc.glossary, CANVAS_PADDING, glossaryTop, Math.max(graphWidth, 560) - CANVAS_PADDING * 2);

  const right = Math.max(notesResult.maxX, legend ? legend.x + legend.width + CANVAS_PADDING : 0, glossary ? glossary.x + glossary.width + CANVAS_PADDING : 0);
  const bottom = glossary ? glossary.y + glossary.height : legend ? legend.y + legend.height : notesResult.maxY;
  const layout: LayoutGraph = {
    width: Math.ceil(right),
    height: Math.ceil(bottom + CANVAS_PADDING),
    headerHeight,
    groups,
    nodes,
    edges,
    notes: [...attachedLayout, ...notesResult.notes],
  };
  if (markers.length > 0) layout.markers = markers;
  if (legend) layout.legend = legend;
  if (glossary) layout.glossary = glossary;
  return layout;
}

export interface LayoutReport {
  /** Number of truncated texts whose full content lives in the legend. */
  overflowMoved: number;
  layout: LayoutGraph;
  quality: LayoutQuality;
  directionUsed: "RIGHT" | "DOWN";
  warnings: string[];
}

const ASPECT_WARNING_TOLERANCE = 0.25;

/**
 * @summary Solves the layout, choosing the best candidate (direction, wrapping, spacing) in "contained" mode.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export async function solveLayoutWithReport(
  doc: ArchDocument,
  options?: ResolvedLayoutOptions,
): Promise<LayoutReport> {
  // Ref: SPEC-007 [BR-02, BR-03, BR-03a, BR-04, BR-10], SPEC-008 [BR-07]
  const content: ContentOptions = { detail: options?.detail ?? "normal", notes: options?.notes ?? "below", glossary: options?.glossary ?? "show" };
  const overflow = collectOverflow(doc, content.detail);
  const overflowWarnings = overflowMessages(overflow);
  if (!options || options.mode === "full") {
    const direction = options && options.direction !== "AUTO" ? options.direction : doc.direction;
    const layout = await layoutCandidate(doc, { direction, wrap: false, tight: content.detail === "compact", dense: content.detail === "compact", detail: content.detail }, content);
    return {
      layout,
      quality: measureLayoutQuality(layout),
      directionUsed: direction,
      warnings: overflowWarnings,
      overflowMoved: overflow.length,
    };
  }

  const target = options.targetAspect ?? 16 / 9;
  const directions: ("RIGHT" | "DOWN")[] = options.direction === "AUTO" ? ["RIGHT", "DOWN"] : [options.direction];
  type Scored = { report: LayoutReport; score: number[] };
  let best: Scored | undefined;
  let index = 0;

  for (const direction of directions) {
    for (const tight of [false, true]) {
      for (const wrap of [false, true]) {
        const dense = content.detail === "compact";
        const layout = await layoutCandidate(doc, { direction, wrap, tight: tight || dense, dense, targetAspect: target, detail: content.detail }, content);
        const quality = measureLayoutQuality(layout);
        index++;
        // Candidates with unrouted edges are never preferred over complete ones.
        // Visible defects (crossings, covered group labels) outrank aspect closeness, which is best-effort.
        const score = [
          quality.missingRoutes,
          quality.edgeNodeCrossings,
          quality.edgeGroupLabelOverlaps,
          Math.round(Math.abs(Math.log(quality.aspect / target)) * 1000),
          layout.width * layout.height,
          index,
        ];
        const candidate: Scored = {
          report: { layout, quality, directionUsed: direction, warnings: [...overflowWarnings], overflowMoved: overflow.length },
          score,
        };
        if (!best || compareScores(candidate.score, best.score) < 0) best = candidate;
      }
    }
  }

  const chosen = best!.report;
  const error = Math.abs(chosen.quality.aspect / target - 1);
  if (error > ASPECT_WARNING_TOLERANCE) {
    chosen.warnings.push(
      `requested aspect ${target.toFixed(2)}:1, achieved ${chosen.quality.aspect.toFixed(2)}:1 (the graph is too linear to reshape; try --layout full, a different --direction, or fewer nodes per group)`,
    );
  }
  return chosen;
}

function overflowMessages(overflow: OverflowItem[]): string[] {
  const counts = new Map<string, number>();
  for (const item of overflow) counts.set(item.nodeId, (counts.get(item.nodeId) ?? 0) + 1);
  return [...counts.entries()].map(
    ([nodeId, count]) =>
      `${count} item${count === 1 ? "" : "s"} moved to the legend in "${nodeId}" (use --detail expanded or shorten the text)`,
  );
}

function compareScores(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    const diff = a[i]! - b[i]!;
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * @summary Computes deterministic hierarchical layout geometry and orthogonal edge routes.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export async function solveLayout(doc: ArchDocument): Promise<LayoutGraph> {
  // Ref: SPEC-001 [BR-05]
  return (await solveLayoutWithReport(doc)).layout;
}
