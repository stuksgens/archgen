// Verifies the vendored Lucide pack: semantic ids, raw lucide:<name> resolution, search and license notice.
// Guards that the AI can always map a concept to an icon without hitting the fallback.

import { describe, expect, test } from "bun:test";
import EMBEDDED_LICENSES from "../src/generated/licenses.json";
import { describeOptions } from "../src/core/options-catalog.ts";
import { listIcons, resolveIcon } from "../src/core/themes/icons.ts";
import { CURATED_LUCIDE_ICONS, lucidePackInfo, searchLucideIcons } from "../src/core/themes/lucide-icons.ts";

describe("Lucide icon pack (SPEC-007 [BR-13])", () => {
  test("bundles the whole pack", () => {
    expect(lucidePackInfo().count).toBeGreaterThan(2000);
  });

  test("every curated semantic id has artwork and resolves exactly", () => {
    expect(CURATED_LUCIDE_ICONS.length).toBeGreaterThanOrEqual(30);
    for (const icon of CURATED_LUCIDE_ICONS) {
      expect(icon.svgBody.length).toBeGreaterThan(20);
      expect(resolveIcon(icon.id).matchedBy).toBe("exact");
    }
  });

  test("raw lucide names resolve without fallback", () => {
    expect(resolveIcon("lucide:cpu").icon.id).toBe("lucide:cpu");
    expect(resolveIcon("bug").matchedBy).not.toBe("fallback");
    expect(resolveIcon("lucide:does-not-exist").matchedBy).toBe("fallback");
  });

  test("aliases map to semantic ids", () => {
    expect(resolveIcon("waf").icon.id).toBe("generic:firewall");
    expect(resolveIcon("nginx").icon.id).toBe("generic:load-balancer");
  });

  test("search is deterministic and ranks exact names first", () => {
    const first = searchLucideIcons("server");
    expect(first[0]).toBe("lucide:server");
    expect(searchLucideIcons("server")).toEqual(first);
  });

  test("curated ids are listed in the options catalog and the pack is advertised", () => {
    const catalog = describeOptions();
    expect(catalog.icons.map((i) => i.id)).toContain("generic:load-balancer");
    expect(catalog.iconPack.count).toBeGreaterThan(2000);
    expect(listIcons()).toContain("generic:firewall");
  });

  test("license notice includes Lucide ISC and the Feather MIT text", () => {
    const entry = (EMBEDDED_LICENSES as { name: string; licenseText?: string; license: string }[]).find(
      (e) => e.name === "lucide",
    );
    expect(entry?.license).toBe("ISC AND MIT");
    expect(entry?.licenseText).toContain("Cole Bemis");
  });
});
