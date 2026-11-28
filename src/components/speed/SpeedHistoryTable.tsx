"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import type { SpeedTestResult } from "@/types/network";

interface SpeedHistoryTableProps {
  history: SpeedTestResult[];
  onClear: () => void;
}

export function SpeedHistoryTable({
  history,
  onClear,
}: SpeedHistoryTableProps) {
  if (history.length === 0) return null;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Past Speed Tests</CardTitle>
        <Button size="sm" onClick={onClear}>
          <Trash2 className="h-3.5 w-3.5" />
          Clear
        </Button>
      </CardHeader>
      <div className="overflow-x-auto border-t border-zinc-200 dark:border-zinc-800">
        <table className="w-full border-collapse text-left font-mono text-xs">
          <thead className="bg-zinc-50 text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
            <tr className="border-b border-zinc-200 dark:border-zinc-800">
              <th className="px-3 py-2 font-sans font-medium">Tested</th>
              <th className="px-3 py-2 font-sans font-medium">Download</th>
              <th className="px-3 py-2 font-sans font-medium">Upload</th>
              <th className="px-3 py-2 font-sans font-medium">Ping / Jitter</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {history.map((row) => (
              <tr key={row.testedAtMs}>
                <td className="px-3 py-2 text-zinc-500">
                  {formatDateTime(row.testedAtMs)}
                </td>
                <td className="px-3 py-2 font-semibold text-emerald-600 dark:text-emerald-400">
                  {row.downloadMbps.toFixed(2)} Mbps
                </td>
                <td className="px-3 py-2 font-semibold text-violet-600 dark:text-violet-400">
                  {row.uploadMbps.toFixed(2)} Mbps
                </td>
                <td className="px-3 py-2 text-zinc-500">
                  {row.avgPingMs.toFixed(1)} ms / {row.jitterMs.toFixed(1)} ms
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
