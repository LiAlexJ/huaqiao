import { createContext, useCallback, useContext } from "react";
import type { Lang } from "../engine/types";
import { t, type StringKey, type Vars } from "./strings";

export const LangContext = createContext<Lang>("en");

export function useT(): (key: StringKey, vars?: Vars) => string {
  const lang = useContext(LangContext);
  return useCallback((key: StringKey, vars?: Vars) => t(key, vars, lang), [lang]);
}
