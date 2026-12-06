// Prints layout quality counters and solve/render timings for every example and template.
// Developer tool (SPEC-007 BR-07, SPEC-008 performance): run with `bun run scripts/quality-report.ts [normal|expanded]`.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderArchitecture } from "../src/core/pipeline.ts";
import { solveLayoutWithReport } from "../src/core/layout/elk-solver.ts";
import { parseArchDocument } from "../src/core/schema/parser.ts";
import type { DetailLevel } from "../src/core/schema/types.ts";

const root = join(import.meta.dir, "..", "examples");
const files = [root, join(root, "templates")].flatMap((dir) =>
  readdirSync(dir).filter((name) => name.endsWith(".arch.json")).map((name) => join(dir, name)),
);
const details: DetailLevel[] = process.argv[2] ? [process.argv[2] as DetailLevel] : ["normal", "expanded"];
const notesMode = (process.argv[3] ?? "below") as "below" | "markers" | "attached" | "hidden";

for (const file of files) {
  const parsed = parseArchDocument(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.ok) continue;
  for (const detail of details) {
    const t0 = performance.now();
    const report = await solveLayoutWithReport(parsed.document, {
      mode: "full", direction: parsed.document.direction, aspect: undefined, targetAspect: undefined,
      maxWidth: undefined, maxHeight: undefined, detail, notes: notesMode,
    } as never);
    const solveMs = performance.now() - t0;
    const t1 = performance.now();
    await renderArchitecture(JSON.parse(readFileSync(file, "utf8")), { format: "svg", layout: { detail, notes: notesMode } });
    const totalMs = performance.now() - t1;
    const q = report.quality;
    console.log(
      `${file.split(/[\/]/).slice(-2).join("/").padEnd(40)} ${detail.padEnd(9)} ` +
        `nodes=${String(parsed.document.nodes.length).padStart(2)} ${report.layout.width}x${report.layout.height} ` +
        `nodeX=${q.edgeNodeCrossings} grpX=${q.edgeGroupCrossings} pillX=${q.edgeGroupLabelOverlaps} ` +
        `solve=${solveMs.toFixed(0)}ms svg=${totalMs.toFixed(0)}ms`,
    );
  }
}
process.exit(0);
