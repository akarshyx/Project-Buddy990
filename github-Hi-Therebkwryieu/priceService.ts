import axios from "axios";
import { logger } from "../lib/logger.js";

export interface CoinPrice {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  price_change_percentage_24h: number;
  market_cap: number;
  total_volume: number;
}

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

const priceCache = new Map<string, { data: CoinPrice; ts: number }>();
const PRICE_TTL = 30_000;

// Full coins list for instant symbol → id lookup
interface CoinListItem { id: string; symbol: string; name: string }
let coinsList: CoinListItem[] = [];
let coinsListLoaded = false;
// symbol → best coin (prefer high market cap, stored as first match)
const symbolToId = new Map<string, string>();

export async function loadCoinsList(): Promise<void> {
  if (coinsListLoaded) return;
  try {
    logger.info("Loading CoinGecko coins list...");
    const res = await axios.get(`${COINGECKO_BASE}/coins/list`, { timeout: 15000 });
    coinsList = res.data as CoinListItem[];

    // Build symbol → id map (prefer shorter IDs which tend to be main coins)
    for (const coin of coinsList) {
      const sym = coin.symbol.toLowerCase();
      if (!symbolToId.has(sym)) {
        symbolToId.set(sym, coin.id);
      }
    }

    // Override with known top coins to ensure correct results for common symbols
    const topOverrides: Record<string, string> = {
      btc: "bitcoin", eth: "ethereum", sol: "solana", bnb: "binancecoin",
      xrp: "ripple", ada: "cardano", doge: "dogecoin", dot: "polkadot",
      avax: "avalanche-2", link: "chainlink", matic: "matic-network",
      shib: "shiba-inu", ltc: "litecoin", uni: "uniswap", atom: "cosmos",
      trx: "tron", xlm: "stellar", algo: "algorand", near: "near",
      ftm: "fantom", mana: "decentraland", sand: "the-sandbox",
      axs: "axie-infinity", gala: "gala", enj: "enjincoin",
      one: "harmony", icp: "internet-computer", fil: "filecoin",
      egld: "elrond-erd-2", theta: "theta-token", vet: "vechain",
      hbar: "hedera-hashgraph", xtz: "tezos", eos: "eos",
      xmr: "monero", bch: "bitcoin-cash", etc: "ethereum-classic",
      dash: "dash", zec: "zcash", bat: "basic-attention-token",
      comp: "compound-governance-token", mkr: "maker", aave: "aave",
      snx: "havven", crv: "curve-dao-token", yfi: "yearn-finance",
      sushi: "sushi", cake: "pancakeswap-token", rune: "thorchain",
      luna: "terra-luna-2", lunc: "terra-luna", ustc: "terrausd",
      apt: "aptos", arb: "arbitrum", op: "optimism", sui: "sui",
      sei: "sei-network", inj: "injective-protocol", blur: "blur",
      pepe: "pepe", floki: "floki", bonk: "bonk",
      ton: "the-open-network", not: "notcoin", dogs: "dogs",
      wld: "worldcoin-wld", jup: "jupiter-exchange-solana",
      pyth: "pyth-network", jto: "jito-governance-token",
      wif: "dogwifcoin", bome: "book-of-meme", popcat: "popcat",
      zk: "zksync", strk: "starknet", manta: "manta-network",
      w: "wormhole", ena: "ethena", pixel: "pixels",
      mog: "mog-coin", turbo: "turbo", brett: "based-brett",
    };
    for (const [sym, id] of Object.entries(topOverrides)) {
      symbolToId.set(sym, id);
    }

    coinsListLoaded = true;
    logger.info({ count: coinsList.length }, "CoinGecko coins list loaded");
  } catch (err) {
    logger.error({ err }, "Failed to load coins list");
  }
}

export function findCoinIdBySymbol(input: string): string | null {
  const sym = input.toLowerCase().trim();
  return symbolToId.get(sym) ?? null;
}

export function findCoinIdByName(input: string): string | null {
  const name = input.toLowerCase().trim();
  const match = coinsList.find((c) => c.name.toLowerCase() === name || c.id === name);
  return match?.id ?? null;
}

export async function getPriceById(coinId: string): Promise<CoinPrice | null> {
  const cached = priceCache.get(coinId);
  if (cached && Date.now() - cached.ts < PRICE_TTL) return cached.data;

  try {
    const res = await axios.get(`${COINGECKO_BASE}/coins/markets`, {
      params: {
        vs_currency: "usd",
        ids: coinId,
        order: "market_cap_desc",
        per_page: 1,
        page: 1,
        sparkline: false,
        price_change_percentage: "24h",
      },
      timeout: 10000,
    });

    const data: CoinPrice[] = res.data;
    if (!data || data.length === 0) return null;

    priceCache.set(coinId, { data: data[0], ts: Date.now() });
    return data[0];
  } catch {
    return null;
  }
}

/**
 * Fetch image URLs for multiple coins in a single API call.
 * Returns a map of coinId → imageUrl for coins that were found.
 */
export async function fetchCoinImageUrls(coinIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (coinIds.length === 0) return result;

  // Only fetch IDs not already cached
  const toFetch = coinIds.filter((id) => {
    const cached = priceCache.get(id);
    if (cached && Date.now() - cached.ts < PRICE_TTL) {
      if (cached.data.image) result.set(id, cached.data.image);
      return false;
    }
    return true;
  });

  if (toFetch.length === 0) return result;

  try {
    const res = await axios.get(`${COINGECKO_BASE}/coins/markets`, {
      params: {
        vs_currency: "usd",
        ids: toFetch.join(","),
        order: "market_cap_desc",
        per_page: toFetch.length,
        page: 1,
        sparkline: false,
        price_change_percentage: "24h",
      },
      timeout: 15000,
    });

    const data: CoinPrice[] = res.data ?? [];
    for (const coin of data) {
      priceCache.set(coin.id, { data: coin, ts: Date.now() });
      if (coin.image) result.set(coin.id, coin.image);
    }
  } catch {
    // Best-effort — caller handles missing entries
  }

  return result;
}

export function formatPrice(price: number): string {
  if (price >= 1000) {
    return "$" + price.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  } else if (price >= 1) {
    return "$" + price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } else if (price >= 0.01) {
    return "$" + price.toFixed(4);
  } else {
    return "$" + price.toFixed(8);
  }
}
