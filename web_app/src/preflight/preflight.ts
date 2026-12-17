import { useSyncExternalStore } from "react";
import { closeMic, getAudioContext, openMic, playTestSound, unlockAudio } from "../engine/audio";

export type MicCheckState =
  | "idle"
  | "listening"
  | "passed"
  | "silent"
  | "missing"
  | "denied"
  | "insecure"
  | "unsupported";

export type SoundCheckState = "idle" | "playing" | "asking" | "passed" | "unavailable";

export interface PreflightState {
  readonly mic: MicCheckState;
  readonly sound: SoundCheckState;
}

export const MIC_CHECK = {
  tickMs: 50,
  threshold: 0.02,
  heardMs: 250,
  timeoutMs: 10_000,
} as const;

const INITIAL: PreflightState = { mic: "idle", sound: "idle" };
const listeners = new Set<() => void>();
const levelListeners = new Set<() => void>();
let state: PreflightState = INITIAL;
let level = 0;
let initialized = false;
let stopActiveCheck: (() => void) | null = null;

export function getPreflight(): PreflightState {
  return state;
}

export function isPreflightReady(current: PreflightState = state): boolean {
  return current.mic === "passed" && current.sound === "passed";
}

export function getMicLevel(): number {
  return level;
}

export function usePreflight(): PreflightState {
  return useSyncExternalStore(subscribe, getPreflight, getPreflight);
}

export function useMicLevel(): number {
  return useSyncExternalStore(subscribeLevel, getMicLevel, getMicLevel);
}

export async function checkMic(): Promise<void> {
  if (state.mic === "listening") return;
  const blocked = blockedReason();
  if (blocked) {
    set({ mic: blocked });
    return;
  }
  const opening = openMic();
  unlockAudio();
  set({ mic: "listening" });

  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    stopActiveCheck = null;
    set({ mic: "idle" });
  };
  stopActiveCheck = cancel;

  let stream: MediaStream;
  try {
    stream = await opening;
  } catch (error) {
    if (cancelled) return;
    stopActiveCheck = null;
    set({ mic: micFailure(error) });
    return;
  }
  if (cancelled) {
    closeMic(stream);
    return;
  }
  stopActiveCheck = null;
  const context = getAudioContext();
  if (!context) {
    closeMic(stream);
    set({ mic: "passed" });
    return;
  }
  listenForSound(stream, context);
}

export function cancelMicCheck(): void {
  stopActiveCheck?.();
}

export function testSound(play: () => Promise<boolean> = playTestSound): void {
  if (state.sound === "playing") return;
  unlockAudio();
  set({ sound: "playing" });
  play().then(
    (played) => set({ sound: played ? "asking" : "unavailable" }),
    () => set({ sound: "unavailable" }),
  );
}

export function confirmSound(): void {
  if (state.sound === "asking") set({ sound: "passed" });
}

function listenForSound(stream: MediaStream, context: AudioContext): void {
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let heardMs = 0;
  let elapsedMs = 0;

  const finish = (result: MicCheckState) => {
    clearInterval(timer);
    stopActiveCheck = null;
    try {
      source.disconnect();
    } catch {}
    closeMic(stream);
    setLevel(0);
    set({ mic: result });
  };

  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const rms = rootMeanSquare(samples);
    setLevel(Math.min(1, rms * 8));
    if (rms >= MIC_CHECK.threshold) heardMs += MIC_CHECK.tickMs;
    elapsedMs += MIC_CHECK.tickMs;
    if (heardMs >= MIC_CHECK.heardMs) finish("passed");
    else if (elapsedMs >= MIC_CHECK.timeoutMs) finish("silent");
  }, MIC_CHECK.tickMs);

  stopActiveCheck = () => finish("idle");
}

function rootMeanSquare(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return samples.length === 0 ? 0 : Math.sqrt(sum / samples.length);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  initialize();
  return () => {
    listeners.delete(listener);
  };
}

function subscribeLevel(listener: () => void): () => void {
  levelListeners.add(listener);
  return () => {
    levelListeners.delete(listener);
  };
}

function initialize(): void {
  if (initialized) return;
  initialized = true;
  const blocked = blockedReason();
  if (blocked) {
    set({ mic: blocked });
    return;
  }
  const permissions = navigator.permissions as Permissions | undefined;
  if (!permissions || typeof permissions.query !== "function") return;
  try {
    permissions.query({ name: "microphone" as PermissionName }).then((status) => {
      const sync = () => {
        if (status.state === "denied") {
          if (state.mic !== "listening") set({ mic: "denied" });
        } else if (state.mic === "denied") {
          set({ mic: "idle" });
        }
      };
      sync();
      status.addEventListener("change", sync);
    }, () => {});
  } catch {}
}

function blockedReason(): MicCheckState | null {
  if (typeof window === "undefined") return "unsupported";
  if (window.isSecureContext === false) return "insecure";
  return typeof navigator.mediaDevices?.getUserMedia === "function" ? null : "unsupported";
}

function micFailure(error: unknown): MicCheckState {
  const name = typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return "denied";
  }
  return "missing";
}

function set(patch: Partial<PreflightState>): void {
  state = { ...state, ...patch };
  notify();
}

function notify(): void {
  for (const listener of [...listeners]) listener();
}

function setLevel(value: number): void {
  if (value === level) return;
  level = value;
  for (const listener of [...levelListeners]) listener();
}
