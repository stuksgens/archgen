// Loads, saves and removes custom theme files (<root>/themes/<name>.theme.json) with strict validation.
// Project themes take precedence over global ones; nothing is ever executed, only parsed as JSON data.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listThemes } from "../core/themes/registry.ts";
import {
  checkContrast,
  parseThemeFile,
  resolveTheme,
  THEME_NAME_PATTERN,
  type ThemeFile,
} from "../core/themes/theme-file.ts";
import type { StoreSettings } from "./config.ts";

const FILE_SUFFIX = ".theme.json";

function readThemesFrom(dir: string, warnings: string[]): ThemeFile[] {
  if (!existsSync(dir)) return [];
  const themes: ThemeFile[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(FILE_SUFFIX)) continue;
    try {
      const parsed = parseThemeFile(JSON.parse(readFileSync(join(dir, name), "utf8")));
      if (parsed.ok && `${parsed.theme.name}${FILE_SUFFIX}` === name) themes.push(parsed.theme);
      else warnings.push(`Ignored invalid theme file ${name}${parsed.ok ? " (name does not match file)" : `: ${parsed.errors[0]}`}`);
    } catch {
      warnings.push(`Ignored unreadable theme file ${name}`);
    }
  }
  return themes;
}

/**
 * @summary Loads custom themes from the project and global stores (project wins on duplicates, with a warning).
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function loadCustomThemes(settings: StoreSettings): { themes: ThemeFile[]; warnings: string[] } {
  // Ref: SPEC-005 [BR-07a]
  const warnings: string[] = [];
  const project = readThemesFrom(join(settings.localRoot, "themes"), warnings);
  const global = readThemesFrom(join(settings.globalRoot, "themes"), warnings);
  const names = new Set(project.map((theme) => theme.name));
  const merged = [...project];
  for (const theme of global) {
    if (names.has(theme.name)) warnings.push(`Theme "${theme.name}" exists in project and global stores; using the project one`);
    else merged.push(theme);
  }
  return { themes: merged, warnings };
}

/**
 * @summary Validates (including contrast and extends) and saves a theme to the active storage root.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function saveTheme(
  settings: StoreSettings,
  raw: unknown,
  force = false,
): { ok: true; path: string } | { ok: false; errors: string[] } {
  // Ref: SPEC-005 [BR-06, BR-07, BR-13, NR-03, NR-04]
  const parsed = parseThemeFile(raw);
  if (!parsed.ok) return parsed;
  const theme = parsed.theme;
  if (listThemes().includes(theme.name)) return { ok: false, errors: [`name: "${theme.name}" is a built-in theme`] };

  const existing = loadCustomThemes(settings).themes.filter((item) => item.name !== theme.name);
  const resolved = resolveTheme(theme.name, [...existing, theme]);
  if (!resolved.ok) return { ok: false, errors: [resolved.error] };
  const contrast = checkContrast(resolved.tokens);
  if (contrast.length > 0) return { ok: false, errors: contrast };

  const dir = join(settings.root, "themes");
  const target = join(dir, `${theme.name}${FILE_SUFFIX}`);
  if (existsSync(target) && !force) return { ok: false, errors: [`Theme "${theme.name}" already exists; use --force to overwrite`] };
  mkdirSync(dir, { recursive: true });
  const temp = `${target}.tmp`;
  writeFileSync(temp, JSON.stringify(theme, null, 2) + "\n", "utf8");
  renameSync(temp, target);
  return { ok: true, path: target };
}

/**
 * @summary Removes a custom theme from the active storage root; built-ins and invalid names are rejected.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function removeTheme(settings: StoreSettings, name: string): { ok: true } | { ok: false; error: string } {
  // Ref: SPEC-005 [BR-07c, NR-03]
  if (!THEME_NAME_PATTERN.test(name)) return { ok: false, error: `Invalid theme name "${name}"` };
  if (listThemes().includes(name)) return { ok: false, error: `"${name}" is a built-in theme and cannot be removed` };
  const target = join(settings.root, "themes", `${name}${FILE_SUFFIX}`);
  if (!existsSync(target)) return { ok: false, error: `Custom theme "${name}" not found in ${join(settings.root, "themes")}` };
  rmSync(target);
  return { ok: true };
}
