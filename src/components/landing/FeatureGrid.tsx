import { Eye, Layers, Lock } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const FEATURES = [
  {
    title: "Exact Process Attribution",
    description:
      "Correlates /proc/net/{tcp,tcp6,udp,udp6} socket inodes with /proc/<pid>/fd and /proc/<pid>/exe to identify Brave, Chrome, and CLI binaries.",
    icon: Layers,
  },
  {
    title: "TLS SNI & DNS Inspection",
    description:
      "Extracts hostnames from outgoing TLS ClientHello SNI, HTTP Host headers, and DNS A/AAAA replies with zero MITM certificate installation.",
    icon: Eye,
  },
  {
    title: "Non-Blocking Rust Core",
    description:
      "Runs packet capture and reverse-DNS lookups on isolated background threads and streams live snapshots over Tauri events every 500ms.",
    icon: Lock,
  },
];

export function FeatureGrid() {
  return (
    <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {FEATURES.map(({ title, description, icon: Icon }) => (
        <Card key={title} className="animate-fade-slide">
          <CardHeader>
            <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              <Icon className="h-4 w-4" />
            </div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent />
        </Card>
      ))}
    </section>
  );
}
