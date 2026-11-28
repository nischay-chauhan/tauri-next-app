"use client";

import { Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SavedWifiProfile } from "@/types/network";

interface SavedProfilesCardProps {
  profiles: SavedWifiProfile[];
  busy: boolean;
  onForget: (uuid: string, name: string) => void;
}

export function SavedProfilesCard({
  profiles,
  busy,
  onForget,
}: SavedProfilesCardProps) {
  if (profiles.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Saved Wi-Fi Profiles ({profiles.length})</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {profiles.map((profile) => (
          <div
            key={profile.uuid}
            className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
          >
            <span className="font-mono font-medium">{profile.name}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => onForget(profile.uuid, profile.name)}
              title={`Forget ${profile.name}`}
              className="cursor-pointer text-zinc-400 transition-colors hover:text-red-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
