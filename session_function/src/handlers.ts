import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  LANGS,
  MAX_NAME_LENGTH,
  SESSION_LIFETIME_MS,
  type CreateSessionResponse,
  type ErrorCode,
  type ErrorResponse,
  type InviteResponse,
  type JoinResponse,
  type Lang,
  type Person,
  type SessionResponse,
} from "./contract.ts";
import { findInvite, findSession, insertSession, markEnded, saveJoined, type SessionRecord } from "./store.ts";

export interface ApiEvent {
  rawPath: string;
  headers: Record<string, string | undefined>;
  body?: string;
  requestContext: { http: { method: string } };
}

export interface ApiResult {
  statusCode: number;
  headers?: Record<string, string>;
  body?: string;
}

type Handler = (event: ApiEvent, id: string) => Promise<ApiResult>;
type Role = "host" | "guest";

const routes: { method: string; path: RegExp; handle: Handler }[] = [
  { method: "POST", path: /^\/api\/sessions$/, handle: createSession },
  { method: "GET", path: /^\/api\/invites\/([\w-]{22})$/, handle: getInvite },
  { method: "POST", path: /^\/api\/invites\/([\w-]{22})\/join$/, handle: joinSession },
  { method: "GET", path: /^\/api\/sessions\/([\w-]{22})$/, handle: getSession },
  { method: "DELETE", path: /^\/api\/sessions\/([\w-]{22})$/, handle: endSession },
];

export async function handler(event: ApiEvent): Promise<ApiResult> {
  for (const { method, path, handle } of routes) {
    const match = method === event.requestContext.http.method ? path.exec(event.rawPath) : null;
    if (match) return handle(event, match[1] ?? "");
  }
  return notFound();
}

async function createSession(event: ApiEvent): Promise<ApiResult> {
  const host = readPerson(event);
  if (!host) return invalidInput();
  const key = newSecret(32);
  const record: SessionRecord = {
    sessionId: newSecret(16),
    inviteToken: newSecret(16),
    status: "waiting",
    hostName: host.name,
    hostLang: host.lang,
    hostKeyHash: hashKey(key),
    expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS).toISOString(),
  };
  await insertSession(record);
  return respond<CreateSessionResponse>(201, {
    sessionId: record.sessionId,
    inviteToken: record.inviteToken,
    key,
    expiresAt: record.expiresAt,
  });
}

async function getInvite(_event: ApiEvent, inviteToken: string): Promise<ApiResult> {
  const found = await openInvite(inviteToken);
  if (!("record" in found)) return found;
  return respond<InviteResponse>(200, { host: hostOf(found.record), expiresAt: found.record.expiresAt });
}

async function joinSession(event: ApiEvent, inviteToken: string): Promise<ApiResult> {
  const guest = readPerson(event);
  if (!guest) return invalidInput();
  const found = await openInvite(inviteToken);
  if (!("record" in found)) return found;
  const key = newSecret(32);
  const record: SessionRecord = {
    ...found.record,
    status: "joined",
    guestName: guest.name,
    guestLang: guest.lang,
    guestKeyHash: hashKey(key),
  };
  if (!(await saveJoined(record))) {
    const now = await openInvite(inviteToken);
    return "record" in now ? alreadyJoined() : now;
  }
  return respond<JoinResponse>(200, {
    sessionId: record.sessionId,
    key,
    host: hostOf(record),
    expiresAt: record.expiresAt,
  });
}

async function getSession(event: ApiEvent, sessionId: string): Promise<ApiResult> {
  const opened = await openSession(event, sessionId);
  if (!("record" in opened)) return opened;
  const { record, role } = opened;
  return respond<SessionResponse>(200, {
    sessionId: record.sessionId,
    status: record.status,
    role,
    host: hostOf(record),
    guest: guestOf(record),
    ...(role === "host" ? { inviteToken: record.inviteToken } : {}),
    expiresAt: record.expiresAt,
  });
}

async function endSession(event: ApiEvent, sessionId: string): Promise<ApiResult> {
  const opened = await openSession(event, sessionId);
  if (!("record" in opened)) return opened;
  if (opened.record.status !== "ended") await markEnded(sessionId);
  return { statusCode: 204 };
}

async function openInvite(inviteToken: string): Promise<{ record: SessionRecord } | ApiResult> {
  const sessionId = await findInvite(inviteToken);
  const record = sessionId ? await findSession(sessionId) : null;
  if (!record || isExpired(record) || record.status === "ended") return notFound();
  if (record.status === "joined") return alreadyJoined();
  return { record };
}

async function openSession(
  event: ApiEvent,
  sessionId: string,
): Promise<{ record: SessionRecord; role: Role } | ApiResult> {
  const record = await findSession(sessionId);
  if (!record || isExpired(record)) return notFound();
  const key = event.headers["x-session-key"];
  const role = key ? roleFor(record, key) : null;
  if (!role) return fail(401, "unauthorized", "Missing or wrong key.");
  return { record, role };
}

function readPerson(event: ApiEvent): Person | null {
  let body: unknown;
  try {
    body = JSON.parse(event.body ?? "");
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null) return null;
  const { name, lang } = body as Record<string, unknown>;
  if (typeof name !== "string" || typeof lang !== "string" || !isLang(lang)) return null;
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) return null;
  return { name: trimmed, lang };
}

function roleFor(record: SessionRecord, key: string): Role | null {
  const hash = hashKey(key);
  if (sameHash(hash, record.hostKeyHash)) return "host";
  if (record.guestKeyHash && sameHash(hash, record.guestKeyHash)) return "guest";
  return null;
}

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function isLang(value: string): value is Lang {
  return (LANGS as readonly string[]).includes(value);
}

function isExpired(record: SessionRecord): boolean {
  return Date.parse(record.expiresAt) <= Date.now();
}

function newSecret(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("base64url");
}

function hostOf(record: SessionRecord): Person {
  return { name: record.hostName, lang: record.hostLang };
}

function guestOf(record: SessionRecord): Person | null {
  return record.guestName && record.guestLang ? { name: record.guestName, lang: record.guestLang } : null;
}

function respond<T>(statusCode: number, body: T): ApiResult {
  return { statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

function fail(statusCode: number, code: ErrorCode, message: string): ApiResult {
  return respond<ErrorResponse>(statusCode, { error: { code, message } });
}

function invalidInput(): ApiResult {
  return fail(400, "invalid_input", `Name must be 1 to ${MAX_NAME_LENGTH} characters, and lang one of: ${LANGS.join(", ")}.`);
}

function notFound(): ApiResult {
  return fail(404, "not_found", "This session or invite doesn't exist or has expired.");
}

function alreadyJoined(): ApiResult {
  return fail(409, "already_joined", "Someone has already joined this conversation.");
}
