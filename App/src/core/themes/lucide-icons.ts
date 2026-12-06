// Bridges the vendored Lucide pack (ISC) into ArchGen: curated semantic ids plus lookup/search of every Lucide name.
// Pure and offline: artwork comes from the embedded JSON, so rendering never depends on the network.

import LUCIDE from "../../generated/lucide.json";
import type { IconDefinition } from "../schema/types.ts";

interface LucidePack {
  version: string;
  icons: Record<string, string>;
  keywords: Record<string, string[]>;
}

const PACK = LUCIDE as LucidePack;
const STROKE_OPEN =
  '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">';

interface CuratedIcon {
  id: string;
  lucide: string;
  description: string;
  aliases: string[];
  accentColor: string;
}

// Ref: SPEC-007 [BR-13] — semantic ids the AI can rely on, each mapped to one Lucide drawing.
const CURATED: readonly CuratedIcon[] = [
  { id: "generic:load-balancer", lucide: "split", description: "Load balancer / traffic distributor", aliases: ["lb", "alb", "nlb", "elb", "nginx", "haproxy", "ingress"], accentColor: "#8C4FFF" },
  { id: "generic:firewall", lucide: "brick-wall-fire", description: "Firewall / WAF / network filter", aliases: ["waf", "security-group", "acl"], accentColor: "#DD344C" },
  { id: "generic:router", lucide: "router", description: "Router, switch or network device", aliases: ["switch", "gateway-device", "nat", "network-device"], accentColor: "#8C4FFF" },
  { id: "generic:kubernetes", lucide: "boxes", description: "Kubernetes cluster / container orchestration", aliases: ["k8s-cluster", "cluster", "pods", "helm", "openshift"], accentColor: "#326CE5" },
  { id: "generic:container", lucide: "container", description: "Single container or Docker image", aliases: ["docker-container", "image"], accentColor: "#0EA5E9" },
  { id: "generic:monitoring", lucide: "activity", description: "Monitoring, metrics and observability", aliases: ["metrics", "observability", "prometheus", "grafana", "datadog", "cloudwatch", "apm"], accentColor: "#F59E0B" },
  { id: "generic:logging", lucide: "scroll-text", description: "Logs and log aggregation", aliases: ["logs", "log", "elk", "loki", "splunk"], accentColor: "#F59E0B" },
  { id: "generic:alerting", lucide: "bell-ring", description: "Alerts, paging and on-call", aliases: ["alert", "alarm", "pagerduty", "on-call"], accentColor: "#EF4444" },
  { id: "generic:email", lucide: "mail", description: "Email or SMTP service", aliases: ["smtp", "mail", "ses", "sendgrid"], accentColor: "#EC4899" },
  { id: "generic:payment", lucide: "credit-card", description: "Payments / billing provider", aliases: ["payments", "billing", "stripe", "checkout-payment"], accentColor: "#16A34A" },
  { id: "generic:search", lucide: "search", description: "Search engine or index", aliases: ["elasticsearch", "opensearch", "solr", "index"], accentColor: "#0EA5E9" },
  { id: "generic:analytics", lucide: "chart-column", description: "Analytics, BI or reporting", aliases: ["bi", "reporting", "dashboard", "data-warehouse-report"], accentColor: "#6366F1" },
  { id: "generic:data-warehouse", lucide: "warehouse", description: "Data warehouse or lakehouse", aliases: ["warehouse", "dwh", "bigquery", "snowflake", "redshift", "lakehouse"], accentColor: "#3B82F6" },
  { id: "generic:etl", lucide: "workflow", description: "ETL / data pipeline / workflow orchestration", aliases: ["pipeline", "airflow", "workflow", "orchestrator", "step-functions"], accentColor: "#6366F1" },
  { id: "generic:ml-model", lucide: "brain", description: "Machine-learning model or AI service", aliases: ["ml", "ai", "llm", "model", "inference", "sagemaker"], accentColor: "#8C4FFF" },
  { id: "generic:scheduler", lucide: "calendar-clock", description: "Scheduler / cron job / timer", aliases: ["cron", "job", "batch", "timer"], accentColor: "#F59E0B" },
  { id: "generic:webhook", lucide: "webhook", description: "Webhook or callback endpoint", aliases: ["callback", "http-callback"], accentColor: "#EC4899" },
  { id: "generic:mobile", lucide: "smartphone", description: "Mobile app or phone", aliases: ["ios", "android", "phone", "mobile-app"], accentColor: "#0EA5E9" },
  { id: "generic:desktop", lucide: "monitor", description: "Desktop application or workstation", aliases: ["workstation", "pc", "laptop"], accentColor: "#0EA5E9" },
  { id: "generic:iot", lucide: "radio-tower", description: "IoT device, sensor or edge gateway", aliases: ["sensor", "device", "iot-device", "edge-device", "mqtt"], accentColor: "#16A34A" },
  { id: "generic:secret", lucide: "key-round", description: "Secrets, keys and certificates (vault, KMS)", aliases: ["vault", "kms", "secrets", "keys", "certificate", "hsm"], accentColor: "#DD344C" },
  { id: "generic:vpn", lucide: "lock-keyhole", description: "VPN, tunnel or private link", aliases: ["tunnel", "private-link", "wireguard"], accentColor: "#8C4FFF" },
  { id: "generic:dns", lucide: "globe", description: "DNS, domain or public internet", aliases: ["domain", "route53", "internet", "public-web", "cloudflare"], accentColor: "#0EA5E9" },
  { id: "generic:storage", lucide: "hard-drive", description: "Block/file storage, disk or NAS", aliases: ["disk", "volume", "ebs", "nas", "nfs", "filesystem"], accentColor: "#3F8624" },
  { id: "generic:cdn-edge", lucide: "earth", description: "Edge location / point of presence", aliases: ["pop", "edge-location"], accentColor: "#8C4FFF" },
  { id: "generic:ci-cd", lucide: "git-pull-request-arrow", description: "CI/CD pipeline or build system", aliases: ["ci", "cd", "jenkins", "github-actions", "build", "gitlab-ci", "deploy"], accentColor: "#16A34A" },
  { id: "generic:repository", lucide: "git-branch", description: "Source repository (Git)", aliases: ["git", "repo", "github", "gitlab", "source-control"], accentColor: "#64748B" },
  { id: "generic:registry", lucide: "package", description: "Artifact or container registry", aliases: ["artifact", "ecr", "package-registry", "npm", "docker-registry"], accentColor: "#64748B" },
  { id: "generic:admin", lucide: "user-cog", description: "Administrator or back-office user", aliases: ["backoffice", "operator", "ops"], accentColor: "#0EA5E9" },
  { id: "generic:notification", lucide: "megaphone", description: "Push / notification delivery", aliases: ["push", "push-notification", "sms", "fcm"], accentColor: "#EC4899" },
  { id: "generic:file", lucide: "file-text", description: "Document or file", aliases: ["document", "report", "pdf"], accentColor: "#64748B" },
  { id: "generic:cluster-db", lucide: "database-zap", description: "Replicated or high-throughput database cluster", aliases: ["replica", "sharded-db", "cassandra", "cockroach"], accentColor: "#3B82F6" },
];

function buildCurated(): IconDefinition[] {
  const result: IconDefinition[] = [];
  for (const item of CURATED) {
    const body = PACK.icons[item.lucide];
    if (!body) continue;
    result.push({
      id: item.id,
      category: "generic",
      accentColor: item.accentColor,
      svgBody: `${STROKE_OPEN}${body}</g>`,
      source: "lucide",
      license: "ISC",
      description: item.description,
      aliases: item.aliases,
    });
  }
  return result;
}

/**
 * @summary Semantic ArchGen ids (e.g. generic:load-balancer) backed by Lucide artwork.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export const CURATED_LUCIDE_ICONS: readonly IconDefinition[] = buildCurated();

/**
 * @summary Looks up a raw Lucide icon by name (accepts "lucide:name" or "name").
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function findLucideIcon(name: string): IconDefinition | undefined {
  const key = name.startsWith("lucide:") ? name.slice("lucide:".length) : name;
  const body = PACK.icons[key];
  if (!body) return undefined;
  return {
    id: `lucide:${key}`,
    category: "generic",
    accentColor: "#64748B",
    svgBody: `${STROKE_OPEN}${body}</g>`,
    source: "lucide",
    license: "ISC",
    description: (PACK.keywords[key] ?? []).join(", "),
    aliases: [],
  };
}

/**
 * @summary Searches Lucide names and keywords; results are sorted by relevance then name for determinism.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function searchLucideIcons(query: string, limit = 20): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const scored: { name: string; score: number }[] = [];
  // Curated semantic ids rank above raw drawings so "firewall" finds generic:firewall first.
  for (const item of CURATED) {
    const hit = item.id.includes(needle) || item.aliases.some((alias) => alias === needle || alias.includes(needle));
    if (hit) scored.push({ name: `@${item.id}`, score: 200 });
  }
  for (const name of Object.keys(PACK.icons)) {
    let score = 0;
    if (name === needle) score = 100;
    else if (name.startsWith(needle)) score = 80;
    else if (name.includes(needle)) score = 60;
    else if ((PACK.keywords[name] ?? []).some((word) => word === needle)) score = 40;
    else if ((PACK.keywords[name] ?? []).some((word) => word.includes(needle))) score = 20;
    if (score > 0) scored.push({ name, score });
  }
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return scored.slice(0, limit).map((item) => (item.name.startsWith("@") ? item.name.slice(1) : `lucide:${item.name}`));
}

/**
 * @summary Reports the vendored Lucide version and total icon count.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function lucidePackInfo(): { version: string; count: number } {
  return { version: PACK.version, count: Object.keys(PACK.icons).length };
}
