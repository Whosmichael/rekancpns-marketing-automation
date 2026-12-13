import { NextRequest, NextResponse } from "next/server";
import { getRecentLogs } from "@/lib/queries";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(200, Math.max(1, Number(searchParams.get("limit") || "60")));
    const logs = await getRecentLogs(limit);
    return NextResponse.json({ logs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat logs" },
      { status: 500 }
    );
  }
}
