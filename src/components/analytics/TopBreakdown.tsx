import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { RankedMetric } from "@/types/network";

interface TopBreakdownProps {
  topApps: RankedMetric[];
  topDomains: RankedMetric[];
}

function MetricBars({
  items,
  emptyLabel,
}: {
  items: RankedMetric[];
  emptyLabel: string;
}) {
  if (items.length === 0) {
    return (
      <p className="py-4 text-center text-xs text-zinc-500">{emptyLabel}</p>
    );
  }

  const max = Math.max(...items.map((item) => item.count), 1);

  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.label} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-mono font-medium">{item.label}</span>
            <span className="shrink-0 font-mono tabular-nums text-zinc-500">
              {item.subtitle ? `${item.subtitle} · ${item.count}` : item.count}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-zinc-900 transition-all duration-300 ease-out dark:bg-zinc-200"
              style={{ width: `${Math.round((item.count / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TopBreakdown({ topApps, topDomains }: TopBreakdownProps) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Top Active Applications
          </CardTitle>
        </CardHeader>
        <CardContent>
          <MetricBars items={topApps} emptyLabel="No active apps detected yet." />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Top Visited Websites
          </CardTitle>
        </CardHeader>
        <CardContent>
          <MetricBars
            items={topDomains}
            emptyLabel="No domain resolutions recorded yet."
          />
        </CardContent>
      </Card>
    </div>
  );
}
