import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ensureDatabaseInitialized, getDb } from "@/db";
import {
  mediaAssets,
  PLATFORMS,
  postTargets,
  posts,
  type MediaType,
  type PostStatus,
} from "@/db/schema";
import { appendLog, publishPostById } from "@/lib/publishers/engine";
import { getPostByIdWithRelations, getPostsWithRelations } from "@/lib/queries";

const mediaInputSchema = z.object({
  kind: z.enum(["image", "video"]),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
  storageDriver: z.enum(["local", "s3"]).default("local"),
  storageKey: z.string().min(1),
  publicUrl: z.string().min(1),
  altText: z.string().optional().default(""),
});

const targetInputSchema = z.object({
  platform: z.enum(PLATFORMS),
  socialAccountId: z.string().nullable().optional(),
  customCaption: z.string().nullable().optional(),
  threadItems: z.array(z.string()).optional().default([]),
  platformOptions: z.record(z.unknown()).optional().default({}),
});

const createPostSchema = z.object({
  title: z.string().min(1, "Judul post wajib diisi"),
  baseCaption: z.string().default(""),
  notes: z.string().optional().default(""),
  scheduledAt: z.string().datetime().nullable().optional(),
  action: z
    .enum(["draft", "pending_approval", "schedule", "publish_now"])
    .default("pending_approval"),
  media: z.array(mediaInputSchema).default([]),
  targets: z.array(targetInputSchema).min(1, "Pilih minimal 1 platform target"),
});

function inferMediaType(media: Array<{ kind: "image" | "video" }>): MediaType {
  if (media.length === 0) return "text";
  if (media.length > 1) return "carousel";
  return media[0].kind === "video" ? "video" : "image";
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "all";
    const platform = searchParams.get("platform") || "all";

    const list = await getPostsWithRelations({ status, platform });
    return NextResponse.json({ posts: list });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat daftar post" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await request.json();
    const parsed = createPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Data post tidak valid", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;
    if (input.action === "schedule" && !input.scheduledAt) {
      return NextResponse.json(
        { error: "Jadwal tayang wajib diisi jika memilih Approve & Jadwalkan." },
        { status: 400 }
      );
    }

    const db = getDb();
    const now = new Date();
    const postId = crypto.randomUUID();
    const scheduledDate = input.scheduledAt ? new Date(input.scheduledAt) : null;

    let initialStatus: PostStatus = "draft";
    let approvedAt: Date | null = null;
    if (input.action === "pending_approval") {
      initialStatus = "pending_approval";
    } else if (input.action === "schedule") {
      initialStatus = "scheduled";
      approvedAt = now;
    } else if (input.action === "publish_now") {
      initialStatus = "publishing";
      approvedAt = now;
    }

    await db.insert(posts).values({
      id: postId,
      title: input.title.trim(),
      baseCaption: input.baseCaption,
      mediaType: inferMediaType(input.media),
      status: initialStatus,
      scheduledAt: scheduledDate,
      approvedAt,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    });

    for (let i = 0; i < input.media.length; i++) {
      const m = input.media[i];
      await db.insert(mediaAssets).values({
        id: crypto.randomUUID(),
        postId,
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

    const targetStatus =
      input.action === "schedule" || input.action === "publish_now" ? "queued" : "pending";

    for (const t of input.targets) {
      await db.insert(postTargets).values({
        id: crypto.randomUUID(),
        postId,
        socialAccountId: t.socialAccountId ?? null,
        platform: t.platform,
        customCaption: t.customCaption ?? null,
        threadItemsJson: JSON.stringify(t.threadItems || []),
        platformOptionsJson: JSON.stringify(t.platformOptions || {}),
        status: targetStatus,
        retryCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    }

    await appendLog({
      postId,
      platform: "system",
      action: "post_created",
      message: `Post "${input.title}" dibuat (status: ${initialStatus}, target: ${input.targets.map((t) => t.platform).join(", ")}).`,
    });

    let publishOutcome = null;
    if (input.action === "publish_now") {
      publishOutcome = await publishPostById(postId);
    }

    const createdPost = await getPostByIdWithRelations(postId);
    return NextResponse.json({ post: createdPost, publishOutcome }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal membuat post" },
      { status: 500 }
    );
  }
}
