import { HELLO } from "./messages";

const STORAGE_KEY = "rtt.person.v1";

export function helloMessage(sessionId: string, speechTag: string): Uint8Array<ArrayBuffer> {
  const message = new Uint8Array(22);
  message[0] = HELLO;
  message.set(personId(sessionId), 1);
  message.set(new TextEncoder().encode(speechTag), 17);
  return message;
}

function personId(sessionId: string): Uint8Array {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null");
    const { session, id } = (saved ?? {}) as Record<string, unknown>;
    if (session === sessionId && typeof id === "string" && /^[0-9a-f]{32}$/.test(id)) {
      return Uint8Array.from(id.match(/../g)!, (byte) => parseInt(byte, 16));
    }
  } catch {}
  const id = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(id, (byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ session: sessionId, id: hex }));
  } catch {}
  return id;
}
