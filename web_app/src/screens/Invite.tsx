import { CircleAlert, LoaderCircle, Mic } from "lucide-react";
import { useEffect, useId } from "react";
import { Navigate, useNavigate } from "react-router";
import { AppHeader, BackLink } from "../components/AppHeader";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { ChecklistCard, PreflightRows } from "../components/ChecklistCard";
import { ParticipantList, type Participant } from "../components/ParticipantList";
import { QrInvite } from "../components/QrInvite";
import type { Lang } from "../engine/types";
import { getSettings, useSettings } from "../hooks/useSettings";
import { useT, type Translate } from "../i18n/context";
import { langNameKey } from "../i18n/langNames";
import { langTag, paths } from "../lang";
import { isPreflightReady, usePreflight } from "../preflight/preflight";
import { useConversationStore } from "../session/conversationContext";
import { useStoreSnapshot } from "../session/useSessionStore";
import type { PeerState } from "../state/transcript";
import layout from "../styles/layout.module.css";
import styles from "./Setup.module.css";

export function Invite() {
  const t = useT();
  const hintId = useId();
  const navigate = useNavigate();
  const store = useConversationStore();
  const snap = useStoreSnapshot(store);
  const [settings] = useSettings();

  const createSession = () => {
    const myName = getSettings().name.trim();
    if (myName) void store.createHostSession({ myName, myLang: getSettings().lang });
  };

  useEffect(createSession, [store]);

  const session = snap.session;
  const peer = snap.engine.peer;
  const myLang = session?.myLang ?? settings.lang;
  const partnerLang = peer.lang;
  const checked = isPreflightReady(usePreflight());
  const canStart = checked && snap.setup === "ready" && session !== null && peer.status === "joined";

  const start = () => {
    if (!session) return;
    store.startTalking();
    navigate(paths.conversation(session.sessionId, "host", session.myLang));
  };

  if (!settings.name.trim()) return <Navigate to={paths.home} replace />;

  const people: Participant[] = [
    {
      id: "me",
      label: t("common.you"),
      name: settings.name,
      language: t(langNameKey(myLang)),
      languageTag: langTag(myLang),
      status: "ready",
      statusLabel: t("peer.ready"),
      tone: "me",
    },
    ...partnerRows(peer, partnerLang, t),
  ];

  return (
    <div className={layout.page}>
      <AppHeader start={<BackLink />} title={t("invite.header")} />

      <main className={layout.main}>
        <section className={styles.intro}>
          <h1 className={styles.title}>{t("invite.title")}</h1>
          <p className={styles.body}>{t("invite.body")}</p>
        </section>

        {snap.setup === "failed" ? (
          <Banner
            tone="error"
            icon={<CircleAlert size={20} aria-hidden="true" />}
            title={t("invite.failed")}
            actionLabel={t("common.tryAgain")}
            onAction={createSession}
          />
        ) : session?.joinUrl ? (
          <QrInvite joinUrl={session.joinUrl} />
        ) : (
          <p className={styles.loading} role="status">
            <LoaderCircle size={20} className="spin" aria-hidden="true" />
            {t("invite.creating")}
          </p>
        )}

        <ParticipantList title={t("invite.people")} people={people} />

        {!checked && (
          <ChecklistCard title={t("home.checklist")}>
            <PreflightRows />
          </ChecklistCard>
        )}

        <div className={styles.footer}>
          <Button
            variant="primary"
            size="lg"
            block
            disabled={!canStart}
            onClick={start}
            icon={<Mic size={20} aria-hidden="true" />}
            aria-describedby={canStart ? undefined : hintId}
          >
            {t("invite.start")}
          </Button>
          {!canStart && (
            <p id={hintId} className={styles.hint}>
              {checked ? t("invite.startHint") : t("check.required")}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

function partnerRows(peer: PeerState, lang: Lang | undefined, t: Translate): Participant[] {
  const base = {
    id: "partner",
    name: peer.name ?? "",
    language: lang ? t(langNameKey(lang)) : "",
    languageTag: lang ? langTag(lang) : "",
    tone: "partner" as const,
  };
  const label = peer.name ?? t("common.otherPerson");
  switch (peer.status) {
    case "joined":
      return [{ ...base, label, status: "joined", statusLabel: t("peer.joined") }];
    case "reconnecting":
      return [{ ...base, label, status: "reconnecting", statusLabel: t("peer.reconnecting") }];
    case "left":
      return [{ ...base, label, status: "left", statusLabel: t("peer.left") }];
    default:
      return [];
  }
}
