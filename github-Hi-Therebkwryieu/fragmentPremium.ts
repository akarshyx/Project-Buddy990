import { logger } from "../lib/logger.js";

export interface PremiumPlan {
  months: number;
  label: string;
  usd: number;
  ton: number;
}

// Standard Telegram Premium USD prices (rarely change)
const USD_PRICES: { months: number; label: string; usd: number }[] = [
  { months: 3,  label: "3 Months",  usd: 11.99 },
  { months: 6,  label: "6 Months",  usd: 15.99 },
  { months: 12, label: "12 Months", usd: 28.99 },
];

export async function fetchPremiumPlans(): Promise<PremiumPlan[]> {
  // Fetch live TON/USD rate
  let tonPrice = 0;
  try {
    const resp = await fetch(
      "https://tonapi.io/v2/rates?tokens=ton&currencies=usd",
      { headers: { Accept: "application/json" } }
    );
    if (resp.ok) {
      const data: any = await resp.json();
      tonPrice = Number(data?.rates?.TON?.prices?.USD ?? 0);
    }
  } catch (err) {
    logger.warn({ err }, "Failed to fetch TON price for premium");
  }

  // Fallback to CoinGecko if tonapi failed
  if (!tonPrice) {
    try {
      const resp = await fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=the-open-network&vs_currencies=usd",
        { headers: { Accept: "application/json" } }
      );
      if (resp.ok) {
        const data: any = await resp.json();
        tonPrice = Number(data?.["the-open-network"]?.usd ?? 0);
      }
    } catch { /* ignore */ }
  }

  return USD_PRICES.map(({ months, label, usd }) => ({
    months,
    label,
    usd,
    ton: tonPrice > 0 ? Math.round((usd / tonPrice) * 100) / 100 : 0,
  }));
}
