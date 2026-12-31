import { Mic, Volume2 } from "lucide-react";
import { useEffect } from "react";
import { useT } from "../i18n/context";
import { cancelMicCheck, checkMic, confirmSound, testSound, useMicLevel, usePreflight } from "../preflight/preflight";
import { Action } from "./Action";
import { Button } from "./Button";
import styles from "./CheckAction.module.css";

export function CheckAction() {
  const t = useT();
  const { mic, sound } = usePreflight();

  useEffect(() => () => cancelMicCheck(), []);

  if (mic === "insecure" || mic === "unsupported") return <Action text={t(`mic.${mic}`)} />;
  if (sound === "unavailable") return <Action text={t("sound.unavailable")} />;

  if (sound === "asking") {
    return (
      <Action text={t("sound.question")}>
        <div className={styles.choices}>
          <Button
            variant="primary"
            size="lg"
            onClick={() => {
              confirmSound();
              void checkMic();
            }}
          >
            {t("sound.yes")}
          </Button>
          <Button size="lg" onClick={() => testSound()}>
            {t("sound.again")}
          </Button>
        </div>
      </Action>
    );
  }

  if (sound !== "passed") {
    return (
      <Action text={t("check.start")}>
        <Button
          variant="primary"
          size="lg"
          block
          disabled={sound === "playing"}
          onClick={() => testSound()}
          icon={<Volume2 size={20} aria-hidden="true" />}
        >
          {t("sound.play")}
        </Button>
      </Action>
    );
  }

  if (mic === "listening" || mic === "passed") {
    return (
      <Action text={t("mic.listening")}>
        <MicLevel />
      </Action>
    );
  }

  return (
    <Action text={t(`mic.${mic}`)}>
      <Button
        variant="primary"
        size="lg"
        block
        onClick={() => void checkMic()}
        icon={<Mic size={20} aria-hidden="true" />}
      >
        {t(mic === "idle" ? "mic.check" : "common.tryAgain")}
      </Button>
    </Action>
  );
}

function MicLevel() {
  const level = useMicLevel();
  return (
    <span className={styles.level} aria-hidden="true">
      <Mic size={20} />
      <span className={styles.track}>
        <span className={styles.fill} style={{ transform: `scaleX(${level})` }} />
      </span>
    </span>
  );
}
