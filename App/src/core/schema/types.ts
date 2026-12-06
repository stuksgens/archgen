// Defines the canonical Intermediate Representation (IR), layout geometry, and rendering contracts.
// Serves as the shared zero-I/O type layer consumed across schema, layout, themes, renderer, and CLI.

import type { LayoutMode, LayoutOptions } from "../layout/options.ts";
import type { ThemeFile } from "../themes/theme-file.ts";

export type DiagramDirection = "RIGHT" | "DOWN";
// Ref: SPEC-005 [BR-06]
export type LegacyThemeName = "aws-light" | "aws-dark";
// Ref: SPEC-005 [BR-06] — any string: built-in ids plus user-defined custom themes.
export type ThemeName = string;
export type EdgeStyle = "solid" | "dashed";
export type OutputFormat = "svg" | "png";

export interface ArchGroup {
  id: string;
  label: string;
  icon?: string;
  parentId?: string;
}

// Ref: SPEC-008 [BR-01, BR-03]
export type DetailLevel = "compact" | "normal" | "expanded";
export type GlossaryMode = "show" | "hidden";
export type NotesPlacement = "attached" | "below" | "markers" | "hidden";

export interface NodeValue {
  label: string;
  value: string;
}

export interface ArchNode {
  id: string;
  label: string;
  sublabel?: string;
  icon?: string;
  groupId?: string;
  badge?: string;
  /** Short `label: value` pairs shown as chips (max 6). */
  values?: NodeValue[];
  /** Short bullet list shown in the expanded detail level (max 5). */
  points?: string[];
}

export interface ArchEdge {
  id?: string;
  from: string;
  to: string;
  label?: string;
  style?: EdgeStyle;
  bidirectional?: boolean;
}

export interface ArchNote {
  id: string;
  title?: string;
  text: string;
  attachTo?: string;
}

export interface ArchGlossaryEntry {
  term: string;
  meaning: string;
}

export interface ArchDocument {
  title: string;
  subtitle?: string;
  direction: DiagramDirection;
  theme: ThemeName;
  groups: ArchGroup[];
  nodes: ArchNode[];
  edges: ArchEdge[];
  notes: ArchNote[];
  /** Plain-language definitions of terms used in the diagram (SPEC-008 Adendo #3); written by the author or the AI. */
  glossary?: ArchGlossaryEntry[];
  /** Optional size/shape options (SPEC-007); render flags override these. */
  layout?: LayoutOptions;
}

export interface RawArchDocument {
  title: string;
  subtitle?: string;
  direction?: DiagramDirection;
  theme?: ThemeName;
  groups?: ArchGroup[];
  nodes: ArchNode[];
  edges?: ArchEdge[];
  notes?: ArchNote[];
  glossary?: ArchGlossaryEntry[];
  layout?: LayoutOptions;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Pre-computed rich card content; positions are relative to the card's top-left corner. */
export interface CardLayout {
  detail: DetailLevel;
  title: string;
  titleY: number;
  sublabelLines: string[];
  sublabelY: number;
  badge?: { text: string; y: number };
  chips: { label: string; value: string; x: number; y: number; width: number }[];
  points: { lines: string[]; y: number }[];
  iconY: number;
}

export interface LayoutNode extends Rect {
  id: string;
  label: string;
  sublabel?: string;
  icon?: string;
  groupId?: string;
  badge?: string;
  /** Present only when the node uses the rich card renderer (SPEC-008). */
  card?: CardLayout;
}

export interface LayoutGroup extends Rect {
  id: string;
  label: string;
  icon?: string;
  parentId?: string;
  depth: number;
  /** Where the label pill sits on the top edge; omitted means left (SPEC-007 [BR-07a]). */
  labelAlign?: "center" | "right";
  /** The pill still sits on an edge after realignment, so it is drawn above the edges to stay readable. */
  labelOnTop?: boolean;
}

export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  style: EdgeStyle;
  bidirectional: boolean;
  points: Point[];
  labelPosition?: Point;
}

export interface LayoutNote extends Rect {
  id: string;
  title?: string;
  text: string;
  attachTo?: string;
  /** Dotted line from the target to this note (attached notes only). */
  connector?: Point[];
}

export interface LayoutMarker {
  number: number;
  /** Circle centre in canvas coordinates. */
  x: number;
  y: number;
  targetId: string;
}

export interface LegendItem {
  /** Absent for general items that point at nothing. */
  marker?: number;
  title?: string;
  lines: string[];
  source: "note" | "overflow";
  /** Offset from the legend panel top. */
  y: number;
  height: number;
}

export interface LegendLayout extends Rect {
  title: string;
  items: LegendItem[];
}

export interface LayoutGraph {
  width: number;
  height: number;
  headerHeight: number;
  groups: LayoutGroup[];
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  notes: LayoutNote[];
  markers?: LayoutMarker[];
  legend?: LegendLayout;
  glossary?: LegendLayout;
}

export interface ThemeTokens {
  name: ThemeName;
  canvasBg: string;
  dotColor: string;
  headerTitle: string;
  headerSubtitle: string;
  groupBg: string;
  groupBorder: string;
  groupLabelBg: string;
  groupLabelText: string;
  cardBg: string;
  cardBorder: string;
  cardShadow: string;
  cardTitle: string;
  cardSublabel: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  edgeStroke: string;
  edgeLabelBg: string;
  edgeLabelText: string;
  edgeLabelBorder: string;
  noteBg: string;
  noteBorder: string;
  noteAccent: string;
  noteTitle: string;
  noteText: string;
  iconSurface: string;
  // Ref: SPEC-008 [BR-09]
  markerBg: string;
  markerText: string;
  markerBorder: string;
  chipBg: string;
  chipText: string;
  chipBorder: string;
  legendBg: string;
  legendBorder: string;
  legendText: string;
  fontFamily: string;
  monoFontFamily: string;
}

// Ref: SPEC-003 [BR-03]
export type IconSource = "archgen" | "lucide" | "tabler" | "simple-icons";

export interface IconDefinition {
  id: string;
  category: "aws" | "generic";
  accentColor: string;
  svgBody: string;
  source: IconSource;
  /** SPDX identifier of the license covering this icon artwork. */
  license: string;
  /** One-line meaning, so agents pick the right icon. */
  description: string;
  /** Extra names that resolve to this icon (lowercase, hyphenated). */
  aliases: string[];
}

export interface ResolvedIcon {
  icon: IconDefinition;
  requested: string;
  matchedBy: "exact" | "fuzzy" | "fallback";
  warning?: string;
}

export interface RenderOptions {
  /** Explicit theme (built-in or custom); unknown names are an error. */
  theme?: ThemeName;
  /** Custom themes loaded by the caller (CLI/MCP read them from the store; core stays pure). */
  customThemes?: ThemeFile[];
  format?: OutputFormat;
  scale?: number;
  /** Overrides the document-level `layout` block field by field (SPEC-007 [BR-01]). */
  layout?: LayoutOptions;
  /** PNG megapixel budget (default 12, hard ceiling 32). */
  maxMegapixels?: number;
}

export interface RenderResult {
  svg: string;
  png?: Uint8Array;
  width: number;
  height: number;
  warnings: string[];
  layoutMode: LayoutMode;
  directionUsed: DiagramDirection;
  achievedAspect: number;
  /** Effective PNG scale after size limits and the megapixel budget (undefined for SVG output). */
  effectiveScale?: number;
  /** Theme actually applied (after fallback). */
  themeUsed: string;
  /** Detail level used for the cards (SPEC-008). */
  detail: DetailLevel;
  /** Number of truncated texts whose full content was moved to the legend. */
  overflowMoved: number;
  /** Number of numbered callout markers drawn. */
  calloutCount: number;
}

