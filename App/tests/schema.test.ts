// Unit tests validating canonical IR schema parsing and referential integrity rules.
// Covers SPEC-001 [BR-01] and [BR-02].

import { describe, expect, test } from "bun:test";
import { parseArchDocument } from "../src/core/schema/parser.ts";

describe("Schema Parser (SPEC-001 [BR-01, BR-02])", () => {
  test("parses a complete valid document with defaults applied", () => {
    const raw = {
      title: "Payment Platform",
      subtitle: "Production AWS Topology",
      groups: [
        { id: "vpc", label: "AWS VPC", icon: "aws:vpc" },
        { id: "private-subnet", label: "Private Subnet", parentId: "vpc" },
      ],
      nodes: [
        { id: "api", label: "API Gateway", icon: "aws:api-gateway", groupId: "vpc" },
        {
          id: "worker",
          label: "Payment Worker",
          sublabel: "Node 22",
          icon: "aws:lambda",
          groupId: "private-subnet",
          badge: "Async",
        },
      ],
      edges: [
        { from: "api", to: "worker", label: "Invoke", style: "dashed" as const },
      ],
      notes: [
        { id: "n1", title: "Idempotency", text: "All requests carry Idempotency-Key." },
      ],
    };

    const result = parseArchDocument(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.document.title).toBe("Payment Platform");
    expect(result.document.direction).toBe("RIGHT");
    expect(result.document.theme).toBe("aws-light");
    expect(result.document.groups).toHaveLength(2);
    expect(result.document.nodes).toHaveLength(2);
    expect(result.document.edges).toHaveLength(1);
    expect(result.document.notes).toHaveLength(1);
  });

  test("rejects duplicate IDs across nodes and groups", () => {
    const raw = {
      title: "Duplicate ID Test",
      groups: [{ id: "dup", label: "VPC" }],
      nodes: [{ id: "dup", label: "Lambda" }],
    };

    const result = parseArchDocument(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes("dup"))).toBe(true);
  });

  test("rejects edges referencing missing nodes or groups", () => {
    const raw = {
      title: "Broken Edge Test",
      nodes: [{ id: "a", label: "Service A" }],
      edges: [{ from: "a", to: "missing-node" }],
    };

    const result = parseArchDocument(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes("missing-node"))).toBe(true);
  });

  test("rejects nodes referencing unknown groupId", () => {
    const raw = {
      title: "Unknown Group Test",
      nodes: [{ id: "a", label: "Service A", groupId: "ghost-group" }],
    };

    const result = parseArchDocument(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes("ghost-group"))).toBe(true);
  });

  test("rejects cyclic group parentId hierarchies", () => {
    const raw = {
      title: "Cycle Test",
      groups: [
        { id: "g1", label: "Group 1", parentId: "g2" },
        { id: "g2", label: "Group 2", parentId: "g1" },
      ],
      nodes: [{ id: "n1", label: "Node 1", groupId: "g1" }],
    };

    const result = parseArchDocument(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.toLowerCase().includes("cycle"))).toBe(true);
  });
});

