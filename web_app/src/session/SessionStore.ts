import { ProxyEngine } from "../engine/ProxyEngine";
import type { ConversationOptions, EngineEvent, TranslatorEngine } from "../engine/types";
import { otherLang } from "../lang";
import type { LoggedEvent } from "../state/latency";
import { initialEngineState, reduceEngineEvent, type EngineState } from "../state/transcript";
import { forgetJoinToken, joinUrl } from "../url";
import { forgetSession, loadSession, saveSession, type SavedSession } from "./savedSession";
import { createSessionApi, SessionApiError, type Person, type SessionResponse } from "./SessionApi";

const MAX_LOGGED_EVENTS = 500;
const POLL_MS = 2000;

type PeerEvent = Extract<EngineEvent, { type: "peer" }>;

export interface SessionInfo extends ConversationOptions {
  joinUrl?: string;
}

export interface Invite extends Person {
  token: string;
}

export interface StoreSnapshot {
  readonly opening: boolean;
  readonly failed: "open" | "host" | "join" | null;
  readonly invite: Invite | null;
  readonly session: SessionInfo | null;
  readonly started: boolean;
  readonly engine: EngineState;
}

const INITIAL_SNAPSHOT: StoreSnapshot = {
  opening: false,
  failed: null,
  invite: null,
  session: null,
  started: false,
  engine: initialEngineState,
};

export class SessionStore {
  private snapshot: StoreSnapshot = INITIAL_SNAPSHOT;
  private readonly listeners = new Set<() => void>();
  private readonly api = createSessionApi();
  private engine: TranslatorEngine | null = null;
  private saved: SavedSession | null = null;
  private hosting: Person | null = null;
  private joining = false;
  private stopWatching: (() => void) | null = null;
  private log: readonly LoggedEvent[] = [];

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): StoreSnapshot => this.snapshot;

  getEventLog(): readonly LoggedEvent[] {
    return this.log;
  }

  async open(token: string | null): Promise<void> {
    const saved = token ? null : loadSession();
    if (!token && !saved) return;
    this.update({ opening: true, failed: null });
    try {
      if (token) {
        const { host } = await this.api.getInvite(token);
        this.update({ invite: { token, ...host } });
      } else if (saved) {
        await this.resume(saved);
      }
    } catch (error) {
      console.error(error);
      this.update({ failed: "open" });
    }
    this.update({ opening: false });
  }

  async host(me: Person): Promise<void> {
    const peer = this.snapshot.engine.peer.status;
    if (peer === "joined" || peer === "left") return;
    if (this.hosting?.name === me.name && this.hosting.lang === me.lang) return;
    this.leave();
    this.hosting = me;
    this.update({ failed: null });
    try {
      const { sessionId, key, inviteToken } = await this.api.createSession(me);
      if (this.hosting !== me) {
        void this.callAsync(() => this.api.endSession(sessionId, key), false);
        return;
      }
      this.begin(
        { sessionId, key, started: false },
        { sessionId, role: "host", myName: me.name, myLang: me.lang, joinUrl: joinUrl(inviteToken) },
        { type: "peer", status: "waiting" },
      );
    } catch (error) {
      if (this.hosting !== me) return;
      console.error(error);
      this.hosting = null;
      this.update({ failed: "host" });
    }
  }

  async join(name: string): Promise<void> {
    const { invite, session } = this.snapshot;
    if (!invite || session || this.joining) return;
    const me: Person = { name, lang: otherLang(invite.lang) };
    this.joining = true;
    this.update({ failed: null });
    try {
      const { sessionId, key, host } = await this.api.joinSession(invite.token, me);
      forgetJoinToken();
      this.begin(
        { sessionId, key, started: false },
        { sessionId, role: "guest", myName: me.name, myLang: me.lang },
        { type: "peer", status: "joined", name: host.name },
      );
    } catch (error) {
      console.error(error);
      this.update({ failed: isRefused(error) ? "open" : "join" });
    }
    this.joining = false;
  }

  start(): void {
    const { session } = this.snapshot;
    if (!session) return;
    const engine = this.engine ?? this.connect(session);
    this.call(() => engine.prepareAudio());
    this.call(() => engine.setMicPaused(true));
    void this.callAsync(() => engine.startConversation());
  }

  setMicPaused(paused: boolean): void {
    const engine = this.engine;
    if (engine) this.call(() => engine.setMicPaused(paused));
  }

  end(): void {
    this.update({ invite: null, failed: null });
    this.leave();
  }

  private async resume(saved: SavedSession): Promise<void> {
    const found = await this.find(saved);
    if (!found || found.status === "ended") {
      forgetSession();
      return;
    }
    const { sessionId, role, inviteToken } = found;
    const me = role === "guest" && found.guest ? found.guest : found.host;
    if (role === "host") this.hosting = me;
    this.begin(
      saved,
      { sessionId, role, myName: me.name, myLang: me.lang, joinUrl: inviteToken && joinUrl(inviteToken) },
      peerEvent(found),
    );
    if (saved.started) this.start();
  }

  private begin(saved: SavedSession, session: SessionInfo, peer: PeerEvent): void {
    this.saved = saved;
    saveSession(saved);
    this.update({ session });
    this.emit(peer);
    this.watch(saved);
  }

  private connect(session: SessionInfo): TranslatorEngine {
    const engine = new ProxyEngine();
    this.engine = engine;
    engine.subscribe((event) => {
      if (engine === this.engine) this.emit(event);
    });
    if (this.saved) saveSession({ ...this.saved, started: true });
    this.update({ started: true });
    void this.callAsync(() => engine.connect(session));
    return engine;
  }

  private leave(): void {
    const { engine, saved } = this;
    this.engine = null;
    this.saved = null;
    this.hosting = null;
    this.stopWatching?.();
    this.stopWatching = null;
    this.log = [];
    forgetSession();
    if (engine) void this.callAsync(() => engine.stop(), false);
    if (saved) void this.callAsync(() => this.api.endSession(saved.sessionId, saved.key), false);
    this.update({ session: null, started: false, engine: initialEngineState });
  }

  private watch(saved: SavedSession): void {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      timer = setTimeout(() => void poll(), POLL_MS);
    };
    const poll = async () => {
      const event = await this.checkPeer(saved);
      if (stopped) return;
      const known = this.snapshot.engine.peer.status;
      if (event?.status === "left") {
        this.saved = null;
        if (known === "waiting") {
          this.end();
          return;
        }
        this.emit(event);
        const engine = this.engine;
        if (engine) void this.callAsync(() => engine.stop(), false);
        return;
      }
      if (event && event.status !== known) this.emit(event);
      wait();
    };
    this.stopWatching = () => {
      stopped = true;
      clearTimeout(timer);
    };
    wait();
  }

  private async checkPeer(saved: SavedSession): Promise<PeerEvent | null> {
    try {
      const found = await this.find(saved);
      return found ? peerEvent(found) : { type: "peer", status: "left" };
    } catch {
      return null;
    }
  }

  private async find({ sessionId, key }: SavedSession): Promise<SessionResponse | null> {
    try {
      return await this.api.getSession(sessionId, key);
    } catch (error) {
      if (isRefused(error)) return null;
      throw error;
    }
  }

  private emit(event: EngineEvent): void {
    this.log = [...this.log.slice(-(MAX_LOGGED_EVENTS - 1)), { at: performance.now(), event }];
    this.update({ engine: reduceEngineEvent(this.snapshot.engine, event) });
  }

  private call(fn: () => void): void {
    try {
      fn();
    } catch (error) {
      this.reportFailure(error);
    }
  }

  private async callAsync(fn: () => Promise<void>, report = true): Promise<void> {
    try {
      await fn();
    } catch (error) {
      if (report) this.reportFailure(error);
      else console.error(error);
    }
  }

  private reportFailure(error: unknown): void {
    console.error(error);
    this.emit({ type: "status", state: "error", error: "unknown" });
  }

  private update(patch: Partial<StoreSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of [...this.listeners]) listener();
  }
}

function peerEvent(found: SessionResponse): PeerEvent {
  if (found.status === "ended") return { type: "peer", status: "left" };
  const peer = found.role === "host" ? found.guest : found.host;
  if (found.status === "waiting" || !peer) return { type: "peer", status: "waiting" };
  return { type: "peer", status: "joined", name: peer.name };
}

function isRefused(error: unknown): boolean {
  return error instanceof SessionApiError && [401, 404, 409].includes(error.status);
}
