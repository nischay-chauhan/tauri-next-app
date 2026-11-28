import { FeatureGrid } from "@/components/landing/FeatureGrid";
import { HeroSection } from "@/components/landing/HeroSection";
import { LiveOverviewGrid } from "@/components/landing/LiveOverviewGrid";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
      <HeroSection />
      <LiveOverviewGrid />
      <FeatureGrid />
    </main>
  );
}
