// Exposes the ArchGen Core Engine over the Model Context Protocol (MCP) stdio transport.
// Provides typed tools for diagram rendering, theme discovery, and icon catalog lookup.

import { writeFileSync } from "node:fs";
import PACKAGE_JSON from "../../package.json";
import { ensureParentDir } from "../store/files.ts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { describeOptions } from "../core/options-catalog.ts";
import { ArchValidationError, renderArchitecture } from "../core/pipeline.ts";
import type { OutputFormat } from "../core/schema/types.ts";
import { listIcons } from "../core/themes/icons.ts";
import { searchLucideIcons } from "../core/themes/lucide-icons.ts";
import { listThemes } from "../core/themes/registry.ts";
import { loadSettings } from "../store/config.ts";
import { recordGeneration } from "../store/history-store.ts";
import { loadCustomThemes } from "../store/theme-store.ts";
import { parseArchDocument } from "../core/schema/parser.ts";
import { registerStoreTools } from "./store-tools.ts";

const SERVER_VERSION: string = PACKAGE_JSON.version;

function inferOutputFormat(outputPath: string, explicit?: OutputFormat): OutputFormat {
  if (explicit) return explicit;
  return outputPath.toLowerCase().endsWith(".png") ? "png" : "svg";
}

/**
 * @summary Registers the render_architecture_diagram tool (validate, layout, write SVG/PNG, record history).
 * @pure false
 * @side-effect Disk, State
 * @sensitive false
 */
function registerRenderTool(server: McpServer): void {
  // Ref: SPEC-002 [BR-01, BR-02], SPEC-005 [BR-01, NR-06]
  server.registerTool(
    "render_architecture_diagram",
    {
      title: "Render Architecture Diagram",
      description:
        "Validates a canonical ArchGen JSON document, computes deterministic ELK layout, and writes a high-resolution SVG or PNG diagram to outputPath.",
      inputSchema: {
        document: z.record(z.string(), z.unknown()).describe("Canonical ArchGen JSON document"),
        outputPath: z.string().min(1).describe("Target file path ending in .svg or .png"),
        theme: z.string().optional().describe("Optional theme override (built-in or custom; see list_themes)"),
        format: z.enum(["svg", "png"]).optional().describe("Optional explicit output format"),
        scale: z.number().min(1).max(4).optional().describe("PNG DPI scale factor (1-4, default 2)"),
        layout: z
          .object({
            mode: z.enum(["full", "contained"]).optional().describe("full (default) keeps any size; contained reshapes toward aspect"),
            aspect: z.union([z.number(), z.string()]).optional().describe('Target ratio: "16:9", "4:3", "1:1", "wide", "standard", "square" or a number'),
            maxWidth: z.number().int().min(320).max(16384).optional().describe("Output width limit in px (scales down, never distorts)"),
            maxHeight: z.number().int().min(320).max(16384).optional().describe("Output height limit in px"),
            direction: z.string().optional().describe("Flow direction: horizontal (RIGHT), vertical (DOWN) or auto; AUTO tries both in contained mode"),
            glossary: z.enum(["show", "hidden"]).optional().describe("Show (default) or hide the document glossary panel"),
            detail: z.enum(["compact", "normal", "expanded"]).optional().describe("Card detail: compact (icon+title), normal (default, up to 2 values), expanded (all values and points)"),
            notes: z.enum(["attached", "below", "markers", "hidden"]).optional().describe("Notes: below (default), attached (beside the target), markers (numbered yellow markers + legend) or hidden"),
          })
          .strict()
          .optional()
          .describe("Size and shape options; overrides the document's own layout block"),
        maxMegapixels: z.number().min(0.1).max(32).optional().describe("PNG pixel budget in megapixels (default 12, max 32)"),
      },
    },
    async ({ document, outputPath, theme, format, scale, layout, maxMegapixels }) => {
      const effectiveFormat = inferOutputFormat(outputPath, format);

      try {
        const settings = loadSettings();
        const result = await renderArchitecture(document, {
          theme,
          customThemes: loadCustomThemes(settings).themes,
          format: effectiveFormat,
          scale: scale ?? 2,
          layout,
          maxMegapixels,
        });

        ensureParentDir(outputPath);
        if (effectiveFormat === "png" && result.png) {
          writeFileSync(outputPath, result.png);
        } else {
          writeFileSync(outputPath, result.svg, "utf8");
        }

        // Ref: SPEC-005 [BR-01, NR-06] — record the generation; a history failure never fails the render.
        let generationId: string | undefined;
        const parsedDoc = parseArchDocument(document);
        if (settings.history && parsedDoc.ok) {
          try {
            generationId = (
              await recordGeneration(settings, {
                document: parsedDoc.document,
                options: { theme: result.themeUsed, format: effectiveFormat, scale: scale ?? 2, layout, maxMegapixels },
                source: "mcp",
                outputPath,
              })
            ).id;
          } catch {
            /* ignored by design */
          }
        }

        const summary = {
          generationId,
          outputPath,
          format: effectiveFormat,
          width: result.width,
          height: result.height,
          layoutMode: result.layoutMode,
          achievedAspect: Number(result.achievedAspect.toFixed(2)),
          effectiveScale: result.effectiveScale,
          detail: result.detail,
          callouts: result.calloutCount,
          overflowMoved: result.overflowMoved,
          warnings: result.warnings,
        };

        return {
          content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
        };
      } catch (err) {
        const message =
          err instanceof ArchValidationError
            ? err.message
            : err instanceof Error
              ? err.message
              : String(err);

        return {
          isError: true,
          content: [{ type: "text", text: message }],
        };
      }
    },
  );
}

/**
 * @summary Creates a configured ArchGen McpServer instance with all built-in tools registered.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function createArchGenMcpServer(): McpServer {
  // Ref: SPEC-002 [BR-01, BR-02, BR-03, NR-03, NR-04]
  const server = new McpServer({
    name: "archgen",
    version: SERVER_VERSION,
  });

  server.registerTool(
    "list_themes",
    {
      title: "List ArchGen Themes",
      description: "Returns all supported theme identifiers: built-in themes plus saved custom themes.",
    },
    async () => {
      const custom = loadCustomThemes(loadSettings());
      return {
        content: [{ type: "text", text: JSON.stringify({ themes: [...listThemes(), ...custom.themes.map((t) => t.name)], custom: custom.themes.map((t) => t.name) }, null, 2) }],
      };
    },
  );

  server.registerTool(
    "list_icons",
    {
      title: "List ArchGen Icons",
      description: "Returns all built-in vector icon identifiers available for nodes and groups.",
    },
    async () => ({
      content: [{ type: "text", text: JSON.stringify({ icons: listIcons() }, null, 2) }],
    }),
  );

  server.registerTool(
    "search_icons",
    {
      title: "Search Icons",
      description:
        'Searches the whole bundled Lucide icon pack by name/keyword. Use a result as the node icon, e.g. "lucide:cpu".',
      inputSchema: {
        query: z.string().min(1).describe("Search term, e.g. cache, firewall, robot"),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async ({ query, limit }) => ({
      content: [{ type: "text", text: JSON.stringify(searchLucideIcons(query, limit ?? 20)) }],
    }),
  );

  server.registerTool(
    "list_options",
    {
      title: "List ArchGen Options",
      description:
        "Returns every option available when writing a diagram: themes, icons (with descriptions and aliases), layout modes, aspect ratios, size limits and render limits.",
    },
    async () => ({
      content: [{ type: "text", text: JSON.stringify(describeOptions(), null, 2) }],
    }),
  );

  registerRenderTool(server);
  registerStoreTools(server);

  return server;
}

/**
 * @summary Starts the ArchGen MCP server connected to stdio transport without writing to stdout.
 * @pure false
 * @side-effect Disk, State
 * @sensitive false
 */
export async function startMcpStdioServer(): Promise<void> {
  // Ref: SPEC-002 [BR-01, NR-01]
  const server = createArchGenMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

