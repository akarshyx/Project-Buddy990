import sharp from "sharp";
import type { FragmentData } from "./fragment.js";

function escXml(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function statusBadgeColor(status: FragmentData["status"]): string {
  if (status === "Sold")       return "#e03e3e";
  if (status === "Available")  return "#34c759";
  if (status === "On Auction") return "#ff9f0a";
  return "#6b7280";
}

// Tiny diamond icon (Toncoin) for sale price
const DIAMOND = `<polygon points="8,2 14,8 8,18 2,8" fill="#5eade9"/>`;

export async function generateFragmentCard(data: FragmentData): Promise<Buffer> {
  const W   = 580;
  const H   = 290;
  const PAD = 24;

  const headerH  = 72;
  const badgeCol = statusBadgeColor(data.status);

  // Left panel boxes: Sale Price + Purchase Date
  const boxY   = headerH + 20;
  const boxH   = H - headerH - 36;
  const box1X  = PAD;
  const box2X  = PAD + 128;
  const boxW   = 118;

  const hasSale = data.price || data.purchaseDate;

  const leftPanel = hasSale ? `
    <!-- Sale Price box -->
    <rect x="${box1X}" y="${boxY}" width="${boxW}" height="${boxH}" rx="10" fill="#1d2638"/>
    <text x="${box1X + boxW / 2}" y="${boxY + 26}"
      text-anchor="middle" font-family="Arial,Helvetica,sans-serif"
      font-size="12" fill="#5d7a8e">Sale Price</text>
    <svg x="${box1X + 16}" y="${boxY + boxH / 2 - 6}" width="16" height="20" viewBox="0 0 16 20">${DIAMOND}</svg>
    <text x="${box1X + 42}" y="${boxY + boxH / 2 + 8}"
      font-family="Arial,Helvetica,sans-serif"
      font-size="17" font-weight="bold" fill="#ffffff">${escXml(data.price ?? "—")}</text>

    <!-- Purchase Date box -->
    <rect x="${box2X}" y="${boxY}" width="${boxW}" height="${boxH}" rx="10" fill="#1d2638"/>
    <text x="${box2X + boxW / 2}" y="${boxY + 26}"
      text-anchor="middle" font-family="Arial,Helvetica,sans-serif"
      font-size="12" fill="#5d7a8e">Purchase Date</text>
    <text x="${box2X + boxW / 2}" y="${boxY + boxH / 2 + 8}"
      text-anchor="middle" font-family="Arial,Helvetica,sans-serif"
      font-size="13" fill="#e0eaf2">${escXml(data.purchaseDate ?? "—")}</text>
  ` : `
    <!-- No sale data -->
    <rect x="${box1X}" y="${boxY}" width="${boxW * 2 + 10}" height="${boxH}" rx="10" fill="#1d2638"/>
    <text x="${box1X + boxW}" y="${boxY + boxH / 2 + 5}"
      text-anchor="middle" font-family="Arial,Helvetica,sans-serif"
      font-size="13" fill="#5d7a8e">No sale data</text>
  `;

  // Right panel info rows
  const rightX    = PAD + 278;
  const rightW    = W - PAD - rightX;
  const rowHeight = Math.floor((H - headerH - 36) / 3);
  const rows = [
    { label: "Telegram Username", value: `@${data.username}` },
    { label: "Web Address",       value: `t.me/${data.username}` },
    { label: "TON Web 3.0 Address", value: `${data.username}.t.me` },
  ];

  const rightRows = rows.map((r, i) => {
    const y = headerH + 20 + i * rowHeight;
    return `
    <text x="${rightX}" y="${y + 20}"
      font-family="Arial,Helvetica,sans-serif" font-size="11" fill="#5d7a8e">${escXml(r.label)}</text>
    <text x="${W - PAD}" y="${y + 20}"
      text-anchor="end" font-family="Arial,Helvetica,sans-serif"
      font-size="13" fill="#4aa3e8">${escXml(r.value)}</text>
    ${i < 2 ? `<line x1="${rightX}" y1="${y + rowHeight}" x2="${W - PAD}" y2="${y + rowHeight}" stroke="#1e2d3f" stroke-width="1"/>` : ""}`;
  }).join("\n");

  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" rx="18" fill="#161d2a"/>

  <!-- Header username -->
  <text x="${PAD}" y="${headerH / 2 + 8}"
    font-family="Arial,Helvetica,sans-serif"
    font-size="20" font-weight="bold" fill="#ffffff">${escXml(data.username)}.t.me</text>

  <!-- Status badge -->
  <rect x="${W - PAD - 90}" y="${headerH / 2 - 16}" width="90" height="28" rx="8" fill="${badgeCol}"/>
  <text x="${W - PAD - 45}" y="${headerH / 2 + 4}"
    text-anchor="middle" font-family="Arial,Helvetica,sans-serif"
    font-size="13" font-weight="bold" fill="#ffffff">${escXml(data.status)}</text>

  <!-- Separator -->
  <line x1="${PAD}" y1="${headerH}" x2="${W - PAD}" y2="${headerH}" stroke="#1e2d3f" stroke-width="1.5"/>

  <!-- Vertical divider -->
  <line x1="${PAD + 268}" y1="${headerH + 16}" x2="${PAD + 268}" y2="${H - 16}" stroke="#1e2d3f" stroke-width="1.5"/>

  ${leftPanel}
  ${rightRows}
</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}
