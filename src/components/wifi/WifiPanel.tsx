"use client";

import { useCallback, useEffect, useState } from "react";
import { Lock, RefreshCw, Shield, Wifi, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsTauriRuntime } from "@/hooks/useIsTauriRuntime";
import {
  connectWifi,
  disconnectWifi,
  getWifiStatus,
  setWifiDns,
  setWifiRadio,
} from "@/lib/tauri";
import type { WifiStatus } from "@/types/network";

const DNS_PRESETS = [
  { label: "Automatic (DHCP)", servers: [] as string[] },
  { label: "Cloudflare (1.1.1.1)", servers: ["1.1.1.1", "1.0.0.1"] },
  { label: "Google (8.8.8.8)", servers: ["8.8.8.8", "8.8.4.4"] },
  { label: "Quad9 (9.9.9.9)", servers: ["9.9.9.9", "149.112.112.112"] },
];

export function WifiPanel() {
  const inTauri = useIsTauriRuntime();
  const [status, setStatus] = useState<WifiStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedSsid, setSelectedSsid] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [customDns, setCustomDns] = useState("");
  const [page, setPage] = useState(1);

  const loadStatus = useCallback(
    async (rescan = false) => {
      if (!inTauri) return;
      setLoading(true);
      setError(null);
      try {
        const next = await getWifiStatus(rescan);
        setStatus(next);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [inTauri]
  );

  useEffect(() => {
    if (!inTauri) return;
    let active = true;

    const timer = window.setTimeout(() => {
      setLoading(true);
      void getWifiStatus(false)
        .then((next) => {
          if (active) setStatus(next);
        })
        .catch((err: unknown) => {
          if (active) setError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [inTauri]);

  async function handleToggleRadio() {
    if (!status) return;
    setBusy(true);
    setError(null);
    try {
      await setWifiRadio(!status.radioEnabled);
      await loadStatus(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleConnect(ssid: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const msg = await connectWifi(ssid, password || undefined);
      setNotice(msg || `Connected to ${ssid}`);
      setSelectedSsid(null);
      setPassword("");
      await loadStatus(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    const dev = status?.activeInterface?.device;
    if (!dev) return;
    setBusy(true);
    setError(null);
    try {
      await disconnectWifi(dev);
      await loadStatus(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyDns(servers: string[]) {
    const uuid = status?.activeInterface?.connectionUuid;
    if (!uuid) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await setWifiDns(uuid, servers);
      setNotice(
        servers.length === 0
          ? "Restored automatic DHCP DNS."
          : `Updated DNS to ${servers.join(", ")}`
      );
      await loadStatus(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const pageSize = 10;
  const networks = status?.networks ?? [];
  const totalPages = Math.max(1, Math.ceil(networks.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleNetworks = networks.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );
  const active = status?.activeInterface;

  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Wi-Fi &amp; DNS Configuration
            </h1>
            {status && (
              <Badge variant={status.radioEnabled ? "success" : "neutral"}>
                {status.radioEnabled ? "Radio On" : "Radio Off"}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Manage Linux NetworkManager Wi-Fi radio, connect to networks, and switch DNS resolvers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => void handleToggleRadio()}
            disabled={!inTauri || busy || !status}
          >
            {status?.radioEnabled ? (
              <WifiOff className="h-3.5 w-3.5" />
            ) : (
              <Wifi className="h-3.5 w-3.5" />
            )}
            {status?.radioEnabled ? "Turn Wi-Fi Off" : "Turn Wi-Fi On"}
          </Button>
          <Button
            variant="default"
            onClick={() => void loadStatus(true)}
            disabled={!inTauri || loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Scan Networks
          </Button>
        </div>
      </div>

      {!inTauri && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          Wi-Fi configuration requires the Tauri Linux desktop runtime (<code className="font-mono font-semibold">pnpm tauri:dev</code>).
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {inTauri && loading && !status ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
        </div>
      ) : (
        active && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Active Interface ({active.device})</CardTitle>
                {active.connectionName && (
                  <Button
                    size="sm"
                    onClick={() => void handleDisconnect()}
                    disabled={busy}
                  >
                    Disconnect
                  </Button>
                )}
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-zinc-500">Network</p>
                  <p className="font-mono font-medium">
                    {active.connectionName ?? "Not connected"}
                  </p>
                </div>
                <div>
                  <p className="text-zinc-500">IPv4 Address</p>
                  <p className="font-mono">{active.ipv4Address ?? "—"}</p>
                </div>
                <div>
                  <p className="text-zinc-500">Gateway</p>
                  <p className="font-mono">{active.gateway ?? "—"}</p>
                </div>
                <div>
                  <p className="text-zinc-500">Current DNS</p>
                  <p className="font-mono">
                    {active.dnsServers.length > 0
                      ? active.dnsServers.join(", ")
                      : "—"}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5">
                  <Shield className="h-4 w-4 text-zinc-400" />
                  DNS Resolver Configuration
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {DNS_PRESETS.map((preset) => (
                    <Button
                      key={preset.label}
                      size="sm"
                      disabled={busy || !active.connectionUuid}
                      onClick={() => void handleApplyDns(preset.servers)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const list = customDns
                      .split(/[,\s]+/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (list.length > 0) void handleApplyDns(list);
                  }}
                  className="flex gap-2"
                >
                  <Input
                    value={customDns}
                    onChange={(e) => setCustomDns(e.target.value)}
                    placeholder="Custom DNS (e.g. 1.1.1.1, 9.9.9.9)"
                    className="flex-1"
                  />
                  <Button
                    type="submit"
                    disabled={busy || !active.connectionUuid || !customDns.trim()}
                  >
                    Apply
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        )
      )}

      <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-zinc-50/95 text-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-400">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="px-3 py-2.5 font-medium">SSID</th>
                <th className="px-3 py-2.5 font-medium">Signal</th>
                <th className="px-3 py-2.5 font-medium">Band / Ch</th>
                <th className="px-3 py-2.5 font-medium">Security</th>
                <th className="px-3 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {loading && networks.length === 0 ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={5} className="px-3 py-2.5">
                      <Skeleton className="h-6 w-full" />
                    </td>
                  </tr>
                ))
              ) : visibleNetworks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-10 text-center text-zinc-500">
                    {inTauri
                      ? "No Wi-Fi networks found. Click Scan Networks to refresh."
                      : "Waiting for Tauri runtime."}
                  </td>
                </tr>
              ) : (
                visibleNetworks.map((net) => (
                  <tr
                    key={`${net.ssid}-${net.bssid}`}
                    className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/60"
                  >
                    <td className="px-3 py-2.5 font-medium">
                      <div className="flex items-center gap-2">
                        <span>{net.ssid}</span>
                        {net.inUse && <Badge variant="success">Connected</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">
                      {net.signal}%
                    </td>
                    <td className="px-3 py-2.5 font-mono text-zinc-500">
                      {net.freq} · ch {net.channel}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-zinc-500">
                      <span className="inline-flex items-center gap-1">
                        {net.security && net.security !== "--" && (
                          <Lock className="h-3 w-3" />
                        )}
                        {net.security || "Open"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {selectedSsid === net.ssid ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleConnect(net.ssid);
                          }}
                          className="inline-flex items-center gap-1.5"
                        >
                          <Input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Wi-Fi password"
                            className="w-36"
                          />
                          <Button type="submit" size="sm" variant="default" disabled={busy}>
                            Join
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setSelectedSsid(null);
                              setPassword("");
                            }}
                          >
                            Cancel
                          </Button>
                        </form>
                      ) : (
                        <Button
                          size="sm"
                          disabled={busy || net.inUse}
                          onClick={() => {
                            if (!net.security || net.security === "--") {
                              void handleConnect(net.ssid);
                            } else {
                              setSelectedSsid(net.ssid);
                              setPassword("");
                            }
                          }}
                        >
                          {net.inUse ? "Active" : "Connect"}
                        </Button>
                      )}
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
          totalItems={networks.length}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
