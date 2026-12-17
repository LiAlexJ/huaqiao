import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../cx";
import { useT } from "../i18n/context";
import styles from "./AppHeader.module.css";
import { Logo } from "./Logo";

interface AppHeaderProps {
  brand?: boolean;
  title?: ReactNode;
  subtitle?: ReactNode;
  start?: ReactNode;
  end?: ReactNode;
  centered?: boolean;
}

export function AppHeader({ brand = false, title, subtitle, start, end, centered = false }: AppHeaderProps) {
  const t = useT();
  const middle = brand ? (
    <div className={styles.brand}>
      <Logo />
      <span className={styles.brandName}>{t("app.name")}</span>
    </div>
  ) : (
    <div className={styles.titles}>
      {title !== undefined && <span className={styles.title}>{title}</span>}
      {subtitle !== undefined && <span className={styles.subtitle}>{subtitle}</span>}
    </div>
  );

  return (
    <header className={styles.header}>
      {centered ? (
        <div className={cx(styles.inner, styles.centered)}>
          <div className={styles.slotStart}>{start}</div>
          {middle}
          <div className={styles.slotEnd}>{end}</div>
        </div>
      ) : (
        <div className={styles.inner}>
          {start}
          {middle}
          {end}
        </div>
      )}
    </header>
  );
}

export function BackLink({ to = "/" }: { to?: string }) {
  const t = useT();
  return (
    <Link to={to} className={styles.iconButton} aria-label={t("common.back")}>
      <ArrowLeft size={22} aria-hidden="true" />
    </Link>
  );
}

export function HeaderTextButton({
  label,
  children,
  onClick,
}: {
  label?: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className={styles.textButton} onClick={onClick} aria-label={label}>
      {children}
    </button>
  );
}

export type DotTone = "ok" | "warn" | "off";

export function StatusDot({ tone }: { tone: DotTone }) {
  return (
    <span
      className={cx(styles.dot, tone === "ok" ? styles.dotOk : tone === "warn" ? styles.dotWarn : styles.dotOff)}
      aria-hidden="true"
    />
  );
}
