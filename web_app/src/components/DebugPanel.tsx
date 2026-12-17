import { Bug } from "lucide-react";
import { useCallback, useState } from "react";
import type { EngineEvent } from "../engine/types";
import { useT } from "../i18n/context";
import type { SessionStore } from "../session/SessionStore";
import { useStoreSnapshot } from "../session/useSessionStore";
import styles from "./DebugPanel.module.css";
import { Sheet } from "./Sheet";

const LOG_ROWS = 100;

export function DebugPanel({ store }: { store: SessionStore }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useStoreSnapshot(store);
  const log = store.getEventLog();
  const start = log[0]?.at ?? 0;

  return (
    <>
      <button type="button" className={styles.toggle} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Bug size={18} aria-hidden="true" />
        {t("debug.open")}
      </button>

      <Sheet open={open} onClose={close} title={t("debug.title")} wide>
        <section className={styles.section}>
          <h3 className={styles.heading}>{t("debug.log")}</h3>
          <p className={styles.note}>{t("debug.logCount", { count: log.length })}</p>
          <ol className={styles.log}>
            {log
              .slice(-LOG_ROWS)
              .reverse()
              .map((entry, index) => (
                <li key={`${entry.at}-${index}`}>
                  <span className={styles.time}>+{((entry.at - start) / 1000).toFixed(2)}s</span>
                  <span>{describe(entry.event)}</span>
                </li>
              ))}
          </ol>
        </section>
      </Sheet>
    </>
  );
}

function describe(event: EngineEvent): string {
  switch (event.type) {
    case "status":
      return `status ${event.state}${event.error ? ` (${event.error})` : ""}`;
    case "peer":
      return `peer ${event.status}${event.name ? ` ${event.name}` : ""}`;
    case "playing":
      return `playing ${event.state} ${event.id}`;
    default:
      return JSON.stringify(event);
  }
}
