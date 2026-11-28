import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "System Network Monitor",
  description: "Real-time Linux socket and process network monitor built with Next.js and Tauri",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
