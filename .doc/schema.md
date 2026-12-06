# Canonical JSON Schema (`.arch.json`)

ArchGen reads a declarative JSON document describing **topology and semantics** — never manual `(x, y)` coordinates. The layout solver handles container sizing, nesting, and orthogonal edge routing automatically.

## Top-Level Fields

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `title` | `string` | Yes | — | Diagram header title. |
| `subtitle` | `string` | No | — | Optional subtitle rendered below the title. |
| `direction` | `"horizontal" \| "vertical"` (or `"RIGHT" \| "DOWN"`) | No | `"RIGHT"` | Flow direction: `horizontal` (= `RIGHT`) reads left to right, `vertical` (= `DOWN`) top to bottom. Any case is accepted. |
| `theme` | `"aws-light" \| "aws-dark"` | No | `"aws-light"` | Visual design system theme. |
| `groups` | `ArchGroup[]` | No | `[]` | Nested containers (e.g. VPCs, subnets, bounded contexts). |
| `nodes` | `ArchNode[]` | Yes (min 1) | — | Individual architecture cards. |
| `edges` | `ArchEdge[]` | No | `[]` | Directed or bidirectional connections between nodes/groups. |
| `notes` | `ArchNote[]` | No | `[]` | Business rule or SLO callout cards rendered in the footer. |
| `glossary` | `{ term, meaning }[]` | No | — | Plain-language explanations of jargon (max 20 entries; `term` <= 24, `meaning` <= 160 characters; terms are unique ignoring case). Drawn as a "Glossary" panel at the bottom. You or the AI write the meanings; ArchGen never guesses them. |

---

## Object Definitions

### `ArchGroup`

```json
{
  "id": "private-subnet",
  "label": "Private Application Subnet",
  "icon": "aws:vpc",
  "parentId": "vpc"
}
```

- `id` (required): Globally unique identifier across all groups and nodes.
- `label` (required): Display label in the container header pill.
- `icon` (optional): Built-in icon ID. Also tints the container border accent.
- `parentId` (optional): References another `group.id` for recursive nesting. Cycles are rejected.

### `ArchNode`

```json
{
  "id": "checkout-fn",
  "label": "Checkout Lambda",
  "sublabel": "Node.js 22 ARM64",
  "icon": "aws:lambda",
  "groupId": "private-subnet",
  "badge": "Idempotent"
}
```

- `id` (required): Globally unique identifier across all nodes and groups.
- `label` (required): Primary card title.
- `sublabel` (optional): Secondary technical detail (runtime, protocol, tier).
- `icon` (optional): Built-in icon ID (falls back gracefully if unknown).
- `groupId` (optional): Places the node inside the specified `group.id`.
- `badge` (optional): Highlight pill rendered below the sublabel.

### `ArchEdge`

```json
{
  "from": "checkout-fn",
  "to": "queue",
  "label": "Enqueue Tx",
  "style": "dashed",
  "bidirectional": false
}
```

- `from` / `to` (required): Must match an existing `node.id` or `group.id`.
- `label` (optional): Text pill placed along the orthogonal edge path.
- `style` (optional): `"solid"` (default) or `"dashed"`.
- `bidirectional` (optional): Draws arrowheads on both ends when `true`.

### `ArchNote`

```json
{
  "id": "note-slo",
  "title": "Performance SLO",
  "text": "Synchronous checkout stays under 180ms p99."
}
```

---

## Optional `layout` Block

```json
{ "layout": { "mode": "contained", "aspect": "16:9", "maxWidth": 1920 } }
```

| Field | Type | Description |
| :--- | :--- | :--- |
| `mode` | `"full" \| "contained"` | `full` (default) keeps any size; `contained` reshapes toward `aspect`. |
| `aspect` | `string \| number` | `"16:9"`, `"4:3"`, `"1:1"`, `"wide"`, `"standard"`, `"square"` or a number between 0.25 and 4. Requires `contained` (implied when omitted). |
| `maxWidth`, `maxHeight` | `integer` | Output size limits in pixels (320-16384). |
| `direction` | `"horizontal" \| "vertical" \| "auto"` (or `RIGHT`/`DOWN`/`AUTO`) | Overrides the top-level `direction`; `auto` tries both. |
| `glossary` | `"show" \| "hidden"` | `show` (default) draws the document's `glossary`; `hidden` omits it without editing the JSON. |
| `detail` | `"compact" \| "normal" \| "expanded"` | Card detail: icon+title / default (up to 2 `values`) / everything incl. `points`. |
| `notes` | `"below" \| "markers" \| "attached" \| "hidden"` | `attached` puts each note with `attachTo` beside its target (dotted connector, no overlap); `markers` turns them into numbered yellow markers plus a legend. |

Unknown keys are rejected so typos are caught early. Render flags (`--layout`, `--aspect`, ...) override this block.

## Rich Cards: `values` and `points`

Nodes accept `values` (`[{ "label": "p99", "value": "180 ms" }]`, max 6; label <= 24, value <= 40 chars) and `points` (short bullets, max 5, <= 120 chars). Notes: title <= 80, text <= 1000 chars. Text that does not fit its card is truncated with an ellipsis and its full text moves to the legend, with a warning. See `examples/rich/01-rich-cards.arch.json`.

## Icons

Use curated ids (`archgen options`) such as `generic:load-balancer`, or any bundled Lucide icon as `lucide:<name>`. Search with `archgen icons --search <term>`.

## Validation & Icon Fallback Rules

- **Strict Referential Integrity**: Duplicate IDs, unknown `groupId`/`parentId`, broken `edge.from`/`edge.to`, and cyclic group hierarchies fail validation with exact field paths.
- **Graceful Icon Resolution**:
  1. Exact match (e.g. `aws:lambda`).
  2. Fuzzy match for unprefixed names (e.g. `lambda` → `aws:lambda`).
  3. Safe fallback to `generic:default` with a non-fatal warning — diagrams never fail because of an unfamiliar icon name.
- **XML/SVG Escaping**: All text fields are XML-escaped automatically.

## Built-in Icons

Run `archgen icons` for the live catalog. Built-in sets include:
- **AWS**: `aws:api-gateway`, `aws:lambda`, `aws:sqs`, `aws:sns`, `aws:dynamodb`, `aws:rds`, `aws:s3`, `aws:ec2`, `aws:ecs`, `aws:cloudfront`, `aws:vpc`, `aws:cognito`, `aws:eventbridge`
- **Generic**: `generic:user`, `generic:client`, `generic:service`, `generic:database`, `generic:queue`, `generic:cache`, `generic:external`, `generic:default`

## Complete Example

See [10-payment-architecture.arch.json](../App/examples/templates/10-payment-architecture.arch.json) for a full production-style serverless payment topology.

