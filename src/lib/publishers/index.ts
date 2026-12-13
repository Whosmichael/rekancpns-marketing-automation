import type { Platform } from "@/db/schema";
import { instagramPublisher } from "./instagram";
import { threadsPublisher } from "./threads";
import { tiktokPublisher } from "./tiktok";
import type { PlatformPublisher } from "./types";
import { xPublisher } from "./x";

const registry: Record<Platform, PlatformPublisher> = {
  instagram: instagramPublisher,
  threads: threadsPublisher,
  x: xPublisher,
  tiktok: tiktokPublisher,
};

export function getPublisher(platform: Platform): PlatformPublisher {
  return registry[platform];
}

export function getAllPublishers(): PlatformPublisher[] {
  return Object.values(registry);
}

export * from "./types";
export * from "./validation";
