import { HELLO } from "./messages";

const STORAGE_KEY = "rtt.person.v1";
const SEQ_KEY = "rtt.seq.v1";

export function helloMessage(sessionId: string, speechTag: string): Uint8Array<ArrayBuffer> {
  const message = new Uint8Array(26);
  message[0] = HELLO;
  message.set(personId(sessionId), 1);
  message.set(new TextEncoder().encode(speechTag), 17);
  new DataView(message.buffer).setUint32(22, lastSeq(sessionId));
  return message;
}

export function rememberSeq(sessionId: string, seq: number): void {
  try {
    window.sessionStorage.setItem(SEQ_KEY, JSON.stringify({ session: sessionId, seq }));
  } catch {}
}

function lastSeq(sessionId: string): number {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(SEQ_KEY) ?? "null");
    const { session, seq } = (saved ?? {}) as Record<string, unknown>;
    if (session === sessionId && typeof seq === "number") return seq;
  } catch {}
  return 0;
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
