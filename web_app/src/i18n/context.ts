import { createContext, useCallback, useContext } from "react";
import { t, type StringKey, type UiLang, type Vars } from "./strings";

export const UiLangContext = createContext<UiLang>("en");

export function useUiLang(): UiLang {
  return useContext(UiLangContext);
}

export type Translate = (key: StringKey, vars?: Vars) => string;

export function useT(): Translate {
  const lang = useUiLang();
  return useCallback((key: StringKey, vars?: Vars) => t(key, vars, lang), [lang]);
}
