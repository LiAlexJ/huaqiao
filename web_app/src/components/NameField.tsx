import { useId } from "react";
import { MAX_NAME_LENGTH } from "../hooks/useSettings";
import { useT } from "../i18n/context";
import styles from "./NameField.module.css";

export function NameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const t = useT();
  const inputId = useId();
  const helpId = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={inputId} className={styles.label}>
        {t("name.label")}
      </label>
      <input
        id={inputId}
        className={styles.input}
        type="text"
        value={value}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="nickname"
        autoCapitalize="words"
        enterKeyHint="done"
        spellCheck={false}
        aria-describedby={helpId}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={helpId} className={styles.help}>
        {t("name.help")}
      </p>
    </div>
  );
}
