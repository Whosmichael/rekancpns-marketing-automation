import crypto from "node:crypto";
import { and, asc, eq, inArray, lte } from "drizzle-orm";
import { ensureDatabaseInitialized, getDb } from "@/db";
import {
  mediaAssets,
  postTargets,
  posts,
  publishLogs,
  socialAccounts,
  workerHeartbeats,
  type Platform,
  type PostStatus,
  type SocialAccountRow,
} from "@/db/schema";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { getPublisher } from "./index";
import type { PlatformOptions } from "./types";
import { hasBlockingErrors, validateTargetForPlatform } from "./validation";

const RETRY_BACKOFF_MS = [2 * 60 * 1000, 10 * 60 * 1000, 30 * 60 * 1000];

export async function appendLog(params: {
  postId?: string | null;
  targetId?: string | null;
  platform: Platform | "system";
  level?: "info" | "warn" | "error";
  action: string;
  message: string;
  payload?: unknown;
}) {
  const db = getDb();
  await db.insert(publishLogs).values({
    id: crypto.randomUUID(),
    postId: params.postId ?? null,
    targetId: params.targetId ?? null,
    platform: params.platform,
    level: params.level ?? "info",
    action: params.action,
    message: params.message,
    payloadJson: params.payload !== undefined ? JSON.stringify(params.payload) : null,
    createdAt: new Date(),
  });
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function ensureFreshAccountTokens(
  account: SocialAccountRow,
  forceRefresh = false
): Promise<{ accessToken: string; refreshToken: string | null }> {
  const accessToken = decryptToken(account.accessTokenEnc);
  const refreshToken = account.refreshTokenEnc ? decryptToken(account.refreshTokenEnc) : null;
  const env = getEnv();

  // Demo/dry-run accounts do not refresh against external APIs
  const metadata = safeJsonParse<Record<string, unknown>>(account.metadataJson, {});
  if (env.dryRunMode || metadata.isDemoAccount === true) {
    return { accessToken, refreshToken };
  }

  const now = Date.now();
  const expiresAtMs = account.tokenExpiresAt ? account.tokenExpiresAt.getTime() : null;
  const thresholdMs =
    account.platform === "instagram" || account.platform === "threads"
      ? 5 * 24 * 60 * 60 * 1000 // refresh 5 days before 60-day expiry
      : 10 * 60 * 1000; // refresh 10 minutes before expiry for X / TikTok

  const needsRefresh = forceRefresh || (expiresAtMs !== null && expiresAtMs - now < thresholdMs);
  if (!needsRefresh) {
    return { accessToken, refreshToken };
  }

  const publisher = getPublisher(account.platform);
  if (!publisher.isConfigured()) {
    return { accessToken, refreshToken };
  }

  const db = getDb();
  try {
    const refreshed = await publisher.refreshToken({ accessToken, refreshToken });
    const nextRefresh = refreshed.refreshToken ?? refreshToken;

    await db
      .update(socialAccounts)
      .set({
        accessTokenEnc: encryptToken(refreshed.accessToken),
        refreshTokenEnc: nextRefresh ? encryptToken(nextRefresh) : null,
        tokenExpiresAt: refreshed.expiresAt ?? account.tokenExpiresAt,
        status: "active",
        updatedAt: new Date(),
      })
      .where(eq(socialAccounts.id, account.id));

    await appendLog({
      platform: account.platform,
      action: "token_refresh",
      message: `OAuth token untuk ${account.handle} berhasil diperbarui.`,
    });

    return { accessToken: refreshed.accessToken, refreshToken: nextRefresh };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db
      .update(socialAccounts)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(socialAccounts.id, account.id));

    await appendLog({
      platform: account.platform,
      level: "error",
      action: "token_refresh_failed",
      message: `Gagal refresh token ${account.handle}: ${msg}`,
    });
    throw err;
  }
}

export async function recalculatePostStatus(postId: string): Promise<PostStatus> {
  const db = getDb();
  const targets = await db.select().from(postTargets).where(eq(postTargets.postId, postId));
  const [post] = await db.select().from(posts).where(eq(posts.id, postId));
  if (!post) return "failed";

  if (targets.length === 0) return post.status;

  const statuses = targets.map((t) => t.status);
  let nextStatus: PostStatus = post.status;

  if (statuses.some((s) => s === "publishing")) {
    nextStatus = "publishing";
  } else if (statuses.every((s) => s === "published" || s === "skipped")) {
    nextStatus = "published";
  } else if (statuses.some((s) => s === "published") && statuses.some((s) => s === "failed")) {
    nextStatus = "partial_failed";
  } else if (statuses.every((s) => s === "failed")) {
    nextStatus = "failed";
  } else if (statuses.some((s) => s === "queued")) {
    nextStatus = "scheduled";
  }

  await db
    .update(posts)
    .set({ status: nextStatus, updatedAt: new Date() })
    .where(eq(posts.id, postId));

  return nextStatus;
}

export async function publishTargetById(
  targetId: string,
  options?: { forceDryRun?: boolean }
): Promise<{ ok: boolean; error?: string; remotePostId?: string; remotePostUrl?: string }> {
  await ensureDatabaseInitialized();
  const db = getDb();
  const env = getEnv();

  const [target] = await db.select().from(postTargets).where(eq(postTargets.id, targetId));
  if (!target) {
    return { ok: false, error: "Post target not found" };
  }

  const [post] = await db.select().from(posts).where(eq(posts.id, target.postId));
  if (!post) {
    return { ok: false, error: "Parent post not found" };
  }

  // Resolve social account (explicit or first active for this platform)
  let account: SocialAccountRow | undefined;
  if (target.socialAccountId) {
    const [found] = await db
      .select()
      .from(socialAccounts)
      .where(eq(socialAccounts.id, target.socialAccountId));
    account = found;
  } else {
    const [found] = await db
      .select()
      .from(socialAccounts)
      .where(and(eq(socialAccounts.platform, target.platform), eq(socialAccounts.status, "active")));
    account = found;
  }

  const media = await db
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.postId, post.id))
    .orderBy(asc(mediaAssets.orderIndex));

  const caption = target.customCaption?.trim() ? target.customCaption : post.baseCaption;
  const threadItems = safeJsonParse<string[]>(target.threadItemsJson, []);
  const platformOptions = safeJsonParse<PlatformOptions>(target.platformOptionsJson, {});

  const accountMetadata = account
    ? safeJsonParse<Record<string, unknown>>(account.metadataJson, {})
    : {};
  const isDryRun =
    options?.forceDryRun ?? (env.dryRunMode || accountMetadata.isDemoAccount === true);

  // Mark target as publishing
  await db
    .update(postTargets)
    .set({ status: "publishing", errorMessage: null, updatedAt: new Date() })
    .where(eq(postTargets.id, target.id));
  await recalculatePostStatus(post.id);

  try {
    if (!account) {
      throw new Error(`Belum ada akun ${target.platform} yang terhubung.`);
    }

    const validationIssues = validateTargetForPlatform({
      platform: target.platform,
      caption,
      threadItems,
      media,
      options: platformOptions,
      dryRun: isDryRun,
      hasConnectedAccount: true,
    });

    if (hasBlockingErrors(validationIssues)) {
      const errorMessages = validationIssues
        .filter((i) => i.level === "error")
        .map((i) => i.message)
        .join(" | ");
      throw new Error(`Validasi gagal: ${errorMessages}`);
    }

    const { accessToken, refreshToken } = await ensureFreshAccountTokens(account);
    const publisher = getPublisher(target.platform);

    // Optional test hook for simulating partial failures in dry-run mode
    if (isDryRun && caption.includes("[SIMULATE_FAIL]")) {
      throw new Error(`Simulated failure on ${target.platform} (triggered by [SIMULATE_FAIL])`);
    }

    const result = await publisher.publish({
      platform: target.platform,
      accountId: account.id,
      platformUserId: account.platformUserId,
      handle: account.handle,
      accessToken,
      refreshToken,
      metadata: accountMetadata,
      caption,
      threadItems,
      media,
      options: platformOptions,
      dryRun: isDryRun,
    });

    const now = new Date();
    await db
      .update(postTargets)
      .set({
        socialAccountId: account.id,
        status: "published",
        remotePostId: result.remotePostId,
        remotePostUrl: result.remotePostUrl ?? null,
        errorMessage: null,
        nextRetryAt: null,
        publishedAt: now,
        updatedAt: now,
      })
      .where(eq(postTargets.id, target.id));

    await appendLog({
      postId: post.id,
      targetId: target.id,
      platform: target.platform,
      level: "info",
      action: result.dryRun ? "publish_dry_run_success" : "publish_success",
      message: result.dryRun
        ? `[DRY-RUN] Simulasi publish ke ${target.platform} (${account.handle}) berhasil.`
        : `Berhasil publish ke ${target.platform} (${account.handle}).`,
      payload: result,
    });

    await recalculatePostStatus(post.id);
    return {
      ok: true,
      remotePostId: result.remotePostId,
      remotePostUrl: result.remotePostUrl,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const nextRetryCount = target.retryCount + 1;
    const canRetry = nextRetryCount <= env.maxPublishRetries;
    const backoffMs = RETRY_BACKOFF_MS[Math.min(nextRetryCount - 1, RETRY_BACKOFF_MS.length - 1)];
    const nextRetryAt = canRetry ? new Date(Date.now() + backoffMs) : null;

    await db
      .update(postTargets)
      .set({
        status: "failed",
        errorMessage,
        retryCount: nextRetryCount,
        nextRetryAt,
        updatedAt: new Date(),
      })
      .where(eq(postTargets.id, target.id));

    await appendLog({
      postId: post.id,
      targetId: target.id,
      platform: target.platform,
      level: "error",
      action: "publish_failed",
      message: `Gagal publish ke ${target.platform} (percobaan ${nextRetryCount}/${env.maxPublishRetries}): ${errorMessage}`,
      payload: { retryCount: nextRetryCount, nextRetryAt },
    });

    await recalculatePostStatus(post.id);
    return { ok: false, error: errorMessage };
  }
}

export async function publishPostById(
  postId: string,
  options?: { onlyFailed?: boolean; forceDryRun?: boolean }
) {
  await ensureDatabaseInitialized();
  const db = getDb();

  const targets = await db.select().from(postTargets).where(eq(postTargets.postId, postId));
  const runnable = targets.filter((t) => {
    if (options?.onlyFailed) return t.status === "failed";
    return t.status !== "published" && t.status !== "skipped";
  });

  const results = [];
  for (const target of runnable) {
    const res = await publishTargetById(target.id, { forceDryRun: options?.forceDryRun });
    results.push({ targetId: target.id, platform: target.platform, ...res });
  }

  const finalStatus = await recalculatePostStatus(postId);
  return { postId, finalStatus, results };
}

export async function processDuePosts(): Promise<{
  processedPosts: number;
  processedTargets: number;
  retriedTargets: number;
}> {
  await ensureDatabaseInitialized();
  const db = getDb();
  const now = new Date();

  let processedPosts = 0;
  let processedTargets = 0;
  let retriedTargets = 0;

  try {
    // 1. Find scheduled posts whose scheduledAt <= now
    const duePosts = await db
      .select()
      .from(posts)
      .where(and(eq(posts.status, "scheduled"), lte(posts.scheduledAt, now)));

    for (const post of duePosts) {
      const outcome = await publishPostById(post.id);
      processedPosts++;
      processedTargets += outcome.results.length;
    }

    // 2. Find failed targets that are eligible for automatic retry (nextRetryAt <= now)
    const retryableTargets = await db
      .select()
      .from(postTargets)
      .where(and(eq(postTargets.status, "failed"), lte(postTargets.nextRetryAt, now)));

    if (retryableTargets.length > 0) {
      const parentIds = Array.from(new Set(retryableTargets.map((t) => t.postId)));
      const parentPosts = await db.select().from(posts).where(inArray(posts.id, parentIds));
      const allowedPostIds = new Set(
        parentPosts
          .filter((p) => p.status === "failed" || p.status === "partial_failed" || p.status === "scheduled")
          .map((p) => p.id)
      );

      for (const target of retryableTargets) {
        if (!allowedPostIds.has(target.postId)) continue;
        await publishTargetById(target.id);
        retriedTargets++;
      }
    }

    await db
      .insert(workerHeartbeats)
      .values({
        id: "main",
        lastPollAt: now,
        processedCount: processedTargets + retriedTargets,
        status: "healthy",
        lastError: null,
      })
      .onConflictDoUpdate({
        target: workerHeartbeats.id,
        set: {
          lastPollAt: now,
          processedCount: processedTargets + retriedTargets,
          status: "healthy",
          lastError: null,
        },
      });

    return { processedPosts, processedTargets, retriedTargets };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .insert(workerHeartbeats)
      .values({
        id: "main",
        lastPollAt: now,
        processedCount: 0,
        status: "error",
        lastError: message,
      })
      .onConflictDoUpdate({
        target: workerHeartbeats.id,
        set: {
          lastPollAt: now,
          status: "error",
          lastError: message,
        },
      });
    throw err;
  }
}
