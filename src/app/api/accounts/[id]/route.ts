import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { socialAccounts } from "@/db/schema";
import { appendLog } from "@/lib/publishers/engine";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDatabaseInitialized();
    const { id } = await context.params;
    const db = getDb();

    const [existing] = await db.select().from(socialAccounts).where(eq(socialAccounts.id, id));
    if (!existing) {
      return NextResponse.json({ error: "Akun tidak ditemukan" }, { status: 404 });
    }

    await db.delete(socialAccounts).where(eq(socialAccounts.id, id));
    await appendLog({
      platform: existing.platform,
      action: "account_disconnected",
      message: `Akun ${existing.platform} (${existing.handle}) diputuskan.`,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus akun" },
      { status: 500 }
    );
  }
}
