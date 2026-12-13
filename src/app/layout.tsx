import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { getEnv } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: "RekanCPNS Social Auto-Poster",
  description:
    "Dashboard auto-posting & penjadwalan konten RekanCPNS ke Instagram, Threads, X (Twitter), dan TikTok via Direct Official API.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const env = getEnv();
  return (
    <html lang="id">
      <body className="antialiased">
        <AppShell dryRunMode={env.dryRunMode}>{children}</AppShell>
      </body>
    </html>
  );
}
