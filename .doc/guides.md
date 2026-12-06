# Guides

Task-oriented recipes. Every command works the same with `bun run src/cli/index.ts` instead of `archgen`.

## Size and shape

By default the whole diagram stays in one image of whatever size it needs.

| I want... | Use |
| :--- | :--- |
| A slide-shaped image | `--layout contained --aspect 16:9` (best effort; a warning tells you when the graph is too linear to reach it) |
| A wide flow for a slide or README | `--direction horizontal` (the default) |
| A tall flow for a document or portrait page | `--direction vertical` |
| A hard size limit | `--max-width 1600` (scales down, never distorts) |
| A smaller PNG file | `-s 1`, or `--max-megapixels 4` |
| Unlimited sharpness | `-o out.svg` (PNG is capped at 12 MP by default, 32 MP at most) |

You can also write these in the JSON so the file carries its own settings: `"layout": { "mode": "contained", "aspect": "16:9" }`. Flags win over the file.

### Horizontal or vertical

The same diagram, two directions. Set it in the file (`"direction": "horizontal"` or `"vertical"`) or per render with `--direction`:

| Horizontal (left to right) | Vertical (top to bottom) |
| :--- | :--- |
| [`12-flow-horizontal`](../App/examples/out/12-flow-horizontal.png): best for slides, READMEs and wide screens | [`13-flow-vertical`](../App/examples/out/13-flow-vertical.png): best for documents and portrait pages; long flows grow downward |

`RIGHT` and `DOWN` mean the same and still work. `--direction auto` (default with `--layout contained`) tries both and keeps the better fit.

## Cards, notes and detail levels

Cards can carry numbers and short bullets:

```json
{ "id": "orders", "label": "Orders", "sublabel": "Checkout and fulfilment",
  "values": [{ "label": "p99", "value": "240 ms" }, { "label": "SLO", "value": "99.95%" }],
  "points": ["Idempotent by request key", "Retries x3 with jitter"] }
```

The same file renders at three levels with `--detail`:

| Level | Shows |
| :--- | :--- |
| `compact` | icon and title only: the overview for a README |
| `normal` (default) | title, sublabel, badge and up to 2 values |
| `expanded` | everything: all values and the bullet points |

Notes attach to a node or a group with `attachTo`. Choose how they appear with `--notes`:

| Mode | Result |
| :--- | :--- |
| `below` (default) | boxes in a row under the diagram |
| `attached` | each note sits beside its target with a dotted connector; notes without `attachTo` stay below |
| `markers` | a numbered yellow marker on the target and the full text in a legend |
| `hidden` | no notes |

Text that does not fit a card is cut with `…` and its full text goes to the legend, with a warning, so nothing is silently lost. Examples: [`rich/`](../App/examples/rich) in the gallery.

## Glossary for readers who do not know the jargon

Metrics such as `p99`, `SLO` or `DLQ` are obvious to engineers and opaque to everyone else. Add a `glossary` and ArchGen draws a panel at the bottom of the image:

```json
"glossary": [
  { "term": "p99", "meaning": "99% of requests are at least this fast; shows the slow tail, not the average." },
  { "term": "DLQ", "meaning": "Dead-letter queue: messages that failed repeatedly and wait for a person." }
]
```

ArchGen does not ship a dictionary: **you (or your AI agent) write the meanings**, so they match your system and your audience. The agent skill tells the AI to add one when the audience may be non-technical. Hide it for a render with `--glossary hidden`, without editing the file. See [`rich/09-glossary-for-newcomers`](../App/examples/out/09-glossary-for-newcomers.png).

## Icons

Pick a curated id (`archgen icons`, `archgen options`) such as `aws:lambda`, `generic:database`, `generic:queue`, or any of the ~2,000 bundled Lucide icons as `lucide:<name>`.

```bash
archgen icons --search firewall     # find a name
```

An unknown icon never fails the render: it falls back to `generic:default` and prints a warning.

## Themes

```bash
archgen themes                       # built-in + your saved themes
archgen render a.arch.json -t dracula -o a.png
```

Built in: `archgen-white`, `archgen-black` (official), `nord`, `dracula`, `catppuccin-mocha`, `catppuccin-latte`, `solarized-light`, `solarized-dark`, `gruvbox-dark`, `tokyo-night`, `one-dark`. The legacy names `aws-light` and `aws-dark` still work.

**Make your own from a few colors:**

```bash
archgen themes generate ocean --mode dark --bg "#06202B" --text "#E6F1F5" --accent "#3DB9D6"
archgen render a.arch.json -t ocean -o a.png
```

ArchGen derives every color, nudges text until it meets WCAG AA contrast, and saves the theme. Optional flags: `--surface --border --muted --warn`.

**Or tweak an existing theme** with a file `ocean.theme.json`:

```json
{ "name": "ocean", "extends": "archgen-black", "tokens": { "canvasBg": "#06202B", "edgeStroke": "#7FD1E8" } }
```

```bash
archgen themes add ocean.theme.json
archgen themes show archgen-black --json     # lists every token you can override
```

Themes are data, never code. Colors must be hex or `rgb()/hsl()` with numbers, and a theme whose text is hard to read is rejected with the failing pair. Project themes (`./.archgen/themes`) can be committed; they win over global ones.

## History and re-rendering

Every render is recorded (the document and options, never the image). Reopen one in another theme or format without resending the JSON:

```bash
archgen history
archgen render --from latest -t archgen-black -o dark.png
archgen history export <id> -o edit.arch.json
```

Where it is stored: `archgen config set storage local|global` (default `local`: `./.archgen/`). Turn it off with `archgen config set history false`, `--no-history` or `ARCHGEN_HISTORY=off`. Put `.archgen/history/` in your `.gitignore` (`archgen init` reminds you).

## Troubleshooting

| You see | Meaning and fix |
| :--- | :--- |
| `Error: ... nodes[3].points: at most 5 items` | Schema validation failed; the message names the field. Fix the JSON and run again (exit code 1). |
| `Unknown icon "x" — fell back to "generic:default"` | Check the id with `archgen icons --search x`. |
| `N items moved to the legend in "orders"` | A text was too long for its card. Shorten it, or use `--detail expanded`. |
| `requested aspect 1.78:1, achieved ...` | The graph is a long chain and cannot be reshaped; try `--direction down` or fewer nodes per group. |
| PNG smaller than expected, scale warning | The pixel budget (12 MP) kicked in; use `--max-megapixels` (up to 32) or SVG. |
| `Unknown theme "x"` | Run `archgen themes` to see the available names. |
| Nothing appears in `./.archgen` | History is off, or storage is global (`archgen config list`). |
