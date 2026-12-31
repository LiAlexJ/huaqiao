import { cx } from "../cx";
import styles from "./LevelMeter.module.css";

export function LevelMeter({ tone }: { tone: "me" | "partner" }) {
  return (
    <span className={cx(styles.meter, styles[tone])} aria-hidden="true">
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
    </span>
  );
}
