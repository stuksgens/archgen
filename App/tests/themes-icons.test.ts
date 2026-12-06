// Unit tests validating theme resolution, icon catalog fuzzy matching, and graceful fallback.
// Covers SPEC-001 [BR-03], [BR-04], and [NR-02].

import { describe, expect, test } from "bun:test";
import { listIcons, resolveIcon } from "../src/core/themes/icons.ts";
import { getTheme, listThemes } from "../src/core/themes/registry.ts";

describe("Themes & Icons (SPEC-001 [BR-03, BR-04, NR-02])", () => {
  test("lists both official MVP themes aws-light and aws-dark", () => {
    const themes = listThemes();
    expect(themes).toContain("aws-light");
    expect(themes).toContain("aws-dark");
    expect(getTheme("aws-light").canvasBg).not.toBe(getTheme("aws-dark").canvasBg);
  });

  test("resolves exact icon IDs without warnings", () => {
    const resolved = resolveIcon("aws:lambda");
    expect(resolved.matchedBy).toBe("exact");
    expect(resolved.icon.id).toBe("aws:lambda");
    expect(resolved.warning).toBeUndefined();
  });

  test("fuzzy matches unprefixed or slightly varied icon names", () => {
    const resolved = resolveIcon("lambda");
    expect(resolved.matchedBy).toBe("fuzzy");
    expect(resolved.icon.id).toBe("aws:lambda");
    expect(resolved.warning).toBeUndefined();
  });

  test("falls back gracefully to generic:default with a warning for unknown icons", () => {
    const resolved = resolveIcon("aws:nonexistent-quantum-service");
    expect(resolved.matchedBy).toBe("fallback");
    expect(resolved.icon.id).toBe("generic:default");
    expect(resolved.warning).toBeDefined();
    expect(resolved.warning).toContain("aws:nonexistent-quantum-service");
  });

  test("provides a non-empty built-in icon catalog", () => {
    const icons = listIcons();
    expect(icons.length).toBeGreaterThanOrEqual(15);
    expect(icons).toContain("aws:api-gateway");
    expect(icons).toContain("generic:default");
  });
});

