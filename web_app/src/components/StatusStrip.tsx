import { LevelMeter } from "./LevelMeter";
import styles from "./StatusStrip.module.css";

export interface StripState {
  text: string;
  tone: "me" | "partner" | "idle";
  active: boolean;
}

export function StatusStrip({ text, tone, active }: StripState) {
  return (
    <div className={styles.strip}>
      <LevelMeter active={active} tone={tone} />
      <span className={styles.text}>{text}</span>
    </div>
  );
}
