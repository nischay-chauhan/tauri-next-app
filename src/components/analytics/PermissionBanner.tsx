"use client";

import { useState } from "react";
import { Check, Copy, Info, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CaptureStatus } from "@/types/network";

interface PermissionBannerProps {
  inTauri: boolean;
  captureStatus: CaptureStatus;
  executablePath: string | null;
}

export function PermissionBanner({
  inTauri,
  captureStatus,
  executablePath,
}: PermissionBannerProps) {
  const [copied, setCopied] = useState(false);

  if (!inTauri) {
    return (
      <div className="animate-fade-slide flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
        <Info className="h-4 w-4 shrink-0" />
        <span>
          Running outside the Tauri desktop shell. Start with{" "}
          <code className="font-mono font-semibold">pnpm tauri:dev</code> to
          inspect live connections and visited websites.
        </span>
      </div>
    );
  }

  if (captureStatus !== "permission_required") {
    return null;
  }

  const bin = executablePath ?? "./src-tauri/target/debug/app";
  const command = `sudo setcap cap_net_raw=eip "${bin}"`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  return (
    <div className="animate-fade-slide flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/25 bg-sky-500/10 px-4 py-3 text-xs text-sky-900 dark:text-sky-100">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 font-medium">
          <Terminal className="h-3.5 w-3.5 shrink-0" />
          <span>
            Enable website domain inspection (TLS SNI + DNS) via{" "}
            <code className="font-mono">cap_net_raw</code>
          </span>
        </div>
        <span className="text-sky-800/80 dark:text-sky-200/80">
          Currently showing IP + reverse DNS. Grant packet capability once and restart the app:
        </span>
        <code className="mt-0.5 block rounded bg-black/10 px-2.5 py-1 font-mono text-[11px] dark:bg-black/40">
          {command}
        </code>
      </div>
      <Button onClick={() => void handleCopy()} size="sm">
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? "Copied" : "Copy Command"}
      </Button>
    </div>
  );
}
