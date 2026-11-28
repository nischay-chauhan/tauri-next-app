"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  clearNetworkEvents,
  getNetworkSnapshot,
  subscribeToNetworkSnapshots,
} from "@/lib/tauri";
import { formatBytes } from "@/lib/format";
import { useIsTauriRuntime } from "@/hooks/useIsTauriRuntime";
import type { NetworkSnapshot, RankedMetric } from "@/types/network";

function rankByCount(
  items: Array<string | null | undefined>,
  limit = 5
): RankedMetric[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item) continue;
    counts.set(item, (counts.get(item) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

export function useNetworkMonitor() {
  const inTauri = useIsTauriRuntime();
  const [snapshot, setSnapshot] = useState<NetworkSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);

  const refresh = useCallback(async () => {
    if (!inTauri) return;
    try {
      const next = await getNetworkSnapshot();
      setSnapshot(next);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [inTauri]);

  useEffect(() => {
    if (!inTauri || paused) return;

    let active = true;
    let unlisten: (() => void) | undefined;

    const kickoff = window.setTimeout(() => {
      void refresh();
    }, 0);

    subscribeToNetworkSnapshots((next) => {
      if (active) {
        setSnapshot(next);
        setError(null);
      }
    })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
        }
      });

    return () => {
      active = false;
      window.clearTimeout(kickoff);
      unlisten?.();
    };
  }, [inTauri, paused, refresh]);

  const clearLog = useCallback(async () => {
    if (!inTauri) return;
    try {
      await clearNetworkEvents();
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [inTauri, refresh]);

  const stats = useMemo(() => {
    const connections = snapshot?.connections ?? [];
    const events = snapshot?.recentEvents ?? [];
    const appBandwidth = snapshot?.appBandwidth ?? [];

    const outboundSockets = connections.filter(
      (c) => c.state !== "LISTEN" && c.remotePort !== 0 && !c.isLoopback
    );
    const uniqueApps = new Set(
      outboundSockets.map((c) => c.processName).filter(Boolean)
    );
    const uniqueDomains = new Set(events.map((e) => e.domain).filter(Boolean));

    const trafficByApp = new Map(
      appBandwidth.map((a) => [a.processName, a.rxBytes + a.txBytes])
    );

    const topApps = rankByCount(outboundSockets.map((c) => c.processName)).map(
      (item) => {
        const bytes = trafficByApp.get(item.label) ?? 0;
        return bytes > 0 ? { ...item, subtitle: formatBytes(bytes) } : item;
      }
    );

    return {
      outboundCount: outboundSockets.length,
      eventsCount: events.length,
      uniqueAppCount: uniqueApps.size,
      uniqueDomainCount: uniqueDomains.size,
      rxBytesPerSec: snapshot?.rxBytesPerSec ?? 0,
      txBytesPerSec: snapshot?.txBytesPerSec ?? 0,
      totalRxBytes: snapshot?.totalRxBytes ?? 0,
      totalTxBytes: snapshot?.totalTxBytes ?? 0,
      topApps,
      topDomains: rankByCount(events.map((e) => e.domain)),
    };
  }, [snapshot]);

  return {
    inTauri,
    snapshot,
    error,
    paused,
    setPaused,
    refresh,
    clearLog,
    stats,
  };
}
