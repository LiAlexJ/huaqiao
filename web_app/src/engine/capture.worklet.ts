import { AUDIO, AUDIO_HEADER } from "./messages";

declare const sampleRate: number;
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

const TARGET_RATE = 16000;
const CHUNK_SAMPLES = 640;
const CHUNK_BYTES = AUDIO_HEADER + CHUNK_SAMPLES * 2;

class CaptureProcessor extends AudioWorkletProcessor {
  private readonly step = sampleRate / TARGET_RATE;
  private readonly spare: ArrayBuffer[] = [];
  private talking = false;
  private sum = 0;
  private filled = 0;
  private view = this.freshView();
  private offset = AUDIO_HEADER;
  private seq = 1;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<boolean | ArrayBuffer>) => {
      if (typeof event.data === "boolean") this.setTalking(event.data);
      else this.spare.push(event.data);
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const input = inputs[0]?.[0];
    if (!this.talking || !input) return true;
    for (let i = 0; i < input.length; i++) {
      const sample = input[i]!;
      let left = 1;
      while (left > 0) {
        const take = Math.min(left, this.step - this.filled);
        this.sum += sample * take;
        this.filled += take;
        left -= take;
        if (this.filled >= this.step - 1e-9) this.emit(this.sum / this.step);
      }
    }
    return true;
  }

  private emit(value: number): void {
    this.sum = 0;
    this.filled = 0;
    this.view.setInt16(this.offset, Math.max(-1, Math.min(1, value)) * 32767, true);
    this.offset += 2;
    if (this.offset === CHUNK_BYTES) this.flush();
  }

  private flush(): void {
    this.view.setUint32(1, this.seq++);
    const data = this.view.buffer as ArrayBuffer;
    this.port.postMessage({ data, length: this.offset }, [data]);
    this.view = this.freshView();
    this.offset = AUDIO_HEADER;
  }

  private freshView(): DataView {
    const view = new DataView(this.spare.pop() ?? new ArrayBuffer(CHUNK_BYTES));
    view.setUint8(0, AUDIO);
    return view;
  }

  private setTalking(talking: boolean): void {
    if (talking === this.talking) return;
    this.talking = talking;
    if (talking) return;
    if (this.offset > AUDIO_HEADER) this.flush();
    this.sum = 0;
    this.filled = 0;
    this.port.postMessage(null);
  }
}

registerProcessor("capture", CaptureProcessor);
