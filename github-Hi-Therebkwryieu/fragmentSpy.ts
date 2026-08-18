/**
 * fragmentSpy.ts
 * All Fragment.com "spy" data functions:
 * auctions, trending, history, floor, portfolio, domains
 */

import { fragPost, FRAG_UA } from "./fragmentApi.js";
import { logger } from "../lib/logger.js";

// ── Shared helpers ─────────────────────────────────────────────────────────────

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function parseTon(raw: string | number | undefined): number {
  if (raw == null) return 0;
  const n = typeof raw === "number" ? raw : parseFloat(String(raw).replace(/,/g, ""));
  if (!isFinite(n)) return 0;
  // Fragment returns nanoTON if > 1e9
  return n >= 1_000_000_000 ? Math.round(n / 1_000_000_000) : n;
}

async function getPageHtml(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": FRAG_UA, Accept: "text/html" },
    });
    if (!r.ok) return null;
    return r.text();
  } catch {
    return null;
  }
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AuctionItem {
  rank: number;
  username: string;
  price: number;       // TON
  bids?: number;
  timeLeft?: string;
}

export interface HistoryEntry {
  date: string;
  event: string;
  price?: string;
  address?: string;
}

export interface FloorItem {
  rank: number;
  username: string;
  price: number;
  length: number;
}

export interface DomainItem {
  rank: number;
  domain: string;
  price: number;
  timeLeft?: string;
}

export interface PortfolioItem {
  username: string;
  price?: number;
}

// ── Username Auction parser ────────────────────────────────────────────────────

function parseUsernameAuctions(html: string, limit = 10): AuctionItem[] {
  const results: AuctionItem[] = [];
  const seen = new Set<string>();

  const re = /href="\/username\/([\w\d]{3,32})"([\s\S]{0,900}?)(?=href="\/username\/|<\/tbody>|<\/table>|$)/g;
  let m: RegExpExecArray | null;

  while ((m = re.exec(html)) !== null && results.length < limit) {
    const username = m[1];
    if (!username || seen.has(username)) continue;
    seen.add(username);

    const ctx     = m[2];
    const ctxText = stripTags(ctx);

    // Price
    const priceM =
      ctxText.match(/([\d,]+(?:\.\d+)?)\s*TON/i) ??
      ctx.match(/>(\d[\d,]*(?:\.\d+)?)<[^<]{0,80}?TON/i);
    const price = priceM ? parseFloat(priceM[1].replace(/,/g, "")) : 0;

    // Bids
    const bidsM = ctxText.match(/(\d+)\s*bid/i);
    const bids  = bidsM ? parseInt(bidsM[1], 10) : undefined;

    // Time left
    const timeM =
      ctxText.match(/(\d+)\s*d\s+(\d+)\s*h/i) ??
      ctxText.match(/(\d+)\s*d(?:ays?)?/i) ??
      ctxText.match(/(\d+)\s*h(?:ours?)?/i) ??
      ctxText.match(/(\d+)\s*m(?:in)?/i);
    let timeLeft: string | undefined;
    if (timeM) {
      const raw = timeM[0].trim();
      timeLeft = raw.replace(/days?/i, "d").replace(/hours?/i, "h").replace(/mins?/i, "m");
    }

    results.push({ rank: results.length + 1, username, price, bids, timeLeft });
  }

  // Fallback: JSON in html
  if (results.length === 0) {
    try {
      const jm = html.match(/"auctions"\s*:\s*(\[[\s\S]{0,8000}?\])/);
      if (jm) {
        const arr: any[] = JSON.parse(jm[1]);
        arr.slice(0, limit).forEach((item, i) => {
          const username = String(item.name ?? item.username ?? "").replace(/^@/, "").trim();
          if (!username) return;
          const price = parseTon(item.bid ?? item.price ?? item.min_bid ?? 0);
          results.push({ rank: i + 1, username, price, bids: item.bids_count });
        });
      }
    } catch {}
  }

  return results;
}

// ── Top Auctions ──────────────────────────────────────────────────────────────

export async function fetchTopAuctions(limit = 10): Promise<AuctionItem[]> {
  try {
    const json = await fragPost("https://fragment.com/", {
      method:   "searchAuctions",
      query:    "",
      type:     "usernames",
      sort:     "best_bid",
      gl:       "US",
      currency: "TON",
    });
    if (json?.html) {
      const r = parseUsernameAuctions(json.html, limit);
      if (r.length > 0) return r;
    }
    if (Array.isArray(json?.auctions ?? json?.items)) {
      const arr: any[] = json.auctions ?? json.items;
      return arr.slice(0, limit).map((it: any, i: number) => ({
        rank: i + 1,
        username: String(it.name ?? it.username ?? "").replace(/^@/, ""),
        price: parseTon(it.bid ?? it.price ?? it.min_bid),
        bids: it.bids_count,
      })).filter(r => r.username);
    }
  } catch (err) {
    logger.warn({ err }, "fetchTopAuctions API error, scraping page");
  }

  // Fallback: scrape fragment.com home page
  const html = await getPageHtml("https://fragment.com/?sort=best_bid");
  if (html) return parseUsernameAuctions(html, limit);
  return [];
}

// ── Trending (most recently bid) ──────────────────────────────────────────────

export async function fetchTrending(limit = 10): Promise<AuctionItem[]> {
  try {
    const json = await fragPost("https://fragment.com/", {
      method:   "searchAuctions",
      query:    "",
      type:     "usernames",
      sort:     "bid_date",
      gl:       "US",
      currency: "TON",
    });
    if (json?.html) {
      const r = parseUsernameAuctions(json.html, limit);
      if (r.length > 0) return r;
    }
  } catch (err) {
    logger.warn({ err }, "fetchTrending error, falling back to top auctions");
  }
  return fetchTopAuctions(limit);
}

// ── Username History ──────────────────────────────────────────────────────────

export async function fetchUsernameHistory(rawUsername: string): Promise<HistoryEntry[]> {
  const username = rawUsername.replace(/^@/, "").toLowerCase().trim();
  const entries: HistoryEntry[] = [];

  // Try API method first
  try {
    const json = await fragPost(
      `https://fragment.com/username/${encodeURIComponent(username)}`,
      { method: "getPageInfo", name: username, type: "username" }
    );
    if (json?.history && Array.isArray(json.history)) {
      return json.history.slice(0, 10).map((e: any) => ({
        date:    e.date ? new Date(Number(e.date) * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—",
        event:   String(e.type ?? e.event ?? "Event").replace(/_/g, " "),
        price:   e.price ? `${parseTon(e.price)} TON` : undefined,
        address: e.from ?? e.to ?? e.owner,
      }));
    }
  } catch {}

  // Fallback: scrape the username page
  const html = await getPageHtml(`https://fragment.com/username/${encodeURIComponent(username)}`);
  if (!html) return entries;

  // Look for JSON-embedded history data
  const jsonM = html.match(/"history"\s*:\s*(\[[\s\S]{0,6000}?\])/);
  if (jsonM) {
    try {
      const arr: any[] = JSON.parse(jsonM[1]);
      return arr.slice(0, 10).map((e: any) => ({
        date:    e.date ? new Date(Number(e.date) * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—",
        event:   String(e.type ?? e.event ?? "Event").replace(/_/g, " "),
        price:   e.price ? `${parseTon(e.price)} TON` : undefined,
        address: e.from ?? e.to ?? e.owner,
      }));
    } catch {}
  }

  // HTML table rows
  const rowRe = /<tr[^>]*>([\s\S]{0,500}?)<\/tr>/gi;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(html)) !== null && entries.length < 10) {
    const row  = rm[1];
    const text = stripTags(row);
    if (text.length < 4) continue;

    const dateM = text.match(/\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}/i) ??
                  text.match(/\d{4}-\d{2}-\d{2}/);
    const priceM = text.match(/([\d,]+(?:\.\d+)?)\s*TON/i);

    let event = "";
    if (/\bsold\b/i.test(text))         event = "💰 Sold";
    else if (/\bbid\b/i.test(text))      event = "🔨 Bid";
    else if (/\blisted\b/i.test(text))   event = "📋 Listed";
    else if (/\btransfer/i.test(text))   event = "📤 Transfer";
    else if (/\bmint/i.test(text))       event = "✨ Minted";
    else if (/\bauction/i.test(text))    event = "🔔 Auction";
    else continue; // skip header rows

    entries.push({
      date:  dateM?.[0] ?? "—",
      event,
      price: priceM ? priceM[1].replace(/,/g, "") + " TON" : undefined,
    });
  }

  return entries;
}

// ── Floor Prices ──────────────────────────────────────────────────────────────

export async function fetchFloorPrices(limit = 10): Promise<FloorItem[]> {
  try {
    const json = await fragPost("https://fragment.com/", {
      method:   "searchAuctions",
      query:    "",
      type:     "usernames",
      sort:     "price_asc",
      gl:       "US",
      currency: "TON",
    });
    if (json?.html) {
      const items = parseUsernameAuctions(json.html, limit * 2);
      if (items.length > 0) {
        return items
          .filter(r => r.price > 0)
          .sort((a, b) => a.price - b.price)
          .slice(0, limit)
          .map((r, i) => ({ rank: i + 1, username: r.username, price: r.price, length: r.username.length }));
      }
    }
  } catch (err) {
    logger.warn({ err }, "fetchFloorPrices error");
  }

  // Fallback: scrape with price_asc sort
  const html = await getPageHtml("https://fragment.com/?sort=price_asc");
  if (!html) return [];
  const items = parseUsernameAuctions(html, limit * 2);
  return items
    .filter(r => r.price > 0)
    .sort((a, b) => a.price - b.price)
    .slice(0, limit)
    .map((r, i) => ({ rank: i + 1, username: r.username, price: r.price, length: r.username.length }));
}

// ── Portfolio (usernames owned by wallet/username) ────────────────────────────

export async function fetchPortfolio(rawUsername: string): Promise<PortfolioItem[]> {
  const username = rawUsername.replace(/^@/, "").trim();

  try {
    // Try searching Fragment for usernames owned by this account
    const json = await fragPost("https://fragment.com/", {
      method:   "searchAuctions",
      query:    username,
      type:     "usernames",
      filter:   "owner",
      gl:       "US",
      currency: "TON",
    });
    if (json?.html) {
      const items = parseUsernameAuctions(json.html, 20);
      if (items.length > 0) {
        return items.map(r => ({ username: r.username, price: r.price || undefined }));
      }
    }
  } catch {}

  // Fallback: scrape owner page
  const html = await getPageHtml(`https://fragment.com/username/${encodeURIComponent(username)}`);
  if (!html) return [];

  // Look for "owned by" usernames in the page
  const items: PortfolioItem[] = [];
  const re = /href="\/username\/([\w\d]{3,32})"/g;
  const seen = new Set<string>([username.toLowerCase()]);
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null && items.length < 20) {
    const un = m[1].toLowerCase();
    if (!seen.has(un)) { seen.add(un); items.push({ username: un }); }
  }
  return items;
}

// ── Domains ───────────────────────────────────────────────────────────────────

function parseDomainsHtml(html: string, limit: number): DomainItem[] {
  const results: DomainItem[] = [];
  const seen = new Set<string>();

  // Look for /domains/NAME links
  const re = /href="\/(?:domains?\/)([\w\d\-\.]{3,80})"([\s\S]{0,600}?)(?=href="|<\/t|$)/g;
  let m: RegExpExecArray | null;

  while ((m = re.exec(html)) !== null && results.length < limit) {
    const domain = m[1].replace(/^\/+/, "");
    if (!domain || domain.length < 3 || seen.has(domain)) continue;
    seen.add(domain);

    const ctxText = stripTags(m[2]);
    const priceM = ctxText.match(/([\d,]+(?:\.\d+)?)\s*TON/i);
    const price = priceM ? parseFloat(priceM[1].replace(/,/g, "")) : 0;

    const timeM = ctxText.match(/(\d+)\s*d\s+(\d+)\s*h/i) ??
                  ctxText.match(/(\d+)\s*d/i) ??
                  ctxText.match(/(\d+)\s*h/i);
    const timeLeft = timeM
      ? (timeM[2] ? `${timeM[1]}d ${timeM[2]}h` : timeM[0].trim())
      : undefined;

    results.push({ rank: results.length + 1, domain, price, timeLeft });
  }

  // Fallback: look for .ton domain text patterns
  if (results.length === 0) {
    const domRe = /\b([\w\d\-]{3,50}\.ton)\b/g;
    const unique = [...new Set([...html.matchAll(domRe)].map(d => d[1]))].slice(0, limit);
    unique.forEach((domain, i) => results.push({ rank: i + 1, domain, price: 0 }));
  }

  return results;
}

export async function fetchTopDomains(limit = 10): Promise<DomainItem[]> {
  try {
    const json = await fragPost("https://fragment.com/", {
      method:   "searchAuctions",
      query:    "",
      type:     "domains",
      sort:     "best_bid",
      gl:       "US",
      currency: "TON",
    });
    if (json?.html) {
      const r = parseDomainsHtml(json.html, limit);
      if (r.length > 0) return r;
    }
  } catch (err) {
    logger.warn({ err }, "fetchTopDomains API error, scraping page");
  }

  const html = await getPageHtml("https://fragment.com/domains");
  if (html) return parseDomainsHtml(html, limit);
  return [];
}
