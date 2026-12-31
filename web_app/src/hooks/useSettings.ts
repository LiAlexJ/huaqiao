import { useCallback, useEffect, useState } from "react";
import type { Lang } from "../engine/types";
import { browserLang } from "../lang";

export interface Settings {
  name: string;
  lang: Lang;
}

export const MAX_NAME_LENGTH = 40;

const STORAGE_KEY = "rtt.settings.v1";

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [settings, setSettings] = useState(load);

  useEffect(() => save(settings), [settings]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);

  return [settings, update];
}

function load(): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> = {};
  try {
    saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") ?? {};
  } catch {}
  return {
    name: typeof saved.name === "string" ? saved.name.trim().slice(0, MAX_NAME_LENGTH) : "",
    lang: saved.lang === "en" || saved.lang === "zh" ? saved.lang : browserLang(),
  };
}

function save(settings: Settings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}
