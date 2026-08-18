import { logger } from "../lib/logger.js";

export interface UsernameNft {
  username: string;   // e.g. "sake"
  domain: string;     // e.g. "sake.t.me"
  price?: number;     // floor price in TON (if known)
}

const TONAPI = "https://tonapi.io/v2";

export async function getUsernameNfts(address: string): Promise<UsernameNft[]> {
  try {
    // Fetch up to 1000 NFTs from the wallet
    const resp = await fetch(
      `${TONAPI}/accounts/${encodeURIComponent(address)}/nfts?limit=1000&offset=0&indirect_ownership=false`,
      { headers: { Accept: "application/json" } }
    );

    if (!resp.ok) {
      logger.warn({ status: resp.status, address }, "TON NFT fetch failed");
      return [];
    }

    const data: any = await resp.json();
    const items: any[] = data?.nft_items ?? [];

    // Filter username NFTs — they have a dns ending in .t.me
    const usernameNfts: UsernameNft[] = items
      .filter((item: any) => {
        const dns: string = item?.dns ?? item?.metadata?.domain ?? "";
        return dns.endsWith(".t.me");
      })
      .map((item: any) => {
        const dns: string = item.dns ?? item.metadata?.domain ?? "";
        const username = dns.replace(/\.t\.me$/, "");
        const price = item?.sale?.price?.value
          ? Math.round(Number(item.sale.price.value) / 1e9)
          : undefined;
        return { username, domain: dns, price };
      });

    // Sort by price descending (most expensive first), unknowns last
    usernameNfts.sort((a, b) => {
      if (a.price !== undefined && b.price !== undefined) return b.price - a.price;
      if (a.price !== undefined) return -1;
      if (b.price !== undefined) return 1;
      return a.username.localeCompare(b.username);
    });

    logger.info({ address, total: usernameNfts.length }, "Username NFTs fetched");
    return usernameNfts;
  } catch (err) {
    logger.warn({ err, address }, "getUsernameNfts error");
    return [];
  }
}
