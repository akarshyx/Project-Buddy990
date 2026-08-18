import TelegramBot from "node-telegram-bot-api";
import { logger } from "../lib/logger.js";

const coinEmojiMap = new Map<string, string>();
let upArrowEmojiId: string | null = null;
let downArrowEmojiId: string | null = null;
let loadedPacks = false;

// Extra animated emoji IDs for bot messages
const extraEmojiMap = new Map<string, string>();

export const FALLBACK_EMOJI: Record<string, string> = {
  bitcoin: "🟠", btc: "🟠",
  ethereum: "🔵", eth: "🔵",
  solana: "🟣", sol: "🟣",
  binancecoin: "🟡", bnb: "🟡",
  ripple: "🔵", xrp: "🔵",
  cardano: "🔵", ada: "🔵",
  dogecoin: "🟡", doge: "🟡",
  "avalanche-2": "🔴", avax: "🔴",
  chainlink: "🔵", link: "🔵",
  polkadot: "🩷", dot: "🩷",
  litecoin: "⚫", ltc: "⚫",
  tron: "🔴", trx: "🔴",
  uniswap: "🩷", uni: "🩷",
  cosmos: "⚪", atom: "⚪",
  pepe: "🟢",
  notcoin: "🟡", not: "🟡",
  "the-open-network": "🔵", ton: "🔵",
  "dogwifcoin": "🟠", wif: "🟠",
  bonk: "🟠",
  "shiba-inu": "🟠", shib: "🟠",
};

const CRYPTO_COINS_ORDER = [
  "bitcoin", "ethereum", "binancecoin", "solana", "ripple",
  "cardano", "dogecoin", "polkadot", "litecoin", "chainlink",
  "uniswap", "avalanche-2", "tron", "cosmos", "shiba-inu",
  "the-open-network", "notcoin", "pepe", "dogwifcoin", "bonk",
];

const UP_EMOJI_CHARS   = new Set(["▲", "🔺", "📈", "⬆️", "⬆", "↑", "🟢", "✅"]);
const DOWN_EMOJI_CHARS = new Set(["▼", "🔻", "📉", "⬇️", "⬇", "↓", "🔴", "❌"]);

// Emoji chars we want from extra packs
const EXTRA_WANT: Record<string, string> = {
  "🔥": "fire",
  "💎": "diamond",
  "🚀": "rocket",
  "🏆": "trophy",
  "⚡": "bolt",
  "💰": "money",
  "🎯": "target",
  "✨": "sparkle",
  "💥": "boom",
  "🌟": "star",
  "⭐": "star",       // TgPremiumIcon — regular star (premium)
  "🎉": "party",
  "🥳": "celebrate",
  "🎊": "confetti",
  "🐸": "pepe",
  "👋": "wave",
  "📊": "chart",
  "🎮": "game",
  "🎁": "gift",
  "💡": "idea",
  "🔔": "bell",
  "👑": "crown",
  "👇": "point",      // pointing down — trivia category picker
  "✅": "check",      // checkmark — trivia round picker
};

type StickerExt = TelegramBot.Sticker & { custom_emoji_id?: string };
type BotExt = TelegramBot & { getStickerSet: (name: string) => Promise<TelegramBot.StickerSet> };

async function tryLoadPack(
  bot: TelegramBot,
  packName: string,
  onLoaded: (stickers: StickerExt[]) => void
): Promise<void> {
  try {
    const set = await (bot as BotExt).getStickerSet(packName);
    logger.info({ pack: packName, count: set.stickers.length }, "Loaded emoji pack");
    onLoaded(set.stickers as StickerExt[]);
  } catch (err) {
    logger.warn({ pack: packName, err: String(err) }, "Could not load emoji pack");
  }
}

function scanForExtras(stickers: StickerExt[]): void {
  for (const s of stickers) {
    const eid = s.custom_emoji_id;
    if (!eid) continue;
    const ch = s.emoji ?? "";
    const key = EXTRA_WANT[ch];
    if (key && !extraEmojiMap.has(key)) {
      extraEmojiMap.set(key, eid);
    }
  }
}

export async function loadCryptoEmojiPacks(bot: TelegramBot): Promise<void> {
  if (loadedPacks) return;
  loadedPacks = true;

  // 1. NewsEmoji — up/down arrows + extras
  await tryLoadPack(bot, "NewsEmoji", (stickers) => {
    for (const s of stickers) {
      const eid = s.custom_emoji_id;
      if (!eid) continue;
      const ch = s.emoji ?? "";
      if (!upArrowEmojiId && UP_EMOJI_CHARS.has(ch)) {
        upArrowEmojiId = eid;
        logger.info({ eid, ch }, "Mapped up arrow");
      }
      if (!downArrowEmojiId && DOWN_EMOJI_CHARS.has(ch)) {
        downArrowEmojiId = eid;
        logger.info({ eid, ch }, "Mapped down arrow");
      }
    }
    if (!upArrowEmojiId   && stickers[0]?.custom_emoji_id) upArrowEmojiId   = stickers[0].custom_emoji_id!;
    if (!downArrowEmojiId && stickers[1]?.custom_emoji_id) downArrowEmojiId = stickers[1].custom_emoji_id!;
    scanForExtras(stickers);
  });

  // 2. Cryptocoins_kotletovv — coin logos
  await tryLoadPack(bot, "Cryptocoins_kotletovv", (stickers) => {
    for (let i = 0; i < Math.min(CRYPTO_COINS_ORDER.length, stickers.length); i++) {
      const eid = stickers[i].custom_emoji_id;
      if (eid) coinEmojiMap.set(CRYPTO_COINS_ORDER[i], eid);
    }
  });

  // 3. SolanaRetro — dedicated SOL emoji
  await tryLoadPack(bot, "SolanaRetro", (stickers) => {
    const eid = stickers[0]?.custom_emoji_id;
    if (eid) { coinEmojiMap.set("solana", eid); coinEmojiMap.set("sol", eid); }
    scanForExtras(stickers);
  });

  // 4. BlumMemeEmoji — extra fun emoji (fire, diamond, rocket…)
  await tryLoadPack(bot, "BlumMemeEmoji", (stickers) => {
    scanForExtras(stickers);
  });

  // 5. MajorNews — more emoji variety
  await tryLoadPack(bot, "MajorNews", (stickers) => {
    scanForExtras(stickers);
  });

  // 6. FinanceEmoji — money, charts
  await tryLoadPack(bot, "FinanceEmoji", (stickers) => {
    scanForExtras(stickers);
  });

  // 7. iconemoji1
  await tryLoadPack(bot, "iconemoji1", (stickers) => {
    scanForExtras(stickers);
  });

  // 8. tgmacicons
  await tryLoadPack(bot, "tgmacicons", (stickers) => {
    scanForExtras(stickers);
  });

  // 9. PepeEmoji — meme/fun animated emojis
  await tryLoadPack(bot, "PepeEmoji", (stickers) => {
    scanForExtras(stickers);
  });

  // 10. ZNV_CLAN_by_TgEmodziBot — extra animated emojis
  await tryLoadPack(bot, "ZNV_CLAN_by_TgEmodziBot", (stickers) => {
    scanForExtras(stickers);
  });

  // 11. UnigramIcons — UI/app style animated icons
  await tryLoadPack(bot, "UnigramIcons", (stickers) => {
    scanForExtras(stickers);
  });

  // 12. AttractiveEmoji — decorative animated emojis
  await tryLoadPack(bot, "AttractiveEmoji", (stickers) => {
    scanForExtras(stickers);
  });

  // 13. Gift emoji pack — for giveaway messages
  await tryLoadPack(bot, "gift0emoji_5837059369300132790_by_GiftChangesHelper2Bot", (stickers) => {
    scanForExtras(stickers);
  });

  // 14. TgPremiumIcon — Telegram Premium star icon
  await tryLoadPack(bot, "TgPremiumIcon", (stickers) => {
    scanForExtras(stickers);
  });

  // 15. tgiosicons — iOS-style Telegram UI icons
  await tryLoadPack(bot, "tgiosicons", (stickers) => {
    scanForExtras(stickers);
  });

  // 16. UndergroundComEmoji — underground community animated emoji
  await tryLoadPack(bot, "UndergroundComEmoji", (stickers) => {
    scanForExtras(stickers);
  });

  // 17. PencilEmoji — creative/pencil themed animated emoji
  await tryLoadPack(bot, "PencilEmoji", (stickers) => {
    scanForExtras(stickers);
  });

  logger.info(
    { coins: coinEmojiMap.size, extras: extraEmojiMap.size, upArrow: !!upArrowEmojiId, downArrow: !!downArrowEmojiId },
    "Emoji maps ready"
  );
}

/** Animated <tg-emoji> for a known coin (HTML parse mode only). */
export function getCoinAnimatedEmoji(coinId: string): string {
  const key = coinId.toLowerCase();
  const eid = coinEmojiMap.get(key);
  const fallback = FALLBACK_EMOJI[key] ?? "🪙";
  return eid ? `<tg-emoji emoji-id="${eid}">${fallback}</tg-emoji>` : fallback;
}

/** Animated up/down arrow from NewsEmoji. Falls back to plain emoji. */
export function getDirectionEmoji(isUp: boolean): string {
  if (isUp  && upArrowEmojiId)   return `<tg-emoji emoji-id="${upArrowEmojiId}">🟢</tg-emoji>`;
  if (!isUp && downArrowEmojiId) return `<tg-emoji emoji-id="${downArrowEmojiId}">🔴</tg-emoji>`;
  return isUp ? "🟢" : "🔴";
}

/** Get an extra animated emoji by logical name (fire/diamond/rocket/trophy/bolt…). Falls back to plain. */
const EXTRA_FALLBACK: Record<string, string> = {
  fire: "🔥", diamond: "💎", rocket: "🚀", trophy: "🏆",
  bolt: "⚡", money: "💰", target: "🎯", sparkle: "✨",
  boom: "💥", star: "⭐", party: "🎉", celebrate: "🥳", confetti: "🎊",
  pepe: "🐸", wave: "👋", chart: "📊", game: "🎮",
  gift: "🎁", idea: "💡", bell: "🔔", crown: "👑",
  point: "👇", check: "✅",
};
export function getAnimatedEmoji(name: string): string {
  const eid = extraEmojiMap.get(name);
  const fallback = EXTRA_FALLBACK[name] ?? "✨";
  return eid ? `<tg-emoji emoji-id="${eid}">${fallback}</tg-emoji>` : fallback;
}

export function getCoinFallbackEmoji(coinId: string): string {
  return FALLBACK_EMOJI[coinId.toLowerCase()] ?? "🪙";
}
