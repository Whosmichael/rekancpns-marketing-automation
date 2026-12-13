"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { PlatformBadge, PostStatusBadge, TargetStatusBadge } from "@/components/Badges";
import { PLATFORMS, type Platform } from "@/db/schema";
import { formatFileSize, formatWibDateTime, toLocalDateTimeInputValue } from "@/lib/format";
import { PLATFORM_META, type PlatformOptions } from "@/lib/publishers/types";
import { validateTargetForPlatform } from "@/lib/publishers/validation";
import type { PostWithRelations, SafeSocialAccount } from "@/lib/queries";

interface UploadedMedia {
  kind: "image" | "video";
  filename: string;
  mimeType: string;
  sizeBytes: number;
  storageDriver: "local" | "s3";
  storageKey: string;
  publicUrl: string;
  altText: string;
}

interface TargetConfigState {
  enabled: boolean;
  socialAccountId: string | null;
  customCaption: string;
  threadItems: string[];
  platformOptions: PlatformOptions;
}

function buildInitialTargets(
  initialPost: PostWithRelations | null | undefined,
  accounts: SafeSocialAccount[]
): Record<Platform, TargetConfigState> {
  const result = {} as Record<Platform, TargetConfigState>;
  for (const platform of PLATFORMS) {
    const existing = initialPost?.targets.find((t) => t.platform === platform);
    const defaultAcc = accounts.find((a) => a.platform === platform && a.status === "active");
    result[platform] = {
      enabled: initialPost ? Boolean(existing) : true,
      socialAccountId: existing?.socialAccountId ?? defaultAcc?.id ?? null,
      customCaption: existing?.customCaption ?? "",
      threadItems: existing?.threadItems ?? [],
      platformOptions: (existing?.platformOptions as PlatformOptions) || {
        instagramFormat: "feed",
        instagramShareToFeed: true,
        tiktokPrivacyLevel: "SELF_ONLY",
        tiktokPostMode: "DIRECT_POST",
      },
    };
  }
  return result;
}

export function PostComposer({
  accounts,
  dryRunMode,
  initialPost,
}: {
  accounts: SafeSocialAccount[];
  dryRunMode: boolean;
  initialPost?: PostWithRelations | null;
}) {
  const router = useRouter();
  const isEditing = Boolean(initialPost);

  const [title, setTitle] = useState(initialPost?.title ?? "");
  const [baseCaption, setBaseCaption] = useState(initialPost?.baseCaption ?? "");
  const [notes, setNotes] = useState(initialPost?.notes ?? "");
  const [scheduledLocal, setScheduledLocal] = useState(
    toLocalDateTimeInputValue(initialPost?.scheduledAt)
  );
  const [media, setMedia] = useState<UploadedMedia[]>(initialPost?.media ?? []);
  const [targets, setTargets] = useState<Record<Platform, TargetConfigState>>(() =>
    buildInitialTargets(initialPost, accounts)
  );
  const [activeTab, setActiveTab] = useState<Platform>("instagram");

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [retryingTargetId, setRetryingTargetId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const enabledPlatforms = useMemo(
    () => PLATFORMS.filter((p) => targets[p].enabled),
    [targets]
  );

  // Live pre-flight validation across enabled platforms
  const validationIssues = useMemo(() => {
    return enabledPlatforms.flatMap((platform) => {
      const cfg = targets[platform];
      const hasAcc = accounts.some((a) => a.platform === platform && a.status === "active");
      const caption = cfg.customCaption.trim() ? cfg.customCaption : baseCaption;
      return validateTargetForPlatform({
        platform,
        caption,
        threadItems: cfg.threadItems,
        media,
        options: cfg.platformOptions,
        dryRun: dryRunMode,
        hasConnectedAccount: hasAcc,
      });
    });
  }, [enabledPlatforms, targets, accounts, baseCaption, media, dryRunMode]);

  const blockingErrors = validationIssues.filter((i) => i.level === "error");
  const warnings = validationIssues.filter((i) => i.level === "warning");

  async function handleFileUpload(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      Array.from(fileList).forEach((file) => formData.append("files", file));
      const res = await fetch("/api/media/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload gagal");
      setMedia((prev) => [...prev, ...(data.files as UploadedMedia[])]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload gagal");
    } finally {
      setUploading(false);
    }
  }

  function moveMedia(index: number, direction: -1 | 1) {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= media.length) return;
    const copy = [...media];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    setMedia(copy);
  }

  function removeMedia(index: number) {
    setMedia((prev) => prev.filter((_, i) => i !== index));
  }

  function updateTarget(platform: Platform, patch: Partial<TargetConfigState>) {
    setTargets((prev) => ({
      ...prev,
      [platform]: { ...prev[platform], ...patch },
    }));
  }

  function updateTargetOption(platform: Platform, patch: Partial<PlatformOptions>) {
    setTargets((prev) => ({
      ...prev,
      [platform]: {
        ...prev[platform],
        platformOptions: { ...prev[platform].platformOptions, ...patch },
      },
    }));
  }

  async function handleSubmit(action: "draft" | "pending_approval" | "schedule" | "publish_now") {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!title.trim()) {
      setErrorMsg("Judul internal post wajib diisi.");
      return;
    }
    if (enabledPlatforms.length === 0) {
      setErrorMsg("Pilih minimal 1 platform target.");
      return;
    }
    if ((action === "schedule" || action === "publish_now") && blockingErrors.length > 0) {
      setErrorMsg(
        "Masih ada error validasi platform. Perbaiki dulu sebelum menjadwalkan atau mempublish."
      );
      return;
    }

    setSubmitting(action);
    try {
      const scheduledIso = scheduledLocal ? new Date(scheduledLocal).toISOString() : null;
      const targetPayload = enabledPlatforms.map((platform) => {
        const cfg = targets[platform];
        return {
          platform,
          socialAccountId: cfg.socialAccountId,
          customCaption: cfg.customCaption.trim() ? cfg.customCaption : null,
          threadItems: cfg.threadItems.filter((item) => item.trim().length > 0),
          platformOptions: cfg.platformOptions,
        };
      });

      if (isEditing && initialPost) {
        const nextStatus =
          action === "draft"
            ? "draft"
            : action === "pending_approval"
              ? "pending_approval"
              : "scheduled";

        const patchRes = await fetch(`/api/posts/${initialPost.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            baseCaption,
            notes,
            scheduledAt: scheduledIso,
            status: nextStatus,
            media,
            targets: targetPayload,
          }),
        });
        const patchData = await patchRes.json();
        if (!patchRes.ok) throw new Error(patchData.error || "Gagal menyimpan perubahan");

        if (action === "publish_now") {
          const pubRes = await fetch(`/api/posts/${initialPost.id}/publish`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ onlyFailed: false }),
          });
          const pubData = await pubRes.json();
          if (!pubRes.ok) throw new Error(pubData.error || "Gagal publish");
          setSuccessMsg("Post berhasil diproses untuk publish!");
        } else {
          setSuccessMsg("Perubahan post berhasil disimpan.");
        }
        router.refresh();
      } else {
        const res = await fetch("/api/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            baseCaption,
            notes,
            scheduledAt: scheduledIso,
            action,
            media,
            targets: targetPayload,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal membuat post");
        router.push(`/posts/${data.post.id}`);
        router.refresh();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setSubmitting(null);
    }
  }

  async function handleRetrySingleTarget(targetId: string) {
    if (!initialPost) return;
    setRetryingTargetId(targetId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/posts/${initialPost.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Retry gagal");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Retry gagal");
    } finally {
      setRetryingTargetId(null);
    }
  }

  const activeMeta = PLATFORM_META[activeTab];
  const activeCfg = targets[activeTab];
  const effectiveCaption = activeCfg.customCaption.trim()
    ? activeCfg.customCaption
    : baseCaption;
  const maxChars =
    activeTab === "x" && activeCfg.platformOptions.xAllowLongPost
      ? 4000
      : activeMeta.captionMaxLength;

  return (
    <div className="space-y-6">
      {/* Existing post delivery status bar */}
      {initialPost && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <PostStatusBadge status={initialPost.status} />
              <span className="text-xs text-slate-500">
                Jadwal: {formatWibDateTime(initialPost.scheduledAt)}
              </span>
            </div>
            <span className="text-xs text-slate-400 font-mono">ID: {initialPost.id.slice(0, 8)}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {initialPost.targets.map((t) => (
              <div
                key={t.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <PlatformBadge platform={t.platform} compact />
                  <TargetStatusBadge status={t.status} />
                </div>
                {t.remotePostUrl && (
                  <a
                    href={t.remotePostUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                  >
                    Lihat Post <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {t.errorMessage && (
                  <p className="text-xs text-rose-600 break-words">{t.errorMessage}</p>
                )}
                {t.status === "failed" && (
                  <button
                    type="button"
                    disabled={retryingTargetId === t.id}
                    onClick={() => handleRetrySingleTarget(t.id)}
                    className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {retryingTargetId === t.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    Retry {PLATFORM_META[t.platform].shortLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 columns: Content, Media & Platform customization */}
        <div className="lg:col-span-2 space-y-6">
          {/* Basic Content */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <h2 className="font-semibold text-slate-900">1. Detail Konten Utama</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Judul Internal (untuk identifikasi di queue & kalender)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Carousel Latihan Soal TIU Silogisme #12"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Base Caption (otomatis dipakai semua platform kecuali di-override)
                </label>
                <span className="text-xs text-slate-400">{baseCaption.length} karakter</span>
              </div>
              <textarea
                rows={5}
                value={baseCaption}
                onChange={(e) => setBaseCaption(e.target.value)}
                placeholder="Tulis caption utama di sini..."
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Catatan Internal / Reviewer (opsional, tidak ikut diposting)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: Tayangkan jam 19.00 WIB bareng promo tryout weekend"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Media Upload */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-slate-900">2. Media (Gambar / Carousel / Video)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload 1 gambar, multi-gambar (carousel), atau 1 video MP4/MOV (maks. 100MB).
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800">
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploading ? "Mengupload..." : "Upload File"}
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    handleFileUpload(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            {media.length === 0 ? (
              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 py-10 px-4 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/20 transition-colors">
                <ImagePlus className="h-8 w-8 text-slate-400" />
                <span className="mt-2 text-sm font-medium text-slate-700">
                  Klik untuk pilih gambar atau video
                </span>
                <span className="text-xs text-slate-400 mt-1">
                  PNG, JPG, WEBP, MP4, MOV — urutan slide bisa diatur setelah upload
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    handleFileUpload(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {media.map((item, idx) => (
                  <div
                    key={`${item.storageKey}-${idx}`}
                    className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 flex flex-col"
                  >
                    <div className="relative aspect-square bg-slate-900/5 flex items-center justify-center overflow-hidden">
                      {item.kind === "video" ? (
                        <video
                          src={item.publicUrl}
                          className="h-full w-full object-cover"
                          muted
                          controls
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.publicUrl}
                          alt={item.filename}
                          className="h-full w-full object-cover"
                        />
                      )}
                      <span className="absolute top-2 left-2 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        #{idx + 1} {item.kind.toUpperCase()}
                      </span>
                    </div>
                    <div className="p-2 flex items-center justify-between gap-1 bg-white border-t border-slate-200">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-slate-700 truncate">
                          {item.filename}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatFileSize(item.sizeBytes)}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveMedia(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                          title="Geser kiri"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveMedia(idx, 1)}
                          disabled={idx === media.length - 1}
                          className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                          title="Geser kanan"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeMedia(idx)}
                          className="p-1 text-rose-500 hover:text-rose-700"
                          title="Hapus media"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Per-Platform Target Customization */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <h2 className="font-semibold text-slate-900">3. Target Platform & Kustomisasi</h2>

            {/* Platform toggles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {PLATFORMS.map((platform) => {
                const enabled = targets[platform].enabled;
                const meta = PLATFORM_META[platform];
                return (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => {
                      updateTarget(platform, { enabled: !enabled });
                      if (!enabled) setActiveTab(platform);
                    }}
                    className={`rounded-lg border px-3 py-2.5 text-left transition-all ${
                      enabled
                        ? "border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/30"
                        : "border-slate-200 bg-white text-slate-400 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">{meta.label}</span>
                      <span
                        className={`h-4 w-4 rounded border flex items-center justify-center text-[10px] ${
                          enabled
                            ? "bg-indigo-600 border-indigo-600 text-white"
                            : "border-slate-300"
                        }`}
                      >
                        {enabled ? "✓" : ""}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Maks {meta.captionMaxLength} char
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Platform settings tabs */}
            <div className="border-b border-slate-200 flex gap-1 overflow-x-auto pt-1">
              {PLATFORMS.map((platform) => (
                <button
                  key={platform}
                  type="button"
                  onClick={() => setActiveTab(platform)}
                  className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    activeTab === platform
                      ? "border-indigo-600 text-indigo-700"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {PLATFORM_META[platform].label}
                  {!targets[platform].enabled && " (Nonaktif)"}
                </button>
              ))}
            </div>

            {/* Active Platform Form */}
            <div className="space-y-4 pt-1">
              {!activeCfg.enabled ? (
                <p className="text-xs text-slate-500 py-3">
                  Platform {activeMeta.label} sedang dinonaktifkan untuk post ini. Klik kartu di atas
                  untuk mengaktifkannya.
                </p>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-slate-700">
                        Custom Caption Khusus {activeMeta.label} (kosongkan = pakai Base Caption)
                      </label>
                      <span
                        className={`text-xs font-medium ${
                          effectiveCaption.length > maxChars ? "text-rose-600" : "text-slate-500"
                        }`}
                      >
                        {effectiveCaption.length} / {maxChars}
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      value={activeCfg.customCaption}
                      onChange={(e) =>
                        updateTarget(activeTab, { customCaption: e.target.value })
                      }
                      placeholder={`Opsional: tulis versi caption khusus untuk ${activeMeta.label}...`}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {/* Thread Editor for X and Threads */}
                  {activeMeta.supportsThreads && (
                    <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-semibold text-slate-800">
                            Thread Berantai ({activeMeta.label})
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Tambahkan balasan lanjutan yang akan diposting otomatis secara berurutan.
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateTarget(activeTab, {
                              threadItems: [...activeCfg.threadItems, ""],
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3.5 w-3.5" /> Tambah Balasan
                        </button>
                      </div>

                      {activeCfg.threadItems.map((item, idx) => (
                        <div key={idx} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>Balasan #{idx + 2}</span>
                            <div className="flex items-center gap-2">
                              <span
                                className={
                                  item.length > maxChars ? "text-rose-600 font-medium" : ""
                                }
                              >
                                {item.length}/{maxChars}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateTarget(activeTab, {
                                    threadItems: activeCfg.threadItems.filter((_, i) => i !== idx),
                                  })
                                }
                                className="text-rose-600 hover:underline"
                              >
                                Hapus
                              </button>
                            </div>
                          </div>
                          <textarea
                            rows={2}
                            value={item}
                            onChange={(e) => {
                              const copy = [...activeCfg.threadItems];
                              copy[idx] = e.target.value;
                              updateTarget(activeTab, { threadItems: copy });
                            }}
                            placeholder={`Tulis lanjutan thread #${idx + 2}...`}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Platform-specific options */}
                  {activeTab === "instagram" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Format IG</label>
                        <select
                          value={activeCfg.platformOptions.instagramFormat || "feed"}
                          onChange={(e) =>
                            updateTargetOption("instagram", {
                              instagramFormat: e.target.value as "feed" | "reels",
                            })
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                        >
                          <option value="feed">Feed / Carousel</option>
                          <option value="reels">Reels (1 Video)</option>
                        </select>
                      </div>
                      <label className="flex items-center gap-2 pt-5 text-slate-700">
                        <input
                          type="checkbox"
                          checked={activeCfg.platformOptions.instagramShareToFeed !== false}
                          onChange={(e) =>
                            updateTargetOption("instagram", {
                              instagramShareToFeed: e.target.checked,
                            })
                          }
                        />
                        Tampilkan Reels di Profile Feed
                      </label>
                    </div>
                  )}

                  {activeTab === "x" && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                      <label className="flex items-center gap-2 text-slate-700">
                        <input
                          type="checkbox"
                          checked={Boolean(activeCfg.platformOptions.xAllowLongPost)}
                          onChange={(e) =>
                            updateTargetOption("x", { xAllowLongPost: e.target.checked })
                          }
                        />
                        Akun X Premium (izinkan post &gt; 280 karakter hingga 4.000 karakter)
                      </label>
                    </div>
                  )}

                  {activeTab === "tiktok" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Privacy Level
                        </label>
                        <select
                          value={activeCfg.platformOptions.tiktokPrivacyLevel || "SELF_ONLY"}
                          onChange={(e) =>
                            updateTargetOption("tiktok", {
                              tiktokPrivacyLevel: e.target.value as PlatformOptions["tiktokPrivacyLevel"],
                            })
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                        >
                          <option value="SELF_ONLY">Private (SELF_ONLY — aman sebelum audit)</option>
                          <option value="PUBLIC_TO_EVERYONE">Public (PUBLIC_TO_EVERYONE)</option>
                          <option value="FOLLOWER_OF_CREATOR">Followers Only</option>
                          <option value="MUTUAL_FOLLOW_FRIENDS">Friends Only</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Post Mode</label>
                        <select
                          value={activeCfg.platformOptions.tiktokPostMode || "DIRECT_POST"}
                          onChange={(e) =>
                            updateTargetOption("tiktok", {
                              tiktokPostMode: e.target.value as "DIRECT_POST" | "MEDIA_UPLOAD",
                            })
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                        >
                          <option value="DIRECT_POST">Direct Post (langsung tayang)</option>
                          <option value="MEDIA_UPLOAD">Inbox Draft (edit/kasih musik di app TikTok)</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1 text-slate-700">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(activeCfg.platformOptions.tiktokDisableComment)}
                            onChange={(e) =>
                              updateTargetOption("tiktok", {
                                tiktokDisableComment: e.target.checked,
                              })
                            }
                          />
                          Nonaktifkan Komentar
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(activeCfg.platformOptions.tiktokDisableDuet)}
                            onChange={(e) =>
                              updateTargetOption("tiktok", { tiktokDisableDuet: e.target.checked })
                            }
                          />
                          Nonaktifkan Duet
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(activeCfg.platformOptions.tiktokDisableStitch)}
                            onChange={(e) =>
                              updateTargetOption("tiktok", {
                                tiktokDisableStitch: e.target.checked,
                              })
                            }
                          />
                          Nonaktifkan Stitch
                        </label>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Schedule, Pre-flight Validator & Actions */}
        <div className="space-y-6">
          {/* Schedule & Actions */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
            <h2 className="font-semibold text-slate-900">4. Jadwal & Aksi</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Waktu Tayang (Waktu Lokal / WIB)
              </label>
              <input
                type="datetime-local"
                value={scheduledLocal}
                onChange={(e) => setScheduledLocal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => handleSubmit("pending_approval")}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-50"
              >
                {submitting === "pending_approval" && <Loader2 className="h-4 w-4 animate-spin" />}
                Ajukan Approval (Review Dulu)
              </button>

              <button
                type="button"
                disabled={submitting !== null || blockingErrors.length > 0}
                onClick={() => handleSubmit("schedule")}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting === "schedule" && <Loader2 className="h-4 w-4 animate-spin" />}
                Approve & Jadwalkan Otomatis
              </button>

              <button
                type="button"
                disabled={submitting !== null || blockingErrors.length > 0}
                onClick={() => handleSubmit("publish_now")}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting === "publish_now" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Publish Sekarang {dryRunMode ? "(Dry-Run)" : ""}
              </button>

              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => handleSubmit("draft")}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {submitting === "draft" && <Loader2 className="h-4 w-4 animate-spin" />}
                Simpan sebagai Draft
              </button>
            </div>
          </div>

          {/* Pre-flight Validation Panel */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
            <h2 className="font-semibold text-slate-900 text-sm">Pre-flight Validation</h2>
            {blockingErrors.length === 0 && warnings.length === 0 ? (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Semua {enabledPlatforms.length} platform target lolos validasi!</span>
              </div>
            ) : (
              <div className="space-y-2">
                {blockingErrors.map((issue, idx) => (
                  <div
                    key={`err-${idx}`}
                    className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-800 flex items-start gap-2"
                  >
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <div>
                      <span className="font-semibold uppercase mr-1">[{issue.platform}]</span>
                      {issue.message}
                    </div>
                  </div>
                ))}
                {warnings.map((issue, idx) => (
                  <div
                    key={`warn-${idx}`}
                    className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-800 flex items-start gap-2"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <div>
                      <span className="font-semibold uppercase mr-1">[{issue.platform}]</span>
                      {issue.message}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
