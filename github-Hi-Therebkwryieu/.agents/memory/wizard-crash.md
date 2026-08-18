---
name: Bot crash empty text
description: Telegram rejects zero-width space U+200B as empty text in sendMessage
---

**The rule:** Never use U+200B (zero-width space "​") as text in `bot.sendMessage()`. Telegram API rejects it with `Bad Request: text must be non-empty`.

**Why:** The giveaway wizard used "​" as placeholder text in `removeReplyKeyboard()` and `sendRequestChatKeyboard()` to show/hide keyboards. Telegram strips it server-side and rejects the call.

**How to apply:** Use `"."` (dot) and immediately delete the message via `bot.deleteMessage()`. Or use descriptive text like "👇 Tap below to pick a chat:". Fixed in `giveaway/wizard.ts` lines ~132 and ~149.
