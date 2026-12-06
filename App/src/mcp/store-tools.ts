// Registers MCP tools for generation history and custom themes on top of the store adapters.
// Every failure becomes an actionable isError result; the server never crashes (SPEC-002 [NR-03]).

import { writeFileSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { GenerationOptions } from "../core/history/history.ts";
import { ArchValidationError, renderArchitecture } from "../core/pipeline.ts";
import { buildGeneratedTheme } from "../core/themes/generate.ts";
import { listThemes } from "../core/themes/registry.ts";
import { resolveTheme } from "../core/themes/theme-file.ts";
import { loadSettings } from "../store/config.ts";
import { ensureParentDir } from "../store/files.ts";
import { getGeneration, listGenerations, recordGeneration } from "../store/history-store.ts";
import { loadCustomThemes, saveTheme } from "../store/theme-store.ts";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (value: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
const failure = (message: string): ToolResult => ({ isError: true, content: [{ type: "text", text: message }] });

/**
 * @summary Registers list_generations, get_generation, rerender_generation, save_theme and get_theme.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function registerStoreTools(server: McpServer): void {
  // Ref: SPEC-005 [BR-08]
  server.registerTool(
    "list_generations",
    {
      title: "List Generations",
      description: "Lists recent diagram generations (id, title, theme, format, date) so one can be reopened or re-rendered.",
      inputSchema: { limit: z.number().int().min(1).max(200).optional() },
    },
    async ({ limit }) => ok({ generations: listGenerations(loadSettings(), limit ?? 20) }),
  );

  server.registerTool(
    "get_generation",
    {
      title: "Get Generation",
      description: "Returns the stored document (IR) and options of a generation (id or \"latest\") so it can be edited and re-rendered.",
      inputSchema: { id: z.string().min(1).describe('Generation id or "latest"') },
    },
    async ({ id }) => {
      const found = getGeneration(loadSettings(), id);
      return found.ok ? ok(found.record) : failure(found.error);
    },
  );

  server.registerTool(
    "rerender_generation",
    {
      title: "Re-render Generation",
      description: "Re-renders a stored generation with another theme, format or scale, without resending the document.",
      inputSchema: {
        id: z.string().min(1).describe('Generation id or "latest"'),
        outputPath: z.string().min(1).describe("Target file path ending in .svg or .png"),
        theme: z.string().optional(),
        format: z.enum(["svg", "png"]).optional(),
        scale: z.number().min(1).max(4).optional(),
      },
    },
    async ({ id, outputPath, theme, format, scale }) => {
      const settings = loadSettings();
      const found = getGeneration(settings, id);
      if (!found.ok) return failure(found.error);
      const stored = found.record.options;
      const effectiveFormat = format ?? (outputPath.toLowerCase().endsWith(".png") ? "png" : "svg");
      const options: GenerationOptions = { ...stored, theme: theme ?? stored.theme, format: effectiveFormat, scale: scale ?? stored.scale };
      try {
        const custom = loadCustomThemes(settings);
        const result = await renderArchitecture(found.record.document, {
          theme: options.theme,
          customThemes: custom.themes,
          format: options.format,
          scale: options.scale,
          layout: options.layout,
          maxMegapixels: options.maxMegapixels,
        });
        ensureParentDir(outputPath);
        if (effectiveFormat === "png" && result.png) writeFileSync(outputPath, result.png);
        else writeFileSync(outputPath, result.svg, "utf8");
        let newId = found.record.id;
        if (settings.history) {
          try {
            newId = (await recordGeneration(settings, { document: found.record.document, options, source: "mcp", outputPath })).id;
          } catch {
            /* history problems never fail a render (SPEC-005 [NR-06]) */
          }
        }
        return ok({ outputPath, from: found.record.id, id: newId, width: result.width, height: result.height, warnings: result.warnings });
      } catch (err) {
        return failure(err instanceof ArchValidationError || err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "save_theme",
    {
      title: "Save Custom Theme",
      description:
        'Validates and saves a custom theme: { name, extends?, description?, tokens }. Use get_theme to start from an existing theme. Example: { "name": "ocean", "extends": "aws-dark", "tokens": { "canvasBg": "#06202B" } }',
      inputSchema: { theme: z.record(z.string(), z.unknown()), overwrite: z.boolean().optional() },
    },
    async ({ theme, overwrite }) => {
      const saved = saveTheme(loadSettings(), theme, overwrite ?? false);
      return saved.ok ? ok({ saved: theme.name, path: saved.path }) : failure(`Invalid theme: ${saved.errors.join("; ")}`);
    },
  );

  server.registerTool(
    "generate_theme",
    {
      title: "Generate Theme From Palette",
      description:
        "Derives a complete, contrast-safe theme from a few colors and saves it as a custom theme. Required: mode (light|dark), bg, text, accent (hex). Optional: surface, border, muted, warn.",
      inputSchema: {
        name: z.string().min(2),
        palette: z.record(z.string(), z.string()),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ name, palette, overwrite }) => {
      const built = buildGeneratedTheme(name, palette);
      if (!built.ok) return failure(`Invalid palette: ${built.errors.join("; ")}`);
      const saved = saveTheme(loadSettings(), built.theme, overwrite ?? false);
      return saved.ok ? ok({ saved: name, path: saved.path }) : failure(`Invalid theme: ${saved.errors.join("; ")}`);
    },
  );

  server.registerTool(
    "get_theme",
    {
      title: "Get Theme",
      description: "Returns the complete tokens of a built-in or custom theme, to use as a starting point.",
      inputSchema: { name: z.string().min(1) },
    },
    async ({ name }) => {
      const custom = loadCustomThemes(loadSettings());
      const resolved = resolveTheme(name, custom.themes);
      if (!resolved.ok) return failure(`${resolved.error}. Available: ${[...listThemes(), ...custom.themes.map((t) => t.name)].join(", ")}`);
      const { name: _name, ...tokens } = resolved.tokens;
      return ok({ name, tokens });
    },
  );
}
