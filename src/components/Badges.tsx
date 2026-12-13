import type { Platform, PostStatus, TargetStatus } from "@/db/schema";
import { PLATFORM_STYLES, POST_STATUS_LABELS, TARGET_STATUS_LABELS } from "@/lib/format";

export function PlatformBadge({
  platform,
  compact = false,
}: {
  platform: Platform;
  compact?: boolean;
}) {
  const style = PLATFORM_STYLES[platform];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
      {compact ? (platform === "x" ? "X" : style.label) : style.label}
    </span>
  );
}

export function PostStatusBadge({ status }: { status: PostStatus }) {
  const info = POST_STATUS_LABELS[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${info.className}`}
    >
      {info.label}
    </span>
  );
}

export function TargetStatusBadge({ status }: { status: TargetStatus }) {
  const info = TARGET_STATUS_LABELS[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${info.className}`}
    >
      {info.label}
    </span>
  );
}
