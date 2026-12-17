import type { EngineEvent, Lang } from "../engine/types";

type StatusEvent = Extract<EngineEvent, { type: "status" }>;
type PeerEvent = Extract<EngineEvent, { type: "peer" }>;

export type EngineStatus = StatusEvent["state"];
export type EngineError = NonNullable<StatusEvent["error"]>;
export type PeerStatus = PeerEvent["status"];

export interface PeerState {
  status: PeerStatus | "unknown";
  name?: string;
  lang?: Lang;
}

export interface EngineState {
  status: EngineStatus | "idle";
  error: EngineError | null;
  peer: PeerState;
  playingId: string | null;
  partnerTalking: boolean;
}

export const initialEngineState: EngineState = {
  status: "idle",
  error: null,
  peer: { status: "unknown" },
  playingId: null,
  partnerTalking: false,
};

export function reduceEngineEvent(state: EngineState, event: EngineEvent): EngineState {
  if (typeof event !== "object" || event === null) return state;

  switch (event.type) {
    case "status": {
      if (event.state === "error") {
        return { ...state, status: "error", error: event.error ?? "unknown" };
      }
      if (event.state === "stopped") {
        return {
          ...state,
          status: "stopped",
          error: null,
          playingId: null,
          partnerTalking: false,
        };
      }
      return { ...state, status: event.state, error: null };
    }

    case "peer":
      return {
        ...state,
        peer: {
          status: event.status,
          name: event.name ?? state.peer.name,
          lang: event.lang ?? state.peer.lang,
        },
      };

    case "playing": {
      if (!isId(event.id)) return state;
      if (event.state === "start") return { ...state, playingId: event.id };
      return state.playingId === event.id ? { ...state, playingId: null } : state;
    }

    case "floor":
      return { ...state, partnerTalking: event.partnerTalking === true };

    default:
      return state;
  }
}

function isId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0;
}
