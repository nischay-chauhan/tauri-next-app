"use client";

import { useEffect, useState } from "react";
import { Activity, ArrowDown, ArrowUp, Gauge, Play } from "lucide-react";
import { SpeedHistoryTable } from "@/components/speed/SpeedHistoryTable";
import { SpeedometerGauge } from "@/components/speed/SpeedometerGauge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsTauriRuntime } from "@/hooks/useIsTauriRuntime";
import {
  clearSpeedTestHistory,
  getSpeedTestHistory,
  runInternetSpeedTest,
  subscribeToSpeedTestProgress,
} from "@/lib/tauri";
import type { SpeedTestProgress, SpeedTestResult } from "@/types/network";

function qualityLabels(res: SpeedTestResult) {
  return [
    {
      label: "4K Streaming",
      ok: res.downloadMbps >= 25,
    },
    {
      label: "Video Calls",
      ok: res.downloadMbps >= 5 && res.uploadMbps >= 3 && res.jitterMs <= 30,
    },
    {
      label: "Low-Latency Gaming",
      ok: res.avgPingMs <= 45 && res.jitterMs <= 15 && res.packetLossPct === 0,
    },
  ];
}

export function SpeedTestPanel() {
  const inTauri = useIsTauriRuntime();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<SpeedTestProgress | null>(null);
  const [result, setResult] = useState<SpeedTestResult | null>(null);
  const [history, setHistory] = useState<SpeedTestResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inTauri) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    const timer = window.setTimeout(() => {
      void getSpeedTestHistory().then((rows) => {
        if (active) setHistory(rows);
      });
    }, 0);

    subscribeToSpeedTestProgress((next) => {
      if (active) setProgress(next);
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });

    return () => {
      active = false;
      window.clearTimeout(timer);
      unlisten?.();
    };
  }, [inTauri]);

  async function handleStart() {
    if (!inTauri || running) return;
    setRunning(true);
    setError(null);
    setResult(null);
    setProgress({
      phase: "ping",
      progressPct: 4,
      currentMbps: 0,
      pingMs: null,
      downloadMbps: null,
      elapsedSecs: 0,
      bytesTransferred: 0,
    });
    try {
      const res = await runInternetSpeedTest();
      setResult(res);
      setHistory(await getSpeedTestHistory());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  async function handleClearHistory() {
    if (!inTauri) return;
    await clearSpeedTestHistory();
    setHistory([]);
  }

  const gaugePhase = running
    ? (progress?.phase ?? "ping")
    : result
      ? "done"
      : "idle";
  const gaugeMbps = running
    ? (progress?.currentMbps ?? 0)
    : (result?.downloadMbps ?? 0);

  const liveDownload = result
    ? `${result.downloadMbps.toFixed(2)} Mbps`
    : progress?.downloadMbps != null
      ? `${progress.downloadMbps.toFixed(2)} Mbps`
      : "—";

  const livePing = result
    ? `${result.avgPingMs.toFixed(1)} ms`
    : progress?.pingMs != null
      ? `${progress.pingMs.toFixed(1)} ms`
      : "—";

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
            Runs 8 TCP ping probes plus sustained 12s download and 12s upload throughput sweeps.
          </p>
        </div>

        <Button
          variant="default"
          size="lg"
          onClick={() => void handleStart()}
          disabled={!inTauri || running}
        >
          <Play className="h-4 w-4" />
          {running ? "Measuring (~25s)..." : "Run Speed Test"}
        </Button>
      </div>

      {!inTauri && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          Speed diagnostics require the Tauri Rust backend (
          <code className="font-mono font-semibold">pnpm tauri:dev</code>).
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <Card>
        <CardContent className="flex flex-col items-center p-6">
          <SpeedometerGauge
            mbps={gaugeMbps}
            phase={gaugePhase}
            progressPct={running ? (progress?.progressPct ?? 0) : result ? 100 : 0}
            elapsedSecs={running ? (progress?.elapsedSecs ?? 0) : 0}
            bytesTransferred={running ? (progress?.bytesTransferred ?? 0) : 0}
          />
          <div className="mt-4 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-zinc-900 transition-all duration-200 dark:bg-zinc-100"
              style={{
                width: `${running ? (progress?.progressPct ?? 0) : result ? 100 : 0}%`,
              }}
            />
          </div>
          {result && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {qualityLabels(result).map((q) => (
                <Badge key={q.label} variant={q.ok ? "success" : "neutral"}>
                  {q.label}: {q.ok ? "Ready" : "Limited"}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Download",
            value: liveDownload,
            sub: "12s sustained stream",
            icon: ArrowDown,
          },
          {
            label: "Upload",
            value: result ? `${result.uploadMbps.toFixed(2)} Mbps` : "—",
            sub: "12s sustained stream",
            icon: ArrowUp,
          },
          {
            label: "Avg Ping",
            value: livePing,
            sub: result ? `Min ${result.minPingMs.toFixed(1)} ms` : "1.1.1.1 / 8.8.8.8",
            icon: Activity,
          },
          {
            label: "Jitter / Loss",
            value: result ? `${result.jitterMs.toFixed(1)} ms` : "—",
            sub: result ? `Loss ${result.packetLossPct.toFixed(0)}%` : "8 TCP probes",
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

      <SpeedHistoryTable
        history={history}
        onClear={() => void handleClearHistory()}
      />
    </div>
  );
}
