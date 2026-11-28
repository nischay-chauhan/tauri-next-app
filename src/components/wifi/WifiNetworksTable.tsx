"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { bandLabel } from "@/components/wifi/ActiveWifiCard";
import { usePagination } from "@/hooks/usePagination";
import type { WifiNetwork } from "@/types/network";

function signalMeta(signal: number): {
  label: string;
  variant: BadgeProps["variant"];
} {
  if (signal >= 75) return { label: "Excellent", variant: "success" };
  if (signal >= 50) return { label: "Good", variant: "info" };
  if (signal >= 30) return { label: "Fair", variant: "warning" };
  return { label: "Weak", variant: "neutral" };
}

interface WifiNetworksTableProps {
  networks: WifiNetwork[];
  inTauri: boolean;
  loading: boolean;
  busy: boolean;
  onConnect: (ssid: string, password?: string) => Promise<void>;
}

export function WifiNetworksTable({
  networks,
  inTauri,
  loading,
  busy,
  onConnect,
}: WifiNetworksTableProps) {
  const [selectedSsid, setSelectedSsid] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const { page, pageSize, totalItems, visibleItems, setPage, changePageSize } =
    usePagination(networks, 15);

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-zinc-50/95 text-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-400">
            <tr className="border-b border-zinc-200 dark:border-zinc-800">
              <th className="px-3 py-2.5 font-medium">SSID</th>
              <th className="px-3 py-2.5 font-medium">Signal</th>
              <th className="px-3 py-2.5 font-medium">Band / Rate</th>
              <th className="px-3 py-2.5 font-medium">Security</th>
              <th className="px-3 py-2.5 text-right font-medium">Action</th>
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
            ) : visibleItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-zinc-500">
                  {inTauri
                    ? "No Wi-Fi networks found. Click Scan Networks to refresh."
                    : "Waiting for Tauri runtime."}
                </td>
              </tr>
            ) : (
              visibleItems.map((net) => {
                const sig = signalMeta(net.signal);
                return (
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
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span>{net.signal}%</span>
                        <Badge variant={sig.variant}>{sig.label}</Badge>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-zinc-500">
                      {bandLabel(net.freq)} · ch {net.channel} · {net.rate}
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
                            void onConnect(net.ssid, password).then(() => {
                              setSelectedSsid(null);
                              setPassword("");
                            });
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
                              void onConnect(net.ssid);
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
