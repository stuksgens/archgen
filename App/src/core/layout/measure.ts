// Estimates deterministic pixel dimensions for cards, edge labels, and notes before layout.
// Ensures text never overflows node boundaries across headless offline environments.

import type { ArchNode, ArchNote } from "../schema/types.ts";

const TITLE_CHAR_WIDTH = 7.6;
const SUBLABEL_CHAR_WIDTH = 6.4;
const BADGE_CHAR_WIDTH = 6.2;
const MIN_CARD_WIDTH = 176;
const MAX_CARD_WIDTH = 320;
const ICON_BLOCK_WIDTH = 56;
const CARD_HORIZONTAL_PADDING = 24;

export interface Dimensions {
  width: number;
  height: number;
}

/**
 * @summary Computes deterministic width and height for a diagram node card.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function measureNodeCard(node: ArchNode): Dimensions {
  // Ref: SPEC-001 [BR-05]
  const titleWidth = Math.ceil(node.label.length * TITLE_CHAR_WIDTH);
  const sublabelWidth = node.sublabel ? Math.ceil(node.sublabel.length * SUBLABEL_CHAR_WIDTH) : 0;
  const badgeWidth = node.badge ? Math.ceil(node.badge.length * BADGE_CHAR_WIDTH) + 18 : 0;

  const textWidth = Math.max(titleWidth, sublabelWidth, badgeWidth);
  const rawWidth = ICON_BLOCK_WIDTH + textWidth + CARD_HORIZONTAL_PADDING;
  const width = Math.max(MIN_CARD_WIDTH, Math.min(MAX_CARD_WIDTH, rawWidth));

  let height = 64;
  if (node.sublabel) height += 14;
  if (node.badge) height += 20;

  return { width, height };
}

/**
 * @summary Estimates the width needed by the diagram title and subtitle so the canvas never clips them.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function measureHeaderWidth(title: string, subtitle?: string): number {
  // Ref: SPEC-007 [BR-12]
  const titleWidth = Math.ceil(title.length * 11.6);
  const subtitleWidth = subtitle ? Math.ceil(subtitle.length * 6.6) : 0;
  return Math.max(titleWidth, subtitleWidth);
}

/**
 * @summary Computes deterministic width and height for an edge label pill.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function measureEdgeLabel(label: string): Dimensions {
  // Ref: SPEC-001 [BR-05]
  const width = Math.max(44, Math.ceil(label.length * 6.6) + 16);
  return { width, height: 22 };
}

/**
 * @summary Wraps note prose into lines and computes deterministic note box dimensions.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function measureNoteBox(note: ArchNote, boxWidth = 280): { width: number; height: number; lines: string[] } {
  // Ref: SPEC-001 [BR-05]
  const maxCharsPerLine = Math.max(24, Math.floor((boxWidth - 28) / 6.5));
  const words = note.text.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) {
    lines.push(current);
  }

  const titleHeight = note.title ? 20 : 0;
  const bodyHeight = Math.max(1, lines.length) * 16;
  const height = 24 + titleHeight + bodyHeight;

  return { width: boxWidth, height, lines };
}

