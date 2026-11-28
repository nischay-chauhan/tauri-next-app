"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatBytes, sourceBadgeVariant } from "@/lib/format";
import type { ConnectionEvent, NetworkConnection } from "@/types/network";

interface AppTreeViewProps {
  connections: NetworkConnection[];
  events: ConnectionEvent[];
  inTauri: boolean;
}

interface AppGroup {
  name: string;
  rxBytes: number;
  txBytes: number;
  socketCount: number;
  domains: Array<{ label: string; source: string | null; count: number }>;
}

export function AppTreeView({
  connections,
  events,
  inTauri,
}: AppTreeViewProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const groups = useMemo<AppGroup[]>(() => {
    const map = new Map<
      string,
      {
        rxBytes: number;
        txBytes: number;
        socketCount: number;
        domains: Map<string, { source: string | null; count: number }>;
      }
    >();

    const ensure = (name: string) => {
      let item = map.get(name);
      if (!item) {
        item = { rxBytes: 0, txBytes: 0, socketCount: 0, domains: new Map() };
        map.set(name, item);
      }
      return item;
    };

    for (const c of connections) {
      const name = c.processName ?? `uid:${c.uid}`;
      const entry = ensure(name);
      entry.rxBytes += c.rxBytes;
      entry.txBytes += c.txBytes;
      entry.socketCount += 1;
      const label = c.domain ?? c.remoteIp;
      const prev = entry.domains.get(label);
      entry.domains.set(label, {
        source: prev?.source ?? c.domainSource,
        count: (prev?.count ?? 0) + 1,
      });
    }

    for (const ev of events) {
      const name = ev.processName ?? "system";
      const entry = ensure(name);
      const label = ev.domain ?? ev.remoteIp;
      const prev = entry.domains.get(label);
      entry.domains.set(label, {
        source: prev?.source ?? ev.domainSource,
        count: (prev?.count ?? 0) + 1,
      });
    }

    return Array.from(map.entries())
      .map(([name, data]) => ({
        name,
        rxBytes: data.rxBytes,
        txBytes: data.txBytes,
        socketCount: data.socketCount,
        domains: Array.from(data.domains.entries())
          .map(([label, meta]) => ({ label, ...meta }))
          .sort((a, b) => b.count - a.count),
      }))
      .sort(
        (a, b) =>
          b.rxBytes + b.txBytes - (a.rxBytes + a.txBytes) ||
          b.domains.length - a.domains.length
      );
  }, [connections, events]);

  if (groups.length === 0) {
    return (
      <Card className="p-10 text-center text-xs text-zinc-500">
        {inTauri
          ? "No app activity captured yet."
          : "Waiting for Tauri runtime."}
      </Card>
    );
  }

  return (
    <div className="space-y-2.5">
      {groups.map((group) => {
        const isClosed = collapsed[group.name] ?? false;
        return (
          <Card key={group.name} className="overflow-hidden">
            <button
              type="button"
              onClick={() =>
                setCollapsed((prev) => ({
                  ...prev,
                  [group.name]: !isClosed,
                }))
              }
              className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-xs transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
            >
              <div className="flex items-center gap-2">
                {isClosed ? (
                  <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                )}
                <span className="font-mono font-semibold">{group.name}</span>
                <Badge variant="neutral">{group.domains.length} destinations</Badge>
                <Badge variant="info">{group.socketCount} sockets</Badge>
              </div>
              <span className="font-mono tabular-nums text-zinc-500">
                ↓ {formatBytes(group.rxBytes)} · ↑ {formatBytes(group.txBytes)}
              </span>
            </button>

            {!isClosed && (
              <div className="animate-fade-slide border-t border-zinc-100 px-4 py-2.5 dark:border-zinc-800/80">
                <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {group.domains.map((d) => (
                    <li
                      key={d.label}
                      className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-2.5 py-1.5 text-xs dark:bg-zinc-950/60"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Globe className="h-3 w-3 shrink-0 text-zinc-400" />
                        <span className="truncate font-medium">{d.label}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {d.source && (
                          <Badge
                            variant={sourceBadgeVariant(d.source)}
                            className="rounded px-1.5 py-0 font-mono text-[10px]"
                          >
                            {d.source}
                          </Badge>
                        )}
                        <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                          ×{d.count}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
