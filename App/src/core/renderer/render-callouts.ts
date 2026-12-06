// Draws numbered yellow callout markers and the legend panel that carries their full text (SPEC-008).
// Marker numbers come from the layout (system generated); all user text is escaped (SEC-01).

import type { LayoutMarker, LegendLayout, ThemeTokens } from "../schema/types.ts";
import { MARKER_RADIUS } from "../layout/callouts.ts";
import { escapeXml } from "./svg-escape.ts";

function renderMarkerCircle(cx: number, cy: number, radius: number, label: number, theme: ThemeTokens, id: string): string {
  const fontSize = label >= 10 ? 10 : 11;
  return [
    `<g id="${id}">`,
    `  <circle cx="${cx}" cy="${cy}" r="${radius}" fill="${theme.markerBg}" stroke="${theme.markerBorder}" stroke-width="2" />`,
    `  <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-family="${theme.fontFamily}" font-size="${fontSize}" font-weight="700" fill="${theme.markerText}">${label}</text>`,
    `</g>`,
  ].join("\n");
}

/**
 * @summary Renders the numbered markers anchored on the top-right corner of their targets.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function renderMarkers(markers: LayoutMarker[], theme: ThemeTokens): string[] {
  // Ref: SPEC-008 [BR-05, BR-08]
  return markers.map((marker) => renderMarkerCircle(marker.x, marker.y, MARKER_RADIUS, marker.number, theme, `marker-${marker.number}`));
}

/**
 * @summary Renders the legend panel: title, numbered entries and general (unnumbered) items.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function renderLegend(legend: LegendLayout, theme: ThemeTokens, id = "legend"): string {
  // Ref: SPEC-008 [BR-06, BR-08]
  const font = theme.fontFamily;
  const parts: string[] = [
    `<g id="${id}">`,
    `  <rect x="${legend.x}" y="${legend.y}" width="${legend.width}" height="${legend.height}" rx="10" fill="${theme.legendBg}" stroke="${theme.legendBorder}" stroke-width="1.2" />`,
    `  <text x="${legend.x + 16}" y="${legend.y + 24}" font-family="${font}" font-size="13" font-weight="700" fill="${theme.legendText}">${escapeXml(legend.title)}</text>`,
  ];

  for (const item of legend.items) {
    const top = legend.y + item.y;
    const textX = legend.x + 44;
    if (item.marker !== undefined) {
      parts.push(renderMarkerCircle(legend.x + 28, top + 9, 9, item.marker, theme, `legend-marker-${item.marker}`));
    } else {
      parts.push(`  <circle cx="${legend.x + 28}" cy="${top + 9}" r="3.5" fill="${theme.legendBorder}" />`);
    }
    let baseline = top + 13;
    if (item.title) {
      parts.push(
        `  <text x="${textX}" y="${baseline}" font-family="${font}" font-size="12" font-weight="700" fill="${theme.legendText}">${escapeXml(item.title)}</text>`,
      );
      baseline += 17;
    }
    for (const line of item.lines) {
      parts.push(
        `  <text x="${textX}" y="${baseline}" font-family="${font}" font-size="11" fill="${theme.legendText}">${escapeXml(line)}</text>`,
      );
      baseline += 14;
    }
  }

  parts.push(`</g>`);
  return parts.join("\n");
}
