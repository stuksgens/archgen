// Executable CLI entrypoint handling filesystem I/O, stdout/stderr formatting, and exit codes.
// Delegates all diagram validation, layout, and rendering logic to the pure Core Engine pipeline.

import PACKAGE_JSON from "../../package.json";
import EMBEDDED_LICENSES from "../generated/licenses.json";
import {
  formatLicensesMarkdown,
  toCompactEntries,
  type LicenseEntry,
} from "../core/licenses/licenses.ts";
import { describeOptions, formatOptionsText } from "../core/options-catalog.ts";
import { listIcons } from "../core/themes/icons.ts";
import { searchLucideIcons } from "../core/themes/lucide-icons.ts";
import { loadSettings } from "../store/config.ts";
import { startMcpStdioServer } from "../mcp/server.ts";
import { bootstrapSkills, gitignoreSuggestion } from "../skills/bootstrapper.ts";
import { parseCliArgs } from "./args.ts";
import { runRender } from "./render-command.ts";
import { runStoreCommand } from "./store-commands.ts";

const CLI_VERSION: string = PACKAGE_JSON.version;

const HELP_TEXT = [
  "ArchGen — Local-first deterministic architecture diagram generator",
  "",
  "Usage:",
  "  archgen render <input.json> -o <output.svg|png> [options]",
  "  archgen init [--target antigravity|claude|cursor|all|auto] [--dir <path>] [--force]",
  "  archgen mcp",
  "  archgen themes [show <name> | add <file> [--force] | remove <name> | generate <name> --mode dark|light --bg <hex> --text <hex> --accent <hex>]",
  "  archgen history [--limit n] [--json] | show <id> | delete <id> | export <id> -o <file> | clear --yes | prune --older-than <days>",
  "  archgen config [list | get [key] | set <key> <value>]   (keys: storage, history, historyMax, historyMaxMb)",
  "  archgen icons [--search <term>]   (curated ids; --search finds any bundled lucide:<name>)",
  "  archgen options [--json]",
  "  archgen licenses [--json]",
  "",
  "Options (render):",
  "  -o, --output <path>        Output file path (.svg or .png)",
  "  -t, --theme <name>         Theme (built-in or custom; run \"archgen themes\")",
  "      --from <id|latest>     Re-render a stored generation instead of reading <input.json>",
  "      --no-history           Do not record this render in the history",
  "  -f, --format <svg|png>     Explicit output format (defaults to output extension)",
  "  -s, --scale <1-4>          PNG DPI scale factor (default: 2)",
  "      --layout <mode>        full (default, any size) | contained (reshape toward --aspect)",
  "      --aspect <ratio>       16:9 | 4:3 | 1:1 | wide | standard | square | number (contained)",
  "      --direction <dir>      horizontal (right) | vertical (down) | auto (auto is the default in contained mode)",
  "      --glossary <mode>      show (default, when the document has a glossary) | hidden",
  "      --max-width <px>       Scale the output down to fit this width (never distorts)",
  "      --max-height <px>      Scale the output down to fit this height",
  "      --detail <level>       compact (icon+title) | normal (default) | expanded (all values and points)",
  "      --notes <mode>         below (default) | attached (beside the target) | markers (numbered yellow markers + legend) | hidden",
  "      --max-megapixels <n>   PNG pixel budget (default 12, up to 32); larger diagrams are scaled down",
  "  -h, --help                 Show this help message",
  "  -v, --version              Show CLI version",
].join("\n");

/**
 * @summary Executes the CLI workflow for the given argument vector and returns an exit code.
 * @pure false
 * @side-effect Disk, State
 * @sensitive false
 */
export async function runCli(argv: string[]): Promise<number> {
  // Ref: SPEC-001 [BR-08, NR-04]
  const parsed = parseCliArgs(argv);

  switch (parsed.kind) {
    case "help":
      console.log(HELP_TEXT);
      return 0;

    case "version":
      console.log(`archgen v${CLI_VERSION}`);
      return 0;

    case "icons":
      console.log((parsed.search ? searchLucideIcons(parsed.search, 30) : listIcons()).join("\n"));
      return 0;

    case "options": {
      // Ref: SPEC-007 [BR-13]
      const catalog = describeOptions();
      console.log(parsed.json ? JSON.stringify(catalog, null, 2) : formatOptionsText(catalog));
      return 0;
    }

    case "licenses": {
      // Ref: SPEC-003 [BR-02, NR-02]
      const entries = EMBEDDED_LICENSES as LicenseEntry[];
      console.log(
        parsed.json
          ? JSON.stringify(toCompactEntries(entries), null, 2)
          : formatLicensesMarkdown(entries).trimEnd(),
      );
      return 0;
    }

    case "mcp":
      await startMcpStdioServer();
      return 0;

    case "init": {
      const results = bootstrapSkills({
        projectDir: parsed.projectDir,
        target: parsed.target,
        force: parsed.force,
      });
      for (const item of results) {
        console.log(`[${item.status}] ${item.target}: ${item.filePath}`);
      }
      // Only relevant when history lives inside the project (local storage).
      const hint = loadSettings().storage === "local" ? gitignoreSuggestion(parsed.projectDir) : undefined;
      if (hint) console.log(hint);
      return 0;
    }

    case "error":
      console.error(`Error: ${parsed.message}`);
      return 1;

    case "themes":
    case "history":
    case "config":
      return runStoreCommand(parsed);

    case "render":
      return runRender(parsed);
  }
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const exitCode = await runCli(argv);
  if (argv[0] !== "mcp" || exitCode !== 0) {
    process.exit(exitCode);
  }
}

