import { asc, desc, eq, inArray } from "drizzle-orm";
import { ensureDatabaseInitialized, getDb } from "@/db";
import {
  mediaAssets,
  postTargets,
  posts,
  publishLogs,
  socialAccounts,
  workerHeartbeats,
  PLATFORMS,
  type MediaAssetRow,
  type Platform,
  type PostRow,
  type PostTargetRow,
  type PublishLogRow,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import { getPublisher } from "@/lib/publishers";

export interface SafeSocialAccount {
  id: string;
  platform: Platform;
  accountName: string;
  handle: string;
  platformUserId: string;
  tokenExpiresAt: string | null;
  scopes: string;
  metadata: Record<string, unknown>;
  status: "active" | "expired" | "disconnected";
  isDemoAccount: boolean;
  daysUntilExpiry: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface PostWithRelations {
  id: string;
  title: string;
  baseCaption: string;
  mediaType: PostRow["mediaType"];
  status: PostRow["status"];
  scheduledAt: string | null;
  approvedAt: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
  media: Array<{
    id: string;
    orderIndex: number;
    kind: "image" | "video";
    filename: string;
    mimeType: string;
    sizeBytes: number;
    storageDriver: "local" | "s3";
    storageKey: string;
    publicUrl: string;
    altText: string;
  }>;
  targets: Array<{
    id: string;
    socialAccountId: string | null;
    platform: Platform;
    customCaption: string | null;
    threadItems: string[];
    platformOptions: Record<string, unknown>;
    status: PostTargetRow["status"];
    remotePostId: string | null;
    remotePostUrl: string | null;
    errorMessage: string | null;
    retryCount: number;
    nextRetryAt: string | null;
    publishedAt: string | null;
  }>;
}

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getSocialAccountsSafe(): Promise<SafeSocialAccount[]> {
  await ensureDatabaseInitialized();
  const db = getDb();
  const rows = await db.select().from(socialAccounts).orderBy(asc(socialAccounts.platform));
  const now = Date.now();

  return rows.map((row) => {
    const metadata = safeJson<Record<string, unknown>>(row.metadataJson, {});
    const expiresMs = row.tokenExpiresAt ? row.tokenExpiresAt.getTime() : null;
    const daysUntilExpiry =
      expiresMs !== null ? Math.ceil((expiresMs - now) / (24 * 60 * 60 * 1000)) : null;

    return {
      id: row.id,
      platform: row.platform,
      accountName: row.accountName,
      handle: row.handle,
      platformUserId: row.platformUserId,
      tokenExpiresAt: row.tokenExpiresAt ? row.tokenExpiresAt.toISOString() : null,
      scopes: row.scopes || "",
      metadata,
      status: row.status,
      isDemoAccount: metadata.isDemoAccount === true,
      daysUntilExpiry,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

function hydratePosts(
  postRows: PostRow[],
  mediaRows: MediaAssetRow[],
  targetRows: PostTargetRow[]
): PostWithRelations[] {
  const mediaMap = new Map<string, MediaAssetRow[]>();
  for (const m of mediaRows) {
    const list = mediaMap.get(m.postId) || [];
    list.push(m);
    mediaMap.set(m.postId, list);
  }

  const targetMap = new Map<string, PostTargetRow[]>();
  for (const t of targetRows) {
    const list = targetMap.get(t.postId) || [];
    list.push(t);
    targetMap.set(t.postId, list);
  }

  return postRows.map((p) => ({
    id: p.id,
    title: p.title,
    baseCaption: p.baseCaption,
    mediaType: p.mediaType,
    status: p.status,
    scheduledAt: p.scheduledAt ? p.scheduledAt.toISOString() : null,
    approvedAt: p.approvedAt ? p.approvedAt.toISOString() : null,
    notes: p.notes || "",
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    media: (mediaMap.get(p.id) || [])
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((m) => ({
        id: m.id,
        orderIndex: m.orderIndex,
        kind: m.kind,
        filename: m.filename,
        mimeType: m.mimeType,
        sizeBytes: m.sizeBytes,
        storageDriver: m.storageDriver,
        storageKey: m.storageKey,
        publicUrl: m.publicUrl,
        altText: m.altText || "",
      })),
    targets: (targetMap.get(p.id) || []).map((t) => ({
      id: t.id,
      socialAccountId: t.socialAccountId,
      platform: t.platform,
      customCaption: t.customCaption,
      threadItems: safeJson<string[]>(t.threadItemsJson, []),
      platformOptions: safeJson<Record<string, unknown>>(t.platformOptionsJson, {}),
      status: t.status,
      remotePostId: t.remotePostId,
      remotePostUrl: t.remotePostUrl,
      errorMessage: t.errorMessage,
      retryCount: t.retryCount,
      nextRetryAt: t.nextRetryAt ? t.nextRetryAt.toISOString() : null,
      publishedAt: t.publishedAt ? t.publishedAt.toISOString() : null,
    })),
  }));
}

export async function getPostsWithRelations(filter?: {
  status?: string;
  platform?: string;
}): Promise<PostWithRelations[]> {
  await ensureDatabaseInitialized();
  const db = getDb();

  const postRows = filter?.status && filter.status !== "all"
    ? await db
        .select()
        .from(posts)
        .where(eq(posts.status, filter.status as PostRow["status"]))
        .orderBy(desc(posts.updatedAt))
    : await db.select().from(posts).orderBy(desc(posts.updatedAt));

  if (postRows.length === 0) return [];

  const postIds = postRows.map((p) => p.id);
  const [mediaRows, targetRows] = await Promise.all([
    db.select().from(mediaAssets).where(inArray(mediaAssets.postId, postIds)),
    db.select().from(postTargets).where(inArray(postTargets.postId, postIds)),
  ]);

  let hydrated = hydratePosts(postRows, mediaRows, targetRows);
  if (filter?.platform && filter.platform !== "all") {
    hydrated = hydrated.filter((p) => p.targets.some((t) => t.platform === filter.platform));
  }
  return hydrated;
}

export async function getPostByIdWithRelations(postId: string): Promise<PostWithRelations | null> {
  await ensureDatabaseInitialized();
  const db = getDb();
  const [post] = await db.select().from(posts).where(eq(posts.id, postId));
  if (!post) return null;

  const [mediaRows, targetRows] = await Promise.all([
    db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.postId, post.id))
      .orderBy(asc(mediaAssets.orderIndex)),
    db.select().from(postTargets).where(eq(postTargets.postId, post.id)),
  ]);

  return hydratePosts([post], mediaRows, targetRows)[0] || null;
}

export async function getRecentLogs(limit = 60): Promise<
  Array<{
    id: string;
    postId: string | null;
    targetId: string | null;
    platform: PublishLogRow["platform"];
    level: PublishLogRow["level"];
    action: string;
    message: string;
    payload: unknown;
    createdAt: string;
  }>
> {
  await ensureDatabaseInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(publishLogs)
    .orderBy(desc(publishLogs.createdAt))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    postId: r.postId,
    targetId: r.targetId,
    platform: r.platform,
    level: r.level,
    action: r.action,
    message: r.message,
    payload: safeJson<unknown>(r.payloadJson, null),
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getDashboardSummary() {
  await ensureDatabaseInitialized();
  const db = getDb();
  const env = getEnv();

  const [allPosts, accounts, [heartbeat], recentLogs] = await Promise.all([
    getPostsWithRelations(),
    getSocialAccountsSafe(),
    db.select().from(workerHeartbeats).where(eq(workerHeartbeats.id, "main")),
    getRecentLogs(12),
  ]);

  const counts = {
    draft: 0,
    pending_approval: 0,
    scheduled: 0,
    publishing: 0,
    published: 0,
    partial_failed: 0,
    failed: 0,
    total: allPosts.length,
  };

  for (const p of allPosts) {
    counts[p.status] = (counts[p.status] || 0) + 1;
  }

  const upcoming = allPosts
    .filter((p) => p.status === "scheduled" && p.scheduledAt)
    .sort((a, b) => new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime())
    .slice(0, 6);

  const pendingApprovals = allPosts.filter((p) => p.status === "pending_approval").slice(0, 6);

  const platformConfig = Object.fromEntries(
    PLATFORMS.map((p) => [p, getPublisher(p).isConfigured()])
  ) as Record<Platform, boolean>;

  return {
    dryRunMode: env.dryRunMode,
    storageDriver: env.storageDriver,
    publicBaseUrl: env.publicBaseUrl || null,
    counts,
    accounts,
    platformConfig,
    upcoming,
    pendingApprovals,
    recentLogs,
    worker: heartbeat
      ? {
          lastPollAt: heartbeat.lastPollAt.toISOString(),
          processedCount: heartbeat.processedCount,
          status: heartbeat.status,
          lastError: heartbeat.lastError,
        }
      : null,
  };
}
