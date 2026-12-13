import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { postTargets, posts } from "@/db/schema";
import { appendLog, publishPostById } from "@/lib/publishers/engine";
import { getPostByIdWithRelations } from "@/lib/queries";

const approveSchema = z.object({
  scheduledAt: z.string().datetime().nullable().optional(),
  publishNow: z.boolean().optional().default(false),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseInitialized();
    const { id } = await context.params;
    const db = getDb();

    const [post] = await db.select().from(posts).where(eq(posts.id, id));
    if (!post) {
      return NextResponse.json({ error: "Post tidak ditemukan" }, { status: 404 });
    }

    const rawBody = await request.text();
    const body = rawBody ? JSON.parse(rawBody) : {};
    const parsed = approveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload approve tidak valid" }, { status: 400 });
    }

    const now = new Date();
    const scheduledDate = parsed.data.scheduledAt
      ? new Date(parsed.data.scheduledAt)
      : post.scheduledAt || now;

    await db
      .update(posts)
      .set({
        status: parsed.data.publishNow ? "publishing" : "scheduled",
        approvedAt: now,
        scheduledAt: scheduledDate,
        updatedAt: now,
      })
      .where(eq(posts.id, id));

    await db
      .update(postTargets)
      .set({ status: "queued", updatedAt: now })
      .where(and(eq(postTargets.postId, id), ne(postTargets.status, "published")));

    await appendLog({
      postId: id,
      platform: "system",
      action: "post_approved",
      message: parsed.data.publishNow
        ? `Post "${post.title}" di-approve dan langsung dipublish.`
        : `Post "${post.title}" di-approve dan dijadwalkan pada ${scheduledDate.toISOString()}.`,
    });

    let publishOutcome = null;
    if (parsed.data.publishNow) {
      publishOutcome = await publishPostById(id);
    }

    const updated = await getPostByIdWithRelations(id);
    return NextResponse.json({ post: updated, publishOutcome });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal approve post" },
      { status: 500 }
    );
  }
}
