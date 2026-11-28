"use client";

import { Activity, ArrowDownUp, Cpu, Globe } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useNetworkMonitor } from "@/hooks/useNetworkMonitor";
import { formatRate } from "@/lib/format";

export function LiveOverviewGrid() {
  const { inTauri, snapshot, stats } = useNetworkMonitor();
  const isLoading = inTauri && !snapshot;
  const capture = snapshot?.captureStatus ?? "unavailable";

  const metrics = [
    {
      label: "Active Outbound",
      value: inTauri ? String(stats.outboundCount) : "—",
      sub: `${stats.eventsCount} logged calls`,
      icon: Activity,
    },
    {
      label: "Live Throughput",
      value: inTauri ? `↓ ${formatRate(stats.rxBytesPerSec)}` : "—",
      sub: inTauri ? `↑ ${formatRate(stats.txBytesPerSec)}` : "Tauri desktop only",
      icon: ArrowDownUp,
    },
    {
      label: "Observed Apps",
      value: inTauri ? String(stats.uniqueAppCount) : "—",
      sub: "Distinct processes",
      icon: Cpu,
    },
    {
      label: "Unique Websites",
      value: inTauri ? String(stats.uniqueDomainCount) : "—",
      sub:
        capture === "active"
          ? "TLS + QUIC SNI + DNS active"
          : inTauri
            ? "rDNS fallback"
            : "Tauri desktop only",
      icon: Globe,
    },
  ];

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {metrics.map(({ label, value, sub, icon: Icon }) => (
        <Card
          key={label}
          className="animate-fade-slide transition-transform duration-200 hover:-translate-y-0.5"
        >
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {label}
            </CardTitle>
            <Icon className="h-4 w-4 text-zinc-400" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-7 w-24" />
                <Skeleton className="h-3.5 w-32" />
              </div>
            ) : (
              <>
                <div className="font-mono text-xl font-semibold tabular-nums">
                  {value}
                </div>
                <p className="mt-1 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {sub}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
