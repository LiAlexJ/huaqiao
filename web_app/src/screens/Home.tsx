import { MessagesSquare, Wifi } from "lucide-react";
import { AppHeader } from "../components/AppHeader";
import { ModeCard } from "../components/ModeCard";
import { LanguageField } from "../components/LanguageField";
import { NameField } from "../components/NameField";
import { useSettings } from "../hooks/useSettings";
import { useT } from "../i18n/context";
import { paths } from "../lang";
import layout from "../styles/layout.module.css";
import styles from "./Home.module.css";

export function Home() {
  const t = useT();
  const [settings, updateSettings] = useSettings();
  const hasName = settings.name.trim().length > 0;

  return (
    <div className={layout.page}>
      <AppHeader brand />

      <main className={layout.main}>
        <section className={styles.hero}>
          <h1 className={styles.title}>{t("home.title")}</h1>
        </section>

        <NameField value={settings.name} onChange={(name) => updateSettings({ name })} />
        <LanguageField value={settings.lang} onChange={(lang) => updateSettings({ lang })} />

        <section className={styles.modes}>
          {!hasName && <p className={styles.needName}>{t("name.required")}</p>}
          <ModeCard
            to={hasName ? paths.invite : undefined}
            tone="primary"
            icon={<MessagesSquare size={24} aria-hidden="true" />}
            title={t("home.conversation.title")}
            body={t("home.conversation.body")}
          />
        </section>

        <p className={layout.footnote}>
          <Wifi size={16} aria-hidden="true" />
          {t("common.needsInternet")}
        </p>
      </main>
    </div>
  );
}
