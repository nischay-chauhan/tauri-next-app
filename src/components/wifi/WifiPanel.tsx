"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ActiveWifiCard } from "@/components/wifi/ActiveWifiCard";
import { DnsConfigCard } from "@/components/wifi/DnsConfigCard";
import { SavedProfilesCard } from "@/components/wifi/SavedProfilesCard";
import { WifiNetworksTable } from "@/components/wifi/WifiNetworksTable";
import { useIsTauriRuntime } from "@/hooks/useIsTauriRuntime";
import {
  connectWifi,
  disconnectWifi,
  forgetWifiProfile,
  getWifiStatus,
  setWifiDns,
  setWifiRadio,
} from "@/lib/tauri";
import type { WifiStatus } from "@/types/network";

export function WifiPanel() {
  const inTauri = useIsTauriRuntime();
  const [status, setStatus] = useState<WifiStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatus = useCallback(
    async (rescan = false) => {
      if (!inTauri) return;
      setLoading(true);
      setError(null);
      try {
        setStatus(await getWifiStatus(rescan));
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

  async function runAction(action: () => Promise<string | void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const msg = await action();
      if (msg) setNotice(msg);
      await loadStatus(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const active = status?.activeInterface;
  const connectedNet = status?.networks.find((n) => n.inUse);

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
            Manage NetworkManager Wi-Fi radio, switch DNS resolvers, inspect link band/rate, and forget saved profiles.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() =>
              status && void runAction(() => setWifiRadio(!status.radioEnabled))
            }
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
          Wi-Fi configuration requires the Tauri Linux desktop runtime (
          <code className="font-mono font-semibold">pnpm tauri:dev</code>).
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
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      ) : (
        active && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ActiveWifiCard
              iface={active}
              connectedNet={connectedNet}
              busy={busy}
              onDisconnect={() =>
                void runAction(() => disconnectWifi(active.device))
              }
            />
            <DnsConfigCard
              connectionUuid={active.connectionUuid}
              busy={busy}
              onApplyDns={(servers) => {
                if (!active.connectionUuid) return;
                const uuid = active.connectionUuid;
                void runAction(async () => {
                  await setWifiDns(uuid, servers);
                  return servers.length === 0
                    ? "Restored automatic DHCP DNS."
                    : `Updated DNS to ${servers.join(", ")}`;
                });
              }}
            />
          </div>
        )
      )}

      <WifiNetworksTable
        networks={status?.networks ?? []}
        inTauri={inTauri}
        loading={loading}
        busy={busy}
        onConnect={(ssid, pw) =>
          runAction(async () => {
            const msg = await connectWifi(ssid, pw || undefined);
            return msg || `Connected to ${ssid}`;
          })
        }
      />

      {status && (
        <SavedProfilesCard
          profiles={status.savedProfiles}
          busy={busy}
          onForget={(uuid, name) =>
            void runAction(async () => {
              await forgetWifiProfile(uuid);
              return `Removed saved profile "${name}".`;
            })
          }
        />
      )}
    </div>
  );
}
