import dotenv from "dotenv";
dotenv.config({ override: true });

import { initBot } from "./bot.js";
import { logger } from "./logger.js";

// ── Global crash guards — bot must NEVER go down ───────────────────────────
process.on("uncaughtException", (err) => {
  logger.error({ err }, "uncaughtException — bot keeps running");
});
process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "unhandledRejection — bot keeps running");
});

logger.info("Starting Cryptiq Bot...");

const bot = initBot();

process.once("SIGINT",  () => { bot.stopPolling(); logger.info("Bot stopped (SIGINT)");  process.exit(0); });
process.once("SIGTERM", () => { bot.stopPolling(); logger.info("Bot stopped (SIGTERM)"); process.exit(0); });
