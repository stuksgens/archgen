// Test preload: isolates the user's home and disables history so tests never touch real data.
// Store tests build their own explicit settings and temp directories instead of relying on this env.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.ARCHGEN_HOME = mkdtempSync(join(tmpdir(), "archgen-test-home-"));
process.env.ARCHGEN_HISTORY = "off";
