import Link from "next/link";
import { PenSquare } from "lucide-react";
import { PostsQueueClient } from "@/components/PostsQueueClient";
import { getPostsWithRelations } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function PostsQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ status }, posts] = await Promise.all([searchParams, getPostsWithRelations()]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Queue & Approval Konten
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Review draft, approve jadwal tayang, atau retry platform yang gagal secara terpisah.
          </p>
        </div>
        <Link
          href="/posts/new"
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 self-start sm:self-auto"
        >
          <PenSquare className="h-4 w-4" />
          Buat Post Baru
        </Link>
      </div>

      <PostsQueueClient initialPosts={posts} initialStatus={status || "all"} />
    </div>
  );
}
