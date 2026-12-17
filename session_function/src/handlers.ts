import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { HttpMethod, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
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
import {
  deleteExpired,
  findInvite,
  findSession,
  insertSession,
  markEnded,
  replaceSession,
  type SessionRecord,
} from "./store.ts";

type Handler = (request: HttpRequest, context: InvocationContext) => Promise<HttpResponseInit>;

export interface Route {
  name: string;
  methods: HttpMethod[];
  route: string;
  handler: Handler;
}

export const routes: Route[] = [
  { name: "createSession", methods: ["POST"], route: "sessions", handler: createSession },
  { name: "getInvite", methods: ["GET"], route: "invites/{inviteToken}", handler: getInvite },
  { name: "joinSession", methods: ["POST"], route: "invites/{inviteToken}/join", handler: joinSession },
  { name: "getSession", methods: ["GET"], route: "sessions/{sessionId}", handler: getSession },
  { name: "endSession", methods: ["DELETE"], route: "sessions/{sessionId}", handler: endSession },
];

type Role = "host" | "guest";
type Found = { record: SessionRecord; etag: string };

const EXPIRED_PER_CREATE = 20;

export async function createSession(request: HttpRequest, context: InvocationContext): Promise<HttpResponseInit> {
  const host = await readPerson(request);
  if (!host) return invalidInput();
  try {
    await deleteExpired(EXPIRED_PER_CREATE);
  } catch (error) {
    context.warn("Couldn't delete expired sessions", error);
  }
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

export async function getInvite(request: HttpRequest): Promise<HttpResponseInit> {
  const found = await openInvite(request.params.inviteToken);
  if (!("record" in found)) return found;
  return respond<InviteResponse>(200, { host: hostOf(found.record), expiresAt: found.record.expiresAt });
}

export async function joinSession(request: HttpRequest): Promise<HttpResponseInit> {
  const guest = await readPerson(request);
  if (!guest) return invalidInput();
  const token = request.params.inviteToken;
  const found = await openInvite(token);
  if (!("record" in found)) return found;
  const key = newSecret(32);
  const record: SessionRecord = {
    ...found.record,
    status: "joined",
    guestName: guest.name,
    guestLang: guest.lang,
    guestKeyHash: hashKey(key),
  };
  if (!(await replaceSession(record, found.etag))) {
    const now = await openInvite(token);
    return "record" in now ? alreadyJoined() : now;
  }
  return respond<JoinResponse>(200, {
    sessionId: record.sessionId,
    key,
    host: hostOf(record),
    expiresAt: record.expiresAt,
  });
}

export async function getSession(request: HttpRequest): Promise<HttpResponseInit> {
  const opened = await openSession(request);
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

export async function endSession(request: HttpRequest): Promise<HttpResponseInit> {
  const opened = await openSession(request);
  if (!("record" in opened)) return opened;
  if (opened.record.status !== "ended") await markEnded(opened.record.sessionId);
  return { status: 204 };
}

async function openInvite(token: string | undefined): Promise<Found | HttpResponseInit> {
  if (!isId(token)) return notFound();
  const sessionId = await findInvite(token);
  const found = sessionId ? await findSession(sessionId) : null;
  if (!found || isExpired(found.record) || found.record.inviteToken !== token || found.record.status === "ended") {
    return notFound();
  }
  if (found.record.status === "joined") return alreadyJoined();
  return found;
}

async function openSession(request: HttpRequest): Promise<(Found & { role: Role }) | HttpResponseInit> {
  const sessionId = request.params.sessionId;
  if (!isId(sessionId)) return notFound();
  const found = await findSession(sessionId);
  if (!found || isExpired(found.record)) return notFound();
  const key = request.headers.get("x-session-key");
  const role = key ? roleFor(found.record, key) : null;
  if (!role) return fail(401, "unauthorized", "Missing or wrong key.");
  return { ...found, role };
}

async function readPerson(request: HttpRequest): Promise<Person | null> {
  let body: unknown;
  try {
    body = await request.json();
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

function isId(value: string | undefined): value is string {
  return value !== undefined && /^[A-Za-z0-9_-]{22}$/.test(value);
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

function respond<T>(status: number, body: T): HttpResponseInit {
  return { status, jsonBody: body };
}

function fail(status: number, code: ErrorCode, message: string): HttpResponseInit {
  return respond<ErrorResponse>(status, { error: { code, message } });
}

function invalidInput(): HttpResponseInit {
  return fail(400, "invalid_input", `Name must be 1 to ${MAX_NAME_LENGTH} characters, and lang one of: ${LANGS.join(", ")}.`);
}

function notFound(): HttpResponseInit {
  return fail(404, "not_found", "This session or invite doesn't exist or has expired.");
}

function alreadyJoined(): HttpResponseInit {
  return fail(409, "already_joined", "Someone has already joined this conversation.");
}
