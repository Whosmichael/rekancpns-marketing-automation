import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { mediaAssets, PLATFORMS, postTargets, posts, type MediaType } from "@/db/schema";
import { deleteMediaFile } from "@/lib/storage";
import { appendLog } from "@/lib/publishers/engine";
import { getPostByIdWithRelations } from "@/lib/queries";

const updatePostSchema = z.object({
  title: z.string().min(1).optional(),
  baseCaption: z.string().optional(),
  notes: z.string().optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  status: z
    .enum(["draft", "pending_approval", "scheduled"])
    .optional(),
  media: z
    .array(
      z.object({
        kind: z.enum(["image", "video"]),
        filename: z.string().min(1),
        mimeType: z.string().min(1),
        sizeBytes: z.number().int().nonnegative(),
        storageDriver: z.enum(["local", "s3"]).default("local"),
        storageKey: z.string().min(1),
        publicUrl: z.string().min(1),
        altText: z.string().optional().default(""),
      })
    )
    .optional(),
  targets: z
    .array(
      z.object({
        platform: z.enum(PLATFORMS),
        socialAccountId: z.string().nullable().optional(),
        customCaption: z.string().nullable().optional(),
        threadItems: z.array(z.string()).optional().default([]),
        platformOptions: z.record(z.unknown()).optional().default({}),
      })
    )
    .optional(),
});

function inferMediaType(media: Array<{ kind: "image" | "video" }>): MediaType {
  if (media.length === 0) return "text";
  if (media.length > 1) return "carousel";
  return media[0].kind === "video" ? "video" : "image";
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const post = await getPostByIdWithRelations(id);
    if (!post) {
      return NextResponse.json({ error: "Post tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ post });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat post" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseInitialized();
    const { id } = await context.params;
    const db = getDb();

    const [existing] = await db.select().from(posts).where(eq(posts.id, id));
    if (!existing) {
      return NextResponse.json({ error: "Post tidak ditemukan" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updatePostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data update tidak valid", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const now = new Date();
    const nextMediaType = input.media ? inferMediaType(input.media) : existing.mediaType;
    const nextScheduledAt =
      input.scheduledAt !== undefined
        ? input.scheduledAt
          ? new Date(input.scheduledAt)
          : null
        : existing.scheduledAt;

    await db
      .update(posts)
      .set({
        title: input.title?.trim() ?? existing.title,
        baseCaption: input.baseCaption ?? existing.baseCaption,
        notes: input.notes ?? existing.notes,
        mediaType: nextMediaType,
        scheduledAt: nextScheduledAt,
        status: input.status ?? existing.status,
        approvedAt: input.status === "scheduled" ? now : existing.approvedAt,
        updatedAt: now,
      })
      .where(eq(posts.id, id));

    if (input.media) {
      await db.delete(mediaAssets).where(eq(mediaAssets.postId, id));
      for (let i = 0; i < input.media.length; i++) {
        const m = input.media[i];
        await db.insert(mediaAssets).values({
          id: crypto.randomUUID(),
          postId: id,
          orderIndex: i,
          kind: m.kind,
          filename: m.filename,
          mimeType: m.mimeType,
          sizeBytes: m.sizeBytes,
          storageDriver: m.storageDriver,
          storageKey: m.storageKey,
          publicUrl: m.publicUrl,
          altText: m.altText,
          createdAt: now,
        });
      }
    }

    if (input.targets) {
      // Preserve already-published targets; replace pending/failed targets
      const currentTargets = await db.select().from(postTargets).where(eq(postTargets.postId, id));
      const publishedPlatforms = new Set(
        currentTargets.filter((t) => t.status === "published").map((t) => t.platform)
      );

      for (const ct of currentTargets) {
        if (ct.status !== "published") {
          await db.delete(postTargets).where(eq(postTargets.id, ct.id));
        }
      }

      const nextTargetStatus = input.status === "scheduled" ? "queued" : "pending";
      for (const t of input.targets) {
        if (publishedPlatforms.has(t.platform)) continue;
        await db.insert(postTargets).values({
          id: crypto.randomUUID(),
          postId: id,
          socialAccountId: t.socialAccountId ?? null,
          platform: t.platform,
          customCaption: t.customCaption ?? null,
          threadItemsJson: JSON.stringify(t.threadItems || []),
          platformOptionsJson: JSON.stringify(t.platformOptions || {}),
          status: nextTargetStatus,
          retryCount: 0,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    await appendLog({
      postId: id,
      platform: "system",
      action: "post_updated",
      message: `Post "${input.title ?? existing.title}" diperbarui.`,
    });

    const updated = await getPostByIdWithRelations(id);
    return NextResponse.json({ post: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal update post" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseInitialized();
    const { id } = await context.params;
    const db = getDb();

    const [existing] = await db.select().from(posts).where(eq(posts.id, id));
    if (!existing) {
      return NextResponse.json({ error: "Post tidak ditemukan" }, { status: 404 });
    }

    const assets = await db.select().from(mediaAssets).where(eq(mediaAssets.postId, id));
    for (const asset of assets) {
      await deleteMediaFile(asset.storageDriver, asset.storageKey).catch(() => {});
    }

    await db.delete(posts).where(eq(posts.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus post" },
      { status: 500 }
    );
  }
}
