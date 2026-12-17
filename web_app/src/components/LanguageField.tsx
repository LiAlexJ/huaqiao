import { useId } from "react";
import type { Lang } from "../engine/types";
import { useT } from "../i18n/context";
import { langNameKey } from "../i18n/langNames";
import { AVAILABLE_LANGS, langTag } from "../lang";
import styles from "./NameField.module.css";

export function LanguageField({ value, onChange }: { value: Lang; onChange: (lang: Lang) => void }) {
  const t = useT();
  const selectId = useId();
  const helpId = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={selectId} className={styles.label}>
        {t("lang.label")}
      </label>
      <select
        id={selectId}
        className={styles.input}
        value={value}
        aria-describedby={helpId}
        onChange={(event) => {
          const picked = AVAILABLE_LANGS.find((lang) => lang === event.target.value);
          if (picked) onChange(picked);
        }}
      >
        {AVAILABLE_LANGS.map((lang) => (
          <option key={lang} value={lang} lang={langTag(lang)}>
            {t(langNameKey(lang))}
          </option>
        ))}
      </select>
      <p id={helpId} className={styles.help}>
        {t("lang.help")}
      </p>
    </div>
  );
}
