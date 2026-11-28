"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ActiveWifiInterface, WifiNetwork } from "@/types/network";

export function bandLabel(freq: string): string {
  const mhz = Number.parseInt(freq, 10);
  if (Number.isNaN(mhz)) return freq;
  if (mhz >= 5900) return "6 GHz";
  if (mhz >= 5000) return "5 GHz";
  return "2.4 GHz";
}

interface ActiveWifiCardProps {
  iface: ActiveWifiInterface;
  connectedNet?: WifiNetwork;
  busy: boolean;
  onDisconnect: () => void;
}

export function ActiveWifiCard({
  iface,
  connectedNet,
  busy,
  onDisconnect,
}: ActiveWifiCardProps) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <CardTitle>Active Interface ({iface.device})</CardTitle>
          {connectedNet && (
            <Badge variant="info">{bandLabel(connectedNet.freq)}</Badge>
          )}
        </div>
        {iface.connectionName && (
          <Button size="sm" onClick={onDisconnect} disabled={busy}>
            Disconnect
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <p className="text-zinc-500">Network</p>
          <p className="font-mono font-medium">
            {iface.connectionName ?? "Not connected"}
          </p>
        </div>
        <div>
          <p className="text-zinc-500">Link Rate / Signal</p>
          <p className="font-mono">
            {connectedNet
              ? `${connectedNet.rate} · ${connectedNet.signal}%`
              : "—"}
          </p>
        </div>
        <div>
          <p className="text-zinc-500">IPv4 Address</p>
          <p className="font-mono">{iface.ipv4Address ?? "—"}</p>
        </div>
        <div>
          <p className="text-zinc-500">Gateway</p>
          <p className="font-mono">{iface.gateway ?? "—"}</p>
        </div>
        <div className="col-span-2">
          <p className="text-zinc-500">Active DNS</p>
          <p className="font-mono">
            {iface.dnsServers.length > 0 ? iface.dnsServers.join(", ") : "—"}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
