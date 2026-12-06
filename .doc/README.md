# ArchGen Documentation

Welcome to the public documentation for **ArchGen** — a local-first, deterministic architecture diagram generator (**CLI + MCP**) built for developers and AI coding agents.

## Why ArchGen?

AI coding agents are great at understanding your codebase and system topology, but poor at drawing clean pixels or maintaining readable layouts in dense Mermaid diagrams.

ArchGen separates **semantic reasoning** (done by your AI agent or you) from **deterministic layout and visual rendering** (done locally by ArchGen in milliseconds, with zero headless browser overhead):

```text
AI Agent / Developer  ──▶  Canonical JSON (.arch.json)
                                      │
                             CLI or MCP (stdio)
                                      │
                        Zod Validation + ELK.js Layout
                                      │
                      Design System SVG + Resvg PNG (2x DPI)
```

## Quick Start

### Prerequisites

- [Bun](https://bun.sh/) `>= 1.3.0`

### Install & Run Locally

```bash
cd App
bun install

# Render the built-in AWS payment example (dark & light themes)
bun run src/cli/index.ts render examples/templates/10-payment-architecture.arch.json -o out/aws-dark.png --theme aws-dark
bun run src/cli/index.ts render examples/templates/10-payment-architecture.arch.json -o out/aws-light.svg --theme aws-light

# List built-in themes and icons
bun run src/cli/index.ts themes
bun run src/cli/index.ts icons
```

## Documentation Guides

- **[Getting Started](./getting-started.md)** — install, first diagram in two minutes, connect your AI agent.
- **[Guides](./guides.md)** — sizing for slides, rich cards and notes, icons, themes (including a palette generator), history, troubleshooting.
- **[Examples gallery](../App/examples/README.md)** — 19 rendered diagrams plus every built-in theme.
- **[CLI Reference](./cli.md)** — Commands (`render`, `init`, `mcp`, `themes`, `icons`), flags, and exit codes.
- **[Canonical JSON Schema (`.arch.json`)](./schema.md)** — Full specification for groups, nodes, edges, notes, themes, and built-in icons.
- **[MCP Server & AI Agent Integration](./mcp-and-agents.md)** — Connecting ArchGen to Antigravity, Claude Code, and Cursor via `archgen mcp` and `archgen init`.
