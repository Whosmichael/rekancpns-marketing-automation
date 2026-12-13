import { PostComposer } from "@/components/PostComposer";
import { getEnv } from "@/lib/env";
import { getSocialAccountsSafe } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function NewPostPage() {
  const [accounts, env] = await Promise.all([getSocialAccountsSafe(), Promise.resolve(getEnv())]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Buat Post Baru</h1>
        <p className="text-sm text-slate-500 mt-1">
          Upload konten RekanCPNS, sesuaikan caption per platform, lalu ajukan approval atau
          jadwalkan otomatis.
        </p>
      </div>
      <PostComposer accounts={accounts} dryRunMode={env.dryRunMode} />
    </div>
  );
}
