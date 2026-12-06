// Reads and writes ~/.archgen/config.json and resolves effective storage settings (flags/env > config > defaults).
// I/O adapter used only by the CLI and MCP layers; ARCHGEN_HOME lets tests isolate the home directory.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DEFAULT_HISTORY_MAX, DEFAULT_HISTORY_MAX_MB } from "../core/history/history.ts";

// Ref: SPEC-005 [BR-10, BR-15]
export interface ArchgenConfig {
  schemaVersion: 1;
  storage: "local" | "global";
  history: boolean;
  historyMax: number;
  historyMaxMb: number;
}

export interface StoreSettings extends ArchgenConfig {
  /** Directory where history and saved themes are written. */
  root: string;
  localRoot: string;
  globalRoot: string;
}

export const CONFIG_KEYS = ["storage", "history", "historyMax", "historyMaxMb"] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];

const DEFAULTS: ArchgenConfig = {
  schemaVersion: 1,
  storage: "local",
  history: true,
  historyMax: DEFAULT_HISTORY_MAX,
  historyMaxMb: DEFAULT_HISTORY_MAX_MB,
};

/**
 * @summary Returns the global ~/.archgen directory (or $ARCHGEN_HOME/.archgen for isolation).
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export function globalRootDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.ARCHGEN_HOME ?? homedir(), ".archgen");
}

function parseValue(key: ConfigKey, raw: string): { ok: true; value: string | number | boolean } | { ok: false; error: string } {
  switch (key) {
    case "storage":
      return raw === "local" || raw === "global" ? { ok: true, value: raw } : { ok: false, error: 'storage must be "local" or "global"' };
    case "history":
      return raw === "true" || raw === "false" ? { ok: true, value: raw === "true" } : { ok: false, error: 'history must be "true" or "false"' };
    case "historyMax": {
      const n = Number(raw);
      return Number.isInteger(n) && n >= 1 && n <= 10000 ? { ok: true, value: n } : { ok: false, error: "historyMax must be an integer between 1 and 10000" };
    }
    case "historyMaxMb": {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 1 && n <= 1024 ? { ok: true, value: n } : { ok: false, error: "historyMaxMb must be a number between 1 and 1024" };
    }
  }
}

/**
 * @summary Loads the stored config merged over defaults; a corrupt file falls back to defaults.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ArchgenConfig {
  const file = join(globalRootDir(env), "config.json");
  if (!existsSync(file)) return { ...DEFAULTS };
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...DEFAULTS };
    for (const key of CONFIG_KEYS) {
      if (raw[key] === undefined) continue;
      const checked = parseValue(key, String(raw[key]));
      if (checked.ok) merged[key] = checked.value;
    }
    return merged as unknown as ArchgenConfig;
  } catch {
    return { ...DEFAULTS };
  }
}

/**
 * @summary Validates and persists one config key (atomic write); rejects unknown keys and invalid values.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function setConfigValue(key: string, raw: string, env: NodeJS.ProcessEnv = process.env): { ok: true } | { ok: false; error: string } {
  // Ref: SPEC-005 [BR-10, NR-04]
  if (!(CONFIG_KEYS as readonly string[]).includes(key)) {
    return { ok: false, error: `Unknown config key "${key}". Keys: ${CONFIG_KEYS.join(", ")}` };
  }
  const checked = parseValue(key as ConfigKey, raw);
  if (!checked.ok) return checked;
  const config = { ...loadConfig(env), [key]: checked.value };
  const dir = globalRootDir(env);
  mkdirSync(dir, { recursive: true });
  const target = join(dir, "config.json");
  const temp = `${target}.tmp`;
  writeFileSync(temp, JSON.stringify(config, null, 2) + "\n", "utf8");
  renameSync(temp, target);
  return { ok: true };
}

/**
 * @summary Resolves the effective settings: env vars override the config file, which overrides defaults.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function loadSettings(env: NodeJS.ProcessEnv = process.env, cwd: string = process.cwd()): StoreSettings {
  // Ref: SPEC-005 [BR-10]
  const config = loadConfig(env);
  const storage = env.ARCHGEN_STORAGE === "local" || env.ARCHGEN_STORAGE === "global" ? env.ARCHGEN_STORAGE : config.storage;
  const history = env.ARCHGEN_HISTORY === undefined ? config.history : env.ARCHGEN_HISTORY.toLowerCase() !== "off";
  const max = Number(env.ARCHGEN_HISTORY_MAX);
  const maxMb = Number(env.ARCHGEN_HISTORY_MAX_MB);
  const globalRoot = globalRootDir(env);
  const localRoot = join(cwd, ".archgen");
  return {
    ...config,
    storage,
    history,
    historyMax: Number.isInteger(max) && max >= 1 ? max : config.historyMax,
    historyMaxMb: Number.isFinite(maxMb) && maxMb >= 1 ? maxMb : config.historyMaxMb,
    root: storage === "global" ? globalRoot : localRoot,
    localRoot,
    globalRoot,
  };
}
