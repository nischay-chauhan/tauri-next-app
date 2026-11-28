"use client";

import { useMemo, useState } from "react";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { AnalyticsSkeleton } from "@/components/analytics/AnalyticsSkeleton";
import { AppTreeView } from "@/components/analytics/AppTreeView";
import { EventsTable } from "@/components/analytics/EventsTable";
import {
  FilterToolbar,
  type AnalyticsTab,
  type PresetFilter,
} from "@/components/analytics/FilterToolbar";
import { HistoryPanel } from "@/components/analytics/HistoryPanel";
import { PermissionBanner } from "@/components/analytics/PermissionBanner";
import { SocketsTable } from "@/components/analytics/SocketsTable";
import { StatsStrip } from "@/components/analytics/StatsStrip";
import { TopBreakdown } from "@/components/analytics/TopBreakdown";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useNetworkMonitor } from "@/hooks/useNetworkMonitor";
import { isBrowserProcess, matchesQuery } from "@/lib/format";

export function NetworkAnalytics() {
  const { inTauri, snapshot, error, paused, setPaused, refresh, clearLog, stats } =
    useNetworkMonitor();

  const [tab, setTab] = useState<AnalyticsTab>("events");
  const [preset, setPreset] = useState<PresetFilter>("all");
  const [query, setQuery] = useState("");
  const [hideListening, setHideListening] = useState(true);
  const [hideLoopback, setHideLoopback] = useState(true);

  const filteredEvents = useMemo(() => {
    const events = snapshot?.recentEvents ?? [];
    return events.filter((ev) => {
      if (preset === "browsers" && !isBrowserProcess(ev.processName)) return false;
      if (preset === "https" && ev.remotePort !== 443) return false;
      return matchesQuery(query, [
        ev.processName,
        ev.pid,
        ev.protocol,
        ev.remoteIp,
        ev.remotePort,
        ev.domain,
        ev.domainSource,
        ev.state,
      ]);
    });
  }, [snapshot, preset, query]);

  const filteredConnections = useMemo(() => {
    const connections = snapshot?.connections ?? [];
    return connections.filter((c) => {
      if (hideListening && (c.state === "LISTEN" || c.remotePort === 0)) {
        return false;
      }
      if (hideLoopback && c.isLoopback) return false;
      if (preset === "browsers" && !isBrowserProcess(c.processName)) return false;
      if (preset === "https" && c.remotePort !== 443) return false;
      return matchesQuery(query, [
        c.processName,
        c.pid,
        c.protocol,
        c.localIp,
        c.localPort,
        c.remoteIp,
        c.remotePort,
        c.domain,
        c.domainSource,
        c.state,
      ]);
    });
  }, [snapshot, hideListening, hideLoopback, preset, query]);

  const isInitialLoading = inTauri && !snapshot && !error;

  return (
    <div className="flex flex-1 flex-col gap-5">
      <AnalyticsHeader
        inTauri={inTauri}
        paused={paused}
        captureStatus={snapshot?.captureStatus ?? "unavailable"}
        timestampMs={snapshot?.timestampMs ?? null}
        onTogglePause={() => setPaused((prev) => !prev)}
        onRefresh={() => void refresh()}
        onClearLog={() => void clearLog()}
      />

      <PermissionBanner
        inTauri={inTauri}
        captureStatus={snapshot?.captureStatus ?? "unavailable"}
        executablePath={snapshot?.executablePath ?? null}
      />

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {isInitialLoading ? (
        <AnalyticsSkeleton />
      ) : (
        <>
          <StatsStrip
            outboundCount={stats.outboundCount}
            eventsCount={stats.eventsCount}
            uniqueAppCount={stats.uniqueAppCount}
            uniqueDomainCount={stats.uniqueDomainCount}
            rxBytesPerSec={stats.rxBytesPerSec}
            txBytesPerSec={stats.txBytesPerSec}
            totalRxBytes={stats.totalRxBytes}
            totalTxBytes={stats.totalTxBytes}
          />

          <TopBreakdown
            topApps={stats.topApps}
            topDomains={stats.topDomains}
            onSelectQuery={(value) =>
              setQuery((prev) => (prev === value ? "" : value))
            }
          />

          <Tabs
            value={tab}
            onValueChange={(value) => setTab(value as AnalyticsTab)}
            className="flex flex-1 flex-col gap-3"
          >
            <FilterToolbar
              activeTab={tab}
              eventsCount={filteredEvents.length}
              socketsCount={filteredConnections.length}
              preset={preset}
              query={query}
              hideListening={hideListening}
              hideLoopback={hideLoopback}
              onPresetChange={setPreset}
              onQueryChange={setQuery}
              onHideListeningChange={setHideListening}
              onHideLoopbackChange={setHideLoopback}
            />

            <TabsContent value="events">
              <EventsTable events={filteredEvents} inTauri={inTauri} />
            </TabsContent>

            <TabsContent value="tree">
              <AppTreeView
                connections={filteredConnections}
                events={filteredEvents}
                inTauri={inTauri}
              />
            </TabsContent>

            <TabsContent value="active">
              <SocketsTable connections={filteredConnections} inTauri={inTauri} />
            </TabsContent>

            <TabsContent value="history">
              <HistoryPanel inTauri={inTauri} query={query} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
