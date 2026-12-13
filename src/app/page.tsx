import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PenSquare,
  CalendarClock,
  Link2,
  Activity,
} from "lucide-react";
import { PlatformBadge, PostStatusBadge } from "@/components/Badges";
import { RunSchedulerButton } from "@/components/RunSchedulerButton";
import { PLATFORMS } from "@/db/schema";
import { formatWibDateTime } from "@/lib/format";
import { getDashboardSummary } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const summary = await getDashboardSummary();

  const stats = [
    {
      label: "Menunggu Approval",
      value: summary.counts.pending_approval,
      href: "/posts?status=pending_approval",
      icon: Clock,
      color: "text-amber-600 bg-amber-50",
    },
    {
      label: "Terjadwal",
      value: summary.counts.scheduled,
      href: "/posts?status=scheduled",
      icon: CalendarClock,
      color: "text-indigo-600 bg-indigo-50",
    },
    {
      label: "Berhasil Tayang",
      value: summary.counts.published,
      href: "/posts?status=published",
      icon: CheckCircle2,
      color: "text-emerald-600 bg-emerald-50",
    },
    {
      label: "Gagal / Sebagian",
      value: summary.counts.failed + summary.counts.partial_failed,
      href: "/posts?status=failed",
      icon: AlertTriangle,
      color: "text-rose-600 bg-rose-50",
    },
  ];

  const connectedByPlatform = new Map(summary.accounts.map((a) => [a.platform, a]));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard Marketing RekanCPNS
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Kelola antrean approval, jadwal tayang, dan status auto-posting lintas platform.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <RunSchedulerButton />
          <Link
            href="/posts/new"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 transition-colors"
          >
            <PenSquare className="h-4 w-4" />
            Buat Post Baru
          </Link>
        </div>
      </div>

      {/* Mode banner */}
      {summary.dryRunMode && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <span className="font-semibold">Dry-Run Mode Aktif:</span> Semua proses publish
            disimulasikan tanpa mengirim ke API live. Ubah{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">DRY_RUN_MODE=false</code>{" "}
            di <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">.env</code> saat akun
            resmi sudah siap.
          </div>
          {summary.accounts.length === 0 && (
            <Link
              href="/accounts"
              className="shrink-0 font-medium text-amber-900 underline underline-offset-2"
            >
              Setup Akun Demo →
            </Link>
          )}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link
              key={stat.label}
              href={stat.href}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-slate-300 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{stat.label}</span>
                <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${stat.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 text-2xl font-bold text-slate-900">{stat.value}</div>
            </Link>
          );
        })}
      </div>

      {/* Platform Connection Status & Worker Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <Link2 className="h-4 w-4 text-slate-500" />
              Status Koneksi 4 Platform
            </h2>
            <Link href="/accounts" className="text-xs font-medium text-indigo-600 hover:underline">
              Kelola Akun →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PLATFORMS.map((platform) => {
              const acc = connectedByPlatform.get(platform);
              const expiringSoon =
                acc?.daysUntilExpiry !== null &&
                acc?.daysUntilExpiry !== undefined &&
                acc.daysUntilExpiry <= 7;

              return (
                <div
                  key={platform}
                  className="rounded-lg border border-slate-200 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <PlatformBadge platform={platform} />
                      {acc?.isDemoAccount && (
                        <span className="text-[10px] font-medium uppercase tracking-wide rounded bg-amber-100 text-amber-800 px-1.5 py-0.5">
                          Demo
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-medium text-slate-800 mt-1.5 truncate">
                      {acc ? `${acc.accountName} (${acc.handle})` : "Belum terhubung"}
                    </div>
                    {acc && expiringSoon && (
                      <div className="text-xs text-amber-700 mt-0.5">
                        Token expired dalam {acc.daysUntilExpiry} hari
                      </div>
                    )}
                  </div>
                  <span
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                      acc?.status === "active"
                        ? "bg-emerald-500"
                        : acc?.status === "expired"
                          ? "bg-amber-500"
                          : "bg-slate-300"
                    }`}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Worker Heartbeat */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <Activity className="h-4 w-4 text-slate-500" />
              Status Scheduler Worker
            </h2>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-medium text-slate-800">
                  {summary.worker ? summary.worker.status : "Belum pernah polling"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Terakhir Cek</span>
                <span className="font-medium text-slate-800 text-right">
                  {summary.worker ? formatWibDateTime(summary.worker.lastPollAt) : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Storage Media</span>
                <span className="font-medium uppercase text-xs rounded bg-slate-100 px-2 py-0.5">
                  {summary.storageDriver}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
            Jalankan worker lokal/VPS dengan{" "}
            <code className="font-mono text-slate-900">pnpm worker</code> untuk auto-posting
            otomatis sesuai jadwal.
          </div>
        </div>
      </div>

      {/* Pending Approvals & Upcoming Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-900">Menunggu Approval</h2>
            <Link
              href="/posts?status=pending_approval"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Lihat semua →
            </Link>
          </div>
          {summary.pendingApprovals.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Tidak ada post yang menunggu approval saat ini.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.pendingApprovals.map((post) => (
                <Link
                  key={post.id}
                  href={`/posts/${post.id}`}
                  className="py-3 flex items-start justify-between gap-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-slate-900 truncate">{post.title}</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Rencana tayang: {formatWibDateTime(post.scheduledAt)}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {post.targets.map((t) => (
                        <PlatformBadge key={t.id} platform={t.platform} compact />
                      ))}
                    </div>
                  </div>
                  <PostStatusBadge status={post.status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-slate-900">Jadwal Tayang Terdekat</h2>
            <Link href="/calendar" className="text-xs font-medium text-indigo-600 hover:underline">
              Buka Kalender →
            </Link>
          </div>
          {summary.upcoming.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Belum ada post yang terjadwal.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.upcoming.map((post) => (
                <Link
                  key={post.id}
                  href={`/posts/${post.id}`}
                  className="py-3 flex items-start justify-between gap-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-slate-900 truncate">{post.title}</div>
                    <div className="text-xs text-indigo-700 font-medium mt-1">
                      {formatWibDateTime(post.scheduledAt)}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {post.targets.map((t) => (
                        <PlatformBadge key={t.id} platform={t.platform} compact />
                      ))}
                    </div>
                  </div>
                  <PostStatusBadge status={post.status} />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Logs */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-900">Aktivitas Terakhir</h2>
          <Link href="/logs" className="text-xs font-medium text-indigo-600 hover:underline">
            Semua Logs →
          </Link>
        </div>
        {summary.recentLogs.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">Belum ada aktivitas tercatat.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-sm">
            {summary.recentLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <span
                    className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase mr-2 ${
                      log.level === "error"
                        ? "bg-rose-100 text-rose-700"
                        : log.level === "warn"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {log.platform}
                  </span>
                  <span className="text-slate-800">{log.message}</span>
                </div>
                <span className="text-xs text-slate-400 whitespace-nowrap">
                  {formatWibDateTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
