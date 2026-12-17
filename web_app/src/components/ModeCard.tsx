import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../cx";
import styles from "./ModeCard.module.css";

interface ModeCardProps {
  to?: string;
  icon: ReactNode;
  title: string;
  body: string;
  tone: "primary" | "partner";
}

export function ModeCard({ to, icon, title, body, tone }: ModeCardProps) {
  const content = (
    <>
      <span className={cx(styles.icon, tone === "partner" ? styles.partner : styles.primary)}>{icon}</span>
      <span className={styles.text}>
        <span className={styles.titleRow}>
          <span className={styles.title}>{title}</span>
        </span>
        <span className={styles.body}>{body}</span>
      </span>
      {to && <ChevronRight className={styles.chevron} size={20} aria-hidden="true" />}
    </>
  );

  return to ? (
    <Link to={to} className={styles.card}>
      {content}
    </Link>
  ) : (
    <div className={cx(styles.card, styles.unavailable)}>{content}</div>
  );
}
