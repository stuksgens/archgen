// Draws rich node cards (SPEC-008): title, wrapped description, badge, value chips and bullet points.
// Used only for nodes carrying a pre-computed CardLayout; legacy cards keep the original renderer byte-for-byte.

import type { LayoutNode, ThemeTokens } from "../schema/types.ts";
import { resolveIcon } from "../themes/icons.ts";
import { escapeXml } from "./svg-escape.ts";

/**
 * @summary Renders a rich card node (icon, title, description lines, badge, chips and bullets) as SVG.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function renderRichCard(node: LayoutNode, theme: ThemeTokens, warnings: string[]): string {
  // Ref: SPEC-008 [BR-03, BR-04, BR-08]
  const card = node.card!;
  const resolved = resolveIcon(node.icon);
  if (resolved.warning) warnings.push(resolved.warning);

  const accent = resolved.icon.accentColor;
  const iconSize = 36;
  const iconX = node.x + 12;
  const iconY = node.y + card.iconY;
  const textX = node.x + 58;
  const font = theme.fontFamily;

  const parts: string[] = [
    `<g id="node-${escapeXml(node.id)}">`,
    `  <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="10" fill="${theme.cardBg}" stroke="${theme.cardBorder}" stroke-width="1.3" filter="url(#card-shadow)" />`,
    `  <rect x="${node.x}" y="${node.y}" width="4" height="${node.height}" rx="2" fill="${accent}" />`,
    `  <rect x="${iconX}" y="${iconY}" width="${iconSize}" height="${iconSize}" rx="8" fill="${theme.iconSurface}" />`,
    `  <g transform="translate(${iconX + 6}, ${iconY + 6})" color="${accent}">${resolved.icon.svgBody}</g>`,
    `  <text x="${textX}" y="${node.y + card.titleY}" font-family="${font}" font-size="13" font-weight="600" fill="${theme.cardTitle}">${escapeXml(card.title)}</text>`,
  ];

  card.sublabelLines.forEach((line, index) => {
    parts.push(
      `  <text x="${textX}" y="${node.y + card.sublabelY + index * 14}" font-family="${font}" font-size="11" fill="${theme.cardSublabel}">${escapeXml(line)}</text>`,
    );
  });

  if (card.badge) {
    const badgeWidth = Math.ceil(card.badge.text.length * 6.2) + 14;
    const badgeY = node.y + card.badge.y;
    parts.push(
      `  <rect x="${textX}" y="${badgeY}" width="${badgeWidth}" height="18" rx="9" fill="${theme.badgeBg}" stroke="${theme.badgeBorder}" stroke-width="1" />`,
      `  <text x="${textX + 7}" y="${badgeY + 12.5}" font-family="${theme.monoFontFamily}" font-size="10" font-weight="600" fill="${theme.badgeText}">${escapeXml(card.badge.text)}</text>`,
    );
  }

  for (const chip of card.chips) {
    const chipX = textX + chip.x;
    const chipY = node.y + chip.y;
    const value = chip.value ? ` <tspan font-weight="700">${escapeXml(chip.value)}</tspan>` : "";
    parts.push(
      `  <rect x="${chipX}" y="${chipY}" width="${chip.width}" height="18" rx="9" fill="${theme.chipBg}" stroke="${theme.chipBorder}" stroke-width="1" />`,
      `  <text x="${chipX + 8}" y="${chipY + 12.5}" font-family="${font}" font-size="10" fill="${theme.chipText}">${escapeXml(chip.label)}${value}</text>`,
    );
  }

  for (const point of card.points) {
    point.lines.forEach((line, index) => {
      const y = node.y + point.y + index * 13;
      if (index === 0) {
        parts.push(`  <circle cx="${textX + 3}" cy="${y - 3.5}" r="1.8" fill="${accent}" />`);
      }
      parts.push(
        `  <text x="${textX + 10}" y="${y}" font-family="${font}" font-size="11" fill="${theme.cardSublabel}">${escapeXml(line)}</text>`,
      );
    });
  }

  parts.push(`</g>`);
  return parts.join("\n");
}
