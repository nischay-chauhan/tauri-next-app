"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Gauge, Play, Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsTauriRuntime } from "@/hooks/useIsTauriRuntime";
import { formatDateTime } from "@/lib/format";
import {
  runInternetSpeedTest,
  subscribeToSpeedTestProgress,
} from "@/lib/tauri";
import type { SpeedTestProgress, SpeedTestResult } from "@/types/network";

export function SpeedTestPanel() {
  const inTauri = useIsTauriRuntime();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<SpeedTestProgress | null>(null);
  const [result, setResult] = useState<SpeedTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inTauri) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    subscribeToSpeedTestProgress((next) => {
      if (active) setProgress(next);
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [inTauri]);

  async function handleStart() {
    if (!inTauri || running) return;
    setRunning(true);
    setError(null);
    setProgress({ phase: "ping", progressPct: 5, currentMbps: 0, pingMs: null });
    try {
      const res = await runInternetSpeedTest();
      setResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Internet Speed &amp; Latency
            </h1>
            <Badge variant={running ? "info" : "neutral"}>
              {running ? `Testing ${progress?.phase ?? "..."}` : "Ready"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Measures TCP handshake ping/jitter to 1.1.1.1 &amp; 8.8.8.8 plus HTTP/2 download &amp; upload throughput.
          </p>
        </div>

        <Button
          variant="default"
          size="lg"
          onClick={() => void handleStart()}
          disabled={!inTauri || running}
        >
          <Play className="h-4 w-4" />
          {running ? "Running Test..." : "Run Speed Test"}
        </Button>
      </div>

      {!inTauri && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          Speed diagnostics require the Tauri Rust backend (<code className="font-mono font-semibold">pnpm tauri:dev</code>).
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {running && progress && (
        <Card className="animate-fade-slide">
          <CardContent className="space-y-2.5 p-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium capitalize">
                Phase: {progress.phase}
              </span>
              <span className="font-mono tabular-nums text-zinc-500">
                {progress.currentMbps > 0
                  ? `${progress.currentMbps.toFixed(1)} Mbps · `
                  : ""}
                {progress.progressPct}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-zinc-900 transition-all duration-200 dark:bg-zinc-100"
                style={{ width: `${progress.progressPct}%` }}
              />
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Download",
            value: result ? `${result.downloadMbps.toFixed(2)} Mbps` : "—",
            sub: "Cloudflare Edge stream",
            icon: ArrowDown,
          },
          {
            label: "Upload",
            value: result ? `${result.uploadMbps.toFixed(2)} Mbps` : "—",
            sub: "Chunked HTTP/2 upload",
            icon: ArrowUp,
          },
          {
            label: "Avg Ping",
            value: result
              ? `${result.avgPingMs.toFixed(1)} ms`
              : progress?.pingMs
                ? `${progress.pingMs.toFixed(1)} ms`
                : "—",
            sub: result ? `Min ${result.minPingMs.toFixed(1)} ms` : "1.1.1.1 / 8.8.8.8",
            icon: Activity,
          },
          {
            label: "Jitter / Loss",
            value: result ? `${result.jitterMs.toFixed(1)} ms` : "—",
            sub: result ? `Loss ${result.packetLossPct.toFixed(0)}%` : "6 TCP probes",
            icon: Gauge,
          },
        ].map(({ label, value, sub, icon: Icon }) => (
          <Card key={label}>
            <CardHeader className="flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {label}
              </CardTitle>
              <Icon className="h-4 w-4 text-zinc-400" />
            </CardHeader>
            <CardContent>
              {running && value === "—" ? (
                <div className="space-y-2">
                  <Skeleton className="h-7 w-28" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
              ) : (
                <>
                  <div className="font-mono text-2xl font-semibold tabular-nums">
                    {value}
                  </div>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {sub}
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {result && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Server: <span className="font-mono">{result.server}</span> · Tested at{" "}
          <span className="font-mono">{formatDateTime(result.testedAtMs)}</span>
        </p>
      )}
    </div>
  );
}
