import { Check, Copy, Share } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n/context";
import { Button } from "./Button";
import styles from "./QrInvite.module.css";

type CopyState = "idle" | "copied" | "failed";

export function QrInvite({ joinUrl }: { joinUrl: string }) {
  const t = useT();
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(resetTimer.current), []);
  const canShare = typeof navigator.share === "function";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopyState("idle"), 2500);
  };

  const share = async () => {
    try {
      await navigator.share({ title: t("invite.shareTitle"), text: t("invite.shareText"), url: joinUrl });
    } catch {}
  };

  const copyLabel =
    copyState === "copied" ? t("invite.copied") : copyState === "failed" ? t("invite.copyFailed") : t("invite.copy");

  return (
    <section className={styles.card}>
      <QRCodeSVG
        value={joinUrl}
        size={180}
        level="M"
        marginSize={2}
        role="img"
        aria-label={t("invite.qrLabel")}
        className={styles.qr}
      />
      <div className={styles.actions}>
        <Button
          className={styles.action}
          onClick={() => void copy()}
          icon={copyState === "copied" ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
        >
          {copyLabel}
        </Button>
        {canShare && (
          <Button className={styles.action} onClick={() => void share()} icon={<Share size={18} aria-hidden="true" />}>
            {t("invite.share")}
          </Button>
        )}
      </div>
      <p className="visually-hidden" role="status">
        {copyState === "idle" ? "" : copyLabel}
      </p>
    </section>
  );
}
