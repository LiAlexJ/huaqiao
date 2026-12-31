import { cx } from "../cx";
import { useT } from "../i18n/context";
import styles from "./Partner.module.css";

export function Partner({ name, left, active }: { name: string; left: boolean; active: boolean }) {
  const t = useT();
  const initial = Array.from(name)[0]?.toLocaleUpperCase();
  return (
    <section className={styles.partner}>
      <span className={cx(styles.avatar, active && styles.active, left && styles.left)} aria-hidden="true">
        {initial}
      </span>
      <h1 className={styles.name}>{name}</h1>
      {!left && <p className={styles.detail}>{t("peer.hears")}</p>}
    </section>
  );
}
