import { createContext, useContext } from "react";
import type { SessionStore } from "./SessionStore";

export const ConversationContext = createContext<SessionStore | null>(null);

export function useConversationStore(): SessionStore {
  const store = useContext(ConversationContext);
  if (!store) throw new Error("useConversationStore must be used inside <ConversationProvider>");
  return store;
}
