// Converts a locally extracted lucide-static package into the compact JSON catalog embedded in ArchGen.
// Run manually when upgrading Lucide: bun run scripts/vendor-lucide.ts <extracted-package-dir>.

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Node = [string, Record<string, string>];

const MAX_TAGS = 6;

function toSvg(nodes: Node[]): string {
  return nodes
    .map(([tag, attrs]) => {
      const rendered = Object.entries(attrs)
        .filter(([key]) => key !== "key")
        .map(([key, value]) => `${key}="${String(value).replace(/"/g, "&quot;")}"`)
        .join(" ");
      return `<${tag} ${rendered}/>`;
    })
    .join("");
}

const sourceDir = process.argv[2];
if (!sourceDir) {
  console.error("Usage: bun run scripts/vendor-lucide.ts <extracted lucide-static package dir>");
  process.exit(1);
}

const nodes = JSON.parse(readFileSync(join(sourceDir, "icon-nodes.json"), "utf8")) as Record<string, Node[]>;
const tags = JSON.parse(readFileSync(join(sourceDir, "tags.json"), "utf8")) as Record<string, string[]>;
const pkg = JSON.parse(readFileSync(join(sourceDir, "package.json"), "utf8")) as { version: string };

const icons: Record<string, string> = {};
const keywords: Record<string, string[]> = {};
for (const name of Object.keys(nodes).sort()) {
  icons[name] = toSvg(nodes[name]!);
  const list = (tags[name] ?? []).slice(0, MAX_TAGS);
  if (list.length > 0) keywords[name] = list;
}

const outDir = join(import.meta.dir, "..", "src", "generated");
mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, "lucide.json"),
  JSON.stringify({ version: pkg.version, icons, keywords }) + "\n",
  "utf8",
);
const assetDir = join(import.meta.dir, "..", "assets", "icons", "lucide");
mkdirSync(assetDir, { recursive: true });
copyFileSync(join(sourceDir, "LICENSE"), join(assetDir, "LICENSE"));
writeFileSync(join(assetDir, "VERSION"), pkg.version + "\n", "utf8");
console.log(`Vendored ${Object.keys(icons).length} Lucide icons (v${pkg.version}).`);
