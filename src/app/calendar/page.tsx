import Link from "next/link";
import { PenSquare } from "lucide-react";
import { CalendarClient } from "@/components/CalendarClient";
import { getPostsWithRelations } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const posts = await getPostsWithRelations();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kalender Jadwal Tayang (WIB)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Pantau distribusi jadwal konten harian RekanCPNS di semua platform.
          </p>
        </div>
        <Link
          href="/posts/new"
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 self-start sm:self-auto"
        >
          <PenSquare className="h-4 w-4" />
          Jadwalkan Post
        </Link>
      </div>

      <CalendarClient posts={posts} />
    </div>
  );
}
