import { useState } from "react";
import { speakText, stopSpeaking } from "../utils/speech";
import { useI18n } from "../i18n/I18nContext";

export const ReadAloudButton = ({ text, lang, className = "" }) => {
  const { t } = useI18n();
  const [speaking, setSpeaking] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const handleToggle = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setUnavailable(false);
    const ok = speakText(text, lang, {
      onEnd: () => setSpeaking(false),
      onUnavailable: () => {
        setSpeaking(false);
        setUnavailable(true);
      },
    });
    if (ok) setSpeaking(true);
  };

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleToggle}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium border transition-colors ${
          speaking
            ? "bg-red-50 border-red-300 text-red-700"
            : "bg-medical-light/60 border-medical-mint text-medical-dark hover:bg-medical-light"
        } ${className}`}
        aria-label={speaking ? t("stopReading") : t("readAloud")}
      >
        <span aria-hidden="true">{speaking ? "⏹️" : "🔊"}</span>
        <span>{speaking ? t("stopReading") : t("readAloud")}</span>
      </button>
      {unavailable && (
        <span className="text-xs text-amber-700">{t("voiceUnavailable")}</span>
      )}
    </div>
  );
};
