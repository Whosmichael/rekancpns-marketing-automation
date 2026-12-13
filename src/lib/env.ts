import path from "node:path";

export type StorageDriver = "local" | "s3";

export function getEnv() {
  const appBaseUrl = (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
  const publicBaseUrl = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");

  return {
    appBaseUrl,
    publicBaseUrl,
    databaseUrl: process.env.DATABASE_URL || "file:./data/rekancpns.db",
    databaseAuthToken: process.env.DATABASE_AUTH_TOKEN || undefined,
    tokenEncryptionKey:
      process.env.TOKEN_ENCRYPTION_KEY ||
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    cronSecret: process.env.CRON_SECRET || "dev-cron-secret",
    dryRunMode: (process.env.DRY_RUN_MODE ?? "true").toLowerCase() === "true",
    workerPollIntervalMs: Number(process.env.WORKER_POLL_INTERVAL_MS || "30000"),
    maxPublishRetries: Number(process.env.MAX_PUBLISH_RETRIES || "3"),

    storageDriver: (process.env.STORAGE_DRIVER || "local") as StorageDriver,
    localUploadDir: path.resolve(process.cwd(), process.env.LOCAL_UPLOAD_DIR || "./data/uploads"),

    s3: {
      bucket: process.env.S3_BUCKET || "",
      region: process.env.S3_REGION || "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
      publicBaseUrl: (process.env.S3_PUBLIC_BASE_URL || "").replace(/\/$/, ""),
    },

    meta: {
      appId: process.env.META_APP_ID || "",
      appSecret: process.env.META_APP_SECRET || "",
      graphVersion: process.env.META_GRAPH_VERSION || "v22.0",
    },

    threads: {
      appId: process.env.THREADS_APP_ID || "",
      appSecret: process.env.THREADS_APP_SECRET || "",
    },

    x: {
      clientId: process.env.X_CLIENT_ID || "",
      clientSecret: process.env.X_CLIENT_SECRET || "",
    },

    tiktok: {
      clientKey: process.env.TIKTOK_CLIENT_KEY || "",
      clientSecret: process.env.TIKTOK_CLIENT_SECRET || "",
    },
  };
}
