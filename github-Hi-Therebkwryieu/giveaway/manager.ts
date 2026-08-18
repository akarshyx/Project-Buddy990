import TelegramBot from "node-telegram-bot-api";
import { logger } from "../logger.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RequiredChannel {
  id: number | string;
  title: string;
  username?: string;
  isChannel: boolean;
}

export interface GiveawayRequirements {
  activeInGroup: boolean;
  nameContains: string;
  bioContains: string;
  telegramPremium: boolean;
}

export interface Giveaway {
  id: string;
  title: string;
  hostChatId: number | string;
  hostedBy?: string;
  winners: number;
  endsAt: number;
  antiBot: boolean;
  requiredChannels: RequiredChannel[];
  requirements: GiveawayRequirements;
  notes?: string;
  crossPost: boolean;
  postedMsgIds: Array<{ chatId: number | string; msgId: number }>;
  creatorId: number;
  participants: Map<number, { username?: string; firstName?: string; joinedAt: number }>;
  ended: boolean;
}

// ── State ─────────────────────────────────────────────────────────────────────

export const activeGiveaways = new Map<string, Giveaway>();

// Captcha sessions: userId → { giveawayId, token, expiresAt }
const captchaSessions = new Map<string, { giveawayId: string; userId: number; expiresAt: number }>();

// ── Animal Captcha Data ────────────────────────────────────────────────────────

const ANIMALS = [
  { name: "Dog",      display: "Dogs",      emoji: "🐶", img: "1f436" },
  { name: "Cat",      display: "Cats",      emoji: "🐱", img: "1f431" },
  { name: "Bear",     display: "Bears",     emoji: "🐻", img: "1f43b" },
  { name: "Panda",    display: "Pandas",    emoji: "🐼", img: "1f43c" },
  { name: "Tiger",    display: "Tigers",    emoji: "🐯", img: "1f42f" },
  { name: "Lion",     display: "Lions",     emoji: "🦁", img: "1f981" },
  { name: "Monkey",   display: "Monkeys",   emoji: "🐵", img: "1f435" },
  { name: "Penguin",  display: "Penguins",  emoji: "🐧", img: "1f427" },
  { name: "Frog",     display: "Frogs",     emoji: "🐸", img: "1f438" },
  { name: "Elephant", display: "Elephants", emoji: "🐘", img: "1f418" },
  { name: "Giraffe",  display: "Giraffes",  emoji: "🦒", img: "1f992" },
  { name: "Turtle",   display: "Turtles",   emoji: "🐢", img: "1f422" },
  { name: "Rabbit",   display: "Rabbits",   emoji: "🐰", img: "1f430" },
  { name: "Koala",    display: "Koalas",    emoji: "🐨", img: "1f428" },
  { name: "Fox",      display: "Foxes",     emoji: "🦊", img: "1f98a" },
  { name: "Wolf",     display: "Wolves",    emoji: "🐺", img: "1f43a" },
  { name: "Cow",      display: "Cows",      emoji: "🐮", img: "1f42e" },
  { name: "Pig",      display: "Pigs",      emoji: "🐷", img: "1f437" },
];

const NON_ANIMALS = ["Chair", "Table", "Lamp", "Book", "Phone", "Car", "Tree", "Cloud", "Stone", "Cup"];

function animalImageUrl(codepoint: string): string {
  // Use Noto Emoji 512px PNG from Google Fonts GitHub (stable CDN)
  return `https://raw.githubusercontent.com/googlefonts/noto-emoji/main/png/512/emoji_u${codepoint}.png`;
}

function rnd(max: number) { return Math.floor(Math.random() * max); }
function randNum() { return Math.floor(Math.random() * 97) + 2; }

function buildCaptchaOptions(correctDisplay: string): {
  buttons: Array<{ text: string; correct: boolean }>;
} {
  // Correct answer label — hedging style
  const correctStyles = [
    `maybe ${correctDisplay}`,
    `${correctDisplay}?`,
    `kinda ${correctDisplay}`,
    `I think ${correctDisplay}`,
  ];
  const correctLabel = correctStyles[rnd(correctStyles.length)];

  // Pick 3 wrong animals (excluding correct)
  const wrongPool = ANIMALS.filter((a) => a.display !== correctDisplay);
  const shuffledWrong = wrongPool.sort(() => Math.random() - 0.5).slice(0, 3);

  // Funny wrong label formatters
  const wrongFormatters: ((name: string) => string)[] = [
    (n) => `${randNum()} · ${n}`,
    (n) => `${n} lol`,
    (n) => `${randNum()} · ${NON_ANIMALS[rnd(NON_ANIMALS.length)]}`,
    (n) => `definitely ${n}`,
    (n) => `${n}??`,
    (n) => `${randNum()} · ${n}`,
  ];

  const wrongButtons = shuffledWrong.map((a, i) => ({
    text: `🎁 ${wrongFormatters[i % wrongFormatters.length](a.display)}`,
    correct: false,
  }));

  const all = [{ text: `🎁 ${correctLabel}`, correct: true }, ...wrongButtons].sort(() => Math.random() - 0.5);
  return { buttons: all };
}

function buildAnimalCaptcha(giveawayId: string, userId: number) {
  const animal = ANIMALS[rnd(ANIMALS.length)];
  const token = `${Date.now()}_${userId}_${Math.random().toString(36).slice(2)}`;

  captchaSessions.set(token, { giveawayId, userId, expiresAt: Date.now() + 180_000 });

  const { buttons } = buildCaptchaOptions(animal.display);

  const keyboard: TelegramBot.InlineKeyboardMarkup = {
    inline_keyboard: [
      [
        {
          text: buttons[0].text,
          callback_data: buttons[0].correct ? `gw_captcha:${giveawayId}:${token}` : `gw_captcha:${giveawayId}:wrong`,
        },
        {
          text: buttons[1].text,
          callback_data: buttons[1].correct ? `gw_captcha:${giveawayId}:${token}` : `gw_captcha:${giveawayId}:wrong`,
        },
      ],
      [
        {
          text: buttons[2].text,
          callback_data: buttons[2].correct ? `gw_captcha:${giveawayId}:${token}` : `gw_captcha:${giveawayId}:wrong`,
        },
        {
          text: buttons[3].text,
          callback_data: buttons[3].correct ? `gw_captcha:${giveawayId}:${token}` : `gw_captcha:${giveawayId}:wrong`,
        },
      ],
    ],
  };

  return {
    imageUrl: animalImageUrl(animal.img),
    caption: `✨ <b>Select the correct animal</b>`,
    keyboard,
    token,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function isUserMemberOf(
  bot: TelegramBot,
  chatId: number | string,
  userId: number
): Promise<boolean> {
  try {
    const member = await bot.getChatMember(chatId as any, userId);
    return ["member", "administrator", "creator"].includes(member.status);
  } catch {
    return false;
  }
}

export async function checkAllChannels(
  bot: TelegramBot,
  giveaway: Giveaway,
  userId: number
): Promise<{ passed: boolean; failed: RequiredChannel[] }> {
  const failed: RequiredChannel[] = [];
  for (const ch of giveaway.requiredChannels) {
    const ok = await isUserMemberOf(bot, ch.id, userId);
    if (!ok) failed.push(ch);
  }
  return { passed: failed.length === 0, failed };
}

function checkProfileRequirements(
  giveaway: Giveaway,
  user: TelegramBot.User
): { passed: boolean; reason?: string } {
  const r = giveaway.requirements;
  const fullName = `${user.first_name ?? ""} ${user.last_name ?? ""}`.toLowerCase();
  if (r.nameContains && !fullName.includes(r.nameContains.toLowerCase())) {
    return { passed: false, reason: `Your name must contain "${r.nameContains}"` };
  }
  if (r.telegramPremium && !(user as any).is_premium) {
    return { passed: false, reason: "Telegram Premium is required to participate" };
  }
  return { passed: true };
}

function buildJoinKeyboard(
  giveawayId: string,
  failed: RequiredChannel[]
): TelegramBot.InlineKeyboardMarkup {
  const rows: TelegramBot.InlineKeyboardButton[][] = failed.map((ch) => {
    const link = ch.username
      ? `https://t.me/${ch.username}`
      : `https://t.me/c/${String(ch.id).replace("-100", "")}`;
    return [{ text: `📢 Join ${ch.title}`, url: link }];
  });
  rows.push([{ text: "✅ Check Again", callback_data: `gw_check:${giveawayId}` }]);
  return { inline_keyboard: rows };
}

// ── Public: create giveaway ───────────────────────────────────────────────────

export function createGiveaway(opts: {
  id: string;
  title: string;
  hostChatId: number | string;
  hostedBy?: string;
  winners: number;
  endsAt: number;
  antiBot: boolean;
  requiredChannels: RequiredChannel[];
  requirements: GiveawayRequirements;
  notes?: string;
  crossPost: boolean;
  postedMsgIds: Array<{ chatId: number | string; msgId: number }>;
  creatorId: number;
}) {
  const giveaway: Giveaway = { ...opts, participants: new Map(), ended: false };
  activeGiveaways.set(opts.id, giveaway);
  logger.info({ id: opts.id, title: opts.title }, "Giveaway created");
  return giveaway;
}

// ── Public: get user giveaways ────────────────────────────────────────────────

export function getUserGiveaways(userId: number): Giveaway[] {
  return [...activeGiveaways.values()].filter((g) => g.creatorId === userId && !g.ended);
}

// ── Public: handle "Participate" callback (fallback if URL button not used) ───

export async function handleParticipate(
  bot: TelegramBot,
  query: TelegramBot.CallbackQuery,
  giveawayId: string
) {
  const user = query.from;
  const chatId = query.message?.chat.id;
  const chatType = query.message?.chat.type;

  const giveaway = activeGiveaways.get(giveawayId);
  if (!giveaway || giveaway.ended) {
    try { await bot.answerCallbackQuery(query.id, { text: "❌ This giveaway has ended." }); } catch {}
    return;
  }

  if (giveaway.participants.has(user.id)) {
    try {
      await bot.answerCallbackQuery(query.id, { text: "✅ You're already entered!", show_alert: true });
    } catch {}
    return;
  }

  try { await bot.answerCallbackQuery(query.id); } catch {}

  // Always redirect to DM for proper verification
  const botInfo = await bot.getMe().catch(() => null);
  const botUsername = botInfo?.username ?? "";
  const deepLink = `https://t.me/${botUsername}?start=gw_${giveawayId}`;

  if (chatType !== "private") {
    // Try to send DM to user
    try {
      await bot.sendMessage(
        user.id,
        `🎁 <b>${esc(giveaway.title)}</b>\n\nTap below to complete your entry:`,
        {
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [[{ text: "✅ Enter Giveaway", url: deepLink }]],
          },
        }
      );
      if (chatId) {
        await bot.sendMessage(
          chatId,
          `📩 @${esc(user.username ?? user.first_name ?? "")}, check your DMs!`,
          { parse_mode: "HTML" }
        );
      }
    } catch {
      // User hasn't started bot — show inline message
      if (chatId) {
        try {
          await bot.answerCallbackQuery(query.id, {
            text: `Open ${deepLink} to enter!`,
            show_alert: true,
          });
        } catch {}
      }
    }
    return;
  }

  // Already in DM — run full verification
  await runDmVerification(bot, giveaway, user, chatId ?? user.id);
}

// ── Public: /start gw_<id> deep link ─────────────────────────────────────────

export async function startDmJoinFlow(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  giveawayId: string
) {
  const userId = msg.from?.id;
  if (!userId || !msg.from) return;

  const giveaway = activeGiveaways.get(giveawayId);
  if (!giveaway || giveaway.ended) {
    await bot.sendMessage(msg.chat.id, "❌ This giveaway has ended or doesn't exist.");
    return;
  }

  if (giveaway.participants.has(userId)) {
    await bot.sendMessage(msg.chat.id, "✅ You're already entered in this giveaway! Good luck 🍀");
    return;
  }

  await runDmVerification(bot, giveaway, msg.from, msg.chat.id);
}

// ── Core DM verification flow ─────────────────────────────────────────────────

async function runDmVerification(
  bot: TelegramBot,
  giveaway: Giveaway,
  user: TelegramBot.User,
  chatId: number
) {
  // 1. Required channels check
  if (giveaway.requiredChannels.length > 0) {
    const { passed, failed } = await checkAllChannels(bot, giveaway, user.id);
    if (!passed) {
      await bot.sendMessage(
        chatId,
        `📢 <b>${esc(giveaway.title)}</b>\n\nJoin all required channels/groups first:`,
        { parse_mode: "HTML", reply_markup: buildJoinKeyboard(giveaway.id, failed) }
      );
      return;
    }
  }

  // 2. Profile requirements check
  const profileCheck = checkProfileRequirements(giveaway, user);
  if (!profileCheck.passed) {
    await bot.sendMessage(chatId, `❌ ${esc(profileCheck.reason ?? "Requirement not met.")}`, { parse_mode: "HTML" });
    return;
  }

  // 3. Anti-bot captcha
  if (giveaway.antiBot) {
    const captcha = buildAnimalCaptcha(giveaway.id, user.id);
    try {
      await bot.sendPhoto(chatId, captcha.imageUrl, {
        caption: captcha.caption,
        parse_mode: "HTML",
        reply_markup: captcha.keyboard,
      });
    } catch {
      // Fallback: send without image if URL fails
      await bot.sendMessage(chatId, captcha.caption, {
        parse_mode: "HTML",
        reply_markup: captcha.keyboard,
      });
    }
    return;
  }

  // 4. All passed — enter giveaway
  await enterGiveaway(bot, giveaway, user, chatId);
}

// ── Public: Check Again after joining channels ────────────────────────────────

export async function handleCheckAgain(
  bot: TelegramBot,
  query: TelegramBot.CallbackQuery,
  giveawayId: string
) {
  const user = query.from;
  const chatId = query.message?.chat.id ?? user.id;

  try { await bot.answerCallbackQuery(query.id, { text: "Checking..." }); } catch {}

  const giveaway = activeGiveaways.get(giveawayId);
  if (!giveaway || giveaway.ended) {
    await bot.sendMessage(chatId, "❌ This giveaway has ended.");
    return;
  }

  if (giveaway.participants.has(user.id)) {
    await bot.sendMessage(chatId, "✅ You're already entered! Good luck 🍀");
    return;
  }

  // Re-run full DM verification
  await runDmVerification(bot, giveaway, user, chatId);
}

// ── Public: Captcha answer ────────────────────────────────────────────────────

export async function handleCaptchaAnswer(
  bot: TelegramBot,
  query: TelegramBot.CallbackQuery,
  giveawayId: string,
  tokenOrWrong: string
) {
  const user = query.from;
  const chatId = query.message?.chat.id ?? user.id;
  const msgId = query.message?.message_id;

  if (tokenOrWrong === "wrong") {
    try {
      await bot.answerCallbackQuery(query.id, { text: "❌ Wrong! Try again.", show_alert: true });
    } catch {}

    // Replace captcha with a new one
    const captcha = buildAnimalCaptcha(giveawayId, user.id);

    // Delete old message and send fresh captcha
    if (msgId) {
      try { await bot.deleteMessage(chatId, msgId); } catch {}
    }
    try {
      await bot.sendPhoto(chatId, captcha.imageUrl, {
        caption: captcha.caption,
        parse_mode: "HTML",
        reply_markup: captcha.keyboard,
      });
    } catch {
      await bot.sendMessage(chatId, captcha.caption, {
        parse_mode: "HTML",
        reply_markup: captcha.keyboard,
      });
    }
    return;
  }

  // Validate token
  const session = captchaSessions.get(tokenOrWrong);
  if (
    !session ||
    session.userId !== user.id ||
    session.giveawayId !== giveawayId ||
    session.expiresAt < Date.now()
  ) {
    try {
      await bot.answerCallbackQuery(query.id, { text: "⏰ Expired. Try again.", show_alert: true });
    } catch {}
    // Send fresh captcha
    const captcha = buildAnimalCaptcha(giveawayId, user.id);
    if (msgId) { try { await bot.deleteMessage(chatId, msgId); } catch {} }
    try {
      await bot.sendPhoto(chatId, captcha.imageUrl, {
        caption: captcha.caption,
        parse_mode: "HTML",
        reply_markup: captcha.keyboard,
      });
    } catch {
      await bot.sendMessage(chatId, captcha.caption, {
        parse_mode: "HTML",
        reply_markup: captcha.keyboard,
      });
    }
    return;
  }

  captchaSessions.delete(tokenOrWrong);
  try { await bot.answerCallbackQuery(query.id, { text: "✅ Correct!" }); } catch {}

  const giveaway = activeGiveaways.get(giveawayId);
  if (!giveaway || giveaway.ended) {
    await bot.sendMessage(chatId, "❌ This giveaway has ended.");
    return;
  }

  // Delete captcha message
  if (msgId) { try { await bot.deleteMessage(chatId, msgId); } catch {} }

  await enterGiveaway(bot, giveaway, user, chatId);
}

// ── Enter giveaway ────────────────────────────────────────────────────────────

async function enterGiveaway(
  bot: TelegramBot,
  giveaway: Giveaway,
  user: TelegramBot.User,
  chatId: number
) {
  if (giveaway.participants.has(user.id)) {
    await bot.sendMessage(chatId, "✅ You're already entered! Good luck 🍀");
    return;
  }

  giveaway.participants.set(user.id, {
    username: user.username,
    firstName: user.first_name,
    joinedAt: Date.now(),
  });

  logger.info({ giveawayId: giveaway.id, userId: user.id }, "User entered giveaway");

  await bot.sendMessage(
    chatId,
    `✓ Entry recorded.\n\nbot made with love by @arshxy`,
    { parse_mode: "HTML" }
  );

  // Update posted messages with new count
  updatePostedMessages(bot, giveaway).catch(() => {});
}

// ── Update giveaway messages ──────────────────────────────────────────────────

async function updatePostedMessages(bot: TelegramBot, giveaway: Giveaway) {
  const count = giveaway.participants.size;
  const diff = Math.max(0, giveaway.endsAt - Date.now());
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const timeLeft = d > 0 ? `in ${d} day${d !== 1 ? "s" : ""}` : h > 0 ? `in ${h}h ${m}m` : `in ${m}m`;

  const chList = giveaway.requiredChannels.map(
    (c) => `- Must be a member of ${c.username ? `@${c.username}` : c.title}`
  );
  const hostedPart = giveaway.hostedBy ? `Hosted By: ${giveaway.hostedBy}\n\n` : "";
  const condPart = chList.length > 0 ? `<b>Giveaway Conditions:</b>\n${chList.join("\n")}\n\n` : "";

  const text =
    `🎉 <b>${esc(giveaway.title)}</b> 🎉\n\n` +
    hostedPart +
    condPart +
    `Entries: ${count}\n\nGiveaway Ends In: <code>${timeLeft}</code>\n\n🙌🙌To participate in the giveaway, press the button below!`;

  for (const { chatId, msgId } of giveaway.postedMsgIds) {
    await bot.editMessageText(text, {
      chat_id: chatId as any,
      message_id: msgId,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "✅ Participate", callback_data: `gw_join:${giveaway.id}` }]],
      },
    }).catch(() => {});
  }
}

// ── Public: end giveaway ──────────────────────────────────────────────────────

export async function endGiveaway(bot: TelegramBot, giveawayId: string) {
  const giveaway = activeGiveaways.get(giveawayId);
  if (!giveaway || giveaway.ended) return;

  giveaway.ended = true;
  logger.info({ giveawayId, participants: giveaway.participants.size }, "Ending giveaway");

  const entries = [...giveaway.participants.entries()];

  if (entries.length === 0) {
    const text =
      `🎁 <b>${esc(giveaway.title)}</b>\n\n` +
      `😔 No participants entered.\nGiveaway has ended.`;
    for (const { chatId, msgId } of giveaway.postedMsgIds) {
      await bot.editMessageText(text, {
        chat_id: chatId as any, message_id: msgId, parse_mode: "HTML",
      }).catch(() => {});
    }
    activeGiveaways.delete(giveawayId);
    return;
  }

  // Pick winners
  const shuffled = entries.sort(() => Math.random() - 0.5);
  const winnerCount = Math.min(giveaway.winners, shuffled.length);
  const winners = shuffled.slice(0, winnerCount);

  const winnerMentions = winners
    .map(([uid, info]) =>
      info.username
        ? `@${info.username}`
        : `<a href="tg://user?id=${uid}">${esc(info.firstName ?? "User")}</a>`
    )
    .join(", ");

  const resultText =
    `🏆 <b>${esc(giveaway.title)} — Results!</b>\n\n` +
    `🎉 Winner${winnerCount > 1 ? "s" : ""}: ${winnerMentions}\n\n` +
    `Total entries: <b>${entries.length}</b>\n\nCongratulations! 🥳\n\nbot made with love by @arshxy`;

  for (const { chatId, msgId } of giveaway.postedMsgIds) {
    await bot.editMessageText(resultText, {
      chat_id: chatId as any, message_id: msgId, parse_mode: "HTML",
    }).catch(() => {});
  }

  // Announce in host chat
  await bot.sendMessage(giveaway.hostChatId as any, resultText, { parse_mode: "HTML" }).catch(() => {});

  // DM each winner
  for (const [uid, info] of winners) {
    await bot.sendMessage(
      uid,
      `🏆 <b>Congratulations!</b>\n\nYou won <b>${esc(giveaway.title)}</b>!\n\nThe host will contact you soon. 🎁`,
      { parse_mode: "HTML" }
    ).catch(() => {});
  }

  activeGiveaways.delete(giveawayId);
}
