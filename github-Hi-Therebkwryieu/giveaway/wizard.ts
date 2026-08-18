import TelegramBot from "node-telegram-bot-api";
import { createGiveaway, activeGiveaways } from "./manager.js";
import { logger } from "../logger.js";
import { getAnimatedEmoji } from "../cryptoEmoji.js";

// ── Types ─────────────────────────────────────────────────────────────────────

type WizardStep =
  | "host_chat"
  | "confirm_host"
  | "title"
  | "banner_prompt"
  | "banner_upload"
  | "hosted_by"
  | "winners"
  | "duration"
  | "antibot"
  | "required_channels"
  | "req_channels_text"
  | "requirements"
  | "req_name_input"
  | "req_bio_input"
  | "notes_prompt"
  | "notes_input"
  | "layout"
  | "review";

interface RequiredChannel {
  id: number | string;
  title: string;
  username?: string;
  isChannel: boolean;
}

interface WizardRequirements {
  activeInGroup: boolean;
  nameContains: string;
  bioContains: string;
  telegramPremium: boolean;
}

export interface WizardState {
  step: WizardStep;
  userId: number;
  chatId: number;
  hostChatId?: number | string;
  hostChatTitle?: string;
  hostChatUsername?: string;
  title?: string;
  bannerFileId?: string;
  bannerUrl?: string;
  hostedBy?: string;
  winners?: number;
  durationSeconds?: number;
  antiBot?: boolean;
  requiredChannels: RequiredChannel[];
  crossPost: boolean;
  requirements: WizardRequirements;
  notes?: string;
  layoutMsgId?: number;
  reviewMsgId?: number;
  // For request_chat flow
  pendingPickType?: "host" | "req_group" | "req_channel";
}

// ── State stores ──────────────────────────────────────────────────────────────

export const wizardStates = new Map<number, WizardState>();

// Recently used host chats per user
const recentChats = new Map<number, Array<{ id: number | string; title: string; username?: string }>>();

function addRecentChat(userId: number, chat: { id: number | string; title: string; username?: string }) {
  const list = recentChats.get(userId) ?? [];
  const filtered = list.filter((c) => String(c.id) !== String(chat.id));
  filtered.unshift(chat);
  recentChats.set(userId, filtered.slice(0, 5));
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase();
  // Pure seconds
  if (/^\d+$/.test(s)) {
    const v = parseInt(s, 10);
    return v >= 300 && v <= 31104000 ? v : null;
  }
  let total = 0;
  const matches = s.matchAll(/(\d+)\s*(d|h|m|s)/g);
  for (const m of matches) {
    const n = parseInt(m[1], 10);
    switch (m[2]) {
      case "d": total += n * 86400; break;
      case "h": total += n * 3600; break;
      case "m": total += n * 60; break;
      case "s": total += n; break;
    }
  }
  if (total === 0) return null;
  return total >= 300 && total <= 31104000 ? total : null;
}

function formatDuration(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const parts: string[] = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  return parts.join(" ") || `${secs}s`;
}

function formatTimeLeft(endsAt: number): string {
  const diff = Math.max(0, endsAt - Date.now());
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  if (d > 0) return `in ${d} day${d !== 1 ? "s" : ""}`;
  if (h > 0) return `in ${h} hour${h !== 1 ? "s" : ""}`;
  return `in ${m} minute${m !== 1 ? "s" : ""}`;
}

// Remove reply keyboard helper
async function removeReplyKeyboard(bot: TelegramBot, chatId: number) {
  try {
    const m = await bot.sendMessage(chatId, ".", {
      reply_markup: { remove_keyboard: true } as any,
    });
    await bot.deleteMessage(chatId, m.message_id).catch(() => {});
  } catch {}
}

// Send a reply keyboard with request_chat button
async function sendRequestChatKeyboard(
  bot: TelegramBot,
  chatId: number,
  label: string,
  requestId: number,
  isChannel: boolean
) {
  await bot.sendMessage(chatId, "👇 Tap the button below to pick a chat:", {
    reply_markup: {
      keyboard: [
        [
          {
            text: label,
            request_chat: {
              request_id: requestId,
              chat_is_channel: isChannel,
              bot_is_member: true,
            },
          } as any,
        ],
      ],
      resize_keyboard: true,
      one_time_keyboard: true,
    } as any,
  });
}

// ── Step renderers ────────────────────────────────────────────────────────────

async function sendHostChatStep(bot: TelegramBot, state: WizardState) {
  const recent = recentChats.get(state.userId) ?? [];
  const recentRows = recent.map((c) => [
    {
      text: `✅ ${c.title}${c.username ? ` @${c.username}` : ""}`.slice(0, 40),
      callback_data: `gw_wiz:recent_host:${c.id}`,
    },
  ]);

  await bot.sendMessage(
    state.chatId,
    `🎁 <b>Select Host Chat</b>\nChoose a chat below, or send chat_id or @username`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "🚀 Pick from Telegram", callback_data: "gw_wiz:pick_tg_host" }],
          ...recentRows,
          [{ text: "← Back", callback_data: "gw_wiz:back_to_menu" }],
        ],
      },
    }
  );
}

async function sendConfirmHostStep(bot: TelegramBot, state: WizardState) {
  const name = state.hostChatTitle ?? "Unknown";
  const un = state.hostChatUsername ? ` @${state.hostChatUsername}` : "";
  const id = state.hostChatId ?? "";
  await bot.sendMessage(
    state.chatId,
    `✓ <b>Confirm Host</b>\nSelected: <b>${esc(name)}</b>${esc(un)}\n(<code>${id}</code>). Is this correct?`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "✅ Yes ✓", callback_data: "gw_wiz:confirm_host_yes" }],
          [{ text: "🚫 No ✗", callback_data: "gw_wiz:confirm_host_no" }],
          [{ text: "← Back", callback_data: "gw_wiz:back_to_host_chat" }],
        ],
      },
    }
  );
}

async function sendTitleStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(state.chatId, `🎁 <b>Send giveaway title</b>`, { parse_mode: "HTML" });
}

async function sendBannerPromptStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(state.chatId, `🎁 <b>Banner</b>\nDo you want a banner?`, {
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [{ text: "🎁 Add Banner", callback_data: "gw_wiz:add_banner" }],
        [{ text: "✅ Skip", callback_data: "gw_wiz:skip_banner" }],
      ],
    },
  });
}

async function sendBannerUploadStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(
    state.chatId,
    `🎗 <b>Banner</b>\nSend photo/gif/video or a direct media URL, or press Skip`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "✅ Skip", callback_data: "gw_wiz:skip_banner_upload" }],
          [{ text: "← Back", callback_data: "gw_wiz:back_to_banner_prompt" }],
        ],
      },
    }
  );
}

async function sendHostedByStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(state.chatId, `🎁 <b>Send Hosted by</b>`, { parse_mode: "HTML" });
}

async function sendWinnersStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(state.chatId, `🎁 <b>Number of winners (≥1)</b>`, { parse_mode: "HTML" });
}

async function sendDurationStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(
    state.chatId,
    `🎁 <b>Giveaway duration</b> (e.g., 1d 12h, 10h, 30m, or seconds). Min 300s, Max 31104000s`,
    { parse_mode: "HTML" }
  );
}

async function sendAntiBotStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(state.chatId, `⚠️ <b>Enable Anti-Bot?</b>`, {
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [{ text: "✅ Enable Anti-Bot", callback_data: "gw_wiz:antibot_on" }],
        [{ text: "🚫 Disable Anti-Bot", callback_data: "gw_wiz:antibot_off" }],
        [{ text: "← Back", callback_data: "gw_wiz:back_to_duration" }],
      ],
    },
  });
}

async function sendRequiredChannelsStep(bot: TelegramBot, state: WizardState) {
  const selectedText =
    state.requiredChannels.length === 0
      ? "None"
      : state.requiredChannels.map((c) => `- ${c.title}`).join("\n");

  await bot.sendMessage(
    state.chatId,
    `📢 <b>Required Channels</b>\n` +
      `Send additional required channels/groups as chat_id or @username separated by space, or press Skip\n\n` +
      `Cross-post publishes the same giveaway to every required channel, with one shared entry list.\n\n` +
      `<b>Selected:</b>\n${esc(selectedText)}\n\n` +
      `Private requirements use anti-bot DM with join buttons.`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "👤 Pick group", callback_data: "gw_wiz:req_pick_group" },
            { text: "🔔 Pick channel", callback_data: "gw_wiz:req_pick_channel" },
          ],
          [{ text: "✅ Done", callback_data: "gw_wiz:req_done" }],
          [
            {
              text: `🔔 Cross-Post: ${state.crossPost ? "ON" : "OFF"}`,
              callback_data: "gw_wiz:toggle_crosspost",
            },
          ],
          [{ text: "← Back", callback_data: "gw_wiz:back_to_antibot" }],
        ],
      },
    }
  );
}

async function sendRequirementsStep(bot: TelegramBot, state: WizardState) {
  const r = state.requirements;
  await bot.sendMessage(
    state.chatId,
    `⚙️ <b>Requirements</b>\nConfigure participation restrictions. Continue when ready.`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: `🔥 Active in group: ${r.activeInGroup ? "ON" : "OFF"}`,
              callback_data: "gw_wiz:req_toggle_active",
            },
          ],
          [
            {
              text: `⚙️ Name Contains: ${r.nameContains ? r.nameContains : "OFF"}`,
              callback_data: "gw_wiz:req_name",
            },
            { text: "🚫 Clear", callback_data: "gw_wiz:req_name_clear" },
          ],
          [
            {
              text: `⚙️ Bio Contains: ${r.bioContains ? r.bioContains : "OFF"}`,
              callback_data: "gw_wiz:req_bio",
            },
            { text: "🚫 Clear", callback_data: "gw_wiz:req_bio_clear" },
          ],
          [
            {
              text: `👑 Telegram Premium: ${r.telegramPremium ? "ON" : "OFF"}`,
              callback_data: "gw_wiz:req_toggle_premium",
            },
          ],
          [{ text: "✅ Continue → Review", callback_data: "gw_wiz:req_continue" }],
          [{ text: "← Back", callback_data: "gw_wiz:back_to_req_channels" }],
        ],
      },
    }
  );
}

async function sendNotesPromptStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(
    state.chatId,
    `✏️ <b>Additional Notes</b>\nWant to add extra info to your giveaway? Rules, shoutouts, links - anything you want participants to see.`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "🗒 Add Note", callback_data: "gw_wiz:add_note" }],
          [{ text: "✅ Skip", callback_data: "gw_wiz:skip_notes" }],
          [{ text: "← Back", callback_data: "gw_wiz:back_to_requirements" }],
        ],
      },
    }
  );
}

async function sendNotesInputStep(bot: TelegramBot, state: WizardState) {
  await bot.sendMessage(state.chatId, `✏️ <b>Additional Notes</b>\nSend your note text:`, {
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [{ text: "✅ Skip", callback_data: "gw_wiz:skip_notes" }],
        [{ text: "← Back", callback_data: "gw_wiz:back_to_notes_prompt" }],
      ],
    },
  });
}

function buildGiveawayPreviewText(state: WizardState): string {
  const title  = state.title ?? "Untitled";
  const hosted = state.hostedBy ?? "";

  const gift    = getAnimatedEmoji("gift");
  const fire    = getAnimatedEmoji("fire");
  const trophy  = getAnimatedEmoji("trophy");
  const bell    = getAnimatedEmoji("bell");
  const star    = getAnimatedEmoji("star");
  const sparkle = getAnimatedEmoji("sparkle");
  const crown   = getAnimatedEmoji("crown");
  const party   = getAnimatedEmoji("party");

  const channelsList =
    state.requiredChannels.length === 0
      ? []
      : state.requiredChannels.map(
          (c) => `${bell} Must be a member of ${c.username ? `@${c.username}` : c.title}`
        );

  const endTime  = Date.now() + (state.durationSeconds ?? 86400) * 1000;
  const timeLeft = formatTimeLeft(endTime);

  let text =
    `${gift} <b>${esc(title)}</b> ${gift}\n\n` +
    `${crown} <b>Hosted By:</b> ${esc(hosted)}\n\n`;

  if (channelsList.length > 0) {
    text += `${fire} <b>Giveaway Conditions:</b>\n${channelsList.map(esc).join("\n")}\n\n`;
  }

  text +=
    `${star} <b>Entries:</b> 0\n\n` +
    `⏳ <b>Ends In:</b> <code>${timeLeft}</code>\n\n` +
    `${party}${sparkle} <b>Press the button below to participate!</b> ${sparkle}${party}`;

  return text;
}

async function sendLayoutStep(bot: TelegramBot, state: WizardState) {
  const preview = buildGiveawayPreviewText(state);
  await bot.sendMessage(
    state.chatId,
    `⚙️ <b>Message Layout</b>\nDefault preset: Better\nButton: Participate / primary\n\n<b>Preview</b>\n${preview}`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "✅ Continue", callback_data: "gw_wiz:layout_continue" }],
          [{ text: "⚙️ Paste Rich Layout", callback_data: "gw_wiz:layout_rich" }],
          [{ text: "🎁 Button", callback_data: "gw_wiz:layout_button" }],
          [
            { text: "🚫 Use Default", callback_data: "gw_wiz:layout_default" },
            { text: "🗒 Presets", callback_data: "gw_wiz:layout_presets" },
          ],
          [{ text: "← Back", callback_data: "gw_wiz:back_to_notes" }],
        ],
      },
    }
  );
}

async function sendReviewStep(bot: TelegramBot, state: WizardState) {
  const dur = state.durationSeconds ? formatDuration(state.durationSeconds) : "N/A";
  const reqCh =
    state.requiredChannels.length === 0
      ? "None"
      : state.requiredChannels.map((c) => c.title).join(", ");
  const r = state.requirements;
  const actReq =
    r.activeInGroup
      ? "Active in group"
      : r.nameContains || r.bioContains || r.telegramPremium
        ? [r.nameContains && `Name: ${r.nameContains}`, r.bioContains && `Bio: ${r.bioContains}`, r.telegramPremium && "Premium"].filter(Boolean).join(", ")
        : "None";
  const profReq =
    r.nameContains || r.bioContains || r.telegramPremium
      ? [r.nameContains && `Name contains "${r.nameContains}"`, r.bioContains && `Bio contains "${r.bioContains}"`, r.telegramPremium && "Telegram Premium"].filter(Boolean).join(", ")
      : "None";

  await bot.sendMessage(
    state.chatId,
    `☆ <b>Giveaway Review</b>\n\n` +
      `🎁 <b>Title:</b> ${esc(state.title ?? "N/A")}\n` +
      `👤 <b>Host:</b> ${esc(state.hostedBy ?? state.hostChatTitle ?? "N/A")}\n` +
      `👑 <b>Winners:</b> ${state.winners ?? 1}\n` +
      `⏳ <b>Duration:</b> ${dur}\n` +
      `⚠️ <b>Anti-Bot:</b> ${state.antiBot ? "On" : "Off"}\n` +
      `📢 <b>Required Channels:</b> ${esc(reqCh)}\n` +
      `📢 <b>Cross-Post:</b> ${state.crossPost ? "Yes" : "No"}\n` +
      `🔥 <b>Activity Requirement:</b> ${esc(actReq)}\n` +
      `⚙️ <b>Profile Requirements:</b> ${esc(profReq)}\n` +
      `✏️ <b>Notes:</b> ${state.notes ? esc(state.notes) : "None"}`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "✅ Confirm & Post", callback_data: "gw_wiz:confirm_post" }],
          [{ text: "⚙️ Edit Requirements", callback_data: "gw_wiz:edit_requirements" }],
          [{ text: "🚫 Cancel", callback_data: "gw_wiz:cancel" }],
          [{ text: "← Back", callback_data: "gw_wiz:back_to_layout" }],
        ],
      },
    }
  );
}

// ── Public: send giveaway menu ────────────────────────────────────────────────

export async function sendGiveawayMenu(
  bot: TelegramBot,
  chatId: number,
  userId: number,
  firstName?: string
) {
  const name    = firstName ? esc(firstName) : "there";
  const gift    = getAnimatedEmoji("gift");
  const crown   = getAnimatedEmoji("crown");
  const star    = getAnimatedEmoji("star");
  const sparkle = getAnimatedEmoji("sparkle");
  const party   = getAnimatedEmoji("party");

  await bot.sendMessage(
    chatId,
    `${gift} <b>Welcome, ${name}!</b> ${crown}\n\n` +
    `${sparkle} Create and manage giveaways for your community ${party}\n\n` +
    `${star} Choose an option below to get started:`,
    {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "🎁 Start New Giveaway", callback_data: "gw_menu:new" }],
          [{ text: "🔥 Manage Giveaways",   callback_data: "gw_menu:manage" }],
          [{ text: "⚙️ Button Builder",      callback_data: "gw_menu:builder" }],
          [
            { text: "⭐ Support Us",         callback_data: "gw_menu:support" },
            { text: "ℹ️ 🇬🇧 English",         callback_data: "gw_menu:language" },
          ],
        ],
      },
    }
  );
}

// ── Public: start wizard ──────────────────────────────────────────────────────

export async function startGiveawayWizard(
  bot: TelegramBot,
  userId: number,
  chatId: number
) {
  const state: WizardState = {
    step: "host_chat",
    userId,
    chatId,
    requiredChannels: [],
    crossPost: false,
    requirements: {
      activeInGroup: false,
      nameContains: "",
      bioContains: "",
      telegramPremium: false,
    },
  };
  wizardStates.set(userId, state);
  await removeReplyKeyboard(bot, chatId);
  await sendHostChatStep(bot, state);
}

// ── Public: handle incoming text ──────────────────────────────────────────────

export async function handleWizardText(
  bot: TelegramBot,
  msg: TelegramBot.Message
): Promise<void> {
  const userId = msg.from?.id;
  if (!userId || msg.chat.type !== "private") return;

  const state = wizardStates.get(userId);
  if (!state) return;

  const text = msg.text?.trim() ?? "";

  switch (state.step) {
    case "host_chat": {
      // User typed a chat_id or @username
      if (!text) return;
      const isId = /^-?\d+$/.test(text);
      if (isId) {
        state.hostChatId = parseInt(text, 10);
        state.hostChatTitle = text;
      } else {
        const un = text.replace(/^@/, "");
        state.hostChatUsername = un;
        state.hostChatId = `@${un}`;
        state.hostChatTitle = `@${un}`;
      }
      state.step = "confirm_host";
      wizardStates.set(userId, state);
      await sendConfirmHostStep(bot, state);
      break;
    }

    case "title": {
      if (!text) return;
      state.title = text;
      state.step = "banner_prompt";
      wizardStates.set(userId, state);
      await sendBannerPromptStep(bot, state);
      break;
    }

    case "banner_upload": {
      // Might be a URL
      if (text.startsWith("http")) {
        state.bannerUrl = text;
        state.step = "hosted_by";
        wizardStates.set(userId, state);
        await sendHostedByStep(bot, state);
      }
      break;
    }

    case "hosted_by": {
      if (!text) return;
      state.hostedBy = text;
      state.step = "winners";
      wizardStates.set(userId, state);
      await sendWinnersStep(bot, state);
      break;
    }

    case "winners": {
      const n = parseInt(text, 10);
      if (isNaN(n) || n < 1) {
        await bot.sendMessage(state.chatId, "⚠️ Please send a number ≥1.");
        return;
      }
      state.winners = n;
      state.step = "duration";
      wizardStates.set(userId, state);
      await sendDurationStep(bot, state);
      break;
    }

    case "duration": {
      const secs = parseDuration(text);
      if (!secs) {
        await bot.sendMessage(
          state.chatId,
          "⚠️ Invalid duration. Try <code>1d 12h</code>, <code>10h</code>, <code>30m</code>, or seconds (300–31104000).",
          { parse_mode: "HTML" }
        );
        return;
      }
      state.durationSeconds = secs;
      state.step = "antibot";
      wizardStates.set(userId, state);
      await sendAntiBotStep(bot, state);
      break;
    }

    case "req_channels_text": {
      // Parse space-separated chat IDs / usernames
      const parts = text.split(/\s+/);
      for (const p of parts) {
        if (/^-?\d+$/.test(p)) {
          state.requiredChannels.push({ id: parseInt(p, 10), title: p, isChannel: true });
        } else {
          const un = p.replace(/^@/, "");
          state.requiredChannels.push({ id: `@${un}`, title: `@${un}`, username: un, isChannel: true });
        }
      }
      state.step = "required_channels";
      wizardStates.set(userId, state);
      await sendRequiredChannelsStep(bot, state);
      break;
    }

    case "req_name_input": {
      state.requirements.nameContains = text;
      state.step = "requirements";
      wizardStates.set(userId, state);
      await sendRequirementsStep(bot, state);
      break;
    }

    case "req_bio_input": {
      state.requirements.bioContains = text;
      state.step = "requirements";
      wizardStates.set(userId, state);
      await sendRequirementsStep(bot, state);
      break;
    }

    case "notes_input": {
      state.notes = text;
      state.step = "layout";
      wizardStates.set(userId, state);
      await sendLayoutStep(bot, state);
      break;
    }

    default:
      break;
  }
}

// ── Public: handle media (banner upload) ─────────────────────────────────────

export async function handleWizardMedia(
  bot: TelegramBot,
  msg: TelegramBot.Message
): Promise<boolean> {
  const userId = msg.from?.id;
  if (!userId || msg.chat.type !== "private") return false;

  const state = wizardStates.get(userId);
  if (!state || state.step !== "banner_upload") return false;

  let fileId: string | undefined;
  if (msg.photo) {
    fileId = msg.photo[msg.photo.length - 1].file_id;
  } else if (msg.document) {
    fileId = msg.document.file_id;
  } else if (msg.video) {
    fileId = msg.video.file_id;
  } else if (msg.animation) {
    fileId = msg.animation.file_id;
  }

  if (fileId) {
    state.bannerFileId = fileId;
    state.step = "hosted_by";
    wizardStates.set(userId, state);
    await bot.sendMessage(state.chatId, "✅ Banner saved!", { parse_mode: "HTML" });
    await sendHostedByStep(bot, state);
    return true;
  }

  return false;
}

// ── Public: handle chat_shared ────────────────────────────────────────────────

export async function handleWizardChatShared(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  chatShared: { request_id: number; chat_id: number }
) {
  const userId = msg.from?.id;
  if (!userId) return;

  const state = wizardStates.get(userId);
  if (!state) return;

  await removeReplyKeyboard(bot, state.chatId);

  const cid = chatShared.chat_id;

  // Try to get chat info
  let title = String(cid);
  let username: string | undefined;
  try {
    const chat = await bot.getChat(cid);
    title = chat.title ?? chat.username ?? String(cid);
    username = chat.username;
  } catch {}

  if (state.pendingPickType === "host" || state.step === "host_chat") {
    state.hostChatId = cid;
    state.hostChatTitle = title;
    state.hostChatUsername = username;
    state.step = "confirm_host";
    state.pendingPickType = undefined;
    wizardStates.set(userId, state);
    await sendConfirmHostStep(bot, state);
  } else if (state.pendingPickType === "req_group" || state.pendingPickType === "req_channel") {
    const exists = state.requiredChannels.some((c) => String(c.id) === String(cid));
    if (!exists) {
      state.requiredChannels.push({
        id: cid,
        title,
        username,
        isChannel: state.pendingPickType === "req_channel",
      });
    }
    state.pendingPickType = undefined;
    state.step = "required_channels";
    wizardStates.set(userId, state);
    await sendRequiredChannelsStep(bot, state);
  }
}

// ── Public: handle callbacks ──────────────────────────────────────────────────

export async function handleWizardCallback(
  bot: TelegramBot,
  query: TelegramBot.CallbackQuery,
  action: string
) {
  const userId = query.from.id;
  const chatId = query.message?.chat.id;
  if (!chatId) return;

  const state = wizardStates.get(userId);

  try { await bot.answerCallbackQuery(query.id); } catch {}

  // ── Recent host chat quick-select ──────────────────────────────────────
  if (action.startsWith("recent_host:")) {
    const id = action.slice("recent_host:".length);
    const recent = (recentChats.get(userId) ?? []).find((c) => String(c.id) === id);
    if (!state) return;
    state.hostChatId = isNaN(Number(id)) ? id : Number(id);
    state.hostChatTitle = recent?.title ?? id;
    state.hostChatUsername = recent?.username;
    state.step = "confirm_host";
    wizardStates.set(userId, state);
    await sendConfirmHostStep(bot, state);
    return;
  }

  // ── Back to menu ───────────────────────────────────────────────────────
  if (action === "back_to_menu") {
    wizardStates.delete(userId);
    await sendGiveawayMenu(bot, chatId, userId, query.from.first_name);
    return;
  }

  // ── Pick from Telegram (host) ──────────────────────────────────────────
  if (action === "pick_tg_host") {
    if (!state) return;
    state.pendingPickType = "host";
    wizardStates.set(userId, state);
    await sendRequestChatKeyboard(bot, chatId, "🚀 Pick from Telegram", 1001, false);
    return;
  }

  // ── Confirm host ───────────────────────────────────────────────────────
  if (action === "confirm_host_yes") {
    if (!state) return;
    addRecentChat(userId, {
      id: state.hostChatId!,
      title: state.hostChatTitle!,
      username: state.hostChatUsername,
    });
    state.step = "title";
    wizardStates.set(userId, state);
    await sendTitleStep(bot, state);
    return;
  }

  if (action === "confirm_host_no") {
    if (!state) return;
    state.hostChatId = undefined;
    state.hostChatTitle = undefined;
    state.hostChatUsername = undefined;
    state.step = "host_chat";
    wizardStates.set(userId, state);
    await sendHostChatStep(bot, state);
    return;
  }

  if (action === "back_to_host_chat") {
    if (!state) return;
    state.step = "host_chat";
    wizardStates.set(userId, state);
    await sendHostChatStep(bot, state);
    return;
  }

  // ── Banner ─────────────────────────────────────────────────────────────
  if (action === "add_banner") {
    if (!state) return;
    state.step = "banner_upload";
    wizardStates.set(userId, state);
    await sendBannerUploadStep(bot, state);
    return;
  }

  if (action === "skip_banner" || action === "skip_banner_upload") {
    if (!state) return;
    state.step = "hosted_by";
    wizardStates.set(userId, state);
    await sendHostedByStep(bot, state);
    return;
  }

  if (action === "back_to_banner_prompt") {
    if (!state) return;
    state.step = "banner_prompt";
    wizardStates.set(userId, state);
    await sendBannerPromptStep(bot, state);
    return;
  }

  // ── Anti-bot ───────────────────────────────────────────────────────────
  if (action === "antibot_on" || action === "antibot_off") {
    if (!state) return;
    state.antiBot = action === "antibot_on";
    state.step = "required_channels";
    wizardStates.set(userId, state);
    await sendRequiredChannelsStep(bot, state);
    return;
  }

  if (action === "back_to_duration") {
    if (!state) return;
    state.step = "duration";
    wizardStates.set(userId, state);
    await sendDurationStep(bot, state);
    return;
  }

  // ── Required channels ──────────────────────────────────────────────────
  if (action === "req_pick_group") {
    if (!state) return;
    state.pendingPickType = "req_group";
    wizardStates.set(userId, state);
    await sendRequestChatKeyboard(bot, chatId, "👤 Pick a Group", 1002, false);
    return;
  }

  if (action === "req_pick_channel") {
    if (!state) return;
    state.pendingPickType = "req_channel";
    wizardStates.set(userId, state);
    await sendRequestChatKeyboard(bot, chatId, "🔔 Pick a Channel", 1003, true);
    return;
  }

  if (action === "toggle_crosspost") {
    if (!state) return;
    state.crossPost = !state.crossPost;
    wizardStates.set(userId, state);
    await sendRequiredChannelsStep(bot, state);
    return;
  }

  if (action === "req_done") {
    if (!state) return;
    state.step = "requirements";
    wizardStates.set(userId, state);
    await sendRequirementsStep(bot, state);
    return;
  }

  if (action === "back_to_antibot") {
    if (!state) return;
    state.step = "antibot";
    wizardStates.set(userId, state);
    await sendAntiBotStep(bot, state);
    return;
  }

  // ── Requirements ───────────────────────────────────────────────────────
  if (action === "req_toggle_active") {
    if (!state) return;
    state.requirements.activeInGroup = !state.requirements.activeInGroup;
    wizardStates.set(userId, state);
    await sendRequirementsStep(bot, state);
    return;
  }

  if (action === "req_toggle_premium") {
    if (!state) return;
    state.requirements.telegramPremium = !state.requirements.telegramPremium;
    wizardStates.set(userId, state);
    await sendRequirementsStep(bot, state);
    return;
  }

  if (action === "req_name") {
    if (!state) return;
    state.step = "req_name_input";
    wizardStates.set(userId, state);
    await bot.sendMessage(chatId, `⚙️ Send the text that the participant's name must contain:`);
    return;
  }

  if (action === "req_name_clear") {
    if (!state) return;
    state.requirements.nameContains = "";
    wizardStates.set(userId, state);
    await sendRequirementsStep(bot, state);
    return;
  }

  if (action === "req_bio") {
    if (!state) return;
    state.step = "req_bio_input";
    wizardStates.set(userId, state);
    await bot.sendMessage(chatId, `⚙️ Send the text that the participant's bio must contain:`);
    return;
  }

  if (action === "req_bio_clear") {
    if (!state) return;
    state.requirements.bioContains = "";
    wizardStates.set(userId, state);
    await sendRequirementsStep(bot, state);
    return;
  }

  if (action === "req_continue") {
    if (!state) return;
    state.step = "notes_prompt";
    wizardStates.set(userId, state);
    await sendNotesPromptStep(bot, state);
    return;
  }

  if (action === "back_to_req_channels") {
    if (!state) return;
    state.step = "required_channels";
    wizardStates.set(userId, state);
    await sendRequiredChannelsStep(bot, state);
    return;
  }

  // ── Notes ──────────────────────────────────────────────────────────────
  if (action === "add_note") {
    if (!state) return;
    state.step = "notes_input";
    wizardStates.set(userId, state);
    await sendNotesInputStep(bot, state);
    return;
  }

  if (action === "skip_notes") {
    if (!state) return;
    state.step = "layout";
    wizardStates.set(userId, state);
    await sendLayoutStep(bot, state);
    return;
  }

  if (action === "back_to_notes_prompt") {
    if (!state) return;
    state.step = "notes_prompt";
    wizardStates.set(userId, state);
    await sendNotesPromptStep(bot, state);
    return;
  }

  if (action === "back_to_requirements") {
    if (!state) return;
    state.step = "requirements";
    wizardStates.set(userId, state);
    await sendRequirementsStep(bot, state);
    return;
  }

  // ── Layout ─────────────────────────────────────────────────────────────
  if (action === "layout_continue" || action === "layout_default") {
    if (!state) return;
    state.step = "review";
    wizardStates.set(userId, state);
    await sendReviewStep(bot, state);
    return;
  }

  if (action === "layout_rich") {
    if (!state) return;
    await bot.answerCallbackQuery(query.id, { text: "Paste rich layout coming soon!" }).catch(() => {});
    return;
  }

  if (action === "layout_button") {
    if (!state) return;
    await bot.answerCallbackQuery(query.id, { text: "Button customisation coming soon!" }).catch(() => {});
    return;
  }

  if (action === "layout_presets") {
    if (!state) return;
    await bot.answerCallbackQuery(query.id, { text: "Presets coming soon!" }).catch(() => {});
    return;
  }

  if (action === "back_to_notes") {
    if (!state) return;
    state.step = "notes_prompt";
    wizardStates.set(userId, state);
    await sendNotesPromptStep(bot, state);
    return;
  }

  // ── Review ─────────────────────────────────────────────────────────────
  if (action === "confirm_post") {
    if (!state) return;
    await postGiveaway(bot, state);
    return;
  }

  if (action === "edit_requirements") {
    if (!state) return;
    state.step = "requirements";
    wizardStates.set(userId, state);
    await sendRequirementsStep(bot, state);
    return;
  }

  if (action === "cancel") {
    wizardStates.delete(userId);
    await bot.sendMessage(chatId, "❌ Giveaway cancelled.");
    await sendGiveawayMenu(bot, chatId, userId, query.from.first_name);
    return;
  }

  if (action === "back_to_layout") {
    if (!state) return;
    state.step = "layout";
    wizardStates.set(userId, state);
    await sendLayoutStep(bot, state);
    return;
  }
}

// ── Post giveaway ─────────────────────────────────────────────────────────────

async function postGiveaway(bot: TelegramBot, state: WizardState) {
  const { userId, chatId } = state;
  const hostChatId = state.hostChatId;
  if (!hostChatId) {
    await bot.sendMessage(chatId, "❌ No host chat selected.");
    return;
  }

  const endsAt = Date.now() + (state.durationSeconds ?? 86400) * 1000;
  const giveawayId = `${Date.now()}_${userId}`;

  // Get bot username for deep-link participate button
  const botInfo = await bot.getMe().catch(() => null);
  const botUsername = botInfo?.username ?? "";
  const participateUrl = `https://t.me/${botUsername}?start=gw_${giveawayId}`;

  // Build post channels: host + (if crossPost) required channels
  const postChats: Array<number | string> = [hostChatId];
  if (state.crossPost) {
    state.requiredChannels.forEach((c) => {
      if (!postChats.includes(c.id as any)) postChats.push(c.id);
    });
  }

  const msgText = buildGiveawayPreviewText(state);
  const postedMsgIds: Array<{ chatId: number | string; msgId: number }> = [];

  let failed = false;
  for (const ch of postChats) {
    try {
      let sentMsg: TelegramBot.Message;
      // Use callback_data so we can update entry count; DM redirect handled in handleParticipate
      const keyboard = {
        inline_keyboard: [[{ text: "✅ Participate", callback_data: `gw_join:${giveawayId}` }]],
      };
      if (state.bannerFileId) {
        sentMsg = await bot.sendPhoto(ch as any, state.bannerFileId, {
          caption: msgText,
          parse_mode: "HTML",
          reply_markup: keyboard,
        });
      } else {
        sentMsg = await bot.sendMessage(ch as any, msgText, {
          parse_mode: "HTML",
          reply_markup: keyboard,
        });
      }
      postedMsgIds.push({ chatId: ch, msgId: sentMsg.message_id });
    } catch (err) {
      logger.error({ err, ch }, "Failed to post giveaway to chat");
      failed = true;
      await bot.sendMessage(
        state.chatId,
        `⚠️ Could not post to <code>${ch}</code>. Make sure the bot is an admin there.`,
        { parse_mode: "HTML" }
      );
    }
  }

  if (!failed || postedMsgIds.length > 0) {
    createGiveaway({
      id: giveawayId,
      title: state.title ?? "Giveaway",
      hostChatId,
      hostedBy: state.hostedBy,
      winners: state.winners ?? 1,
      endsAt,
      antiBot: state.antiBot ?? false,
      requiredChannels: state.requiredChannels,
      requirements: state.requirements,
      notes: state.notes,
      crossPost: state.crossPost,
      postedMsgIds,
      creatorId: userId,
    });

    await bot.sendMessage(
      state.chatId,
      `✅ <b>Posted!</b> Your giveaway is live.\n\n` +
        `🏁 Ends: <b>${formatDuration(state.durationSeconds ?? 86400)}</b> from now`,
      { parse_mode: "HTML" }
    );

    // Schedule auto-end
    setTimeout(async () => {
      try {
        const { endGiveaway } = await import("./manager.js");
        await endGiveaway(bot, giveawayId);
      } catch (err) {
        logger.error({ err }, "Failed to auto-end giveaway");
      }
    }, (state.durationSeconds ?? 86400) * 1000);
  }

  wizardStates.delete(userId);
  await sendGiveawayMenu(bot, state.chatId, userId);
}
