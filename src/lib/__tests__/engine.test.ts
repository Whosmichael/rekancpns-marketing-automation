import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureDatabaseInitialized, getDb, resetDbConnectionForTests } from "@/db";
import { mediaAssets, postTargets, posts, socialAccounts } from "@/db/schema";
import { encryptToken } from "@/lib/crypto";
import { processDuePosts, publishPostById } from "@/lib/publishers/engine";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rekancpns-test-"));
const testDbPath = path.join(tmpDir, "test.db");

describe("publishing engine end-to-end (dry-run)", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = `file:${testDbPath}`;
    process.env.DRY_RUN_MODE = "true";
    resetDbConnectionForTests();
    await ensureDatabaseInitialized();

    const db = getDb();
    const now = new Date();
    for (const platform of ["instagram", "threads", "x", "tiktok"] as const) {
      await db.insert(socialAccounts).values({
        id: `acc-${platform}`,
        platform,
        accountName: `RekanCPNS ${platform}`,
        handle: "@rekancpns",
        platformUserId: `uid-${platform}`,
        accessTokenEnc: encryptToken(`tok-${platform}`),
        refreshTokenEnc: null,
        tokenExpiresAt: new Date(now.getTime() + 30 * 86400 * 1000),
        scopes: "demo",
        metadataJson: JSON.stringify({ isDemoAccount: true }),
        status: "active",
        createdAt: now,
        updatedAt: now,
      });
    }
  });

  afterAll(() => {
    resetDbConnectionForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("publishes a due scheduled multi-platform post across all 4 platforms", async () => {
    const db = getDb();
    const now = new Date();
    const postId = crypto.randomUUID();

    await db.insert(posts).values({
      id: postId,
      title: "Latihan Soal TIU #1",
      baseCaption: "Coba kerjakan soal TIU ini dulu sebelum swipe!",
      mediaType: "image",
      status: "scheduled",
      scheduledAt: new Date(now.getTime() - 60_000), // due 1 min ago
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(mediaAssets).values({
      id: crypto.randomUUID(),
      postId,
      orderIndex: 0,
      kind: "image",
      filename: "soal-tiu.png",
      mimeType: "image/png",
      sizeBytes: 12345,
      storageDriver: "local",
      storageKey: "soal-tiu.png",
      publicUrl: "https://media.rekancpns.com/soal-tiu.png",
      createdAt: now,
    });

    for (const platform of ["instagram", "threads", "x", "tiktok"] as const) {
      await db.insert(postTargets).values({
        id: crypto.randomUUID(),
        postId,
        socialAccountId: `acc-${platform}`,
        platform,
        status: "queued",
        retryCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    }

    const summary = await processDuePosts();
    expect(summary.processedPosts).toBe(1);
    expect(summary.processedTargets).toBe(4);

    const [updatedPost] = await db.select().from(posts).where(eq(posts.id, postId));
    expect(updatedPost.status).toBe("published");

    const updatedTargets = await db.select().from(postTargets).where(eq(postTargets.postId, postId));
    expect(updatedTargets.every((t) => t.status === "published" && Boolean(t.remotePostId))).toBe(
      true
    );
  });

  it("handles partial failure and retries only the failed platform without re-publishing succeeded ones", async () => {
    const db = getDb();
    const now = new Date();
    const postId = crypto.randomUUID();
    const xTargetId = crypto.randomUUID();
    const thTargetId = crypto.randomUUID();

    await db.insert(posts).values({
      id: postId,
      title: "Partial Fail Recovery Test",
      baseCaption: "Tips SKD harian!",
      mediaType: "text",
      status: "scheduled",
      scheduledAt: now,
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // Threads succeeds, X fails via [SIMULATE_FAIL]
    await db.insert(postTargets).values([
      {
        id: thTargetId,
        postId,
        socialAccountId: "acc-threads",
        platform: "threads",
        status: "queued",
        retryCount: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: xTargetId,
        postId,
        socialAccountId: "acc-x",
        platform: "x",
        customCaption: "Oops [SIMULATE_FAIL]",
        status: "queued",
        retryCount: 0,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const firstRun = await publishPostById(postId);
    expect(firstRun.finalStatus).toBe("partial_failed");

    const [thAfterFirst] = await db.select().from(postTargets).where(eq(postTargets.id, thTargetId));
    const [xAfterFirst] = await db.select().from(postTargets).where(eq(postTargets.id, xTargetId));
    expect(thAfterFirst.status).toBe("published");
    expect(xAfterFirst.status).toBe("failed");

    // Fix X caption and retry ONLY failed target
    await db
      .update(postTargets)
      .set({ customCaption: "Fixed caption untuk X!" })
      .where(eq(postTargets.id, xTargetId));

    const retryRun = await publishPostById(postId, { onlyFailed: true });
    expect(retryRun.results).toHaveLength(1);
    expect(retryRun.results[0].platform).toBe("x");
    expect(retryRun.finalStatus).toBe("published");

    // Verify Threads remotePostId was untouched (not double-posted)
    const [thAfterRetry] = await db.select().from(postTargets).where(eq(postTargets.id, thTargetId));
    expect(thAfterRetry.remotePostId).toBe(thAfterFirst.remotePostId);
  });
});
