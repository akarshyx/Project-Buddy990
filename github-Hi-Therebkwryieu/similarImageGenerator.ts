import sharp from "sharp";

export interface SimilarCardRow {
  username: string;
  status: string;   // "Available" | "Sold" | "On Auction" | "Non-NFT" | "Unavailable"
  price?: string;   // formatted TON amount — set only for Sold / On Auction
}

function escXml(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function dotFill(status: string): string {
  if (status === "Available")  return "#34c759";
  if (status === "On Auction") return "#ff9f0a";
  if (status === "Non-NFT")    return "#ff3b30";
  if (status === "Sold")       return "#aeaeb2";
  return "#6b7280"; // Unavailable / unknown
}

function statusColor(status: string): string {
  if (status === "Available")  return "#34c759";
  if (status === "On Auction") return "#ff9f0a";
  if (status === "Non-NFT")    return "#ff3b30";
  if (status === "Sold")       return "#ffffff";
  return "#6b7280"; // Unavailable
}

function rightLabel(row: SimilarCardRow): string {
  if (row.price) return `Sold  ${row.price} TON`;
  return row.status;
}

export async function generateSimilarCard(
  username: string,
  rows: SimilarCardRow[],
): Promise<Buffer> {
  const W       = 460;
  const PAD     = 20;
  const ROW_H   = 62;
  const ROW_GAP = 8;
  const HEADER  = 106;
  const FOOTER  = 36;
  const H = HEADER + rows.length * (ROW_H + ROW_GAP) - ROW_GAP + FOOTER;

  const rowSvgs = rows.map((r, i) => {
    const y  = HEADER + i * (ROW_H + ROW_GAP);
    const cy = y + ROW_H / 2;
    const sc = statusColor(r.status);
    const dc = dotFill(r.status);
    const right = escXml(rightLabel(r));

    return `
    <rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${ROW_H}" rx="14" fill="#1e2535"/>
    <circle cx="${PAD + 28}" cy="${cy}" r="7" fill="${dc}"/>
    <text x="${PAD + 50}" y="${cy + 6}"
      font-family="Arial, Helvetica, sans-serif"
      font-size="15" font-weight="bold" fill="#ffffff"
    >@${escXml(r.username)}</text>
    <text x="${W - PAD - 14}" y="${cy + 6}"
      text-anchor="end"
      font-family="Arial, Helvetica, sans-serif"
      font-size="14" fill="${escXml(sc)}"
    >${right}</text>`;
  }).join("\n");

  const count = rows.length;

  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" fill="#151b27"/>

  <text
    x="${W / 2}" y="52"
    text-anchor="middle"
    font-family="Arial, Helvetica, sans-serif"
    font-size="28" font-weight="bold" fill="#ffffff"
  >@${escXml(username)}</text>

  <text
    x="${W / 2}" y="78"
    text-anchor="middle"
    font-family="Arial, Helvetica, sans-serif"
    font-size="13" fill="#6b7280"
  >${count} similar username${count === 1 ? "" : "s"} found</text>

  ${rowSvgs}

</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}
