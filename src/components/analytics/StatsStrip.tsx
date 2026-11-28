import { Activity, ArrowDownUp, Cpu, Globe } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatBytes, formatRate } from "@/lib/format";

interface StatsStripProps {
  outboundCount: number;
  eventsCount: number;
  uniqueAppCount: number;
  uniqueDomainCount: number;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  totalRxBytes: number;
  totalTxBytes: number;
}

export function StatsStrip({
  outboundCount,
  eventsCount,
  uniqueAppCount,
  uniqueDomainCount,
  rxBytesPerSec,
  txBytesPerSec,
  totalRxBytes,
  totalTxBytes,
}: StatsStripProps) {
  const items = [
    {
      label: "Active Outbound",
      value: String(outboundCount),
      sub: `${eventsCount} logged calls`,
      icon: Activity,
    },
    {
      label: "Apps / Websites",
      value: `${uniqueAppCount} / ${uniqueDomainCount}`,
      sub: "Processes / resolved hosts",
      icon: Globe,
    },
    {
      label: "Live Throughput",
      value: `↓ ${formatRate(rxBytesPerSec)}`,
      sub: `↑ ${formatRate(txBytesPerSec)}`,
      icon: ArrowDownUp,
    },
    {
      label: "Session Traffic",
      value: `↓ ${formatBytes(totalRxBytes)}`,
      sub: `↑ ${formatBytes(totalTxBytes)}`,
      icon: Cpu,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ label, value, sub, icon: Icon }) => (
        <Card key={label}>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{label}</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
                {value}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                {sub}
              </p>
            </div>
            <Icon className="h-4 w-4 text-zinc-400" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
