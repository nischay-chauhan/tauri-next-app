"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  clearNetworkEvents,
  ConnectionEvent,
  getNetworkSnapshot,
  isTauriRuntime,
  NetworkConnection,
  NetworkSnapshot,
  subscribeToNetworkSnapshots,
} from "@/lib/tauri";

const emptySubscribe = () => () => {};

function useIsTauriRuntime(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => isTauriRuntime(),
    () => false
  );
}

type ViewTab = "events" | "active";
type PresetFilter = "all" | "browsers" | "https";

const BROWSER_NAMES = [
  "brave",
  "chrome",
  "chromium",
  "firefox",
  "vivaldi",
  "zen",
  "opera",
  "msedge",
];

function isBrowserProcess(name: string | null): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  return BROWSER_NAMES.some((b) => lower.includes(b));
}

function formatEndpoint(ip: string, port: number): string {
  const formattedIp = ip.includes(":") ? `[${ip}]` : ip;
  return `${formattedIp}:${port}`;
}

function formatTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function matchesQuery(
  query: string,
  fields: Array<string | number | null | undefined>
): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return fields.some(
    (f) => f !== null && f !== undefined && String(f).toLowerCase().includes(q)
  );
}

function sourceBadgeClass(source: string | null): string {
  switch (source) {
    case "TLS SNI":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
    case "DNS":
      return "bg-sky-500/15 text-sky-700 dark:text-sky-300";
    case "HTTP":
      return "bg-violet-500/15 text-violet-700 dark:text-violet-300";
    default:
      return "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400";
  }
}

export function NetworkMonitor() {
  const inTauri = useIsTauriRuntime();
  const [snapshot, setSnapshot] = useState<NetworkSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ViewTab>("events");
  const [preset, setPreset] = useState<PresetFilter>("all");
  const [paused, setPaused] = useState(false);
  const [query, setQuery] = useState("");
  const [hideListening, setHideListening] = useState(true);
  const [hideLoopback, setHideLoopback] = useState(true);
  const [copiedCap, setCopiedCap] = useState(false);

  const fetchSnapshot = useCallback(async () => {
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
    if (!inTauri || paused) {
      return;
    }

    let active = true;
    let unlisten: (() => void) | undefined;

    const kickoff = window.setTimeout(() => {
      void fetchSnapshot();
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
  }, [inTauri, paused, fetchSnapshot]);

  async function handleClearEvents() {
    if (!inTauri) return;
    try {
      await clearNetworkEvents();
      await fetchSnapshot();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const setcapCommand = useMemo(() => {
    const bin = snapshot?.executablePath ?? "./src-tauri/target/debug/app";
    return `sudo setcap cap_net_raw=eip "${bin}"`;
  }, [snapshot?.executablePath]);

  async function handleCopySetcap() {
    try {
      await navigator.clipboard.writeText(setcapCommand);
      setCopiedCap(true);
      window.setTimeout(() => setCopiedCap(false), 1800);
    } catch {
      // Clipboard API may be restricted in headless previews.
    }
  }

  const filteredEvents = useMemo<ConnectionEvent[]>(() => {
    if (!snapshot) return [];
    return snapshot.recentEvents.filter((ev) => {
      if (preset === "browsers" && !isBrowserProcess(ev.processName)) {
        return false;
      }
      if (preset === "https" && ev.remotePort !== 443) {
        return false;
      }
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

  const filteredConnections = useMemo<NetworkConnection[]>(() => {
    if (!snapshot) return [];
    return snapshot.connections.filter((c) => {
      if (hideListening && (c.state === "LISTEN" || c.remotePort === 0)) {
        return false;
      }
      if (hideLoopback && c.isLoopback) {
        return false;
      }
      if (preset === "browsers" && !isBrowserProcess(c.processName)) {
        return false;
      }
      if (preset === "https" && c.remotePort !== 443) {
        return false;
      }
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

  const activeProcessCount = useMemo(() => {
    const names = new Set<string>();
    const list = tab === "events" ? filteredEvents : filteredConnections;
    for (const item of list) {
      if (item.processName) names.add(item.processName);
    }
    return names.size;
  }, [tab, filteredEvents, filteredConnections]);

  const captureStatus = snapshot?.captureStatus ?? "unavailable";

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">
              System Network Monitor
            </h1>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors duration-200 ${
                inTauri
                  ? paused
                    ? "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300"
                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              }`}
            >
              {inTauri && !paused && (
                <span className="relative flex h-2 w-2">
                  <span className="animate-live-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
              )}
              {inTauri ? (paused ? "Paused" : "Live Stream") : "Browser Preview"}
            </span>

            {inTauri && captureStatus === "active" && (
              <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium text-sky-700 dark:text-sky-300">
                SNI + DNS Capture Active
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Live Linux process sockets paired with TLS SNI, DNS, and HTTP host inspection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            disabled={!inTauri}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            {paused ? "Resume" : "Pause"}
          </button>

          <button
            type="button"
            onClick={() => void fetchSnapshot()}
            disabled={!inTauri}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            Refresh
          </button>

          <button
            type="button"
            onClick={() => void handleClearEvents()}
            disabled={!inTauri}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            Clear Log
          </button>
        </div>
      </header>

      {!inTauri && (
        <div className="animate-fade-slide rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          Running outside the Tauri desktop shell. Launch with{" "}
          <code className="font-mono font-semibold">pnpm tauri:dev</code> to
          inspect live host sockets and websites from Brave, Chrome, and other apps.
        </div>
      )}

      {inTauri && captureStatus === "permission_required" && (
        <div className="animate-fade-slide flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-500/25 bg-sky-500/10 px-4 py-3 text-xs text-sky-900 dark:text-sky-100">
          <div className="flex flex-col gap-1">
            <span className="font-medium">
              Website domain inspection (TLS SNI + DNS) requires{" "}
              <code className="font-mono">cap_net_raw</code> on Linux.
            </span>
            <span className="text-sky-800/80 dark:text-sky-200/80">
              Currently showing IP + reverse DNS. Grant packet capture capability once and restart the app:
            </span>
            <code className="mt-0.5 block rounded bg-black/10 px-2 py-1 font-mono text-[11px] dark:bg-black/40">
              {setcapCommand}
            </code>
          </div>
          <button
            type="button"
            onClick={() => void handleCopySetcap()}
            className="shrink-0 rounded-md border border-sky-500/30 bg-white/80 px-3 py-1.5 font-medium text-sky-900 transition-all duration-150 hover:bg-white active:scale-95 dark:bg-zinc-900 dark:text-sky-200 dark:hover:bg-zinc-800"
          >
            {copiedCap ? "Copied!" : "Copy Command"}
          </button>
        </div>
      )}

      {error && (
        <div className="animate-fade-slide rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 p-1 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setTab("events")}
              className={`rounded-md px-3 py-1 font-medium transition-all duration-200 ${
                tab === "events"
                  ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              Website &amp; Call Log ({filteredEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("active")}
              className={`rounded-md px-3 py-1 font-medium transition-all duration-200 ${
                tab === "active"
                  ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              Active Sockets ({filteredConnections.length})
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            {(
              [
                ["all", "All"],
                ["browsers", "Browsers"],
                ["https", "HTTPS"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setPreset(value)}
                className={`rounded-md px-2.5 py-1 font-medium transition-all duration-150 ${
                  preset === value
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search site, brave, chrome, IP, port..."
            className="w-64 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 transition-colors duration-150 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
          />

          {tab === "active" && (
            <>
              <label className="flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={hideListening}
                  onChange={(e) => setHideListening(e.target.checked)}
                />
                Hide LISTEN
              </label>

              <label className="flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={hideLoopback}
                  onChange={(e) => setHideLoopback(e.target.checked)}
                />
                Hide Loopback
              </label>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400">
        <span>
          Apps:{" "}
          <strong className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
            {activeProcessCount}
          </strong>
        </span>
        <span>
          Updated:{" "}
          <strong className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
            {snapshot ? formatTime(snapshot.timestampMs) : "--:--:--"}
          </strong>
        </span>
      </div>

      <div className="flex-1 overflow-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
        {tab === "events" ? (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-zinc-50/95 text-zinc-500 backdrop-blur-xs dark:bg-zinc-900/95 dark:text-zinc-400">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="px-3 py-2.5 font-medium">Time</th>
                <th className="px-3 py-2.5 font-medium">App</th>
                <th className="px-3 py-2.5 font-medium">Website / Destination</th>
                <th className="px-3 py-2.5 font-medium">Proto</th>
                <th className="px-3 py-2.5 font-medium">Endpoint</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-10 text-center text-zinc-500"
                  >
                    {inTauri
                      ? "Listening for outbound network calls — browse a page in Brave/Chrome to see it appear live."
                      : "Waiting for Tauri runtime."}
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => (
                  <tr
                    key={ev.id}
                    className="animate-row-enter transition-colors duration-150 hover:bg-zinc-50/80 dark:hover:bg-zinc-900/60"
                  >
                    <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-500">
                      {formatTime(ev.timestampMs)}
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      {ev.processName ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {ev.processName}
                          </span>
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
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${sourceBadgeClass(
                                ev.domainSource
                              )}`}
                            >
                              {ev.domainSource}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="font-mono text-zinc-500">
                          {ev.remoteIp}
                        </span>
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
        ) : (
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead className="sticky top-0 z-10 bg-zinc-50/95 text-zinc-500 backdrop-blur-xs dark:bg-zinc-900/95 dark:text-zinc-400">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="px-3 py-2.5 font-sans font-medium">App</th>
                <th className="px-3 py-2.5 font-sans font-medium">Proto</th>
                <th className="px-3 py-2.5 font-sans font-medium">State</th>
                <th className="px-3 py-2.5 font-sans font-medium">Local</th>
                <th className="px-3 py-2.5 font-sans font-medium">Website / Remote</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {filteredConnections.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-10 text-center font-sans text-zinc-500"
                  >
                    {inTauri
                      ? "No matching active sockets."
                      : "Waiting for Tauri runtime."}
                  </td>
                </tr>
              ) : (
                filteredConnections.map((conn) => (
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
                    <td className="px-3 py-2.5 uppercase text-zinc-600 dark:text-zinc-300">
                      {conn.protocol}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-600 dark:text-zinc-300">
                      {conn.state}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-zinc-600 dark:text-zinc-300">
                      {formatEndpoint(conn.localIp, conn.localPort)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-sans font-medium text-zinc-900 dark:text-zinc-100">
                          {conn.domain ??
                            formatEndpoint(conn.remoteIp, conn.remotePort)}
                        </span>
                        {conn.domain && (
                          <span className="tabular-nums text-zinc-500">
                            {formatEndpoint(conn.remoteIp, conn.remotePort)}
                          </span>
                        )}
                        {conn.domainSource && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${sourceBadgeClass(
                              conn.domainSource
                            )}`}
                          >
                            {conn.domainSource}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
