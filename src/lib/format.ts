import type { BadgeProps } from "@/components/ui/badge";

const BROWSER_NAMES = [
  "brave",
  "chrome",
  "chromium",
  "firefox",
  "vivaldi",
  "zen",
  "opera",
  "msedge",
];

export function isBrowserProcess(name: string | null): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  return BROWSER_NAMES.some((browser) => lower.includes(browser));
}

export function formatEndpoint(ip: string, port: number): string {
  const formattedIp = ip.includes(":") ? `[${ip}]` : ip;
  return `${formattedIp}:${port}`;
}

export function formatTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatDateTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleString([], {
    hour12: false,
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** idx;
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRate(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`;
}

export function matchesQuery(
  query: string,
  fields: Array<string | number | null | undefined>
): boolean {
  if (!query) return true;
  const normalized = query.toLowerCase();
  return fields.some(
    (field) =>
      field !== null &&
      field !== undefined &&
      String(field).toLowerCase().includes(normalized)
  );
}

export function sourceBadgeVariant(
  source: string | null
): BadgeProps["variant"] {
  switch (source) {
    case "TLS SNI":
    case "QUIC SNI":
      return "success";
    case "DNS":
      return "info";
    case "HTTP":
      return "accent";
    default:
      return "neutral";
  }
}
