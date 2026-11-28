import type { BadgeProps } from "@/components/ui/badge";

const WELL_KNOWN_PORTS: Record<number, string> = {
  22: "SSH",
  53: "DNS",
  80: "HTTP",
  123: "NTP Time",
  443: "HTTPS",
  853: "DoT DNS",
  3478: "WebRTC",
  5228: "Google Push",
  5353: "mDNS",
  8080: "HTTP Alt",
};

const DOMAIN_RULES: Array<{
  keywords: string[];
  label: string;
  variant: BadgeProps["variant"];
}> = [
  {
    keywords: [
      "doubleclick",
      "analytics",
      "telemetry",
      "sentry",
      "mixpanel",
      "segment",
      "hotjar",
      "ads.",
      "adservice",
      "metrics",
    ],
    label: "Telemetry",
    variant: "warning",
  },
  {
    keywords: ["github", "gitlab", "npmjs", "crates.io", "pypi", "stackoverflow", "vercel"],
    label: "Developer",
    variant: "info",
  },
  {
    keywords: ["youtube", "googlevideo", "netflix", "spotify", "twitch", "vimeo"],
    label: "Media",
    variant: "accent",
  },
  {
    keywords: ["discord", "slack", "whatsapp", "telegram", "zoom", "teams", "signal"],
    label: "Messaging",
    variant: "success",
  },
  {
    keywords: ["cloudflare", "cloudfront", "akamai", "fastly", "amazonaws", "googleusercontent"],
    label: "Cloud / CDN",
    variant: "neutral",
  },
];

/** Returns a short human-readable service label for well-known ports. */
export function describePort(port: number): string | null {
  return WELL_KNOWN_PORTS[port] ?? null;
}

/** Classifies a resolved domain into a user-friendly category badge. */
export function classifyDomain(
  domain: string | null
): { label: string; variant: BadgeProps["variant"] } | null {
  if (!domain) return null;
  const lower = domain.toLowerCase();
  for (const rule of DOMAIN_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return { label: rule.label, variant: rule.variant };
    }
  }
  return null;
}
