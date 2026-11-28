"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { formatEndpoint, formatTime, sourceBadgeVariant } from "@/lib/format";
import type { ConnectionEvent } from "@/types/network";

interface EventsTableProps {
  events: ConnectionEvent[];
  inTauri: boolean;
}

export function EventsTable({ events, inTauri }: EventsTableProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const totalPages = Math.max(1, Math.ceil(events.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = events.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-zinc-50/95 text-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-400">
            <tr className="border-b border-zinc-200 dark:border-zinc-800">
              <th className="px-3 py-2.5 font-medium">Time</th>
              <th className="px-3 py-2.5 font-medium">App</th>
              <th className="px-3 py-2.5 font-medium">Website / Destination</th>
              <th className="px-3 py-2.5 font-medium">Proto</th>
              <th className="px-3 py-2.5 font-medium">Endpoint</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-zinc-500">
                  {inTauri
                    ? "Listening for outbound network calls — browse a page in Brave/Chrome to see it appear live."
                    : "Waiting for Tauri runtime."}
                </td>
              </tr>
            ) : (
              visible.map((ev) => (
                <tr
                  key={ev.id}
                  className="animate-row-enter transition-colors duration-150 hover:bg-zinc-50/80 dark:hover:bg-zinc-900/60"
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
                    {ev.domain ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-zinc-900 dark:text-zinc-50">
                          {ev.domain}
                        </span>
                        {ev.domainSource && (
                          <Badge
                            variant={sourceBadgeVariant(ev.domainSource)}
                            className="rounded px-1.5 py-0 font-mono text-[10px]"
                          >
                            {ev.domainSource}
                          </Badge>
                        )}
                      </div>
                    ) : (
                      <span className="font-mono text-zinc-500">{ev.remoteIp}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono uppercase text-zinc-600 dark:text-zinc-300">
                    {ev.protocol}
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatEndpoint(ev.remoteIp, ev.remotePort)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={safePage}
        pageSize={pageSize}
        totalItems={events.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
}
