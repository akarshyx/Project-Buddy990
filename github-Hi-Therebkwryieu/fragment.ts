import { logger } from "../lib/logger.js";
import { fragPost, FRAG_UA } from "./fragmentApi.js";

export interface FragmentData {
  username: string;
  status: "Sold" | "Available" | "On Auction" | "Unknown";
  price?: string;
  purchaseDate?: string;
  ownerAddress?: string;
}

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, "").trim();
}

export async function lookupFragment(rawUsername: string): Promise<FragmentData | null> {
  const username = rawUsername.replace(/^@/, "").toLowerCase().trim();
  const url = `https://fragment.com/username/${encodeURIComponent(username)}`;

  try {
    const resp = await fetch(url, {
      headers: {
        "User-Agent": FRAG_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Cache-Control": "no-cache",
      },
      redirect: "follow",
    });

    if (!resp.ok) {
      logger.warn({ status: resp.status, username }, "Fragment fetch failed");
      return null;
    }

    const html = await resp.text();

    const jsonPatterns = [
      /PageInfoStore\.data\s*=\s*({[\s\S]+?});\s*(?:<\/script>|var )/,
      /initData\s*=\s*({[\s\S]+?});\s*(?:<\/script>|var )/,
    ];

    for (const pat of jsonPatterns) {
      const m = html.match(pat);
      if (m) {
        try {
          const data = JSON.parse(m[1]);
          const result = parseJsonData(username, data);
          if (result.status !== "Unknown") {
            logger.info({ username, status: result.status }, "Fragment JSON parsed");
            return result;
          }
        } catch { /* fall through */ }
      }
    }

    const result = parseHtml(username, html);
    logger.info({ username, status: result.status }, "Fragment HTML parsed");
    return result;
  } catch (err) {
    logger.warn({ err, username }, "Fragment lookup error");
    return null;
  }
}

function parseJsonData(username: string, data: any): FragmentData {
  const un = data.username ?? data;
  const auction = data.auction ?? {};
  const statusRaw: string = (un?.status ?? auction?.status ?? "").toLowerCase();

  let status: FragmentData["status"] = "Unknown";
  if (statusRaw.includes("sold") || statusRaw === "taken") status = "Sold";
  else if (statusRaw.includes("auction") || statusRaw.includes("bid")) status = "On Auction";
  else if (statusRaw.includes("available") || statusRaw.includes("not_taken") || statusRaw === "free") status = "Available";

  const rawPrice = un?.sale_price ?? auction?.min_bid;
  const price = rawPrice != null
    ? String(Math.round(Number(rawPrice) / 1e9))
    : undefined;

  const soldAt = un?.sold_at ?? un?.date;
  const purchaseDate = soldAt ? formatDate(Number(soldAt) * 1000) : undefined;
  const ownerAddress = extractTonAddress(un?.owner ?? un?.winner ?? data?.owner ?? "");

  return { username, status, price, purchaseDate, ownerAddress };
}

function parseHtml(username: string, html: string): FragmentData {
  let status: FragmentData["status"] = "Unknown";

  if (/class="[^"]*sold[^"]*"|>\s*Sold\s*</i.test(html)) {
    status = "Sold";
  } else if (/class="[^"]*auction[^"]*"|>\s*On Auction\s*</i.test(html)) {
    status = "On Auction";
  } else if (/class="[^"]*available[^"]*"|>\s*Available\s*</i.test(html) ||
             html.includes("not yet taken")) {
    status = "Available";
  }

  let price: string | undefined;
  const priceMatch =
    html.match(/sale[_\-]price[^>]*>[\s\S]{0,300}?(\d[\d,.]*)\s*(?:TON|💎)/i) ??
    html.match(/💎\s*<\/\w+>\s*(\d[\d,.]+)/i) ??
    html.match(/>(\d[\d,.]+)<\/\w+>\s*(?:TON)/i);
  if (priceMatch) price = priceMatch[1].replace(/,/g, "");

  let purchaseDate: string | undefined;
  const dateMatch = html.match(
    /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4})/i
  );
  if (dateMatch) purchaseDate = dateMatch[1];

  const addrMatch = html.match(/\b((?:EQ|UQ)[A-Za-z0-9_\-]{46})\b/);
  const ownerAddress = addrMatch ? addrMatch[1] : undefined;

  return { username, status, price, purchaseDate, ownerAddress };
}

function extractTonAddress(raw: string): string | undefined {
  if (!raw) return undefined;
  const m = String(raw).match(/\b((?:EQ|UQ)[A-Za-z0-9_\-]{46})\b/);
  return m ? m[1] : undefined;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric",
  });
}

// ── /similar ──────────────────────────────────────────────────────────────────

export interface SimilarResult {
  username: string;
  status: string;
  price?: string;
}

export async function searchFragmentSimilar(rawUsername: string): Promise<SimilarResult[]> {
  const username = rawUsername.replace(/^@/, "").toLowerCase().trim();

  try {
    const json = await fragPost("https://fragment.com/", {
      method: "searchAuctions",
      query: username,
      type: "usernames",
      gl: "US",
      currency: "TON",
    });

    logger.info({ keys: Object.keys(json ?? {}), username }, "Fragment similar response");

    if (json?.html) {
      const results = parseSearchHtml(json.html);
      if (results.length > 0) return results;
    }

    if (Array.isArray(json?.auctions ?? json?.items)) {
      return parseSearchJson(json);
    }

    return [];
  } catch (err) {
    logger.warn({ err, username }, "Fragment similar search error");
    return [];
  }
}

function parseSearchHtml(html: string): SimilarResult[] {
  const results: SimilarResult[] = [];
  const seen = new Set<string>();

  // Match every /username/XXX href and grab trailing context until next username link
  const re = /href="\/username\/([\w\d]{3,32})"([\s\S]{0,700}?)(?=href="\/username\/|$)/g;
  let m: RegExpExecArray | null;

  while ((m = re.exec(html)) !== null && results.length < 12) {
    const username = m[1];
    if (!username || seen.has(username)) continue;
    seen.add(username);

    const ctx = m[2];
    const ctxText = stripTags(ctx);

    // Status (priority order)
    let status = "Unknown";
    if (/\bAvailable\b/i.test(ctxText))     status = "Available";
    else if (/\bOn\s+Auction\b/i.test(ctxText)) status = "On Auction";
    else if (/\bSold\b/i.test(ctxText))      status = "Sold";
    else if (/\bNon.?NFT\b/i.test(ctxText))  status = "Non-NFT";
    else if (/\bUnavailable\b/i.test(ctxText)) status = "Unavailable";

    // Price in TON (e.g. "1,234 TON" or "1234TON")
    const priceM =
      ctxText.match(/([\d,]+(?:\.\d+)?)\s*TON/i) ??
      ctx.match(/>(\d[\d,]*(?:\.\d+)?)<[^<]*(?:TON|gram)/i);
    const price = priceM ? priceM[1].replace(/,/g, "") : undefined;

    results.push({ username, status, price });
  }

  return results;
}

function parseSearchJson(json: any): SimilarResult[] {
  const items: any[] = json?.auctions ?? json?.items ?? json?.usernames ?? json?.results ?? [];
  if (!Array.isArray(items) || items.length === 0) return [];

  return items.slice(0, 10).map((item: any) => {
    const username  = String(item.name ?? item.username ?? item.title ?? "").replace(/^@/, "").trim();
    const statusRaw = String(item.status ?? item.state ?? "").toLowerCase();

    let status = "Unavailable";
    let price: string | undefined;

    if (statusRaw === "available" || statusRaw === "free" || statusRaw === "not_taken") {
      status = "Available";
    } else if (statusRaw.includes("auction") || statusRaw === "on_auction") {
      status = "On Auction";
      const raw = item.bid ?? item.price ?? item.min_bid;
      if (raw) price = String(Math.round(Number(raw) / 1e9));
    } else if (statusRaw === "sold" || statusRaw === "taken") {
      status = "Sold";
      const raw = item.price ?? item.sale_price;
      if (raw) price = Number(raw) >= 1e9
        ? String(Math.round(Number(raw) / 1e9))
        : String(raw);
    } else if (statusRaw === "not_nft" || statusRaw === "poa" || statusRaw === "unavailable") {
      status = "Non-NFT";
    }

    return { username, status, price };
  }).filter(r => r.username);
}
