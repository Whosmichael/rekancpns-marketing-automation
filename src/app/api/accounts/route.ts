import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { PLATFORMS, socialAccounts, type Platform } from "@/db/schema";
import { encryptToken } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { getPublisher } from "@/lib/publishers";
import { appendLog } from "@/lib/publishers/engine";
import { getSocialAccountsSafe } from "@/lib/queries";

const manualAccountSchema = z.object({
  mode: z.enum(["manual", "seed_demo"]).default("manual"),
  platform: z.enum(PLATFORMS).optional(),
  accountName: z.string().min(1).optional(),
  handle: z.string().min(1).optional(),
  platformUserId: z.string().min(1).optional(),
  accessToken: z.string().min(1).optional(),
  refreshToken: z.string().optional().nullable(),
  expiresInDays: z.number().int().positive().max(365).optional(),
});

export async function GET() {
  try {
    const accounts = await getSocialAccountsSafe();
    const env = getEnv();
    const platformConfig = Object.fromEntries(
      PLATFORMS.map((p) => [p, getPublisher(p).isConfigured()])
    ) as Record<Platform, boolean>;

    return NextResponse.json({
      accounts,
      platformConfig,
      dryRunMode: env.dryRunMode,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat akun" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await request.json();
    const parsed = manualAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Input tidak valid", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = getDb();
    const now = new Date();

    // Seed all 4 demo accounts for Dry-Run testing
    if (parsed.data.mode === "seed_demo") {
      const demos: Array<{ platform: Platform; accountName: string; handle: string; uid: string }> = [
        { platform: "instagram", accountName: "RekanCPNS Official", handle: "@rekancpns", uid: "demo_ig_1001" },
        { platform: "threads", accountName: "RekanCPNS Threads", handle: "@rekancpns", uid: "demo_th_1002" },
        { platform: "x", accountName: "RekanCPNS", handle: "@rekancpns", uid: "demo_x_1003" },
        { platform: "tiktok", accountName: "RekanCPNS TikTok", handle: "@rekancpns", uid: "demo_tt_1004" },
      ];

      const existing = await db.select().from(socialAccounts);
      const existingPlatforms = new Set(existing.map((a) => a.platform));
      let created = 0;

      for (const demo of demos) {
        if (existingPlatforms.has(demo.platform)) continue;
        await db.insert(socialAccounts).values({
          id: crypto.randomUUID(),
          platform: demo.platform,
          accountName: demo.accountName,
          handle: demo.handle,
          platformUserId: demo.uid,
          accessTokenEnc: encryptToken(`demo_access_token_${demo.platform}`),
          refreshTokenEnc: encryptToken(`demo_refresh_token_${demo.platform}`),
          tokenExpiresAt: new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000),
          scopes: "demo_dry_run",
          metadataJson: JSON.stringify({ isDemoAccount: true }),
          status: "active",
          createdAt: now,
          updatedAt: now,
        });
        created++;
      }

      await appendLog({
        platform: "system",
        action: "seed_demo_accounts",
        message: `Membuat ${created} akun demo untuk simulasi Dry-Run.`,
      });

      const accounts = await getSocialAccountsSafe();
      return NextResponse.json({ created, accounts }, { status: 201 });
    }

    // Manual connection
    const { platform, accountName, handle, platformUserId, accessToken, refreshToken, expiresInDays } =
      parsed.data;

    if (!platform || !accountName || !handle || !platformUserId || !accessToken) {
      return NextResponse.json(
        { error: "Semua field wajib diisi untuk koneksi manual." },
        { status: 400 }
      );
    }

    const formattedHandle = handle.startsWith("@") ? handle : `@${handle}`;
    const existing = await db
      .select()
      .from(socialAccounts)
      .where(eq(socialAccounts.platform, platform));

    const matching = existing.find((a) => a.platformUserId === platformUserId);
    const expiresAt = expiresInDays
      ? new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000)
      : new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

    if (matching) {
      await db
        .update(socialAccounts)
        .set({
          accountName,
          handle: formattedHandle,
          accessTokenEnc: encryptToken(accessToken),
          refreshTokenEnc: refreshToken ? encryptToken(refreshToken) : null,
          tokenExpiresAt: expiresAt,
          status: "active",
          metadataJson: JSON.stringify({ connectionMethod: "manual" }),
          updatedAt: now,
        })
        .where(eq(socialAccounts.id, matching.id));
    } else {
      await db.insert(socialAccounts).values({
        id: crypto.randomUUID(),
        platform,
        accountName,
        handle: formattedHandle,
        platformUserId,
        accessTokenEnc: encryptToken(accessToken),
        refreshTokenEnc: refreshToken ? encryptToken(refreshToken) : null,
        tokenExpiresAt: expiresAt,
        scopes: "manual",
        metadataJson: JSON.stringify({ connectionMethod: "manual" }),
        status: "active",
        createdAt: now,
        updatedAt: now,
      });
    }

    await appendLog({
      platform,
      action: "account_connected_manual",
      message: `Akun ${platform} (${formattedHandle}) terhubung secara manual.`,
    });

    const accounts = await getSocialAccountsSafe();
    return NextResponse.json({ accounts }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan akun" },
      { status: 500 }
    );
  }
}
