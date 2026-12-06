// Unit tests validating skill template generation and archgen init bootstrapping behavior.
// Covers SPEC-002 [BR-04], [BR-05], [BR-06], and [NR-02].

import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootstrapSkills, detectTargets } from "../src/skills/bootstrapper.ts";
import { buildCursorRuleContent, buildSkillMarkdown } from "../src/skills/templates.ts";

const createdDirs: string[] = [];

function makeTempProject(): string {
  const dir = mkdtempSync(join(tmpdir(), "archgen-init-test-"));
  createdDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("Skill Templates & Bootstrapper (SPEC-002 [BR-04, BR-05, BR-06, NR-02])", () => {
  test("embeds dynamic themes and icons catalog inside generated skill instructions", () => {
    const skillMd = buildSkillMarkdown();
    expect(skillMd).toContain("aws-light");
    expect(skillMd).toContain("aws-dark");
    expect(skillMd).toContain("aws:lambda");
    expect(skillMd).toContain("render_architecture_diagram");
    expect(skillMd).toContain("archgen render");
    // Ref: SPEC-005 [BR-09], SPEC-008 [BR-10], SPEC-007 [BR-13]
    for (const part of ["--from latest", "save_theme", '"extends"', "lucide:", "layout.notes", "values"]) {
      expect(skillMd).toContain(part);
    }

    const cursorMdc = buildCursorRuleContent();
    expect(cursorMdc).toContain("description:");
    expect(cursorMdc).toContain("aws:api-gateway");
  });

  test("auto-detects existing agent directories and falls back to antigravity when empty", () => {
    const emptyDir = makeTempProject();
    expect(detectTargets(emptyDir)).toEqual(["antigravity"]);

    const multiDir = makeTempProject();
    mkdirSync(join(multiDir, ".claude"), { recursive: true });
    mkdirSync(join(multiDir, ".cursor"), { recursive: true });
    expect(detectTargets(multiDir)).toEqual(["claude", "cursor"]);
  });

  test("installs all targets when target is 'all'", () => {
    const projectDir = makeTempProject();
    const results = bootstrapSkills({ projectDir, target: "all", force: false });

    expect(results).toHaveLength(3);
    expect(results.every((r) => r.status === "created")).toBe(true);
    expect(existsSync(join(projectDir, ".agents", "skills", "archgen", "SKILL.md"))).toBe(true);
    expect(existsSync(join(projectDir, ".claude", "skills", "archgen", "SKILL.md"))).toBe(true);
    expect(existsSync(join(projectDir, ".cursor", "rules", "archgen.mdc"))).toBe(true);
  });

  test("preserves existing skill files unless --force is enabled", () => {
    const projectDir = makeTempProject();
    const skillPath = join(projectDir, ".agents", "skills", "archgen", "SKILL.md");
    mkdirSync(join(projectDir, ".agents", "skills", "archgen"), { recursive: true });
    writeFileSync(skillPath, "CUSTOM USER CONTENT", "utf8");

    const skipped = bootstrapSkills({ projectDir, target: "antigravity", force: false });
    expect(skipped[0]?.status).toBe("skipped");
    expect(readFileSync(skillPath, "utf8")).toBe("CUSTOM USER CONTENT");

    const updated = bootstrapSkills({ projectDir, target: "antigravity", force: true });
    expect(updated[0]?.status).toBe("updated");
    expect(readFileSync(skillPath, "utf8")).toContain("render_architecture_diagram");
  });
});

