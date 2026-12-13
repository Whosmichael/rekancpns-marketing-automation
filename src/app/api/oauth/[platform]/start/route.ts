import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { oauthStates, PLATFORMS, type Platform } from "@/db/schema";
import { generatePkcePair, generateRandomToken } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { getPublisher } from "@/lib/publishers";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ platform: string }> }
) {
  try {
    const { platform } = await context.params;
    if (!PLATFORMS.includes(platform as Platform)) {
      return NextResponse.json({ error: "Platform tidak dikenal" }, { status: 400 });
    }

    const typedPlatform = platform as Platform;
    const publisher = getPublisher(typedPlatform);
    const env = getEnv();

    if (!publisher.isConfigured()) {
      return NextResponse.redirect(
        `${env.appBaseUrl}/accounts?error=${encodeURIComponent(
          `Credentials OAuth untuk ${typedPlatform} belum diisi di .env. Cek docs/PLATFORM_SETUP.md.`
        )}`
      );
    }

    await ensureDatabaseInitialized();
    const db = getDb();

    const state = generateRandomToken(20);
    const pkce = typedPlatform === "x" ? generatePkcePair() : null;
    const now = new Date();

    await db.insert(oauthStates).values({
      state,
      platform: typedPlatform,
      codeVerifier: pkce?.codeVerifier ?? null,
      expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      createdAt: now,
    });

    const redirectUri = `${env.appBaseUrl}/api/oauth/${typedPlatform}/callback`;
    const authUrl = publisher.getAuthUrl({
      state,
      codeChallenge: pkce?.codeChallenge,
      redirectUri,
    });

    return NextResponse.redirect(authUrl);
  } catch (err) {
    const env = getEnv();
    return NextResponse.redirect(
      `${env.appBaseUrl}/accounts?error=${encodeURIComponent(
        err instanceof Error ? err.message : "OAuth start gagal"
      )}`
    );
  }
}
