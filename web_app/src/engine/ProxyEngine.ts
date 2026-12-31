import { speechTag } from "../lang";
import { getAudioContext, unlockAudio } from "./audio";
import { Capture } from "./Capture";
import { helloMessage, rememberSeq } from "./hello";
import { AUDIO, AUDIO_HEADER, FLOOR, FLOOR_DENIED, FLOOR_FREE } from "./messages";
import { Player } from "./Player";
import { ProxyConnection } from "./ProxyConnection";
import type { ConversationOptions, EngineEvent, TranslatorEngine } from "./types";

const PROXY_URL = import.meta.env.VITE_PROXY_URL ?? "wss://d3j9dgokufnj9w.cloudfront.net/connect";

export class ProxyEngine implements TranslatorEngine {
  private readonly listeners = new Set<(event: EngineEvent) => void>();
  private connection: ProxyConnection | null = null;
  private capture: Capture | null = null;
  private player: Player | null = null;
  private audioStarted = false;
  private ready = false;
  private micPaused = true;
  private micError: "mic-denied" | "mic-lost" | null = null;
  private playingId: string | null = null;
  private partnerTalking = false;
  private played = 0;
  private sessionId = "";

  async connect(options: ConversationOptions): Promise<void> {
    this.connection?.close();
    this.ready = false;
    this.emit({ type: "status", state: "connecting" });
    this.sessionId = options.sessionId;
    this.connection = new ProxyConnection(PROXY_URL, options.sessionId, {
      onReady: () => {
        this.ready = true;
        this.connection?.send(helloMessage(options.sessionId, speechTag(options.myLang)));
        this.emitMicState();
      },
      onLost: () => {
        this.ready = false;
        this.setPartnerTalking(false);
        this.emit({ type: "status", state: "error", error: "network" });
      },
      onMessage: (data) => this.receive(data),
    });
  }

  prepareAudio(): void {
    unlockAudio();
  }

  async startConversation(): Promise<void> {
    const context = getAudioContext();
    if (!this.connection || !context) return;
    if (this.audioStarted) {
      this.micError = null;
      if (this.ready) this.emitMicState();
      return;
    }
    this.audioStarted = true;
    const [player, capture] = await Promise.allSettled([
      Player.start(context, (playing) => this.setPlaying(playing)),
      Capture.start(
        context,
        (data) => this.connection?.send(data),
        (error) => this.micFailed(error),
      ),
    ]);
    if (!this.audioStarted) {
      if (player.status === "fulfilled") player.value.stop();
      if (capture.status === "fulfilled") capture.value.stop();
      return;
    }
    if (player.status === "fulfilled") this.player = player.value;
    if (capture.status === "fulfilled") {
      this.capture = capture.value;
      this.updateTalking();
    } else {
      this.micFailed(capture.reason);
    }
  }

  async stop(): Promise<void> {
    this.audioStarted = false;
    this.capture?.stop();
    this.capture = null;
    this.player?.stop();
    this.player = null;
    this.playingId = null;
    this.partnerTalking = false;
    this.connection?.close();
    this.connection = null;
    this.ready = false;
    this.emit({ type: "status", state: "stopped" });
  }

  setMicPaused(paused: boolean): void {
    this.micPaused = paused;
    this.updateTalking();
    if (this.ready) this.emitMicState();
  }

  subscribe(listener: (event: EngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private receive(data: ArrayBuffer): void {
    const bytes = new Uint8Array(data);
    if (bytes[0] === AUDIO && bytes.length >= AUDIO_HEADER) {
      rememberSeq(this.sessionId, new DataView(data).getUint32(1));
    }
    if (bytes[0] !== FLOOR) {
      this.player?.play(data);
      return;
    }
    if (bytes[1] === FLOOR_DENIED) navigator.vibrate?.(80);
    this.setPartnerTalking(bytes[1] !== FLOOR_FREE);
  }

  private setPartnerTalking(partnerTalking: boolean): void {
    this.partnerTalking = partnerTalking;
    this.emit({ type: "floor", partnerTalking });
    this.updateTalking();
  }

  private setPlaying(playing: boolean): void {
    if (playing) {
      this.playingId = `heard-${++this.played}`;
      this.emit({ type: "playing", id: this.playingId, state: "start", at: performance.now() });
    } else if (this.playingId) {
      this.emit({ type: "playing", id: this.playingId, state: "end", at: performance.now() });
      this.playingId = null;
    }
    this.updateTalking();
  }

  private updateTalking(): void {
    this.capture?.talk(!this.micPaused && this.ready && !this.playingId && !this.partnerTalking);
  }

  private micFailed(error: unknown): void {
    const denied = error instanceof DOMException && error.name === "NotAllowedError";
    this.micError = denied ? "mic-denied" : "mic-lost";
    this.emitMicState();
  }

  private emitMicState(): void {
    if (this.micError) this.emit({ type: "status", state: "error", error: this.micError });
    else this.emit({ type: "status", state: this.micPaused ? "paused" : "listening" });
  }

  private emit(event: EngineEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }
}
