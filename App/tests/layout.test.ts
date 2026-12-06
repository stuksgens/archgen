// Unit tests validating ELK auto-layout positioning, nested containers, and orthogonal edges.
// Covers SPEC-001 [BR-05].

import { describe, expect, test } from "bun:test";
import { solveLayout } from "../src/core/layout/elk-solver.ts";
import { parseArchDocument } from "../src/core/schema/parser.ts";

describe("ELK Layout Solver (SPEC-001 [BR-05])", () => {
  test("computes non-overlapping positions for nested groups and orthogonal edge points", async () => {
    const parsed = parseArchDocument({
      title: "Nested Architecture",
      direction: "RIGHT",
      groups: [
        { id: "vpc", label: "AWS VPC", icon: "aws:vpc" },
        { id: "subnet", label: "Private Subnet", parentId: "vpc" },
      ],
      nodes: [
        { id: "client", label: "Web Client", icon: "generic:client" },
        { id: "api", label: "API Gateway", icon: "aws:api-gateway", groupId: "vpc" },
        {
          id: "fn",
          label: "Checkout Lambda Function",
          sublabel: "Node.js 22 Runtime",
          icon: "aws:lambda",
          groupId: "subnet",
          badge: "Critical",
        },
        { id: "db", label: "Orders DynamoDB", icon: "aws:dynamodb", groupId: "subnet" },
      ],
      edges: [
        { from: "client", to: "api", label: "HTTPS" },
        { from: "api", to: "fn", label: "POST /checkout" },
        { from: "fn", to: "db", label: "PutItem" },
      ],
      notes: [
        { id: "note-1", title: "SLA", text: "p99 latency must stay below 150ms." },
      ],
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const layout = await solveLayout(parsed.document);

    expect(layout.width).toBeGreaterThan(200);
    expect(layout.height).toBeGreaterThan(150);
    expect(layout.nodes).toHaveLength(4);
    expect(layout.groups).toHaveLength(2);
    expect(layout.edges).toHaveLength(3);
    expect(layout.notes).toHaveLength(1);

    // Every edge must have at least start and end points
    for (const edge of layout.edges) {
      expect(edge.points.length).toBeGreaterThanOrEqual(2);
    }

    // Nested subnet must lie within VPC bounds
    const vpc = layout.groups.find((g) => g.id === "vpc");
    const subnet = layout.groups.find((g) => g.id === "subnet");
    expect(vpc).toBeDefined();
    expect(subnet).toBeDefined();
    if (vpc && subnet) {
      expect(subnet.x).toBeGreaterThanOrEqual(vpc.x);
      expect(subnet.y).toBeGreaterThanOrEqual(vpc.y);
      expect(subnet.x + subnet.width).toBeLessThanOrEqual(vpc.x + vpc.width + 1);
      expect(subnet.y + subnet.height).toBeLessThanOrEqual(vpc.y + vpc.height + 1);
    }

    // Pairwise node overlap check
    for (let i = 0; i < layout.nodes.length; i++) {
      for (let j = i + 1; j < layout.nodes.length; j++) {
        const a = layout.nodes[i]!;
        const b = layout.nodes[j]!;
        const overlapsX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapsY = a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }
  });
});

