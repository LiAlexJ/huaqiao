const STORAGE_KEY = "rtt.session.v1";

export interface SavedSession {
  sessionId: string;
  role: "host" | "guest";
  key: string;
}

export function loadSession(): SavedSession | null {
  try {
    const data: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null");
    if (typeof data !== "object" || data === null) return null;
    const { sessionId, role, key } = data as Record<string, unknown>;
    if (typeof sessionId !== "string" || typeof key !== "string") return null;
    if (role !== "host" && role !== "guest") return null;
    return { sessionId, role, key };
  } catch {
    return null;
  }
}

export function saveSession(saved: SavedSession): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {}
}

export function forgetSession(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
}
