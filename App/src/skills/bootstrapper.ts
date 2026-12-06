// Detects AI coding agent environments and installs ArchGen skill files safely.
// Preserves existing user customizations unless explicit overwrite (--force) is requested.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildCursorRuleContent, buildSkillMarkdown } from "./templates.ts";

export type SkillTarget = "antigravity" | "claude" | "cursor";
export type SkillTargetOption = SkillTarget | "all" | "auto";

export interface BootstrapOptions {
  projectDir: string;
  target: SkillTargetOption;
  force: boolean;
}

export interface BootstrapFileResult {
  target: SkillTarget;
  filePath: string;
  status: "created" | "updated" | "skipped";
}

const TARGET_PATHS: Record<SkillTarget, string[]> = {
  antigravity: [".agents", "skills", "archgen", "SKILL.md"],
  claude: [".claude", "skills", "archgen", "SKILL.md"],
  cursor: [".cursor", "rules", "archgen.mdc"],
};

const ALL_TARGETS: readonly SkillTarget[] = ["antigravity", "claude", "cursor"];

/**
 * @summary Detects installed agent configuration directories inside a target project root.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function detectTargets(projectDir: string): SkillTarget[] {
  // Ref: SPEC-002 [BR-04]
  const detected: SkillTarget[] = [];
  if (existsSync(join(projectDir, ".agents"))) detected.push("antigravity");
  if (existsSync(join(projectDir, ".claude"))) detected.push("claude");
  if (existsSync(join(projectDir, ".cursor"))) detected.push("cursor");

  return detected.length > 0 ? detected : ["antigravity"];
}

function resolveTargets(projectDir: string, option: SkillTargetOption): SkillTarget[] {
  if (option === "all") return [...ALL_TARGETS];
  if (option === "auto") return detectTargets(projectDir);
  return [option];
}

function renderContentForTarget(target: SkillTarget): string {
  return target === "cursor" ? buildCursorRuleContent() : buildSkillMarkdown();
}

/**
 * @summary Installs ArchGen skill files for selected or auto-detected agent environments.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function bootstrapSkills(options: BootstrapOptions): BootstrapFileResult[] {
  // Ref: SPEC-002 [BR-04, BR-05, NR-02]
  const targets = resolveTargets(options.projectDir, options.target);
  const results: BootstrapFileResult[] = [];

  for (const target of targets) {
    const filePath = join(options.projectDir, ...TARGET_PATHS[target]);
    const alreadyExists = existsSync(filePath);

    if (alreadyExists && !options.force) {
      results.push({ target, filePath, status: "skipped" });
      continue;
    }

    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, renderContentForTarget(target), "utf8");
    results.push({
      target,
      filePath,
      status: alreadyExists ? "updated" : "created",
    });
  }

  return results;
}


/**
 * @summary Returns a hint when a git project does not ignore the local ArchGen history; never edits files.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function gitignoreSuggestion(projectDir: string): string | undefined {
  // Ref: SPEC-005 [BR-04, NR-05]
  const ignorePath = join(projectDir, ".gitignore");
  const isGitProject = existsSync(join(projectDir, ".git")) || existsSync(ignorePath);
  if (!isGitProject) return undefined;
  const current = existsSync(ignorePath) ? readFileSync(ignorePath, "utf8") : "";
  if (/^\/?\.archgen\/?(history\/?)?\s*$/m.test(current)) return undefined;
  return 'Tip: with local storage (archgen config set storage local) add ".archgen/history/" to your .gitignore so generation history is not committed.';
}
