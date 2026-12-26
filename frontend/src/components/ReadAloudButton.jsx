import { useState } from "react";
import { speakText, stopSpeaking } from "../utils/speech";
import { useI18n } from "../i18n/I18nContext";
import { IconVolume } from "./Icons";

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
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
          speaking
            ? "bg-rose-50 border-rose-200 text-rose-700"
            : "bg-white border-slate-200 text-slate-700 hover:bg-teal-50 hover:border-teal-200 hover:text-teal-800"
        } ${className}`}
        aria-label={speaking ? t("stopReading") : t("readAloud")}
      >
        <IconVolume className="w-3.5 h-3.5" />
        <span>{speaking ? t("stopReading") : t("readAloud")}</span>
      </button>
      {unavailable && (
        <span className="text-[11px] text-amber-700">{t("voiceUnavailable")}</span>
      )}
    </div>
  );
};
