import { Mic } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cx } from "../cx";
import { useT } from "../i18n/context";
import type { StringKey } from "../i18n/strings";
import type { StoreSnapshot } from "../session/SessionStore";
import { Action } from "./Action";
import styles from "./TalkAction.module.css";

interface TalkActionProps {
  snap: StoreSnapshot;
  hasName: boolean;
  onPress: () => void;
  onRelease: () => void;
}

export function TalkAction({ snap, hasName, onPress, onRelease }: TalkActionProps) {
  const t = useT();
  const status = talkStatus(snap, hasName);
  return (
    <Action text={status ? t(status.key, { name: snap.engine.peer.name ?? "" }) : ""} tone={status?.tone}>
      <HoldToTalkButton disabled={!status?.canTalk} onPress={onPress} onRelease={onRelease} />
    </Action>
  );
}

interface TalkStatus {
  key: StringKey;
  tone?: "me" | "partner";
  canTalk?: boolean;
}

function talkStatus({ engine, session, invite, failed }: StoreSnapshot, hasName: boolean): TalkStatus | null {
  if (engine.error || failed) return null;
  if (!session && !hasName) return { key: "status.name" };
  if (!session) return invite && { key: "status.joining" };
  if (engine.status === "idle" || engine.status === "connecting") return { key: "status.connecting" };
  if (engine.peer.status !== "joined") return { key: "status.waiting" };
  if (engine.partnerTalking) return { key: "status.partnerTalking", tone: "partner" };
  if (engine.playingId) return { key: "status.playing", tone: "partner" };
  if (engine.status === "listening") return { key: "status.talking", tone: "me", canTalk: true };
  return { key: "status.hold", canTalk: true };
}

interface HoldToTalkProps {
  disabled: boolean;
  onPress: () => void;
  onRelease: () => void;
}

function HoldToTalkButton({ disabled, onPress, onRelease }: HoldToTalkProps) {
  const t = useT();
  const hintId = useId();
  const [held, setHeld] = useState(false);
  const heldRef = useRef(false);
  const onReleaseRef = useRef(onRelease);
  useEffect(() => {
    onReleaseRef.current = onRelease;
  });

  const press = () => {
    if (heldRef.current || disabled) return;
    heldRef.current = true;
    setHeld(true);
    onPress();
  };

  const release = useRef(() => {
    if (!heldRef.current) return;
    heldRef.current = false;
    setHeld(false);
    onReleaseRef.current();
  }).current;

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") release();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", release);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", release);
      release();
    };
  }, [release]);

  useEffect(() => {
    if (disabled) release();
  }, [disabled, release]);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    press();
  };
  const isHoldKey = (event: KeyboardEvent) => event.key === " " || event.key === "Enter";

  return (
    <>
      <button
        type="button"
        className={cx(styles.hold, held && styles.held)}
        aria-label={t("talk.label")}
        aria-pressed={held}
        aria-describedby={hintId}
        disabled={disabled}
        onPointerDown={onPointerDown}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={(event) => {
          if (!isHoldKey(event)) return;
          event.preventDefault();
          if (!event.repeat) press();
        }}
        onKeyUp={(event) => {
          if (!isHoldKey(event)) return;
          event.preventDefault();
          release();
        }}
        onBlur={release}
        onContextMenu={(event) => event.preventDefault()}
      >
        <Mic size={34} aria-hidden="true" />
      </button>
      <span id={hintId} className="visually-hidden">
        {t("talk.hint")}
      </span>
    </>
  );
}
