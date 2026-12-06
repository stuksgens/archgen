// Executes "archgen render": reads input or a stored generation, renders, writes output and records history.
// History failures never fail the render (SPEC-005 [NR-06]); they only emit a warning.

import { readFileSync, writeFileSync } from "node:fs";
import type { GenerationOptions } from "../core/history/history.ts";
import { ArchValidationError, renderArchitecture } from "../core/pipeline.ts";
import type { ArchDocument } from "../core/schema/types.ts";
import { parseArchDocument } from "../core/schema/parser.ts";
import { loadSettings } from "../store/config.ts";
import { ensureParentDir } from "../store/files.ts";
import { getGeneration, recordGeneration } from "../store/history-store.ts";
import { loadCustomThemes } from "../store/theme-store.ts";
import type { CliCommand } from "./args.ts";

type RenderCommand = Extract<CliCommand, { kind: "render" }>;

// Ref: SPEC-008 [BR-10] — only mentions detail/callouts when they differ from the defaults.
function describeContent(detail: string, callouts: number): string {
  const parts: string[] = [];
  if (detail !== "normal") parts.push(`detail ${detail}`);
  if (callouts > 0) parts.push(`${callouts} callout${callouts === 1 ? "" : "s"}`);
  return parts.length > 0 ? `, ${parts.join(", ")}` : "";
}

function loadInput(command: RenderCommand): { raw: unknown; stored?: GenerationOptions; fromId?: string } | { error: string } {
  const settings = loadSettings();
  if (command.from) {
    // Ref: SPEC-005 [BR-04]
    const found = getGeneration(settings, command.from);
    if (!found.ok) return { error: found.error };
    return { raw: found.record.document, stored: found.record.options, fromId: found.record.id };
  }
  const path = command.inputPath!;
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    return { error: `Error reading "${path}": ${err instanceof Error ? err.message : String(err)}` };
  }
  try {
    return { raw: JSON.parse(text) };
  } catch (err) {
    return { error: `Invalid JSON syntax in "${path}": ${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * @summary Runs the render command end to end and returns the process exit code.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export async function runRender(command: RenderCommand): Promise<number> {
  // Ref: SPEC-001 [BR-08], SPEC-005 [BR-01, BR-04, NR-06]
  const settings = loadSettings();
  const input = loadInput(command);
  if ("error" in input) {
    console.error(input.error);
    return 1;
  }

  const custom = loadCustomThemes(settings);
  const stored = input.stored;
  const options: GenerationOptions = {
    theme: command.theme ?? stored?.theme ?? "",
    format: command.format,
    scale: command.scaleExplicit || !stored ? command.scale : stored.scale,
    layout: { ...stored?.layout, ...command.layout },
    maxMegapixels: command.maxMegapixels ?? stored?.maxMegapixels,
  };

  try {
    const result = await renderArchitecture(input.raw, {
      theme: options.theme || undefined,
      customThemes: custom.themes,
      format: options.format,
      scale: options.scale,
      layout: options.layout,
      maxMegapixels: options.maxMegapixels,
    });

    ensureParentDir(command.outputPath);
    if (command.format === "png" && result.png) writeFileSync(command.outputPath, result.png);
    else writeFileSync(command.outputPath, result.svg, "utf8");

    for (const warning of [...custom.warnings, ...result.warnings]) console.error(`Warning: ${warning}`);
    const suffix = input.fromId ? ` from ${input.fromId}` : "";
    console.log(
      `Generated ${command.outputPath} (${command.format.toUpperCase()}, ${result.width}x${result.height}${describeContent(result.detail, result.calloutCount)})${suffix}`,
    );
    await recordSafely(command, options, input.raw, result.themeUsed);
    return 0;
  } catch (err) {
    console.error(err instanceof ArchValidationError ? err.message : `Render failed: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

async function recordSafely(command: RenderCommand, options: GenerationOptions, raw: unknown, themeUsed: string): Promise<void> {
  const settings = loadSettings();
  if (command.noHistory || !settings.history) return;
  try {
    const parsed = parseArchDocument(raw);
    if (!parsed.ok) return;
    const document: ArchDocument = parsed.document;
    await recordGeneration(settings, {
      document,
      options: { ...options, theme: themeUsed },
      source: "cli",
      outputPath: command.outputPath,
    });
  } catch (err) {
    console.error(`Warning: history not saved (${err instanceof Error ? err.message : String(err)})`);
  }
}
