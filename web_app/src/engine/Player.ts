import { loadWorklet } from "./audio";
import workletUrl from "./player.worklet.ts?worker&url";

export class Player {
  private readonly node: AudioWorkletNode;

  static async start(context: AudioContext, onPlaying: (playing: boolean) => void): Promise<Player> {
    await loadWorklet(context, workletUrl);
    return new Player(context, onPlaying);
  }

  private constructor(context: AudioContext, onPlaying: (playing: boolean) => void) {
    this.node = new AudioWorkletNode(context, "player", { numberOfInputs: 0, outputChannelCount: [1] });
    this.node.port.onmessage = (event: MessageEvent<boolean>) => onPlaying(event.data);
    this.node.connect(context.destination);
  }

  play(data: ArrayBuffer): void {
    this.node.port.postMessage(data, [data]);
  }

  stop(): void {
    this.node.port.onmessage = null;
    this.node.disconnect();
  }
}
