import TelegramBot from "node-telegram-bot-api";
import axios from "axios";
import { TRIVIA_CATEGORIES, getCategoryById, type TriviaItem, type TriviaCategory } from "./triviaCategories.js";
import { getAnimatedEmoji } from "./cryptoEmoji.js";
import { logger } from "../lib/logger.js";

export const ROUND_OPTIONS = [5, 10, 15, 20, 25];
const ROUND_TIMEOUT_MS  = 20_000;
const BETWEEN_ROUNDS_MS = 3_000;

interface PlayerScore {
  name: string;
  username: string | null;
  points: number;
  fastestMs: number | null;
}

interface ActiveGame {
  chatId: number;
  category: TriviaCategory;
  items: TriviaItem[];
  totalRounds: number;
  round: number;
  scores: Map<number, PlayerScore>;
  roundStart: number;
  answered: boolean;
  running: boolean;
  timeoutId?: NodeJS.Timeout;
  fastestPlayer: { name: string; username: string | null; ms: number } | null;
}

const activeGames = new Map<number, ActiveGame>();

// ── Image caches ───────────────────────────────────────────────────────────────
// Buffers are downloaded BEFORE every round starts — Telegram never fetches URLs
const imageBufferCache  = new Map<string, Buffer | null>();
const coinImageUrlCache = new Map<string, string>();
const fragmentImageCache = new Map<string, string | null>();

function itemCacheKey(item: TriviaItem): string {
  return item.coinId ?? item.nftId ?? item.fragmentSlug ?? item.imageUrl ?? item.answer;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Image fetching ─────────────────────────────────────────────────────────────

async function fetchFragmentGiftImage(slug: string): Promise<string | null> {
  if (fragmentImageCache.has(slug)) return fragmentImageCache.get(slug)!;
  try {
    const res = await axios.get(`https://fragment.com/gift/${slug}`, {
      timeout: 8000,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; CryptoBot/1.0)" },
    });
    const match = (res.data as string).match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/);
    const url = match?.[1] ?? null;
    fragmentImageCache.set(slug, url);
    return url;
  } catch {
    fragmentImageCache.set(slug, null);
    return null;
  }
}

async function getItemImageUrl(item: TriviaItem): Promise<string | null> {
  // Static URL
  if (item.imageUrl) return item.imageUrl;

  // CoinGecko coin logo
  if (item.coinId) {
    const cached = coinImageUrlCache.get(item.coinId);
    if (cached) return cached;
    try {
      const res = await axios.get(
        `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(item.coinId)}`,
        {
          params: { localization: false, tickers: false, market_data: false, community_data: false, developer_data: false },
          timeout: 12000,
          headers: { Accept: "application/json" },
        }
      );
      const url: string | undefined = res.data?.image?.large ?? res.data?.image?.small;
      if (url) { coinImageUrlCache.set(item.coinId, url); return url; }
    } catch (err) {
      logger.warn({ coinId: item.coinId, err: String(err) }, "CoinGecko image URL fetch failed");
    }
    return null;
  }

  // CoinGecko NFT image
  if (item.nftId) {
    try {
      const r = await axios.get(
        `https://api.coingecko.com/api/v3/nfts/${encodeURIComponent(item.nftId)}`,
        { timeout: 10000, headers: { Accept: "application/json" } }
      );
      return r.data?.image?.large ?? r.data?.image?.small ?? null;
    } catch {}
    return null;
  }

  // Fragment gift thumbnail
  if (item.fragmentSlug) return fetchFragmentGiftImage(item.fragmentSlug);

  return null;
}

/**
 * Downloads any image URL to a Buffer.
 * Handles Wikimedia (special headers) and normal CDNs.
 * Retries up to `retries` times with backoff.
 */
async function downloadAsBuffer(url: string, retries = 3): Promise<Buffer | null> {
  const isWiki = url.includes("wikimedia.org") || url.includes("wikipedia.org");

  const headers: Record<string, string> = isWiki
    ? {
        "User-Agent": "Mozilla/5.0 (compatible; Wikimedia-bot/1.0; +https://www.wikipedia.org/wiki/Wikipedia:Bots)",
        Referer: "https://www.wikipedia.org/",
        Accept: "image/png,image/jpeg,image/webp,image/svg+xml,image/*,*/*;q=0.8",
      }
    : {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "image/png,image/jpeg,image/webp,image/*,*/*;q=0.8",
      };

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await axios.get<ArrayBuffer>(url, {
        responseType: "arraybuffer",
        timeout: 18000,
        headers,
        maxRedirects: 5,
      });
      const buf = Buffer.from(res.data);
      if (buf.length > 200) return buf; // sanity: real image bytes
      logger.warn({ url, len: buf.length }, "Downloaded image too small — skipping");
    } catch (err) {
      if (attempt < retries - 1) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      } else {
        logger.warn({ url, err: String(err) }, "Image download failed after all retries");
      }
    }
  }
  return null;
}

/**
 * Pre-fetch EVERY item image as a Buffer before the game starts.
 * Stores result in imageBufferCache so runRound never downloads on-demand.
 */
async function prefetchImageBuffers(items: TriviaItem[]): Promise<void> {
  await Promise.allSettled(
    items.map(async (item) => {
      const key = itemCacheKey(item);
      if (imageBufferCache.has(key)) return;

      try {
        const url = await Promise.race([
          getItemImageUrl(item),
          new Promise<null>((r) => setTimeout(() => r(null), 14000)),
        ]);

        if (!url) {
          imageBufferCache.set(key, null);
          logger.warn({ answer: item.answer }, "No image URL found for trivia item");
          return;
        }

        const buf = await downloadAsBuffer(url, 3);
        imageBufferCache.set(key, buf);
        if (!buf) logger.warn({ answer: item.answer, url }, "Could not download image buffer");
        else logger.debug({ answer: item.answer, bytes: buf.length }, "Image cached as buffer");
      } catch (err) {
        imageBufferCache.set(key, null);
        logger.warn({ answer: item.answer, err: String(err) }, "prefetchImageBuffers error");
      }
    })
  );
}

// ── Answer checking ────────────────────────────────────────────────────────────

function isCorrectAnswer(input: string, item: TriviaItem): boolean {
  const norm = (s: string) =>
    s.toLowerCase().trim().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ");

  const userNorm = norm(input);
  if (userNorm.length < 2) return false;

  const allAnswers = [item.answer, ...item.aliases].map(norm);

  if (allAnswers.some((a) => userNorm === a)) return true;

  const userWords = userNorm.split(" ");
  if (userWords.length === 1 && userWords[0].length >= 3) {
    for (const answer of allAnswers) {
      const aw = answer.split(" ");
      if (aw.length > 1 && aw.includes(userWords[0])) return true;
    }
  }

  return false;
}

// ── Game flow ──────────────────────────────────────────────────────────────────

async function advanceGame(bot: TelegramBot, game: ActiveGame): Promise<void> {
  game.round += 1;
  if (game.round > game.totalRounds || game.round > game.items.length) {
    await endGame(bot, game);
  } else {
    activeGames.set(game.chatId, game);
    await new Promise((r) => setTimeout(r, BETWEEN_ROUNDS_MS));
    await runRound(bot, game);
  }
}

async function runRound(bot: TelegramBot, game: ActiveGame): Promise<void> {
  if (game.running) return;
  game.running = true;

  const { chatId, category } = game;
  const item = game.items[game.round - 1];
  if (!item) { game.running = false; await endGame(bot, game); return; }

  game.answered  = false;
  game.roundStart = Date.now();

  const fireEmoji   = getAnimatedEmoji("fire");
  const targetEmoji = getAnimatedEmoji("target");
  const caption =
    `${fireEmoji} <b>Round ${game.round}/${game.totalRounds}</b>` +
    ` — what <b>${category.questionText}</b> is this?  ${targetEmoji}`;

  // ── Get image buffer ────────────────────────────────────────────────────────
  const key = itemCacheKey(item);
  let imgBuf = imageBufferCache.get(key); // undefined = not in cache, null = known unavailable

  // Cache miss (shouldn't happen post-prefetch, but handle it)
  if (imgBuf === undefined) {
    logger.warn({ answer: item.answer }, "Image not pre-fetched — downloading now");
    try {
      const url = await Promise.race([
        getItemImageUrl(item),
        new Promise<null>((r) => setTimeout(() => r(null), 12000)),
      ]);
      imgBuf = url ? await downloadAsBuffer(url, 3) : null;
    } catch {
      imgBuf = null;
    }
    imageBufferCache.set(key, imgBuf);
  }

  // Last-chance retry if buffer is null
  if (!imgBuf) {
    logger.warn({ answer: item.answer }, "Primary buffer null — last-chance retry");
    try {
      const url = await getItemImageUrl(item);
      if (url) {
        imgBuf = await downloadAsBuffer(url, 2);
        if (imgBuf) imageBufferCache.set(key, imgBuf);
      }
    } catch {}
  }

  // ── Send the round message ──────────────────────────────────────────────────
  try {
    if (imgBuf) {
      await bot.sendPhoto(chatId, imgBuf, { caption, parse_mode: "HTML" });
    } else {
      // Truly no image available — send text (this should be very rare)
      await bot.sendMessage(
        chatId,
        `${caption}\n\n<i>📷 Image loading… type the answer!</i>`,
        { parse_mode: "HTML" }
      );
    }
  } catch (err) {
    logger.error({ err, answer: item.answer }, "Failed to send trivia round");
    // If even the send failed, try plain text so the round keeps going
    try {
      await bot.sendMessage(
        chatId,
        `${caption}\n\n<i>📷 Image loading… type the answer!</i>`,
        { parse_mode: "HTML" }
      );
    } catch {}
    game.running  = false;
    game.answered = true;
    game.round += 1;
    if (game.round > game.totalRounds || game.round > game.items.length) {
      await endGame(bot, game);
    } else {
      activeGames.set(chatId, game);
      setTimeout(() => runRound(bot, game), BETWEEN_ROUNDS_MS);
    }
    return;
  }

  game.running = false;

  game.timeoutId = setTimeout(async () => {
    if (game.answered) return;
    game.answered = true;
    const boltEmoji = getAnimatedEmoji("bolt");
    try {
      await bot.sendMessage(
        chatId,
        `${boltEmoji} <b>Time's up!</b>  The answer was: <b>${item.answer}</b>`,
        { parse_mode: "HTML" }
      );
    } catch {}
    await advanceGame(bot, game);
  }, ROUND_TIMEOUT_MS);
}

async function endGame(bot: TelegramBot, game: ActiveGame): Promise<void> {
  if (game.timeoutId) clearTimeout(game.timeoutId);
  activeGames.delete(game.chatId);

  const trophyEmoji  = getAnimatedEmoji("trophy");
  const diamondEmoji = getAnimatedEmoji("diamond");

  const sorted = [...game.scores.entries()]
    .filter(([, p]) => p.points > 0)
    .sort((a, b) => b[1].points - a[1].points);

  if (sorted.length === 0) {
    await bot.sendMessage(
      game.chatId,
      `${trophyEmoji} <b>Game over!</b> Nobody scored any points this time.`,
      { parse_mode: "HTML" }
    ).catch(() => {});
    return;
  }

  const medals = ["🥇", "🥈", "🥉"];
  const lines = sorted.map(([, p], i) => {
    const medal   = medals[i] ?? `<b>${i + 1}.</b>`;
    const mention = p.username ? ` (@${p.username})` : "";
    return `${medal} <b>${p.name}</b>${mention} — <b>${p.points}</b> pt${p.points !== 1 ? "s" : ""}`;
  });

  let fastestLine = "";
  if (game.fastestPlayer) {
    const fp = game.fastestPlayer;
    fastestLine = `\n${diamondEmoji} <b>Fastest guess:</b> ${fp.name} in <b>${(fp.ms / 1000).toFixed(1)}s</b>`;
  }

  await bot.sendMessage(
    game.chatId,
    `${trophyEmoji} <b>Game over — final standings!</b>\n\n${lines.join("\n")}${fastestLine}`,
    { parse_mode: "HTML" }
  ).catch(() => {});

  const winner = sorted[0][1];
  const partyEmoji    = getAnimatedEmoji("party");
  const celebEmoji    = getAnimatedEmoji("celebrate");
  const confettiEmoji = getAnimatedEmoji("confetti");

  await new Promise((r) => setTimeout(r, 1000));
  await bot.sendMessage(
    game.chatId,
    `${partyEmoji}${confettiEmoji} <b>Congratulations ${winner.name}!</b>\nYou played incredibly well! ${celebEmoji}`,
    { parse_mode: "HTML" }
  ).catch(() => {});
}

// ── Public API ─────────────────────────────────────────────────────────────────

export function sendCategoryPicker(bot: TelegramBot, chatId: number): void {
  if (activeGames.has(chatId)) {
    const boltEmoji = getAnimatedEmoji("bolt");
    bot.sendMessage(
      chatId,
      `${boltEmoji} A game is already running!\nType your answers or use /stoptrivia to stop it first.`,
      { parse_mode: "HTML" }
    );
    return;
  }

  const gameEmoji  = getAnimatedEmoji("game");
  const pointEmoji = getAnimatedEmoji("point");

  const keyboard = TRIVIA_CATEGORIES.map((cat) => [{
    text: `${cat.emoji} ${cat.label}`,
    callback_data: `trivia_cat:${cat.id}`,
  }]);

  bot.sendMessage(
    chatId,
    `${gameEmoji} <b>Choose a Trivia Category:</b>\n\nPick a category to continue ${pointEmoji}`,
    { parse_mode: "HTML", reply_markup: { inline_keyboard: keyboard } }
  );
}

export function sendRoundPicker(bot: TelegramBot, chatId: number, categoryId: string, messageId: number): void {
  const category = getCategoryById(categoryId);
  if (!category) return;

  const checkEmoji = getAnimatedEmoji("check");
  const fireEmoji  = getAnimatedEmoji("fire");

  const keyboard = [
    ROUND_OPTIONS.map((n) => ({
      text: `${n} rounds`,
      callback_data: `trivia_rounds:${categoryId}:${n}`,
    })),
  ];

  bot.editMessageText(
    `${checkEmoji} <b>${category.label}</b> selected!\n\n${fireEmoji} How many rounds do you want to play?`,
    {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: keyboard },
    }
  ).catch(() => {});
}

export async function startTriviaWithCategory(
  bot: TelegramBot,
  chatId: number,
  categoryId: string,
  rounds: number,
): Promise<void> {
  if (activeGames.has(chatId)) {
    bot.sendMessage(chatId, "⚡ A game is already running! Use /stoptrivia to stop it first.");
    return;
  }

  const category = getCategoryById(categoryId);
  if (!category) {
    bot.sendMessage(chatId, "❌ Unknown category. Try /trivia again.");
    return;
  }

  const totalRounds = Math.min(rounds, category.items.length);
  const shuffled    = shuffle(category.items);
  const items       = shuffled.slice(0, totalRounds);

  const game: ActiveGame = {
    chatId, category, items,
    totalRounds,
    round: 1,
    scores: new Map(),
    roundStart: Date.now(),
    answered: false,
    running: false,
    fastestPlayer: null,
  };

  activeGames.set(chatId, game);

  const rocketEmoji = getAnimatedEmoji("rocket");
  const sparkEmoji  = getAnimatedEmoji("sparkle");
  await bot.sendMessage(
    chatId,
    `${rocketEmoji} <b>${category.label} — Game Starting!</b> ${sparkEmoji}\n` +
    `┌ Rounds: <b>${totalRounds}</b>\n` +
    `├ Time per round: <b>20 seconds</b>\n` +
    `└ Loading images… 📷`,
    { parse_mode: "HTML" }
  );

  // Pre-download ALL images as buffers before the first round
  await Promise.all([
    prefetchImageBuffers(items),
    new Promise((r) => setTimeout(r, 4000)), // give images enough time to download
  ]);

  await runRound(bot, game);
}

export function handleTriviaAnswer(bot: TelegramBot, msg: TelegramBot.Message): boolean {
  const chatId = msg.chat.id;
  const game   = activeGames.get(chatId);
  if (!game || game.answered) return false;

  const text = msg.text?.trim() ?? "";
  if (!text || text.startsWith("/")) return false;

  const item = game.items[game.round - 1];
  if (!item || !isCorrectAnswer(text, item)) return false;

  game.answered = true;
  if (game.timeoutId) clearTimeout(game.timeoutId);

  const userId     = msg.from?.id ?? 0;
  const userName   = msg.from?.first_name ?? "Player";
  const userHandle = msg.from?.username ?? null;
  const elapsed    = Date.now() - game.roundStart;

  const entry = game.scores.get(userId) ?? { name: userName, username: userHandle, points: 0, fastestMs: null };
  entry.points += 1;
  if (entry.fastestMs === null || elapsed < entry.fastestMs) entry.fastestMs = elapsed;
  game.scores.set(userId, entry);

  if (!game.fastestPlayer || elapsed < game.fastestPlayer.ms) {
    game.fastestPlayer = { name: userName, username: userHandle, ms: elapsed };
  }

  const diamondEmoji = getAnimatedEmoji("diamond");
  bot.sendMessage(
    chatId,
    `${diamondEmoji} <b>${userName}</b> got it in <b>${(elapsed / 1000).toFixed(1)}s</b> — <b>${item.answer}</b>`,
    { parse_mode: "HTML" }
  ).catch(() => {});

  advanceGame(bot, game).catch((err) => logger.error({ err }, "advanceGame error"));
  return true;
}

export function stopTriviaGame(bot: TelegramBot, chatId: number): void {
  const game = activeGames.get(chatId);
  if (!game) {
    bot.sendMessage(chatId, "❌ No trivia game is running. Start one with /trivia!");
    return;
  }
  if (game.timeoutId) clearTimeout(game.timeoutId);
  activeGames.delete(chatId);
  bot.sendMessage(chatId, "🛑 <b>Trivia game stopped.</b>", { parse_mode: "HTML" });
}
