import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const PLATFORMS = ["instagram", "threads", "x", "tiktok"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const POST_STATUSES = [
  "draft",
  "pending_approval",
  "scheduled",
  "publishing",
  "published",
  "partial_failed",
  "failed",
] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const TARGET_STATUSES = [
  "pending",
  "queued",
  "publishing",
  "published",
  "failed",
  "skipped",
] as const;
export type TargetStatus = (typeof TARGET_STATUSES)[number];

export const MEDIA_TYPES = ["text", "image", "carousel", "video"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export const socialAccounts = sqliteTable("social_accounts", {
  id: text("id").primaryKey(),
  platform: text("platform").$type<Platform>().notNull(),
  accountName: text("account_name").notNull(),
  handle: text("handle").notNull(),
  platformUserId: text("platform_user_id").notNull(),
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc"),
  tokenExpiresAt: integer("token_expires_at", { mode: "timestamp_ms" }),
  scopes: text("scopes").default(""),
  metadataJson: text("metadata_json").default("{}"),
  status: text("status").$type<"active" | "expired" | "disconnected">().notNull().default("active"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const posts = sqliteTable("posts", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  baseCaption: text("base_caption").notNull().default(""),
  mediaType: text("media_type").$type<MediaType>().notNull().default("text"),
  status: text("status").$type<PostStatus>().notNull().default("draft"),
  scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }),
  approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
  notes: text("notes").default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const mediaAssets = sqliteTable("media_assets", {
  id: text("id").primaryKey(),
  postId: text("post_id")
    .notNull()
    .references(() => posts.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull().default(0),
  kind: text("kind").$type<"image" | "video">().notNull(),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  storageDriver: text("storage_driver").$type<"local" | "s3">().notNull().default("local"),
  storageKey: text("storage_key").notNull(),
  publicUrl: text("public_url").notNull(),
  altText: text("alt_text").default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const postTargets = sqliteTable("post_targets", {
  id: text("id").primaryKey(),
  postId: text("post_id")
    .notNull()
    .references(() => posts.id, { onDelete: "cascade" }),
  socialAccountId: text("social_account_id").references(() => socialAccounts.id, {
    onDelete: "set null",
  }),
  platform: text("platform").$type<Platform>().notNull(),
  customCaption: text("custom_caption"),
  threadItemsJson: text("thread_items_json").default("[]"),
  platformOptionsJson: text("platform_options_json").default("{}"),
  status: text("status").$type<TargetStatus>().notNull().default("pending"),
  remotePostId: text("remote_post_id"),
  remotePostUrl: text("remote_post_url"),
  errorMessage: text("error_message"),
  retryCount: integer("retry_count").notNull().default(0),
  nextRetryAt: integer("next_retry_at", { mode: "timestamp_ms" }),
  publishedAt: integer("published_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const publishLogs = sqliteTable("publish_logs", {
  id: text("id").primaryKey(),
  postId: text("post_id").references(() => posts.id, { onDelete: "cascade" }),
  targetId: text("target_id").references(() => postTargets.id, { onDelete: "cascade" }),
  platform: text("platform").$type<Platform | "system">().notNull(),
  level: text("level").$type<"info" | "warn" | "error">().notNull().default("info"),
  action: text("action").notNull(),
  message: text("message").notNull(),
  payloadJson: text("payload_json"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const oauthStates = sqliteTable("oauth_states", {
  state: text("state").primaryKey(),
  platform: text("platform").$type<Platform>().notNull(),
  codeVerifier: text("code_verifier"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const workerHeartbeats = sqliteTable("worker_heartbeats", {
  id: text("id").primaryKey(),
  lastPollAt: integer("last_poll_at", { mode: "timestamp_ms" }).notNull(),
  processedCount: integer("processed_count").notNull().default(0),
  status: text("status").notNull().default("idle"),
  lastError: text("last_error"),
});

export type SocialAccountRow = typeof socialAccounts.$inferSelect;
export type PostRow = typeof posts.$inferSelect;
export type MediaAssetRow = typeof mediaAssets.$inferSelect;
export type PostTargetRow = typeof postTargets.$inferSelect;
export type PublishLogRow = typeof publishLogs.$inferSelect;
