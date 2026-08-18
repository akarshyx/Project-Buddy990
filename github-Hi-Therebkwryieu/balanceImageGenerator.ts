import sharp from "sharp";

function escXml(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Toncoin ▽ logo (downward triangle)
const TON_LOGO = `
  <polygon points="22,8 36,18 22,40 8,18" fill="#ffffff"/>
  <polygon points="22,8 36,18 22,24" fill="rgba(255,255,255,0.38)"/>
`;

export async function generateBalanceCard(
  username: string,
  tonBalance: string,
  usdBalance: string,
): Promise<Buffer> {
  const W   = 460;
  const H   = 272;
  const PAD = 22;

  const ROW_Y1 = 82;
  const ROW_Y2 = 166;
  const ROW_H  = 72;
  const CY1    = ROW_Y1 + ROW_H / 2;
  const CY2    = ROW_Y2 + ROW_H / 2;

  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" rx="18" fill="#0e1117"/>

  <!-- Title -->
  <text
    x="${W / 2}" y="54"
    text-anchor="middle"
    font-family="Arial, Helvetica, sans-serif"
    font-size="22" font-weight="bold" fill="#ffffff"
  >@${escXml(username)}&apos;s Balance</text>

  <!-- TON row background -->
  <rect x="${PAD}" y="${ROW_Y1}" width="${W - PAD * 2}" height="${ROW_H}" rx="20" fill="#0d2240"/>

  <!-- TON circle icon -->
  <circle cx="${PAD + 44}" cy="${CY1}" r="26" fill="#0098EA"/>
  <svg x="${PAD + 20}" y="${CY1 - 22}" width="48" height="44" viewBox="0 0 44 44">${TON_LOGO}</svg>

  <!-- TON label -->
  <text
    x="${PAD + 84}" y="${CY1 + 8}"
    font-family="Arial, Helvetica, sans-serif"
    font-size="22" font-weight="bold" fill="#0098EA"
  >TON</text>

  <!-- TON value -->
  <text
    x="${W - PAD - 12}" y="${CY1 + 8}"
    text-anchor="end"
    font-family="Arial, Helvetica, sans-serif"
    font-size="22" font-weight="bold" fill="#8ea8bc"
  >${escXml(tonBalance)}</text>

  <!-- USD row background -->
  <rect x="${PAD}" y="${ROW_Y2}" width="${W - PAD * 2}" height="${ROW_H}" rx="20" fill="#0a2616"/>

  <!-- USD circle icon -->
  <circle cx="${PAD + 44}" cy="${CY2}" r="26" fill="#34c759"/>
  <text
    x="${PAD + 44}" y="${CY2 + 10}"
    text-anchor="middle"
    font-family="Arial, Helvetica, sans-serif"
    font-size="28" font-weight="bold" fill="#ffffff"
  >$</text>

  <!-- USD label -->
  <text
    x="${PAD + 84}" y="${CY2 + 8}"
    font-family="Arial, Helvetica, sans-serif"
    font-size="22" font-weight="bold" fill="#34c759"
  >USD</text>

  <!-- USD value -->
  <text
    x="${W - PAD - 12}" y="${CY2 + 8}"
    text-anchor="end"
    font-family="Arial, Helvetica, sans-serif"
    font-size="22" font-weight="bold" fill="#8ea8bc"
  >${escXml(usdBalance)}</text>
</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}
