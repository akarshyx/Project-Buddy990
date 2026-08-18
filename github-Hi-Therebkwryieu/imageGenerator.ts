import sharp from "sharp";
import axios from "axios";
import type { CoinConfig } from "./coinConfig.js";
import { formatPrice } from "./priceService.js";
import { logger } from "../lib/logger.js";

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return { r: 100, g: 100, b: 100 };
  return {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
  };
}

function lighten(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  const lr = Math.min(255, r + amount);
  const lg = Math.min(255, g + amount);
  const lb = Math.min(255, b + amount);
  return `rgb(${lr},${lg},${lb})`;
}

async function fetchLogoBuffer(logoUrl: string): Promise<Buffer | null> {
  try {
    const res = await axios.get(logoUrl, {
      responseType: "arraybuffer",
      timeout: 8000,
      headers: { "User-Agent": "CryptoBot/1.0" },
    });
    return Buffer.from(res.data);
  } catch (err) {
    logger.warn({ logoUrl, err }, "Failed to fetch coin logo");
    return null;
  }
}

function makeCircleMask(size: number): Buffer {
  const svg = `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
    <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="white"/>
  </svg>`;
  return Buffer.from(svg);
}

export async function generatePriceCard(
  coin: CoinConfig,
  price: number,
  change24h: number,
  logoUrl?: string
): Promise<Buffer> {
  const W = 900;
  const H = 260;
  const isPositive = change24h >= 0;
  const changeColor = isPositive ? "#FF1744" : "#FF1744";
  const positiveChangeColor = "#00E676";
  const finalChangeColor = isPositive ? positiveChangeColor : "#FF1744";
  const arrow = isPositive ? "▲" : "▼";

  const priceStr = escapeXml(formatPrice(price));
  // Split price into $ sign and number for separate coloring
  const priceParts = formatPrice(price);
  const dollarSign = escapeXml("$");
  const priceNum = escapeXml(priceParts.replace("$", ""));

  const changeStr = escapeXml(`${isPositive ? "+" : ""}${change24h.toFixed(2)}%`);
  const coinName = escapeXml(coin.name);
  const coinPair = escapeXml(`${coin.symbol}/USD`);

  const { r, g, b } = hexToRgb(coin.bgColor);
  const accentLight = lighten(coin.bgColor, 40);

  // Watermark symbol — safe for XML
  const wmSym = escapeXml(coin.symbol);

  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <!-- Outer background gradient using coin color -->
      <linearGradient id="outerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${accentLight}"/>
        <stop offset="50%" stop-color="rgb(${r},${g},${b})"/>
        <stop offset="100%" stop-color="rgb(${Math.max(0,r-40)},${Math.max(0,g-40)},${Math.max(0,b-40)})"/>
      </linearGradient>
      <!-- Card dark gradient -->
      <linearGradient id="cardGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#111118"/>
        <stop offset="100%" stop-color="#18181f"/>
      </linearGradient>
      <filter id="cardShadow">
        <feDropShadow dx="0" dy="0" stdDeviation="12" flood-color="rgba(0,0,0,0.7)"/>
      </filter>
      <filter id="glow">
        <feGaussianBlur stdDeviation="2" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>

    <!-- Full outer background = coin's accent color -->
    <rect width="${W}" height="${H}" fill="url(#outerGrad)"/>

    <!-- Watermark coin symbols tiled in background -->
    <g opacity="0.13" fill="rgb(${Math.max(0,r-20)},${Math.max(0,g-20)},${Math.max(0,b-20)})" font-family="Arial Black,Arial" font-weight="900">
      <text x="-10"  y="90"  font-size="72">${wmSym}</text>
      <text x="130"  y="220" font-size="60">${wmSym}</text>
      <text x="320"  y="80"  font-size="66">${wmSym}</text>
      <text x="490"  y="230" font-size="58">${wmSym}</text>
      <text x="660"  y="90"  font-size="64">${wmSym}</text>
      <text x="790"  y="210" font-size="54">${wmSym}</text>
    </g>

    <!-- Dark card panel — inset with padding -->
    <rect x="28" y="28" width="${W - 56}" height="${H - 56}" fill="url(#cardGrad)" rx="20" filter="url(#cardShadow)"/>

    <!-- Left accent border bar in coin color -->
    <rect x="28" y="28" width="7" height="${H - 56}" fill="rgb(${r},${g},${b})" rx="4"/>

    <!-- Icon glow ring behind logo -->
    <circle cx="148" cy="${H / 2}" r="70" fill="rgb(${r},${g},${b})" opacity="0.25"/>
    <circle cx="148" cy="${H / 2}" r="60" fill="rgb(${r},${g},${b})" opacity="0.15"/>

    <!-- Divider between logo and text -->
    <line x1="234" y1="52" x2="234" y2="${H - 52}" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>

    <!-- Coin name -->
    <text x="258" y="${H / 2 - 30}" font-family="Arial Black,Arial" font-weight="900" font-size="36" fill="white">${coinName}</text>

    <!-- Pair tag pill -->
    <rect x="258" y="${H / 2 - 20}" width="${coinPair.length * 9 + 28}" height="26" rx="7" fill="rgba(255,255,255,0.08)"/>
    <text x="270" y="${H / 2 - 2}" font-family="Arial,sans-serif" font-size="13" fill="rgba(255,255,255,0.60)" letter-spacing="0.5">${coinPair} ▾</text>

    <!-- Price: $ in accent color, number in white -->
    <text x="258" y="${H / 2 + 52}" font-family="Arial Black,Arial" font-weight="900" font-size="52" fill="rgb(${r},${g},${b})" filter="url(#glow)">${dollarSign}</text>
    <text x="298" y="${H / 2 + 52}" font-family="Arial Black,Arial" font-weight="900" font-size="52" fill="white" filter="url(#glow)">${priceNum}</text>

    <!-- Vertical divider before 24H -->
    <line x1="580" y1="52" x2="580" y2="${H - 52}" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>

    <!-- 24H label -->
    <text x="612" y="${H / 2 - 18}" font-family="Arial,sans-serif" font-size="15" fill="rgba(200,200,220,0.55)" letter-spacing="3">24H</text>

    <!-- Change percentage -->
    <text x="612" y="${H / 2 + 46}" font-family="Arial Black,Arial" font-weight="900" font-size="46" fill="${finalChangeColor}" filter="url(#glow)">${changeStr}</text>

    <!-- Arrow -->
    <text x="${W - 58}" y="${H / 2 + 46}" font-family="Arial,sans-serif" font-size="34" fill="${finalChangeColor}" text-anchor="middle">${arrow}</text>
  </svg>`;

  const cardBuf = await sharp(Buffer.from(svg)).png().toBuffer();

  // Fetch and composite real coin logo
  const logoSize = 104;
  const logoX = 148 - logoSize / 2;
  const logoY = H / 2 - logoSize / 2;

  const rawLogo = logoUrl ? await fetchLogoBuffer(logoUrl) : null;

  if (rawLogo) {
    try {
      const resizedLogo = await sharp(rawLogo)
        .resize(logoSize, logoSize, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();

      const mask = makeCircleMask(logoSize);
      const circularLogo = await sharp(resizedLogo)
        .composite([{ input: mask, blend: "dest-in" }])
        .png()
        .toBuffer();

      return await sharp(cardBuf)
        .composite([{ input: circularLogo, left: logoX, top: logoY }])
        .png()
        .toBuffer();
    } catch (err) {
      logger.warn({ err }, "Logo composite failed, using fallback");
    }
  }

  // Fallback symbol circle
  const fallbackSvg = `<svg width="${logoSize}" height="${logoSize}" xmlns="http://www.w3.org/2000/svg">
    <circle cx="${logoSize / 2}" cy="${logoSize / 2}" r="${logoSize / 2}" fill="rgb(${r},${g},${b})"/>
    <text x="${logoSize / 2}" y="${logoSize / 2 + 13}" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="28" fill="white">${escapeXml(coin.symbol.slice(0, 4))}</text>
  </svg>`;
  const fallbackBuf = await sharp(Buffer.from(fallbackSvg)).png().toBuffer();
  return await sharp(cardBuf)
    .composite([{ input: fallbackBuf, left: logoX, top: logoY }])
    .png()
    .toBuffer();
}
