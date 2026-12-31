import { Check, Link, LoaderCircle, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n/context";
import { Button } from "./Button";
import styles from "./InviteCard.module.css";

export function InviteCard({ hasName, joinUrl }: { hasName: boolean; joinUrl?: string }) {
  const t = useT();
  return (
    <section className={styles.card}>
      <div className={styles.code}>
        {joinUrl ? (
          <QRCodeSVG
            value={joinUrl}
            level="M"
            marginSize={1}
            role="img"
            aria-label={t("invite.qrLabel")}
            className={styles.qr}
          />
        ) : hasName ? (
          <LoaderCircle size={28} className="spin" aria-hidden="true" />
        ) : (
          <QrCode size={48} strokeWidth={1.5} aria-hidden="true" />
        )}
      </div>
      <div className={styles.side}>
        <p>{t(hasName ? "invite.body" : "invite.needName")}</p>
        {hasName && <SendLink joinUrl={joinUrl} />}
      </div>
    </section>
  );
}

type CopyState = "idle" | "copied" | "failed";

function SendLink({ joinUrl }: { joinUrl?: string }) {
  const t = useT();
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const canShare = typeof navigator.share === "function";

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopyState("idle"), 2500);
  };

  const send = async () => {
    if (!joinUrl) return;
    if (!canShare) return copy(joinUrl);
    try {
      await navigator.share({ title: t("invite.shareTitle"), text: t("invite.shareText"), url: joinUrl });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) await copy(joinUrl);
    }
  };

  const label = {
    idle: t(canShare ? "invite.send" : "invite.copy"),
    copied: t("invite.copied"),
    failed: t("invite.copyFailed"),
  }[copyState];

  return (
    <>
      <Button
        className={styles.send}
        disabled={!joinUrl}
        onClick={() => void send()}
        icon={
          copyState === "copied" ? <Check size={18} aria-hidden="true" /> : <Link size={18} aria-hidden="true" />
        }
      >
        {label}
      </Button>
      <span className="visually-hidden" role="status">
        {copyState === "idle" ? "" : label}
      </span>
    </>
  );
}
