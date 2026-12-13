import { LogsClient } from "@/components/LogsClient";
import { getRecentLogs } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function LogsPage() {
  const logs = await getRecentLogs(120);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Publish Logs</h1>
        <p className="text-sm text-slate-500 mt-1">
          Riwayat eksekusi auto-posting, token refresh, dan respons API dari tiap platform.
        </p>
      </div>

      <LogsClient logs={logs} />
    </div>
  );
}
