// Parses command-line arguments into strongly typed CLI commands and options.
// Remains pure and free of filesystem or process side effects for reliable unit testing.

import { normalizeDirection, SIZE_LIMITS, type LayoutOptions } from "../core/layout/options.ts";
import type { OutputFormat, ThemeName } from "../core/schema/types.ts";
import { isValidGenerationRef } from "../core/history/history.ts";
import { THEME_NAME_PATTERN } from "../core/themes/theme-file.ts";
import type { SkillTargetOption } from "../skills/bootstrapper.ts";

export type CliCommand =
  | { kind: "help" }
  | { kind: "version" }
  | { kind: "themes"; action: "list" }
  | { kind: "themes"; action: "show"; name: string; json: boolean }
  | { kind: "themes"; action: "add"; file: string; force: boolean }
  | { kind: "themes"; action: "remove"; name: string }
  | { kind: "themes"; action: "generate"; name: string; palette: Record<string, string>; force: boolean }
  | { kind: "history"; action: "list"; limit?: number; json: boolean }
  | { kind: "history"; action: "show" | "delete"; ref: string }
  | { kind: "history"; action: "export"; ref: string; outputPath: string }
  | { kind: "history"; action: "clear"; yes: boolean }
  | { kind: "history"; action: "prune"; olderThanDays: number }
  | { kind: "config"; action: "list" }
  | { kind: "config"; action: "get"; key?: string }
  | { kind: "config"; action: "set"; key: string; value: string }
  | { kind: "icons"; search?: string }
  | { kind: "licenses"; json: boolean }
  | { kind: "options"; json: boolean }
  | { kind: "mcp" }
  | {
      kind: "init";
      projectDir: string;
      target: SkillTargetOption;
      force: boolean;
    }
  | {
      kind: "render";
      inputPath?: string;
      /** Re-render a stored generation (id or "latest") instead of reading an input file. */
      from?: string;
      noHistory: boolean;
      scaleExplicit: boolean;
      outputPath: string;
      theme?: ThemeName;
      format: OutputFormat;
      scale: number;
      layout: LayoutOptions;
      maxMegapixels?: number;
    }
  | { kind: "error"; message: string };

function inferFormat(outputPath: string, explicit?: string): OutputFormat | null {
  if (explicit) {
    if (explicit === "svg" || explicit === "png") return explicit;
    return null;
  }
  return outputPath.toLowerCase().endsWith(".png") ? "png" : "svg";
}

// Ref: SPEC-007 [BR-01, BR-10]
const LAYOUT_FLAGS = new Set(["--layout", "--aspect", "--max-width", "--max-height", "--direction", "--max-megapixels", "--detail", "--notes", "--glossary"]);

interface SizeFlagState {
  layout: LayoutOptions;
  maxMegapixels?: number;
}

function toNumber(value: string | undefined): number {
  return value === undefined || value.trim() === "" ? Number.NaN : Number(value);
}

/** Applies one layout/size flag to the state and returns an error message when the value is invalid. */
function applySizeFlag(flag: string, value: string | undefined, state: SizeFlagState): string | undefined {
  if (value === undefined) return `Flag ${flag} requires a value.`;
  switch (flag) {
    case "--layout":
      if (value !== "full" && value !== "contained") return `Invalid --layout "${value}". Use full or contained.`;
      state.layout.mode = value;
      return undefined;
    case "--aspect":
      state.layout.aspect = value;
      return undefined;
    case "--detail":
      if (value !== "compact" && value !== "normal" && value !== "expanded") {
        return `Invalid --detail "${value}": use compact, normal or expanded`;
      }
      state.layout.detail = value;
      return undefined;
    case "--notes":
      if (value !== "attached" && value !== "below" && value !== "markers" && value !== "hidden") {
        return `Invalid --notes "${value}": use attached, below, markers or hidden`;
      }
      state.layout.notes = value;
      return undefined;
    case "--glossary":
      if (value !== "show" && value !== "hidden") return `Invalid --glossary "${value}": use show or hidden`;
      state.layout.glossary = value;
      return undefined;
    case "--direction": {
      const direction = String(normalizeDirection(value));
      if (direction !== "RIGHT" && direction !== "DOWN" && direction !== "AUTO") {
        return `Invalid --direction "${value}". Use horizontal, vertical or auto (right and down also work).`;
      }
      state.layout.direction = direction;
      return undefined;
    }
    case "--max-megapixels": {
      const megapixels = toNumber(value);
      if (!Number.isFinite(megapixels) || megapixels < SIZE_LIMITS.minMegapixels) {
        return `Invalid --max-megapixels "${value}". Use a number between ${SIZE_LIMITS.minMegapixels} and ${SIZE_LIMITS.hardMegapixels}.`;
      }
      state.maxMegapixels = megapixels;
      return undefined;
    }
    default: {
      const pixels = toNumber(value);
      if (!Number.isInteger(pixels)) return `Flag ${flag} must be an integer number of pixels.`;
      if (flag === "--max-width") state.layout.maxWidth = pixels;
      else state.layout.maxHeight = pixels;
      return undefined;
    }
  }
}

function parseRenderArgs(args: string[]): CliCommand {
  let inputPath: string | undefined;
  let outputPath: string | undefined;
  let theme: ThemeName | undefined;
  let explicitFormat: string | undefined;
  let scale = 2;
  let scaleExplicit = false;
  let from: string | undefined;
  let noHistory = false;
  const sizeState: SizeFlagState = { layout: {} };

  for (let i = 0; i < args.length; i++) {
    const token = args[i]!;
    if (token === "-o" || token === "--output") {
      outputPath = args[++i];
    } else if (token === "-t" || token === "--theme") {
      const value = args[++i];
      if (!value || !THEME_NAME_PATTERN.test(value)) {
        return { kind: "error", message: `Invalid --theme "${value ?? ""}". Run "archgen themes" to list the available themes.` };
      }
      theme = value;
    } else if (token === "-f" || token === "--format") {
      explicitFormat = args[++i];
    } else if (token === "-s" || token === "--scale") {
      const rawScale = Number(args[++i]);
      if (!Number.isFinite(rawScale) || rawScale < 1 || rawScale > 4) {
        return { kind: "error", message: "Flag --scale must be a number between 1 and 4." };
      }
      scale = rawScale;
      scaleExplicit = true;
    } else if (token === "--from") {
      from = args[++i];
      if (!from || !isValidGenerationRef(from)) return { kind: "error", message: `Invalid --from "${from ?? ""}" (use a hex id or "latest").` };
    } else if (token === "--no-history") {
      noHistory = true;
    } else if (LAYOUT_FLAGS.has(token)) {
      const problem = applySizeFlag(token, args[++i], sizeState);
      if (problem) return { kind: "error", message: problem };
    } else if (token.startsWith("-")) {
      return { kind: "error", message: `Unknown option "${token}". Run "archgen --help".` };
    } else if (!inputPath) {
      inputPath = token;
    } else {
      return { kind: "error", message: `Unexpected argument "${token}".` };
    }
  }

  if (from && inputPath) {
    return { kind: "error", message: "Use either an <input> file or --from <id>, not both." };
  }
  if (!inputPath && !from) {
    return { kind: "error", message: "Missing required <input> JSON file path (or --from <id|latest>)." };
  }
  if (!outputPath) {
    if (!inputPath) return { kind: "error", message: "--from requires -o <output>." };
    outputPath = inputPath.replace(/\.json$/i, "") + ".svg";
  }

  const format = inferFormat(outputPath, explicitFormat);
  if (!format) {
    return { kind: "error", message: `Invalid --format "${explicitFormat}". Use "svg" or "png".` };
  }

  return {
    kind: "render",
    inputPath,
    from,
    noHistory,
    scaleExplicit,
    outputPath,
    theme,
    format,
    scale,
    layout: sizeState.layout,
    maxMegapixels: sizeState.maxMegapixels,
  };
}

function parseThemesArgs(rest: string[]): CliCommand {
  // Ref: SPEC-005 [BR-07c]
  const [action, name] = rest;
  if (action === undefined) return { kind: "themes", action: "list" };
  if (action === "show" && name) return { kind: "themes", action: "show", name, json: rest.includes("--json") };
  if (action === "add" && name) return { kind: "themes", action: "add", file: name, force: rest.includes("--force") };
  if (action === "remove" && name) return { kind: "themes", action: "remove", name };
  if (action === "generate" && name) {
    const palette: Record<string, string> = {};
    for (let i = 2; i < rest.length; i++) {
      const flag = rest[i]!;
      if (flag === "--force") continue;
      const key = flag.replace(/^--/, "");
      if (!flag.startsWith("--") || !["mode", "bg", "surface", "border", "text", "muted", "accent", "warn"].includes(key) || rest[i + 1] === undefined) {
        return { kind: "error", message: `Unknown or incomplete option "${flag}" for themes generate` };
      }
      palette[key] = rest[++i]!;
    }
    return { kind: "themes", action: "generate", name, palette, force: rest.includes("--force") };
  }
  return { kind: "error", message: "Usage: archgen themes [show <name> [--json] | add <file> [--force] | remove <name> | generate <name> --mode dark|light --bg <hex> --text <hex> --accent <hex> [--surface --border --muted --warn] [--force]]" };
}

function parseHistoryArgs(rest: string[]): CliCommand {
  // Ref: SPEC-005 [BR-03, BR-05, BR-15b]
  const usage = "Usage: archgen history [--limit n] [--json] | show <id|latest> | delete <id> | export <id> -o <file> | clear --yes | prune --older-than <days>";
  const [action, ref] = rest;
  if (action === undefined || action.startsWith("-")) {
    const limitAt = rest.indexOf("--limit");
    const limit = limitAt >= 0 ? Number(rest[limitAt + 1]) : undefined;
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) return { kind: "error", message: "--limit must be a positive integer." };
    return { kind: "history", action: "list", limit, json: rest.includes("--json") };
  }
  if ((action === "show" || action === "delete") && ref) return { kind: "history", action, ref };
  if (action === "export" && ref) {
    const outAt = rest.findIndex((token) => token === "-o" || token === "--output");
    const outputPath = outAt >= 0 ? rest[outAt + 1] : undefined;
    return outputPath ? { kind: "history", action: "export", ref, outputPath } : { kind: "error", message: "export requires -o <file.arch.json>." };
  }
  if (action === "clear") return { kind: "history", action: "clear", yes: rest.includes("--yes") };
  if (action === "prune") {
    const days = Number(rest[rest.indexOf("--older-than") + 1]);
    return Number.isFinite(days) && days >= 0 && rest.includes("--older-than")
      ? { kind: "history", action: "prune", olderThanDays: days }
      : { kind: "error", message: "prune requires --older-than <days>." };
  }
  return { kind: "error", message: usage };
}

function parseConfigArgs(rest: string[]): CliCommand {
  // Ref: SPEC-005 [BR-10]
  const [action, key, value] = rest;
  if (action === "list" || action === undefined) return { kind: "config", action: "list" };
  if (action === "get") return { kind: "config", action: "get", key };
  if (action === "set" && key && value !== undefined) return { kind: "config", action: "set", key, value };
  return { kind: "error", message: "Usage: archgen config [list | get [key] | set <key> <value>]" };
}

const VALID_SKILL_TARGETS = new Set<string>(["antigravity", "claude", "cursor", "all", "auto"]);

function parseInitArgs(args: string[]): CliCommand {
  let projectDir = process.cwd();
  let target: SkillTargetOption = "auto";
  let force = false;

  for (let i = 0; i < args.length; i++) {
    const token = args[i]!;
    if (token === "--target" || token === "-t") {
      const value = args[++i];
      if (!value || !VALID_SKILL_TARGETS.has(value)) {
        return {
          kind: "error",
          message: `Invalid --target "${value ?? ""}". Use antigravity, claude, cursor, all, or auto.`,
        };
      }
      target = value as SkillTargetOption;
    } else if (token === "--dir" || token === "-d") {
      const value = args[++i];
      if (!value) {
        return { kind: "error", message: "Flag --dir requires a directory path." };
      }
      projectDir = value;
    } else if (token === "--force" || token === "-f") {
      force = true;
    } else {
      return { kind: "error", message: `Unknown option "${token}" for init. Run "archgen --help".` };
    }
  }

  return { kind: "init", projectDir, target, force };
}

/**
 * @summary Parses raw argv tokens (excluding node/bun executable and script path) into a CliCommand.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function parseCliArgs(argv: string[]): CliCommand {
  // Ref: SPEC-001 [BR-08], SPEC-002 [BR-01, BR-04]
  if (argv.length === 0 || argv[0] === "-h" || argv[0] === "--help" || argv[0] === "help") {
    return { kind: "help" };
  }

  const command = argv[0]!;
  if (command === "-v" || command === "--version" || command === "version") {
    return { kind: "version" };
  }
  if (command === "themes") return parseThemesArgs(argv.slice(1));
  if (command === "history") return parseHistoryArgs(argv.slice(1));
  if (command === "config") return parseConfigArgs(argv.slice(1));
  if (command === "icons") {
    // Ref: SPEC-007 [BR-13]
    const rest = argv.slice(1);
    if (rest.length === 0) return { kind: "icons" };
    if (rest[0] === "--search" && rest[1] && rest.length === 2) return { kind: "icons", search: rest[1] };
    return { kind: "error", message: 'Usage: archgen icons [--search <term>]' };
  }
  if (command === "options") {
    // Ref: SPEC-007 [BR-13]
    const rest = argv.slice(1);
    const unknown = rest.find((token) => token !== "--json");
    if (unknown) {
      return { kind: "error", message: `Unknown option "${unknown}" for options. Run "archgen --help".` };
    }
    return { kind: "options", json: rest.includes("--json") };
  }
  if (command === "licenses") {
    // Ref: SPEC-003 [BR-02]
    const rest = argv.slice(1);
    const unknown = rest.find((token) => token !== "--json");
    if (unknown) {
      return { kind: "error", message: `Unknown option "${unknown}" for licenses. Run "archgen --help".` };
    }
    return { kind: "licenses", json: rest.includes("--json") };
  }
  if (command === "mcp") {
    return { kind: "mcp" };
  }
  if (command === "init") {
    return parseInitArgs(argv.slice(1));
  }
  if (command === "render") {
    return parseRenderArgs(argv.slice(1));
  }

  return {
    kind: "error",
    message: `Unknown command "${command}". Run "archgen --help" for usage.`,
  };
}

