import crypto from "node:crypto";
import * as db from "../database.js";

export function getWebAccessKey(): string {
  const fromEnv = process.env.WEB_ACCESS_KEY?.trim();
  if (fromEnv) return fromEnv;

  const stored = db.getConfig("web_access_key");
  if (stored) return stored;

  const generated = crypto.randomBytes(18).toString("base64url");
  db.setConfig("web_access_key", generated);
  return generated;
}

export function verifyWebAccessKey(candidate: string | null | undefined): boolean {
  if (!candidate) return false;
  const expected = getWebAccessKey();
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getWebBaseUrl(): string {
  const fromEnv = process.env.WEB_BASE_URL?.trim();
  if (fromEnv) {
    try {
      const parsed = new URL(fromEnv);
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        parsed.hostname = "lvh.me";
      }
      return parsed.toString().replace(/\/+$/, "");
    } catch {
      return fromEnv.replace(/\/+$/, "");
    }
  }

  const flyApp = process.env.FLY_APP_NAME?.trim();
  if (flyApp) return `https://${flyApp}.fly.dev`;

  const port = process.env.PORT?.trim() || "3000";
  return `http://lvh.me:${port}`;
}

export function buildWebUrl(
  pathname: string,
  query?: Record<string, string | undefined>,
): string {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const url = new URL(`${getWebBaseUrl()}${normalizedPath}`);
  url.searchParams.set("k", getWebAccessKey());
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, v);
      }
    }
  }
  return url.toString();
}
