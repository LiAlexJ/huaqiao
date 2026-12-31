import { useCallback, useEffect, useState } from "react";
import { resumeAudio, unlockAudio } from "../engine/audio";

const BLOCKED_MS = 500;

export function useBlockedSound(active: boolean): [boolean, () => void] {
  const [blocked, setBlocked] = useState(false);

  const check = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    const timer = setTimeout(() => setBlocked(true), BLOCKED_MS);
    resumeAudio().then(
      () => {
        clearTimeout(timer);
        setBlocked(false);
      },
      () => {},
    );
  }, []);

  useEffect(() => {
    if (!active) return;
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [active, check]);

  const unblock = useCallback(() => {
    unlockAudio();
    check();
  }, [check]);

  return [active && blocked, unblock];
}
