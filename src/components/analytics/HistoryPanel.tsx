"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { usePagination } from "@/hooks/usePagination";
import { classifyDomain } from "@/lib/classify";
import {
  formatDateTime,
  formatEndpoint,
  sourceBadgeVariant,
} from "@/lib/format";
import { clearNetworkHistory, getNetworkHistory } from "@/lib/tauri";
import type { ConnectionEvent } from "@/types/network";

interface HistoryPanelProps {
  inTauri: boolean;
  query: string;
}

const WINDOWS = [
  { hours: 1, label: "1h" },
  { hours: 24, label: "24h" },
  { hours: 168, label: "7d" },
];

export function HistoryPanel({ inTauri, query }: HistoryPanelProps) {
  const [hours, setHours] = useState(24);
  const [rows, setRows] = useState<ConnectionEvent[]>([]);
  const [loading, setLoading] = useState(false);

  const { page, pageSize, totalItems, visibleItems, setPage, changePageSize } =
    usePagination(rows, 15);

  const load = useCallback(async () => {
    if (!inTauri) return;
    setLoading(true);
    try {
      const data = await getNetworkHistory(hours, query);
      setRows(data);
    } finally {
      setLoading(false);
    }
  }, [inTauri, hours, query]);

  useEffect(() => {
    if (!inTauri) return;
    let active = true;

    const timer = window.setTimeout(() => {
      setLoading(true);
      void getNetworkHistory(hours, query)
        .then((data) => {
          if (active) setRows(data);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [inTauri, hours, query]);

  function exportCsv() {
    const header =
      "timestamp,process,pid,protocol,domain,source,remote_ip,remote_port\n";
    const body = rows
      .map((r) =>
        [
          new Date(r.timestampMs).toISOString(),
          r.processName ?? "system",
          r.pid ?? "",
          r.protocol,
          r.domain ?? "",
          r.domainSource ?? "",
          r.remoteIp,
          r.remotePort,
        ].join(",")
      )
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `netwatch-history-${hours}h.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleClear() {
    if (!inTauri) return;
    await clearNetworkHistory();
    await load();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          {WINDOWS.map((w) => (
            <button
              key={w.hours}
              type="button"
              onClick={() => {
                setHours(w.hours);
                setPage(1);
              }}
              className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                hours === w.hours
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
              }`}
            >
              Last {w.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => void load()}
            disabled={!inTauri || loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Reload
          </Button>
          <Button size="sm" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button size="sm" onClick={() => void handleClear()} disabled={!inTauri}>
            <Trash2 className="h-3.5 w-3.5" />
            Clear DB
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-zinc-50/95 text-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-400">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="px-3 py-2.5 font-medium">Timestamp</th>
                <th className="px-3 py-2.5 font-medium">App</th>
                <th className="px-3 py-2.5 font-medium">Website / Destination</th>
                <th className="px-3 py-2.5 font-medium">Proto</th>
                <th className="px-3 py-2.5 font-medium">Endpoint</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {loading && rows.length === 0 ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={5} className="px-3 py-2.5">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))
              ) : visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-10 text-center text-zinc-500">
                    {inTauri
                      ? "No persisted SQLite records in this time window."
                      : "History requires the Tauri desktop runtime."}
                  </td>
                </tr>
              ) : (
                visibleItems.map((ev) => {
                  const category = classifyDomain(ev.domain);
                  return (
                    <tr
                      key={ev.id}
                      className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/60"
                    >
                      <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-500">
                        {formatDateTime(ev.timestampMs)}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold">
                        {ev.processName ?? "system"}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">
                            {ev.domain ?? ev.remoteIp}
                          </span>
                          {category && (
                            <Badge
                              variant={category.variant}
                              className="rounded px-1.5 py-0 text-[10px]"
                            >
                              {category.label}
                            </Badge>
                          )}
                          {ev.domainSource && (
                            <Badge
                              variant={sourceBadgeVariant(ev.domainSource)}
                              className="rounded px-1.5 py-0 font-mono text-[10px]"
                            >
                              {ev.domainSource}
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono uppercase text-zinc-500">
                        {ev.protocol}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-500">
                        {formatEndpoint(ev.remoteIp, ev.remotePort)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={totalItems}
          onPageChange={setPage}
          onPageSizeChange={changePageSize}
        />
      </div>
    </div>
  );
}
