import { Check } from "lucide-react";
import { useId, useRef, useState } from "react";
import { MAX_NAME_LENGTH } from "../hooks/useSettings";
import { useT } from "../i18n/context";
import styles from "./Field.module.css";

export function NameField({ value, onCommit }: { value: string; onCommit: (name: string) => void }) {
  const t = useT();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  const name = draft.trim();

  return (
    <form
      className={styles.field}
      onSubmit={(event) => {
        event.preventDefault();
        input.current?.blur();
      }}
    >
      <label htmlFor={inputId} className={styles.label}>
        {t("name.label")}
      </label>
      <div className={styles.box}>
        <input
          ref={input}
          id={inputId}
          className={styles.input}
          type="text"
          value={draft}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          autoCapitalize="words"
          enterKeyHint="done"
          spellCheck={false}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            setDraft(name || value);
            if (name) onCommit(name);
          }}
        />
        {name !== "" && name !== value && (
          <button type="submit" className={styles.done} aria-label={t("name.done")}>
            <Check size={20} aria-hidden="true" />
          </button>
        )}
      </div>
    </form>
  );
}
