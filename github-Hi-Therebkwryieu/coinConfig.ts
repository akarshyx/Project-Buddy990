export interface CoinConfig {
  id: string;
  name: string;
  symbol: string;
  bgColor: string;
  accentColor: string;
  iconSvg: string;
}

export const COIN_MAP: Record<string, CoinConfig> = {
  btc: {
    id: "bitcoin",
    name: "Bitcoin",
    symbol: "BTC",
    bgColor: "#F7931A",
    accentColor: "#F7931A",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#F7931A"/>
      <text x="50" y="68" text-anchor="middle" font-size="60" font-family="Arial Black" font-weight="900" fill="white">₿</text>
    </svg>`,
  },
  bitcoin: {
    id: "bitcoin",
    name: "Bitcoin",
    symbol: "BTC",
    bgColor: "#F7931A",
    accentColor: "#F7931A",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#F7931A"/>
      <text x="50" y="68" text-anchor="middle" font-size="60" font-family="Arial Black" font-weight="900" fill="white">₿</text>
    </svg>`,
  },
  eth: {
    id: "ethereum",
    name: "Ethereum",
    symbol: "ETH",
    bgColor: "#627EEA",
    accentColor: "#627EEA",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#627EEA"/>
      <polygon points="50,18 50,58 72,47" fill="white" opacity="0.85"/>
      <polygon points="50,18 50,58 28,47" fill="white" opacity="0.6"/>
      <polygon points="50,63 50,83 72,52" fill="white" opacity="0.85"/>
      <polygon points="50,63 50,83 28,52" fill="white" opacity="0.6"/>
    </svg>`,
  },
  ethereum: {
    id: "ethereum",
    name: "Ethereum",
    symbol: "ETH",
    bgColor: "#627EEA",
    accentColor: "#627EEA",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#627EEA"/>
      <polygon points="50,18 50,58 72,47" fill="white" opacity="0.85"/>
      <polygon points="50,18 50,58 28,47" fill="white" opacity="0.6"/>
      <polygon points="50,63 50,83 72,52" fill="white" opacity="0.85"/>
      <polygon points="50,63 50,83 28,52" fill="white" opacity="0.6"/>
    </svg>`,
  },
  sol: {
    id: "solana",
    name: "Solana",
    symbol: "SOL",
    bgColor: "#9945FF",
    accentColor: "#14F195",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#9945FF"/>
      <rect x="20" y="30" width="60" height="8" rx="4" fill="white"/>
      <rect x="20" y="46" width="60" height="8" rx="4" fill="white"/>
      <rect x="20" y="62" width="60" height="8" rx="4" fill="white"/>
    </svg>`,
  },
  solana: {
    id: "solana",
    name: "Solana",
    symbol: "SOL",
    bgColor: "#9945FF",
    accentColor: "#14F195",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#9945FF"/>
      <rect x="20" y="30" width="60" height="8" rx="4" fill="white"/>
      <rect x="20" y="46" width="60" height="8" rx="4" fill="white"/>
      <rect x="20" y="62" width="60" height="8" rx="4" fill="white"/>
    </svg>`,
  },
  bnb: {
    id: "binancecoin",
    name: "BNB",
    symbol: "BNB",
    bgColor: "#F3BA2F",
    accentColor: "#F3BA2F",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#F3BA2F"/>
      <polygon points="50,20 62,38 50,32 38,38" fill="white"/>
      <polygon points="50,80 62,62 50,68 38,62" fill="white"/>
      <polygon points="22,50 34,38 28,50 34,62" fill="white"/>
      <polygon points="78,50 66,38 72,50 66,62" fill="white"/>
      <polygon points="50,43 57,50 50,57 43,50" fill="white"/>
    </svg>`,
  },
  xrp: {
    id: "ripple",
    name: "XRP",
    symbol: "XRP",
    bgColor: "#346AA9",
    accentColor: "#346AA9",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#346AA9"/>
      <text x="50" y="67" text-anchor="middle" font-size="50" font-family="Arial" font-weight="bold" fill="white">X</text>
    </svg>`,
  },
  ada: {
    id: "cardano",
    name: "Cardano",
    symbol: "ADA",
    bgColor: "#0033AD",
    accentColor: "#0033AD",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#0033AD"/>
      <text x="50" y="67" text-anchor="middle" font-size="50" font-family="Arial" font-weight="bold" fill="white">₳</text>
    </svg>`,
  },
  doge: {
    id: "dogecoin",
    name: "Dogecoin",
    symbol: "DOGE",
    bgColor: "#C2A633",
    accentColor: "#C2A633",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#C2A633"/>
      <text x="50" y="67" text-anchor="middle" font-size="40" font-family="Arial" font-weight="bold" fill="white">Ð</text>
    </svg>`,
  },
  dot: {
    id: "polkadot",
    name: "Polkadot",
    symbol: "DOT",
    bgColor: "#E6007A",
    accentColor: "#E6007A",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#E6007A"/>
      <circle cx="50" cy="30" r="10" fill="white"/>
      <circle cx="50" cy="70" r="10" fill="white"/>
      <circle cx="30" cy="50" r="10" fill="white"/>
      <circle cx="70" cy="50" r="10" fill="white"/>
    </svg>`,
  },
  avax: {
    id: "avalanche-2",
    name: "Avalanche",
    symbol: "AVAX",
    bgColor: "#E84142",
    accentColor: "#E84142",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#E84142"/>
      <polygon points="50,20 78,72 22,72" fill="none" stroke="white" stroke-width="8"/>
      <line x1="50" y1="35" x2="50" y2="60" stroke="white" stroke-width="8" stroke-linecap="round"/>
      <circle cx="50" cy="66" r="4" fill="white"/>
    </svg>`,
  },
  link: {
    id: "chainlink",
    name: "Chainlink",
    symbol: "LINK",
    bgColor: "#2A5ADA",
    accentColor: "#2A5ADA",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#2A5ADA"/>
      <text x="50" y="67" text-anchor="middle" font-size="40" font-family="Arial" font-weight="bold" fill="white">⬡</text>
    </svg>`,
  },
  matic: {
    id: "matic-network",
    name: "Polygon",
    symbol: "MATIC",
    bgColor: "#8247E5",
    accentColor: "#8247E5",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#8247E5"/>
      <text x="50" y="67" text-anchor="middle" font-size="36" font-family="Arial" font-weight="bold" fill="white">▲</text>
    </svg>`,
  },
  shib: {
    id: "shiba-inu",
    name: "Shiba Inu",
    symbol: "SHIB",
    bgColor: "#FFA409",
    accentColor: "#FFA409",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#FFA409"/>
      <text x="50" y="67" text-anchor="middle" font-size="44" font-family="Arial" font-weight="bold" fill="white">🐕</text>
    </svg>`,
  },
  ltc: {
    id: "litecoin",
    name: "Litecoin",
    symbol: "LTC",
    bgColor: "#BFBBBB",
    accentColor: "#BFBBBB",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#BFBBBB"/>
      <text x="50" y="67" text-anchor="middle" font-size="50" font-family="Arial" font-weight="bold" fill="white">Ł</text>
    </svg>`,
  },
  uni: {
    id: "uniswap",
    name: "Uniswap",
    symbol: "UNI",
    bgColor: "#FF007A",
    accentColor: "#FF007A",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#FF007A"/>
      <text x="50" y="67" text-anchor="middle" font-size="44" font-family="Arial" font-weight="bold" fill="white">🦄</text>
    </svg>`,
  },
  atom: {
    id: "cosmos",
    name: "Cosmos",
    symbol: "ATOM",
    bgColor: "#2E3148",
    accentColor: "#6F7390",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#2E3148"/>
      <circle cx="50" cy="50" r="8" fill="white"/>
      <ellipse cx="50" cy="50" rx="30" ry="12" fill="none" stroke="white" stroke-width="3"/>
      <ellipse cx="50" cy="50" rx="30" ry="12" fill="none" stroke="white" stroke-width="3" transform="rotate(60 50 50)"/>
      <ellipse cx="50" cy="50" rx="30" ry="12" fill="none" stroke="white" stroke-width="3" transform="rotate(120 50 50)"/>
    </svg>`,
  },
  trx: {
    id: "tron",
    name: "TRON",
    symbol: "TRX",
    bgColor: "#EF0027",
    accentColor: "#EF0027",
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="#EF0027"/>
      <polygon points="50,18 82,72 18,72" fill="white"/>
    </svg>`,
  },
};

export function getCoinConfig(input: string): CoinConfig | null {
  const key = input.toLowerCase().replace("/", "");
  return COIN_MAP[key] || null;
}

export function getGenericCoinConfig(symbol: string, name: string): CoinConfig {
  const colors = [
    "#1DA1F2", "#7B68EE", "#20B2AA", "#FF6B6B", "#4ECDC4",
    "#45B7D1", "#96CEB4", "#FFEAA7", "#DDA0DD", "#98D8C8"
  ];
  const hash = symbol.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const color = colors[hash % colors.length];

  return {
    id: symbol.toLowerCase(),
    name,
    symbol: symbol.toUpperCase(),
    bgColor: color,
    accentColor: color,
    iconSvg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <circle cx="50" cy="50" r="50" fill="${color}"/>
      <text x="50" y="62" text-anchor="middle" font-size="32" font-family="Arial Black" font-weight="900" fill="white">${symbol.slice(0, 3).toUpperCase()}</text>
    </svg>`,
  };
}
