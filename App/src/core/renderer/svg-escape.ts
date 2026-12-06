// Escapes raw user strings for safe interpolation inside XML and SVG markup.
// Prevents malformed XML structures and SVG script injection vulnerabilities.

const XML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

/**
 * @summary Escapes XML-reserved characters in a string for safe SVG output.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function escapeXml(value: string): string {
  // Ref: SPEC-001 [BR-06, NR-03]
  return value.replace(/[&<>"']/g, (char) => XML_ENTITIES[char] ?? char);
}

