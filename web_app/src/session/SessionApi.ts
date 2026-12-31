import type {
  CreateSessionResponse,
  InviteResponse,
  JoinResponse,
  Person,
  SessionResponse,
} from "../../../session_function/src/contract";

export type { Person, SessionResponse };

export interface SessionApi {
  createSession(me: Person): Promise<CreateSessionResponse>;
  getInvite(token: string): Promise<InviteResponse>;
  joinSession(token: string, me: Person): Promise<JoinResponse>;
  getSession(sessionId: string, key: string): Promise<SessionResponse>;
  endSession(sessionId: string, key: string): Promise<void>;
}

export class SessionApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Session API request failed with status ${status}`);
    this.name = "SessionApiError";
    this.status = status;
  }
}

export function createSessionApi(): SessionApi {
  return {
    createSession: (me) => send("POST", "sessions", { body: me }),
    getInvite: (token) => send("GET", `invites/${encodeURIComponent(token)}`),
    joinSession: (token, me) => send("POST", `invites/${encodeURIComponent(token)}/join`, { body: me }),
    getSession: (sessionId, key) => send("GET", `sessions/${encodeURIComponent(sessionId)}`, { key }),
    endSession: (sessionId, key) => send("DELETE", `sessions/${encodeURIComponent(sessionId)}`, { key }),
  };
}

async function send<T>(method: string, path: string, { body, key }: { body?: unknown; key?: string } = {}): Promise<T> {
  const headers = new Headers();
  if (body !== undefined) headers.set("content-type", "application/json");
  if (key) headers.set("x-session-key", key);
  const response = await fetch(`/api/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) throw new SessionApiError(response.status);
  return (response.status === 204 ? undefined : await response.json()) as T;
}
