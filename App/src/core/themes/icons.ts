// Provides the embedded vector icon catalog (AWS & generic) with fuzzy matching and fallback.
// Guarantees offline deterministic rendering without failing on unknown AI-generated icon names.

import type { IconDefinition, IconSource, ResolvedIcon } from "../schema/types.ts";
import { CURATED_LUCIDE_ICONS, findLucideIcon } from "./lucide-icons.ts";

// Ref: SPEC-001 [BR-04, NR-01, NR-02]
const ARCHGEN_ICONS: readonly IconDefinition[] = [
  {
    id: "aws:api-gateway",
    description: "API gateway: HTTP/REST/WebSocket entry point",
    aliases: ["gateway", "apigw", "api"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#E7157B",
    svgBody:
      '<path d="M4 6h4v12H4zM16 6h4v12h-4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 12h8M11 9l-3 3 3 3M13 9l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "aws:lambda",
    description: "Serverless function (FaaS)",
    aliases: ["function", "serverless", "faas", "fn"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#ED7100",
    svgBody:
      '<path d="M6 19l5.2-10.5M9 5h3.2l5.8 14h-2.5l-1.9-4.7-3.8 4.7H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "aws:sqs",
    description: "Managed message queue (standard or FIFO)",
    aliases: ["sqs"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#E7157B",
    svgBody:
      '<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 9v6M11 9v6M15 9v6M18 12h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    id: "aws:sns",
    description: "Pub/sub topic for fan-out notifications",
    aliases: ["topic", "pubsub", "notifications"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#E7157B",
    svgBody:
      '<circle cx="6" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="18" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="18" cy="12" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="18" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 11l7.5-4.5M8.5 12h7.5M8.5 13l7.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  },
  {
    id: "aws:dynamodb",
    description: "NoSQL key-value / document database",
    aliases: ["nosql", "dynamo", "mongodb", "mongo", "document-db"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#3B48CC",
    svgBody:
      '<ellipse cx="12" cy="6" rx="7" ry="2.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 6v12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V6M5 12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 10l-3 4h2.5l-1 4 3.5-4.5h-2.5z" fill="currentColor"/>',
  },
  {
    id: "aws:rds",
    description: "Managed relational database service",
    aliases: ["rds", "aurora", "relational"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#3B48CC",
    svgBody:
      '<ellipse cx="12" cy="6.5" rx="7" ry="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 6.5v11c0 1.7 3.1 3 7 3s7-1.3 7-3v-11M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  },
  {
    id: "aws:s3",
    description: "Object storage: buckets, blobs, files, data lake",
    aliases: ["bucket", "object-storage", "blob", "files", "data-lake"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#3F8624",
    svgBody:
      '<path d="M5 7l1.8 11.5c.2 1.2 2.4 2 5.2 2s5-.8 5.2-2L19 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><ellipse cx="12" cy="7" rx="7" ry="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 12.5c1.5 1 4.5 1 6 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  },
  {
    id: "aws:ec2",
    description: "Virtual machine / compute instance",
    aliases: ["vm", "instance", "compute", "virtual-machine"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#ED7100",
    svgBody:
      '<rect x="6" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    id: "aws:ecs",
    description: "Container service or orchestrator",
    aliases: ["containers", "docker", "k8s", "eks", "fargate"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#ED7100",
    svgBody:
      '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  },
  {
    id: "aws:cloudfront",
    description: "CDN / edge distribution",
    aliases: ["cdn", "edge"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#8C4FFF",
    svgBody:
      '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><ellipse cx="12" cy="12" rx="3.5" ry="8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 9.5h15M4.5 14.5h15" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  },
  {
    id: "aws:vpc",
    description: "Network boundary: VPC, subnet, cloud account",
    aliases: ["network", "subnet", "cloud", "vnet"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#8C4FFF",
    svgBody:
      '<path d="M7 17h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 8.2 3.8 3.8 0 0 0 7 17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><rect x="9.5" y="12" width="5" height="3.5" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  },
  {
    id: "aws:cognito",
    description: "Identity and authentication provider",
    aliases: ["auth", "identity", "idp", "oidc", "sso", "iam"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#DD344C",
    svgBody:
      '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 16c.8-1.6 2.1-2.3 3.5-2.3s2.7.7 3.5 2.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  },
  {
    id: "aws:eventbridge",
    description: "Event bus / event router",
    aliases: ["event-bus", "bus", "events"],
    category: "aws",
    source: "archgen",
    license: "MIT",
    accentColor: "#E7157B",
    svgBody:
      '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 12h5M15 12h5M12 4v5M12 15v5M6.3 6.3l3.5 3.5M14.2 14.2l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  },
  {
    id: "generic:user",
    description: "Person, end user or actor",
    aliases: ["users", "person", "customer", "actor", "human"],
    category: "generic",
    source: "archgen",
    license: "MIT",
    accentColor: "#0EA5E9",
    svgBody:
      '<circle cx="12" cy="8" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 19c.8-3.2 3.4-5 7-5s6.2 1.8 7 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    id: "generic:client",
    description: "Client application: web, mobile or desktop",
    aliases: ["browser", "web", "frontend", "app", "web-app", "ui"],
    category: "generic",
    source: "archgen",
    license: "MIT",
    accentColor: "#0EA5E9",
    svgBody:
      '<rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 20h8M12 16v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    id: "generic:service",
    description: "Generic service or backend component",
    aliases: ["microservice", "backend", "api-service", "application", "server", "worker"],
    category: "generic",
    source: "archgen",
    license: "MIT",
    accentColor: "#6366F1",
    svgBody:
      '<rect x="4" y="4" width="16" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="4" y="14" width="16" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="8" cy="7" r="1" fill="currentColor"/><circle cx="8" cy="17" r="1" fill="currentColor"/>',
  },
  {
    id: "generic:database",
    description: "Generic database or data store",
    aliases: ["db", "datastore", "postgres", "postgresql", "mysql", "sql", "mariadb"],
    category: "generic",
    source: "archgen",
    license: "MIT",
    accentColor: "#3B82F6",
    svgBody:
      '<ellipse cx="12" cy="6" rx="7" ry="2.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 6v12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V6M5 12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  },
  {
    id: "generic:queue",
    description: "Generic queue, broker or stream",
    aliases: ["mq", "broker", "kafka", "rabbitmq", "stream"],
    category: "generic",
    source: "archgen",
    license: "MIT",
    accentColor: "#EC4899",
    svgBody:
      '<rect x="3" y="7" width="18" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 7v10M13 7v10M17 12h3" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  },
  {
    id: "generic:cache",
    description: "Cache or in-memory store",
    aliases: ["redis", "memcached", "in-memory", "elasticache"],
    category: "generic",
    source: "archgen",
    license: "MIT",
    accentColor: "#EF4444",
    svgBody:
      '<path d="M13 3L5 14h6l-1 7 9-11h-6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  },
  {
    id: "generic:external",
    description: "External system or third party",
    aliases: ["third-party", "thirdparty", "saas", "partner", "vendor", "legacy"],
    category: "generic",
    source: "archgen",
    license: "MIT",
    accentColor: "#64748B",
    svgBody:
      '<path d="M14 4h6v6M10 14L20 4M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "generic:default",
    description: "Fallback icon used when a name is unknown",
    aliases: [],
    category: "generic",
    source: "archgen",
    license: "MIT",
    accentColor: "#64748B",
    svgBody:
      '<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>',
  },
];

const ICON_CATALOG: readonly IconDefinition[] = [...ARCHGEN_ICONS, ...CURATED_LUCIDE_ICONS];

const ICON_MAP = new Map<string, IconDefinition>(
  ICON_CATALOG.map((icon) => [icon.id, icon]),
);

const DEFAULT_ICON = ICON_MAP.get("generic:default")!;

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_]+/g, "-");
}

/**
 * @summary Lists all built-in icon identifiers supported by the ArchGen catalog.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function listIcons(): string[] {
  return ICON_CATALOG.map((icon) => icon.id);
}

/**
 * @summary Lists the distinct icon artwork sources (and SPDX licenses) present in the catalog.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function listIconSources(): { source: IconSource; license: string }[] {
  // Ref: SPEC-003 [BR-03]
  const seen = new Map<string, { source: IconSource; license: string }>();
  for (const icon of ICON_CATALOG) {
    seen.set(`${icon.source}|${icon.license}`, { source: icon.source, license: icon.license });
  }
  return [...seen.values()].sort((a, b) => a.source.localeCompare(b.source));
}

/**
 * @summary Returns every icon definition with its source and license metadata.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function listIconDefinitions(): readonly IconDefinition[] {
  // Ref: SPEC-003 [BR-03, BR-04]
  return ICON_CATALOG;
}

/**
 * @summary Resolves an icon identifier using exact match, fuzzy match, or safe fallback.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function resolveIcon(requested?: string): ResolvedIcon {
  // Ref: SPEC-001 [BR-04, NR-02]
  if (!requested || requested.trim().length === 0) {
    return {
      icon: DEFAULT_ICON,
      requested: "generic:default",
      matchedBy: "exact",
    };
  }

  const normalized = normalizeToken(requested);
  const exact = ICON_MAP.get(normalized);
  if (exact) {
    return { icon: exact, requested, matchedBy: "exact" };
  }

  const shortName = normalized.includes(":") ? normalized.split(":")[1]! : normalized;
  for (const icon of ICON_CATALOG) {
    const candidateShort = icon.id.split(":")[1]!;
    if (candidateShort === shortName || icon.id.endsWith(`:${shortName}`)) {
      return { icon, requested, matchedBy: "fuzzy" };
    }
  }

  // Ref: SPEC-007 [BR-13] — documented aliases (e.g. "postgres", "redis", "k8s") resolve deterministically.
  for (const icon of ICON_CATALOG) {
    if (icon.aliases.includes(normalized) || icon.aliases.includes(shortName)) {
      return { icon, requested, matchedBy: "fuzzy" };
    }
  }

  // Ref: SPEC-007 [BR-13] — any raw Lucide drawing resolves by "lucide:<name>" or its bare name.
  const lucide = findLucideIcon(normalized) ?? findLucideIcon(shortName);
  if (lucide) {
    return { icon: lucide, requested, matchedBy: normalized.startsWith("lucide:") ? "exact" : "fuzzy" };
  }

  return {
    icon: DEFAULT_ICON,
    requested,
    matchedBy: "fallback",
    warning: `Unknown icon "${requested}" — fell back to "generic:default".`,
  };
}

