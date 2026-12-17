import { AUDIO, AUDIO_HEADER, TALK_END } from "./messages";

declare const sampleRate: number;
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

const SOURCE_RATE = 12000;
const START_SAMPLES = SOURCE_RATE * 0.08;
const GIVE_UP_FRAMES = sampleRate;
const END = null;

class PlayerProcessor extends AudioWorkletProcessor {
  private readonly step = SOURCE_RATE / sampleRate;
  private readonly queue: (DataView | typeof END)[] = [];
  private chunk: DataView | null = null;
  private offset = 0;
  private queued = 0;
  private ends = 0;
  private active = false;
  private buffering = true;
  private starved = 0;
  private position = 0;
  private previous = 0;
  private current = 0;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<ArrayBuffer>) => this.receive(event.data);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0]?.[0];
    if (!out) return true;
    if (this.buffering) {
      if (this.queued < START_SAMPLES && this.ends === 0) {
        out.fill(0);
        if (this.active) this.wait(out, 0);
        return true;
      }
      this.buffering = false;
      if (!this.active) {
        this.active = true;
        this.port.postMessage(true);
      }
    }
    for (let i = 0; i < out.length; i++) {
      this.position += this.step;
      while (this.position >= 1) {
        const next = this.take();
        if (next === undefined) {
          out.fill(0, i);
          this.position = 0;
          this.buffering = true;
          this.wait(out, i);
          return true;
        }
        if (next === END) {
          this.finish(out, i);
          return true;
        }
        this.previous = this.current;
        this.current = next;
        this.position -= 1;
      }
      out[i] = this.previous + (this.current - this.previous) * this.position;
    }
    this.starved = 0;
    return true;
  }

  private receive(data: ArrayBuffer): void {
    const view = new DataView(data);
    const type = view.getUint8(0);
    if (type === AUDIO && data.byteLength > AUDIO_HEADER) {
      this.queue.push(view);
      this.queued += (data.byteLength - AUDIO_HEADER) >> 1;
    } else if (type === TALK_END && (this.active || this.queued > 0)) {
      this.queue.push(END);
      this.ends++;
    }
  }

  private take(): number | null | undefined {
    while (!this.chunk || this.offset >= this.chunk.byteLength - 1) {
      if (this.queue.length === 0) return undefined;
      const next = this.queue.shift()!;
      if (next === END) {
        this.chunk = null;
        this.ends--;
        return END;
      }
      this.chunk = next;
      this.offset = AUDIO_HEADER;
    }
    const sample = this.chunk.getInt16(this.offset, true) / 32768;
    this.offset += 2;
    this.queued--;
    return sample;
  }

  private wait(out: Float32Array, from: number): void {
    this.starved += out.length - from;
    if (this.starved >= GIVE_UP_FRAMES) this.finish(out, from);
  }

  private finish(out: Float32Array, from: number): void {
    out.fill(0, from);
    this.position = 0;
    this.previous = 0;
    this.current = 0;
    this.starved = 0;
    this.buffering = true;
    if (!this.active) return;
    this.active = false;
    this.port.postMessage(false);
  }
}

registerProcessor("player", PlayerProcessor);
