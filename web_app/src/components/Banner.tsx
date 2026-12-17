import { CircleAlert, MicOff, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../cx";
import { useT } from "../i18n/context";
import type { StringKey } from "../i18n/strings";
import type { EngineError } from "../state/transcript";
import styles from "./Banner.module.css";
import { Button } from "./Button";

interface BannerProps {
  tone: "error" | "warning";
  icon: ReactNode;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function Banner({ tone, icon, title, body, actionLabel, onAction }: BannerProps) {
  return (
    <div className={cx(styles.banner, tone === "error" ? styles.error : styles.warning)} role="alert">
      <span className={styles.icon}>{icon}</span>
      <div className={styles.text}>
        <p className={styles.title}>{title}</p>
        {body && <p className={styles.body}>{body}</p>}
      </div>
      {actionLabel && onAction && (
        <Button className={styles.action} onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

const ERROR_COPY: Record<EngineError, { title: StringKey; body: StringKey }> = {
  "mic-denied": { title: "error.micDenied.title", body: "error.micDenied.body" },
  "mic-lost": { title: "error.micLost.title", body: "error.micLost.body" },
  network: { title: "error.network.title", body: "error.network.body" },
  unknown: { title: "error.unknown.title", body: "error.unknown.body" },
};

export function EngineErrorBanner({ error, onRetry }: { error: EngineError; onRetry?: () => void }) {
  const t = useT();
  const copy = ERROR_COPY[error] ?? ERROR_COPY.unknown;
  const body =
    error === "mic-denied" && window.isSecureContext === false ? t("error.micDenied.insecure") : t(copy.body);
  const icon =
    error === "network" ? (
      <WifiOff size={20} aria-hidden="true" />
    ) : error === "unknown" ? (
      <CircleAlert size={20} aria-hidden="true" />
    ) : (
      <MicOff size={20} aria-hidden="true" />
    );
  return (
    <Banner
      tone={error === "network" ? "warning" : "error"}
      icon={icon}
      title={t(copy.title)}
      body={body}
      actionLabel={onRetry ? t("common.tryAgain") : undefined}
      onAction={onRetry}
    />
  );
}
