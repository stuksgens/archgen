# MCP Server & AI Agent Integration

ArchGen is designed to be invoked directly by AI coding agents (Antigravity, Claude Code, Cursor, and any MCP-compatible client) so you can ask in plain language:

> *"Map the payment architecture of this repository in AWS dark style and save it to `docs/payment-arch.png`."*

---

## 1. Install the Agent Skill (`archgen init`)

Run `archgen init` inside the target repository to install ready-to-use instructions containing the canonical JSON schema, available themes, and built-in icons:

```bash
# Auto-detects .agents/, .claude/, and .cursor/ (defaults to Antigravity if none exist)
archgen init

# Or install for all supported agents at once
archgen init --target all
```

| Target | Installed File |
| :--- | :--- |
| `antigravity` | `.agents/skills/archgen/SKILL.md` |
| `claude` | `.claude/skills/archgen/SKILL.md` |
| `cursor` | `.cursor/rules/archgen.mdc` |

Existing files are preserved automatically unless `--force` is passed.

---

## 2. Configure the MCP Server (`archgen mcp`)

Add ArchGen to your MCP client configuration using the `stdio` transport. With the prebuilt binary:

```json
{ "mcpServers": { "archgen": { "command": "archgen", "args": ["mcp"] } } }
```

From source:

```json
{
  "mcpServers": {
    "archgen": {
      "command": "bun",
      "args": ["run", "/absolute/path/to/ArchGen/App/src/cli/index.ts", "mcp"]
    }
  }
}
```

> The MCP server communicates strictly over `stdio` JSON-RPC and never writes stray logs to `stdout`.

---

## 3. Exposed MCP Tools

| Tool | Description | Inputs |
| :--- | :--- | :--- |
| `render_architecture_diagram` | Validates the canonical JSON document, computes ELK layout, and writes `.svg` or `.png` to `outputPath`. Returns `{ outputPath, format, width, height, warnings }`. Validation errors return `isError: true` with actionable messages. | `document` (object), `outputPath` (string), `theme?`, `format?`, `scale?`, `layout?` (`direction` horizontal/vertical/auto, `detail`, `notes`, `glossary`, size limits) |
| `list_themes` | Returns built-in theme names plus saved custom themes. | None |
| `list_generations` / `get_generation` / `rerender_generation` | Browse stored generations, fetch a document to edit, or re-render one with another theme/format/scale without resending the JSON. | `limit?` / `id` / `id`, `outputPath`, `theme?`, `format?`, `scale?` |
| `get_theme` / `save_theme` / `generate_theme` | Read the full tokens of a theme, validate and save a custom theme (`name`, `extends?`, `tokens`), or derive a complete contrast-safe theme from a few colors (`mode`, `bg`, `text`, `accent`; optional `surface`, `border`, `muted`, `warn`). | `name` / `theme`, `overwrite?` / `name`, `palette`, `overwrite?` |
| `search_icons` / `list_options` | Search the bundled Lucide pack (`lucide:<name>`) / full catalog of themes, icons, layout and limits. | `query`, `limit?` / None |
| `list_icons` | Returns all built-in vector icon IDs so the agent can pick valid icons without guessing. | None |

