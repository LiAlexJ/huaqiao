export type Lang = "en" | "zh" | "de" | "hi";

export type EngineEvent =
  | { type: "status"; state: "connecting" | "listening" | "paused" | "stopped" | "error";
      error?: "mic-denied" | "mic-lost" | "network" | "unknown" }
  | { type: "peer"; status: "waiting" | "joined" | "reconnecting" | "left"; name?: string; lang?: Lang }
  | { type: "playing"; id: string; state: "start" | "end"; at: number }
  | { type: "floor"; partnerTalking: boolean };

export interface ConversationOptions {
  sessionId: string; role: "host" | "guest"; myLang: Lang; myName: string;
}

export interface TranslatorEngine {
  connect(options: ConversationOptions): Promise<void>;
  prepareAudio(): void;
  startConversation(): Promise<void>;
  stop(): Promise<void>;
  setMicPaused(paused: boolean): void;
  subscribe(listener: (event: EngineEvent) => void): () => void;
}
