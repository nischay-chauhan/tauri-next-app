"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { usePagination } from "@/hooks/usePagination";
import { classifyDomain, describePort } from "@/lib/classify";
import { formatEndpoint, formatTime, sourceBadgeVariant } from "@/lib/format";
import type { ConnectionEvent } from "@/types/network";

interface EventsTableProps {
  events: ConnectionEvent[];
  inTauri: boolean;
}

export function EventsTable({ events, inTauri }: EventsTableProps) {
  const { page, pageSize, totalItems, visibleItems, setPage, changePageSize } =
    usePagination(events, 15);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  async function handleCopy(ev: ConnectionEvent) {
    const target = ev.domain ?? formatEndpoint(ev.remoteIp, ev.remotePort);
    try {
      await navigator.clipboard.writeText(target);
      setCopiedId(ev.id);
      window.setTimeout(() => setCopiedId((id) => (id === ev.id ? null : id)), 1200);
    } catch {
      // Clipboard may be unavailable in restricted environments.
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-zinc-50/95 text-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-400">
            <tr className="border-b border-zinc-200 dark:border-zinc-800">
              <th className="px-3 py-2.5 font-medium">Time</th>
              <th className="px-3 py-2.5 font-medium">App</th>
              <th className="px-3 py-2.5 font-medium">Website / Destination</th>
              <th className="px-3 py-2.5 font-medium">Service</th>
              <th className="px-3 py-2.5 font-medium">Endpoint</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {visibleItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-zinc-500">
                  {inTauri
                    ? "Listening for outbound network calls — browse a page in Brave/Chrome to see it appear live."
                    : "Waiting for Tauri runtime."}
                </td>
              </tr>
            ) : (
              visibleItems.map((ev) => {
                const category = classifyDomain(ev.domain);
                const service = describePort(ev.remotePort);
                return (
                  <tr
                    key={ev.id}
                    className="group animate-row-enter transition-colors duration-150 hover:bg-zinc-50/80 dark:hover:bg-zinc-900/60"
                  >
                    <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-500">
                      {formatTime(ev.timestampMs)}
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      {ev.processName ? (
                        <span>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {ev.processName}
                          </span>{" "}
                          <span className="text-zinc-400">({ev.pid})</span>
                        </span>
                      ) : (
                        <span className="text-zinc-400">system</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-zinc-900 dark:text-zinc-50">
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
                        <button
                          type="button"
                          onClick={() => void handleCopy(ev)}
                          aria-label="Copy destination"
                          className="cursor-pointer opacity-0 transition-opacity group-hover:opacity-100 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                        >
                          {copiedId === ev.id ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-zinc-600 dark:text-zinc-300">
                      {service ? (
                        <span>{service}</span>
                      ) : (
                        <span className="uppercase">{ev.protocol}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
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
  );
}
