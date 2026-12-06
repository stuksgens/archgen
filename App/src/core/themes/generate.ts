// Derives a complete, contrast-safe theme (all ~35 tokens) from a handful of palette colors.
// Pure and deterministic: the same palette always yields the same tokens (SPEC-005 BR-14).

import { ensureContrast, mixHex, parseHex } from "./color.ts";
import type { ThemeFile } from "./theme-file.ts";

export interface ThemePalette {
  /** Light themes use soft shadows; dark themes use deep ones. */
  mode: "light" | "dark";
  /** Canvas background. */
  bg: string;
  /** Card / panel surface. */
  surface: string;
  /** Lines and borders. */
  border: string;
  /** Primary text. */
  text: string;
  /** Secondary text and edges. */
  muted: string;
  /** Accent for group labels and chips. */
  accent: string;
  /** Warm highlight for notes, badges and markers. */
  warn: string;
}

const PALETTE_KEYS: readonly (keyof ThemePalette)[] = ["bg", "surface", "border", "text", "muted", "accent", "warn"];
const DEFAULT_FONT = "Segoe UI, Inter, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif";
const DEFAULT_MONO = "Consolas, JetBrains Mono, monospace";

/**
 * @summary Returns one error per palette color that is not a plain #RRGGBB/#RGB hex (empty when valid).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function validatePalette(palette: ThemePalette): string[] {
  // Ref: SPEC-005 [BR-14, NR-02]
  const errors: string[] = [];
  if (palette.mode !== "light" && palette.mode !== "dark") errors.push('mode: must be "light" or "dark"');
  for (const key of PALETTE_KEYS) {
    const value = palette[key] as string | undefined;
    if (typeof value !== "string" || !parseHex(value)) errors.push(`${key}: "${String(value)}" is not a hex color like #1A2B3C`);
  }
  return errors;
}

/**
 * @summary Generates a full theme file from a palette; text pairs are nudged to meet WCAG AA (4.5:1).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function generateTheme(name: string, palette: ThemePalette, description?: string): ThemeFile {
  // Ref: SPEC-005 [BR-14, BR-13]
  const { bg, surface, border, accent, warn } = palette;
  const dark = palette.mode === "dark";
  const noteBg = mixHex(bg, warn, 0.12);
  const badgeBg = mixHex(surface, warn, 0.16);
  const chipBg = mixHex(surface, accent, 0.16);
  const markerBg = warn;
  const markerText = ensureContrast(dark ? "#111827" : "#1F2937", markerBg);
  const text = ensureContrast(palette.text, surface);
  const muted = ensureContrast(palette.muted, surface, 3);

  const tokens: ThemeFile["tokens"] = {
    canvasBg: bg,
    dotColor: mixHex(bg, border, 0.5),
    headerTitle: ensureContrast(palette.text, bg),
    headerSubtitle: ensureContrast(palette.muted, bg),
    groupBg: mixHex(bg, surface, 0.5),
    groupBorder: border,
    groupLabelBg: surface,
    groupLabelText: ensureContrast(accent, surface),
    cardBg: surface,
    cardBorder: border,
    cardShadow: dark ? "rgba(0, 0, 0, 0.45)" : "rgba(15, 23, 42, 0.08)",
    cardTitle: text,
    cardSublabel: muted,
    badgeBg,
    badgeText: ensureContrast(warn, badgeBg),
    badgeBorder: mixHex(surface, warn, 0.5),
    edgeStroke: ensureContrast(palette.muted, bg, 3),
    edgeLabelBg: bg,
    edgeLabelText: ensureContrast(palette.text, bg),
    edgeLabelBorder: border,
    noteBg,
    noteBorder: mixHex(bg, warn, 0.45),
    noteAccent: warn,
    noteTitle: ensureContrast(dark ? mixHex(warn, "#FFFFFF", 0.35) : mixHex(warn, "#000000", 0.55), noteBg),
    noteText: ensureContrast(dark ? mixHex(warn, "#FFFFFF", 0.2) : mixHex(warn, "#000000", 0.4), noteBg),
    iconSurface: mixHex(surface, border, 0.4),
    markerBg,
    markerText,
    markerBorder: surface,
    chipBg,
    chipText: ensureContrast(accent, chipBg),
    chipBorder: mixHex(surface, accent, 0.4),
    legendBg: surface,
    legendBorder: border,
    legendText: text,
    fontFamily: DEFAULT_FONT,
    monoFontFamily: DEFAULT_MONO,
  };
  return { name, ...(description ? { description } : {}), tokens };
}

export type PartialPalette = Pick<ThemePalette, "mode" | "bg" | "text" | "accent"> & Partial<ThemePalette>;

/**
 * @summary Completes a minimal palette (mode, bg, text, accent) by deriving surface, border, muted and warn.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function completePalette(input: PartialPalette): ThemePalette {
  // Ref: SPEC-005 [BR-14]
  const dark = input.mode === "dark";
  const safe = (value: string | undefined): string | undefined => (value !== undefined && parseHex(value) ? value : undefined);
  // Invalid inputs are kept as-is so validatePalette reports them instead of silently replacing them.
  if ([input.bg, input.text, input.accent].some((value) => !safe(value))) return { warn: "#F59E0B", surface: input.bg, border: input.bg, muted: input.text, ...input };
  return {
    mode: input.mode,
    bg: input.bg,
    text: input.text,
    accent: input.accent,
    surface: input.surface ?? mixHex(input.bg, input.text, dark ? 0.08 : 0.04),
    border: input.border ?? mixHex(input.bg, input.text, dark ? 0.22 : 0.18),
    muted: input.muted ?? mixHex(input.text, input.bg, 0.3),
    warn: input.warn ?? (dark ? "#F59E0B" : "#D97706"),
  };
}

/**
 * @summary Validates a loose palette object (CLI flags / MCP input) and generates the theme file from it.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function buildGeneratedTheme(
  name: string,
  raw: Record<string, unknown>,
): { ok: true; theme: ThemeFile } | { ok: false; errors: string[] } {
  // Ref: SPEC-005 [BR-14, NR-02]
  const missing = ["mode", "bg", "text", "accent"].filter((key) => typeof raw[key] !== "string");
  if (missing.length > 0) return { ok: false, errors: missing.map((key) => `${key}: required`) };
  const palette = completePalette(raw as unknown as PartialPalette);
  const errors = validatePalette(palette);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, theme: generateTheme(name, palette, "Generated from a palette") };
}
