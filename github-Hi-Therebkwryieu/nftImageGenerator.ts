import sharp from "sharp";
import type { UsernameNft } from "./tonNfts.js";

// Telegram paper-plane icon as SVG path (scaled to fit a ~40px circle)
const TG_PLANE = `
  <g transform="translate(8,6) scale(1.1)">
    <path d="M 20 4 L 2 11 L 8 13.5 L 16 8 L 10 15 L 10 20 L 13.5 16.5 L 17 19 L 20 4 Z"
          fill="white" opacity="0.95"/>
  </g>
`;

function escXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function generateNftCard(
  ownerUsername: string,
  nfts: UsernameNft[],
  totalCount: number
): Promise<Buffer> {
  const show = nfts.slice(0, 4);
  const CARD_W = 118;
  const CARD_H = 148;
  const GAP    = 10;
  const PAD    = 14;
  const HEADER = 38;

  const W = PAD * 2 + CARD_W * 4 + GAP * 3;   // 514
  const H = HEADER + CARD_H + PAD;             // 200

  // Build card SVGs
  const cards = show.map((nft, i) => {
    const x = PAD + i * (CARD_W + GAP);
    const y = HEADER;
    const cx = x + CARD_W / 2;

    return `
      <!-- Card ${i} -->
      <rect x="${x}" y="${y}" width="${CARD_W}" height="${CARD_H}" rx="14" fill="#1e2b38"/>

      <!-- Blue circle -->
      <circle cx="${cx}" cy="${y + 46}" r="30" fill="#2a9ef1"/>
      <svg x="${cx - 18}" y="${y + 28}" width="36" height="36" viewBox="0 0 24 24">
        ${TG_PLANE}
      </svg>

      <!-- @username -->
      <text
        x="${cx}" y="${y + 92}"
        text-anchor="middle"
        font-family="Arial, Helvetica, sans-serif"
        font-size="13" font-weight="bold" fill="#ffffff"
      >@${escXml(nft.username)}</text>

      <!-- domain -->
      <text
        x="${cx}" y="${y + 112}"
        text-anchor="middle"
        font-family="Arial, Helvetica, sans-serif"
        font-size="11" fill="#7a9ab5"
      >${escXml(nft.domain)}</text>

      ${nft.price !== undefined ? `
      <!-- price badge -->
      <rect x="${x + 8}" y="${y + CARD_H - 26}" width="${CARD_W - 16}" height="20" rx="8" fill="#17212b"/>
      <text
        x="${cx}" y="${y + CARD_H - 12}"
        text-anchor="middle"
        font-family="Arial, Helvetica, sans-serif"
        font-size="11" fill="#7a9ab5"
      >💎 ${nft.price} TON</text>` : ""}
    `;
  }).join("");

  // Placeholder cards if fewer than 4
  const placeholders = Array.from({ length: Math.max(0, 4 - show.length) }, (_, i) => {
    const x = PAD + (show.length + i) * (CARD_W + GAP);
    return `<rect x="${x}" y="${HEADER}" width="${CARD_W}" height="${CARD_H}" rx="14" fill="#1a2535" opacity="0.5"/>`;
  }).join("");

  const countLabel = totalCount > 4
    ? `${totalCount} username NFTs — showing top 4`
    : `${totalCount} username NFT${totalCount === 1 ? "" : "s"}`;

  const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
  <!-- Background -->
  <rect width="${W}" height="${H}" rx="18" fill="#17212b"/>

  <!-- Header label -->
  <text
    x="${W / 2}" y="24"
    text-anchor="middle"
    font-family="Arial, Helvetica, sans-serif"
    font-size="13" fill="#7a9ab5"
  >${escXml(ownerUsername)}.t.me</text>

  ${cards}
  ${placeholders}
</svg>`.trim();

  return sharp(Buffer.from(svg)).png().toBuffer();
}
