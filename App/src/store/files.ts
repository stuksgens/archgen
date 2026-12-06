// Filesystem helpers shared by the CLI and MCP adapters (the only layers allowed to touch disk).
// Keeps src/core pure while avoiding platform quirks such as mkdir on "." in compiled binaries.

import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

/**
 * @summary Creates the parent directory of a file path when it does not exist yet.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function ensureParentDir(filePath: string): void {
  const dir = dirname(filePath);
  if (dir === "." || existsSync(dir)) return;
  mkdirSync(dir, { recursive: true });
}
