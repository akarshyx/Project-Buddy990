import TelegramBot from "node-telegram-bot-api";
import axios from "axios";
import {
  findCoinIdBySymbol,
  findCoinIdByName,
  getPriceById,
  loadCoinsList,
  formatPrice,
} from "./priceService.js";
import { generatePriceCard } from "./imageGenerator.js";
import { getGenericCoinConfig, COIN_MAP } from "./coinConfig.js";
import {
  sendCategoryPicker,
  sendRoundPicker,
  startTriviaWithCategory,
  handleTriviaAnswer,
  stopTriviaGame,
} from "./triviaGame.js";
import {
  loadCryptoEmojiPacks,
  getCoinAnimatedEmoji,
  getDirectionEmoji,
  getAnimatedEmoji,
} from "./cryptoEmoji.js";
import {
  sendGiveawayMenu,
  startGiveawayWizard,
  handleWizardText,
  handleWizardMedia,
  handleWizardCallback,
  handleWizardChatShared,
  wizardStates,
} from "./giveaway/wizard.js";
import {
  handleParticipate,
  activeGiveaways,
  startDmJoinFlow,
  handleCheckAgain,
  handleCaptchaAnswer,
} from "./giveaway/manager.js";
import { lookupFragment, searchFragmentSimilar } from "./fragment.js";
import {
  fetchTopAuctions,
  fetchTrending,
  fetchUsernameHistory,
  fetchFloorPrices,
  fetchPortfolio,
  fetchTopDomains,
} from "./fragmentSpy.js";
import { getTonBalance, resolveUsernameToAddress } from "./tonBalance.js";
import { getUsernameNfts } from "./tonNfts.js";
import { generateNftCard } from "./nftImageGenerator.js";
import { fetchTopNumbers } from "./fragmentNumbers.js";
import { generateNumbersImage } from "./numbersImageGenerator.js";
import { fetchPremiumPlans } from "./fragmentPremium.js";
import { generateFragmentCard } from "./fragmentImageGenerator.js";
import { generateSimilarCard } from "./similarImageGenerator.js";
import { generateBalanceCard } from "./balanceImageGenerator.js";
import { logger } from "../lib/logger.js";

let botInstance: TelegramBot | null = null;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function handleCryptoCommand(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  input: string
): Promise<void> {
  const chatId = msg.chat.id;
  const sym = input.toLowerCase().trim();

  const mapEntry = COIN_MAP[sym];
  let coinId = mapEntry?.id ?? findCoinIdBySymbol(sym) ?? findCoinIdByName(sym);

  if (!coinId) {
    await bot.sendMessage(
      chatId,
      `❌ Coin <b>${esc(input.toUpperCase())}</b> not found.\n\nTry /btc /eth /sol /pepe /near or any symbol!`,
      { parse_mode: "HTML" }
    );
    return;
  }

  const loadingMsg = await bot.sendMessage(chatId, `⏳ Fetching <b>${esc(input.toUpperCase())}</b>...`, {
    parse_mode: "HTML",
  });

  const priceData = await getPriceById(coinId);
  if (!priceData) {
    await bot.editMessageText(
      `❌ Could not fetch <b>${esc(input.toUpperCase())}</b>. Try again shortly.`,
      { chat_id: chatId, message_id: loadingMsg.message_id, parse_mode: "HTML" }
    );
    return;
  }

  const knownConfig = Object.values(COIN_MAP).find((c) => c.id === priceData.id);
  const config = knownConfig ?? getGenericCoinConfig(priceData.symbol.toUpperCase(), priceData.name);

  const isUp = priceData.price_change_percentage_24h >= 0;
  const directionEmoji = getDirectionEmoji(isUp);
  const coinEmoji = getCoinAnimatedEmoji(priceData.id);
  const priceFormatted = formatPrice(priceData.current_price);

  const caption = `${coinEmoji} <b>${esc(priceData.symbol.toUpperCase())}</b>  ${esc(priceFormatted)}  ${directionEmoji}`;

  try {
    const imageBuffer = await generatePriceCard(
      config,
      priceData.current_price,
      priceData.price_change_percentage_24h,
      priceData.image
    );
    await bot.deleteMessage(chatId, loadingMsg.message_id);
    await bot.sendPhoto(chatId, imageBuffer, { caption, parse_mode: "HTML" });
  } catch (err) {
    logger.error({ err }, "Failed to generate price card");
    const sign = isUp ? "+" : "";
    await bot.editMessageText(
      `${coinEmoji} <b>${esc(priceData.name)}</b>  ${esc(priceFormatted)}  ${sign}${priceData.price_change_percentage_24h.toFixed(2)}%  ${directionEmoji}`,
      { chat_id: chatId, message_id: loadingMsg.message_id, parse_mode: "HTML" }
    );
  }
}

export function initBot(): TelegramBot {
  if (botInstance) return botInstance;

  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");

  const bot = new TelegramBot(token, { polling: true });
  botInstance = bot;
  logger.info("Telegram bot started");

  loadCoinsList().catch((err) => logger.error({ err }, "Failed to load coins list"));
  loadCryptoEmojiPacks(bot).catch((err) => logger.error({ err }, "Failed to load emoji packs"));

  // Register commands so "/" shows the full list — set for all scopes
  const privateCommands = [
    { command: "start",      description: "Welcome & overview"                        },
    { command: "help",       description: "Show all commands"                         },
    { command: "btc",        description: "Bitcoin price card"                        },
    { command: "eth",        description: "Ethereum price card"                       },
    { command: "sol",        description: "Solana price card"                         },
    { command: "bnb",        description: "BNB price card"                            },
    { command: "doge",       description: "Dogecoin price card"                       },
    { command: "top",        description: "Top 10 cryptos by market cap"              },
    { command: "trivia",     description: "Start a crypto trivia game"                },
    { command: "stoptrivia", description: "Stop the current trivia game"              },
    { command: "giveaway",   description: "Create & manage giveaways"                 },
    { command: "fragment",   description: "Look up a username on Fragment"            },
    { command: "similar",    description: "Find similar usernames with prices"        },
    { command: "auctions",   description: "Top active username auctions on Fragment"  },
    { command: "trending",   description: "Trending — most bid-on usernames right now"},
    { command: "history",    description: "Ownership history of a Fragment username"  },
    { command: "floor",      description: "Cheapest username NFTs on Fragment"        },
    { command: "portfolio",  description: "All usernames owned by a wallet/username"  },
    { command: "domains",    description: "Top .ton domain auctions on Fragment"      },
    { command: "balance",    description: "TON wallet balance by username"            },
    { command: "nfts",       description: "Username NFTs owned by a wallet"           },
    { command: "numbers",    description: "Top anonymous number auctions"             },
    { command: "premium",    description: "Telegram Premium prices & buy link"        },
  ];
  const groupCommands = [
    { command: "btc",        description: "Bitcoin price card"                        },
    { command: "eth",        description: "Ethereum price card"                       },
    { command: "sol",        description: "Solana price card"                         },
    { command: "bnb",        description: "BNB price card"                            },
    { command: "doge",       description: "Dogecoin price card"                       },
    { command: "top",        description: "Top 10 cryptos by market cap"              },
    { command: "trivia",     description: "Start a crypto trivia game"                },
    { command: "stoptrivia", description: "Stop the current trivia game"              },
    { command: "fragment",   description: "Look up a username on Fragment"            },
    { command: "similar",    description: "Find similar usernames with prices"        },
    { command: "auctions",   description: "Top active username auctions on Fragment"  },
    { command: "trending",   description: "Trending — most bid-on usernames right now"},
    { command: "history",    description: "Ownership history of a Fragment username"  },
    { command: "floor",      description: "Cheapest username NFTs on Fragment"        },
    { command: "portfolio",  description: "All usernames owned by a wallet/username"  },
    { command: "domains",    description: "Top .ton domain auctions on Fragment"      },
    { command: "balance",    description: "TON wallet balance by username"            },
    { command: "nfts",       description: "Username NFTs owned by a wallet"           },
    { command: "numbers",    description: "Top anonymous number auctions"             },
    { command: "premium",    description: "Telegram Premium prices & buy link"        },
    { command: "help",       description: "Show all commands"                         },
  ];
  // Set commands for all chats (default scope covers both private & group)
  bot.setMyCommands(privateCommands).catch((err) => logger.warn({ err }, "Failed to set bot commands"));

  // ── /start ────────────────────────────────────────────────────────────────
  bot.onText(/^\/start(?:@\w+)?(?:\s+(.+))?$/, async (msg, match) => {
    const payload = match?.[1]?.trim() ?? "";

    // Deep-link: /start gw_<id> → giveaway DM join flow
    if (payload.startsWith("gw_")) {
      await startDmJoinFlow(bot, msg, payload.slice(3));
      return;
    }

    const name = esc(msg.from?.first_name ?? "");
    const wave   = getAnimatedEmoji("wave");    // 👋 greeting
    const chart  = getAnimatedEmoji("chart");   // 📊 prices
    const fire   = getAnimatedEmoji("fire");    // 🔥 trivia — competitive/hot
    const gift   = getAnimatedEmoji("gift");    // 🎁 giveaways
    const bolt   = getAnimatedEmoji("bolt");    // ⚡ powered by

    const diamond = getAnimatedEmoji("diamond"); // 💎 Fragment/TON
    await bot.sendMessage(
      msg.chat.id,
      `${wave} <b>Hey${name ? ` ${name}` : ""}!</b>\n\n` +
      `Cryptiq is your all-in-one crypto &amp; TON bot for Telegram. Track live prices, look up Fragment usernames, challenge your group with trivia, and host giveaways — all in one place.\n\n` +
      `${chart} <b>Live Prices</b> — real-time cards for 17,000+ coins\n` +
      `${diamond} <b>Fragment Lookups</b> — username info, balance, NFTs &amp; more\n` +
      `${fire} <b>Trivia Game</b> — guess logos, flags &amp; brands\n` +
      `${gift} <b>Giveaways</b> — anti-bot, channel gates &amp; custom rules\n\n` +
      `Use /help to see all commands.`,
      {
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [
              { text: "Top Coins",   callback_data: "cmd:top"      },
              { text: "Trivia Game", callback_data: "cmd:trivia"   },
            ],
            [
              { text: "Giveaways",  callback_data: "cmd:giveaway" },
            ],
          ],
        },
      }
    );
  });

  // ── /help ─────────────────────────────────────────────────────────────────
  bot.onText(/^\/help(@\w+)?$/, async (msg) => {
    const btcEmoji = getCoinAnimatedEmoji("bitcoin");
    const diamond  = getAnimatedEmoji("diamond");
    const fire     = getAnimatedEmoji("fire");

    await bot.sendMessage(
      msg.chat.id,
      `🤖 <b>Cryptiq Commands</b>\n\n` +
      `${btcEmoji} <b>Prices</b> — any coin symbol:\n` +
      `<code>/btc /eth /sol /bnb /doge /xrp /ada /avax /link /matic</code>\n` +
      `<code>/pepe /floki /near /sei /wif /ton /bonk /shib /ltc /trx</code>\n` +
      `<i>17,000+ coins supported!</i>\n\n` +
      `📈 <code>/top</code> — Top 10 by market cap\n\n` +
      `${diamond} <b>Fragment Spy:</b>\n` +
      `<code>/fragment &lt;username&gt;</code> — Full username lookup\n` +
      `<code>/similar &lt;username&gt;</code> — Similar usernames + prices\n` +
      `<code>/auctions</code> — Top active username auctions\n` +
      `<code>/trending</code> — Most bid-on usernames right now\n` +
      `<code>/history &lt;username&gt;</code> — Ownership history\n` +
      `<code>/floor</code> — Cheapest username NFTs\n` +
      `<code>/portfolio &lt;username&gt;</code> — Usernames owned by a wallet\n` +
      `<code>/domains</code> — Top .ton domain auctions\n` +
      `<code>/numbers</code> — Top anonymous number auctions\n` +
      `<code>/balance &lt;@username&gt;</code> — TON wallet balance\n` +
      `<code>/nfts &lt;@username&gt;</code> — Username NFTs owned\n` +
      `<code>/premium</code> — Telegram Premium prices\n\n` +
      `${fire} <b>Trivia Game:</b>\n` +
      `<code>/trivia</code> — Choose category &amp; play\n` +
      `<code>/stoptrivia</code> — Stop game\n\n` +
      `🎁 <b>Giveaways:</b>\n` +
      `<code>/giveaway</code> — Create &amp; manage giveaways`,
      { parse_mode: "HTML" }
    );
  });

  // ── /top ──────────────────────────────────────────────────────────────────
  bot.onText(/^\/top(@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    const loadingMsg = await bot.sendMessage(chatId, "⏳ Fetching top 10...");
    try {
      const res = await axios.get("https://api.coingecko.com/api/v3/coins/markets", {
        params: {
          vs_currency: "usd", order: "market_cap_desc",
          per_page: 10, page: 1, sparkline: false,
          price_change_percentage: "24h",
        },
        timeout: 10000,
      });

      const lines = (res.data as Array<{
        name: string; symbol: string; current_price: number;
        price_change_percentage_24h: number; id: string;
      }>).map((coin, i) => {
        const change = coin.price_change_percentage_24h ?? 0;
        const up = change >= 0;
        const sign = up ? "+" : "";
        const animated = getCoinAnimatedEmoji(coin.id);
        const dir = getDirectionEmoji(up);
        const price = formatPrice(coin.current_price);
        return `${i + 1}. ${animated} <b>${esc(coin.name)}</b> (${esc(coin.symbol.toUpperCase())})\n   ${esc(price)}  ${dir} ${sign}${change.toFixed(2)}%`;
      });

      const trophy = getAnimatedEmoji("trophy");
      const bolt2  = getAnimatedEmoji("bolt");
      await bot.editMessageText(
        `${trophy} <b>Top 10 Cryptos by Market Cap</b>\n\n${lines.join("\n\n")}`,
        { chat_id: chatId, message_id: loadingMsg.message_id, parse_mode: "HTML" }
      );
    } catch {
      await bot.editMessageText("❌ Failed to fetch. Try again.", {
        chat_id: chatId, message_id: loadingMsg.message_id,
      });
    }
  });

  // ── /trivia & /stoptrivia ─────────────────────────────────────────────────
  bot.onText(/^\/trivia(@\w+)?$/, async (msg) => {
    sendCategoryPicker(bot, msg.chat.id);
  });

  bot.onText(/^\/stoptrivia(@\w+)?$/, async (msg) => {
    stopTriviaGame(bot, msg.chat.id);
  });

  // ── /giveaway — opens giveaway menu in DM ─────────────────────────────────
  bot.onText(/^\/giveaway(@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id;
    if (!userId) return;

    if (msg.chat.type !== "private") {
      await bot.sendMessage(
        chatId,
        `🎁 <b>Giveaway Manager</b>\n\nPlease open my DM to create and manage giveaways.`,
        { parse_mode: "HTML" }
      );
      return;
    }

    await sendGiveawayMenu(bot, chatId, userId, msg.from?.first_name);
  });

  // ── /fragment <username> ───────────────────────────────────────────────────
  bot.onText(/^\/fragment(?:@\w+)?\s*(.*)$/, async (msg, match) => {
    const chatId = msg.chat.id;
    const arg = (match?.[1] ?? "").trim();
    if (!arg) {
      await bot.sendMessage(chatId,
        `This command requires an argument\n<code>/fragment &lt;username&gt;</code>`,
        { parse_mode: "HTML" }
      );
      return;
    }
    const username = arg.replace(/^@/, "");
    const thinking = await bot.sendMessage(chatId, "🔍 Looking up on Fragment…");
    const data = await lookupFragment(username);
    await bot.deleteMessage(chatId, thinking.message_id).catch(() => {});

    if (!data) {
      await bot.sendMessage(chatId, `❌ Could not fetch data for <b>@${esc(username)}</b> from Fragment.`, { parse_mode: "HTML" });
      return;
    }

    try {
      const imgBuf = await generateFragmentCard(data);
      await bot.sendPhoto(chatId, imgBuf, {
        reply_markup: { inline_keyboard: [[
          { text: "Fragment", url: `https://fragment.com/username/${encodeURIComponent(username)}` },
        ]] },
      });
    } catch {
      await bot.sendMessage(chatId,
        `<b>${esc(username)}.t.me</b> — ${data.status}`,
        { parse_mode: "HTML" }
      );
    }
  });

  // ── /similar <username> ────────────────────────────────────────────────────
  bot.onText(/^\/similar(?:@\w+)?\s*(.*)$/, async (msg, match) => {
    const chatId = msg.chat.id;
    const arg = (match?.[1] ?? "").trim();
    if (!arg) {
      await bot.sendMessage(chatId,
        `This command requires an argument\n<code>/similar &lt;username&gt;</code>`,
        { parse_mode: "HTML" }
      );
      return;
    }
    const username = arg.replace(/^@/, "");
    const thinking = await bot.sendMessage(chatId, "🔍 Searching Fragment…");
    const results = await searchFragmentSimilar(username);
    await bot.deleteMessage(chatId, thinking.message_id).catch(() => {});

    try {
      const imgBuf = await generateSimilarCard(username, results);
      await bot.sendPhoto(chatId, imgBuf, {
        reply_markup: { inline_keyboard: [[
          { text: "Fragment", url: `https://fragment.com/username/search?query=${encodeURIComponent(username)}` },
        ]] },
      });
    } catch {
      const fallback = results.length === 0
        ? "No similar usernames found."
        : results.map(r => `• @${esc(r.username)} — ${esc(r.status)}`).join("\n");
      await bot.sendMessage(chatId, `<b>@${esc(username)}</b>\n\n${fallback}`, { parse_mode: "HTML" });
    }
  });

  // ── /balance <username> ────────────────────────────────────────────────────
  bot.onText(/^\/balance(?:@\w+)?\s*(.*)$/, async (msg, match) => {
    const chatId = msg.chat.id;
    const arg = (match?.[1] ?? "").trim();
    if (!arg) {
      await bot.sendMessage(chatId,
        `This command requires an argument\n<code>/balance &lt;@username&gt;</code>`,
        { parse_mode: "HTML" }
      );
      return;
    }
    const username = arg.replace(/^@/, "");
    const thinking = await bot.sendMessage(chatId, "🔍 Fetching wallet balance…");

    // 1. Resolve username → TON address (Fragment → TON DNS fallback)
    const fragData = await lookupFragment(username);
    let address = fragData?.ownerAddress ?? null;
    if (!address) address = await resolveUsernameToAddress(username);

    if (!address) {
      await bot.deleteMessage(chatId, thinking.message_id).catch(() => {});
      await bot.sendMessage(chatId,
        `❌ Could not find a TON wallet linked to <b>@${esc(username)}</b>.\n\nThis works for usernames purchased on Fragment with a connected TON wallet.`,
        { parse_mode: "HTML" }
      );
      return;
    }

    // 2. Get balance from TON API
    const bal = await getTonBalance(address);
    await bot.deleteMessage(chatId, thinking.message_id).catch(() => {});

    if (!bal) {
      await bot.sendMessage(chatId, `❌ Could not fetch balance for <b>@${esc(username)}</b>.`, { parse_mode: "HTML" });
      return;
    }

    const tonStr = bal.tonBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    const usdStr = "$" + bal.usdBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    try {
      const imgBuf = await generateBalanceCard(username, tonStr, usdStr);
      await bot.sendPhoto(chatId, imgBuf, {
        reply_markup: { inline_keyboard: [[
          { text: "Tonviewer", url: `https://tonviewer.com/${encodeURIComponent(address)}` },
        ]] },
      });
    } catch {
      await bot.sendMessage(chatId,
        `<b>@${esc(username)}'s Balance</b>\n\n💎 TON: <code>${tonStr}</code>\n💵 USD: <code>${usdStr}</code>`,
        { parse_mode: "HTML" }
      );
    }
  });

  // ── /nfts <username> ──────────────────────────────────────────────────────
  bot.onText(/^\/nfts(?:@\w+)?\s*(.*)$/, async (msg, match) => {
    const chatId = msg.chat.id;
    const arg = (match?.[1] ?? "").trim();
    if (!arg) {
      await bot.sendMessage(chatId,
        `This command requires an argument\n<code>/nfts &lt;username&gt;</code>`,
        { parse_mode: "HTML" }
      );
      return;
    }
    const username = arg.replace(/^@/, "");
    const thinking = await bot.sendMessage(chatId, "🔍 Fetching username NFTs…");

    const fragData = await lookupFragment(username);
    let address = fragData?.ownerAddress ?? null;
    if (!address) address = await resolveUsernameToAddress(username);

    if (!address) {
      await bot.deleteMessage(chatId, thinking.message_id).catch(() => {});
      await bot.sendMessage(chatId,
        `❌ Could not find a TON wallet for <b>@${esc(username)}</b>.\n\nThis works for usernames purchased on Fragment.`,
        { parse_mode: "HTML" }
      );
      return;
    }

    const nfts = await getUsernameNfts(address);
    await bot.deleteMessage(chatId, thinking.message_id).catch(() => {});

    if (nfts.length === 0) {
      await bot.sendMessage(chatId,
        `📭 <b>@${esc(username)}</b> doesn't own any username NFTs on TON.`,
        { parse_mode: "HTML" }
      );
      return;
    }

    const imgBuf = await generateNftCard(username, nfts.slice(0, 4), nfts.length);
    await bot.sendPhoto(chatId, imgBuf, {
      reply_markup: { inline_keyboard: [[
        { text: "🔗 View All on Fragment", url: `https://fragment.com/?query=${encodeURIComponent(username)}&sort=price_asc` },
      ]] },
    });
  });

  // ── /numbers ───────────────────────────────────────────────────────────────
  bot.onText(/^\/numbers(@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    const thinking = await bot.sendMessage(chatId, "🔍 Fetching top number auctions…");
    const auctions = await fetchTopNumbers(10);
    await bot.deleteMessage(chatId, thinking.message_id).catch(() => {});

    if (auctions.length === 0) {
      await bot.sendMessage(chatId, "❌ Could not fetch number auctions from Fragment right now.");
      return;
    }

    const imgBuf = await generateNumbersImage(auctions);
    await bot.sendPhoto(chatId, imgBuf, {
      reply_markup: { inline_keyboard: [[
        { text: "🔗 View on Fragment", url: "https://fragment.com/numbers" },
      ]] },
    });
  });

  // ── /premium ───────────────────────────────────────────────────────────────
  bot.onText(/^\/premium(@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    const plans = await fetchPremiumPlans();
    const star = getAnimatedEmoji("star");   // ⭐ from TgPremiumIcon — Premium star

    const lines = plans.map(p => {
      const tonStr = p.ton > 0 ? ` (${p.ton} TON)` : "";
      return `${star} <b>${p.label}:</b> $${p.usd.toFixed(2)}${tonStr}`;
    });

    await bot.sendMessage(chatId, lines.join("\n"), {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[
        { text: "⭐ Buy Premium", url: "https://fragment.com/premium" },
      ]] },
    });
  });

  // ── Inline keyboard callbacks ─────────────────────────────────────────────
  bot.on("callback_query", async (query) => {
    const data  = query.data ?? "";
    const chatId = query.message?.chat.id;
    const msgId  = query.message?.message_id;
    if (!chatId) return;

    // ── /start quick-action buttons ──
    if (data.startsWith("cmd:")) {
      const cmd = data.slice(4);
      try { await bot.answerCallbackQuery(query.id); } catch {}
      if (cmd === "top") {
        const userId = query.from.id;
        const loadingMsg = await bot.sendMessage(chatId, "⏳ Fetching top 10...");
        try {
          const res = await axios.get("https://api.coingecko.com/api/v3/coins/markets", {
            params: { vs_currency: "usd", order: "market_cap_desc", per_page: 10, page: 1, sparkline: false, price_change_percentage: "24h" },
            timeout: 10000,
          });
          const lines = (res.data as Array<{ name: string; symbol: string; current_price: number; price_change_percentage_24h: number; id: string }>).map((coin, i) => {
            const change = coin.price_change_percentage_24h ?? 0;
            const up = change >= 0;
            const sign = up ? "+" : "";
            const animated = getCoinAnimatedEmoji(coin.id);
            const dir = getDirectionEmoji(up);
            const price = formatPrice(coin.current_price);
            return `${i + 1}. ${animated} <b>${esc(coin.name)}</b> (${esc(coin.symbol.toUpperCase())})\n   ${esc(price)}  ${dir} ${sign}${change.toFixed(2)}%`;
          });
          const trophy2 = getAnimatedEmoji("trophy");
          const bolt3   = getAnimatedEmoji("bolt");
          await bot.editMessageText(
            `${trophy2} <b>Top 10 Cryptos by Market Cap</b>\n\n${lines.join("\n\n")}`,
            { chat_id: chatId, message_id: loadingMsg.message_id, parse_mode: "HTML" }
          );
        } catch {
          await bot.editMessageText("❌ Failed to fetch. Try again.", { chat_id: chatId, message_id: loadingMsg.message_id });
        }
      } else if (cmd === "trivia") {
        sendCategoryPicker(bot, chatId);
      } else if (cmd === "giveaway") {
        if (query.message?.chat.type !== "private") {
          await bot.sendMessage(chatId, `🎁 <b>Giveaway Manager</b>\n\nPlease open my DM to create and manage giveaways.`, { parse_mode: "HTML" });
        } else {
          await sendGiveawayMenu(bot, chatId, query.from.id, query.from.first_name);
        }
      }
      return;
    }

    // ── Trivia: category chosen ──
    if (data.startsWith("trivia_cat:")) {
      const categoryId = data.replace("trivia_cat:", "");
      try { await bot.answerCallbackQuery(query.id, { text: "Choose rounds ↓" }); } catch {}
      sendRoundPicker(bot, chatId, categoryId, msgId!);
      return;
    }

    // ── Trivia: rounds chosen ──
    if (data.startsWith("trivia_rounds:")) {
      const [, categoryId, roundsStr] = data.split(":");
      const rounds = parseInt(roundsStr, 10) || 10;
      try {
        await bot.answerCallbackQuery(query.id, { text: `Starting ${rounds} rounds…` });
        await bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId });
      } catch {}
      await startTriviaWithCategory(bot, chatId, categoryId, rounds);
      return;
    }

    // ── Giveaway menu ──
    if (data.startsWith("gw_menu:")) {
      const action = data.slice("gw_menu:".length);
      const userId = query.from.id;

      switch (action) {
        case "new":
          try { await bot.answerCallbackQuery(query.id); } catch {}
          await startGiveawayWizard(bot, userId, chatId);
          break;

        case "manage": {
          try { await bot.answerCallbackQuery(query.id); } catch {}
          const { getUserGiveaways } = await import("./giveaway/manager.js");
          const mine = getUserGiveaways(userId);
          if (mine.length === 0) {
            await bot.sendMessage(chatId, `📋 <b>Manage Giveaways</b>\n\nYou have no active giveaways.`, {
              parse_mode: "HTML",
              reply_markup: { inline_keyboard: [[{ text: "← Back", callback_data: "gw_menu:back" }]] },
            });
          } else {
            const rows = mine.map((g) => [{
              text: `🎁 ${g.title} (${g.participants.size} entries)`,
              callback_data: `gw_manage:${g.id}`,
            }]);
            rows.push([{ text: "← Back", callback_data: "gw_menu:back" }]);
            await bot.sendMessage(chatId, `📋 <b>Your Active Giveaways</b>`, {
              parse_mode: "HTML",
              reply_markup: { inline_keyboard: rows },
            });
          }
          break;
        }

        case "support":
          try { await bot.answerCallbackQuery(query.id, { text: "Thank you! ❤️" }); } catch {}
          await bot.sendMessage(chatId,
            `⭐ <b>Support Us</b>\n\nThank you for using Cryptiq! We hope you enjoy every feature. ❤️`,
            { parse_mode: "HTML" }
          );
          break;

        case "builder":
          try { await bot.answerCallbackQuery(query.id); } catch {}
          await bot.sendMessage(chatId,
            `⚙️ <b>Button Builder</b>\n\nAdd custom "Join Channel" buttons to your giveaway posts.\n\n` +
            `When creating a giveaway, after setting the channel gate you can add up to 3 custom buttons that participants must click before entering.\n\n` +
            `<i>Full button builder coming soon!</i>`,
            { parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "← Back", callback_data: "gw_menu:back" }]] } }
          );
          break;

        case "language":
          try { await bot.answerCallbackQuery(query.id, { text: "🇬🇧 English only for now." }); } catch {}
          break;

        case "back":
          try { await bot.answerCallbackQuery(query.id); } catch {}
          await sendGiveawayMenu(bot, chatId, userId, query.from.first_name);
          break;
      }
      return;
    }

    // ── Giveaway wizard ──
    if (data.startsWith("gw_wiz:")) {
      const action = data.slice("gw_wiz:".length);
      await handleWizardCallback(bot, query, action);
      return;
    }

    // ── Giveaway participate ──
    if (data.startsWith("gw_join:")) {
      const giveawayId = data.slice("gw_join:".length);
      await handleParticipate(bot, query, giveawayId);
      return;
    }

    // ── Giveaway requirements re-check ──
    if (data.startsWith("gw_check:")) {
      const giveawayId = data.slice("gw_check:".length);
      await handleCheckAgain(bot, query, giveawayId);
      return;
    }

    // ── Giveaway CAPTCHA answer ──
    if (data.startsWith("gw_captcha:")) {
      const parts         = data.split(":");
      const giveawayId    = parts[1] ?? "";
      const tokenOrWrong  = parts[2] ?? "";
      await handleCaptchaAnswer(bot, query, giveawayId, tokenOrWrong);
      return;
    }

    // ── Manage specific giveaway ──
    if (data.startsWith("gw_manage:")) {
      const giveawayId = data.slice("gw_manage:".length);
      const giveaway = activeGiveaways.get(giveawayId);
      try { await bot.answerCallbackQuery(query.id); } catch {}
      if (!giveaway) {
        await bot.sendMessage(chatId, "⚠️ Giveaway not found or already ended.");
        return;
      }
      const { endGiveaway } = await import("./giveaway/manager.js");
      await bot.sendMessage(chatId,
        `🎁 <b>${giveaway.title}</b>\n👥 Entries: ${giveaway.participants.size}`,
        {
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🏁 End Now & Pick Winner", callback_data: `gw_end:${giveawayId}` }],
              [{ text: "← Back", callback_data: "gw_menu:manage" }],
            ],
          },
        }
      );
      return;
    }

    // ── End a giveaway early ──
    if (data.startsWith("gw_end:")) {
      const giveawayId = data.slice("gw_end:".length);
      try { await bot.answerCallbackQuery(query.id, { text: "Ending giveaway…" }); } catch {}
      const { endGiveaway } = await import("./giveaway/manager.js");
      await endGiveaway(bot, giveawayId);
      await bot.sendMessage(chatId, "✅ Giveaway ended and winner announced!");
      return;
    }
  });

  // ── All messages ──────────────────────────────────────────────────────────
  const RESERVED = new Set(["start", "help", "top", "trivia", "stoptrivia", "giveaway",
    "fragment", "similar", "balance", "nfts", "numbers", "premium"]);

  bot.on("message", async (msg) => {
    // Handle native chat picker result (request_chat)
    const chatShared = (msg as any).chat_shared;
    if (chatShared) {
      await handleWizardChatShared(bot, msg, chatShared);
      return;
    }

    // Handle wizard media (banner upload)
    if (msg.photo || msg.document || msg.video || msg.animation) {
      const handled = await handleWizardMedia(bot, msg);
      if (handled) return;
    }

    if (!msg.text) return;
    const text = msg.text.trim();

    if (text.startsWith("/")) {
      const raw = text.slice(1).split("@")[0].split(" ")[0].toLowerCase();
      if (RESERVED.has(raw)) return;
      await handleCryptoCommand(bot, msg, raw);
    } else {
      // Trivia ALWAYS has priority — prevents wizard from consuming group answers
      const triviaHandled = handleTriviaAnswer(bot, msg);
      if (!triviaHandled) {
        // Wizard text only runs in private chat and only if no trivia was running
        await handleWizardText(bot, msg);
      }
    }
  });

  bot.on("polling_error", (err) => logger.error({ err }, "Telegram polling error"));

  return bot;
}
