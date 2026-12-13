import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PostComposer } from "@/components/PostComposer";
import { getEnv } from "@/lib/env";
import { getPostByIdWithRelations, getSocialAccountsSafe } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function EditPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [post, accounts] = await Promise.all([
    getPostByIdWithRelations(id),
    getSocialAccountsSafe(),
  ]);
  if (!post) notFound();

  const env = getEnv();

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/posts"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Queue
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{post.title}</h1>
        <p className="text-sm text-slate-500 mt-1">
          Edit konten, periksa status pengiriman tiap platform, atau retry target yang gagal.
        </p>
      </div>

      <PostComposer accounts={accounts} dryRunMode={env.dryRunMode} initialPost={post} />
    </div>
  );
}
