import { getAccessKey } from "./auth";

export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

export async function apiFetch<T>(apiPath: string): Promise<T> {
  const base = import.meta.env.BASE_URL.endsWith("/")
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const cleanPath = apiPath.replace(/^\/+/, "");
  const headers: Record<string, string> = {};
  const key = getAccessKey();
  if (key) headers["X-MapTap-Key"] = key;

  const res = await fetch(`${base}${cleanPath}`, { headers });
  if (res.status === 401) {
    throw new UnauthorizedError();
  }
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}
