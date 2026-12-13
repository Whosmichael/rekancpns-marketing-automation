import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { postTargets, posts } from "@/db/schema";
import { appendLog } from "@/lib/publishers/engine";
import { getPostByIdWithRelations } from "@/lib/queries";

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
    const body = rawBody ? (JSON.parse(rawBody) as { reason?: string }) : {};
    const now = new Date();
    const nextNotes = body.reason
      ? `${post.notes ? `${post.notes}\n` : ""}[Revisi]: ${body.reason}`
      : post.notes;

    await db
      .update(posts)
      .set({
        status: "draft",
        approvedAt: null,
        notes: nextNotes,
        updatedAt: now,
      })
      .where(eq(posts.id, id));

    await db
      .update(postTargets)
      .set({ status: "pending", updatedAt: now })
      .where(and(eq(postTargets.postId, id), ne(postTargets.status, "published")));

    await appendLog({
      postId: id,
      platform: "system",
      action: "post_returned_to_draft",
      message: `Post "${post.title}" dikembalikan ke draft.${body.reason ? ` Catatan: ${body.reason}` : ""}`,
    });

    const updated = await getPostByIdWithRelations(id);
    return NextResponse.json({ post: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengembalikan post ke draft" },
      { status: 500 }
    );
  }
}
