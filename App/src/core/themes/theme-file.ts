// Validates theme files (JSON data, never code), resolves "extends" chains and enforces WCAG AA contrast.
// Pure: token values flow into SVG attributes, so colors and fonts are strictly pattern-checked (SEC-01).

import { z } from "zod";
import type { ThemeTokens } from "../schema/types.ts";
import { contrastRatio } from "./color.ts";
import { getBuiltinTheme } from "./registry.ts";

export { contrastRatio };

// Ref: SPEC-005 [BR-06, BR-07, BR-13]
export const THEME_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;

const FONT_KEYS = ["fontFamily", "monoFontFamily"] as const;
export const COLOR_TOKEN_KEYS = [
  "canvasBg", "dotColor", "headerTitle", "headerSubtitle", "groupBg", "groupBorder", "groupLabelBg", "groupLabelText",
  "cardBg", "cardBorder", "cardShadow", "cardTitle", "cardSublabel", "badgeBg", "badgeText", "badgeBorder", "edgeStroke",
  "edgeLabelBg", "edgeLabelText", "edgeLabelBorder", "noteBg", "noteBorder", "noteAccent", "noteTitle", "noteText",
  "iconSurface", "markerBg", "markerText", "markerBorder", "chipBg", "chipText", "chipBorder", "legendBg", "legendBorder", "legendText",
] as const satisfies readonly (keyof ThemeTokens)[];

export type TokenKey = (typeof COLOR_TOKEN_KEYS)[number] | (typeof FONT_KEYS)[number];
export const ALL_TOKEN_KEYS: readonly TokenKey[] = [...COLOR_TOKEN_KEYS, ...FONT_KEYS];

export interface ThemeFile {
  name: string;
  extends?: string;
  description?: string;
  tokens: Partial<Record<TokenKey, string>>;
}

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const FUNC_COLOR = /^(?:rgb|hsl)a?\(\s*[0-9.]+(?:deg|%)?(?:\s*[, ]\s*[0-9.]+%?){2}(?:\s*[,/]\s*[0-9.]+%?)?\s*\)$/;
const FONT_VALUE = /^[A-Za-z0-9 ,'-]{1,200}$/;

/**
 * @summary Tells whether a string is a safe CSS color (hex, rgb(a) or hsl(a) with numeric values only).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function isSafeColor(value: string): boolean {
  return value.length <= 64 && (HEX_COLOR.test(value) || FUNC_COLOR.test(value));
}

const themeFileSchema = z
  .object({
    name: z.string().regex(THEME_NAME_PATTERN, "must match ^[a-z0-9][a-z0-9-]{1,40}$"),
    extends: z.string().regex(THEME_NAME_PATTERN, "must be a valid theme name").optional(),
    description: z.string().max(200).optional(),
    tokens: z.record(z.string(), z.string()),
  })
  .strict();

/**
 * @summary Parses and validates a raw theme file; returns one error per offending field.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function parseThemeFile(raw: unknown): { ok: true; theme: ThemeFile } | { ok: false; errors: string[] } {
  // Ref: SPEC-005 [BR-06, BR-07, NR-02, NR-08]
  const parsed = themeFileSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`) };
  }
  const file = parsed.data;
  const errors: string[] = [];
  const known = new Set<string>(ALL_TOKEN_KEYS);
  for (const [key, value] of Object.entries(file.tokens)) {
    if (!known.has(key)) {
      errors.push(`tokens.${key}: unknown token`);
    } else if ((FONT_KEYS as readonly string[]).includes(key)) {
      if (!FONT_VALUE.test(value)) errors.push(`tokens.${key}: "${value}" is not a valid font list`);
    } else if (!isSafeColor(value)) {
      errors.push(`tokens.${key}: "${value}" is not a valid color`);
    }
  }
  if (!file.extends) {
    for (const key of ALL_TOKEN_KEYS) {
      if (file.tokens[key] === undefined) errors.push(`tokens.${key}: required when the theme does not extend another`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, theme: { ...file, tokens: file.tokens as ThemeFile["tokens"] } };
}

const CONTRAST_PAIRS: readonly [TokenKey, TokenKey][] = [
  ["cardTitle", "cardBg"],
  ["edgeLabelText", "edgeLabelBg"],
  ["noteText", "noteBg"],
  ["markerText", "markerBg"],
  ["chipText", "chipBg"],
  ["legendText", "legendBg"],
];

/**
 * @summary Lists the text/background pairs below WCAG AA (4.5:1); non-hex pairs are skipped.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function checkContrast(tokens: ThemeTokens): string[] {
  // Ref: SPEC-005 [BR-13]
  const errors: string[] = [];
  for (const [fg, bg] of CONTRAST_PAIRS) {
    const ratio = contrastRatio(tokens[fg], tokens[bg]);
    if (ratio !== undefined && ratio < 4.5) errors.push(`${fg} on ${bg}: contrast ${ratio.toFixed(2)}:1 is below WCAG AA (4.5:1)`);
  }
  return errors;
}

/**
 * @summary Resolves a theme name (built-in or custom, following "extends") into complete tokens.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function resolveTheme(
  name: string,
  custom: readonly ThemeFile[],
): { ok: true; tokens: ThemeTokens } | { ok: false; error: string } {
  // Ref: SPEC-005 [BR-06, BR-07a]
  const chain: ThemeFile[] = [];
  const seen = new Set<string>();
  let current: string | undefined = name;
  let base: ThemeTokens | undefined;

  while (current !== undefined) {
    const builtin = getBuiltinTheme(current);
    if (builtin) {
      base = builtin;
      break;
    }
    if (seen.has(current)) return { ok: false, error: `Theme "${name}": "extends" cycle through "${current}"` };
    seen.add(current);
    const file = custom.find((item) => item.name === current);
    if (!file) return { ok: false, error: `Unknown theme "${current}"` };
    chain.push(file);
    current = file.extends;
  }

  const merged = { ...(base ?? ({} as ThemeTokens)) } as Record<string, string>;
  for (const file of chain.reverse()) Object.assign(merged, file.tokens);
  merged.name = name;
  return { ok: true, tokens: merged as unknown as ThemeTokens };
}
