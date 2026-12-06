# CLI Reference

ArchGen exposes a single CLI entrypoint for rendering diagrams, bootstrapping AI agent skills, running the MCP server, and inspecting built-in themes and icons.

> When running from source inside `App/`, replace `archgen` with `bun run src/cli/index.ts`.

## Commands

### `archgen render <input.json>`

Validates a `.arch.json` file, computes deterministic hierarchical layout via ELK.js, and outputs an SVG or high-DPI PNG image.

```bash
archgen render examples/templates/10-payment-architecture.arch.json -o docs/architecture.png --theme aws-dark
```

| Flag | Alias | Default | Description |
| :--- | :--- | :--- | :--- |
| `--output <path>` | `-o` | `<input>.svg` | Destination file path. Parent directories are created automatically. |
| `--theme <name>` | `-t` | Document `theme` (or `aws-light`) | Overrides the theme declared in the JSON: any built-in or saved theme (run `archgen themes`). |
| `--format <svg\|png>` | `-f` | Inferred from `-o` extension | Explicit output format. `.png` implies `png`; otherwise `svg`. |
| `--scale <1-4>` | `-s` | `2` | PNG rasterization DPI scale factor (clamped between `1` and `4`). |

**Exit Codes**:
- `0`: Diagram generated successfully (non-fatal warnings such as icon fallbacks are printed to `stderr`).
- `1`: File read error, invalid JSON syntax, or schema validation failure (actionable field-level errors printed to `stderr`).

---

### `archgen init`

Detects AI coding agent configurations in a project and installs ArchGen skill instructions synced with the live themes and icons catalog.

```bash
archgen init
archgen init --target all
archgen init --target cursor --dir ../my-service --force
```

| Flag | Alias | Default | Description |
| :--- | :--- | :--- | :--- |
| `--target <name>` | `-t` | `auto` | Target agent: `antigravity`, `claude`, `cursor`, `all`, or `auto`. |
| `--dir <path>` | `-d` | Current working directory | Project root directory where skill files will be installed. |
| `--force` | `-f` | `false` | Overwrite existing skill files (by default existing files are preserved). |

---

### `archgen mcp`

Starts the ArchGen Model Context Protocol server over `stdio` transport. See [MCP Server & AI Agent Integration](./mcp-and-agents.md) for client configuration.

```bash
archgen mcp
```

---

### `archgen themes` & `archgen icons`

Lists all officially supported theme names and built-in vector icon IDs (one per line), useful for both humans and automated scripts.

```bash
archgen themes
archgen icons
```

---

### Size and layout flags (`render`)

By default ArchGen keeps the whole diagram in one image of whatever size it needs (`--layout full`). These flags control size and shape; they can also be set in the document's `layout` block (flags win).

| Flag | Description |
| :--- | :--- |
| `--layout full\|contained` | `full` (default) never reshapes the diagram. `contained` reshapes it toward `--aspect` (best effort; a warning is printed when the graph cannot reach it). |
| `--aspect <ratio>` | `16:9`, `4:3`, `1:1`, a number (width / height), or a preset: `wide` (16:9), `standard` (4:3), `square` (1:1). Implies `--layout contained`. |
| `--direction horizontal\|vertical\|auto` | Flow direction (`right` and `down` also work). `auto` (default in `contained`) tries both and keeps the better layout. |
| `--glossary show\|hidden` | Show (default) or hide the `glossary` written in the document. |
| `--max-width <px>` / `--max-height <px>` | Scale the output down to fit (320-16384). Never cuts or distorts. |
| `--detail <level>` | `compact`, `normal` (default) or `expanded`; the same JSON renders every level. |
| `--notes <mode>` | `below` (default), `markers` (numbered yellow markers + legend), `attached` (note beside its target, space reserved by the layout) or `hidden`. |
| `--max-megapixels <n>` | PNG pixel budget. Default 12, up to 32. Larger diagrams are scaled down automatically with a warning; use SVG for unlimited resolution. Also capped at 16384 px per side. |

Example: `archgen render arch.json -o slide.png --layout contained --aspect 16:9`

### `archgen options [--json]`

Prints every option in one place: themes, icons (with descriptions and aliases such as `postgres`, `redis`, `k8s`), layout modes, aspect presets and size limits. Use `--json` for a machine-readable catalog. The MCP server exposes the same data through the `list_options` tool.

### History: `archgen history`, `render --from`

Every successful render stores the validated document and options locally (never images), deduplicated by content. Defaults: 200 entries and 50 MiB, least recently used removed first.

```bash
archgen history                                    # list (use --json for agents, --limit n)
archgen render --from latest --theme archgen-black -o out.png   # same diagram, other theme
archgen history export <id> -o edit.arch.json      # edit the document, render it again
archgen history show <id> | delete <id> | clear --yes | prune --older-than 30
archgen render arch.json -o out.png --no-history   # do not record this render
```

### Custom themes: `archgen themes`

A theme is a JSON file with `name`, optional `extends` and the `tokens` you change. Colors must be hex, `rgb()` or `hsl()`; text/background pairs must keep WCAG AA contrast.

```bash
archgen themes add ocean.theme.json      # saves to .archgen/themes (or ~/.archgen/themes in global mode)
archgen themes show archgen-black --json # start from an existing theme
archgen themes remove ocean
archgen themes generate ocean --mode dark --bg #06202B --text #E6F1F5 --accent #3DB9D6   # derives all tokens, contrast-safe
```

```json
{ "name": "ocean", "extends": "archgen-black", "tokens": { "canvasBg": "#06202B" } }
```

Project themes (`./.archgen/themes`) win over global ones (`~/.archgen/themes`).

### Settings: `archgen config`

`archgen config set storage local|global` chooses where history and saved themes are written (default `local`, i.e. `./.archgen/`). Other keys: `history` (true/false), `historyMax`, `historyMaxMb`. Environment variables override the config file: `ARCHGEN_STORAGE`, `ARCHGEN_HISTORY=off`, `ARCHGEN_HISTORY_MAX`, `ARCHGEN_HISTORY_MAX_MB`, and `ARCHGEN_HOME` (relocates `~`). Add `.archgen/history/` to your `.gitignore`.

### Global Flags

- `-h`, `--help` — Displays CLI usage help.
- `-v`, `--version` — Prints the installed ArchGen version.

