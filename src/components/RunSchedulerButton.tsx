"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Loader2 } from "lucide-react";

export function RunSchedulerButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleRun() {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/cron/publish", {
        method: "POST",
        headers: { "x-internal-dashboard": "1" },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menjalankan scheduler");
      setFeedback(
        `Selesai: ${data.processedPosts} post diproses, ${data.retriedTargets} retry.`
      );
      router.refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      {feedback && <span className="text-xs text-slate-600">{feedback}</span>}
      <button
        type="button"
        onClick={handleRun}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
        Jalankan Scheduler
      </button>
    </div>
  );
}
