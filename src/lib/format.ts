import type { Platform, PostStatus, TargetStatus } from "@/db/schema";

export function formatWibDateTime(iso: string | null | undefined): string {
  if (!iso) return "Belum dijadwalkan";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso)) + " WIB";
  } catch {
    return iso;
  }
}

export function toLocalDateTimeInputValue(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const POST_STATUS_LABELS: Record<
  PostStatus,
  { label: string; className: string }
> = {
  draft: {
    label: "Draft",
    className: "bg-slate-100 text-slate-700 border-slate-200",
  },
  pending_approval: {
    label: "Menunggu Approval",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  scheduled: {
    label: "Terjadwal",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  publishing: {
    label: "Publishing...",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  published: {
    label: "Published",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  partial_failed: {
    label: "Sebagian Gagal",
    className: "bg-orange-50 text-orange-800 border-orange-200",
  },
  failed: {
    label: "Gagal",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

export const TARGET_STATUS_LABELS: Record<
  TargetStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pending",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
  queued: {
    label: "Antre",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  publishing: {
    label: "Mengirim...",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  published: {
    label: "Terkirim",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  failed: {
    label: "Gagal",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  skipped: {
    label: "Dilewati",
    className: "bg-slate-100 text-slate-500 border-slate-200",
  },
};

export const PLATFORM_STYLES: Record<
  Platform,
  { label: string; badgeClass: string; dotClass: string }
> = {
  instagram: {
    label: "Instagram",
    badgeClass: "bg-pink-50 text-pink-700 border-pink-200",
    dotClass: "bg-pink-500",
  },
  threads: {
    label: "Threads",
    badgeClass: "bg-neutral-100 text-neutral-800 border-neutral-300",
    dotClass: "bg-neutral-800",
  },
  x: {
    label: "X (Twitter)",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    dotClass: "bg-sky-500",
  },
  tiktok: {
    label: "TikTok",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    dotClass: "bg-teal-500",
  },
};
