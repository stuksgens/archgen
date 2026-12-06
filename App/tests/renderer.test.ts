// Unit tests validating SVG rendering, XML injection escaping, and PNG rasterization.
// Covers SPEC-001 [BR-06], [BR-07], [NR-01], and [NR-03].

import { describe, expect, test } from "bun:test";
import { renderArchitecture } from "../src/core/pipeline.ts";

describe("SVG & PNG Renderer (SPEC-001 [BR-06, BR-07, NR-01, NR-03])", () => {
  test("renders valid SVG and escapes special XML characters safely", async () => {
    const result = await renderArchitecture(
      {
        title: "Payments & Billing <script>alert(1)</script>",
        subtitle: "Quotes \"double\" & 'single'",
        nodes: [
          { id: "a", label: "Auth <Service>", icon: "aws:cognito", badge: "OAuth2 & OIDC" },
          { id: "b", label: "Unknown Box", icon: "aws:totally-fake-icon" },
        ],
        edges: [{ from: "a", to: "b", label: "JWT -> Verify" }],
        notes: [{ id: "n1", title: "Rule <1>", text: "Never trust raw <input>." }],
      },
      { theme: "aws-dark", format: "svg" },
    );

    expect(result.svg.startsWith("<svg")).toBe(true);
    expect(result.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(result.svg).not.toContain("<script>");
    expect(result.svg).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(result.svg).toContain("&amp;");
    expect(result.warnings.length).toBeGreaterThanOrEqual(1);
    expect(result.png).toBeUndefined();
  });

  test("rasterizes high-resolution PNG locally with valid PNG magic header", async () => {
    const result = await renderArchitecture(
      {
        title: "PNG Export Test",
        nodes: [
          { id: "api", label: "API Gateway", icon: "aws:api-gateway" },
          { id: "db", label: "DynamoDB", icon: "aws:dynamodb" },
        ],
        edges: [{ from: "api", to: "db", label: "Query" }],
      },
      { theme: "aws-light", format: "png", scale: 2 },
    );

    expect(result.png).toBeDefined();
    if (!result.png) return;

    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    expect(result.png.length).toBeGreaterThan(1000);
    expect(result.png[0]).toBe(0x89);
    expect(result.png[1]).toBe(0x50);
    expect(result.png[2]).toBe(0x4e);
    expect(result.png[3]).toBe(0x47);
  });
});

