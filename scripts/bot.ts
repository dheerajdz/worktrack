/**
 * WorkTrack bot process.
 *
 *   npm run bot
 *
 * Runs Telegram long polling (no public URL, no open ports) and a one-minute
 * cron that dispatches the configurable check-ins. Both are idempotent, so the
 * process can be restarted at any time without duplicating reminders.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // File is optional.
    }
  }
}
loadEnv();

import { handleTelegramUpdate } from "../src/lib/bot/handler";
import { runSchedulerTick } from "../src/lib/bot/scheduler";
import { createTelegramClient } from "../src/lib/telegram";
import { getSettings } from "../src/lib/settings";
import { databaseLabel } from "../src/lib/db/executor";
import { TIME_ZONE } from "../src/lib/time";

const OFFSET_FILE = resolve(process.cwd(), ".data/telegram-offset.json");
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function readOffset(): number {
  try {
    const parsed = JSON.parse(readFileSync(OFFSET_FILE, "utf8")) as {
      offset?: number;
    };
    return Number(parsed.offset) || 0;
  } catch {
    return 0;
  }
}

function writeOffset(offset: number) {
  mkdirSync(dirname(OFFSET_FILE), { recursive: true });
  writeFileSync(OFFSET_FILE, JSON.stringify({ offset }), "utf8");
}

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    console.error(
      "TELEGRAM_BOT_TOKEN is missing. Create .env from .env.example and add the token from @BotFather.",
    );
    process.exit(1);
  }

  const client = createTelegramClient(token);
  const me = await client.getMe().catch((error) => {
    console.error("Could not reach the Telegram Bot API:", error);
    process.exit(1);
  });

  console.log(`WorkTrack bot @${me.username ?? me.first_name} is starting`);
  console.log(`Database: ${await databaseLabel()}`);
  const settings = await getSettings();
  console.log(
    `Check-ins every ${settings.reminderIntervalMinutes} min · working hours ${settings.workStart}–${settings.workEnd} ${TIME_ZONE} · grace ${settings.graceMinutes} min`,
  );

  let running = true;
  const stop = (signal: string) => {
    console.log(`\nReceived ${signal}, shutting down…`);
    running = false;
  };
  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));

  // Catch up on anything that became due while the process was down.
  const startupTick = await runSchedulerTick({ tg: client.sender }).catch((error) => {
    console.error("Startup scheduler tick failed:", error);
    return null;
  });
  if (startupTick) {
    console.log(
      `Startup check: ${startupTick.sent} sent, ${startupTick.missing} marked missing`,
    );
  }

  // Every-minute scheduler loop. node-cron proved unusable on this host:
  // every fire lands a few seconds late (WSL timer lag) and node-cron v4
  // responds to a late fire by logging 'missed execution' and SKIPPING the
  // run — so after startup no check-in was ever dispatched. A plain
  // self-rescheduling timeout can run late but never skips, and awaiting
  // the tick before rescheduling keeps runs non-overlapping.
  const tick = async () => {
    try {
      const result = await runSchedulerTick({ tg: client.sender });
      if (result.sent || result.missing || result.failed) {
        console.log(
          `[${new Date().toISOString()}] check-ins sent: ${result.sent}, missing: ${result.missing}, failed: ${result.failed}`,
        );
      }
    } catch (error) {
      console.error("Scheduler tick failed:", error);
    }
  };
  const scheduleNextTick = () => {
    const delay = 60_000 - (Date.now() % 60_000) + 250; // just past the next minute boundary
    setTimeout(() => {
      void tick().finally(scheduleNextTick);
    }, delay);
  };
  scheduleNextTick();

  let offset = readOffset();
  let failures = 0;
  while (running) {
    try {
      // 12s long poll: middleboxes on some networks kill HTTPS connections
      // idle for ~30s, which showed up as constant 'fetch failed' retries.
      // Shorter polls dodge that; Telegram answers instantly when an
      // update arrives either way.
      const updates = await client.getUpdates(offset, 12);
      failures = 0;
      for (const update of updates) {
        // Persist the offset before handling: a crash can at worst drop one
        // message, never replay an old /work or double-answer a check-in.
        offset = update.update_id + 1;
        writeOffset(offset);
        try {
          await handleTelegramUpdate(update, { tg: client.sender });
        } catch (error) {
          console.error("Failed to handle update", update.update_id, error);
        }
      }
    } catch (error) {
      failures += 1;
      const wait = Math.min(30_000, 2_000 * failures);
      console.error(
        `Polling failed (${failures}). Retrying in ${Math.round(wait / 1000)}s:`,
        error instanceof Error ? error.message : error,
      );
      await sleep(wait);
    }
  }

  console.log("Bot stopped.");
  process.exit(0);
}

main().catch((error) => {
  console.error("Fatal error in bot process:", error);
  process.exit(1);
});
