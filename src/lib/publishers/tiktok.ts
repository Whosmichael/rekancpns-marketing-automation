import { getEnv } from "@/lib/env";
import { readMediaBuffer } from "@/lib/storage";
import type { OAuthTokenResult, PlatformPublisher, PublishInput, PublishResult } from "./types";

const TIKTOK_API_BASE = "https://open.tiktokapis.com/v2";

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tiktokFetch<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T & {
    error?: { code?: string; message?: string };
    error_description?: string;
  };
  const errCode = data?.error?.code;
  if (!res.ok || (errCode && errCode !== "ok")) {
    throw new Error(
      `TikTok API error (${res.status}): ${data?.error?.message || data?.error_description || JSON.stringify(data)}`
    );
  }
  return data;
}

async function pollTikTokStatus(
  accessToken: string,
  publishId: string,
  maxAttempts = 20
): Promise<{ status: string; publicPostId?: string }> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const statusRes = await tiktokFetch<{
      data: { status: string; publicaly_available_post_id?: string[]; fail_reason?: string };
    }>(`${TIKTOK_API_BASE}/post/publish/status/fetch/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({ publish_id: publishId }),
    });

    const status = statusRes.data.status;
    if (status === "PUBLISH_COMPLETE" || status === "SEND_TO_USER_INBOX") {
      return {
        status,
        publicPostId: statusRes.data.publicaly_available_post_id?.[0],
      };
    }
    if (status === "FAILED") {
      throw new Error(`TikTok publish failed: ${statusRes.data.fail_reason || "Unknown error"}`);
    }
    await sleep(3000);
  }
  return { status: "PROCESSING_UPLOAD" };
}

export const tiktokPublisher: PlatformPublisher = {
  platform: "tiktok",

  isConfigured() {
    const { tiktok } = getEnv();
    return Boolean(tiktok.clientKey && tiktok.clientSecret);
  },

  getAuthUrl({ state, redirectUri }) {
    const { tiktok } = getEnv();
    const params = new URLSearchParams({
      client_key: tiktok.clientKey,
      scope: "user.info.basic,video.publish,video.upload",
      response_type: "code",
      redirect_uri: redirectUri,
      state,
    });
    return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
  },

  async exchangeCode({ code, redirectUri }): Promise<OAuthTokenResult> {
    const { tiktok } = getEnv();
    const body = new URLSearchParams({
      client_key: tiktok.clientKey,
      client_secret: tiktok.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    });

    const tokenRes = await tiktokFetch<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      open_id: string;
      scope?: string;
    }>(`${TIKTOK_API_BASE}/oauth/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    const userRes = await tiktokFetch<{
      data: { user: { open_id: string; display_name?: string; username?: string } };
    }>(`${TIKTOK_API_BASE}/user/info/?fields=open_id,display_name,username`, {
      method: "GET",
      headers: { Authorization: `Bearer ${tokenRes.access_token}` },
    });

    const user = userRes.data.user;
    return {
      accessToken: tokenRes.access_token,
      refreshToken: tokenRes.refresh_token || null,
      expiresAt: tokenRes.expires_in
        ? new Date(Date.now() + tokenRes.expires_in * 1000)
        : new Date(Date.now() + 24 * 60 * 60 * 1000),
      scopes: tokenRes.scope || "user.info.basic,video.publish,video.upload",
      platformUserId: user.open_id || tokenRes.open_id,
      accountName: user.display_name || user.username || "TikTok Account",
      handle: user.username ? `@${user.username}` : user.open_id,
      metadata: {},
    };
  },

  async refreshToken({ refreshToken }) {
    if (!refreshToken) {
      throw new Error("TikTok refresh token is missing. Please reconnect your TikTok account.");
    }
    const { tiktok } = getEnv();
    const body = new URLSearchParams({
      client_key: tiktok.clientKey,
      client_secret: tiktok.clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    const res = await tiktokFetch<{
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    }>(`${TIKTOK_API_BASE}/oauth/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    return {
      accessToken: res.access_token,
      refreshToken: res.refresh_token || refreshToken,
      expiresAt: res.expires_in
        ? new Date(Date.now() + res.expires_in * 1000)
        : new Date(Date.now() + 24 * 60 * 60 * 1000),
    };
  },

  async publish(input: PublishInput): Promise<PublishResult> {
    const cleanHandle = input.handle.replace(/^@/, "") || "rekancpns";
    const privacyLevel = input.options.tiktokPrivacyLevel || "SELF_ONLY";
    const postMode = input.options.tiktokPostMode || "DIRECT_POST";

    if (input.dryRun) {
      const fakeId = `tt_dry_${Date.now()}`;
      return {
        remotePostId: fakeId,
        remotePostUrl: `https://www.tiktok.com/@${cleanHandle}/video/${fakeId}`,
        dryRun: true,
        rawResponse: {
          mode: "dry_run",
          platform: "tiktok",
          mediaCount: input.media.length,
          privacyLevel,
          postMode,
        },
      };
    }

    // 1. Query creator info (required by TikTok API guidelines)
    await tiktokFetch(`${TIKTOK_API_BASE}/post/publish/creator_info/query/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({}),
    });

    const isVideo = input.media[0]?.kind === "video";

    if (isVideo) {
      const asset = input.media[0];
      const buffer = await readMediaBuffer(asset.storageDriver, asset.storageKey);
      const videoSize = buffer.byteLength;
      const chunkSize = Math.min(videoSize, 10 * 1024 * 1024);
      const totalChunkCount = Math.max(1, Math.floor(videoSize / chunkSize));

      const endpoint =
        postMode === "MEDIA_UPLOAD"
          ? `${TIKTOK_API_BASE}/post/publish/inbox/video/init/`
          : `${TIKTOK_API_BASE}/post/publish/video/init/`;

      const initPayload =
        postMode === "MEDIA_UPLOAD"
          ? {
              source_info: {
                source: "FILE_UPLOAD",
                video_size: videoSize,
                chunk_size: chunkSize,
                total_chunk_count: totalChunkCount,
              },
            }
          : {
              post_info: {
                title: input.caption.slice(0, 2200),
                privacy_level: privacyLevel,
                disable_duet: Boolean(input.options.tiktokDisableDuet),
                disable_comment: Boolean(input.options.tiktokDisableComment),
                disable_stitch: Boolean(input.options.tiktokDisableStitch),
              },
              source_info: {
                source: "FILE_UPLOAD",
                video_size: videoSize,
                chunk_size: chunkSize,
                total_chunk_count: totalChunkCount,
              },
            };

      const initRes = await tiktokFetch<{ data: { publish_id: string; upload_url: string } }>(
        endpoint,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${input.accessToken}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
          body: JSON.stringify(initPayload),
        }
      );

      // Upload video chunks directly to TikTok upload_url
      for (let i = 0; i < totalChunkCount; i++) {
        const start = i * chunkSize;
        const end = i === totalChunkCount - 1 ? videoSize : start + chunkSize;
        const chunk = buffer.subarray(start, end);
        const putRes = await fetch(initRes.data.upload_url, {
          method: "PUT",
          headers: {
            "Content-Type": asset.mimeType || "video/mp4",
            "Content-Length": String(chunk.byteLength),
            "Content-Range": `bytes ${start}-${end - 1}/${videoSize}`,
          },
          body: new Uint8Array(chunk),
        });
        if (!putRes.ok) {
          throw new Error(`TikTok video chunk upload failed (${putRes.status})`);
        }
      }

      const finalStatus = await pollTikTokStatus(input.accessToken, initRes.data.publish_id);
      return {
        remotePostId: finalStatus.publicPostId || initRes.data.publish_id,
        remotePostUrl: finalStatus.publicPostId
          ? `https://www.tiktok.com/@${cleanHandle}/video/${finalStatus.publicPostId}`
          : undefined,
        dryRun: false,
        rawResponse: { publishId: initRes.data.publish_id, ...finalStatus },
      };
    }

    // Photo Carousel Mode (PULL_FROM_URL)
    const initRes = await tiktokFetch<{ data: { publish_id: string } }>(
      `${TIKTOK_API_BASE}/post/publish/content/init/`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify({
          media_type: "PHOTO",
          post_mode: postMode,
          post_info: {
            title: (input.options.tiktokPhotoTitle || input.caption.split("\n")[0] || "RekanCPNS").slice(0, 90),
            description: input.caption.slice(0, 2200),
            privacy_level: privacyLevel,
            disable_comment: Boolean(input.options.tiktokDisableComment),
            auto_add_music: true,
          },
          source_info: {
            source: "PULL_FROM_URL",
            photo_cover_index: 0,
            photo_images: input.media.map((m) => m.publicUrl),
          },
        }),
      }
    );

    const finalStatus = await pollTikTokStatus(input.accessToken, initRes.data.publish_id);
    return {
      remotePostId: finalStatus.publicPostId || initRes.data.publish_id,
      remotePostUrl: finalStatus.publicPostId
        ? `https://www.tiktok.com/@${cleanHandle}/photo/${finalStatus.publicPostId}`
        : undefined,
      dryRun: false,
      rawResponse: { publishId: initRes.data.publish_id, ...finalStatus },
    };
  },
};
