import { cx } from "../cx";
import styles from "./LevelMeter.module.css";

interface LevelMeterProps {
  active: boolean;
  tone?: "me" | "partner" | "idle";
}

export function LevelMeter({ active, tone = "me" }: LevelMeterProps) {
  return (
    <span className={cx(styles.meter, styles[tone], active && styles.active)} aria-hidden="true">
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
      <span className={styles.bar} />
    </span>
  );
}
