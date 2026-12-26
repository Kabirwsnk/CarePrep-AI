import { useI18n } from "../i18n/I18nContext";

const MedicalDisclaimer = ({ compact = false, showPrivacy = false }) => {
  const { t } = useI18n();

  if (compact) {
    return (
      <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-3.5 py-2 text-xs text-amber-900 flex items-start gap-2">
        <span aria-hidden="true">⚠️</span>
        <span>{t("disclaimerCompact")}</span>
      </div>
    );
  }

  return (
    <div className="disclaimer animate-fade-in" role="note">
      <div className="flex items-start gap-3">
        <span className="text-xl flex-shrink-0" aria-hidden="true">⚠️</span>
        <div className="space-y-1">
          <h4 className="font-semibold text-amber-900">{t("disclaimerTitle")}</h4>
          <p className="text-amber-800 text-sm leading-relaxed">{t("disclaimerBody")}</p>
          <p className="text-red-700 text-xs font-medium">{t("emergencyNote")}</p>
          {showPrivacy && (
            <p className="text-gray-600 text-xs pt-1">{t("privacyNotice")}</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default MedicalDisclaimer;
