# Getting Started

From zero to your first diagram in about two minutes.

## 1. Install

**Prebuilt binary (no Bun needed).** Download the archive for your system from the repository's *Releases* page (`archgen-vX.Y.Z-windows-x64.zip`, `...-linux-x64.tar.gz`, `...-macos-arm64.tar.gz`), check it against `SHA256SUMS.txt`, extract it and put the `archgen` executable on your `PATH`.

```bash
archgen --version
```

**From source (needs [Bun](https://bun.sh/) 1.3+).**

```bash
cd App
bun install
bun run src/cli/index.ts --version     # use this in place of "archgen" below
```

## 2. Your first diagram

Save this as `hello.arch.json`:

```json
{
  "title": "Hello ArchGen",
  "nodes": [
    { "id": "app", "label": "Web App", "icon": "generic:client" },
    { "id": "api", "label": "API", "icon": "aws:api-gateway" },
    { "id": "db", "label": "Database", "sublabel": "PostgreSQL", "icon": "generic:database" }
  ],
  "edges": [
    { "from": "app", "to": "api", "label": "HTTPS" },
    { "from": "api", "to": "db" }
  ]
}
```

```bash
archgen render hello.arch.json -o hello.png
```

Open `hello.png`. Use `-o hello.svg` for a vector file, `-t archgen-black` for a dark theme, `-s 3` for a sharper PNG.

The same file always produces the same image, so it is safe to commit both the JSON and the picture.

## 3. Let your AI agent do it

In your project run:

```bash
archgen init                 # writes the skill for Antigravity / Claude Code / Cursor
```

Then ask: *"Map the payment flow of this repo and save it to `docs/payment.png`."* The agent writes the JSON and runs `archgen render`. To call ArchGen as tools instead of shell commands, add the MCP server (see [MCP & agents](./mcp-and-agents.md)); with the binary the command is simply `archgen mcp`.

## 4. Where to go next

- **See what is possible:** the [examples gallery](../App/examples/README.md) has 19 ready diagrams and every built-in theme.
- **Make it fit your slide or README:** [Guides](./guides.md#size-and-shape).
- **Show numbers and notes on cards:** [Guides](./guides.md#cards-notes-and-detail-levels).
- **Explain jargon to newcomers:** [Guides](./guides.md#glossary-for-readers-who-do-not-know-the-jargon).
- **Match your brand:** [Guides](./guides.md#themes).
- **Full reference:** [CLI](./cli.md), [JSON schema](./schema.md).
