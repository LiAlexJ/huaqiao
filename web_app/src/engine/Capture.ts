import { closeMic, loadWorklet, openMic } from "./audio";
import workletUrl from "./capture.worklet.ts?worker&url";
import { TALK_END, TALK_START } from "./messages";

const MIC = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const TALK_START_MESSAGE = new Uint8Array([TALK_START]);
const TALK_END_MESSAGE = new Uint8Array([TALK_END]);

type Send = (data: Uint8Array<ArrayBuffer>) => void;
type OnError = (error: unknown) => void;
type Chunk = { data: ArrayBuffer; length: number } | null;

export class Capture {
  private readonly context: AudioContext;
  private readonly node: AudioWorkletNode;
  private readonly send: Send;
  private readonly onError: OnError;
  private talking = false;
  private mic: Promise<MediaStream> | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  static async start(context: AudioContext, send: Send, onError: OnError): Promise<Capture> {
    await loadWorklet(context, workletUrl);
    return new Capture(context, send, onError);
  }

  private constructor(context: AudioContext, send: Send, onError: OnError) {
    this.context = context;
    this.send = send;
    this.onError = onError;
    this.node = new AudioWorkletNode(context, "capture");
    this.node.port.onmessage = (event: MessageEvent<Chunk>) => this.receive(event.data);
    this.node.connect(context.destination);
  }

  talk(talking: boolean): void {
    if (talking === this.talking) return;
    this.talking = talking;
    if (talking) {
      this.send(TALK_START_MESSAGE);
      this.startMic();
    } else {
      this.stopMic();
    }
    this.node.port.postMessage(talking);
  }

  stop(): void {
    this.talk(false);
    this.node.port.onmessage = null;
    this.node.disconnect();
  }

  private startMic(): void {
    const mic = openMic(MIC);
    this.mic = mic;
    mic.then(
      (stream) => {
        if (this.mic !== mic) return;
        this.source = this.context.createMediaStreamSource(stream);
        this.source.connect(this.node);
      },
      (error) => {
        if (this.mic !== mic) return;
        this.mic = null;
        this.onError(error);
      },
    );
  }

  private stopMic(): void {
    const mic = this.mic;
    if (!mic) return;
    this.mic = null;
    this.source?.disconnect();
    this.source = null;
    mic.then(closeMic, () => {});
  }

  private receive(chunk: Chunk): void {
    if (chunk === null) {
      this.send(TALK_END_MESSAGE);
      return;
    }
    this.send(new Uint8Array(chunk.data, 0, chunk.length));
    this.node.port.postMessage(chunk.data, [chunk.data]);
  }
}
