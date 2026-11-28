import { NetworkMonitor } from "@/components/NetworkMonitor";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col bg-white px-6 py-6 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <NetworkMonitor />
    </main>
  );
}
