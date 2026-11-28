"use client";

import { useState } from "react";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const DNS_PRESETS = [
  { label: "Automatic (DHCP)", servers: [] as string[] },
  { label: "Cloudflare (1.1.1.1)", servers: ["1.1.1.1", "1.0.0.1"] },
  { label: "Google (8.8.8.8)", servers: ["8.8.8.8", "8.8.4.4"] },
  { label: "Quad9 (9.9.9.9)", servers: ["9.9.9.9", "149.112.112.112"] },
];

interface DnsConfigCardProps {
  connectionUuid: string | null;
  busy: boolean;
  onApplyDns: (servers: string[]) => void;
}

export function DnsConfigCard({
  connectionUuid,
  busy,
  onApplyDns,
}: DnsConfigCardProps) {
  const [customDns, setCustomDns] = useState("");
  const disabled = busy || !connectionUuid;

  return (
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
              disabled={disabled}
              onClick={() => onApplyDns(preset.servers)}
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
            if (list.length > 0) onApplyDns(list);
          }}
          className="flex gap-2"
        >
          <Input
            value={customDns}
            onChange={(e) => setCustomDns(e.target.value)}
            placeholder="Custom DNS (e.g. 1.1.1.1, 9.9.9.9)"
            className="flex-1"
          />
          <Button type="submit" disabled={disabled || !customDns.trim()}>
            Apply
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
