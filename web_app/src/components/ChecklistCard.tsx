import { Check, Mic, RotateCcw, TriangleAlert, Volume2 } from "lucide-react";
import { useEffect, useId, type ReactNode } from "react";
import { cx } from "../cx";
import { useT } from "../i18n/context";
import type { StringKey } from "../i18n/strings";
import {
  cancelMicCheck,
  checkMic,
  confirmSound,
  testSound,
  useMicLevel,
  usePreflight,
  type MicCheckState,
  type SoundCheckState,
} from "../preflight/preflight";
import { Button } from "./Button";
import styles from "./ChecklistCard.module.css";

export function ChecklistCard({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section className={styles.card} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.title}>
        {title}
      </h2>
      {children}
    </section>
  );
}

interface ChecklistRowProps {
  icon: ReactNode;
  title: string;
  detail: string;
  aside?: ReactNode;
  below?: ReactNode;
}

export function ChecklistRow({ icon, title, detail, aside, below }: ChecklistRowProps) {
  return (
    <div className={styles.row}>
      <div className={styles.rowMain}>
        <span className={styles.icon}>{icon}</span>
        <span className={styles.text}>
          <span className={styles.rowTitle}>{title}</span>
          <span className={styles.detail} role="status">
            {detail}
          </span>
        </span>
        {aside}
      </div>
      {below && <div className={styles.below}>{below}</div>}
    </div>
  );
}

function StatusLabel({ tone, children }: { tone: "ok" | "warn"; children: ReactNode }) {
  return (
    <span className={cx(styles.status, tone === "ok" ? styles.ok : styles.warn)}>
      {tone === "ok" ? (
        <Check size={16} strokeWidth={2.4} aria-hidden="true" />
      ) : (
        <TriangleAlert size={16} aria-hidden="true" />
      )}
      {children}
    </span>
  );
}

export function PreflightRows() {
  return (
    <>
      <MicCheckRow />
      <SoundCheckRow />
    </>
  );
}

const MIC_DETAIL: Record<MicCheckState, StringKey> = {
  idle: "mic.idle",
  listening: "mic.listening",
  passed: "mic.passed",
  silent: "mic.silent",
  missing: "mic.missing",
  denied: "mic.denied",
  insecure: "mic.insecure",
  unsupported: "mic.unsupported",
};

export function MicCheckRow() {
  const t = useT();
  const { mic } = usePreflight();

  useEffect(() => () => cancelMicCheck(), []);

  let aside: ReactNode = null;
  if (mic === "idle") {
    aside = <Button onClick={() => void checkMic()}>{t("mic.check")}</Button>;
  } else if (mic === "silent" || mic === "missing" || mic === "denied") {
    aside = <Button onClick={() => void checkMic()}>{t("common.tryAgain")}</Button>;
  } else if (mic === "passed") {
    aside = <StatusLabel tone="ok">{t("check.ready")}</StatusLabel>;
  } else if (mic === "insecure" || mic === "unsupported") {
    aside = <StatusLabel tone="warn">{t("check.unavailable")}</StatusLabel>;
  }

  return (
    <ChecklistRow
      icon={<Mic size={20} aria-hidden="true" />}
      title={t("mic.title")}
      detail={t(MIC_DETAIL[mic])}
      aside={aside}
      below={mic === "listening" ? <MicLevel /> : null}
    />
  );
}

function MicLevel() {
  const level = useMicLevel();
  return (
    <span className={styles.level} aria-hidden="true">
      <span className={styles.levelFill} style={{ transform: `scaleX(${level})` }} />
    </span>
  );
}

const SOUND_DETAIL: Record<SoundCheckState, StringKey> = {
  idle: "sound.idle",
  playing: "sound.playing",
  asking: "sound.question",
  passed: "sound.passed",
  unavailable: "sound.unavailable",
};

export function SoundCheckRow() {
  const t = useT();
  const { sound } = usePreflight();

  let aside: ReactNode = null;
  if (sound === "idle" || sound === "playing") {
    aside = (
      <Button onClick={() => testSound()} disabled={sound === "playing"}>
        {t("sound.play")}
      </Button>
    );
  } else if (sound === "passed") {
    aside = <StatusLabel tone="ok">{t("check.ready")}</StatusLabel>;
  } else if (sound === "unavailable") {
    aside = <StatusLabel tone="warn">{t("check.unavailable")}</StatusLabel>;
  }

  return (
    <ChecklistRow
      icon={<Volume2 size={20} aria-hidden="true" />}
      title={t("sound.title")}
      detail={t(SOUND_DETAIL[sound])}
      aside={aside}
      below={
        sound === "asking" ? (
          <div className={styles.actions}>
            <Button variant="primary" onClick={confirmSound} icon={<Check size={18} aria-hidden="true" />}>
              {t("sound.yes")}
            </Button>
            <Button onClick={() => testSound()} icon={<RotateCcw size={18} aria-hidden="true" />}>
              {t("sound.again")}
            </Button>
          </div>
        ) : null
      }
    />
  );
}
