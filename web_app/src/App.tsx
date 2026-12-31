import { CircleAlert, LoaderCircle, Volume2 } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import styles from "./App.module.css";
import { Action } from "./components/Action";
import { Banner, EngineErrorBanner } from "./components/Banner";
import { Button } from "./components/Button";
import { CheckAction } from "./components/CheckAction";
import { DebugPanel } from "./components/DebugPanel";
import { Header } from "./components/Header";
import { InviteCard } from "./components/InviteCard";
import { LanguageToggle } from "./components/LanguageToggle";
import { NameField } from "./components/NameField";
import { Partner } from "./components/Partner";
import { TalkAction } from "./components/TalkAction";
import { cx } from "./cx";
import { useBlockedSound } from "./hooks/useBlockedSound";
import { useSettings } from "./hooks/useSettings";
import { useWakeLock } from "./hooks/useWakeLock";
import { LangContext } from "./i18n/context";
import { t, type StringKey, type Vars } from "./i18n/strings";
import { langTag, otherLang } from "./lang";
import { isPreflightReady, usePreflight } from "./preflight/preflight";
import { SessionStore } from "./session/SessionStore";
import { debug, joinToken } from "./url";

const store = new SessionStore();
void store.open(joinToken);

export function App() {
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [me, updateMe] = useSettings();
  const checked = isPreflightReady(usePreflight());
  const { opening, failed, invite, session, started, engine } = snap;
  const { name } = me;
  const lang = session?.myLang ?? (invite ? otherLang(invite.lang) : me.lang);
  const partner = engine.peer.name ?? "";
  const joined = engine.peer.status === "joined";
  const left = engine.peer.status === "left";
  const cannotOpen = failed === "open";
  const hosting = !opening && !invite && !cannotOpen;
  const active = started && !left;
  const [soundBlocked, unblockSound] = useBlockedSound(active);
  const say = (key: StringKey, vars?: Vars) => t(key, vars, lang);

  useWakeLock(active);

  useEffect(() => {
    document.documentElement.lang = langTag(lang);
    document.title = t("app.name", undefined, lang);
  }, [lang]);

  useEffect(() => {
    if (hosting && name) void store.host({ name, lang: me.lang });
  }, [hosting, session, name, me.lang]);

  useEffect(() => {
    if (invite && !session && checked && name) void store.join(name);
  }, [invite, session, checked, name]);

  useEffect(() => {
    if (session && checked && !started) store.start();
  }, [session, checked, started]);

  const problem = (key: StringKey, retry: () => void) => (
    <Banner
      tone="error"
      icon={<CircleAlert size={20} aria-hidden="true" />}
      title={say(key)}
      actionLabel={say("common.tryAgain")}
      onAction={retry}
    />
  );

  const top = () => {
    if (opening) return <LoaderCircle size={28} className={cx("spin", styles.loading)} aria-hidden="true" />;
    if (cannotOpen) {
      return problem(joinToken ? "join.failed" : "invite.failed", () => void store.open(joinToken));
    }
    if (joined || left) return <Partner name={partner} left={left} active={engine.partnerTalking || !!engine.playingId} />;
    const nameField = <NameField value={name} onCommit={(name) => updateMe({ name })} />;
    if (invite) {
      return (
        <>
          <section className={styles.intro}>
            <h1 className={styles.title}>{say("join.title", { name: invite.name })}</h1>
            <p className={styles.body}>{say("join.body", { name: invite.name })}</p>
          </section>
          {nameField}
          {failed === "join" && problem("join.joinFailed", () => void store.join(name))}
        </>
      );
    }
    return (
      <>
        <div className={styles.you}>
          {nameField}
          <LanguageToggle value={me.lang} onChange={(lang) => updateMe({ lang })} />
        </div>
        {failed === "host" ? (
          problem("invite.failed", () => void store.host({ name, lang: me.lang }))
        ) : (
          <InviteCard hasName={name !== ""} joinUrl={session?.joinUrl} />
        )}
      </>
    );
  };

  const bottom = () => {
    if (opening || cannotOpen) return null;
    if (left) {
      return (
        <Action text={say("peer.left", { name: partner })}>
          <Button variant="primary" size="lg" block onClick={() => store.end()}>
            {say("conv.new")}
          </Button>
        </Action>
      );
    }
    if (!started && !checked) return <CheckAction />;
    if (soundBlocked) {
      return (
        <Action text={say("resume.body")}>
          <Button
            variant="primary"
            size="lg"
            block
            onClick={unblockSound}
            icon={<Volume2 size={20} aria-hidden="true" />}
          >
            {say("resume.button")}
          </Button>
        </Action>
      );
    }
    return (
      <TalkAction
        snap={snap}
        hasName={name !== ""}
        onPress={() => store.setMicPaused(false)}
        onRelease={() => store.setMicPaused(true)}
      />
    );
  };

  return (
    <LangContext value={lang}>
      <div className={styles.app}>
        <Header onEnd={joined ? () => store.end() : undefined} />
        <main className={styles.main}>
          <div className={styles.content}>
            {engine.error && (
              <EngineErrorBanner
                error={engine.error}
                onRetry={engine.error === "network" ? undefined : () => store.start()}
              />
            )}
            {top()}
          </div>
        </main>
        {bottom()}
        {debug && <DebugPanel log={store.getEventLog()} />}
      </div>
    </LangContext>
  );
}
