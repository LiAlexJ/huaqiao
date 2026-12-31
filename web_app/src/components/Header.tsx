import { useT } from "../i18n/context";
import styles from "./Header.module.css";
import { Logo } from "./Logo";

export function Header({ onEnd }: { onEnd?: () => void }) {
  const t = useT();
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Logo />
        <span className={styles.name}>{t("app.name")}</span>
        {onEnd && (
          <button type="button" className={styles.end} onClick={onEnd} aria-label={t("conv.endLabel")}>
            {t("conv.end")}
          </button>
        )}
      </div>
    </header>
  );
}
