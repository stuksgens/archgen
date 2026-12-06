// Integration tests validating the ArchGen MCP server tools over in-memory JSON-RPC transport.
// Covers SPEC-002 [BR-01], [BR-02], [BR-03], and [NR-03].

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createArchGenMcpServer } from "../src/mcp/server.ts";

const tempDir = mkdtempSync(join(tmpdir(), "archgen-mcp-test-"));

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

async function connectTestPair() {
  const server = createArchGenMcpServer();
  const client = new Client({ name: "archgen-test-client", version: "0.1.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { server, client };
}

describe("ArchGen MCP Server (SPEC-002 [BR-01, BR-02, BR-03, NR-03])", () => {
  test("exposes render_architecture_diagram, list_themes, and list_icons tools", async () => {
    const { client, server } = await connectTestPair();
    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name);
      expect(names).toContain("render_architecture_diagram");
      expect(names).toContain("list_themes");
      expect(names).toContain("list_icons");
    } finally {
      await client.close();
      await server.close();
    }
  });

  test("returns themes and icons catalogs via MCP tool calls", async () => {
    const { client, server } = await connectTestPair();
    try {
      const themesRes = await client.callTool({ name: "list_themes", arguments: {} });
      const themesText = (themesRes.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
      expect(themesText).toContain("aws-light");
      expect(themesText).toContain("aws-dark");

      const iconsRes = await client.callTool({ name: "list_icons", arguments: {} });
      const iconsText = (iconsRes.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
      expect(iconsText).toContain("aws:lambda");
      expect(iconsText).toContain("generic:default");
    } finally {
      await client.close();
      await server.close();
    }
  });

  test("renders PNG and SVG files via render_architecture_diagram and handles invalid input safely", async () => {
    const { client, server } = await connectTestPair();
    try {
      const pngPath = join(tempDir, "mcp-diagram.png");
      const okRes = await client.callTool({
        name: "render_architecture_diagram",
        arguments: {
          outputPath: pngPath,
          theme: "aws-dark",
          document: {
            title: "MCP Rendered Diagram",
            nodes: [
              { id: "api", label: "API Gateway", icon: "aws:api-gateway" },
              { id: "fn", label: "Worker", icon: "aws:unknown-icon-test" },
            ],
            edges: [{ from: "api", to: "fn", label: "Invoke" }],
          },
        },
      });

      expect(okRes.isError).not.toBe(true);
      const okText = (okRes.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
      const payload = JSON.parse(okText) as {
        outputPath: string;
        format: string;
        width: number;
        height: number;
        warnings: string[];
      };
      expect(payload.outputPath).toBe(pngPath);
      expect(payload.format).toBe("png");
      expect(payload.width).toBeGreaterThan(200);
      expect(payload.warnings.length).toBeGreaterThanOrEqual(1);

      const pngBytes = readFileSync(pngPath);
      expect(pngBytes[0]).toBe(0x89);
      expect(pngBytes[1]).toBe(0x50);

      // Invalid document must return isError: true without crashing the MCP server
      const errRes = await client.callTool({
        name: "render_architecture_diagram",
        arguments: {
          outputPath: join(tempDir, "broken.svg"),
          document: {
            title: "Broken Edge",
            nodes: [{ id: "a", label: "Only Node" }],
            edges: [{ from: "a", to: "missing-target" }],
          },
        },
      });

      expect(errRes.isError).toBe(true);
      const errText = (errRes.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
      expect(errText).toContain("missing-target");
    } finally {
      await client.close();
      await server.close();
    }
  });
});

