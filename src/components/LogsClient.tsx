"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatWibDateTime } from "@/lib/format";

interface LogEntry {
  id: string;
  postId: string | null;
  targetId: string | null;
  platform: string;
  level: "info" | "warn" | "error";
  action: string;
  message: string;
  payload: unknown;
  createdAt: string;
}

export function LogsClient({ logs }: { logs: LogEntry[] }) {
  const [levelFilter, setLevelFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("all");

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      if (levelFilter !== "all" && l.level !== levelFilter) return false;
      if (platformFilter !== "all" && l.platform !== platformFilter) return false;
      return true;
    });
  }, [logs, levelFilter, platformFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="all">Semua Level</option>
          <option value="info">INFO</option>
          <option value="warn">WARN</option>
          <option value="error">ERROR</option>
        </select>

        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="all">Semua Sumber</option>
          <option value="instagram">Instagram</option>
          <option value="threads">Threads</option>
          <option value="x">X (Twitter)</option>
          <option value="tiktok">TikTok</option>
          <option value="system">System</option>
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {filtered.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">Belum ada log yang cocok.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((log) => (
              <div key={log.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold uppercase text-[10px] ${
                        log.level === "error"
                          ? "bg-rose-100 text-rose-700"
                          : log.level === "warn"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {log.level}
                    </span>
                    <span className="font-semibold uppercase text-slate-700">{log.platform}</span>
                    <span className="font-mono text-slate-400">{log.action}</span>
                    {log.postId && (
                      <Link
                        href={`/posts/${log.postId}`}
                        className="text-indigo-600 hover:underline"
                      >
                        Buka Post →
                      </Link>
                    )}
                  </div>
                  <span className="text-slate-400">{formatWibDateTime(log.createdAt)}</span>
                </div>
                <p className="text-sm text-slate-800">{log.message}</p>
                {log.payload !== null && log.payload !== undefined && (
                  <details className="pt-1">
                    <summary className="cursor-pointer text-[11px] text-slate-500 hover:text-slate-800">
                      Lihat payload JSON
                    </summary>
                    <pre className="mt-1.5 overflow-x-auto rounded-lg bg-slate-950 p-3 text-[11px] text-slate-200">
                      {JSON.stringify(log.payload, null, 2)}
                    </pre>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
