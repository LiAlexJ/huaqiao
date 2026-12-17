import { useSyncExternalStore } from "react";
import type { Lang } from "../engine/types";
import { AVAILABLE_LANGS, DEFAULT_LANG } from "../lang";

export interface Settings {
  name: string;
  lang: Lang;
}

export const DEFAULT_SETTINGS: Settings = { name: "", lang: DEFAULT_LANG };
export const MAX_NAME_LENGTH = 40;

const STORAGE_KEY = "rtt.settings.v1";
const listeners = new Set<() => void>();

let memoryCopy: string | null = null;
let storageWorks = true;
let lastRaw: string | null | undefined;
let lastValue: Settings = DEFAULT_SETTINGS;

function readRaw(): string | null {
  if (!storageWorks) return memoryCopy;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    storageWorks = false;
    return memoryCopy;
  }
}

function sanitize(data: Partial<Record<keyof Settings, unknown>>): Settings {
  return {
    name: typeof data.name === "string" ? data.name.slice(0, MAX_NAME_LENGTH) : DEFAULT_SETTINGS.name,
    lang: AVAILABLE_LANGS.find((lang) => lang === data.lang) ?? DEFAULT_SETTINGS.lang,
  };
}

function parse(raw: string | null): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const data: unknown = JSON.parse(raw);
    return typeof data === "object" && data !== null ? sanitize(data) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function getSettings(): Settings {
  const raw = readRaw();
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastValue = parse(raw);
  }
  return lastValue;
}

export function updateSettings(patch: Partial<Settings>): void {
  const raw = JSON.stringify(sanitize({ ...getSettings(), ...patch }));
  memoryCopy = raw;
  if (storageWorks) {
    try {
      window.localStorage.setItem(STORAGE_KEY, raw);
    } catch {
      storageWorks = false;
    }
  }
  notify();
}

function notify(): void {
  for (const listener of [...listeners]) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key === null || event.key === STORAGE_KEY) notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const settings = useSyncExternalStore(subscribe, getSettings, () => DEFAULT_SETTINGS);
  return [settings, updateSettings];
}
