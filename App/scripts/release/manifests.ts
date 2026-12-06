// Pure generators for release metadata: tag validation, SHA256SUMS, Winget manifests and the Homebrew formula.
// No I/O so every output can be unit-tested before a real tag is ever pushed (SPEC-006 [BR-01, BR-04, BR-07, BR-08]).

export type PortableTarget = "windows-x64" | "linux-x64" | "macos-arm64" | "macos-x64";

export interface ReleaseAsset {
  target: PortableTarget;
  fileName: string;
  sha256: string;
}

export interface ReleaseContext {
  version: string;
  /** "owner/repo" of the GitHub repository hosting the release. */
  repository: string;
  /** Winget publisher segment of the package identifier. */
  publisher: string;
  assets: ReleaseAsset[];
}

const HEX_64 = /^[0-9a-f]{64}$/;

/**
 * @summary Checks that a git tag (vX.Y.Z) matches the package.json version.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function validateTag(tag: string, version: string): { ok: true } | { ok: false; error: string } {
  // Ref: SPEC-006 [BR-01]
  if (tag !== `v${version}`) {
    return { ok: false, error: `Tag "${tag}" does not match App/package.json version "${version}" (expected "v${version}")` };
  }
  return { ok: true };
}

/**
 * @summary Builds the archive file name for a target, e.g. archgen-v0.2.0-windows-x64.zip.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function archiveName(version: string, target: PortableTarget): string {
  // Ref: SPEC-006 [BR-02]
  return `archgen-v${version}-${target}.${target.startsWith("windows") ? "zip" : "tar.gz"}`;
}

/**
 * @summary Formats a deterministic SHA256SUMS.txt (sorted by file name, "<hash>  <name>").
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function formatChecksums(entries: { fileName: string; sha256: string }[]): string {
  // Ref: SPEC-006 [BR-04]
  for (const entry of entries) {
    if (!HEX_64.test(entry.sha256)) throw new Error(`Invalid SHA-256 for ${entry.fileName}`);
  }
  return [...entries]
    .sort((a, b) => a.fileName.localeCompare(b.fileName))
    .map((entry) => `${entry.sha256}  ${entry.fileName}`)
    .join("\n") + "\n";
}

function releaseUrl(ctx: ReleaseContext, fileName: string): string {
  return `https://github.com/${ctx.repository}/releases/download/v${ctx.version}/${fileName}`;
}

function requireAsset(ctx: ReleaseContext, target: PortableTarget): ReleaseAsset {
  const asset = ctx.assets.find((item) => item.target === target);
  if (!asset) throw new Error(`Missing release asset for ${target}`);
  if (!HEX_64.test(asset.sha256)) throw new Error(`Invalid SHA-256 for ${asset.fileName}`);
  return asset;
}

/**
 * @summary Generates the three Winget manifests (version, installer, default locale) for the portable Windows zip.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function generateWingetManifests(ctx: ReleaseContext): Record<string, string> {
  // Ref: SPEC-006 [BR-07]
  const asset = requireAsset(ctx, "windows-x64");
  const id = `${ctx.publisher}.ArchGen`;
  const schema = "1.6.0";
  const header = (type: string): string => `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${schema}.schema.json`;
  return {
    [`${id}.yaml`]: [
      header("version"),
      `PackageIdentifier: ${id}`,
      `PackageVersion: ${ctx.version}`,
      "DefaultLocale: en-US",
      "ManifestType: version",
      `ManifestVersion: ${schema}`,
      "",
    ].join("\n"),
    [`${id}.installer.yaml`]: [
      header("installer"),
      `PackageIdentifier: ${id}`,
      `PackageVersion: ${ctx.version}`,
      "InstallerType: zip",
      "NestedInstallerType: portable",
      "NestedInstallerFiles:",
      "  - RelativeFilePath: archgen.exe",
      "    PortableCommandAlias: archgen",
      "Installers:",
      "  - Architecture: x64",
      `    InstallerUrl: ${releaseUrl(ctx, asset.fileName)}`,
      `    InstallerSha256: ${asset.sha256.toUpperCase()}`,
      "ManifestType: installer",
      `ManifestVersion: ${schema}`,
      "",
    ].join("\n"),
    [`${id}.locale.en-US.yaml`]: [
      header("defaultLocale"),
      `PackageIdentifier: ${id}`,
      `PackageVersion: ${ctx.version}`,
      "PackageLocale: en-US",
      `Publisher: ${ctx.publisher}`,
      "PackageName: ArchGen",
      "License: MIT",
      "ShortDescription: Local-first deterministic architecture diagram generator (CLI + MCP) for AI agents.",
      `PackageUrl: https://github.com/${ctx.repository}`,
      "ManifestType: defaultLocale",
      `ManifestVersion: ${schema}`,
      "",
    ].join("\n"),
  };
}

/**
 * @summary Generates Formula/archgen.rb with macOS (arm/intel) and Linux blocks and a version test.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function generateHomebrewFormula(ctx: ReleaseContext): string {
  // Ref: SPEC-006 [BR-08]
  const arm = requireAsset(ctx, "macos-arm64");
  const intel = requireAsset(ctx, "macos-x64");
  const linux = requireAsset(ctx, "linux-x64");
  const block = (asset: ReleaseAsset): string[] => [`      url "${releaseUrl(ctx, asset.fileName)}"`, `      sha256 "${asset.sha256}"`];
  return [
    "class Archgen < Formula",
    '  desc "Local-first deterministic architecture diagram generator (CLI + MCP) for AI agents"',
    `  homepage "https://github.com/${ctx.repository}"`,
    `  version "${ctx.version}"`,
    '  license "MIT"',
    "",
    "  on_macos do",
    "    on_arm do",
    ...block(arm).map((line) => line.slice(2)),
    "    end",
    "    on_intel do",
    ...block(intel).map((line) => line.slice(2)),
    "    end",
    "  end",
    "",
    "  on_linux do",
    ...block(linux).map((line) => line.slice(2)),
    "  end",
    "",
    "  def install",
    '    bin.install "archgen"',
    "  end",
    "",
    "  test do",
    '    assert_match version.to_s, shell_output("#{bin}/archgen --version")',
    "  end",
    "end",
    "",
  ].join("\n");
}
