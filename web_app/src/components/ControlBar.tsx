import { Mic } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cx } from "../cx";
import styles from "./ControlBar.module.css";

export function ControlBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.bar} role="group" aria-label={label}>
      <div className={styles.inner}>{children}</div>
    </div>
  );
}

interface HoldToTalkProps {
  label: string;
  hint: string;
  disabled?: boolean;
  onPress: () => void;
  onRelease: () => void;
}

export function HoldToTalkButton({ label, hint, disabled = false, onPress, onRelease }: HoldToTalkProps) {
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
        <span className={styles.circle}>
          <Mic size={30} aria-hidden="true" />
        </span>
        {label}
      </button>
      <span id={hintId} className="visually-hidden">
        {hint}
      </span>
    </>
  );
}
