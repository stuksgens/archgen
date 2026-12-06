// Rasterizes standalone SVG markup into high-density PNG buffers locally via @resvg/resvg-js.
// Operates offline without launching any headless browser process.

import { Resvg } from "@resvg/resvg-js";

// Ref: SPEC-007 [BR-11a] — scales below 1 are allowed so large diagrams can fit the pixel budget.
const MIN_SCALE = 0.25;
const MAX_SCALE = 4;

/**
 * @summary Converts an SVG string into a high-DPI PNG byte array using Resvg.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function rasterizeSvgToPng(svg: string, width: number, scale = 2): Uint8Array {
  // Ref: SPEC-001 [BR-07, NR-01]
  const clampedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
  const targetWidth = Math.round(width * clampedScale);

  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: targetWidth,
    },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "Segoe UI",
    },
  });

  const rendered = resvg.render();
  return new Uint8Array(rendered.asPng());
}

