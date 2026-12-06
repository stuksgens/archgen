// Orchestrates the pure deterministic rendering pipeline from raw JSON to SVG/PNG output.
// Remains decoupled from filesystem I/O and process exit semantics for reuse across CLI and MCP.

import { solveLayoutWithReport } from "./layout/elk-solver.ts";
import { displaySize, effectiveScale, resolveLayoutOptions } from "./layout/options.ts";
import { listThemes } from "./themes/registry.ts";
import type { ThemeFile } from "./themes/theme-file.ts";
import { rasterizeSvgToPng } from "./renderer/png-renderer.ts";
import { renderSvg } from "./renderer/svg-renderer.ts";
import { parseArchDocument } from "./schema/parser.ts";
import type { RenderOptions, RenderResult } from "./schema/types.ts";
import { resolveTheme } from "./themes/theme-file.ts";

function listAvailableThemes(custom: readonly ThemeFile[]): string[] {
  return [...listThemes(), ...custom.map((theme) => theme.name)];
}

export class ArchValidationError extends Error {
  public readonly errors: string[];

  constructor(errors: string[]) {
    super(`Invalid architecture document:\n- ${errors.join("\n- ")}`);
    this.name = "ArchValidationError";
    this.errors = errors;
  }
}

/**
 * @summary Validates input JSON, computes ELK layout, renders SVG, and optionally rasterizes PNG.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export async function renderArchitecture(
  rawInput: unknown,
  options: RenderOptions = {},
): Promise<RenderResult> {
  // Ref: SPEC-001 [BR-01, BR-03, BR-05, BR-06, BR-07, NR-04], SPEC-007 [BR-01, BR-02, BR-05, BR-11]
  const parsed = parseArchDocument(rawInput);
  if (!parsed.ok) {
    throw new ArchValidationError(parsed.errors);
  }

  const layoutOptions = resolveLayoutOptions(
    { ...parsed.document.layout, ...options.layout },
    parsed.document.direction,
  );
  if (!layoutOptions.ok) {
    throw new ArchValidationError(layoutOptions.errors);
  }

  // Ref: SPEC-005 [BR-07b] — an unknown theme inside the document falls back with a warning; an explicit one is an error.
  const custom = options.customThemes ?? [];
  const requestedTheme = options.theme ?? parsed.document.theme;
  let themeResult = resolveTheme(requestedTheme, custom);
  const themeWarnings: string[] = [];
  if (!themeResult.ok) {
    if (options.theme !== undefined) {
      throw new ArchValidationError([`${themeResult.error}. Available: ${listAvailableThemes(custom).join(", ")}`]);
    }
    themeWarnings.push(`${themeResult.error}; fell back to "aws-light"`);
    themeResult = resolveTheme("aws-light", custom);
  }
  if (!themeResult.ok) throw new ArchValidationError([themeResult.error]);
  const themeTokens = themeResult.tokens;
  const report = await solveLayoutWithReport(parsed.document, layoutOptions.value);
  const { layout } = report;
  const warnings: string[] = [...themeWarnings, ...report.warnings];

  const display = displaySize(layout.width, layout.height, layoutOptions.value.maxWidth, layoutOptions.value.maxHeight);
  const svgOutput = renderSvg(parsed.document, layout, themeTokens, display);
  warnings.push(...svgOutput.warnings);

  const format = options.format ?? "svg";
  let png: Uint8Array | undefined;
  let usedScale: number | undefined;
  if (format === "png") {
    const scale = effectiveScale({
      layoutWidth: layout.width,
      layoutHeight: layout.height,
      scale: options.scale ?? 2,
      maxWidth: layoutOptions.value.maxWidth,
      maxHeight: layoutOptions.value.maxHeight,
      maxMegapixels: options.maxMegapixels,
    });
    if (!scale.ok) {
      throw new Error(scale.error);
    }
    warnings.push(...scale.warnings);
    usedScale = scale.scale;
    png = rasterizeSvgToPng(svgOutput.svg, layout.width, scale.scale);
  }

  return {
    svg: svgOutput.svg,
    png,
    width: layout.width,
    height: layout.height,
    warnings,
    layoutMode: layoutOptions.value.mode,
    directionUsed: report.directionUsed,
    achievedAspect: report.quality.aspect,
    effectiveScale: usedScale,
    themeUsed: themeTokens.name,
    detail: layoutOptions.value.detail,
    overflowMoved: report.overflowMoved,
    calloutCount: layout.markers?.length ?? 0,
  };
}
