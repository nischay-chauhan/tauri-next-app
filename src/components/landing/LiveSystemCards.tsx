"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Gauge, Globe, Wifi } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useNetworkMonitor } from "@/hooks/useNetworkMonitor";
import { formatDateTime } from "@/lib/format";
import { getSpeedTestHistory, getWifiStatus } from "@/lib/tauri";
import type { SpeedTestResult, WifiStatus } from "@/types/network";

export function LiveSystemCards() {
  const { inTauri, stats } = useNetworkMonitor();
  const [wifi, setWifi] = useState<WifiStatus | null>(null);
  const [lastSpeed, setLastSpeed] = useState<SpeedTestResult | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!inTauri) return;
    let active = true;

    const timer = window.setTimeout(() => {
      void Promise.allSettled([getWifiStatus(false), getSpeedTestHistory()]).then(
        ([wifiRes, speedRes]) => {
          if (!active) return;
          if (wifiRes.status === "fulfilled") setWifi(wifiRes.value);
          if (speedRes.status === "fulfilled" && speedRes.value.length > 0) {
            setLastSpeed(speedRes.value[0]);
          }
          setLoaded(true);
        }
      );
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [inTauri]);

  const iface = wifi?.activeInterface;
  const topApp = stats.topApps[0]?.label;

  return (
    <div className="space-y-4">
      {inTauri && loaded && (
        <div className="animate-fade-slide flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>
            {iface?.connectionName
              ? `Connected to ${iface.connectionName} (${iface.device}). `
              : "Wi-Fi is currently disconnected. "}
            {topApp
              ? `Most active app right now: ${topApp}. `
              : "No active outbound traffic detected yet. "}
            {lastSpeed
              ? `Last measured speed: ${lastSpeed.downloadMbps.toFixed(1)} Mbps down / ${lastSpeed.uploadMbps.toFixed(1)} Mbps up.`
              : "Run a speed test to benchmark your connection."}
          </span>
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-1.5">
              <Wifi className="h-4 w-4 text-zinc-400" />
              Wi-Fi &amp; DNS
            </CardTitle>
            {wifi && (
              <Badge variant={wifi.radioEnabled ? "success" : "neutral"}>
                {wifi.radioEnabled ? "On" : "Off"}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {inTauri && !loaded ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-4 w-28" />
              </div>
            ) : iface ? (
              <div className="space-y-1 font-mono">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {iface.connectionName ?? "Disconnected"} ({iface.device})
                </p>
                <p className="text-zinc-500">IP: {iface.ipv4Address ?? "—"}</p>
                <p className="truncate text-zinc-500">
                  DNS:{" "}
                  {iface.dnsServers.length > 0
                    ? iface.dnsServers.join(", ")
                    : "—"}
                </p>
              </div>
            ) : (
              <p className="text-zinc-500">
                {inTauri
                  ? "No Wi-Fi adapter detected."
                  : "Desktop runtime required."}
              </p>
            )}
            <Link href="/wifi/" className="inline-block">
              <Button size="sm">
                Configure Wi-Fi <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-zinc-400" />
              Top Websites
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {stats.topDomains.length === 0 ? (
              <p className="text-zinc-500">
                {inTauri
                  ? "No websites recorded yet in this session."
                  : "Desktop runtime required."}
              </p>
            ) : (
              <ul className="space-y-1 font-mono">
                {stats.topDomains.slice(0, 3).map((d) => (
                  <li key={d.label} className="flex justify-between gap-2">
                    <span className="truncate">{d.label}</span>
                    <span className="text-zinc-500">×{d.count}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/analytics/" className="inline-block">
              <Button size="sm">
                View All Traffic <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-1.5">
              <Gauge className="h-4 w-4 text-zinc-400" />
              Latest Speed Test
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {inTauri && !loaded ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-4 w-28" />
              </div>
            ) : lastSpeed ? (
              <div className="space-y-1 font-mono">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  ↓ {lastSpeed.downloadMbps.toFixed(1)} Mbps · ↑{" "}
                  {lastSpeed.uploadMbps.toFixed(1)} Mbps
                </p>
                <p className="text-zinc-500">
                  Ping {lastSpeed.avgPingMs.toFixed(1)} ms · Jitter{" "}
                  {lastSpeed.jitterMs.toFixed(1)} ms
                </p>
                <p className="text-[11px] text-zinc-400">
                  {formatDateTime(lastSpeed.testedAtMs)}
                </p>
              </div>
            ) : (
              <p className="text-zinc-500">
                {inTauri
                  ? "No speed test recorded yet."
                  : "Desktop runtime required."}
              </p>
            )}
            <Link href="/speed/" className="inline-block">
              <Button size="sm">
                Run Speed Test <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
