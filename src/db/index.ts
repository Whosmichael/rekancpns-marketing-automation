import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

let clientInstance: Client | null = null;
let initializedPromise: Promise<void> | null = null;

function ensureDirectoryForFileUrl(url: string) {
  if (!url.startsWith("file:")) return;
  const filePath = url.slice(5);
  if (!filePath || filePath === ":memory:") return;
  const resolved = path.resolve(process.cwd(), filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
}

export function getLibsqlClient(): Client {
  if (!clientInstance) {
    const env = getEnv();
    ensureDirectoryForFileUrl(env.databaseUrl);
    clientInstance = createClient({
      url: env.databaseUrl,
      authToken: env.databaseAuthToken,
    });
  }
  return clientInstance;
}

export function getDb() {
  return drizzle(getLibsqlClient(), { schema });
}

export function resetDbConnectionForTests() {
  if (clientInstance) {
    clientInstance.close();
  }
  clientInstance = null;
  initializedPromise = null;
}

const INIT_STATEMENTS = [
  `PRAGMA foreign_keys = ON;`,
  `CREATE TABLE IF NOT EXISTS social_accounts (
    id TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    account_name TEXT NOT NULL,
    handle TEXT NOT NULL,
    platform_user_id TEXT NOT NULL,
    access_token_enc TEXT NOT NULL,
    refresh_token_enc TEXT,
    token_expires_at INTEGER,
    scopes TEXT DEFAULT '',
    metadata_json TEXT DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    base_caption TEXT NOT NULL DEFAULT '',
    media_type TEXT NOT NULL DEFAULT 'text',
    status TEXT NOT NULL DEFAULT 'draft',
    scheduled_at INTEGER,
    approved_at INTEGER,
    notes TEXT DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    order_index INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    storage_driver TEXT NOT NULL DEFAULT 'local',
    storage_key TEXT NOT NULL,
    public_url TEXT NOT NULL,
    alt_text TEXT DEFAULT '',
    created_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS post_targets (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    social_account_id TEXT REFERENCES social_accounts(id) ON DELETE SET NULL,
    platform TEXT NOT NULL,
    custom_caption TEXT,
    thread_items_json TEXT DEFAULT '[]',
    platform_options_json TEXT DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    remote_post_id TEXT,
    remote_post_url TEXT,
    error_message TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0,
    next_retry_at INTEGER,
    published_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS publish_logs (
    id TEXT PRIMARY KEY,
    post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
    target_id TEXT REFERENCES post_targets(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'info',
    action TEXT NOT NULL,
    message TEXT NOT NULL,
    payload_json TEXT,
    created_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    code_verifier TEXT,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS worker_heartbeats (
    id TEXT PRIMARY KEY,
    last_poll_at INTEGER NOT NULL,
    processed_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'idle',
    last_error TEXT
  );`,
  `CREATE INDEX IF NOT EXISTS idx_posts_status_scheduled ON posts(status, scheduled_at);`,
  `CREATE INDEX IF NOT EXISTS idx_post_targets_post_id ON post_targets(post_id);`,
  `CREATE INDEX IF NOT EXISTS idx_media_assets_post_id ON media_assets(post_id, order_index);`,
  `CREATE INDEX IF NOT EXISTS idx_publish_logs_created_at ON publish_logs(created_at);`,
];

export async function ensureDatabaseInitialized(): Promise<void> {
  if (!initializedPromise) {
    initializedPromise = (async () => {
      const client = getLibsqlClient();
      for (const stmt of INIT_STATEMENTS) {
        await client.execute(stmt);
      }
    })();
  }
  return initializedPromise;
}
