import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { processDuePosts } from "@/lib/publishers/engine";

export async function POST(request: NextRequest) {
  try {
    const env = getEnv();
    const authHeader = request.headers.get("authorization");
    const isInternalTrigger = request.headers.get("x-internal-dashboard") === "1";

    if (!isInternalTrigger && env.cronSecret) {
      if (authHeader !== `Bearer ${env.cronSecret}`) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const result = await processDuePosts();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Cron publish gagal" },
      { status: 500 }
    );
  }
}
