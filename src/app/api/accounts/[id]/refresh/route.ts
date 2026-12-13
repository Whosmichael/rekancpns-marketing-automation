import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { socialAccounts } from "@/db/schema";
import { ensureFreshAccountTokens } from "@/lib/publishers/engine";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseInitialized();
    const { id } = await context.params;
    const db = getDb();

    const [account] = await db.select().from(socialAccounts).where(eq(socialAccounts.id, id));
    if (!account) {
      return NextResponse.json({ error: "Akun tidak ditemukan" }, { status: 404 });
    }

    await ensureFreshAccountTokens(account, true);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal refresh token" },
      { status: 400 }
    );
  }
}
