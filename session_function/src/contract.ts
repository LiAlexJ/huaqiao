export type Lang = "en" | "zh" | "de" | "hi";
export const LANGS: readonly Lang[] = ["en", "zh", "de", "hi"];

export const MAX_NAME_LENGTH = 40;

export const SESSION_LIFETIME_MS = 2 * 60 * 60 * 1000;

export interface Person {
  name: string;
  lang: Lang;
}

export type CreateSessionRequest = Person;

export interface CreateSessionResponse {
  sessionId: string;
  inviteToken: string;
  key: string;
  expiresAt: string;
}

export interface InviteResponse {
  host: Person;
  expiresAt: string;
}

export type JoinRequest = Person;

export interface JoinResponse {
  sessionId: string;
  key: string;
  host: Person;
  expiresAt: string;
}

export type SessionStatus = "waiting" | "joined" | "ended";

export interface SessionResponse {
  sessionId: string;
  status: SessionStatus;
  role: "host" | "guest";
  host: Person;
  guest: Person | null;
  inviteToken?: string;
  expiresAt: string;
}

export type ErrorCode = "invalid_input" | "unauthorized" | "not_found" | "already_joined";

export interface ErrorResponse {
  error: { code: ErrorCode; message: string };
}
