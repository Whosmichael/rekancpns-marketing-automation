import { getEnv } from "@/lib/env";
import type { OAuthTokenResult, PlatformPublisher, PublishInput, PublishResult } from "./types";

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function metaFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T & { error?: { message?: string; code?: number } };
  if (!res.ok || data?.error) {
    throw new Error(
      `Instagram API error (${res.status}): ${data?.error?.message || JSON.stringify(data)}`
    );
  }
  return data;
}

async function waitForContainerReady(
  graphBase: string,
  containerId: string,
  accessToken: string,
  maxAttempts = 20
): Promise<void> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const statusUrl = `${graphBase}/${containerId}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`;
    const status = await metaFetch<{ status_code?: string; status?: string }>(statusUrl);
    if (status.status_code === "FINISHED" || status.status_code === "PUBLISHED") {
      return;
    }
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error(`Instagram media container failed: ${status.status || status.status_code}`);
    }
    await sleep(3000);
  }
  throw new Error("Instagram media container timed out waiting for processing");
}

export const instagramPublisher: PlatformPublisher = {
  platform: "instagram",

  isConfigured() {
    const { meta } = getEnv();
    return Boolean(meta.appId && meta.appSecret);
  },

  getAuthUrl({ state, redirectUri }) {
    const { meta } = getEnv();
    const scopes = [
      "instagram_basic",
      "instagram_content_publish",
      "pages_show_list",
      "pages_read_engagement",
    ].join(",");
    const params = new URLSearchParams({
      client_id: meta.appId,
      redirect_uri: redirectUri,
      state,
      scope: scopes,
      response_type: "code",
    });
    return `https://www.facebook.com/${meta.graphVersion}/dialog/oauth?${params.toString()}`;
  },

  async exchangeCode({ code, redirectUri }): Promise<OAuthTokenResult> {
    const { meta } = getEnv();
    const graphBase = `https://graph.facebook.com/${meta.graphVersion}`;

    // 1. Exchange code for short-lived token
    const tokenParams = new URLSearchParams({
      client_id: meta.appId,
      client_secret: meta.appSecret,
      redirect_uri: redirectUri,
      code,
    });
    const shortToken = await metaFetch<{ access_token: string }>(
      `${graphBase}/oauth/access_token?${tokenParams.toString()}`
    );

    // 2. Exchange for 60-day long-lived user token
    const llParams = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: meta.appId,
      client_secret: meta.appSecret,
      fb_exchange_token: shortToken.access_token,
    });
    const longToken = await metaFetch<{ access_token: string; expires_in?: number }>(
      `${graphBase}/oauth/access_token?${llParams.toString()}`
    );

    // 3. Find Facebook Page linked to Instagram Business Account
    const pages = await metaFetch<{
      data: Array<{
        id: string;
        name: string;
        instagram_business_account?: { id: string; username?: string; name?: string };
      }>;
    }>(
      `${graphBase}/me/accounts?fields=id,name,instagram_business_account{id,username,name}&access_token=${encodeURIComponent(longToken.access_token)}`
    );

    const linkedPage = pages.data.find((p) => p.instagram_business_account?.id);
    if (!linkedPage?.instagram_business_account) {
      throw new Error(
        "Tidak ditemukan Instagram Business/Creator Account yang terhubung ke Facebook Page akun ini."
      );
    }

    const ig = linkedPage.instagram_business_account;
    const expiresAt = longToken.expires_in
      ? new Date(Date.now() + longToken.expires_in * 1000)
      : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);

    return {
      accessToken: longToken.access_token,
      refreshToken: null,
      expiresAt,
      scopes: "instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement",
      platformUserId: ig.id,
      accountName: ig.name || linkedPage.name,
      handle: ig.username ? `@${ig.username}` : ig.id,
      metadata: {
        facebookPageId: linkedPage.id,
        facebookPageName: linkedPage.name,
      },
    };
  },

  async refreshToken({ accessToken }) {
    const { meta } = getEnv();
    const graphBase = `https://graph.facebook.com/${meta.graphVersion}`;
    const params = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: meta.appId,
      client_secret: meta.appSecret,
      fb_exchange_token: accessToken,
    });
    const refreshed = await metaFetch<{ access_token: string; expires_in?: number }>(
      `${graphBase}/oauth/access_token?${params.toString()}`
    );
    return {
      accessToken: refreshed.access_token,
      expiresAt: refreshed.expires_in
        ? new Date(Date.now() + refreshed.expires_in * 1000)
        : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
    };
  },

  async publish(input: PublishInput): Promise<PublishResult> {
    if (input.dryRun) {
      const fakeId = `ig_dry_${Date.now()}`;
      return {
        remotePostId: fakeId,
        remotePostUrl: `https://www.instagram.com/p/${fakeId}/`,
        dryRun: true,
        rawResponse: {
          mode: "dry_run",
          platform: "instagram",
          mediaCount: input.media.length,
          format: input.options.instagramFormat || (input.media.length > 1 ? "carousel" : "feed"),
        },
      };
    }

    const { meta } = getEnv();
    const graphBase = `https://graph.facebook.com/${meta.graphVersion}`;
    const igUserId = input.platformUserId;
    let creationId: string;

    if (input.media.length === 1) {
      const item = input.media[0];
      const body = new URLSearchParams({
        access_token: input.accessToken,
        caption: input.caption,
      });

      if (item.kind === "video") {
        body.set("media_type", "REELS");
        body.set("video_url", item.publicUrl);
        if (input.options.instagramShareToFeed !== false) {
          body.set("share_to_feed", "true");
        }
      } else {
        body.set("image_url", item.publicUrl);
      }

      const container = await metaFetch<{ id: string }>(`${graphBase}/${igUserId}/media`, {
        method: "POST",
        body,
      });
      creationId = container.id;
      await waitForContainerReady(graphBase, creationId, input.accessToken);
    } else {
      // Carousel (2-10 items)
      const childIds: string[] = [];
      for (const item of input.media) {
        const childBody = new URLSearchParams({
          access_token: input.accessToken,
          is_carousel_item: "true",
        });
        if (item.kind === "video") {
          childBody.set("media_type", "VIDEO");
          childBody.set("video_url", item.publicUrl);
        } else {
          childBody.set("image_url", item.publicUrl);
        }
        const child = await metaFetch<{ id: string }>(`${graphBase}/${igUserId}/media`, {
          method: "POST",
          body: childBody,
        });
        await waitForContainerReady(graphBase, child.id, input.accessToken);
        childIds.push(child.id);
      }

      const parentBody = new URLSearchParams({
        access_token: input.accessToken,
        media_type: "CAROUSEL",
        children: childIds.join(","),
        caption: input.caption,
      });
      const parent = await metaFetch<{ id: string }>(`${graphBase}/${igUserId}/media`, {
        method: "POST",
        body: parentBody,
      });
      creationId = parent.id;
      await waitForContainerReady(graphBase, creationId, input.accessToken);
    }

    // Publish final container
    const publishBody = new URLSearchParams({
      access_token: input.accessToken,
      creation_id: creationId,
    });
    const published = await metaFetch<{ id: string }>(`${graphBase}/${igUserId}/media_publish`, {
      method: "POST",
      body: publishBody,
    });

    // Fetch permalink best-effort
    let permalink: string | undefined;
    try {
      const detail = await metaFetch<{ permalink?: string }>(
        `${graphBase}/${published.id}?fields=permalink&access_token=${encodeURIComponent(input.accessToken)}`
      );
      permalink = detail.permalink;
    } catch {
      permalink = undefined;
    }

    return {
      remotePostId: published.id,
      remotePostUrl: permalink,
      dryRun: false,
      rawResponse: published,
    };
  },
};
