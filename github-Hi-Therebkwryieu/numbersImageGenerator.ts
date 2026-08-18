import sharp from "sharp";
import type { NumberAuction } from "./fragmentNumbers.js";

function escXml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function generateNumbersImage(auctions: NumberAuction[]): Promise<Buffer> {
  const W       = 620;
  const ROW_H   = 44;
  const HEADER  = 70;   // title area
  const THEAD_H = 36;   // column headings
  const PAD_TOP = 16;
  const PAD_X   = 20;

  const rows = auctions.slice(0, 10);
  const H = PAD_TOP + HEADER + THEAD_H + rows.length * ROW_H + 20;

  // Column x positions (left edge of text)
  const COL = {
    rank:    PAD_X + 10,
    number:  PAD_X + 52,
    end:     PAD_X + 250,
    price:   PAD_X + 390,
    ton:     PAD_X + 490,
  };

  // Table header row
  const thead = `
    <rect x="${PAD_X}" y="${PAD_TOP + HEADER}" width="${W - PAD_X * 2}" height="${THEAD_H}" rx="6" fill="#1e2b38"/>
    <text x="${COL.rank}"   y="${PAD_TOP + HEADER + 24}" font-family="Arial,Helvetica,sans-serif" font-size="13" fill="#5d7a8e">#</text>
    <text x="${COL.number}" y="${PAD_TOP + HEADER + 24}" font-family="Arial,Helvetica,sans-serif" font-size="13" fill="#5d7a8e">Number</text>
    <text x="${COL.end}"    y="${PAD_TOP + HEADER + 24}" font-family="Arial,Helvetica,sans-serif" font-size="13" fill="#5d7a8e">Auction end</text>
    <text x="${COL.price}"  y="${PAD_TOP + HEADER + 24}" font-family="Arial,Helvetica,sans-serif" font-size="13" fill="#5d7a8e">Price</text>
  `;

  // Data rows
  const dataRows = rows.map((a, i) => {
    const y = PAD_TOP + HEADER + THEAD_H + i * ROW_H;
    const bg = i % 2 === 0 ? "#17212b" : "#1a2535";
    const isLast = i === rows.length - 1;
    const rx = isLast ? `rx="0 0 8 8"` : "";

    return `
      <rect x="${PAD_X}" y="${y}" width="${W - PAD_X * 2}" height="${ROW_H}" fill="${bg}"/>
      <text x="${COL.rank}"   y="${y + 27}" font-family="Arial,Helvetica,sans-serif" font-size="13" fill="#5d7a8e">${a.rank}</text>
      <text x="${COL.number}" y="${y + 27}" font-family="Arial,Helvetica,sans-serif" font-size="13" fill="#e0eaf2">${escXml(a.number)}</text>
      <text x="${COL.end}"    y="${y + 27}" font-family="Arial,Helvetica,sans-serif" font-size="13" fill="#8ea8bc">${escXml(a.auctionEnd)}</text>
      <text x="${COL.price}"  y="${y + 27}" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="bold" fill="#4aa3e8">${a.price.toLocaleString()}</text>
      <text x="${COL.ton}"    y="${y + 27}" font-family="Arial,Helvetica,sans-serif" font-size="12" fill="#5d7a8e">TON</text>
    `;
  }).join("");

  // Rounded cap on last row
  const lastY = PAD_TOP + HEADER + THEAD_H + rows.length * ROW_H - ROW_H;
  const capPath = `
    <path d="M${PAD_X},${lastY + ROW_H - 8} Q${PAD_X},${lastY + ROW_H} ${PAD_X + 8},${lastY + ROW_H}
             L${W - PAD_X - 8},${lastY + ROW_H} Q${W - PAD_X},${lastY + ROW_H} ${W - PAD_X},${lastY + ROW_H - 8}
             L${W - PAD_X},${lastY + ROW_H} L${PAD_X},${lastY + ROW_H} Z"
          fill="${rows.length % 2 === 0 ? "#1a2535" : "#17212b"}"/>
  `;

  const svg = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <!-- Background -->
  <rect width="${W}" height="${H}" rx="18" fill="#17212b"/>

  <!-- Title -->
  <text
    x="${W / 2}" y="${PAD_TOP + 46}"
    text-anchor="middle"
    font-family="Arial, Helvetica, sans-serif"
    font-size="20" font-weight="bold" fill="#ffffff"
  >Top Number Auctions</text>

  ${thead}
  ${dataRows}
</svg>`.trim();

  return sharp(Buffer.from(svg)).png().toBuffer();
}
