import type { ReactNode } from "react";
import { Outlet } from "react-router";
import { ConversationContext } from "./conversationContext";
import { useOwnedSessionStore } from "./useSessionStore";

export function ConversationProvider({ children }: { children?: ReactNode }) {
  const store = useOwnedSessionStore();
  return <ConversationContext value={store}>{children ?? <Outlet />}</ConversationContext>;
}
