"use client";

import { Pause, Play, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/format";
import type { CaptureStatus } from "@/types/network";

interface AnalyticsHeaderProps {
  inTauri: boolean;
  paused: boolean;
  captureStatus: CaptureStatus;
  timestampMs: number | null;
  onTogglePause: () => void;
  onRefresh: () => void;
  onClearLog: () => void;
}

export function AnalyticsHeader({
  inTauri,
  paused,
  captureStatus,
  timestampMs,
  onTogglePause,
  onRefresh,
  onClearLog,
}: AnalyticsHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            Network Analytics
          </h1>
          <Badge variant={inTauri ? (paused ? "neutral" : "success") : "warning"}>
            {inTauri ? (paused ? "Paused" : "Live Stream") : "Browser Preview"}
          </Badge>
          {inTauri && captureStatus === "active" && (
            <Badge variant="info">SNI + DNS Capture Active</Badge>
          )}
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Last synced:{" "}
          <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
            {timestampMs ? formatTime(timestampMs) : "--:--:--"}
          </span>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onTogglePause} disabled={!inTauri}>
          {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          {paused ? "Resume" : "Pause"}
        </Button>
        <Button onClick={onRefresh} disabled={!inTauri}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
        <Button onClick={onClearLog} disabled={!inTauri}>
          <Trash2 className="h-3.5 w-3.5" />
          Clear Log
        </Button>
      </div>
    </div>
  );
}
