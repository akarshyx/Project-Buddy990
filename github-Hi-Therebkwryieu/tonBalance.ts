import { logger } from "../lib/logger.js";

export interface TonBalanceData {
  address: string;
  tonBalance: number;    // in TON (not nanoton)
  usdBalance: number;
  tonPrice: number;
}

const TONAPI = "https://tonapi.io/v2";

export async function getTonBalance(address: string): Promise<TonBalanceData | null> {
  try {
    const [accountResp, priceResp] = await Promise.all([
      fetch(`${TONAPI}/accounts/${encodeURIComponent(address)}`, {
        headers: { Accept: "application/json" },
      }),
      fetch("https://tonapi.io/v2/rates?tokens=ton&currencies=usd", {
        headers: { Accept: "application/json" },
      }),
    ]);

    if (!accountResp.ok) {
      logger.warn({ status: accountResp.status, address }, "TON API account fetch failed");
      return null;
    }

    const account: any = await accountResp.json();
    const nanoTon = Number(account.balance ?? 0);
    const tonBalance = nanoTon / 1e9;

    let tonPrice = 0;
    if (priceResp.ok) {
      const priceData: any = await priceResp.json();
      tonPrice = Number(priceData?.rates?.TON?.prices?.USD ?? 0);
    }

    return {
      address,
      tonBalance,
      usdBalance: tonBalance * tonPrice,
      tonPrice,
    };
  } catch (err) {
    logger.warn({ err, address }, "getTonBalance error");
    return null;
  }
}

// Resolve Telegram @username → TON wallet address via TON DNS (.t.me domain)
export async function resolveUsernameToAddress(username: string): Promise<string | null> {
  const clean = username.replace(/^@/, "").toLowerCase().trim();
  try {
    // Try resolving <username>.t.me as a TON DNS entry
    const resp = await fetch(
      `${TONAPI}/dns/${encodeURIComponent(clean + ".t.me")}/resolve`,
      { headers: { Accept: "application/json" } }
    );
    if (resp.ok) {
      const data: any = await resp.json();
      const addr = data?.wallet?.address ?? data?.address ?? null;
      if (addr) return addr;
    }

    // Fallback: search TON accounts by name
    const search = await fetch(
      `${TONAPI}/accounts/search?name=${encodeURIComponent(clean)}&limit=1`,
      { headers: { Accept: "application/json" } }
    );
    if (search.ok) {
      const data: any = await search.json();
      const addr = data?.accounts?.[0]?.address ?? null;
      if (addr) return addr;
    }
  } catch (err) {
    logger.warn({ err, username: clean }, "resolveUsernameToAddress error");
  }
  return null;
}
