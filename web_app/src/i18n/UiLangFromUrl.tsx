import { useEffect, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { getInitialFlag } from "../flags";
import { langTag, parseLang, uiLang } from "../lang";
import { UiLangContext } from "./context";
import { t } from "./strings";

export function UiLangFromUrl({ children }: { children: ReactNode }) {
  const [params] = useSearchParams();
  const lang = uiLang(parseLang(params.get("lang")) ?? parseLang(getInitialFlag("lang")) ?? "en");

  useEffect(() => {
    document.documentElement.lang = langTag(lang);
    document.title = t("app.name", undefined, lang);
  }, [lang]);

  return <UiLangContext value={lang}>{children}</UiLangContext>;
}
