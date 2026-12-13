import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { posts } from "@/db/schema";
import { publishPostById, publishTargetById } from "@/lib/publishers/engine";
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
    const body = rawBody
      ? (JSON.parse(rawBody) as { onlyFailed?: boolean; targetId?: string })
      : {};

    let outcome: unknown;
    if (body.targetId) {
      outcome = await publishTargetById(body.targetId);
    } else {
      outcome = await publishPostById(id, { onlyFailed: Boolean(body.onlyFailed) });
    }

    const updated = await getPostByIdWithRelations(id);
    return NextResponse.json({ post: updated, outcome });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mempublish post" },
      { status: 500 }
    );
  }
}
