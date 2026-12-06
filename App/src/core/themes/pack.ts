// Built-in theme pack: well-known open-source color palettes expressed as data and expanded by the generator.
// Only palette colors are used (no logos, names of products or assets); licenses are listed in THIRD-PARTY-LICENSES.

import { generateTheme, type ThemePalette } from "./generate.ts";
import type { ThemeFile } from "./theme-file.ts";

export interface PackPalette {
  palette: ThemePalette;
  /** Palette family, used for attribution. */
  family: string;
  license: "MIT";
  source: string;
}

// Ref: SPEC-005 [BR-12] — every family below is MIT-licensed; colors are the palettes' published values.
export const THEME_PACK: Readonly<Record<string, PackPalette>> = {
  nord: {
    family: "Nord", license: "MIT", source: "https://github.com/nordtheme/nord",
    palette: { mode: "dark", bg: "#2E3440", surface: "#3B4252", border: "#4C566A", text: "#ECEFF4", muted: "#D8DEE9", accent: "#88C0D0", warn: "#EBCB8B" },
  },
  dracula: {
    family: "Dracula", license: "MIT", source: "https://github.com/dracula/dracula-theme",
    palette: { mode: "dark", bg: "#282A36", surface: "#343746", border: "#44475A", text: "#F8F8F2", muted: "#BFC7E6", accent: "#BD93F9", warn: "#FFB86C" },
  },
  "catppuccin-mocha": {
    family: "Catppuccin", license: "MIT", source: "https://github.com/catppuccin/catppuccin",
    palette: { mode: "dark", bg: "#1E1E2E", surface: "#313244", border: "#45475A", text: "#CDD6F4", muted: "#A6ADC8", accent: "#89B4FA", warn: "#F9E2AF" },
  },
  "catppuccin-latte": {
    family: "Catppuccin", license: "MIT", source: "https://github.com/catppuccin/catppuccin",
    palette: { mode: "light", bg: "#EFF1F5", surface: "#FFFFFF", border: "#CCD0DA", text: "#4C4F69", muted: "#6C6F85", accent: "#1E66F5", warn: "#DF8E1D" },
  },
  "solarized-light": {
    family: "Solarized", license: "MIT", source: "https://github.com/altercation/solarized",
    palette: { mode: "light", bg: "#FDF6E3", surface: "#EEE8D5", border: "#93A1A1", text: "#586E75", muted: "#657B83", accent: "#268BD2", warn: "#B58900" },
  },
  "solarized-dark": {
    family: "Solarized", license: "MIT", source: "https://github.com/altercation/solarized",
    palette: { mode: "dark", bg: "#002B36", surface: "#073642", border: "#586E75", text: "#93A1A1", muted: "#839496", accent: "#268BD2", warn: "#B58900" },
  },
  "gruvbox-dark": {
    family: "Gruvbox", license: "MIT", source: "https://github.com/morhetz/gruvbox",
    palette: { mode: "dark", bg: "#282828", surface: "#3C3836", border: "#504945", text: "#EBDBB2", muted: "#A89984", accent: "#83A598", warn: "#FABD2F" },
  },
  "tokyo-night": {
    family: "Tokyo Night", license: "MIT", source: "https://github.com/enkia/tokyo-night-vscode-theme",
    palette: { mode: "dark", bg: "#1A1B26", surface: "#24283B", border: "#3B4261", text: "#C0CAF5", muted: "#9AA5CE", accent: "#7AA2F7", warn: "#E0AF68" },
  },
  "one-dark": {
    family: "One Dark", license: "MIT", source: "https://github.com/atom/atom/tree/master/packages/one-dark-ui",
    palette: { mode: "dark", bg: "#282C34", surface: "#2F343D", border: "#3E4451", text: "#ABB2BF", muted: "#9DA5B4", accent: "#61AFEF", warn: "#E5C07B" },
  },
};

/**
 * @summary Expands the whole theme pack into complete theme files (deterministic, contrast-safe).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function buildThemePack(): ThemeFile[] {
  // Ref: SPEC-005 [BR-12, BR-13]
  return Object.entries(THEME_PACK).map(([name, entry]) =>
    generateTheme(name, entry.palette, `${entry.family} palette (${entry.license})`),
  );
}
