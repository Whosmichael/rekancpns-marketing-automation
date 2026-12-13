import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getEnv } from "@/lib/env";
export { isUrlPubliclyReachable } from "@/lib/url";

export interface StoredMediaFile {
  storageDriver: "local" | "s3";
  storageKey: string;
  publicUrl: string;
  sizeBytes: number;
}

function getS3Client() {
  const { s3 } = getEnv();
  if (!s3.bucket || !s3.accessKeyId || !s3.secretAccessKey) {
    throw new Error("S3 storage is selected, but S3_BUCKET / credentials are missing.");
  }
  return new S3Client({
    region: s3.region,
    endpoint: s3.endpoint,
    credentials: {
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
    },
  });
}

function sanitizeFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".bin";
  const base = path
    .basename(filename, path.extname(filename))
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "media";
  return `${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${base}${ext}`;
}

export function buildPublicMediaUrl(storageDriver: "local" | "s3", storageKey: string): string {
  const env = getEnv();
  if (storageDriver === "s3") {
    if (env.s3.publicBaseUrl) {
      return `${env.s3.publicBaseUrl}/${storageKey}`;
    }
    return `https://${env.s3.bucket}.s3.${env.s3.region}.amazonaws.com/${storageKey}`;
  }
  const base = env.publicBaseUrl || env.appBaseUrl;
  return `${base}/api/media/${encodeURIComponent(storageKey)}`;
}

export async function saveMediaFile(params: {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}): Promise<StoredMediaFile> {
  const env = getEnv();
  const safeName = sanitizeFilename(params.filename);

  if (env.storageDriver === "s3") {
    const storageKey = `uploads/${safeName}`;
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: env.s3.bucket,
        Key: storageKey,
        Body: params.buffer,
        ContentType: params.mimeType,
      })
    );
    return {
      storageDriver: "s3",
      storageKey,
      publicUrl: buildPublicMediaUrl("s3", storageKey),
      sizeBytes: params.buffer.byteLength,
    };
  }

  await fs.mkdir(env.localUploadDir, { recursive: true });
  const filePath = path.join(env.localUploadDir, safeName);
  await fs.writeFile(filePath, params.buffer);

  return {
    storageDriver: "local",
    storageKey: safeName,
    publicUrl: buildPublicMediaUrl("local", safeName),
    sizeBytes: params.buffer.byteLength,
  };
}

export async function readMediaBuffer(storageDriver: "local" | "s3", storageKey: string): Promise<Buffer> {
  const env = getEnv();

  if (storageDriver === "s3") {
    const client = getS3Client();
    const res = await client.send(
      new GetObjectCommand({
        Bucket: env.s3.bucket,
        Key: storageKey,
      })
    );
    if (!res.Body) throw new Error(`S3 object ${storageKey} has empty body`);
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  const safeKey = path.basename(storageKey);
  const fullPath = path.join(env.localUploadDir, safeKey);
  return fs.readFile(fullPath);
}

export async function deleteMediaFile(storageDriver: "local" | "s3", storageKey: string): Promise<void> {
  const env = getEnv();

  if (storageDriver === "s3") {
    const client = getS3Client();
    await client.send(
      new DeleteObjectCommand({
        Bucket: env.s3.bucket,
        Key: storageKey,
      })
    );
    return;
  }

  const safeKey = path.basename(storageKey);
  const fullPath = path.join(env.localUploadDir, safeKey);
  await fs.rm(fullPath, { force: true });
}
