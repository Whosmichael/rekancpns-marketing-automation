import { getEnv } from "@/lib/env";
import type { OAuthTokenResult, PlatformPublisher, PublishInput, PublishResult } from "./types";

const THREADS_GRAPH_BASE = "https://graph.threads.net/v1.0";

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function threadsFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok || data?.error) {
    throw new Error(
      `Threads API error (${res.status}): ${data?.error?.message || JSON.stringify(data)}`
    );
  }
  return data;
}

async function waitForThreadsContainer(
  containerId: string,
  accessToken: string,
  maxAttempts = 15
): Promise<void> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const status = await threadsFetch<{ status?: string; error_message?: string }>(
      `${THREADS_GRAPH_BASE}/${containerId}?fields=status,error_message&access_token=${encodeURIComponent(accessToken)}`
    );
    if (!status.status || status.status === "FINISHED" || status.status === "PUBLISHED") {
      return;
    }
    if (status.status === "ERROR" || status.status === "EXPIRED") {
      throw new Error(`Threads container failed: ${status.error_message || status.status}`);
    }
    await sleep(2500);
  }
  throw new Error("Threads media container timed out");
}

async function publishThreadsContainer(
  userId: string,
  accessToken: string,
  creationId: string
): Promise<string> {
  const body = new URLSearchParams({
    creation_id: creationId,
    access_token: accessToken,
  });
  const res = await threadsFetch<{ id: string }>(`${THREADS_GRAPH_BASE}/${userId}/threads_publish`, {
    method: "POST",
    body,
  });
  return res.id;
}

export const threadsPublisher: PlatformPublisher = {
  platform: "threads",

  isConfigured() {
    const { threads } = getEnv();
    return Boolean(threads.appId && threads.appSecret);
  },

  getAuthUrl({ state, redirectUri }) {
    const { threads } = getEnv();
    const params = new URLSearchParams({
      client_id: threads.appId,
      redirect_uri: redirectUri,
      scope: "threads_basic,threads_content_publish",
      response_type: "code",
      state,
    });
    return `https://threads.net/oauth/authorize?${params.toString()}`;
  },

  async exchangeCode({ code, redirectUri }): Promise<OAuthTokenResult> {
    const { threads } = getEnv();
    const tokenBody = new URLSearchParams({
      client_id: threads.appId,
      client_secret: threads.appSecret,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    });
    const shortToken = await threadsFetch<{ access_token: string; user_id: string }>(
      "https://graph.threads.net/oauth/access_token",
      { method: "POST", body: tokenBody }
    );

    const llParams = new URLSearchParams({
      grant_type: "th_exchange_token",
      client_secret: threads.appSecret,
      access_token: shortToken.access_token,
    });
    const longToken = await threadsFetch<{ access_token: string; expires_in?: number }>(
      `https://graph.threads.net/access_token?${llParams.toString()}`
    );

    const profile = await threadsFetch<{ id: string; username?: string; name?: string }>(
      `${THREADS_GRAPH_BASE}/me?fields=id,username,name&access_token=${encodeURIComponent(longToken.access_token)}`
    );

    return {
      accessToken: longToken.access_token,
      refreshToken: null,
      expiresAt: longToken.expires_in
        ? new Date(Date.now() + longToken.expires_in * 1000)
        : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      scopes: "threads_basic,threads_content_publish",
      platformUserId: profile.id,
      accountName: profile.name || profile.username || "Threads Account",
      handle: profile.username ? `@${profile.username}` : profile.id,
      metadata: {},
    };
  },

  async refreshToken({ accessToken }) {
    const params = new URLSearchParams({
      grant_type: "th_refresh_token",
      access_token: accessToken,
    });
    const refreshed = await threadsFetch<{ access_token: string; expires_in?: number }>(
      `https://graph.threads.net/refresh_access_token?${params.toString()}`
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
      const fakeId = `th_dry_${Date.now()}`;
      const cleanHandle = input.handle.replace(/^@/, "") || "rekancpns";
      return {
        remotePostId: fakeId,
        remotePostUrl: `https://www.threads.net/@${cleanHandle}/post/${fakeId}`,
        dryRun: true,
        rawResponse: {
          mode: "dry_run",
          platform: "threads",
          mediaCount: input.media.length,
          threadParts: 1 + input.threadItems.length,
        },
      };
    }

    const userId = input.platformUserId;
    let firstCreationId: string;

    if (input.media.length === 0) {
      const body = new URLSearchParams({
        media_type: "TEXT",
        text: input.caption,
        access_token: input.accessToken,
      });
      const c = await threadsFetch<{ id: string }>(`${THREADS_GRAPH_BASE}/${userId}/threads`, {
        method: "POST",
        body,
      });
      firstCreationId = c.id;
    } else if (input.media.length === 1) {
      const item = input.media[0];
      const body = new URLSearchParams({
        media_type: item.kind === "video" ? "VIDEO" : "IMAGE",
        text: input.caption,
        access_token: input.accessToken,
      });
      if (item.kind === "video") {
        body.set("video_url", item.publicUrl);
      } else {
        body.set("image_url", item.publicUrl);
      }
      const c = await threadsFetch<{ id: string }>(`${THREADS_GRAPH_BASE}/${userId}/threads`, {
        method: "POST",
        body,
      });
      firstCreationId = c.id;
      await waitForThreadsContainer(firstCreationId, input.accessToken);
    } else {
      const childIds: string[] = [];
      for (const item of input.media) {
        const childBody = new URLSearchParams({
          media_type: item.kind === "video" ? "VIDEO" : "IMAGE",
          is_carousel_item: "true",
          access_token: input.accessToken,
        });
        if (item.kind === "video") {
          childBody.set("video_url", item.publicUrl);
        } else {
          childBody.set("image_url", item.publicUrl);
        }
        const child = await threadsFetch<{ id: string }>(`${THREADS_GRAPH_BASE}/${userId}/threads`, {
          method: "POST",
          body: childBody,
        });
        await waitForThreadsContainer(child.id, input.accessToken);
        childIds.push(child.id);
      }
      const parentBody = new URLSearchParams({
        media_type: "CAROUSEL",
        children: childIds.join(","),
        text: input.caption,
        access_token: input.accessToken,
      });
      const parent = await threadsFetch<{ id: string }>(`${THREADS_GRAPH_BASE}/${userId}/threads`, {
        method: "POST",
        body: parentBody,
      });
      firstCreationId = parent.id;
      await waitForThreadsContainer(firstCreationId, input.accessToken);
    }

    const rootPostId = await publishThreadsContainer(userId, input.accessToken, firstCreationId);

    // Chain subsequent thread replies if provided
    let lastReplyId = rootPostId;
    const replyIds: string[] = [];
    for (const part of input.threadItems) {
      if (!part.trim()) continue;
      const replyBody = new URLSearchParams({
        media_type: "TEXT",
        text: part,
        reply_to_id: lastReplyId,
        access_token: input.accessToken,
      });
      const replyContainer = await threadsFetch<{ id: string }>(
        `${THREADS_GRAPH_BASE}/${userId}/threads`,
        { method: "POST", body: replyBody }
      );
      lastReplyId = await publishThreadsContainer(userId, input.accessToken, replyContainer.id);
      replyIds.push(lastReplyId);
    }

    let permalink: string | undefined;
    try {
      const detail = await threadsFetch<{ permalink?: string }>(
        `${THREADS_GRAPH_BASE}/${rootPostId}?fields=permalink&access_token=${encodeURIComponent(input.accessToken)}`
      );
      permalink = detail.permalink;
    } catch {
      permalink = undefined;
    }

    return {
      remotePostId: rootPostId,
      remotePostUrl: permalink,
      dryRun: false,
      rawResponse: { rootPostId, replyIds },
    };
  },
};
