"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  LayoutDashboard,
  Link2,
  ListChecks,
  PenSquare,
  ScrollText,
  Send,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/posts/new", label: "Buat Post Baru", icon: PenSquare },
  { href: "/posts", label: "Queue & Approval", icon: ListChecks },
  { href: "/calendar", label: "Kalender Jadwal", icon: CalendarDays },
  { href: "/accounts", label: "Akun Sosial Media", icon: Link2 },
  { href: "/logs", label: "Publish Logs", icon: ScrollText },
];

export function AppShell({
  dryRunMode,
  children,
}: {
  dryRunMode: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside className="lg:w-64 lg:shrink-0 bg-slate-950 text-slate-100 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-800">
        <div className="px-5 py-5 flex items-center justify-between lg:block border-b border-slate-800/80">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-500 flex items-center justify-center text-white shadow-sm">
              <Send className="h-4 w-4" />
            </div>
            <div>
              <div className="font-semibold text-sm tracking-tight text-white">RekanCPNS</div>
              <div className="text-[11px] text-slate-400">Social Auto-Poster</div>
            </div>
          </Link>

          <div className="lg:mt-4">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                dryRunMode
                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                  : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  dryRunMode ? "bg-amber-400" : "bg-emerald-400"
                }`}
              />
              {dryRunMode ? "DRY-RUN MODE" : "LIVE API MODE"}
            </span>
          </div>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : item.href === "/posts"
                  ? pathname === "/posts"
                  : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-900 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden lg:block p-4 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
          <div className="font-medium text-slate-300">Direct Official API</div>
          <div>IG • Threads • X • TikTok</div>
          <div className="text-[11px] text-slate-500 pt-1">
            Worker: <code className="text-slate-300">pnpm worker</code>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">{children}</div>
      </main>
    </div>
  );
}
