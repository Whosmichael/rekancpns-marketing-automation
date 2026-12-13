import fs from "node:fs";
import path from "node:path";
import { ensureDatabaseInitialized } from "@/db";
import { getEnv } from "@/lib/env";
import { appendLog, processDuePosts } from "@/lib/publishers/engine";

function loadLocalEnvFile() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

async function runCycle() {
  const start = Date.now();
  const result = await processDuePosts();
  const elapsed = Date.now() - start;
  if (result.processedPosts > 0 || result.retriedTargets > 0) {
    console.log(
      `[worker] Processed ${result.processedPosts} post(s), ${result.processedTargets} target(s), ${result.retriedTargets} retry(s) in ${elapsed}ms`
    );
  }
  return result;
}

async function main() {
  loadLocalEnvFile();
  await ensureDatabaseInitialized();

  const env = getEnv();
  const once = process.argv.includes("--once");

  console.log(
    `[worker] RekanCPNS Auto-Poster Worker started (mode=${env.dryRunMode ? "DRY_RUN" : "LIVE"}, interval=${env.workerPollIntervalMs}ms, once=${once})`
  );

  await appendLog({
    platform: "system",
    action: "worker_started",
    message: `Worker aktif dalam mode ${env.dryRunMode ? "DRY_RUN" : "LIVE"} (poll tiap ${Math.round(env.workerPollIntervalMs / 1000)} detik).`,
  });

  if (once) {
    const res = await runCycle();
    console.log("[worker] Single run completed:", JSON.stringify(res));
    process.exit(0);
  }

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runCycle();
    } catch (err) {
      console.error("[worker] Cycle error:", err);
    } finally {
      running = false;
    }
  };

  await tick();
  const timer = setInterval(tick, Math.max(5000, env.workerPollIntervalMs));

  const shutdown = () => {
    console.log("[worker] Shutting down gracefully...");
    clearInterval(timer);
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[worker] Fatal startup error:", err);
  process.exit(1);
});
