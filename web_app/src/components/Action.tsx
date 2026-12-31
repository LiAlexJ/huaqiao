import type { ReactNode } from "react";
import styles from "./Action.module.css";
import { LevelMeter } from "./LevelMeter";

interface ActionProps {
  text: string;
  tone?: "me" | "partner";
  children?: ReactNode;
}

export function Action({ text, tone, children }: ActionProps) {
  return (
    <div className={styles.bar}>
      <div className={styles.inner}>
        <p className={styles.text} role={tone ? undefined : "status"}>
          {tone && <LevelMeter tone={tone} />}
          {text}
        </p>
        {children}
      </div>
    </div>
  );
}
