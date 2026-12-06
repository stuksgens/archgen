// Defines visual design-system tokens for official ArchGen themes (archgen-white and archgen-black, plus legacy aws-light and aws-dark aliases).
// Provides deterministic palette, typography, card, edge, and note styling to the SVG renderer.

import type { LegacyThemeName, ThemeName, ThemeTokens } from "../schema/types.ts";
import { buildThemePack } from "./pack.ts";

// Ref: SPEC-001 [BR-03]
const BASE_THEMES: Record<LegacyThemeName, ThemeTokens> = {
  "aws-light": {
    name: "aws-light",
    canvasBg: "#F8FAFC",
    dotColor: "#CBD5E1",
    headerTitle: "#0F172A",
    headerSubtitle: "#475569",
    groupBg: "rgba(255, 255, 255, 0.72)",
    groupBorder: "#94A3B8",
    groupLabelBg: "#EFF6FF",
    groupLabelText: "#1E3A8A",
    cardBg: "#FFFFFF",
    cardBorder: "#CBD5E1",
    cardShadow: "rgba(15, 23, 42, 0.08)",
    cardTitle: "#0F172A",
    cardSublabel: "#64748B",
    badgeBg: "#FFF7ED",
    badgeText: "#C2410C",
    badgeBorder: "#FDBA74",
    edgeStroke: "#475569",
    edgeLabelBg: "#FFFFFF",
    edgeLabelText: "#1E293B",
    edgeLabelBorder: "#CBD5E1",
    noteBg: "#FFFBEB",
    noteBorder: "#FCD34D",
    noteAccent: "#D97706",
    noteTitle: "#78350F",
    noteText: "#92400E",
    iconSurface: "#F1F5F9",
    markerBg: "#FACC15",
    markerText: "#1F2937",
    markerBorder: "#FFFFFF",
    chipBg: "#EEF2FF",
    chipText: "#3730A3",
    chipBorder: "#C7D2FE",
    legendBg: "#FFFFFF",
    legendBorder: "#CBD5E1",
    legendText: "#334155",
    fontFamily: "Segoe UI, Inter, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif",
    monoFontFamily: "Consolas, JetBrains Mono, monospace",
  },
  "aws-dark": {
    name: "aws-dark",
    canvasBg: "#0B1120",
    dotColor: "#1E293B",
    headerTitle: "#F8FAFC",
    headerSubtitle: "#94A3B8",
    groupBg: "rgba(15, 23, 42, 0.65)",
    groupBorder: "#334155",
    groupLabelBg: "#1E293B",
    groupLabelText: "#93C5FD",
    cardBg: "#111C33",
    cardBorder: "#334155",
    cardShadow: "rgba(0, 0, 0, 0.45)",
    cardTitle: "#F8FAFC",
    cardSublabel: "#94A3B8",
    badgeBg: "#3B1F0B",
    badgeText: "#FDBA74",
    badgeBorder: "#9A3412",
    edgeStroke: "#94A3B8",
    edgeLabelBg: "#0F172A",
    edgeLabelText: "#E2E8F0",
    edgeLabelBorder: "#334155",
    noteBg: "#1E1B18",
    noteBorder: "#78350F",
    noteAccent: "#F59E0B",
    noteTitle: "#FDE68A",
    noteText: "#FCD34D",
    iconSurface: "#1E293B",
    markerBg: "#FACC15",
    markerText: "#1F2937",
    markerBorder: "#111C33",
    chipBg: "#1E293B",
    chipText: "#C7D2FE",
    chipBorder: "#3B4A6B",
    legendBg: "#0F172A",
    legendBorder: "#334155",
    legendText: "#CBD5E1",
    fontFamily: "Segoe UI, Inter, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif",
    monoFontFamily: "Consolas, JetBrains Mono, monospace",
  },
};

// Ref: SPEC-005 [BR-06] — "ArchGen White/Black" are the official names; aws-light/aws-dark stay as legacy aliases.
const THEMES: Record<string, ThemeTokens> = {
  ...BASE_THEMES,
  "archgen-white": { ...BASE_THEMES["aws-light"], name: "archgen-white" },
  "archgen-black": { ...BASE_THEMES["aws-dark"], name: "archgen-black" },
  // Ref: SPEC-005 [BR-12] — palette pack, expanded by the deterministic generator.
  ...Object.fromEntries(
    buildThemePack().map((file) => [file.name, { ...file.tokens, name: file.name } as unknown as ThemeTokens]),
  ),
};

/**
 * @summary Returns the list of built-in theme identifiers (official names first, legacy aliases last).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function listThemes(): ThemeName[] {
  return Object.keys(THEMES);
}

/**
 * @summary Returns the tokens of a built-in theme, or undefined when the name is not built in.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function getBuiltinTheme(name: string): ThemeTokens | undefined {
  // Ref: SPEC-005 [BR-06]
  return Object.hasOwn(THEMES, name) ? THEMES[name] : undefined;
}

/**
 * @summary Retrieves visual design tokens for a built-in theme (falls back to aws-light when unknown).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function getTheme(name: ThemeName): ThemeTokens {
  // Ref: SPEC-001 [BR-03]
  return getBuiltinTheme(name) ?? THEMES["aws-light"]!;
}
