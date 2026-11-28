"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export type AnalyticsTab = "events" | "tree" | "active" | "history";
export type PresetFilter = "all" | "browsers" | "https";

interface FilterToolbarProps {
  activeTab: AnalyticsTab;
  eventsCount: number;
  socketsCount: number;
  preset: PresetFilter;
  query: string;
  hideListening: boolean;
  hideLoopback: boolean;
  onPresetChange: (preset: PresetFilter) => void;
  onQueryChange: (query: string) => void;
  onHideListeningChange: (checked: boolean) => void;
  onHideLoopbackChange: (checked: boolean) => void;
}

const PRESETS: Array<{ value: PresetFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "browsers", label: "Browsers" },
  { value: "https", label: "HTTPS" },
];

export function FilterToolbar({
  activeTab,
  eventsCount,
  socketsCount,
  preset,
  query,
  hideListening,
  hideLoopback,
  onPresetChange,
  onQueryChange,
  onHideListeningChange,
  onHideLoopbackChange,
}: FilterToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <TabsList>
          <TabsTrigger value="events">
            Website Log ({eventsCount})
          </TabsTrigger>
          <TabsTrigger value="tree">By App</TabsTrigger>
          <TabsTrigger value="active">
            Sockets ({socketsCount})
          </TabsTrigger>
          <TabsTrigger value="history">History (SQLite)</TabsTrigger>
        </TabsList>

        {activeTab !== "history" && (
          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            {PRESETS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => onPresetChange(item.value)}
                className={cn(
                  "cursor-pointer rounded-md px-2.5 py-1 font-medium transition-all duration-150",
                  preset === item.value
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-zinc-400" />
          <Input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search site, brave, chrome, IP..."
            className="w-60 pl-8"
          />
        </div>

        {activeTab === "active" && (
          <>
            <label className="flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={hideListening}
                onChange={(e) => onHideListeningChange(e.target.checked)}
              />
              Hide LISTEN
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={hideLoopback}
                onChange={(e) => onHideLoopbackChange(e.target.checked)}
              />
              Hide Loopback
            </label>
          </>
        )}
      </div>
    </div>
  );
}
