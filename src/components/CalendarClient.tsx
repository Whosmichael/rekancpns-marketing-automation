"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PLATFORM_STYLES } from "@/lib/format";
import type { PostWithRelations } from "@/lib/queries";

const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function getWibDateKey(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${d}`;
}

function getWibTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export function CalendarClient({ posts }: { posts: PostWithRelations[] }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-indexed

  const postsByDate = useMemo(() => {
    const map = new Map<string, PostWithRelations[]>();
    for (const post of posts) {
      const refIso = post.scheduledAt || post.createdAt;
      const key = getWibDateKey(refIso);
      const list = map.get(key) || [];
      list.push(post);
      map.set(key, list);
    }
    return map;
  }, [posts]);

  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayKey = getWibDateKey(now.toISOString());

  const cells: Array<{ day: number | null; key: string }> = [];
  for (let i = 0; i < firstDayOfMonth; i++) {
    cells.push({ day: null, key: `empty-${i}` });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ day: d, key });
  }

  const monthLabel = new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month, 1));

  function prevMonth() {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
      {/* Calendar Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
        <h2 className="font-semibold text-slate-900 capitalize">{monthLabel}</h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={prevMonth}
            className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setYear(now.getFullYear());
              setMonth(now.getMonth());
            }}
            className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50"
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={nextMonth}
            className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Day labels */}
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-medium text-slate-500">
        {DAYS.map((day) => (
          <div key={day} className="py-2">
            {day}
          </div>
        ))}
      </div>

      {/* Grid */}
      <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
        {cells.map((cell) => {
          const dayPosts = cell.day ? postsByDate.get(cell.key) || [] : [];
          const isToday = cell.key === todayKey;

          return (
            <div
              key={cell.key}
              className={`min-h-[112px] p-2 ${cell.day ? "bg-white" : "bg-slate-50/50"}`}
            >
              {cell.day && (
                <>
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                        isToday ? "bg-indigo-600 text-white" : "text-slate-700"
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayPosts.length > 0 && (
                      <span className="text-[10px] text-slate-400">{dayPosts.length} post</span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {dayPosts.slice(0, 3).map((post) => (
                      <Link
                        key={post.id}
                        href={`/posts/${post.id}`}
                        className={`block rounded-md px-1.5 py-1 text-[11px] truncate border transition-colors ${
                          post.status === "published"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : post.status === "scheduled"
                              ? "bg-indigo-50 border-indigo-200 text-indigo-900"
                              : post.status === "pending_approval"
                                ? "bg-amber-50 border-amber-200 text-amber-900"
                                : "bg-slate-50 border-slate-200 text-slate-700"
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[10px] opacity-75">
                            {getWibTime(post.scheduledAt || post.createdAt)}
                          </span>
                          <span className="truncate font-medium">{post.title}</span>
                        </div>
                        <div className="flex gap-1 mt-0.5">
                          {post.targets.map((t) => (
                            <span
                              key={t.id}
                              className={`h-1.5 w-1.5 rounded-full ${PLATFORM_STYLES[t.platform].dotClass}`}
                              title={t.platform}
                            />
                          ))}
                        </div>
                      </Link>
                    ))}
                    {dayPosts.length > 3 && (
                      <div className="text-[10px] text-slate-400 pl-1">
                        +{dayPosts.length - 3} lainnya
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
