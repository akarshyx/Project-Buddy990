import { logger } from "../lib/logger.js";

export const FRAG_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

interface Session {
  apiPath: string;
  cookie: string;
  expiry: number;
}

let _sess: Session | null = null;

async function refreshSession(referer: string): Promise<Session> {
  const resp = await fetch(referer, {
    headers: { "User-Agent": FRAG_UA, Accept: "text/html" },
  });

  const rawCookie = resp.headers.get("set-cookie") ?? "";
  const cookie = rawCookie.split(";")[0];

  const html = await resp.text();
  const m = html.match(/ajInit\s*\(\s*\{[^}]{0,500}?"apiUrl"\s*:\s*"([^"]+)"/);
  const apiPath = m ? m[1].replace(/\\/g, "") : "/api";

  logger.info({ apiPath }, "Fragment session refreshed");
  _sess = { apiPath, cookie, expiry: Date.now() + 20 * 60 * 1000 };
  return _sess;
}

export async function fragPost(
  referer: string,
  params: Record<string, string>
): Promise<any> {
  if (!_sess || _sess.expiry < Date.now()) {
    await refreshSession(referer);
  }

  const doCall = async () => {
    const body = new URLSearchParams(params);
    const resp = await fetch(`https://fragment.com${_sess!.apiPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": FRAG_UA,
        Cookie: _sess!.cookie,
        Origin: "https://fragment.com",
        Referer: referer,
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: body.toString(),
    });
    return resp.json() as Promise<any>;
  };

  let json = await doCall();

  // Session expired → refresh and retry once
  if (json?.error) {
    _sess = null;
    await refreshSession(referer);
    json = await doCall();
  }

  return json;
}
