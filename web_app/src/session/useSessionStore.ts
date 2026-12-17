import { useEffect, useState, useSyncExternalStore } from "react";
import { SessionStore, type StoreSnapshot } from "./SessionStore";

export function useOwnedSessionStore(): SessionStore {
  const [store] = useState(() => new SessionStore());

  useEffect(() => {
    store.retain();
    return () => store.release();
  }, [store]);

  return store;
}

export function useStoreSnapshot(store: SessionStore): StoreSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
