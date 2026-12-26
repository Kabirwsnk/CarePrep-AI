import { useI18n } from "../i18n/I18nContext";
import { IconAlert } from "./Icons";

const MedicalDisclaimer = ({ compact = false, showPrivacy = false }) => {
  const { t } = useI18n();

  if (compact) {
    return (
      <div className="bg-amber-50/75 border border-amber-200/80 rounded-xl px-3.5 py-2 text-xs text-amber-900 flex items-start gap-2">
        <IconAlert className="w-3.5 h-3.5 text-amber-600 mt-0.5 flex-shrink-0" />
        <span>{t("disclaimerCompact")}</span>
      </div>
    );
  }

  return (
    <div className="disclaimer animate-fade-in" role="note">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0 mt-0.5">
          <IconAlert className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h4 className="font-semibold text-amber-950 text-sm">{t("disclaimerTitle")}</h4>
          <p className="text-amber-900/90 text-xs sm:text-sm leading-relaxed">{t("disclaimerBody")}</p>
          <p className="text-rose-700 text-xs font-medium">{t("emergencyNote")}</p>
          {showPrivacy && (
            <p className="text-slate-600 text-xs pt-1">{t("privacyNotice")}</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default MedicalDisclaimer;
