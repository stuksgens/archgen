// Tests the palette generator (BR-14) and the built-in theme pack (BR-12/BR-13).
// Every pack theme must be complete, safe and pass WCAG AA contrast.

import { describe, expect, test } from "bun:test";
import { generateTheme, validatePalette, type ThemePalette } from "../src/core/themes/generate.ts";
import { THEME_PACK } from "../src/core/themes/pack.ts";
import { getBuiltinTheme, listThemes } from "../src/core/themes/registry.ts";
import { ALL_TOKEN_KEYS, checkContrast, parseThemeFile } from "../src/core/themes/theme-file.ts";
import { renderArchitecture } from "../src/core/pipeline.ts";

const PALETTE: ThemePalette = { mode: "dark", bg: "#101820", surface: "#1B2631", border: "#34495E", text: "#ECF0F1", muted: "#95A5A6", accent: "#5DADE2", warn: "#F4D03F" };

describe("palette generator", () => {
  test("is deterministic and produces every token as a valid theme file", () => {
    const a = generateTheme("my-palette", PALETTE);
    expect(generateTheme("my-palette", PALETTE)).toEqual(a);
    expect(Object.keys(a.tokens).sort()).toEqual([...ALL_TOKEN_KEYS].sort());
    expect(parseThemeFile(a).ok).toBe(true);
  });

  test("repairs low-contrast input instead of emitting an unreadable theme", () => {
    const bad = generateTheme("low-contrast", { ...PALETTE, text: "#222831", muted: "#252B33", accent: "#1B2631", warn: "#1F2A36" });
    const tokens = { ...getBuiltinTheme("archgen-black")!, ...bad.tokens } as never;
    expect(checkContrast(tokens)).toEqual([]);
  });

  test("rejects non-hex colors (no injection through the palette)", () => {
    expect(validatePalette({ ...PALETTE, bg: 'red" onload="x' })).toHaveLength(1);
    expect(validatePalette(PALETTE)).toEqual([]);
  });
});

describe("theme pack", () => {
  test("is listed after the official themes and never collides with them", () => {
    const names = listThemes();
    for (const name of Object.keys(THEME_PACK)) expect(names).toContain(name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.slice(0, 2)).toEqual(["aws-light", "aws-dark"]);
  });

  for (const name of Object.keys(THEME_PACK)) {
    test(`${name} is complete, MIT-attributed and passes WCAG AA`, () => {
      const tokens = getBuiltinTheme(name)!;
      expect(tokens.name).toBe(name);
      expect(checkContrast(tokens)).toEqual([]);
      expect(THEME_PACK[name]!.license).toBe("MIT");
    });
  }

  test("renders a diagram with a pack theme", async () => {
    const result = await renderArchitecture(
      { version: 1, title: "t", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b" }] },
      { theme: "nord", format: "svg" },
    );
    expect(result.themeUsed).toBe("nord");
    expect(result.svg).toContain("#2E3440");
  });
});

describe("themes generate / init hint", () => {
  test("CLI parses themes generate and rejects unknown flags", async () => {
    const { parseCliArgs } = await import("../src/cli/args.ts");
    const ok = parseCliArgs(["themes", "generate", "mine", "--mode", "dark", "--bg", "#101820", "--text", "#ECF0F1", "--accent", "#5DADE2"]);
    expect(ok.kind).toBe("themes");
    expect(parseCliArgs(["themes", "generate", "mine", "--evil", "x"]).kind).toBe("error");
  });

  test("buildGeneratedTheme needs mode/bg/text/accent and rejects bad colors", async () => {
    const { buildGeneratedTheme } = await import("../src/core/themes/generate.ts");
    expect(buildGeneratedTheme("x1", { mode: "dark", bg: "#101820" }).ok).toBe(false);
    expect(buildGeneratedTheme("x1", { mode: "dark", bg: "#101820", text: "#EEE", accent: "url(#x)" }).ok).toBe(false);
    const good = buildGeneratedTheme("x1", { mode: "light", bg: "#FFFFFF", text: "#111111", accent: "#2255CC" });
    expect(good.ok).toBe(true);
  });

  test("gitignoreSuggestion hints only for git projects that do not ignore .archgen", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { gitignoreSuggestion } = await import("../src/skills/bootstrapper.ts");
    const plain = mkdtempSync(join(tmpdir(), "archgen-gi-"));
    expect(gitignoreSuggestion(plain)).toBeUndefined();
    mkdirSync(join(plain, ".git"));
    expect(gitignoreSuggestion(plain)).toContain(".archgen/history/");
    writeFileSync(join(plain, ".gitignore"), "node_modules\n.archgen/history/\n");
    expect(gitignoreSuggestion(plain)).toBeUndefined();
  });
});
