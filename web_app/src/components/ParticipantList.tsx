import { Check, LoaderCircle, UserRound } from "lucide-react";
import { useId } from "react";
import { cx } from "../cx";
import styles from "./ParticipantList.module.css";

export type ParticipantStatus = "ready" | "joined" | "reconnecting" | "left";

export interface Participant {
  id: string;
  label: string;
  name: string;
  language: string;
  languageTag: string;
  status: ParticipantStatus;
  statusLabel: string;
  tone: "me" | "partner";
}

export function ParticipantList({ title, people }: { title: string; people: readonly Participant[] }) {
  const headingId = useId();
  return (
    <section className={styles.card} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.title}>
        {title}
      </h2>
      <ul className={styles.list}>
        {people.map((person) => (
          <li key={person.id} className={styles.row}>
            <Avatar name={person.name} tone={person.tone} />
            <span className={styles.text}>
              <span className={styles.name}>{person.label}</span>
              <span className={styles.language} lang={person.languageTag}>
                {person.language}
              </span>
            </span>
            <span className={cx(styles.status, styles[person.status])}>
              <StatusIcon status={person.status} />
              {person.statusLabel}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Avatar({ name, tone }: { name: string; tone: "me" | "partner" }) {
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase();
  return (
    <span className={cx(styles.avatar, tone === "me" ? styles.avatarMe : styles.avatarPartner)} aria-hidden="true">
      {initial ?? <UserRound size={18} aria-hidden="true" />}
    </span>
  );
}

function StatusIcon({ status }: { status: ParticipantStatus }) {
  if (status === "ready" || status === "joined") {
    return <Check size={16} strokeWidth={2.4} aria-hidden="true" />;
  }
  if (status === "reconnecting") {
    return <LoaderCircle size={16} className="spin" aria-hidden="true" />;
  }
  return null;
}
