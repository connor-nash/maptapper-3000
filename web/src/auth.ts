export type ViewerAuthMode = "passcode" | "discord_activity";

const STORAGE_KEY = "maptap_web_access_key";
let memoryKey: string | null = null;

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return memoryKey;
  }
}

function writeStorage(key: string): void {
  memoryKey = key;
  try {
    window.localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // Embedded iframes may disallow localStorage; memoryKey remains valid for the session.
  }
}

export function clearAccessKey(): void {
  memoryKey = null;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function setAccessKey(key: string): void {
  const trimmed = key.trim();
  if (trimmed) writeStorage(trimmed);
}

export function bootstrapViewerAuth(): { mode: ViewerAuthMode; accessKey: string | null } {
  const url = new URL(window.location.href);
  const fromQuery = url.searchParams.get("k")?.trim();
  if (fromQuery) {
    writeStorage(fromQuery);
    url.searchParams.delete("k");
    const clean = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, "", clean);
    return { mode: "passcode", accessKey: fromQuery };
  }
  return { mode: "passcode", accessKey: readStorage() };
}

export function getAccessKey(): string | null {
  return readStorage() ?? memoryKey;
}
