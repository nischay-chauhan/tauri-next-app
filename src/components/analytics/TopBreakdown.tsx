import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { RankedMetric } from "@/types/network";

interface TopBreakdownProps {
  topApps: RankedMetric[];
  topDomains: RankedMetric[];
  onSelectQuery?: (value: string) => void;
}

function MetricBars({
  items,
  emptyLabel,
  onSelect,
}: {
  items: RankedMetric[];
  emptyLabel: string;
  onSelect?: (value: string) => void;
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
        <li key={item.label}>
          <button
            type="button"
            onClick={() => onSelect?.(item.label)}
            className="w-full cursor-pointer space-y-1 text-left transition-opacity hover:opacity-80"
          >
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
          </button>
        </li>
      ))}
    </ul>
  );
}

export function TopBreakdown({
  topApps,
  topDomains,
  onSelectQuery,
}: TopBreakdownProps) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Top Active Applications (click to filter)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <MetricBars
            items={topApps}
            emptyLabel="No active apps detected yet."
            onSelect={onSelectQuery}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Top Visited Websites (click to filter)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <MetricBars
            items={topDomains}
            emptyLabel="No domain resolutions recorded yet."
            onSelect={onSelectQuery}
          />
        </CardContent>
      </Card>
    </div>
  );
}
