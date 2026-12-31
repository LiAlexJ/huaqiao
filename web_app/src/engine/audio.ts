type AudioContextCtor = typeof AudioContext;

let context: AudioContext | null = null;
let openMics = 0;
const worklets = new Map<string, Promise<void>>();

function audioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext
  );
}

export function getAudioContext(): AudioContext | null {
  if (context) return context;
  const Ctor = audioContextCtor();
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

export function loadWorklet(ctx: AudioContext, url: string): Promise<void> {
  let loading = worklets.get(url);
  if (!loading) {
    loading = ctx.audioWorklet.addModule(url);
    worklets.set(url, loading);
  }
  return loading;
}

export async function openMic(audio: MediaTrackConstraints | boolean = true): Promise<MediaStream> {
  openMics++;
  setAudioSessionType("play-and-record");
  try {
    return await navigator.mediaDevices.getUserMedia({ audio });
  } catch (error) {
    releaseMic();
    throw error;
  }
}

export function closeMic(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
  releaseMic();
}

function releaseMic(): void {
  openMics--;
  if (openMics === 0) setAudioSessionType("playback");
}

function setAudioSessionType(type: "playback" | "play-and-record"): void {
  const audioSession = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (!audioSession) return;
  try {
    audioSession.type = type;
  } catch {}
}

export function unlockAudio(): void {
  if (openMics === 0) setAudioSessionType("playback");

  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
  try {
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 1, 22050);
    source.connect(ctx.destination);
    source.start(0);
  } catch {}
}

export async function resumeAudio(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) throw new Error("This browser has no Web Audio");
  if (ctx.state !== "running") await ctx.resume();
}

export async function playTestSound(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    await resumeAudio();
  } catch {
    return false;
  }
  const start = ctx.currentTime + 0.02;
  for (const [index, frequency] of [660, 880].entries()) {
    const at = start + index * 0.18;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.18);
  }
  await new Promise((resolve) => setTimeout(resolve, 450));
  return true;
}
