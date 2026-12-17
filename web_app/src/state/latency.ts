import type { EngineEvent } from "../engine/types";

export interface LoggedEvent {
  at: number;
  event: EngineEvent;
}
