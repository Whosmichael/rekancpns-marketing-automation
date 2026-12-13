"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";
import { PlatformBadge, PostStatusBadge, TargetStatusBadge } from "@/components/Badges";
import { PLATFORMS, type Platform } from "@/db/schema";
import { formatWibDateTime } from "@/lib/format";
import type { PostWithRelations } from "@/lib/queries";

const STATUS_TABS = [
  { id: "all", label: "Semua" },
  { id: "pending_approval", label: "Menunggu Approval" },
  { id: "scheduled", label: "Terjadwal" },
  { id: "draft", label: "Draft" },
  { id: "published", label: "Published" },
  { id: "failed_group", label: "Gagal / Sebagian" },
];

export function PostsQueueClient({
  initialPosts,
  initialStatus = "all",
}: {
  initialPosts: PostWithRelations[];
  initialStatus?: string;
}) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState(
    initialStatus === "failed" || initialStatus === "partial_failed"
      ? "failed_group"
      : initialStatus
  );
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return initialPosts.filter((p) => {
      if (statusFilter === "failed_group") {
        if (p.status !== "failed" && p.status !== "partial_failed") return false;
      } else if (statusFilter !== "all" && p.status !== statusFilter) {
        return false;
      }
      if (platformFilter !== "all") {
        if (!p.targets.some((t) => t.platform === platformFilter)) return false;
      }
      return true;
    });
  }, [initialPosts, statusFilter, platformFilter]);

  async function callAction(postId: string, path: string, method = "POST", body?: unknown) {
    setBusyId(postId);
    setErrorMsg(null);
    try {
      const res = await fetch(path, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Aksi gagal");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === tab.id
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="all">Semua Platform</option>
          {PLATFORMS.map((p: Platform) => (
            <option key={p} value={p}>
              {p.toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <p className="text-sm text-slate-500">Belum ada post yang cocok dengan filter ini.</p>
          <Link
            href="/posts/new"
            className="mt-4 inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            + Buat Post Baru
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((post) => {
            const isBusy = busyId === post.id;
            const hasFailedTarget = post.targets.some((t) => t.status === "failed");
            const firstMedia = post.media[0];

            return (
              <div
                key={post.id}
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row gap-4"
              >
                {/* Thumbnail */}
                <div className="h-24 w-24 shrink-0 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
                  {firstMedia ? (
                    firstMedia.kind === "video" ? (
                      <div className="flex flex-col items-center text-slate-500 text-[11px]">
                        <Film className="h-6 w-6 mb-1" />
                        Video
                      </div>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={firstMedia.publicUrl}
                        alt={post.title}
                        className="h-full w-full object-cover"
                      />
                    )
                  ) : (
                    <div className="flex flex-col items-center text-slate-400 text-[11px]">
                      <ImageIcon className="h-5 w-5 mb-1" />
                      Teks
                    </div>
                  )}
                </div>

                {/* Body */}
                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/posts/${post.id}`}
                      className="font-semibold text-slate-900 hover:text-indigo-600 truncate"
                    >
                      {post.title}
                    </Link>
                    <PostStatusBadge status={post.status} />
                    {post.media.length > 1 && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        Carousel {post.media.length} slide
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2 whitespace-pre-line">
                    {post.baseCaption || "(Tanpa base caption)"}
                  </p>

                  <div className="text-xs text-slate-500">
                    Jadwal tayang:{" "}
                    <span className="font-medium text-slate-800">
                      {formatWibDateTime(post.scheduledAt)}
                    </span>
                  </div>

                  {/* Per-platform statuses */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {post.targets.map((t) => (
                      <div
                        key={t.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1"
                      >
                        <PlatformBadge platform={t.platform} compact />
                        <TargetStatusBadge status={t.status} />
                        {t.remotePostUrl && (
                          <a
                            href={t.remotePostUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-600 hover:text-indigo-800"
                            title="Buka post"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-row lg:flex-col flex-wrap gap-2 lg:w-40 shrink-0 justify-end lg:justify-start">
                  {(post.status === "pending_approval" || post.status === "draft") && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => callAction(post.id, `/api/posts/${post.id}/approve`, "POST", {})}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                      Approve
                    </button>
                  )}

                  {post.status === "pending_approval" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        callAction(post.id, `/api/posts/${post.id}/reject`, "POST", {
                          reason: "Dikembalikan dari queue untuk revisi",
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Revisi ke Draft
                    </button>
                  )}

                  {post.status === "scheduled" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        callAction(post.id, `/api/posts/${post.id}/publish`, "POST", {
                          onlyFailed: false,
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Publish Kini
                    </button>
                  )}

                  {hasFailedTarget && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        callAction(post.id, `/api/posts/${post.id}/publish`, "POST", {
                          onlyFailed: true,
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry Gagal
                    </button>
                  )}

                  <div className="flex gap-1.5">
                    <Link
                      href={`/posts/${post.id}`}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Link>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        if (window.confirm(`Hapus post "${post.title}"?`)) {
                          callAction(post.id, `/api/posts/${post.id}`, "DELETE");
                        }
                      }}
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50"
                      title="Hapus post"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
