import { logger } from "../lib/logger.js";
import { fragPost } from "./fragmentApi.js";

export interface NumberAuction {
  rank: number;
  number: string;
  auctionEnd: string;
  price: number;
}

function formatNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("888")) {
    return `+888 ${digits.slice(3, 7)} ${digits.slice(7)}`;
  }
  if (digits.length >= 10) {
    const d = digits.slice(-8);
    return `+888 ${d.slice(0, 4)} ${d.slice(4)}`;
  }
  return raw.trim();
}

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export async function fetchTopNumbers(limit = 10): Promise<NumberAuction[]> {
  try {
    // Use the same searchAuctions method — type=numbers works with the hash-based API
    const json = await fragPost("https://fragment.com/numbers", {
      method: "searchAuctions",
      query: "",
      type: "numbers",
      gl: "US",
      currency: "TON",
    });

    logger.info({ keys: Object.keys(json ?? {}), ok: json?.ok }, "Fragment numbers API response");

    if (json?.html) {
      const results = parseNumbersHtml(json.html, limit);
      if (results.length > 0) return results;
    }

    // Fallback: scrape the static HTML page
    return await scrapeNumbersPage(limit);
  } catch (err) {
    logger.warn({ err }, "fetchTopNumbers API error, trying page scrape");
    return scrapeNumbersPage(limit);
  }
}

async function scrapeNumbersPage(limit: number): Promise<NumberAuction[]> {
  try {
    const { FRAG_UA } = await import("./fragmentApi.js");
    const resp = await fetch("https://fragment.com/numbers", {
      headers: { "User-Agent": FRAG_UA, Accept: "text/html" },
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    return parseNumbersHtml(html, limit);
  } catch {
    return [];
  }
}

function parseNumbersHtml(html: string, limit: number): NumberAuction[] {
  const results: NumberAuction[] = [];
  const seen = new Set<string>();

  // Strategy 1: href="/numbers/+888XXXXXXXXX" links
  const hrefRe = /href="\/numbers\/([^"]+)"([\s\S]{0,600}?)(?=href="\/numbers\/|<\/table>|$)/g;
  let m: RegExpExecArray | null;

  while ((m = hrefRe.exec(html)) !== null && results.length < limit) {
    const rawNum = decodeURIComponent(m[1]).replace(/%2B/g, "+");
    if (!rawNum.match(/\d{8,}/) || seen.has(rawNum)) continue;
    seen.add(rawNum);

    const ctx = stripTags(m[2]);

    // Price — look for "GRAM" or "TON" (Fragment numbers use GRAM)
    const priceM =
      ctx.match(/([\d,]+(?:\.\d+)?)\s*(?:GRAM|TON)/i) ??
      m[2].match(/>(\d[\d,]*(?:\.\d+)?)<[^<]{0,80}(?:GRAM|TON)/i);
    const price = priceM ? parseFloat(priceM[1].replace(/,/g, "")) : 0;

    // Time remaining
    const timeM = ctx.match(/(\d+)\s*d(?:ays?)?\s*(\d+)\s*h(?:ours?)?/i) ??
                  ctx.match(/(\d+)\s*d(?:ays?)?/i);
    const auctionEnd = timeM
      ? (timeM[2] ? `${timeM[1]}d ${timeM[2]}h` : `${timeM[1]}d`)
      : "—";

    results.push({ rank: results.length + 1, number: formatNumber(rawNum), auctionEnd, price });
  }

  // Strategy 2: extract phone numbers from text if strategy 1 found nothing
  if (results.length === 0) {
    const numRe = /\+?888\s*\d{4}\s*\d{4}/g;
    const unique = [...new Set([...html.matchAll(numRe)].map(n => n[0].trim()))];

    // Try to find prices in the same region of HTML
    const priceAll = [...html.matchAll(/([\d,]+)\s*(?:GRAM|TON)/gi)]
      .map(p => parseFloat(p[1].replace(/,/g, "")));

    for (let i = 0; i < Math.min(unique.length, limit); i++) {
      results.push({
        rank: i + 1,
        number: formatNumber(unique[i]),
        auctionEnd: "—",
        price: priceAll[i] ?? 0,
      });
    }
  }

  return results;
}
