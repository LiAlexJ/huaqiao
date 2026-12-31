import { ProxyEngine } from "../engine/ProxyEngine";
import type { ConversationOptions, EngineEvent, Lang, TranslatorEngine } from "../engine/types";
import { paths } from "../lang";
import type { LoggedEvent } from "../state/latency";
import { initialEngineState, reduceEngineEvent, type EngineState } from "../state/transcript";
import { forgetSession, loadSession, saveSession, type SavedSession } from "./savedSession";
import { createSessionApi, SessionApiError, type SessionApi, type SessionResponse } from "./SessionApi";

const MAX_LOGGED_EVENTS = 500;
const POLL_MS = 2000;

type PeerEvent = Extract<EngineEvent, { type: "peer" }>;

export interface SessionInfo extends ConversationOptions {
  joinUrl?: string;
}

export interface InviteInfo {
  token: string;
  hostName: string;
  hostLang: Lang;
}

export type SetupPhase = "idle" | "working" | "ready" | "failed";

export interface StoreSnapshot {
  readonly engine: EngineState;
  readonly session: SessionInfo | null;
  readonly invite: InviteInfo | null;
  readonly setup: SetupPhase;
  readonly started: boolean;
}

const INITIAL_SNAPSHOT: StoreSnapshot = {
  engine: initialEngineState,
  session: null,
  invite: null,
  setup: "idle",
  started: false,
};

export class SessionStore {
  private snapshot: StoreSnapshot = INITIAL_SNAPSHOT;
  private readonly listeners = new Set<() => void>();
  private readonly api: SessionApi;
  private engine: TranslatorEngine | null = null;
  private saved: SavedSession | null = null;
  private stopWatching: (() => void) | null = null;
  private unsubscribeEngine: (() => void) | null = null;
  private log: readonly LoggedEvent[] = [];
  private task: Promise<void> | null = null;
  private taskKey: string | null = null;
  private retainCount = 0;
  private disposeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.api = createSessionApi();
  }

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

  ensureEngine(): TranslatorEngine {
    if (this.engine) return this.engine;
    const engine = new ProxyEngine();
    this.engine = engine;
    try {
      this.unsubscribeEngine = engine.subscribe((event) => this.handleEvent(engine, event));
    } catch (error) {
      this.reportFailure(error);
    }
    return engine;
  }

  dispose(): void {
    const engine = this.engine;
    const saved = this.saved;
    this.engine = null;
    this.saved = null;
    this.unsubscribeEngine?.();
    this.unsubscribeEngine = null;
    this.stopWatching?.();
    this.stopWatching = null;
    this.task = null;
    this.taskKey = null;
    this.log = [];
    if (engine) void this.callAsync(() => engine.stop(), false);
    if (saved) {
      forgetSession();
      void this.callAsync(() => this.api.endSession(saved.sessionId, saved.key), false);
    }
    this.snapshot = INITIAL_SNAPSHOT;
    this.notify();
  }

  retain(): void {
    this.retainCount += 1;
    if (this.disposeTimer !== null) {
      clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
  }

  release(): void {
    this.retainCount = Math.max(0, this.retainCount - 1);
    if (this.retainCount > 0 || this.disposeTimer !== null) return;
    this.disposeTimer = setTimeout(() => {
      this.disposeTimer = null;
      if (this.retainCount === 0) this.dispose();
    }, 0);
  }

  createHostSession(input: { myName: string; myLang: Lang }): Promise<void> {
    const current = this.snapshot.session;
    if (current?.role === "host" && current.joinUrl) return Promise.resolve();
    if (this.task && this.taskKey === "host" && this.snapshot.setup !== "failed") return this.task;

    const engine = this.ensureEngine();
    this.update({ setup: "working" });
    const task = (async () => {
      try {
        const { saved, session } = await this.openHostSession(input);
        if (engine !== this.engine) return;
        this.begin(saved, session, { setup: "ready" });
        void this.callAsync(() => engine.connect(toOptions(session)));
      } catch (error) {
        if (engine !== this.engine) return;
        console.error(error);
        this.update({ setup: "failed" });
      }
    })();
    this.task = task;
    this.taskKey = "host";
    return task;
  }

  resolveInvite(token: string): Promise<void> {
    const key = `invite:${token}`;
    if (this.task && this.taskKey === key && this.snapshot.setup !== "failed") return this.task;

    const engine = this.ensureEngine();
    this.update({ setup: "working", invite: null });
    const task = (async () => {
      try {
        const found = await this.api.getInvite(token);
        if (engine !== this.engine) return;
        this.update({ invite: { token, hostName: found.host.name, hostLang: found.host.lang }, setup: "ready" });
      } catch (error) {
        if (engine !== this.engine) return;
        console.error(error);
        this.update({ setup: "failed" });
      }
    })();
    this.task = task;
    this.taskKey = key;
    return task;
  }

  async joinAndStart(input: { myName: string; myLang: Lang }): Promise<string> {
    const invite = this.snapshot.invite;
    if (!invite) throw new Error("Open an invite before joining it");
    const engine = this.ensureEngine();
    this.call(() => engine.prepareAudio());
    const joined = await this.api.joinSession(invite.token, { name: input.myName, lang: input.myLang });
    if (engine !== this.engine) {
      void this.callAsync(() => this.api.endSession(joined.sessionId, joined.key), false);
      throw new Error("The conversation closed while joining");
    }
    const session: SessionInfo = {
      sessionId: joined.sessionId,
      role: "guest",
      myLang: input.myLang,
      myName: input.myName,
    };
    this.begin({ sessionId: joined.sessionId, role: "guest", key: joined.key }, session, { started: true });
    void this.callAsync(async () => {
      await engine.connect(toOptions(session));
      if (engine !== this.engine) return;
      engine.setMicPaused(true);
      await engine.startConversation();
    });
    return joined.sessionId;
  }

  resumeFromUrl(options: ConversationOptions): boolean {
    const current = this.snapshot.session;
    if (current && current.sessionId === options.sessionId && current.role === options.role) return true;
    const saved = loadSession();
    if (!saved || saved.sessionId !== options.sessionId || saved.role !== options.role) return false;
    const engine = this.ensureEngine();
    this.begin(saved, { ...options }, { setup: "ready", started: false });
    void this.callAsync(() => engine.connect(toOptions(options)));
    return true;
  }

  startTalking(): void {
    const engine = this.engine;
    if (!engine) return;
    this.call(() => engine.prepareAudio());
    this.call(() => engine.setMicPaused(true));
    this.update({ started: true });
    void this.callAsync(() => engine.startConversation());
  }

  setMicPaused(paused: boolean): void {
    const engine = this.engine;
    if (engine) this.call(() => engine.setMicPaused(paused));
  }

  private async openHostSession(input: {
    myName: string;
    myLang: Lang;
  }): Promise<{ saved: SavedSession; session: SessionInfo }> {
    const saved = loadSession();
    if (saved?.role === "host") {
      const found = await this.api.getSession(saved.sessionId, saved.key).catch(() => null);
      if (found?.inviteToken && found.status !== "ended") {
        return { saved, session: hostSession(found.sessionId, found.inviteToken, found.host.name, found.host.lang) };
      }
    }
    const created = await this.api.createSession({ name: input.myName, lang: input.myLang });
    return {
      saved: { sessionId: created.sessionId, role: "host", key: created.key },
      session: hostSession(created.sessionId, created.inviteToken, input.myName, input.myLang),
    };
  }

  private begin(saved: SavedSession, session: SessionInfo, patch: Partial<StoreSnapshot>): void {
    this.saved = saved;
    saveSession(saved);
    this.update({ ...patch, session });
    this.watch(saved);
  }

  private watch(saved: SavedSession): void {
    this.stopWatching?.();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = "";
    const poll = async () => {
      const event = await this.checkPeer(saved);
      if (stopped) return;
      if (event) {
        const signature = JSON.stringify(event);
        if (signature !== last) {
          last = signature;
          this.emit(event);
        }
        if (event.status === "left") {
          const engine = this.engine;
          if (engine) void this.callAsync(() => engine.stop(), false);
          return;
        }
      }
      timer = setTimeout(() => void poll(), POLL_MS);
    };
    this.stopWatching = () => {
      stopped = true;
      clearTimeout(timer);
    };
    void poll();
  }

  private async checkPeer(saved: SavedSession): Promise<PeerEvent | null> {
    try {
      return peerEvent(await this.api.getSession(saved.sessionId, saved.key));
    } catch (error) {
      const gone = error instanceof SessionApiError && (error.status === 401 || error.status === 404);
      return gone ? { type: "peer", status: "left" } : null;
    }
  }

  private handleEvent(source: TranslatorEngine, event: EngineEvent): void {
    if (source === this.engine) this.emit(event);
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
    this.update({
      engine: reduceEngineEvent(this.snapshot.engine, {
        type: "status",
        state: "error",
        error: "unknown",
      }),
    });
  }

  private update(patch: Partial<StoreSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.notify();
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

function hostSession(sessionId: string, inviteToken: string, myName: string, myLang: Lang): SessionInfo {
  return {
    sessionId,
    role: "host",
    myName,
    myLang,
    joinUrl: new URL(paths.join(inviteToken), window.location.origin).href,
  };
}

function peerEvent(found: SessionResponse): PeerEvent {
  if (found.status === "ended") return { type: "peer", status: "left" };
  const peer = found.role === "host" ? found.guest : found.host;
  if (found.status === "waiting" || !peer) return { type: "peer", status: "waiting" };
  return { type: "peer", status: "joined", name: peer.name, lang: peer.lang };
}

function toOptions(session: ConversationOptions): ConversationOptions {
  return {
    sessionId: session.sessionId,
    role: session.role,
    myLang: session.myLang,
    myName: session.myName,
  };
}
