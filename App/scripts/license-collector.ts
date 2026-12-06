// Build-time collector that walks production dependencies in node_modules to gather license data.
// Performs filesystem reads only; used by the generator script and by the license guard tests.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { sortLicenseEntries, type LicenseEntry } from "../src/core/licenses/licenses.ts";
import { listIconSources } from "../src/core/themes/icons.ts";
import { THEME_PACK } from "../src/core/themes/pack.ts";

interface PackageJson {
  name?: string;
  version?: string;
  license?: string | { type?: string };
  licenses?: { type?: string }[];
  homepage?: string;
  repository?: string | { url?: string };
  dependencies?: Record<string, string>;
}

function readJson(path: string): PackageJson {
  return JSON.parse(readFileSync(path, "utf8")) as PackageJson;
}

function findPackageDir(name: string, fromDir: string): string | undefined {
  let dir = fromDir;
  for (;;) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function licenseOf(pkg: PackageJson): string {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license && typeof pkg.license === "object" && pkg.license.type) return pkg.license.type;
  if (Array.isArray(pkg.licenses) && pkg.licenses.length > 0) {
    return pkg.licenses.map((item) => item.type ?? "UNKNOWN").join(" OR ");
  }
  return "UNKNOWN";
}

function urlOf(pkg: PackageJson): string | undefined {
  const raw = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  if (raw) {
    return raw.replace(/^git\+/, "").replace(/^git:\/\//, "https://").replace(/\.git$/, "");
  }
  return pkg.homepage;
}

function readLicenseText(dir: string): string | undefined {
  const file = readdirSync(dir).find((entry) => /^(licen[sc]e|copying)(\.|$)/i.test(entry));
  if (!file) return undefined;
  return readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n").trim();
}

/**
 * @summary Collects license entries for every production dependency (transitive) and built-in icon set.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function collectLicenseEntries(appDir: string): LicenseEntry[] {
  // Ref: SPEC-003 [BR-01, BR-03]
  const root = readJson(join(appDir, "package.json"));
  const queue: { name: string; fromDir: string }[] = Object.keys(root.dependencies ?? {}).map((name) => ({
    name,
    fromDir: appDir,
  }));
  const seen = new Set<string>();
  const entries: LicenseEntry[] = [];

  while (queue.length > 0) {
    const { name, fromDir } = queue.shift()!;
    const dir = findPackageDir(name, fromDir);
    if (!dir) {
      throw new Error(`Dependency "${name}" is not installed; run "bun install" before generating licenses.`);
    }
    const pkg = readJson(join(dir, "package.json"));
    const key = `${pkg.name ?? name}@${pkg.version ?? "?"}`;
    if (seen.has(key)) continue;
    seen.add(key);

    entries.push({
      name: pkg.name ?? name,
      version: pkg.version,
      license: licenseOf(pkg),
      url: urlOf(pkg),
      kind: "dependency",
      licenseText: readLicenseText(dir),
    });
    for (const child of Object.keys(pkg.dependencies ?? {})) {
      queue.push({ name: child, fromDir: dir });
    }
  }

  for (const { source, license } of listIconSources()) {
    const isLucide = source === "lucide";
    entries.push({
      name: source === "archgen" ? "ArchGen built-in icons" : source,
      version: isLucide ? readFileSync(join(appDir, "assets", "icons", "lucide", "VERSION"), "utf8").trim() : undefined,
      license: isLucide ? "ISC AND MIT" : license,
      url: isLucide ? "https://lucide.dev" : undefined,
      kind: "icon-set",
      // Lucide ships ISC plus the MIT notice for the icons derived from Feather.
      licenseText: isLucide ? readFileSync(join(appDir, "assets", "icons", "lucide", "LICENSE"), "utf8") : undefined,
    });
  }

  return sortLicenseEntries(entries);
}
