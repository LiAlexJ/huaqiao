import type { Lang } from "./engine/types";
import type { UiLang } from "./i18n/strings";

export const AVAILABLE_LANGS: readonly Lang[] = ["en", "zh", "de", "hi"];
export const DEFAULT_LANG: Lang = "en";

export function parseLang(value: string | null | undefined): Lang | null {
  return AVAILABLE_LANGS.find((lang) => lang === value) ?? null;
}

export function otherLang(lang: Lang): Lang {
  return lang === "en" ? "zh" : "en";
}

export function langTag(lang: Lang): string {
  return lang === "zh" ? "zh-Hans" : lang;
}

export function uiLang(lang: Lang): UiLang {
  return lang === "zh" ? "zh" : "en";
}

export function speechTag(lang: Lang): string {
  return { en: "en-US", zh: "zh-CN", de: "de-DE", hi: "hi-IN" }[lang];
}

export const paths = {
  home: "/",
  invite: "/conversation/new",
  join: (token: string) => `/join/${encodeURIComponent(token)}`,
  conversation: (sessionId: string, role: "host" | "guest", lang: Lang) =>
    `/conversation/${encodeURIComponent(sessionId)}?role=${role}&lang=${lang}`,
};
