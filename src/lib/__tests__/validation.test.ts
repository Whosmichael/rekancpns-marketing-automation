import { describe, expect, it } from "vitest";
import { hasBlockingErrors, validateTargetForPlatform } from "@/lib/publishers/validation";

describe("platform pre-flight validation", () => {
  it("rejects text-only post on Instagram and TikTok", () => {
    const igIssues = validateTargetForPlatform({
      platform: "instagram",
      caption: "Halo pejuang CPNS!",
      media: [],
      dryRun: true,
    });
    expect(hasBlockingErrors(igIssues)).toBe(true);
    expect(igIssues.some((i) => i.code === "IG_MEDIA_REQUIRED")).toBe(true);

    const ttIssues = validateTargetForPlatform({
      platform: "tiktok",
      caption: "Halo pejuang CPNS!",
      media: [],
      dryRun: true,
    });
    expect(hasBlockingErrors(ttIssues)).toBe(true);
    expect(ttIssues.some((i) => i.code === "TIKTOK_MEDIA_REQUIRED")).toBe(true);
  });

  it("allows text-only thread on X and Threads within limits", () => {
    const xIssues = validateTargetForPlatform({
      platform: "x",
      caption: "Soal TIU hari ini: semua ASN adalah pekerja keras.",
      threadItems: ["Pembahasan singkat di balasan #2!"],
      media: [],
      dryRun: false,
    });
    expect(hasBlockingErrors(xIssues)).toBe(false);

    const thIssues = validateTargetForPlatform({
      platform: "threads",
      caption: "Tips belajar TWK 30 menit sehari bareng RekanCPNS.",
      threadItems: ["Lanjutan tips #2"],
      media: [],
      dryRun: false,
    });
    expect(hasBlockingErrors(thIssues)).toBe(false);
  });

  it("enforces X 280 char limit and max 4 images", () => {
    const longText = "a".repeat(285);
    const issues = validateTargetForPlatform({
      platform: "x",
      caption: longText,
      media: [1, 2, 3, 4, 5].map((n) => ({
        kind: "image" as const,
        publicUrl: `https://media.rekancpns.com/img-${n}.png`,
      })),
      dryRun: true,
    });

    expect(issues.some((i) => i.code === "CAPTION_TOO_LONG")).toBe(true);
    expect(issues.some((i) => i.code === "X_IMAGE_LIMIT")).toBe(true);
  });

  it("requires public HTTPS media URLs for Instagram & Threads in live mode", () => {
    const igIssues = validateTargetForPlatform({
      platform: "instagram",
      caption: "Carousel soal SKD",
      media: [{ kind: "image", publicUrl: "http://localhost:3000/api/media/slide1.png" }],
      dryRun: false,
    });
    expect(igIssues.some((i) => i.code === "PUBLIC_URL_REQUIRED")).toBe(true);

    const igPublicIssues = validateTargetForPlatform({
      platform: "instagram",
      caption: "Carousel soal SKD",
      media: [{ kind: "image", publicUrl: "https://media.rekancpns.com/slide1.png" }],
      dryRun: false,
    });
    expect(hasBlockingErrors(igPublicIssues)).toBe(false);
  });

  it("warns when TikTok privacy level is PUBLIC_TO_EVERYONE", () => {
    const ttIssues = validateTargetForPlatform({
      platform: "tiktok",
      caption: "Video pembahasan TIU",
      media: [{ kind: "video", publicUrl: "http://localhost:3000/api/media/clip.mp4" }],
      options: { tiktokPrivacyLevel: "PUBLIC_TO_EVERYONE" },
      dryRun: false,
    });
    expect(hasBlockingErrors(ttIssues)).toBe(false);
    expect(ttIssues.some((i) => i.level === "warning" && i.code === "TIKTOK_AUDIT_WARNING")).toBe(
      true
    );
  });
});
