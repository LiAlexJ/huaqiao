import { Play } from "lucide-react";
import { useEffect, useId } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { AppHeader, HeaderTextButton, StatusDot, type DotTone } from "../components/AppHeader";
import { EngineErrorBanner } from "../components/Banner";
import { Button } from "../components/Button";
import { ControlBar, HoldToTalkButton } from "../components/ControlBar";
import { DebugPanel } from "../components/DebugPanel";
import { StatusStrip, type StripState } from "../components/StatusStrip";
import type { Lang } from "../engine/types";
import { getFlag } from "../flags";
import { getSettings } from "../hooks/useSettings";
import { useWakeLock } from "../hooks/useWakeLock";
import { useT, type Translate } from "../i18n/context";
import { langNameKey, langShortKey } from "../i18n/langNames";
import { otherLang, parseLang, paths } from "../lang";
import { useConversationStore } from "../session/conversationContext";
import type { StoreSnapshot } from "../session/SessionStore";
import { useStoreSnapshot } from "../session/useSessionStore";
import type { PeerState } from "../state/transcript";
import layout from "../styles/layout.module.css";
import styles from "./Conversation.module.css";

export function Conversation() {
  const t = useT();
  const navigate = useNavigate();
  const store = useConversationStore();
  const snap = useStoreSnapshot(store);
  const { sessionId = "" } = useParams();
  const [params] = useSearchParams();
  const role = params.get("role") === "guest" ? "guest" : "host";
  const myLang = parseLang(params.get("lang")) ?? getSettings().lang;

  useEffect(() => {
    if (!store.resumeFromUrl({ sessionId, role, myLang, myName: getSettings().name.trim() })) {
      navigate(paths.home, { replace: true });
    }
  }, [store, navigate, sessionId, role, myLang]);

  const { engine } = snap;
  const status = engine.status;
  const live = status === "listening" || status === "paused";
  const partnerName = engine.peer.name ?? t("common.otherPerson");
  const partnerLang = engine.peer.lang ?? otherLang(myLang);
  const header =
    engine.error === "network"
      ? { tone: "warn" as const, text: t("conv.reconnecting") }
      : headerStatus(engine.peer, myLang, partnerLang, t);
  const strip = stripState(snap, partnerName, t);
  const talkLabel = engine.partnerTalking
    ? t("controls.partnerTalking", { name: partnerName })
    : engine.playingId
      ? t("controls.playing")
      : t("controls.holdToTalk");

  useWakeLock(snap.started && (live || status === "connecting"));

  const end = () => {
    store.dispose();
    navigate(paths.home);
  };
  const startTalking = () => store.startTalking();

  return (
    <div className={layout.app}>
      <AppHeader
        centered
        start={
          <HeaderTextButton label={t("conv.endLabel")} onClick={end}>
            {t("conv.end")}
          </HeaderTextButton>
        }
        title={partnerName}
        subtitle={
          <>
            <StatusDot tone={header.tone} />
            {header.text}
          </>
        }
      />

      <div className={layout.banners}>
        {engine.error && (
          <EngineErrorBanner error={engine.error} onRetry={engine.error === "network" ? undefined : startTalking} />
        )}
      </div>

      <div className={styles.scroller}>
        <div className={styles.feed}>
          {!snap.started ? (
            <ResumeCard onResume={startTalking} />
          ) : (
            live && (
              <p className={styles.empty}>
                {t("conv.empty", { name: partnerName, lang: t(langNameKey(partnerLang)) })}
              </p>
            )
          )}
        </div>
      </div>

      {strip && <StatusStrip {...strip} />}

      <ControlBar label={t("controls.conversation")}>
        <HoldToTalkButton
          label={talkLabel}
          hint={t("controls.holdHint")}
          disabled={!snap.started || !live || engine.partnerTalking || engine.playingId !== null}
          onPress={() => store.setMicPaused(false)}
          onRelease={() => store.setMicPaused(true)}
        />
      </ControlBar>

      {getFlag("debug") === "1" && <DebugPanel store={store} />}
    </div>
  );
}

function ResumeCard({ onResume }: { onResume: () => void }) {
  const t = useT();
  const titleId = useId();
  return (
    <section className={styles.resume} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.resumeTitle}>
        {t("resume.title")}
      </h2>
      <p className={styles.resumeBody}>{t("resume.body")}</p>
      <Button variant="primary" size="lg" block onClick={onResume} icon={<Play size={20} aria-hidden="true" />}>
        {t("resume.button")}
      </Button>
    </section>
  );
}

function headerStatus(
  peer: PeerState,
  myLang: Lang,
  partnerLang: Lang,
  t: Translate,
): { tone: DotTone; text: string } {
  switch (peer.status) {
    case "joined": {
      const pair = t("lang.pair", { a: t(langShortKey(partnerLang)), b: t(langShortKey(myLang)) });
      return { tone: "ok", text: t("conv.connected", { pair }) };
    }
    case "waiting":
      return { tone: "warn", text: t("conv.waiting") };
    case "reconnecting":
      return { tone: "warn", text: t("conv.reconnecting") };
    case "left":
      return { tone: "off", text: t("conv.left") };
    default:
      return { tone: "off", text: t("conv.connecting") };
  }
}

function stripState(snap: StoreSnapshot, partnerName: string, t: Translate): StripState | null {
  const { status, peer, playingId } = snap.engine;
  if (status === "error") return null;
  if (peer.status === "left") return { text: t("strip.left", { name: partnerName }), tone: "idle", active: false };
  if (status === "stopped") return { text: t("strip.stopped"), tone: "idle", active: false };
  if (peer.status === "reconnecting") {
    return { text: t("strip.reconnecting", { name: partnerName }), tone: "idle", active: false };
  }
  if (peer.status === "waiting") return { text: t("strip.waiting"), tone: "idle", active: false };
  if (!snap.started || status === "idle" || status === "connecting") {
    return { text: t("strip.connecting"), tone: "idle", active: false };
  }
  if (snap.engine.partnerTalking) {
    return { text: t("strip.partnerTalking", { name: partnerName }), tone: "partner", active: true };
  }
  if (playingId) return { text: t("strip.micOff"), tone: "idle", active: false };
  if (status === "listening") return { text: t("strip.talking"), tone: "me", active: true };
  return { text: t("strip.holdToTalk"), tone: "idle", active: false };
}
