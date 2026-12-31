import { useId } from "react";
import type { Lang } from "../engine/types";
import { useT } from "../i18n/context";
import { langTag } from "../lang";
import styles from "./Field.module.css";

const OPTIONS: readonly { lang: Lang; label: string }[] = [
  { lang: "en", label: "English" },
  { lang: "zh", label: "中文" },
];

export function LanguageToggle({ value, onChange }: { value: Lang; onChange: (lang: Lang) => void }) {
  const t = useT();
  const labelId = useId();
  return (
    <div role="radiogroup" aria-labelledby={labelId} className={styles.field}>
      <span id={labelId} className={styles.label}>
        {t("lang.label")}
      </span>
      <div className={styles.options}>
        {OPTIONS.map(({ lang, label }) => (
          <label key={lang} className={styles.option} lang={langTag(lang)}>
            <input
              type="radio"
              className="visually-hidden"
              name={labelId}
              checked={lang === value}
              onChange={() => onChange(lang)}
            />
            <span className={styles.optionLabel}>{label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
