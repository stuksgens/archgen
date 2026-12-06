// Generates dynamic AI agent skill instructions and Cursor rules synced with the live catalog.
// Ensures agents always receive up-to-date themes, icon identifiers, and canonical JSON examples.

import { describeOptions } from "../core/options-catalog.ts";
import { listIcons } from "../core/themes/icons.ts";
import { listThemes } from "../core/themes/registry.ts";

function buildSharedBody(): string {
  const themesList = listThemes().join("`, `");
  const iconsList = listIcons().join("`, `");

  return [
    "# ArchGen — Architecture Diagram Skill",
    "",
    "Use **ArchGen** whenever the user asks for an architecture diagram, cloud topology, system flow, or business-rule diagram.",
    "Do NOT hand-draw ASCII/Mermaid when a presentation-ready SVG or PNG is requested.",
    "",
    "## How to Invoke",
    "",
    "1. **Preferred (MCP Server)**: Call the `render_architecture_diagram` tool with `{ document, outputPath, theme, format, scale }`.",
    "   - You can also call `list_themes` and `list_icons` before generating.",
    "2. **Fallback (CLI)**: Write a `.arch.json` file and run:",
    "   ```bash",
    "   archgen render architecture.arch.json -o docs/architecture.png --theme aws-dark",
    "   ```",
    "",
    "## Available Themes",
    "",
    `- \`${themesList}\``,
    "",
    "## Available Built-in Icons",
    "",
    `\`${iconsList}\``,
    "",
    "*(Unknown icon names gracefully fall back to `generic:default` with a warning.)*",
    "",
    "Any bundled Lucide icon also works as `lucide:<name>` (e.g. `lucide:cpu`). Find names with `archgen icons --search <term>` or the `search_icons` MCP tool.",
    "",
    "## Icon Guide (id: meaning, aliases)",
    "",
    ...describeOptions().icons.map(
      (icon) => `- \`${icon.id}\`: ${icon.description}${icon.aliases.length > 0 ? ` (aliases: ${icon.aliases.join(", ")})` : ""}`,
    ),
    "",
    "## Size and Layout Options",
    "",
    "Add an optional `layout` block to the document, or pass the same fields as render options (`--layout`, `--aspect`, `--max-width`, `--max-height`, `--direction`, `--max-megapixels`):",
    "",
    "```json",
    '{ "layout": { "mode": "contained", "aspect": "16:9", "maxWidth": 1920 } }',
    "```",
    "",
    ...describeOptions().guidance.map((line) => `- ${line}`),
    "- Call the `list_options` MCP tool (or run `archgen options --json`) for the full, current list of themes, icons and limits.",
    "",
    "## Rich Cards, Detail Levels and Callouts",
    "",
    "Nodes accept optional `values` (`[{ \"label\": \"p99\", \"value\": \"180 ms\" }]`, max 6) and `points` (short bullets, max 5). `layout.notes` controls notes with `attachTo`: `attached` puts each note beside its target, `markers` turns it into a numbered yellow marker with the full text in a legend, `below` (default) keeps the bottom row.",
    "",
    "```json",
    '{ "layout": { "detail": "expanded", "notes": "markers" } }',
    "```",
    "",
    "- `detail`: `compact` (icon + title, best for overviews), `normal` (default, up to 2 values), `expanded` (all values and points). The same JSON renders every level.",
    "- Text that does not fit is truncated with an ellipsis and moved to the legend automatically; a warning reports it.",
    "",
    "## History and Custom Themes",
    "",
    "Every successful render is stored locally (document + options, never images). Re-render without resending the JSON:",
    "",
    "```bash",
    "archgen history                                   # list recent generations",
    "archgen render --from latest --theme archgen-black -o out.png",
    "archgen history export <id> -o edit.arch.json     # edit, then render again",
    "```",
    "",
    "MCP tools: `list_generations`, `get_generation`, `rerender_generation`, `get_theme`, `save_theme`. Create a theme by saving only what changes:",
    "",
    "```json",
    '{ "name": "ocean", "extends": "archgen-black", "tokens": { "canvasBg": "#06202B" } }',
    "```",
    "",
    "Save it with `archgen themes add ocean.theme.json` (or `save_theme`), then use `\"theme\": \"ocean\"` or `--theme ocean`. Colors must be hex, rgb() or hsl(); text/background pairs must keep WCAG AA contrast.",
    "",
    "## Canonical JSON Schema Example",
    "",
    "```json",
    "{",
    '  "title": "Checkout Architecture",',
    '  "subtitle": "Event-driven serverless flow",',
    '  "direction": "RIGHT",',
    '  "theme": "aws-dark",',
    '  "groups": [',
    '    { "id": "vpc", "label": "AWS VPC", "icon": "aws:vpc" },',
    '    { "id": "subnet", "label": "Private Subnet", "parentId": "vpc" }',
    "  ],",
    '  "nodes": [',
    '    { "id": "api", "label": "API Gateway", "icon": "aws:api-gateway", "groupId": "vpc" },',
    '    { "id": "fn", "label": "Payment Lambda", "sublabel": "Node 22", "icon": "aws:lambda", "groupId": "subnet", "badge": "Idempotent" }',
    "  ],",
    '  "edges": [',
    '    { "from": "api", "to": "fn", "label": "POST /pay", "style": "solid" }',
    "  ],",
    '  "notes": [',
    '    { "id": "n1", "title": "Business Rule", "text": "All requests require an Idempotency-Key header." }',
    "  ]",
    "}",
    "```",
  ].join("\n");
}

/**
 * @summary Generates a SKILL.md document compatible with Antigravity and Claude Code.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function buildSkillMarkdown(): string {
  // Ref: SPEC-002 [BR-06]
  const frontmatter = [
    "---",
    "name: archgen",
    "description: Generate presentation-ready SVG and PNG architecture diagrams using ArchGen MCP or CLI.",
    "---",
    "",
  ].join("\n");

  return `${frontmatter}${buildSharedBody()}\n`;
}

/**
 * @summary Generates a Cursor .mdc rule file teaching Cursor agents how to invoke ArchGen.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function buildCursorRuleContent(): string {
  // Ref: SPEC-002 [BR-06]
  const frontmatter = [
    "---",
    "description: Generate deterministic SVG/PNG architecture diagrams via ArchGen MCP or CLI",
    "alwaysApply: false",
    "---",
    "",
  ].join("\n");

  return `${frontmatter}${buildSharedBody()}\n`;
}

