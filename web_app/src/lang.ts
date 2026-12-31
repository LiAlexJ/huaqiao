import type { Lang } from "./engine/types";

export function otherLang(lang: Lang): Lang {
  return lang === "en" ? "zh" : "en";
}

export function browserLang(): Lang {
  return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export function langTag(lang: Lang): string {
  return { en: "en", zh: "zh-Hans" }[lang];
}

export function speechTag(lang: Lang): string {
  return { en: "en-US", zh: "zh-CN" }[lang];
}
