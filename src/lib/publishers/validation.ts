import type { Platform } from "@/db/schema";
import { isUrlPubliclyReachable } from "@/lib/url";
import { PLATFORM_META, type PlatformOptions, type ValidationIssue } from "./types";

export interface ValidateTargetInput {
  platform: Platform;
  caption: string;
  threadItems?: string[];
  media: Array<{
    kind: "image" | "video";
    publicUrl: string;
    mimeType?: string;
    sizeBytes?: number;
  }>;
  options?: PlatformOptions;
  dryRun?: boolean;
  hasConnectedAccount?: boolean;
}

export function validateTargetForPlatform(input: ValidateTargetInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { platform, caption, media, options = {}, dryRun = false } = input;
  const threadItems = (input.threadItems || []).filter((item) => item.trim().length > 0);
  const meta = PLATFORM_META[platform];

  const images = media.filter((m) => m.kind === "image");
  const videos = media.filter((m) => m.kind === "video");

  if (input.hasConnectedAccount === false) {
    issues.push({
      platform,
      level: "error",
      code: "NO_ACCOUNT",
      message: `Belum ada akun ${meta.label} yang terhubung. Hubungkan di halaman Accounts terlebih dahulu.`,
    });
  }

  // Caption length checks
  const effectiveMax =
    platform === "x" && options.xAllowLongPost ? 4000 : meta.captionMaxLength;

  if (caption.length > effectiveMax) {
    issues.push({
      platform,
      level: "error",
      code: "CAPTION_TOO_LONG",
      message: `Caption melebihi batas ${meta.label} (${caption.length}/${effectiveMax} karakter).`,
    });
  }

  if (meta.supportsThreads && threadItems.length > 0) {
    threadItems.forEach((item, idx) => {
      if (item.length > effectiveMax) {
        issues.push({
          platform,
          level: "error",
          code: "THREAD_ITEM_TOO_LONG",
          message: `Balasan thread #${idx + 2} di ${meta.label} melebihi ${effectiveMax} karakter (${item.length}).`,
        });
      }
    });
  }

  // Empty content check
  if (!caption.trim() && media.length === 0 && threadItems.length === 0) {
    issues.push({
      platform,
      level: "error",
      code: "EMPTY_CONTENT",
      message: `Konten ${meta.label} tidak boleh kosong (isi caption atau upload media).`,
    });
  }

  // Platform-specific rules
  if (platform === "instagram") {
    if (media.length === 0) {
      issues.push({
        platform,
        level: "error",
        code: "IG_MEDIA_REQUIRED",
        message: "Instagram membutuhkan minimal 1 gambar atau video (tidak mendukung post teks saja).",
      });
    }
    if (media.length > 10) {
      issues.push({
        platform,
        level: "error",
        code: "IG_CAROUSEL_LIMIT",
        message: `Instagram carousel maksimal 10 media (saat ini ${media.length}).`,
      });
    }
    if (options.instagramFormat === "reels" && (videos.length !== 1 || images.length > 0)) {
      issues.push({
        platform,
        level: "error",
        code: "IG_REELS_VIDEO_ONLY",
        message: "Format Instagram Reels membutuhkan tepat 1 file video.",
      });
    }
    if (!dryRun && media.some((m) => !isUrlPubliclyReachable(m.publicUrl))) {
      issues.push({
        platform,
        level: "error",
        code: "PUBLIC_URL_REQUIRED",
        message:
          "Instagram Graph API mewajibkan URL media HTTPS publik. Set PUBLIC_BASE_URL (Cloudflare Tunnel/domain) atau gunakan S3/R2.",
      });
    }
  }

  if (platform === "threads") {
    if (media.length > 20) {
      issues.push({
        platform,
        level: "error",
        code: "THREADS_CAROUSEL_LIMIT",
        message: `Threads carousel maksimal 20 item media (saat ini ${media.length}).`,
      });
    }
    if (!dryRun && media.length > 0 && media.some((m) => !isUrlPubliclyReachable(m.publicUrl))) {
      issues.push({
        platform,
        level: "error",
        code: "PUBLIC_URL_REQUIRED",
        message:
          "Threads Graph API mewajibkan URL media HTTPS publik untuk gambar/video. Set PUBLIC_BASE_URL atau gunakan S3/R2.",
      });
    }
  }

  if (platform === "x") {
    if (videos.length > 1) {
      issues.push({
        platform,
        level: "error",
        code: "X_VIDEO_LIMIT",
        message: "X hanya mendukung maksimal 1 video per tweet.",
      });
    }
    if (videos.length > 0 && images.length > 0) {
      issues.push({
        platform,
        level: "error",
        code: "X_MIXED_MEDIA",
        message: "X tidak mendukung gabungan video dan gambar dalam satu tweet yang sama.",
      });
    }
    if (images.length > 4) {
      issues.push({
        platform,
        level: "error",
        code: "X_IMAGE_LIMIT",
        message: `X mendukung maksimal 4 gambar per tweet (saat ini ${images.length}).`,
      });
    }
  }

  if (platform === "tiktok") {
    if (media.length === 0) {
      issues.push({
        platform,
        level: "error",
        code: "TIKTOK_MEDIA_REQUIRED",
        message: "TikTok membutuhkan 1 video atau 1–35 gambar (Photo Carousel).",
      });
    }
    if (videos.length > 0 && images.length > 0) {
      issues.push({
        platform,
        level: "error",
        code: "TIKTOK_MIXED_MEDIA",
        message: "TikTok tidak mendukung gabungan video dan foto dalam satu post.",
      });
    }
    if (videos.length > 1) {
      issues.push({
        platform,
        level: "error",
        code: "TIKTOK_VIDEO_LIMIT",
        message: "TikTok hanya mendukung 1 video per post.",
      });
    }
    if (images.length > 35) {
      issues.push({
        platform,
        level: "error",
        code: "TIKTOK_PHOTO_LIMIT",
        message: `TikTok Photo Mode maksimal 35 foto (saat ini ${images.length}).`,
      });
    }
    if (!dryRun && images.length > 0 && images.some((m) => !isUrlPubliclyReachable(m.publicUrl))) {
      issues.push({
        platform,
        level: "error",
        code: "TIKTOK_PHOTO_PUBLIC_URL",
        message:
          "TikTok Photo Carousel menggunakan PULL_FROM_URL sehingga wajib URL HTTPS publik dengan domain terverifikasi di TikTok Developer Portal.",
      });
    }
    if (options.tiktokPrivacyLevel === "PUBLIC_TO_EVERYONE") {
      issues.push({
        platform,
        level: "warning",
        code: "TIKTOK_AUDIT_WARNING",
        message:
          "Posting publik TikTok (PUBLIC_TO_EVERYONE) hanya berhasil jika aplikasi sudah lolos TikTok Audit. Gunakan SELF_ONLY saat masih testing.",
      });
    }
  }

  return issues;
}

export function hasBlockingErrors(issues: ValidationIssue[]): boolean {
  return issues.some((i) => i.level === "error");
}
