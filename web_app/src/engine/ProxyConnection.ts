const PING_MS = 5000;
const SILENCE_MS = 12000;
const RETRY_MS = 2000;

export interface ConnectionHandlers {
  onReady: () => void;
  onLost: () => void;
  onMessage: (data: ArrayBuffer) => void;
}

export class ProxyConnection {
  private readonly url: string;
  private readonly sessionId: string;
  private readonly handlers: ConnectionHandlers;
  private socket: WebSocket | null = null;
  private ready = false;
  private closed = false;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private silenceTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(url: string, sessionId: string, handlers: ConnectionHandlers) {
    this.url = url;
    this.sessionId = sessionId;
    this.handlers = handlers;
    this.open();
  }

  send(data: ArrayBuffer | Uint8Array<ArrayBuffer>): boolean {
    if (!this.ready || !this.socket) return false;
    this.socket.send(data);
    return true;
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.retryTimer);
    this.drop();
  }

  private open(): void {
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      this.lose();
      return;
    }
    socket.binaryType = "arraybuffer";
    socket.onopen = () => socket.send(this.sessionId);
    socket.onmessage = (event) => this.receive(event.data);
    socket.onclose = () => this.lose();
    this.socket = socket;
    this.heard();
  }

  private receive(data: unknown): void {
    this.heard();
    if (this.ready) {
      if (data instanceof ArrayBuffer && data.byteLength > 0) this.handlers.onMessage(data);
      return;
    }
    if (data !== "ready") return;
    this.ready = true;
    this.pingTimer = setInterval(() => this.socket?.send(new ArrayBuffer(0)), PING_MS);
    this.handlers.onReady();
  }

  private heard(): void {
    clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(() => this.lose(), SILENCE_MS);
  }

  private lose(): void {
    const wasReady = this.ready;
    this.drop();
    if (this.closed) return;
    if (wasReady) this.handlers.onLost();
    this.retryTimer = setTimeout(() => this.open(), RETRY_MS);
  }

  private drop(): void {
    this.ready = false;
    clearInterval(this.pingTimer);
    clearTimeout(this.silenceTimer);
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.close();
  }
}
