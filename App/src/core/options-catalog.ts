// Single machine-readable catalog of every option an AI agent can use: themes, icons, layout and size limits.
// Feeds the CLI "options" command, the MCP "list_options" tool and the generated agent skill (zero drift).

import { ASPECT_PRESETS, SIZE_LIMITS } from "./layout/options.ts";
import { listIconDefinitions } from "./themes/icons.ts";
import { lucidePackInfo } from "./themes/lucide-icons.ts";
import { listThemes } from "./themes/registry.ts";

// Ref: SPEC-007 [BR-13]
const LEGACY_THEMES: ReadonlySet<string> = new Set(["aws-light", "aws-dark"]);

export interface OptionsCatalog {
  formats: string[];
  themes: { name: string; status: "official" | "legacy-alias" }[];
  icons: { id: string; category: string; description: string; aliases: string[]; source: string; license: string }[];
  /** Every raw Lucide drawing is also addressable as "lucide:<name>"; use search to discover names. */
  iconPack: { name: string; version: string; count: number; idPattern: string; search: string };
  layout: {
    modes: { name: string; default: boolean; description: string }[];
    aspect: { accepts: string[]; presets: Record<string, number>; range: [number, number]; defaultForContained: string };
    direction: { values: string[]; defaultFull: string; defaultContained: string };
    maxWidth: { unit: "px"; min: number; max: number };
    maxHeight: { unit: "px"; min: number; max: number };
  };
  /** Card content (SPEC-008): detail levels, note placements and per-field limits. */
  content: {
    detail: { values: string[]; default: string; descriptions: Record<string, string> };
    notes: { values: string[]; default: string; descriptions: Record<string, string> };
    limits: { values: number; valueLabel: number; valueText: number; points: number; pointText: number; noteTitle: number; noteText: number };
  };
  render: {
    scale: { min: number; max: number; default: number };
    maxMegapixels: { default: number; max: number };
    maxPixelsPerSide: number;
  };
  guidance: string[];
}

/**
 * @summary Builds the complete, always-current catalog of options available to agents and users.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function describeOptions(): OptionsCatalog {
  // Ref: SPEC-007 [BR-13]
  return {
    formats: ["svg", "png"],
    themes: listThemes().map((name) => ({
      name,
      status: LEGACY_THEMES.has(name) ? "legacy-alias" : "official",
    })),
    icons: listIconDefinitions().map((icon) => ({
      id: icon.id,
      category: icon.category,
      description: icon.description,
      aliases: icon.aliases,
      source: icon.source,
      license: icon.license,
    })),
    iconPack: {
      name: "lucide",
      ...lucidePackInfo(),
      idPattern: "lucide:<name>",
      search: "archgen icons --search <term>  (MCP: search_icons)",
    },
    layout: {
      modes: [
        { name: "full", default: true, description: "Canvas grows to fit the whole graph; the diagram is never reshaped or cut." },
        { name: "contained", default: false, description: "Reshapes the layout toward a target aspect ratio (best effort, with a warning when the graph cannot reach it)." },
      ],
      aspect: {
        accepts: ["W:H (e.g. 16:9)", "number (width / height)", ...Object.keys(ASPECT_PRESETS)],
        presets: { ...ASPECT_PRESETS },
        range: [SIZE_LIMITS.minAspect, SIZE_LIMITS.maxAspect],
        defaultForContained: "16:9",
      },
      direction: { values: ["RIGHT", "DOWN", "AUTO"], defaultFull: "document direction", defaultContained: "AUTO" },
      maxWidth: { unit: "px", min: SIZE_LIMITS.minDimension, max: SIZE_LIMITS.maxSide },
      maxHeight: { unit: "px", min: SIZE_LIMITS.minDimension, max: SIZE_LIMITS.maxSide },
    },
    content: {
      detail: {
        values: ["compact", "normal", "expanded"],
        default: "normal",
        descriptions: {
          compact: "Icon and title only; best for overviews of big systems. Markers stay visible.",
          normal: "Title, description, badge and up to 2 values as chips.",
          expanded: "Everything: wrapped description, all values and all bullet points.",
        },
      },
      notes: {
        values: ["below", "markers", "attached", "hidden"],
        default: "below",
        descriptions: {
          below: "Notes are boxes in a row below the diagram (default).",
          markers: "Notes with attachTo become numbered yellow markers on the target; full text goes to a legend.",
          attached: "Notes with attachTo sit beside their target (space reserved by the layout, no overlap); notes without attachTo stay in the bottom row.",
          hidden: "Notes are not drawn.",
        },
      },
      limits: { values: 6, valueLabel: 24, valueText: 40, points: 5, pointText: 120, noteTitle: 80, noteText: 1000 },
    },
    render: {
      scale: { min: 1, max: 4, default: 2 },
      maxMegapixels: { default: SIZE_LIMITS.defaultMegapixels, max: SIZE_LIMITS.hardMegapixels },
      maxPixelsPerSide: SIZE_LIMITS.maxSide,
    },
    guidance: [
      "Flow direction: \"horizontal\" (RIGHT, left to right) suits slides and READMEs; \"vertical\" (DOWN, top to bottom) suits documents and portrait pages; \"auto\" tries both in contained mode. Set it in the document (direction) or with --direction.",
      "When the audience may not know the jargon (p99, SLO, PCI, DLQ...), add a top-level glossary ([{term, meaning}], max 20, meaning up to 160 characters). You write the meanings; ArchGen only draws the Glossary panel. Hide it with layout.glossary \"hidden\" (--glossary hidden).",
      "Use layout.mode \"contained\" with aspect \"16:9\" for slides and READMEs; keep \"full\" for complete audits and very large systems.",
      "Large PNGs are scaled down automatically to the megapixel budget and a warning is returned; export SVG for unlimited resolution.",
      "Prefer documented icon ids; aliases such as \"postgres\", \"redis\" or \"k8s\" resolve to the closest icon, unknown names fall back to generic:default with a warning.",
      "Nodes accept optional values ([{label,value}], max 6) and points (bullets, max 5). Set layout.detail (compact|normal|expanded) and layout.notes (markers) to control how much shows; texts that do not fit are truncated with an ellipsis and moved to the legend automatically.",
      "Need something not in the curated list? Any of the bundled Lucide icons works as \"lucide:<name>\" (e.g. lucide:cpu); search them with `archgen icons --search <term>` or the search_icons MCP tool.",
    ],
  };
}

/**
 * @summary Formats the options catalog as compact human-readable text for terminals.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function formatOptionsText(catalog: OptionsCatalog): string {
  const lines: string[] = ["Themes:"];
  for (const theme of catalog.themes) lines.push(`  ${theme.name}${theme.status === "legacy-alias" ? " (legacy alias)" : ""}`);
  lines.push("", "Icons (id: description [aliases]):");
  for (const icon of catalog.icons) {
    const aliases = icon.aliases.length > 0 ? ` [${icon.aliases.join(", ")}]` : "";
    lines.push(`  ${icon.id}: ${icon.description}${aliases}`);
  }
  lines.push("", `Icon pack: ${catalog.iconPack.name} ${catalog.iconPack.version} (${catalog.iconPack.count} icons) as ${catalog.iconPack.idPattern}; search: ${catalog.iconPack.search}`);
  const { layout, render, content } = catalog;
  lines.push(
    "",
    "Card content:",
    `  detail: ${content.detail.values.join(" | ")} (default ${content.detail.default})`,
    ...Object.entries(content.detail.descriptions).map(([name, text]) => `    ${name}: ${text}`),
    `  notes: ${content.notes.values.join(" | ")} (default ${content.notes.default})`,
    ...Object.entries(content.notes.descriptions).map(([name, text]) => `    ${name}: ${text}`),
    `  limits: up to ${content.limits.values} values (label <= ${content.limits.valueLabel}, value <= ${content.limits.valueText} chars), ${content.limits.points} points (<= ${content.limits.pointText} chars), note title <= ${content.limits.noteTitle}, note text <= ${content.limits.noteText}`,
  );
  lines.push(
    "",
    "Layout:",
    `  mode: ${layout.modes.map((m) => (m.default ? `${m.name} (default)` : m.name)).join(" | ")}`,
    `  aspect: ${layout.aspect.accepts.join(" | ")} (range ${layout.aspect.range[0]}-${layout.aspect.range[1]}; contained default ${layout.aspect.defaultForContained})`,
    `  direction: ${layout.direction.values.join(" | ")} (contained default ${layout.direction.defaultContained})`,
    `  maxWidth / maxHeight: ${layout.maxWidth.min}-${layout.maxWidth.max} px`,
    "",
    "Render:",
    `  scale: ${render.scale.min}-${render.scale.max} (default ${render.scale.default})`,
    `  maxMegapixels: default ${render.maxMegapixels.default}, up to ${render.maxMegapixels.max}; max ${render.maxPixelsPerSide}px per side`,
    "",
    "Guidance:",
    ...catalog.guidance.map((line) => `  - ${line}`),
  );
  return lines.join("\n");
}
