// Places notes next to the node or group they annotate by letting ELK reserve the space (SPEC-007 BR-08).
// Each attached note becomes a pseudo node linked to its target by a hidden edge, so nothing can overlap it.

import type { ElkExtendedEdge, ElkNode } from "elkjs";
import type { ArchDocument, ArchNote, LayoutNote, Point } from "../schema/types.ts";
import { measureNoteBox } from "./measure.ts";

export const NOTE_NODE_PREFIX = "__note:";
export const NOTE_EDGE_PREFIX = "__note-edge:";
const ATTACHED_NOTE_WIDTH = 240;

/**
 * @summary Selects the notes that can be attached: they name an existing node or group as target.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function splitAttachableNotes(doc: ArchDocument): { attached: ArchNote[]; rest: ArchNote[] } {
  // Ref: SPEC-007 [BR-08]
  const targets = new Set<string>([...doc.nodes.map((n) => n.id), ...doc.groups.map((g) => g.id)]);
  const attached: ArchNote[] = [];
  const rest: ArchNote[] = [];
  for (const note of doc.notes) (note.attachTo !== undefined && targets.has(note.attachTo) ? attached : rest).push(note);
  return { attached, rest };
}

/**
 * @summary Returns the ELK pseudo node (reserved space) and hidden edge that keep a note next to its target.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function noteElkParts(note: ArchNote): { node: ElkNode; edge: ElkExtendedEdge } {
  // Ref: SPEC-007 [BR-08]
  const box = measureNoteBox(note, ATTACHED_NOTE_WIDTH);
  return {
    node: { id: `${NOTE_NODE_PREFIX}${note.id}`, width: box.width, height: box.height },
    edge: { id: `${NOTE_EDGE_PREFIX}${note.id}`, sources: [note.attachTo!], targets: [`${NOTE_NODE_PREFIX}${note.id}`] },
  };
}

/**
 * @summary Reads the solved pseudo nodes back as absolute LayoutNotes with a dotted connector to the target.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function collectAttachedNotes(
  laidOut: ElkNode,
  attached: ArchNote[],
  rootOffset: Point,
  routeOf: (edge: ElkNode["edges"] extends (infer E)[] | undefined ? E : never) => Point[],
): LayoutNote[] {
  // Ref: SPEC-007 [BR-08]
  const found = new Map<string, { x: number; y: number; width: number; height: number }>();
  const walk = (node: ElkNode, offX: number, offY: number): void => {
    for (const child of node.children ?? []) {
      const x = offX + (child.x ?? 0);
      const y = offY + (child.y ?? 0);
      if (child.id.startsWith(NOTE_NODE_PREFIX)) found.set(child.id.slice(NOTE_NODE_PREFIX.length), { x, y, width: child.width ?? 0, height: child.height ?? 0 });
      else walk(child, x, y);
    }
  };
  walk(laidOut, rootOffset.x, rootOffset.y);

  const routes = new Map<string, Point[]>();
  for (const edge of laidOut.edges ?? []) {
    if (edge.id.startsWith(NOTE_EDGE_PREFIX)) routes.set(edge.id.slice(NOTE_EDGE_PREFIX.length), routeOf(edge));
  }

  const notes: LayoutNote[] = [];
  for (const note of attached) {
    const box = found.get(note.id);
    if (!box) continue;
    const connector = routes.get(note.id);
    notes.push({
      id: note.id,
      title: note.title,
      text: note.text,
      attachTo: note.attachTo,
      ...box,
      ...(connector && connector.length >= 2 ? { connector } : {}),
    });
  }
  return notes;
}
