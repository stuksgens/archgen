// Parses and resolves layout/size options (mode, aspect, size limits) and computes the effective PNG scale.
// Pure module shared by schema, pipeline, CLI and MCP so every entry point enforces the same limits.

import type { DetailLevel, GlossaryMode, NotesPlacement } from "../schema/types.ts";

// Ref: SPEC-007 [BR-01, BR-05, BR-11]
export type LayoutMode = "full" | "contained";
export type LayoutDirectionOption = "RIGHT" | "DOWN" | "AUTO";

export interface LayoutOptions {
  mode?: LayoutMode;
  /** Number (1.78), "W:H" ("16:9") or preset ("wide" | "standard" | "square"). Requires mode "contained". */
  aspect?: string | number;
  /** Maximum output width in pixels (scales the output down, never distorts). */
  maxWidth?: number;
  maxHeight?: number;
  /** horizontal/RIGHT, vertical/DOWN or auto (any case); validated by resolveLayoutOptions. */
  direction?: LayoutDirectionOption | string;
  /** Card detail level (SPEC-008 [BR-03]); default "normal". */
  detail?: DetailLevel;
  /** How notes are shown (SPEC-008 [BR-05]); default "below" (legacy). */
  notes?: NotesPlacement;
  /** Show or hide the glossary written in the document; default "show". */
  glossary?: GlossaryMode;
}

export interface ResolvedLayoutOptions {
  mode: LayoutMode;
  targetAspect?: number;
  maxWidth?: number;
  maxHeight?: number;
  direction: LayoutDirectionOption;
  detail: DetailLevel;
  /** attached: notes sit beside their target; markers: numbered markers + legend; below: bottom row. */
  notes: "below" | "attached" | "markers" | "hidden";
  glossary?: GlossaryMode;
}

/**
 * @summary Maps friendly direction words (horizontal/vertical/right/down/auto, any case) to RIGHT/DOWN/AUTO.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function normalizeDirection(value: unknown): unknown {
  // Ref: SPEC-007 [BR-01a]
  if (typeof value !== "string") return value;
  const word = value.trim().toLowerCase();
  if (word === "horizontal" || word === "right") return "RIGHT";
  if (word === "vertical" || word === "down") return "DOWN";
  if (word === "auto") return "AUTO";
  return value;
}

export const ASPECT_PRESETS: Readonly<Record<string, number>> = {
  wide: 16 / 9,
  standard: 4 / 3,
  square: 1,
};

export const SIZE_LIMITS = {
  minDimension: 320,
  maxSide: 16384,
  defaultMegapixels: 12,
  hardMegapixels: 32,
  minMegapixels: 0.1,
  minScale: 0.25,
  minAspect: 0.25,
  maxAspect: 4,
  defaultAspect: 16 / 9,
} as const;

const NUMBER_PATTERN = /^\d+(?:\.\d+)?$/;
const RATIO_PATTERN = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/;

/**
 * @summary Parses an aspect ratio given as number, "W:H" string or preset name into width/height.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function parseAspect(input: string | number): { ok: true; value: number } | { ok: false; error: string } {
  // Ref: SPEC-007 [BR-01]
  const hint = `expected W:H (e.g. 16:9), a number between ${SIZE_LIMITS.minAspect} and ${SIZE_LIMITS.maxAspect}, or one of ${Object.keys(ASPECT_PRESETS).join("|")}`;
  let value: number | undefined;

  if (typeof input === "number") {
    value = input;
  } else {
    const text = input.trim().toLowerCase();
    const ratio = RATIO_PATTERN.exec(text);
    if (text in ASPECT_PRESETS) {
      value = ASPECT_PRESETS[text];
    } else if (ratio) {
      const height = Number(ratio[2]);
      value = height > 0 ? Number(ratio[1]) / height : undefined;
    } else if (NUMBER_PATTERN.test(text)) {
      value = Number(text);
    }
  }

  if (value === undefined || !Number.isFinite(value) || value < SIZE_LIMITS.minAspect || value > SIZE_LIMITS.maxAspect) {
    return { ok: false, error: `Invalid aspect "${String(input)}": ${hint}` };
  }
  return { ok: true, value };
}

function checkDimension(name: string, value: number | undefined, errors: string[]): void {
  if (value === undefined) return;
  if (!Number.isInteger(value) || value < SIZE_LIMITS.minDimension || value > SIZE_LIMITS.maxSide) {
    errors.push(`layout.${name}: must be an integer between ${SIZE_LIMITS.minDimension} and ${SIZE_LIMITS.maxSide}`);
  }
}

/**
 * @summary Validates raw layout options and applies defaults, returning actionable errors per field.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function resolveLayoutOptions(
  raw: LayoutOptions | undefined,
  documentDirection: "RIGHT" | "DOWN",
): { ok: true; value: ResolvedLayoutOptions } | { ok: false; errors: string[] } {
  // Ref: SPEC-007 [BR-01, BR-02, NR-05]
  const errors: string[] = [];
  const options = { ...(raw ?? {}) };
  options.direction = normalizeDirection(options.direction) as string | undefined;

  if (options.mode !== undefined && options.mode !== "full" && options.mode !== "contained") {
    errors.push(`layout.mode: must be "full" or "contained"`);
  }
  if (options.direction !== undefined && !["RIGHT", "DOWN", "AUTO"].includes(options.direction)) {
    errors.push(`layout.direction: must be horizontal (RIGHT), vertical (DOWN) or auto`);
  }
  if (options.detail !== undefined && !["compact", "normal", "expanded"].includes(options.detail)) {
    errors.push(`layout.detail: must be compact, normal or expanded`);
  }
  if (options.glossary !== undefined && options.glossary !== "show" && options.glossary !== "hidden") {
    errors.push(`layout.glossary: must be show or hidden`);
  }
  if (options.notes !== undefined && !["attached", "below", "markers", "hidden"].includes(options.notes)) {
    errors.push(`layout.notes: must be attached, below, markers or hidden`);
  }
  checkDimension("maxWidth", options.maxWidth, errors);
  checkDimension("maxHeight", options.maxHeight, errors);

  // An aspect implies "contained" unless the mode was explicitly set to "full".
  const mode: LayoutMode = options.mode ?? (options.aspect === undefined ? "full" : "contained");
  let targetAspect: number | undefined;

  if (options.aspect !== undefined) {
    if (mode === "full") {
      errors.push(`layout.aspect: requires layout.mode "contained" (mode "full" never reshapes the diagram)`);
    } else {
      const parsed = parseAspect(options.aspect);
      if (parsed.ok) targetAspect = parsed.value;
      else errors.push(`layout.aspect: ${parsed.error}`);
    }
  }
  if (mode === "contained" && targetAspect === undefined && options.aspect === undefined) {
    targetAspect = SIZE_LIMITS.defaultAspect;
  }

  if (errors.length > 0) return { ok: false, errors };

  const direction = (options.direction as LayoutDirectionOption | undefined) ?? (mode === "contained" ? "AUTO" : documentDirection);
  return {
    ok: true,
    value: {
      mode,
      targetAspect,
      maxWidth: options.maxWidth,
      maxHeight: options.maxHeight,
      direction,
      detail: options.detail ?? "normal",
      notes: options.notes ?? "below",
      ...(options.glossary ? { glossary: options.glossary } : {}),
    },
  };
}

export interface ScaleInput {
  layoutWidth: number;
  layoutHeight: number;
  scale: number;
  maxWidth?: number;
  maxHeight?: number;
  maxMegapixels?: number;
}

export type ScaleResult =
  | { ok: true; scale: number; warnings: string[] }
  | { ok: false; error: string };

/**
 * @summary Computes the PNG scale that respects size limits, side cap and the megapixel budget.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function effectiveScale(input: ScaleInput): ScaleResult {
  // Ref: SPEC-007 [BR-05, BR-11, BR-11a, NR-07]
  const warnings: string[] = [];
  const { layoutWidth: w, layoutHeight: h } = input;
  let budgetMp = input.maxMegapixels ?? SIZE_LIMITS.defaultMegapixels;
  if (budgetMp > SIZE_LIMITS.hardMegapixels) {
    warnings.push(`--max-megapixels capped at ${SIZE_LIMITS.hardMegapixels} MP; use SVG for larger output`);
    budgetMp = SIZE_LIMITS.hardMegapixels;
  }
  budgetMp = Math.max(SIZE_LIMITS.minMegapixels, budgetMp);

  let scale = input.scale;
  if (input.maxWidth !== undefined) scale = Math.min(scale, input.maxWidth / w);
  if (input.maxHeight !== undefined) scale = Math.min(scale, input.maxHeight / h);
  const requestedAfterSize = scale;

  scale = Math.min(scale, SIZE_LIMITS.maxSide / Math.max(w, h));
  scale = Math.min(scale, Math.sqrt((budgetMp * 1_000_000) / (w * h)));
  scale = Math.floor(scale * 1000) / 1000;

  if (scale < SIZE_LIMITS.minScale) {
    return {
      ok: false,
      error: `Diagram is too large to rasterize (${w}x${h}) within ${budgetMp} MP even at ${SIZE_LIMITS.minScale}x; export SVG instead or use --layout contained`,
    };
  }
  if (scale < requestedAfterSize) {
    warnings.push(
      `PNG scaled from ${requestedAfterSize.toFixed(2)}x to ${scale.toFixed(2)}x to fit ${budgetMp} MP (max ${SIZE_LIMITS.maxSide}px per side); use --max-megapixels (up to ${SIZE_LIMITS.hardMegapixels}) or export SVG for full resolution`,
    );
  }
  return { ok: true, scale, warnings };
}

/**
 * @summary Returns the display size (width/height attributes) of an SVG constrained by max size limits.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function displaySize(
  layoutWidth: number,
  layoutHeight: number,
  maxWidth?: number,
  maxHeight?: number,
): { width: number; height: number } {
  // Ref: SPEC-007 [BR-05]
  let factor = 1;
  if (maxWidth !== undefined) factor = Math.min(factor, maxWidth / layoutWidth);
  if (maxHeight !== undefined) factor = Math.min(factor, maxHeight / layoutHeight);
  return { width: Math.round(layoutWidth * factor), height: Math.round(layoutHeight * factor) };
}
