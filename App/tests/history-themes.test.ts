// Verifies SPEC-005: generation history, retention, custom themes, config precedence, core purity and MCP tools.
// Every test uses temp directories and explicit env objects; the real home and cwd are never touched.

import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { canonicalize, generationId, isValidGenerationRef, pruneIndex, type GenerationOptions } from "../src/core/history/history.ts";
import { parseArchDocument } from "../src/core/schema/parser.ts";
import { renderArchitecture } from "../src/core/pipeline.ts";
import { checkContrast, parseThemeFile, resolveTheme } from "../src/core/themes/theme-file.ts";
import { getBuiltinTheme } from "../src/core/themes/registry.ts";
import { createArchGenMcpServer } from "../src/mcp/server.ts";
import { loadConfig, loadSettings, setConfigValue } from "../src/store/config.ts";
import { clearGenerations, deleteGeneration, getGeneration, listGenerations, recordGeneration } from "../src/store/history-store.ts";
import { loadCustomThemes, removeTheme, saveTheme } from "../src/store/theme-store.ts";

const roots: string[] = [];
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), "archgen-store-test-"));
  roots.push(dir);
  return dir;
}
afterAll(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function sandbox(extraEnv: Record<string, string> = {}) {
  const home = temp();
  const cwd = temp();
  const env = { ARCHGEN_HOME: home, ...extraEnv } as NodeJS.ProcessEnv;
  return { home, cwd, env, settings: loadSettings(env, cwd) };
}

const doc = (title: string) => {
  const parsed = parseArchDocument({ title, nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b" }] });
  if (!parsed.ok) throw new Error("bad doc");
  return parsed.document;
};
const options: GenerationOptions = { theme: "aws-light", format: "svg", scale: 2 };

describe("history identity and storage (SPEC-005 [BR-01, BR-02, BR-06a])", () => {
  test("canonical JSON ignores key order and the id is stable", async () => {
    expect(canonicalize({ b: 1, a: { d: 1, c: 2 } })).toBe(canonicalize({ a: { c: 2, d: 1 }, b: 1 }));
    const a = await generationId(doc("X"), options);
    expect(a).toMatch(/^[a-f0-9]{12}$/);
    expect(await generationId(doc("X"), options)).toBe(a);
    expect(await generationId(doc("X"), { ...options, theme: "aws-dark" })).not.toBe(a);
  });

  test("recording the same content twice does not duplicate and updates lastUsedAt", async () => {
    const { settings } = sandbox();
    const first = await recordGeneration(settings, { document: doc("X"), options, source: "cli" }, new Date("2026-01-01T00:00:00Z"));
    const second = await recordGeneration(settings, { document: doc("X"), options, source: "cli" }, new Date("2026-01-02T00:00:00Z"));
    expect(second.id).toBe(first.id);
    expect(second.created).toBe(false);
    const list = listGenerations(settings);
    expect(list).toHaveLength(1);
    expect(list[0]!.lastUsedAt).toBe("2026-01-02T00:00:00.000Z");
  });

  test("get/delete/clear work and latest follows lastUsedAt", async () => {
    const { settings } = sandbox();
    await recordGeneration(settings, { document: doc("old"), options, source: "cli" }, new Date("2026-01-01T00:00:00Z"));
    const newer = await recordGeneration(settings, { document: doc("new"), options, source: "mcp" }, new Date("2026-01-03T00:00:00Z"));
    const latest = getGeneration(settings, "latest");
    expect(latest.ok && latest.record.id).toBe(newer.id);
    expect(deleteGeneration(settings, newer.id)).toBe(true);
    expect(listGenerations(settings)).toHaveLength(1);
    expect(clearGenerations(settings)).toBe(1);
    expect(getGeneration(settings, "latest").ok).toBe(false);
  });

  test("prune --older-than removes only stale entries", async () => {
    const { settings } = sandbox();
    await recordGeneration(settings, { document: doc("old"), options, source: "cli" }, new Date("2026-01-01T00:00:00Z"));
    await recordGeneration(settings, { document: doc("new"), options, source: "cli" }, new Date("2026-03-01T00:00:00Z"));
    expect(clearGenerations(settings, 30, new Date("2026-03-02T00:00:00Z"))).toBe(1);
    expect(listGenerations(settings).map((e) => e.title)).toEqual(["new"]);
  });

  test("retention keeps the most recent entries within the count limit", async () => {
    const { settings } = sandbox({ ARCHGEN_HISTORY_MAX: "3" });
    for (let i = 0; i < 6; i++) {
      await recordGeneration(settings, { document: doc(`d${i}`), options, source: "cli" }, new Date(2026, 0, i + 1));
    }
    expect(listGenerations(settings).map((e) => e.title)).toEqual(["d5", "d4", "d3"]);
    expect(readdirSync(join(settings.root, "history")).filter((f) => f !== "index.json")).toHaveLength(3);
  });

  test("pruneIndex enforces the byte cap but always keeps the newest entry", () => {
    const entry = (id: string, day: number) => ({ id, createdAt: "", lastUsedAt: `2026-01-0${day}T00:00:00Z`, title: id, theme: "t", format: "svg" as const, source: "cli" as const });
    const index = [entry("aaaaaaaaaaaa", 1), entry("bbbbbbbbbbbb", 2), entry("cccccccccccc", 3)];
    const sizes = new Map(index.map((e) => [e.id, 600]));
    const result = pruneIndex(index, sizes, { maxEntries: 10, maxBytes: 1000 });
    expect(result.keep.map((e) => e.id)).toEqual(["cccccccccccc"]);
    expect(pruneIndex(index, sizes, { maxEntries: 10, maxBytes: 10 }).keep).toHaveLength(1);
  });

  test("a corrupt index is rebuilt and corrupt records are skipped (NR-06)", async () => {
    const { settings } = sandbox();
    const saved = await recordGeneration(settings, { document: doc("ok"), options, source: "cli" });
    writeFileSync(join(settings.root, "history", "index.json"), "{not json");
    writeFileSync(join(settings.root, "history", "deadbeef0000.json"), "garbage");
    expect(listGenerations(settings).map((e) => e.id)).toEqual([saved.id]);
  });

  test("unsafe references are rejected (NR-03)", () => {
    for (const ref of ["../x", "a/b", "..\\x", "", "x".repeat(40), "ZZZZ"]) expect(isValidGenerationRef(ref)).toBe(false);
    expect(isValidGenerationRef("latest")).toBe(true);
    const { settings } = sandbox();
    expect(getGeneration(settings, "../../etc").ok).toBe(false);
  });

  test("re-rendering a stored document is byte-identical (BR-04, NR-07)", async () => {
    const { settings } = sandbox();
    const original = await renderArchitecture(doc("same"), { theme: "aws-light" });
    await recordGeneration(settings, { document: doc("same"), options, source: "cli" });
    const found = getGeneration(settings, "latest");
    if (!found.ok) throw new Error("missing");
    const again = await renderArchitecture(found.record.document, { theme: found.record.options.theme });
    expect(again.svg).toBe(original.svg);
    const dark = await renderArchitecture(found.record.document, { theme: "aws-dark" });
    expect(dark.svg).not.toBe(original.svg);
  });
});

describe("custom themes (SPEC-005 [BR-06, BR-07, BR-13, NR-02, NR-08])", () => {
  const ocean = { name: "ocean", extends: "aws-dark", tokens: { canvasBg: "#06202B" } };

  test("extends inherits missing tokens", () => {
    const parsed = parseThemeFile(ocean);
    if (!parsed.ok) throw new Error(parsed.errors.join());
    const resolved = resolveTheme("ocean", [parsed.theme]);
    if (!resolved.ok) throw new Error(resolved.error);
    expect(resolved.tokens.canvasBg).toBe("#06202B");
    expect(resolved.tokens.cardTitle).toBe(getBuiltinTheme("aws-dark")!.cardTitle);
  });

  test("injection attempts and malformed values are rejected per field", () => {
    for (const bad of ['#fff" onload="x', "url(http://x)", "</style>", "blue-ish", "rgb(1,2,<3)", "#12"]) {
      const result = parseThemeFile({ ...ocean, tokens: { canvasBg: bad } });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.join()).toContain("tokens.canvasBg");
    }
    expect(parseThemeFile({ ...ocean, tokens: { fontFamily: 'x"><script>' } }).ok).toBe(false);
    expect(parseThemeFile({ ...ocean, tokens: { nope: "#fff" } }).ok).toBe(false);
    for (const name of ["../x", "A", "a", "a/b", "x".repeat(60)]) expect(parseThemeFile({ ...ocean, name }).ok).toBe(false);
  });

  test("a theme without extends must define every token", () => {
    const result = parseThemeFile({ name: "partial", tokens: { canvasBg: "#000000" } });
    expect(result.ok).toBe(false);
  });

  test("extends cycles and unknown bases are errors", () => {
    const a = { name: "aa", extends: "bb", tokens: {} };
    const b = { name: "bb", extends: "aa", tokens: {} };
    expect(resolveTheme("aa", [a, b]).ok).toBe(false);
    expect(resolveTheme("aa", [{ name: "aa", extends: "ghost", tokens: {} }]).ok).toBe(false);
  });

  test("low contrast is rejected (BR-13) and built-ins pass", () => {
    for (const name of ["aws-light", "aws-dark", "archgen-white", "archgen-black"]) expect(checkContrast(getBuiltinTheme(name)!)).toEqual([]);
    const { settings } = sandbox();
    const bad = saveTheme(settings, { name: "murky", extends: "aws-light", tokens: { cardTitle: "#EEEEEE" } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join()).toContain("cardTitle on cardBg");
  });

  test("save/list/remove with force, built-in conflicts and path safety", () => {
    const { settings, cwd } = sandbox();
    expect(saveTheme(settings, ocean).ok).toBe(true);
    expect(existsSync(join(cwd, ".archgen", "themes", "ocean.theme.json"))).toBe(true);
    expect(saveTheme(settings, ocean).ok).toBe(false);
    expect(saveTheme(settings, ocean, true).ok).toBe(true);
    expect(saveTheme(settings, { ...ocean, name: "aws-light" }).ok).toBe(false);
    expect(loadCustomThemes(settings).themes.map((t) => t.name)).toEqual(["ocean"]);
    expect(removeTheme(settings, "aws-dark").ok).toBe(false);
    expect(removeTheme(settings, "../ocean").ok).toBe(false);
    expect(removeTheme(settings, "ocean").ok).toBe(true);
    expect(loadCustomThemes(settings).themes).toHaveLength(0);
  });

  test("project themes win over global ones with a warning", () => {
    const { settings } = sandbox();
    const make = (color: string) => JSON.stringify({ name: "dup", extends: "aws-light", tokens: { canvasBg: color } });
    mkdirSync(join(settings.localRoot, "themes"), { recursive: true });
    mkdirSync(join(settings.globalRoot, "themes"), { recursive: true });
    writeFileSync(join(settings.localRoot, "themes", "dup.theme.json"), make("#111111"));
    writeFileSync(join(settings.globalRoot, "themes", "dup.theme.json"), make("#222222"));
    const loaded = loadCustomThemes(settings);
    expect(loaded.themes).toHaveLength(1);
    expect(loaded.themes[0]!.tokens.canvasBg).toBe("#111111");
    expect(loaded.warnings.join()).toContain("using the project one");
  });

  test("pipeline: unknown theme in JSON falls back with a warning, explicit unknown theme is an error", async () => {
    const withTheme = { ...doc("t"), theme: "ghost" };
    const result = await renderArchitecture(withTheme, {});
    expect(result.warnings.join()).toContain('Unknown theme "ghost"');
    expect(result.themeUsed).toBe("aws-light");
    await expect(renderArchitecture(doc("t"), { theme: "ghost" })).rejects.toThrow("Unknown theme");
  });

  test("a custom theme renders through the pipeline", async () => {
    const parsed = parseThemeFile(ocean);
    if (!parsed.ok) throw new Error("bad");
    const result = await renderArchitecture(doc("t"), { theme: "ocean", customThemes: [parsed.theme] });
    expect(result.svg).toContain("#06202B");
  });
});

describe("config (SPEC-005 [BR-10])", () => {
  test("set/get persists in the global config and env overrides config", () => {
    const { env, cwd, home } = sandbox();
    expect(setConfigValue("storage", "global", env).ok).toBe(true);
    expect(JSON.parse(readFileSync(join(home, ".archgen", "config.json"), "utf8")).storage).toBe("global");
    expect(loadSettings(env, cwd).root).toBe(join(home, ".archgen"));
    expect(loadSettings({ ...env, ARCHGEN_STORAGE: "local" }, cwd).root).toBe(join(cwd, ".archgen"));
    expect(loadSettings({ ...env, ARCHGEN_HISTORY: "off" }, cwd).history).toBe(false);
    expect(loadConfig(env).storage).toBe("global");
  });

  test("invalid keys and values are rejected", () => {
    const { env } = sandbox();
    expect(setConfigValue("bogus", "1", env).ok).toBe(false);
    expect(setConfigValue("storage", "cloud", env).ok).toBe(false);
    expect(setConfigValue("historyMax", "0", env).ok).toBe(false);
    expect(setConfigValue("history", "maybe", env).ok).toBe(false);
  });

  test("global storage writes history under the global root", async () => {
    const { env, cwd, home } = sandbox();
    setConfigValue("storage", "global", env);
    const settings = loadSettings(env, cwd);
    await recordGeneration(settings, { document: doc("g"), options, source: "cli" });
    expect(existsSync(join(home, ".archgen", "history", "index.json"))).toBe(true);
    expect(existsSync(join(cwd, ".archgen"))).toBe(false);
  });
});

describe("core purity (SPEC-005 [NR-01, NR-05])", () => {
  test("src/core never imports node I/O modules or uses the network", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : []));
    for (const file of walk(join(import.meta.dir, "..", "src", "core"))) {
      const text = readFileSync(file, "utf8");
      expect(text).not.toMatch(/from "node:(fs|os|path)"|fetch\(|XMLHttpRequest/);
    }
  });
});

describe("MCP history and theme tools (SPEC-005 [BR-08, BR-09], SPEC-008 [BR-10])", () => {
  async function connect() {
    const server = createArchGenMcpServer();
    const client = new Client({ name: "t", version: "0.0.0" });
    const [c, s] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(s), client.connect(c)]);
    return { server, client };
  }
  const call = async (client: Client, name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };

  test("tools exist and bad input yields isError, not a crash", async () => {
    const { client, server } = await connect();
    try {
      const names = (await client.listTools()).tools.map((t) => t.name);
      for (const n of ["list_generations", "get_generation", "rerender_generation", "save_theme", "get_theme", "search_icons"]) expect(names).toContain(n);
      expect((await call(client, "get_generation", { id: "../x" })).isError).toBe(true);
      expect((await call(client, "save_theme", { theme: { name: "../x", tokens: {} } })).isError).toBe(true);
      expect((await call(client, "get_theme", { name: "ghost" })).isError).toBe(true);
      const theme = await call(client, "get_theme", { name: "aws-dark" });
      expect(JSON.parse(theme.content[0]!.text).tokens.canvasBg).toBe("#0B1120");
    } finally {
      await client.close();
      await server.close();
    }
  });

  test("render exposes detail/notes and returns callouts", async () => {
    const { client, server } = await connect();
    const out = join(temp(), "o.svg");
    try {
      const result = await call(client, "render_architecture_diagram", {
        document: { title: "t", nodes: [{ id: "a", label: "A", values: [{ label: "p99", value: "1 ms" }] }], notes: [{ id: "n", attachTo: "a", text: "hello" }] },
        outputPath: out,
        layout: { detail: "expanded", notes: "markers" },
      });
      expect(result.isError).toBeFalsy();
      expect(JSON.parse(result.content[0]!.text).callouts).toBe(1);
      expect(readFileSync(out, "utf8")).toContain('id="legend"');
    } finally {
      await client.close();
      await server.close();
    }
  });

  test("render records a generation and rerender_generation reuses it with another theme", async () => {
    const saved = { h: process.env.ARCHGEN_HISTORY, s: process.env.ARCHGEN_STORAGE };
    process.env.ARCHGEN_HISTORY = "on";
    process.env.ARCHGEN_STORAGE = "global"; // writes under the isolated ARCHGEN_HOME, never the real cwd
    const { client, server } = await connect();
    const dir = temp();
    try {
      const first = await call(client, "render_architecture_diagram", {
        document: { title: "rr", nodes: [{ id: "a", label: "A" }] },
        outputPath: join(dir, "a.svg"),
      });
      const id = JSON.parse(first.content[0]!.text).generationId as string;
      expect(id).toMatch(/^[a-f0-9]{12}$/);
      const list = JSON.parse((await call(client, "list_generations", {})).content[0]!.text);
      expect(list.generations.map((g: { id: string }) => g.id)).toContain(id);
      const again = await call(client, "rerender_generation", { id, outputPath: join(dir, "b.svg"), theme: "aws-dark" });
      expect(again.isError).toBeFalsy();
      expect(readFileSync(join(dir, "b.svg"), "utf8")).toContain("#0B1120");
      const got = JSON.parse((await call(client, "get_generation", { id })).content[0]!.text);
      expect(got.document.title).toBe("rr");
    } finally {
      process.env.ARCHGEN_HISTORY = saved.h;
      if (saved.s === undefined) delete process.env.ARCHGEN_STORAGE;
      else process.env.ARCHGEN_STORAGE = saved.s;
      await client.close();
      await server.close();
    }
  });
});
