import { getEnv } from "@/lib/env";
import { readMediaBuffer } from "@/lib/storage";
import type { MediaAssetRow } from "@/db/schema";
import type { OAuthTokenResult, PlatformPublisher, PublishInput, PublishResult } from "./types";

const X_API_BASE = "https://api.x.com/2";

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getBasicAuthHeader(): string | null {
  const { x } = getEnv();
  if (!x.clientId || !x.clientSecret) return null;
  return `Basic ${Buffer.from(`${x.clientId}:${x.clientSecret}`).toString("base64")}`;
}

async function xFetch<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`X API error (${res.status}): ${JSON.stringify(data)}`);
  }
  return data as T;
}

async function uploadMediaToX(accessToken: string, asset: MediaAssetRow): Promise<string> {
  const buffer = await readMediaBuffer(asset.storageDriver, asset.storageKey);

  if (asset.kind === "image") {
    const form = new FormData();
    form.append("media", new Blob([new Uint8Array(buffer)], { type: asset.mimeType }), asset.filename);
    form.append("media_category", "tweet_image");

    const res = await xFetch<{ data?: { id?: string }; media_id_string?: string }>(
      `${X_API_BASE}/media/upload`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      }
    );
    const mediaId = res.data?.id || res.media_id_string;
    if (!mediaId) {
      throw new Error(`X media upload did not return media_id: ${JSON.stringify(res)}`);
    }
    return mediaId;
  }

  // Video chunked upload (INIT -> APPEND -> FINALIZE -> STATUS)
  const initBody = new URLSearchParams({
    command: "INIT",
    total_bytes: String(buffer.byteLength),
    media_type: asset.mimeType,
    media_category: "tweet_video",
  });
  const initRes = await xFetch<{ data?: { id?: string }; media_id_string?: string }>(
    `${X_API_BASE}/media/upload`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: initBody,
    }
  );
  const mediaId = initRes.data?.id || initRes.media_id_string;
  if (!mediaId) {
    throw new Error(`X video INIT failed: ${JSON.stringify(initRes)}`);
  }

  const chunkSize = 4 * 1024 * 1024;
  let segmentIndex = 0;
  for (let offset = 0; offset < buffer.byteLength; offset += chunkSize) {
    const chunk = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.byteLength));
    const form = new FormData();
    form.append("command", "APPEND");
    form.append("media_id", mediaId);
    form.append("segment_index", String(segmentIndex));
    form.append("media", new Blob([new Uint8Array(chunk)], { type: asset.mimeType }), asset.filename);
    await xFetch(`${X_API_BASE}/media/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    segmentIndex++;
  }

  const finalizeBody = new URLSearchParams({
    command: "FINALIZE",
    media_id: mediaId,
  });
  const finalizeRes = await xFetch<{
    data?: { processing_info?: { state?: string; check_after_secs?: number } };
    processing_info?: { state?: string; check_after_secs?: number };
  }>(`${X_API_BASE}/media/upload`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: finalizeBody,
  });

  let processing = finalizeRes.data?.processing_info || finalizeRes.processing_info;
  let attempts = 0;
  while (processing && processing.state !== "succeeded" && attempts < 20) {
    if (processing.state === "failed") {
      throw new Error("X video processing failed");
    }
    await sleep((processing.check_after_secs || 3) * 1000);
    const statusRes = await xFetch<{
      data?: { processing_info?: { state?: string; check_after_secs?: number } };
      processing_info?: { state?: string; check_after_secs?: number };
    }>(`${X_API_BASE}/media/upload?command=STATUS&media_id=${encodeURIComponent(mediaId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    processing = statusRes.data?.processing_info || statusRes.processing_info;
    attempts++;
  }

  return mediaId;
}

export const xPublisher: PlatformPublisher = {
  platform: "x",

  isConfigured() {
    const { x } = getEnv();
    return Boolean(x.clientId);
  },

  getAuthUrl({ state, codeChallenge, redirectUri }) {
    const { x } = getEnv();
    const params = new URLSearchParams({
      response_type: "code",
      client_id: x.clientId,
      redirect_uri: redirectUri,
      scope: "tweet.read tweet.write users.read media.write offline.access",
      state,
      code_challenge: codeChallenge || "",
      code_challenge_method: "S256",
    });
    return `https://x.com/i/oauth2/authorize?${params.toString()}`;
  },

  async exchangeCode({ code, codeVerifier, redirectUri }): Promise<OAuthTokenResult> {
    const { x } = getEnv();
    const headers: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
    };
    const basicAuth = getBasicAuthHeader();
    if (basicAuth) headers.Authorization = basicAuth;

    const body = new URLSearchParams({
      code,
      grant_type: "authorization_code",
      client_id: x.clientId,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier || "",
    });

    const tokenRes = await xFetch<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    }>(`${X_API_BASE}/oauth2/token`, { method: "POST", headers, body });

    const userRes = await xFetch<{ data: { id: string; name: string; username: string } }>(
      `${X_API_BASE}/users/me`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${tokenRes.access_token}` },
      }
    );

    return {
      accessToken: tokenRes.access_token,
      refreshToken: tokenRes.refresh_token || null,
      expiresAt: tokenRes.expires_in
        ? new Date(Date.now() + tokenRes.expires_in * 1000)
        : new Date(Date.now() + 2 * 60 * 60 * 1000),
      scopes: tokenRes.scope || "tweet.read tweet.write users.read media.write offline.access",
      platformUserId: userRes.data.id,
      accountName: userRes.data.name,
      handle: `@${userRes.data.username}`,
      metadata: {},
    };
  },

  async refreshToken({ refreshToken }) {
    if (!refreshToken) {
      throw new Error("X refresh token is missing. Please reconnect your X account.");
    }
    const { x } = getEnv();
    const headers: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
    };
    const basicAuth = getBasicAuthHeader();
    if (basicAuth) headers.Authorization = basicAuth;

    const body = new URLSearchParams({
      refresh_token: refreshToken,
      grant_type: "refresh_token",
      client_id: x.clientId,
    });

    const tokenRes = await xFetch<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    }>(`${X_API_BASE}/oauth2/token`, { method: "POST", headers, body });

    return {
      accessToken: tokenRes.access_token,
      refreshToken: tokenRes.refresh_token || refreshToken,
      expiresAt: tokenRes.expires_in
        ? new Date(Date.now() + tokenRes.expires_in * 1000)
        : new Date(Date.now() + 2 * 60 * 60 * 1000),
    };
  },

  async publish(input: PublishInput): Promise<PublishResult> {
    const cleanHandle = input.handle.replace(/^@/, "") || "rekancpns";

    if (input.dryRun) {
      const fakeId = `19${Date.now()}`;
      return {
        remotePostId: fakeId,
        remotePostUrl: `https://x.com/${cleanHandle}/status/${fakeId}`,
        dryRun: true,
        rawResponse: {
          mode: "dry_run",
          platform: "x",
          mediaCount: input.media.length,
          tweetCount: 1 + input.threadItems.length,
        },
      };
    }

    const mediaIds: string[] = [];
    for (const asset of input.media) {
      const mediaId = await uploadMediaToX(input.accessToken, asset);
      mediaIds.push(mediaId);
    }

    const firstPayload: Record<string, unknown> = { text: input.caption };
    if (mediaIds.length > 0) {
      firstPayload.media = { media_ids: mediaIds };
    }

    const firstTweet = await xFetch<{ data: { id: string; text: string } }>(`${X_API_BASE}/tweets`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(firstPayload),
    });

    let lastTweetId = firstTweet.data.id;
    const threadIds: string[] = [lastTweetId];

    for (const replyText of input.threadItems) {
      if (!replyText.trim()) continue;
      const replyTweet = await xFetch<{ data: { id: string } }>(`${X_API_BASE}/tweets`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: replyText,
          reply: { in_reply_to_tweet_id: lastTweetId },
        }),
      });
      lastTweetId = replyTweet.data.id;
      threadIds.push(lastTweetId);
    }

    return {
      remotePostId: firstTweet.data.id,
      remotePostUrl: `https://x.com/${cleanHandle}/status/${firstTweet.data.id}`,
      dryRun: false,
      rawResponse: { threadIds },
    };
  },
};
