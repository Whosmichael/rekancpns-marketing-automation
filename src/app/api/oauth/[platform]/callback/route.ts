import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { ensureDatabaseInitialized, getDb } from "@/db";
import { oauthStates, PLATFORMS, socialAccounts, type Platform } from "@/db/schema";
import { encryptToken } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { getPublisher } from "@/lib/publishers";
import { appendLog } from "@/lib/publishers/engine";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ platform: string }> }
) {
  const env = getEnv();
  const redirectError = (message: string) =>
    NextResponse.redirect(`${env.appBaseUrl}/accounts?error=${encodeURIComponent(message)}`);

  try {
    const { platform } = await context.params;
    if (!PLATFORMS.includes(platform as Platform)) {
      return redirectError("Platform tidak dikenal");
    }
    const typedPlatform = platform as Platform;

    const url = new URL(request.url);
    const errorParam = url.searchParams.get("error_description") || url.searchParams.get("error");
    if (errorParam) {
      return redirectError(`OAuth dibatalkan (${typedPlatform}): ${errorParam}`);
    }

    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) {
      return redirectError("Parameter code atau state tidak lengkap dari callback OAuth.");
    }

    await ensureDatabaseInitialized();
    const db = getDb();

    const [savedState] = await db
      .select()
      .from(oauthStates)
      .where(and(eq(oauthStates.state, state), eq(oauthStates.platform, typedPlatform)));

    if (!savedState || savedState.expiresAt.getTime() < Date.now()) {
      return redirectError("OAuth state tidak valid atau sudah kedaluwarsa. Silakan coba lagi.");
    }

    await db.delete(oauthStates).where(eq(oauthStates.state, state));

    const publisher = getPublisher(typedPlatform);
    const redirectUri = `${env.appBaseUrl}/api/oauth/${typedPlatform}/callback`;
    const tokenResult = await publisher.exchangeCode({
      code,
      codeVerifier: savedState.codeVerifier,
      redirectUri,
    });

    const now = new Date();
    const existing = await db
      .select()
      .from(socialAccounts)
      .where(
        and(
          eq(socialAccounts.platform, typedPlatform),
          eq(socialAccounts.platformUserId, tokenResult.platformUserId)
        )
      );

    if (existing[0]) {
      await db
        .update(socialAccounts)
        .set({
          accountName: tokenResult.accountName,
          handle: tokenResult.handle,
          accessTokenEnc: encryptToken(tokenResult.accessToken),
          refreshTokenEnc: tokenResult.refreshToken ? encryptToken(tokenResult.refreshToken) : null,
          tokenExpiresAt: tokenResult.expiresAt ?? null,
          scopes: tokenResult.scopes,
          metadataJson: JSON.stringify(tokenResult.metadata || {}),
          status: "active",
          updatedAt: now,
        })
        .where(eq(socialAccounts.id, existing[0].id));
    } else {
      await db.insert(socialAccounts).values({
        id: crypto.randomUUID(),
        platform: typedPlatform,
        accountName: tokenResult.accountName,
        handle: tokenResult.handle,
        platformUserId: tokenResult.platformUserId,
        accessTokenEnc: encryptToken(tokenResult.accessToken),
        refreshTokenEnc: tokenResult.refreshToken ? encryptToken(tokenResult.refreshToken) : null,
        tokenExpiresAt: tokenResult.expiresAt ?? null,
        scopes: tokenResult.scopes,
        metadataJson: JSON.stringify(tokenResult.metadata || {}),
        status: "active",
        createdAt: now,
        updatedAt: now,
      });
    }

    await appendLog({
      platform: typedPlatform,
      action: "account_connected_oauth",
      message: `Akun ${typedPlatform} (${tokenResult.handle}) berhasil dihubungkan via OAuth.`,
    });

    return NextResponse.redirect(
      `${env.appBaseUrl}/accounts?connected=${encodeURIComponent(typedPlatform)}`
    );
  } catch (err) {
    return redirectError(err instanceof Error ? err.message : "Callback OAuth gagal");
  }
}
