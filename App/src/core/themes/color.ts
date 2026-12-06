// Pure hex color math (parse, mix, WCAG luminance/contrast) shared by the theme validator and generator.
// Only plain #RGB/#RRGGBB(AA) values are understood; anything else is reported as undefined.

/**
 * @summary Parses #RGB, #RGBA, #RRGGBB or #RRGGBBAA into 0-255 channels (alpha ignored), or undefined.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function parseHex(hex: string): [number, number, number] | undefined {
  if (!hex.startsWith("#")) return undefined;
  let digits = hex.slice(1);
  if (digits.length === 3 || digits.length === 4) digits = [...digits.slice(0, 3)].map((c) => c + c).join("");
  if (digits.length !== 6 && digits.length !== 8) return undefined;
  if (!/^[0-9a-fA-F]+$/.test(digits)) return undefined;
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as [number, number, number];
}

/**
 * @summary Formats 0-255 channels as an uppercase #RRGGBB string (values are rounded and clamped).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function toHex(rgb: readonly [number, number, number]): string {
  return `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/**
 * @summary Linear mix of two hex colors; ratio 0 returns a, ratio 1 returns b.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function mixHex(a: string, b: string, ratio: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) throw new Error(`mixHex: invalid color "${!ca ? a : b}"`);
  return toHex(ca.map((c, i) => c + (cb[i]! - c) * ratio) as [number, number, number]);
}

function luminance(hex: string): number | undefined {
  const rgb = parseHex(hex);
  if (!rgb) return undefined;
  const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/**
 * @summary WCAG contrast ratio between two hex colors, or undefined when either is not plain hex.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function contrastRatio(a: string, b: string): number | undefined {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === undefined || lb === undefined) return undefined;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * @summary Nudges fg toward white or black (whichever contrasts more with bg) until the ratio reaches min.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function ensureContrast(fg: string, bg: string, min = 4.5): string {
  const start = contrastRatio(fg, bg);
  if (start === undefined || start >= min) return fg;
  const target = (contrastRatio("#FFFFFF", bg) ?? 0) >= (contrastRatio("#000000", bg) ?? 0) ? "#FFFFFF" : "#000000";
  for (let step = 1; step <= 20; step++) {
    const candidate = mixHex(fg, target, step / 20);
    if ((contrastRatio(candidate, bg) ?? 0) >= min) return candidate;
  }
  return target;
}
