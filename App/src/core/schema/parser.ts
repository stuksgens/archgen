// Validates raw JSON inputs into normalized ArchDocument structures using Zod and graph checks.
// Enforces unique IDs, valid edge/group references, and acyclic container hierarchies.

import { z } from "zod";
import { normalizeDirection } from "../layout/options.ts";
import type { ArchDocument, ArchGroup } from "./types.ts";

// Ref: SPEC-001 [BR-01]
const groupSchema = z.object({
  id: z.string().min(1, "group id must be non-empty"),
  label: z.string().min(1, "group label must be non-empty"),
  icon: z.string().min(1).optional(),
  parentId: z.string().min(1).optional(),
});

const nodeSchema = z.object({
  id: z.string().min(1, "node id must be non-empty"),
  label: z.string().min(1, "node label must be non-empty"),
  sublabel: z.string().min(1).optional(),
  icon: z.string().min(1).optional(),
  groupId: z.string().min(1).optional(),
  badge: z.string().min(1).optional(),
  // Ref: SPEC-008 [BR-01, BR-02]
  values: z
    .array(
      z.object({
        label: z.string().min(1, "value label must be non-empty").max(24, "value label: at most 24 characters"),
        value: z.string().min(1, "value must be non-empty").max(40, "value: at most 40 characters"),
      }),
    )
    .max(6, "at most 6 items")
    .optional(),
  points: z
    .array(z.string().min(1, "point must be non-empty").max(120, "point: at most 120 characters"))
    .max(5, "at most 5 items")
    .optional(),
});

const edgeSchema = z.object({
  id: z.string().min(1).optional(),
  from: z.string().min(1, "edge.from must be non-empty"),
  to: z.string().min(1, "edge.to must be non-empty"),
  label: z.string().min(1).optional(),
  style: z.enum(["solid", "dashed"]).optional(),
  bidirectional: z.boolean().optional(),
});

const noteSchema = z.object({
  id: z.string().min(1, "note id must be non-empty"),
  title: z.string().min(1).max(80, "note title: at most 80 characters").optional(),
  text: z.string().min(1, "note text must be non-empty").max(1000, "note text: at most 1000 characters"),
  attachTo: z.string().min(1).optional(),
});

// Ref: SPEC-008 [BR-13] — the author (or the AI) explains terms; nothing is guessed by ArchGen.
const glossarySchema = z.object({
  term: z.string().min(1, "glossary term must be non-empty").max(24, "glossary term: at most 24 characters"),
  meaning: z.string().min(1, "glossary meaning must be non-empty").max(160, "glossary meaning: at most 160 characters"),
});

// Ref: SPEC-007 [BR-01] — shape only; ranges and cross-field rules are enforced by resolveLayoutOptions.
const layoutSchema = z
  .object({
    mode: z.enum(["full", "contained"]).optional(),
    aspect: z.union([z.number(), z.string()]).optional(),
    maxWidth: z.number().optional(),
    maxHeight: z.number().optional(),
    direction: z.preprocess(normalizeDirection, z.enum(["RIGHT", "DOWN", "AUTO"])).optional(),
    glossary: z.enum(["show", "hidden"]).optional(),
    // Ref: SPEC-008 [BR-03, BR-05]
    detail: z.enum(["compact", "normal", "expanded"]).optional(),
    notes: z.enum(["attached", "below", "markers", "hidden"]).optional(),
  })
  .strict();

const archDocumentSchema = z.object({
  title: z.string().min(1, "title is required"),
  subtitle: z.string().min(1).optional(),
  direction: z.preprocess(normalizeDirection, z.enum(["RIGHT", "DOWN"])).default("RIGHT"),
  theme: z.string().min(1).max(41).default("aws-light"),
  groups: z.array(groupSchema).default([]),
  nodes: z.array(nodeSchema).min(1, "at least one node is required"),
  edges: z.array(edgeSchema).default([]),
  notes: z.array(noteSchema).default([]),
  glossary: z.array(glossarySchema).max(20, "glossary: at most 20 entries").optional(),
  layout: layoutSchema.optional(),
});

export type ParseResult =
  | { ok: true; document: ArchDocument }
  | { ok: false; errors: string[] };

function detectGroupCycles(groups: ArchGroup[]): string[] {
  const parentMap = new Map<string, string | undefined>();
  for (const group of groups) {
    parentMap.set(group.id, group.parentId);
  }

  const errors: string[] = [];
  const reported = new Set<string>();

  for (const group of groups) {
    const visited = new Set<string>([group.id]);
    let current = group.parentId;
    while (current !== undefined) {
      if (visited.has(current)) {
        if (!reported.has(current)) {
          errors.push(`groups.${group.id}.parentId: cycle detected involving group "${current}"`);
          reported.add(current);
        }
        break;
      }
      visited.add(current);
      current = parentMap.get(current);
    }
  }

  return errors;
}

function validateReferences(doc: ArchDocument): string[] {
  const errors: string[] = [];
  const allIds = new Set<string>();
  const groupIds = new Set<string>();

  // Ref: SPEC-001 [BR-02]
  for (const group of doc.groups) {
    if (allIds.has(group.id)) {
      errors.push(`groups.${group.id}: duplicate identifier "${group.id}"`);
    }
    allIds.add(group.id);
    groupIds.add(group.id);
  }

  for (const node of doc.nodes) {
    if (allIds.has(node.id)) {
      errors.push(`nodes.${node.id}: duplicate identifier "${node.id}"`);
    }
    allIds.add(node.id);
  }

  for (const group of doc.groups) {
    if (group.parentId !== undefined && !groupIds.has(group.parentId)) {
      errors.push(`groups.${group.id}.parentId: unknown group "${group.parentId}"`);
    }
  }

  for (const node of doc.nodes) {
    if (node.groupId !== undefined && !groupIds.has(node.groupId)) {
      errors.push(`nodes.${node.id}.groupId: unknown group "${node.groupId}"`);
    }
  }

  for (let i = 0; i < doc.edges.length; i++) {
    const edge = doc.edges[i]!;
    if (!allIds.has(edge.from)) {
      errors.push(`edges[${i}].from: unknown target "${edge.from}"`);
    }
    if (!allIds.has(edge.to)) {
      errors.push(`edges[${i}].to: unknown target "${edge.to}"`);
    }
  }

  const terms = new Set<string>();
  for (const entry of doc.glossary ?? []) {
    const key = entry.term.toLowerCase();
    if (terms.has(key)) errors.push(`glossary.${entry.term}: duplicate term`);
    terms.add(key);
  }

  for (const note of doc.notes) {
    if (note.attachTo !== undefined && !allIds.has(note.attachTo)) {
      errors.push(`notes.${note.id}.attachTo: unknown target "${note.attachTo}"`);
    }
  }

  errors.push(...detectGroupCycles(doc.groups));
  return errors;
}

/**
 * @summary Parses and validates an unknown input payload into a normalized ArchDocument.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function parseArchDocument(input: unknown): ParseResult {
  // Ref: SPEC-001 [BR-01, BR-02]
  const parsed = archDocumentSchema.safeParse(input);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "root";
      return `${path}: ${issue.message}`;
    });
    return { ok: false, errors };
  }

  const document: ArchDocument = parsed.data;
  const refErrors = validateReferences(document);
  if (refErrors.length > 0) {
    return { ok: false, errors: refErrors };
  }

  return { ok: true, document };
}

