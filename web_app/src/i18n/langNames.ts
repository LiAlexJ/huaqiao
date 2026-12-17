import type { Lang } from "../engine/types";
import type { StringKey } from "./strings";

export function langNameKey(lang: Lang): StringKey {
  return `lang.${lang}`;
}

export function langShortKey(lang: Lang): StringKey {
  return `lang.${lang}.short`;
}
