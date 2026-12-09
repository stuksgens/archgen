# ArchGen

Local-first deterministic architecture diagram generator (**CLI + MCP**) built for developers and AI coding agents.

> **Status:** Active development (Core Engine, CLI, MCP Server & Skill Bootstrapper implemented).

## Before and after

Your AI agent already understands your system. The problem is the drawing. The same checkout flow, twice:

### Before: Mermaid

```mermaid
flowchart LR
    app[Web App] -->|HTTPS| api[API Gateway]
    api -->|Invoke| orders[Orders Service]
    orders -->|Save order| db[(Orders DB)]
    orders -.->|Enqueue| queue[Payments Queue]
    queue -->|Trigger| worker[Payment Worker]
```

### After: ArchGen

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.doc/img/checkout-flow-black.png">
  <img alt="Checkout flow rendered by ArchGen: Web App, API Gateway, Orders Service, Orders DB, Payments Queue and Payment Worker inside a Backend group" src="./.doc/img/checkout-flow-white.png">
</picture>

The agent writes a small JSON file ([`examples/templates/11-checkout-flow.arch.json`](./App/examples/templates/11-checkout-flow.arch.json)); ArchGen turns it into the image above locally, in milliseconds, with the same result every time. No browser, no network, no hallucinated pixels.

## Overview

ArchGen separates **semantic reasoning** (performed by your AI coding agent) from **deterministic layout and visual rendering** (performed locally by ArchGen):

- **CLI & MCP Server (`stdio`)**: Generate high-resolution SVG/PNG architecture diagrams directly from a canonical JSON schema (`archgen render`, `archgen mcp`).
- **Themes**: `archgen-white` and `archgen-black`, a pack of well-known palettes (Nord, Dracula, Catppuccin, Solarized, Gruvbox, Tokyo Night, One Dark), your own themes from a few colors, and about 2,000 bundled Lucide icons.
- **Rich cards**: metrics, bullets and notes on each card, with `compact`, `normal` and `expanded` detail levels from the same file.
- **History**: every render is recorded locally so you can re-render it in another theme or format without resending the JSON.
- **One image**: a diagram stays in one piece; reshape it for a slide with `--layout contained --aspect 16:9`.
- **Agent Skill Bootstrapper (`archgen init`)**: Install ready-to-use schema instructions into your project for Antigravity, Claude Code, and Cursor.

## Quick Start

Download the binary from the Releases page (no Bun needed), or run from source:

```bash
cd App
bun install
bun run src/cli/index.ts render examples/templates/11-checkout-flow.arch.json -o out/checkout.png --theme archgen-black
```

To let your AI agent do this for you, run `archgen init` in your project (see [MCP Server & AI Agent Integration](./.doc/mcp-and-agents.md)).

## Examples

19 ready diagrams, rich-card and note demos, and every theme: see the [examples gallery](./App/examples/README.md).

## Documentation

Full public documentation lives in [`.doc/`](./.doc/README.md):

- [Getting Started](./.doc/getting-started.md)
- [Guides](./.doc/guides.md) (sizing, cards and notes, themes, history, troubleshooting)
- [Overview & Quick Start](./.doc/README.md)
- [CLI Reference](./.doc/cli.md)
- [Canonical JSON Schema (`.arch.json`)](./.doc/schema.md)
- [MCP Server & AI Agent Integration](./.doc/mcp-and-agents.md)

## Project Structure

```text
.
├── .doc/               # Public tool documentation
└── App/
    ├── assets/         # Embedded fonts and vector icon sets
    ├── src/
    │   ├── cli/        # CLI commands and argument parsing
    │   ├── mcp/        # MCP stdio server entrypoint
    │   ├── core/
    │   │   ├── schema/     # Canonical IR parser and validator
    │   │   ├── layout/     # Auto-layout solver (ELK)
    │   │   ├── themes/     # Design systems and icon registry
    │   │   └── renderer/   # SVG composition and PNG rasterization
    │   └── skills/     # Templates for `archgen init`
    └── tests/          # Unit and integration test suites
```

## Requirements

- [Bun](https://bun.sh/) `>= 1.3.0`

## License

ArchGen is released under the [MIT](./LICENSE) license. Third-party components and their licenses are listed in [THIRD-PARTY-LICENSES.md](./THIRD-PARTY-LICENSES.md); the same notices are embedded in the binary and printed by `archgen licenses` (use `--json` for a machine-readable list).

## Trademarks

AWS, Amazon Web Services and all other product names and logos are trademarks of their respective owners. ArchGen is independent and is not affiliated with, sponsored by, or endorsed by them. Icons are generic representations; theme names such as `aws-*` only describe a visual style.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md).


## Documentation in Portuguese

Portuguese version available at [README.pt-br.md](./README.pt-br.md).

