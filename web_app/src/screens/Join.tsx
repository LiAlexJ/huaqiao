import { ArrowRightLeft, CircleAlert, LoaderCircle, Mic, Wifi } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { AppHeader } from "../components/AppHeader";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { ChecklistCard, PreflightRows } from "../components/ChecklistCard";
import { LanguageField } from "../components/LanguageField";
import { NameField } from "../components/NameField";
import { useSettings } from "../hooks/useSettings";
import { useT } from "../i18n/context";
import { langNameKey } from "../i18n/langNames";
import { langTag, paths } from "../lang";
import { isPreflightReady, usePreflight } from "../preflight/preflight";
import { useConversationStore } from "../session/conversationContext";
import { useStoreSnapshot } from "../session/useSessionStore";
import layout from "../styles/layout.module.css";
import styles from "./Setup.module.css";

export function Join() {
  const t = useT();
  const navigate = useNavigate();
  const store = useConversationStore();
  const snap = useStoreSnapshot(store);
  const { token = "" } = useParams();
  const [settings, updateSettings] = useSettings();
  const [joining, setJoining] = useState(false);
  const [joinFailed, setJoinFailed] = useState(false);
  const hintId = useId();
  const checked = isPreflightReady(usePreflight());
  const hasName = settings.name.trim().length > 0;
  const myLang = settings.lang;
  const ready = checked && hasName;

  useEffect(() => {
    void store.resolveInvite(token);
  }, [store, token]);

  const invite = snap.invite;
  const hostName = invite?.hostName ?? t("common.otherPerson");

  const join = () => {
    if (!invite || joining || !ready) return;
    setJoining(true);
    setJoinFailed(false);
    store.joinAndStart({ myName: settings.name.trim(), myLang }).then(
      (sessionId) => navigate(paths.conversation(sessionId, "guest", myLang)),
      () => {
        setJoining(false);
        setJoinFailed(true);
      },
    );
  };

  return (
    <div className={layout.page}>
      <AppHeader brand />

      <main className={layout.main}>
        {snap.setup === "failed" ? (
          <Banner
            tone="error"
            icon={<CircleAlert size={20} aria-hidden="true" />}
            title={t("join.failed")}
            actionLabel={t("common.tryAgain")}
            onAction={() => void store.resolveInvite(token)}
          />
        ) : !invite ? (
          <p className={styles.loading} role="status">
            <LoaderCircle size={20} className="spin" aria-hidden="true" />
            {t("join.loading")}
          </p>
        ) : (
          <>
            <section className={styles.intro}>
              <h1 className={styles.title}>{t("join.title", { name: hostName })}</h1>
              <p className={styles.body}>{t("join.body", { name: hostName })}</p>
              <p className={styles.languages}>
                <span lang={langTag(myLang)}>{t(langNameKey(myLang))}</span>
                <ArrowRightLeft size={16} aria-hidden="true" />
                <span lang={langTag(invite.hostLang)}>{t(langNameKey(invite.hostLang))}</span>
              </p>
            </section>

            {joinFailed && (
              <Banner tone="error" icon={<CircleAlert size={20} aria-hidden="true" />} title={t("join.joinFailed")} />
            )}

            <ChecklistCard title={t("home.checklist")}>
              <NameField value={settings.name} onChange={(name) => updateSettings({ name })} />
              <LanguageField value={settings.lang} onChange={(lang) => updateSettings({ lang })} />
              <PreflightRows />
            </ChecklistCard>

            <div className={styles.footer}>
              <Button
                variant="primary"
                size="lg"
                block
                onClick={join}
                disabled={joining || !ready}
                icon={<Mic size={20} aria-hidden="true" />}
                aria-describedby={ready ? undefined : hintId}
              >
                {joining ? t("join.joining") : t("join.start")}
              </Button>
              {!ready && (
                <p id={hintId} className={styles.hint}>
                  {hasName ? t("check.required") : t("name.requiredJoin")}
                </p>
              )}
            </div>
          </>
        )}

        {snap.setup !== "ready" && (
          <p className={layout.footnote}>
            <Wifi size={16} aria-hidden="true" />
            {t("common.needsInternet")}
          </p>
        )}
      </main>
    </div>
  );
}
