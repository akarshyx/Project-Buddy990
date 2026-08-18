---
name: Fragment API session
description: How to correctly authenticate with fragment.com API for searchAuctions
---

Fragment.com API requires a session hash extracted from the page HTML.

**The rule:** Load `https://fragment.com/` (or the relevant page), extract the hash from:
```
ajInit({"version":XXX,"apiUrl":"\/api?hash=XXXXXXXXXXXXXXXXXX",...})
```

Then POST to `https://fragment.com/api?hash=XXXXXXXXXXXXXXXXXX` with:
- `method=searchAuctions`
- `type=usernames` or `type=numbers`
- `query=xxx`
- `gl=US&currency=TON`

**Why:** The API returns `{"error":"Bad request"}` without the hash. The hash is session-scoped and rotates; cache for ~20 minutes. Module is at `fragmentApi.ts`.

**How to apply:** `fragPost(referer, params)` in `fragmentApi.ts` handles session + retry. Both `fragment.ts` and `fragmentNumbers.ts` import from it.
