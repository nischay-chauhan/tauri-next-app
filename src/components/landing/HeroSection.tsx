"use client";

import Link from "next/link";
import { ArrowRight, LineChart, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function HeroSection() {
  return (
    <section className="animate-fade-slide flex flex-col gap-5 rounded-2xl border border-zinc-200 bg-gradient-to-b from-zinc-50 to-white p-8 dark:border-zinc-800 dark:from-zinc-900/70 dark:to-zinc-950">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="info">
          <ShieldCheck className="h-3.5 w-3.5" />
          Local-First Linux Telemetry
        </Badge>
        <Badge variant="neutral">Rust + Tauri v2 + Next.js</Badge>
      </div>

      <div className="max-w-2xl space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Every website and network call on your laptop, attributed in real time.
        </h1>
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          Inspect live outbound connections from Brave, Chrome, and background
          processes. Combines Linux <code className="font-mono">/proc</code>{" "}
          socket attribution with wire-level TLS SNI, DNS, and HTTP host
          inspection—without proxies or MITM certificates.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Link href="/analytics/">
          <Button variant="default" size="lg">
            <LineChart className="h-4 w-4" />
            Open Live Analytics
            <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </section>
  );
}
