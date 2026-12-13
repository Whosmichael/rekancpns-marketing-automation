import type { MediaAssetRow, Platform } from "@/db/schema";

export interface PlatformOptions {
  // Instagram
  instagramFormat?: "feed" | "reels";
  instagramShareToFeed?: boolean;
  // X / Twitter
  xAllowLongPost?: boolean;
  // TikTok
  tiktokPrivacyLevel?:
    | "SELF_ONLY"
    | "MUTUAL_FOLLOW_FRIENDS"
    | "FOLLOWER_OF_CREATOR"
    | "PUBLIC_TO_EVERYONE";
  tiktokPostMode?: "DIRECT_POST" | "MEDIA_UPLOAD";
  tiktokDisableComment?: boolean;
  tiktokDisableDuet?: boolean;
  tiktokDisableStitch?: boolean;
  tiktokPhotoTitle?: string;
}

export interface PlatformMeta {
  id: Platform;
  label: string;
  shortLabel: string;
  captionMaxLength: number;
  maxImages: number;
  maxVideos: number;
  supportsTextOnly: boolean;
  supportsCarousel: boolean;
  supportsThreads: boolean;
  requiresPublicMediaUrl: boolean;
  accentClass: string;
}

export const PLATFORM_META: Record<Platform, PlatformMeta> = {
  instagram: {
    id: "instagram",
    label: "Instagram",
    shortLabel: "IG",
    captionMaxLength: 2200,
    maxImages: 10,
    maxVideos: 1,
    supportsTextOnly: false,
    supportsCarousel: true,
    supportsThreads: false,
    requiresPublicMediaUrl: true,
    accentClass: "from-pink-500 to-amber-500",
  },
  threads: {
    id: "threads",
    label: "Threads",
    shortLabel: "Threads",
    captionMaxLength: 500,
    maxImages: 20,
    maxVideos: 1,
    supportsTextOnly: true,
    supportsCarousel: true,
    supportsThreads: true,
    requiresPublicMediaUrl: true,
    accentClass: "from-neutral-800 to-neutral-600",
  },
  x: {
    id: "x",
    label: "X (Twitter)",
    shortLabel: "X",
    captionMaxLength: 280,
    maxImages: 4,
    maxVideos: 1,
    supportsTextOnly: true,
    supportsCarousel: true,
    supportsThreads: true,
    requiresPublicMediaUrl: false,
    accentClass: "from-sky-500 to-blue-600",
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    shortLabel: "TikTok",
    captionMaxLength: 2200,
    maxImages: 35,
    maxVideos: 1,
    supportsTextOnly: false,
    supportsCarousel: true,
    supportsThreads: false,
    requiresPublicMediaUrl: false,
    accentClass: "from-cyan-500 to-rose-500",
  },
};

export interface ValidationIssue {
  platform: Platform;
  level: "error" | "warning";
  code: string;
  message: string;
}

export interface PublishInput {
  platform: Platform;
  accountId: string;
  platformUserId: string;
  handle: string;
  accessToken: string;
  refreshToken?: string | null;
  metadata: Record<string, unknown>;
  caption: string;
  threadItems: string[];
  media: MediaAssetRow[];
  options: PlatformOptions;
  dryRun: boolean;
}

export interface PublishResult {
  remotePostId: string;
  remotePostUrl?: string;
  dryRun: boolean;
  rawResponse?: unknown;
}

export interface OAuthTokenResult {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
  scopes: string;
  platformUserId: string;
  accountName: string;
  handle: string;
  metadata?: Record<string, unknown>;
}

export interface PlatformPublisher {
  platform: Platform;
  isConfigured(): boolean;
  getAuthUrl(params: { state: string; codeChallenge?: string; redirectUri: string }): string;
  exchangeCode(params: {
    code: string;
    codeVerifier?: string | null;
    redirectUri: string;
  }): Promise<OAuthTokenResult>;
  refreshToken(params: {
    accessToken: string;
    refreshToken?: string | null;
  }): Promise<{ accessToken: string; refreshToken?: string | null; expiresAt?: Date | null }>;
  publish(input: PublishInput): Promise<PublishResult>;
}
