import { AccountsClient } from "@/components/AccountsClient";
import { PLATFORMS, type Platform } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { getPublisher } from "@/lib/publishers";
import { getSocialAccountsSafe } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const [params, accounts] = await Promise.all([searchParams, getSocialAccountsSafe()]);
  const env = getEnv();
  const platformConfig = Object.fromEntries(
    PLATFORMS.map((p) => [p, getPublisher(p).isConfigured()])
  ) as Record<Platform, boolean>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Akun Sosial Media
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Hubungkan akun resmi Instagram, Threads, X (Twitter), dan TikTok via Direct Official API.
          Lihat <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs">docs/PLATFORM_SETUP.md</code>{" "}
          untuk panduan setup Developer App.
        </p>
      </div>

      <AccountsClient
        accounts={accounts}
        platformConfig={platformConfig}
        dryRunMode={env.dryRunMode}
        flashConnected={params.connected}
        flashError={params.error}
      />
    </div>
  );
}
