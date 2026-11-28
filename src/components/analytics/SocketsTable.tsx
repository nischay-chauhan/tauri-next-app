"use client";

import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { usePagination } from "@/hooks/usePagination";
import { classifyDomain, describePort } from "@/lib/classify";
import { formatBytes, formatEndpoint, sourceBadgeVariant } from "@/lib/format";
import type { NetworkConnection } from "@/types/network";

interface SocketsTableProps {
  connections: NetworkConnection[];
  inTauri: boolean;
}

export function SocketsTable({ connections, inTauri }: SocketsTableProps) {
  const { page, pageSize, totalItems, visibleItems, setPage, changePageSize } =
    usePagination(connections, 15);

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left font-mono text-xs">
          <thead className="bg-zinc-50/95 text-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-400">
            <tr className="border-b border-zinc-200 dark:border-zinc-800">
              <th className="px-3 py-2.5 font-sans font-medium">App</th>
              <th className="px-3 py-2.5 font-sans font-medium">Service</th>
              <th className="px-3 py-2.5 font-sans font-medium">State</th>
              <th className="px-3 py-2.5 font-sans font-medium">Traffic</th>
              <th className="px-3 py-2.5 font-sans font-medium">Local</th>
              <th className="px-3 py-2.5 font-sans font-medium">Website / Remote</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {visibleItems.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-10 text-center font-sans text-zinc-500"
                >
                  {inTauri
                    ? "No matching active sockets."
                    : "Waiting for Tauri runtime."}
                </td>
              </tr>
            ) : (
              visibleItems.map((conn) => {
                const category = classifyDomain(conn.domain);
                const service = describePort(conn.remotePort);
                return (
                  <tr
                    key={`${conn.protocol}-${conn.inode}-${conn.localPort}-${conn.remotePort}`}
                    className="transition-colors duration-150 hover:bg-zinc-50/80 dark:hover:bg-zinc-900/60"
                  >
                    <td className="px-3 py-2.5">
                      {conn.processName ? (
                        <span>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {conn.processName}
                          </span>{" "}
                          <span className="text-zinc-400">({conn.pid})</span>
                        </span>
                      ) : (
                        <span className="text-zinc-400">uid:{conn.uid}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-600 dark:text-zinc-300">
                      {service ?? conn.protocol.toUpperCase()}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-600 dark:text-zinc-300">
                      {conn.state}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-zinc-500">
                      ↓{formatBytes(conn.rxBytes)} / ↑{formatBytes(conn.txBytes)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-zinc-600 dark:text-zinc-300">
                      {formatEndpoint(conn.localIp, conn.localPort)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-sans font-medium text-zinc-900 dark:text-zinc-100">
                          {conn.domain ??
                            formatEndpoint(conn.remoteIp, conn.remotePort)}
                        </span>
                        {conn.domain && (
                          <span className="tabular-nums text-zinc-500">
                            {formatEndpoint(conn.remoteIp, conn.remotePort)}
                          </span>
                        )}
                        {category && (
                          <Badge
                            variant={category.variant}
                            className="rounded px-1.5 py-0 font-sans text-[10px]"
                          >
                            {category.label}
                          </Badge>
                        )}
                        {conn.domainSource && (
                          <Badge
                            variant={sourceBadgeVariant(conn.domainSource)}
                            className="rounded px-1.5 py-0 text-[10px]"
                          >
                            {conn.domainSource}
                          </Badge>
                        )}
                      </div>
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
