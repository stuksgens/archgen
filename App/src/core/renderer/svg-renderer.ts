// Composes standalone design-system SVG diagrams from resolved layout geometry and theme tokens.
// Renders background grid, header, nested groups, orthogonal edges, icon cards, badges, and notes.

import type {
  ArchDocument,
  LayoutEdge,
  LayoutGraph,
  LayoutGroup,
  LayoutNode,
  LayoutNote,
  ThemeTokens,
} from "../schema/types.ts";
import { measureEdgeLabel, measureNoteBox } from "../layout/measure.ts";
import { groupLabelPill } from "../layout/quality.ts";
import { resolveIcon } from "../themes/icons.ts";
import { renderLegend, renderMarkers } from "./render-callouts.ts";
import { renderRichCard } from "./render-card.ts";
import { escapeXml } from "./svg-escape.ts";

export interface SvgRenderOutput {
  svg: string;
  warnings: string[];
}

function renderDefs(theme: ThemeTokens): string {
  return [
    "<defs>",
    `  <pattern id="bg-dots" width="20" height="20" patternUnits="userSpaceOnUse">`,
    `    <circle cx="2" cy="2" r="1" fill="${theme.dotColor}" opacity="0.65" />`,
    `  </pattern>`,
    `  <filter id="card-shadow" x="-10%" y="-10%" width="120%" height="130%">`,
    `    <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="${theme.cardShadow}" />`,
    `  </filter>`,
    `  <marker id="arrow-end" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`,
    `    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${theme.edgeStroke}" />`,
    `  </marker>`,
    "</defs>",
  ].join("\n");
}

function renderHeader(doc: ArchDocument, theme: ThemeTokens): string {
  const parts: string[] = [
    `<g id="diagram-header">`,
    `  <text x="40" y="64" font-family="${theme.fontFamily}" font-size="22" font-weight="700" fill="${theme.headerTitle}">${escapeXml(doc.title)}</text>`,
  ];
  if (doc.subtitle) {
    parts.push(
      `  <text x="40" y="88" font-family="${theme.fontFamily}" font-size="13" font-weight="400" fill="${theme.headerSubtitle}">${escapeXml(doc.subtitle)}</text>`,
    );
  }
  parts.push(`</g>`);
  return parts.join("\n");
}

function renderGroup(group: LayoutGroup, theme: ThemeTokens, warnings: string[]): { base: string; label?: string } {
  const iconResolved = group.icon ? resolveIcon(group.icon) : undefined;
  if (iconResolved?.warning) {
    warnings.push(iconResolved.warning);
  }

  const accent = iconResolved?.icon.accentColor ?? theme.groupBorder;
  const labelPaddingLeft = iconResolved ? 32 : 12;
  const pill = groupLabelPill(group);
  const dashAttr = group.depth > 0 ? ' stroke-dasharray="6 4"' : "";

  const body = `  <rect x="${group.x}" y="${group.y}" width="${group.width}" height="${group.height}" rx="12" fill="${theme.groupBg}" stroke="${accent}" stroke-width="1.6"${dashAttr} />`;
  const parts: string[] = [
    `  <rect x="${pill.x}" y="${group.y + 10}" width="${pill.width}" height="24" rx="6" fill="${theme.groupLabelBg}" />`,
  ];

  if (iconResolved) {
    parts.push(
      `  <g transform="translate(${pill.x + 6}, ${group.y + 13}) scale(0.75)" color="${accent}">${iconResolved.icon.svgBody}</g>`,
    );
  }

  parts.push(
    `  <text x="${pill.x + labelPaddingLeft}" y="${group.y + 26}" font-family="${theme.fontFamily}" font-size="12" font-weight="600" fill="${theme.groupLabelText}">${escapeXml(group.label)}</text>`,
  );
  const id = escapeXml(group.id);
  // Ref: SPEC-007 [BR-07a] — a pill that still sits on an edge is drawn above the edges so its text stays readable.
  if (group.labelOnTop) {
    return {
      base: [`<g id="group-${id}">`, body, "</g>"].join("\n"),
      label: [`<g id="group-label-${id}">`, ...parts, "</g>"].join("\n"),
    };
  }
  return { base: [`<g id="group-${id}">`, body, ...parts, "</g>"].join("\n") };
}

function renderEdge(edge: LayoutEdge, theme: ThemeTokens): string {
  if (edge.points.length < 2) return "";
  const pathData = edge.points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");
  const dashAttr = edge.style === "dashed" ? ' stroke-dasharray="6 4"' : "";
  const markerStart = edge.bidirectional ? ' marker-start="url(#arrow-end)"' : "";

  const parts: string[] = [
    `<g id="edge-${escapeXml(edge.id)}">`,
    `  <path d="${pathData}" fill="none" stroke="${theme.edgeStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"${dashAttr}${markerStart} marker-end="url(#arrow-end)" />`,
  ];

  if (edge.label && edge.labelPosition) {
    const dims = measureEdgeLabel(edge.label);
    const rx = edge.labelPosition.x - dims.width / 2;
    const ry = edge.labelPosition.y - dims.height / 2;
    parts.push(
      `  <rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${dims.width}" height="${dims.height}" rx="6" fill="${theme.edgeLabelBg}" stroke="${theme.edgeLabelBorder}" stroke-width="1" />`,
      `  <text x="${edge.labelPosition.x.toFixed(1)}" y="${(edge.labelPosition.y + 4).toFixed(1)}" text-anchor="middle" font-family="${theme.fontFamily}" font-size="11" font-weight="500" fill="${theme.edgeLabelText}">${escapeXml(edge.label)}</text>`,
    );
  }

  parts.push(`</g>`);
  return parts.join("\n");
}

function renderNode(node: LayoutNode, theme: ThemeTokens, warnings: string[]): string {
  const resolved = resolveIcon(node.icon);
  if (resolved.warning) {
    warnings.push(resolved.warning);
  }

  const accent = resolved.icon.accentColor;
  const iconBoxSize = 36;
  const iconX = node.x + 12;
  const iconY = node.y + Math.floor((node.height - iconBoxSize) / 2);
  const textX = node.x + 58;

  const hasSublabel = Boolean(node.sublabel);
  const hasBadge = Boolean(node.badge);
  let titleY = node.y + 36;
  if (hasSublabel && hasBadge) titleY = node.y + 28;
  else if (hasSublabel || hasBadge) titleY = node.y + 30;

  const parts: string[] = [
    `<g id="node-${escapeXml(node.id)}">`,
    `  <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="10" fill="${theme.cardBg}" stroke="${theme.cardBorder}" stroke-width="1.3" filter="url(#card-shadow)" />`,
    `  <rect x="${node.x}" y="${node.y}" width="4" height="${node.height}" rx="2" fill="${accent}" />`,
    `  <rect x="${iconX}" y="${iconY}" width="${iconBoxSize}" height="${iconBoxSize}" rx="8" fill="${theme.iconSurface}" />`,
    `  <g transform="translate(${iconX + 6}, ${iconY + 6})" color="${accent}">${resolved.icon.svgBody}</g>`,
    `  <text x="${textX}" y="${titleY}" font-family="${theme.fontFamily}" font-size="13" font-weight="600" fill="${theme.cardTitle}">${escapeXml(node.label)}</text>`,
  ];

  if (node.sublabel) {
    parts.push(
      `  <text x="${textX}" y="${titleY + 17}" font-family="${theme.fontFamily}" font-size="11" fill="${theme.cardSublabel}">${escapeXml(node.sublabel)}</text>`,
    );
  }

  if (node.badge) {
    const badgeY = hasSublabel ? titleY + 26 : titleY + 12;
    const badgeW = Math.ceil(node.badge.length * 6.2) + 14;
    parts.push(
      `  <rect x="${textX}" y="${badgeY}" width="${badgeW}" height="18" rx="9" fill="${theme.badgeBg}" stroke="${theme.badgeBorder}" stroke-width="1" />`,
      `  <text x="${textX + 7}" y="${badgeY + 12.5}" font-family="${theme.monoFontFamily}" font-size="10" font-weight="600" fill="${theme.badgeText}">${escapeXml(node.badge)}</text>`,
    );
  }

  parts.push(`</g>`);
  return parts.join("\n");
}

function renderConnector(note: LayoutNote, theme: ThemeTokens): string {
  if (!note.connector) return "";
  const d = note.connector.map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(" ");
  return `<path id="note-link-${escapeXml(note.id)}" d="${d}" fill="none" stroke="${theme.noteAccent}" stroke-width="1.4" stroke-dasharray="2 4" stroke-linecap="round" />`;
}

function renderNote(note: LayoutNote, theme: ThemeTokens): string {
  const measured = measureNoteBox(note, note.width);
  const parts: string[] = [
    `<g id="note-${escapeXml(note.id)}">`,
    `  <rect x="${note.x}" y="${note.y}" width="${note.width}" height="${note.height}" rx="8" fill="${theme.noteBg}" stroke="${theme.noteBorder}" stroke-width="1.2" />`,
    `  <rect x="${note.x}" y="${note.y}" width="4" height="${note.height}" rx="2" fill="${theme.noteAccent}" />`,
  ];

  let textY = note.y + 20;
  if (note.title) {
    parts.push(
      `  <text x="${note.x + 14}" y="${textY}" font-family="${theme.fontFamily}" font-size="12" font-weight="700" fill="${theme.noteTitle}">${escapeXml(note.title)}</text>`,
    );
    textY += 18;
  }

  for (const line of measured.lines) {
    parts.push(
      `  <text x="${note.x + 14}" y="${textY}" font-family="${theme.fontFamily}" font-size="11" fill="${theme.noteText}">${escapeXml(line)}</text>`,
    );
    textY += 16;
  }

  parts.push(`</g>`);
  return parts.join("\n");
}

/**
 * @summary Renders a complete standalone SVG diagram from a validated document and solved layout.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function renderSvg(
  doc: ArchDocument,
  layout: LayoutGraph,
  theme: ThemeTokens,
  display: { width: number; height: number } = { width: layout.width, height: layout.height },
): SvgRenderOutput {
  // Ref: SPEC-001 [BR-06, NR-03], SPEC-007 [BR-05]
  const warnings: string[] = [];
  const sortedGroups = [...layout.groups].sort((a, b) => a.depth - b.depth);
  const renderedGroups = sortedGroups.map((g) => renderGroup(g, theme, warnings));

  const sections: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${display.width}" height="${display.height}" viewBox="0 0 ${layout.width} ${layout.height}">`,
    renderDefs(theme),
    `<rect width="${layout.width}" height="${layout.height}" fill="${theme.canvasBg}" />`,
    `<rect width="${layout.width}" height="${layout.height}" fill="url(#bg-dots)" />`,
    renderHeader(doc, theme),
    ...renderedGroups.map((g) => g.base),
    ...layout.edges.map((e) => renderEdge(e, theme)),
    ...renderedGroups.flatMap((g) => (g.label ? [g.label] : [])),
    ...layout.nodes.map((n) => (n.card ? renderRichCard(n, theme, warnings) : renderNode(n, theme, warnings))),
    ...layout.notes.map((n) => renderConnector(n, theme)).filter(Boolean),
    ...layout.notes.map((n) => renderNote(n, theme)),
    ...(layout.legend ? [renderLegend(layout.legend, theme)] : []),
    ...(layout.glossary ? [renderLegend(layout.glossary, theme, "glossary")] : []),
    ...(layout.markers ? renderMarkers(layout.markers, theme) : []),
    `</svg>`,
  ];

  return {
    svg: sections.join("\n"),
    warnings,
  };
}

