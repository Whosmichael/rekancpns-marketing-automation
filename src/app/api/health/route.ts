import { NextResponse } from "next/server";
import { getDashboardSummary } from "@/lib/queries";

export async function GET() {
  try {
    const summary = await getDashboardSummary();
    return NextResponse.json({
      ok: true,
      dryRunMode: summary.dryRunMode,
      storageDriver: summary.storageDriver,
      publicBaseUrl: summary.publicBaseUrl,
      platformConfig: summary.platformConfig,
      worker: summary.worker,
      counts: summary.counts,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Health check failed" },
      { status: 500 }
    );
  }
}
