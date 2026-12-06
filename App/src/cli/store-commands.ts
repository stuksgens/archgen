// Implements "archgen themes", "history" and "config" subcommands on top of the store adapters.
// Keeps cli/index.ts small; output formats are stable so agents can parse --json.

import { readFileSync, writeFileSync } from "node:fs";
import { buildGeneratedTheme } from "../core/themes/generate.ts";
import { listThemes } from "../core/themes/registry.ts";
import { resolveTheme } from "../core/themes/theme-file.ts";
import { CONFIG_KEYS, loadConfig, loadSettings, setConfigValue } from "../store/config.ts";
import { ensureParentDir } from "../store/files.ts";
import {
  clearGenerations,
  deleteGeneration,
  getGeneration,
  historyDiskUsage,
  listGenerations,
} from "../store/history-store.ts";
import { loadCustomThemes, removeTheme, saveTheme } from "../store/theme-store.ts";
import type { CliCommand } from "./args.ts";

type StoreCommand = Extract<CliCommand, { kind: "themes" | "history" | "config" }>;

function fail(message: string): number {
  console.error(`Error: ${message}`);
  return 1;
}

function runThemes(command: Extract<StoreCommand, { kind: "themes" }>): number {
  // Ref: SPEC-005 [BR-07c]
  const settings = loadSettings();
  const custom = loadCustomThemes(settings);
  for (const warning of custom.warnings) console.error(`Warning: ${warning}`);
  switch (command.action) {
    case "list":
      console.log([...listThemes(), ...custom.themes.map((theme) => `${theme.name} (custom)`)].join("\n"));
      return 0;
    case "show": {
      const resolved = resolveTheme(command.name, custom.themes);
      if (!resolved.ok) return fail(`${resolved.error}. Available: ${[...listThemes(), ...custom.themes.map((t) => t.name)].join(", ")}`);
      const { name: _name, ...tokens } = resolved.tokens;
      console.log(JSON.stringify({ name: command.name, tokens }, null, command.json ? 2 : 2));
      return 0;
    }
    case "add": {
      let raw: unknown;
      try {
        raw = JSON.parse(readFileSync(command.file, "utf8"));
      } catch (err) {
        return fail(`Cannot read theme file "${command.file}": ${err instanceof Error ? err.message : String(err)}`);
      }
      const saved = saveTheme(settings, raw, command.force);
      if (!saved.ok) return fail(`Invalid theme: ${saved.errors.join("; ")}`);
      console.log(`Saved theme "${(raw as { name: string }).name}" -> ${saved.path}`);
      return 0;
    }
    case "generate": {
      const built = buildGeneratedTheme(command.name, command.palette);
      if (!built.ok) return fail(`Invalid palette: ${built.errors.join("; ")}`);
      const saved = saveTheme(settings, built.theme, command.force);
      if (!saved.ok) return fail(`Invalid theme: ${saved.errors.join("; ")}`);
      console.log(`Generated theme "${command.name}" -> ${saved.path}`);
      return 0;
    }
    case "remove": {
      const removed = removeTheme(settings, command.name);
      if (!removed.ok) return fail(removed.error);
      console.log(`Removed theme "${command.name}"`);
      return 0;
    }
  }
}

function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KiB`;
}

function runHistory(command: Extract<StoreCommand, { kind: "history" }>): number {
  // Ref: SPEC-005 [BR-03, BR-05, BR-15b]
  const settings = loadSettings();
  switch (command.action) {
    case "list": {
      const entries = listGenerations(settings, command.limit);
      if (command.json) {
        console.log(JSON.stringify(entries, null, 2));
        return 0;
      }
      console.log("ID            DATE                      THEME          FORMAT  TITLE");
      for (const entry of entries) {
        console.log(`${entry.id}  ${entry.lastUsedAt.slice(0, 19).replace("T", " ")}  ${entry.theme.padEnd(13)}  ${entry.format.padEnd(6)}  ${entry.title}`);
      }
      console.log(`${entries.length} generation(s), ${formatBytes(historyDiskUsage(settings))} on disk (${settings.root})`);
      return 0;
    }
    case "show": {
      const found = getGeneration(settings, command.ref);
      if (!found.ok) return fail(found.error);
      console.log(JSON.stringify(found.record, null, 2));
      return 0;
    }
    case "export": {
      const found = getGeneration(settings, command.ref);
      if (!found.ok) return fail(found.error);
      ensureParentDir(command.outputPath);
      writeFileSync(command.outputPath, JSON.stringify(found.record.document, null, 2) + "\n", "utf8");
      console.log(`Exported ${found.record.id} -> ${command.outputPath}`);
      return 0;
    }
    case "delete":
      if (!deleteGeneration(settings, command.ref)) return fail(`Generation "${command.ref}" not found`);
      console.log(`Deleted ${command.ref}`);
      return 0;
    case "clear":
      if (!command.yes) return fail("history clear removes every record; re-run with --yes to confirm");
      console.log(`Removed ${clearGenerations(settings)} generation(s)`);
      return 0;
    case "prune":
      console.log(`Removed ${clearGenerations(settings, command.olderThanDays)} generation(s) older than ${command.olderThanDays} day(s)`);
      return 0;
  }
}

function runConfig(command: Extract<StoreCommand, { kind: "config" }>): number {
  // Ref: SPEC-005 [BR-10]
  const config = loadConfig() as unknown as Record<string, unknown>;
  switch (command.action) {
    case "list":
      for (const key of CONFIG_KEYS) console.log(`${key}=${String(config[key])}`);
      return 0;
    case "get":
      if (command.key === undefined) return runConfig({ kind: "config", action: "list" });
      if (!(CONFIG_KEYS as readonly string[]).includes(command.key)) return fail(`Unknown config key "${command.key}". Keys: ${CONFIG_KEYS.join(", ")}`);
      console.log(String(config[command.key]));
      return 0;
    case "set": {
      const result = setConfigValue(command.key, command.value);
      if (!result.ok) return fail(result.error);
      console.log(`${command.key}=${command.value}`);
      return 0;
    }
  }
}

/**
 * @summary Dispatches themes/history/config subcommands and returns the exit code.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function runStoreCommand(command: StoreCommand): number {
  if (command.kind === "themes") return runThemes(command);
  if (command.kind === "history") return runHistory(command);
  return runConfig(command);
}
