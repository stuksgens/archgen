// Pure model of the generation history: canonical hashing, identity, retention and id validation.
// The store layer persists these records; nothing here touches disk, network or the clock.

import type { LayoutOptions } from "../layout/options.ts";
import type { ArchDocument, OutputFormat } from "../schema/types.ts";

// Ref: SPEC-005 [BR-01, BR-02, BR-06a, BR-15]
export interface GenerationOptions {
  theme: string;
  format: OutputFormat;
  scale: number;
  layout?: LayoutOptions;
  maxMegapixels?: number;
}

export interface GenerationRecord {
  schemaVersion: 1;
  id: string;
  createdAt: string;
  lastUsedAt: string;
  source: "cli" | "mcp";
  title: string;
  options: GenerationOptions;
  document: ArchDocument;
  outputPath?: string;
}

export interface HistoryIndexEntry {
  id: string;
  createdAt: string;
  lastUsedAt: string;
  title: string;
  theme: string;
  format: OutputFormat;
  source: "cli" | "mcp";
}

export const DEFAULT_HISTORY_MAX = 200;
export const DEFAULT_HISTORY_MAX_MB = 50;
const ID_PATTERN = /^[a-f0-9]{4,12}$/;

/**
 * @summary Serializes a value as JSON with recursively sorted keys and no undefined fields.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function canonicalize(value: unknown): string {
  // Ref: SPEC-005 [BR-02]
  const normalize = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(normalize);
    if (input !== null && typeof input === "object") {
      const entries = Object.entries(input as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      return Object.fromEntries(entries.map(([k, v]) => [k, normalize(v)]));
    }
    return input;
  };
  return JSON.stringify(normalize(value));
}

/**
 * @summary Computes the stable 12-hex generation id from the validated document and effective options.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export async function generationId(document: ArchDocument, options: GenerationOptions): Promise<string> {
  // Ref: SPEC-005 [BR-02]
  const bytes = new TextEncoder().encode(canonicalize({ document, options }));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
}

/**
 * @summary Tells whether a reference is "latest" or a safe hex id (blocks path traversal).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function isValidGenerationRef(ref: string): boolean {
  // Ref: SPEC-005 [NR-03]
  return ref === "latest" || ID_PATTERN.test(ref);
}

export interface RetentionLimits {
  maxEntries: number;
  maxBytes: number;
}

/**
 * @summary Chooses which entries to keep (most recently used first) within the entry and byte limits.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function pruneIndex(
  index: readonly HistoryIndexEntry[],
  sizes: ReadonlyMap<string, number>,
  limits: RetentionLimits,
): { keep: HistoryIndexEntry[]; drop: string[] } {
  // Ref: SPEC-005 [BR-06a, BR-15]
  const ordered = sortByRecency(index);
  const keep: HistoryIndexEntry[] = [];
  const drop: string[] = [];
  let bytes = 0;
  for (const entry of ordered) {
    const size = sizes.get(entry.id) ?? 0;
    const fits = keep.length < limits.maxEntries && bytes + size <= limits.maxBytes;
    // The newest entry is always kept so a single oversized diagram is never lost right after rendering.
    if (fits || keep.length === 0) {
      keep.push(entry);
      bytes += size;
    } else {
      drop.push(entry.id);
    }
  }
  return { keep, drop };
}

/**
 * @summary Sorts index entries from most to least recently used (ties broken by id for determinism).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function sortByRecency(index: readonly HistoryIndexEntry[]): HistoryIndexEntry[] {
  return [...index].sort((a, b) =>
    a.lastUsedAt === b.lastUsedAt ? (a.id < b.id ? -1 : 1) : a.lastUsedAt < b.lastUsedAt ? 1 : -1,
  );
}

/**
 * @summary Builds the lightweight index entry for a record.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function toIndexEntry(record: GenerationRecord): HistoryIndexEntry {
  return {
    id: record.id,
    createdAt: record.createdAt,
    lastUsedAt: record.lastUsedAt,
    title: record.title,
    theme: record.options.theme,
    format: record.options.format,
    source: record.source,
  };
}
