// Persists generation records (IR + options, never images) under <root>/history with atomic writes.
// Tolerates corruption and retention limits; failures are reported by the caller as warnings, never as render errors.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  generationId,
  isValidGenerationRef,
  pruneIndex,
  sortByRecency,
  toIndexEntry,
  type GenerationOptions,
  type GenerationRecord,
  type HistoryIndexEntry,
} from "../core/history/history.ts";
import type { ArchDocument } from "../core/schema/types.ts";
import type { StoreSettings } from "./config.ts";

const RECORD_FILE = /^([a-f0-9]{12})\.json$/;

function historyDir(settings: StoreSettings): string {
  return join(settings.root, "history");
}

function writeAtomic(file: string, content: string): void {
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, content, "utf8");
  renameSync(temp, file);
}

function readRecord(dir: string, id: string): GenerationRecord | undefined {
  try {
    const record = JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")) as GenerationRecord;
    return record.schemaVersion === 1 && record.id === id ? record : undefined;
  } catch {
    return undefined;
  }
}

/** Rebuilds the index from the record files, skipping corrupt ones (tolerant of a missing/broken index.json). */
function loadIndex(dir: string): HistoryIndexEntry[] {
  try {
    const parsed = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")) as HistoryIndexEntry[];
    if (Array.isArray(parsed)) return parsed;
  } catch {
    /* fall through to a rebuild */
  }
  if (!existsSync(dir)) return [];
  const entries: HistoryIndexEntry[] = [];
  for (const name of readdirSync(dir)) {
    const match = RECORD_FILE.exec(name);
    const record = match ? readRecord(dir, match[1]!) : undefined;
    if (record) entries.push(toIndexEntry(record));
  }
  return entries;
}

function saveIndex(dir: string, index: HistoryIndexEntry[]): void {
  writeAtomic(join(dir, "index.json"), JSON.stringify(sortByRecency(index), null, 2) + "\n");
}

function sizeOf(dir: string, id: string): number {
  try {
    return statSync(join(dir, `${id}.json`)).size;
  } catch {
    return 0;
  }
}

function applyRetention(settings: StoreSettings, dir: string, index: HistoryIndexEntry[]): HistoryIndexEntry[] {
  // Ref: SPEC-005 [BR-06a, BR-15]
  const sizes = new Map(index.map((entry) => [entry.id, sizeOf(dir, entry.id)]));
  const { keep, drop } = pruneIndex(index, sizes, {
    maxEntries: settings.historyMax,
    maxBytes: Math.floor(settings.historyMaxMb * 1024 * 1024),
  });
  for (const id of drop) rmSync(join(dir, `${id}.json`), { force: true });
  return keep;
}

/**
 * @summary Stores a successful generation (deduplicated by content id) and applies retention.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export async function recordGeneration(
  settings: StoreSettings,
  input: { document: ArchDocument; options: GenerationOptions; source: "cli" | "mcp"; outputPath?: string },
  now: Date = new Date(),
): Promise<{ id: string; created: boolean }> {
  // Ref: SPEC-005 [BR-01, BR-02]
  const dir = historyDir(settings);
  mkdirSync(dir, { recursive: true });
  const id = await generationId(input.document, input.options);
  const stamp = now.toISOString();
  const existing = readRecord(dir, id);
  const record: GenerationRecord = existing
    ? { ...existing, lastUsedAt: stamp, outputPath: input.outputPath ?? existing.outputPath }
    : {
        schemaVersion: 1,
        id,
        createdAt: stamp,
        lastUsedAt: stamp,
        source: input.source,
        title: input.document.title,
        options: input.options,
        document: input.document,
        outputPath: input.outputPath,
      };
  writeAtomic(join(dir, `${id}.json`), JSON.stringify(record, null, 2) + "\n");
  const others = loadIndex(dir).filter((entry) => entry.id !== id);
  saveIndex(dir, applyRetention(settings, dir, [...others, toIndexEntry(record)]));
  return { id, created: existing === undefined };
}

/**
 * @summary Lists history entries from the most to the least recently used.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function listGenerations(settings: StoreSettings, limit?: number): HistoryIndexEntry[] {
  // Ref: SPEC-005 [BR-03]
  const sorted = sortByRecency(loadIndex(historyDir(settings)));
  return limit === undefined ? sorted : sorted.slice(0, limit);
}

/**
 * @summary Loads a record by id or "latest"; returns an actionable error listing recent ids when missing.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function getGeneration(settings: StoreSettings, ref: string): { ok: true; record: GenerationRecord } | { ok: false; error: string } {
  // Ref: SPEC-005 [BR-04, NR-03]
  if (!isValidGenerationRef(ref)) return { ok: false, error: `Invalid generation id "${ref}" (use a hex id or "latest")` };
  const dir = historyDir(settings);
  const index = sortByRecency(loadIndex(dir));
  const id = ref === "latest" ? index[0]?.id : ref;
  const recent = index.slice(0, 5).map((entry) => entry.id).join(", ") || "none";
  if (!id) return { ok: false, error: "History is empty. Render a diagram first." };
  const full = id.length === 12 ? id : index.find((entry) => entry.id.startsWith(id))?.id;
  const record = full ? readRecord(dir, full) : undefined;
  if (!record) return { ok: false, error: `Generation "${ref}" not found or unreadable. Recent: ${recent}` };
  return { ok: true, record };
}

/**
 * @summary Deletes one generation by id; returns false when it does not exist.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function deleteGeneration(settings: StoreSettings, ref: string): boolean {
  // Ref: SPEC-005 [BR-03, NR-03]
  const found = getGeneration(settings, ref);
  if (!found.ok) return false;
  const dir = historyDir(settings);
  rmSync(join(dir, `${found.record.id}.json`), { force: true });
  saveIndex(dir, loadIndex(dir).filter((entry) => entry.id !== found.record.id));
  return true;
}

/**
 * @summary Removes every record (clear) or only those unused for more than `olderThanDays` (prune); returns the count.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function clearGenerations(settings: StoreSettings, olderThanDays?: number, now: Date = new Date()): number {
  // Ref: SPEC-005 [BR-03, BR-15b]
  const dir = historyDir(settings);
  const index = loadIndex(dir);
  const cutoff = olderThanDays === undefined ? undefined : now.getTime() - olderThanDays * 86_400_000;
  const doomed = index.filter((entry) => cutoff === undefined || new Date(entry.lastUsedAt).getTime() < cutoff);
  for (const entry of doomed) rmSync(join(dir, `${entry.id}.json`), { force: true });
  const gone = new Set(doomed.map((entry) => entry.id));
  if (existsSync(dir)) saveIndex(dir, index.filter((entry) => !gone.has(entry.id)));
  return doomed.length;
}

/**
 * @summary Reports how many bytes the history occupies on disk.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function historyDiskUsage(settings: StoreSettings): number {
  // Ref: SPEC-005 [BR-15b]
  const dir = historyDir(settings);
  return loadIndex(dir).reduce((sum, entry) => sum + sizeOf(dir, entry.id), 0);
}
