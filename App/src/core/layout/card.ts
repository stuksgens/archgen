// Deterministic text wrapping and rich-card geometry (title, description, badge, value chips, bullet points).
// Pure: decides which cards need the rich renderer, how text wraps and which excess text must move to the legend.

import type { ArchNode, CardLayout, DetailLevel } from "../schema/types.ts";
import { measureNodeCard, type Dimensions } from "./measure.ts";

// Ref: SPEC-008 [BR-04]
export const CHAR_WIDTH = { title: 7.6, sublabel: 6.4, badge: 6.2, chip: 6.0, point: 6.4 } as const;
const MAX_CARD_WIDTH = 320;
const MIN_CARD_WIDTH = 176;
const MIN_COMPACT_WIDTH = 120;
const COMPACT_INSET = 72;
const TEXT_INSET = 80; // icon block (56) + right padding (24)
const CHIP_HEIGHT = 18;
const CHIP_GAP = 6;
const ROW_GAP = 4;
const SUBLABEL_LINE = 14;
const POINT_LINE = 13;
const POINT_INDENT = 10;
const TOP_PAD = 14;
const BOTTOM_PAD = 12;
const ELLIPSIS = "…";

const VISIBLE_VALUES: Record<DetailLevel, number> = { compact: 0, normal: 2, expanded: 6 };
const SUBLABEL_LINES: Record<DetailLevel, number> = { compact: 0, normal: 2, expanded: 3 };
const POINT_LINES = 2;

export interface OverflowItem {
  /** Node that owns the truncated text. */
  nodeId: string;
  title: string;
  text: string;
}

export interface CardResult extends Dimensions {
  /** Undefined means the legacy renderer draws this card unchanged (byte-identical output). */
  card?: CardLayout;
  overflow: OverflowItem[];
}

function isWide(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0x1f300 && code <= 0x1faff)
  );
}

/**
 * @summary Estimates the rendered pixel width of a string; wide (CJK/emoji) glyphs count as ~1.9 characters.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function textWidthPx(text: string, charWidth: number): number {
  // Ref: SPEC-008 [BR-04]
  let units = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    units += code < 128 ? 1 : isWide(code) ? 1.9 : 1.1;
  }
  return Math.ceil(units * charWidth);
}

function fitWithEllipsis(text: string, maxPx: number, charWidth: number): string {
  const chars = [...text.trimEnd()];
  while (chars.length > 0 && textWidthPx(chars.join("") + ELLIPSIS, charWidth) > maxPx) chars.pop();
  return chars.join("").trimEnd() + ELLIPSIS;
}

function splitLongWord(word: string, maxPx: number, charWidth: number): string[] {
  const pieces: string[] = [];
  let current = "";
  for (const char of word) {
    if (current && textWidthPx(current + char, charWidth) > maxPx) {
      pieces.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

/**
 * @summary Wraps text by word into lines no wider than maxPx and truncates with an ellipsis past maxLines.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function wrapText(
  text: string,
  maxPx: number,
  charWidth: number,
  maxLines: number,
): { lines: string[]; truncated: boolean } {
  // Ref: SPEC-008 [BR-04, BR-12]
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const pieces = textWidthPx(word, charWidth) > maxPx ? splitLongWord(word, maxPx, charWidth) : [word];
    for (const piece of pieces) {
      const candidate = current ? `${current} ${piece}` : piece;
      if (current && textWidthPx(candidate, charWidth) > maxPx) {
        lines.push(current);
        current = piece;
      } else {
        current = candidate;
      }
    }
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return { lines, truncated: false };
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = fitWithEllipsis(`${kept[maxLines - 1]!} ${lines[maxLines]!}`, maxPx, charWidth);
  return { lines: kept, truncated: true };
}

function legacyTextFits(node: ArchNode): boolean {
  const limit = MAX_CARD_WIDTH - TEXT_INSET;
  return (
    Math.ceil(node.label.length * CHAR_WIDTH.title) <= limit &&
    (!node.sublabel || Math.ceil(node.sublabel.length * CHAR_WIDTH.sublabel) <= limit) &&
    (!node.badge || Math.ceil(node.badge.length * CHAR_WIDTH.badge) + 18 <= limit)
  );
}

function needsRichCard(node: ArchNode, detail: DetailLevel): boolean {
  if (detail === "compact") return true;
  const hasValues = (node.values?.length ?? 0) > 0;
  const hasPoints = (node.points?.length ?? 0) > 0;
  if (detail === "normal" && hasValues) return true;
  if (detail === "expanded" && (hasValues || hasPoints)) return true;
  return !legacyTextFits(node);
}

function chipWidth(label: string, value: string): number {
  return textWidthPx(`${label} ${value}`, CHAR_WIDTH.chip) + 16;
}

function naturalTextWidth(node: ArchNode, detail: DetailLevel): number {
  let natural = textWidthPx(node.label, CHAR_WIDTH.title);
  if (detail === "compact") return natural;
  if (node.sublabel) natural = Math.max(natural, textWidthPx(node.sublabel, CHAR_WIDTH.sublabel));
  if (node.badge) natural = Math.max(natural, textWidthPx(node.badge, CHAR_WIDTH.badge) + 18);
  for (const item of (node.values ?? []).slice(0, VISIBLE_VALUES[detail])) {
    natural = Math.max(natural, chipWidth(item.label, item.value));
  }
  if (detail === "expanded") {
    for (const point of node.points ?? []) {
      natural = Math.max(natural, textWidthPx(point, CHAR_WIDTH.point) + POINT_INDENT);
    }
  }
  return natural;
}

/**
 * @summary Computes a card's size, wrapped content and the texts that had to be truncated, for one detail level.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function computeCard(node: ArchNode, detail: DetailLevel): CardResult {
  // Ref: SPEC-008 [BR-03, BR-04, BR-07, BR-11]
  if (!needsRichCard(node, detail)) {
    return { ...measureNodeCard(node), overflow: [] };
  }

  const overflow: OverflowItem[] = [];
  const minWidth = detail === "compact" ? MIN_COMPACT_WIDTH : MIN_CARD_WIDTH;
  const inset = detail === "compact" ? COMPACT_INSET : TEXT_INSET;
  const width = Math.max(minWidth, Math.min(MAX_CARD_WIDTH, naturalTextWidth(node, detail) + inset));
  const avail = width - inset;

  const title = wrapText(node.label, avail, CHAR_WIDTH.title, 1);
  if (title.truncated) overflow.push({ nodeId: node.id, title: node.label, text: node.label });
  const titleY = detail === "compact" ? 0 : TOP_PAD + 13;

  if (detail === "compact") {
    const card: CardLayout = {
      detail,
      title: title.lines[0] ?? node.label,
      titleY: 33,
      sublabelLines: [],
      sublabelY: 0,
      chips: [],
      points: [],
      iconY: 10,
    };
    return { width, height: 56, card, overflow };
  }

  let cursor = TOP_PAD + 18;

  let sublabelLines: string[] = [];
  const sublabelY = cursor + 10;
  if (node.sublabel) {
    const wrapped = wrapText(node.sublabel, avail, CHAR_WIDTH.sublabel, SUBLABEL_LINES[detail]);
    sublabelLines = wrapped.lines;
    if (wrapped.truncated) overflow.push({ nodeId: node.id, title: node.label, text: node.sublabel });
    cursor += sublabelLines.length * SUBLABEL_LINE + 2;
  }

  let badge: CardLayout["badge"];
  if (node.badge) {
    const fitted = wrapText(node.badge, avail - 18, CHAR_WIDTH.badge, 1);
    if (fitted.truncated) overflow.push({ nodeId: node.id, title: node.label, text: node.badge });
    badge = { text: fitted.lines[0] ?? node.badge, y: cursor + 2 };
    cursor += CHIP_HEIGHT + 6;
  }

  const chips: CardLayout["chips"] = [];
  let chipX = 0;
  let rowStart = cursor;
  for (const item of (node.values ?? []).slice(0, VISIBLE_VALUES[detail])) {
    let { label, value } = item;
    let widthPx = chipWidth(label, value);
    if (widthPx > avail) {
      overflow.push({ nodeId: node.id, title: node.label, text: `${label}: ${value}` });
      const fitted = fitWithEllipsis(`${label} ${value}`, avail - 16, CHAR_WIDTH.chip);
      const space = fitted.indexOf(" ");
      label = space > 0 ? fitted.slice(0, space) : fitted;
      value = space > 0 ? fitted.slice(space + 1) : "";
      widthPx = avail;
    }
    if (chipX > 0 && chipX + widthPx > avail) {
      chipX = 0;
      rowStart += CHIP_HEIGHT + ROW_GAP;
    }
    chips.push({ label, value, x: chipX, y: rowStart, width: widthPx });
    chipX += widthPx + CHIP_GAP;
  }
  if (chips.length > 0) cursor = rowStart + CHIP_HEIGHT + ROW_GAP;

  const points: CardLayout["points"] = [];
  if (detail === "expanded") {
    for (const point of node.points ?? []) {
      const wrapped = wrapText(point, avail - POINT_INDENT, CHAR_WIDTH.point, POINT_LINES);
      if (wrapped.truncated) overflow.push({ nodeId: node.id, title: node.label, text: point });
      points.push({ lines: wrapped.lines, y: cursor + 10 });
      cursor += wrapped.lines.length * POINT_LINE + 3;
    }
  }

  const height = Math.max(64, cursor + BOTTOM_PAD);
  const card: CardLayout = {
    detail,
    title: title.lines[0] ?? node.label,
    titleY,
    sublabelLines,
    sublabelY,
    badge,
    chips,
    points,
    iconY: height <= 80 ? Math.floor((height - 36) / 2) : TOP_PAD,
  };
  return { width, height, card, overflow };
}
