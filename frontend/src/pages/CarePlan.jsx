import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { medicationsAPI, visitSummariesAPI } from "../services/api";
import { formatFullLocalDate } from "../utils/dates";
import MedicalDisclaimer from "../components/MedicalDisclaimer";
import { ReadAloudButton } from "../components/ReadAloudButton";

const SLOTS = [
  { key: "morning", icon: "🌅", color: "border-amber-300 bg-amber-50/70" },
  { key: "afternoon", icon: "☀️", color: "border-orange-300 bg-orange-50/70" },
  { key: "evening", icon: "🌆", color: "border-indigo-300 bg-indigo-50/70" },
  { key: "bedtime", icon: "🌙", color: "border-slate-300 bg-slate-100/80" },
];

const CarePlan = () => {
  const { activeProfile } = useProfile();
  const { lang, t } = useI18n();

  const [meds, setMeds] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [safetyReport, setSafetyReport] = useState(null);
  const [checkingSafety, setCheckingSafety] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    if (!activeProfile) return;
    setLoading(true);
    setError("");
    try {
      const [medResp, sumResp] = await Promise.all([
        medicationsAPI.list(activeProfile.id, true),
        visitSummariesAPI.list(activeProfile.id),
      ]);
      setMeds(medResp.data.medications || []);
      setSummaries(sumResp.data.summaries || []);
      setSafetyReport(
        (medResp.data.duplicateFlags || []).length > 0
          ? { duplicateFlags: medResp.data.duplicateFlags, labelWarnings: [] }
          : null
      );
    } catch (err) {
      setError(err.response?.data?.error || "Failed to load care plan");
    } finally {
      setLoading(false);
    }
  }, [activeProfile]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleActive = async (med) => {
    if (!activeProfile) return;
    try {
      await medicationsAPI.update(activeProfile.id, med.id, { active: !med.active });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || "Could not update medicine");
    }
  };

  const runSafetyCheck = async () => {
    if (!activeProfile) return;
    setCheckingSafety(true);
    setError("");
    try {
      const { data } = await medicationsAPI.safetyCheck(activeProfile.id);
      setSafetyReport(data);
    } catch (err) {
      setError(err.response?.data?.error || "Safety check failed");
    } finally {
      setCheckingSafety(false);
    }
  };

  const activeMeds = meds.filter((m) => m.active !== false);
  const inactiveMeds = meds.filter((m) => m.active === false);
  const confirmedSummaries = summaries.filter((s) => s.status === "confirmed");
  const allAlerts = [
    ...(safetyReport?.duplicateFlags || []),
    ...(safetyReport?.labelWarnings || []),
  ];

  const slotSummaryText = (slotKey, list) =>
    `${t(slotKey)}: ` +
    list
      .map((m) => `${m.brandName} ${m.strength || ""}, ${t(`food_${m.foodRule}`)}`)
      .join(". ");

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{t("actionPillTitle")}</h1>
          <p className="text-sm sm:text-base text-slate-500 mt-1">{t("actionPillDesc")}</p>
        </div>
        {activeMeds.length > 0 && (
          <button
            type="button"
            onClick={runSafetyCheck}
            disabled={checkingSafety}
            className="btn-secondary flex items-center gap-2 text-sm"
          >
            {checkingSafety && <div className="spinner !h-4 !w-4 !border-2" />}
            <span>🛡️ {checkingSafety ? t("checkingSafety") : t("runSafetyCheck")}</span>
          </button>
        )}
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm" role="alert">{error}</div>}

      {/* Safety Alerts */}
      {safetyReport && (
        <div
          className={`card border-2 space-y-2 ${
            allAlerts.length > 0 ? "border-amber-400 bg-amber-50/60" : "border-emerald-300 bg-emerald-50/50"
          }`}
        >
          <h2 className="font-bold text-gray-800 flex items-center gap-2">
            <span>{allAlerts.length > 0 ? "⚠️" : "✅"}</span>
            <span>{t("safetyAlerts")}</span>
          </h2>
          {allAlerts.length === 0 ? (
            <p className="text-sm text-emerald-800">{t("noSafetyIssues")}</p>
          ) : (
            <div className="space-y-2">
              {allAlerts.map((flag, i) => (
                <div key={i} className="p-3 rounded-xl bg-white border border-amber-300 text-sm text-gray-800">
                  <p className="font-medium">{flag.message}</p>
                  {flag.source && <p className="text-xs text-gray-500 mt-1">{flag.source}</p>}
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-gray-600">{t("safetySourceNote")}</p>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><div className="spinner" /></div>
      ) : activeMeds.length === 0 ? (
        <div className="card text-center py-14 space-y-4">
          <span className="text-5xl block" aria-hidden="true">💊</span>
          <p className="text-gray-700 max-w-md mx-auto">{t("noMedsYet")}</p>
          <Link to="/upload-notes" className="btn-primary inline-block">
            {t("actionScanTitle")}
          </Link>
        </div>
      ) : (
        <>
          {/* Visual Morning / Afternoon / Evening / Bedtime Chart */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {SLOTS.map((slot) => {
              const slotMeds = activeMeds.filter((m) => m.schedule?.[slot.key]);
              return (
                <div key={slot.key} className={`rounded-2xl border-2 p-5 ${slot.color} space-y-3`}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                      <span aria-hidden="true">{slot.icon}</span>
                      <span>{t(slot.key)}</span>
                    </h2>
                    {slotMeds.length > 0 && (
                      <ReadAloudButton text={slotSummaryText(slot.key, slotMeds)} lang={lang} />
                    )}
                  </div>
                  {slotMeds.length === 0 ? (
                    <p className="text-sm text-gray-500">—</p>
                  ) : (
                    <div className="space-y-2.5">
                      {slotMeds.map((med) => (
                        <div key={med.id} className="bg-white rounded-xl p-3.5 shadow-sm border border-white flex flex-col gap-1">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-gray-900">
                                {med.brandName}{" "}
                                {med.strength && <span className="text-medical-blue font-semibold">{med.strength}</span>}
                              </p>
                              {med.genericIngredients?.length > 0 && (
                                <p className="text-xs text-gray-500">{med.genericIngredients.join(" + ")}</p>
                              )}
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-medical-light text-medical-dark flex-shrink-0">
                              {t(`food_${med.foodRule}`)}
                            </span>
                          </div>
                          {med.purposePlain && <p className="text-sm text-gray-700">{med.purposePlain}</p>}
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-xs text-gray-500">
                              {med.durationText || ""}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(med)}
                              className="text-xs text-gray-500 hover:text-red-600 underline"
                            >
                              {t("stopMedicine")}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* As Needed (SOS) */}
          {activeMeds.some((m) => m.asNeeded) && (
            <div className="card space-y-3 border-2 border-purple-200 bg-purple-50/40">
              <h2 className="text-lg font-bold text-purple-900">🟣 {t("asNeeded")}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeMeds
                  .filter((m) => m.asNeeded)
                  .map((med) => (
                    <div key={med.id} className="bg-white rounded-xl p-3.5 border border-purple-100">
                      <p className="font-bold text-gray-900">
                        {med.brandName} <span className="text-purple-700">{med.strength}</span>
                      </p>
                      {med.purposePlain && <p className="text-sm text-gray-700 mt-0.5">{med.purposePlain}</p>}
                    </div>
                  ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Stopped / Previous Meds */}
      {inactiveMeds.length > 0 && (
        <div className="card">
          <button
            type="button"
            onClick={() => setShowInactive((v) => !v)}
            className="w-full flex items-center justify-between font-semibold text-gray-700"
          >
            <span>{t("inactiveMeds")} ({inactiveMeds.length})</span>
            <span>{showInactive ? "▲" : "▼"}</span>
          </button>
          {showInactive && (
            <div className="mt-3 space-y-2">
              {inactiveMeds.map((med) => (
                <div key={med.id} className="p-3 rounded-xl bg-gray-50 flex items-center justify-between text-sm">
                  <span className="text-gray-600">
                    {med.brandName} {med.strength}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(med)}
                    className="text-xs font-semibold text-medical-blue hover:underline"
                  >
                    {t("resumeMedicine")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Confirmed Visit Summaries + Diffs */}
      {confirmedSummaries.length > 0 && (
        <div className="space-y-4">
          {confirmedSummaries.map((sum) => (
            <div key={sum.id} className="card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-bold text-gray-800">{sum.documentName}</h3>
                  <p className="text-xs text-gray-500">
                    {formatFullLocalDate(sum.visitDate || sum.createdAt, lang)}
                  </p>
                </div>
                {sum.patientLocalized?.plainSummary && (
                  <ReadAloudButton
                    text={sum.patientLocalized.plainSummary}
                    lang={sum.patientLocalized.lang || lang}
                  />
                )}
              </div>

              {sum.patientLocalized?.plainSummary && (
                <div className="p-4 rounded-xl bg-medical-light/40 text-gray-800 leading-relaxed">
                  {sum.patientLocalized.plainSummary}
                </div>
              )}

              {sum.medDiffs?.length > 0 && (
                <div>
                  <p className="text-sm font-bold text-gray-800 mb-2">🔄 {t("visitDiffs")}</p>
                  <div className="flex flex-wrap gap-2">
                    {sum.medDiffs.map((d, idx) => (
                      <span
                        key={idx}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                          d.changeType === "added"
                            ? "bg-blue-50 text-blue-800 border-blue-200"
                            : d.changeType === "changed"
                            ? "bg-amber-50 text-amber-900 border-amber-300"
                            : "bg-gray-50 text-gray-600 border-gray-200"
                        }`}
                      >
                        {d.summary}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {sum.patientLocalized?.followUps?.length > 0 && (
                <div>
                  <p className="text-sm font-bold text-gray-800 mb-1.5">📅 {t("followUps")}</p>
                  <ul className="list-disc list-inside text-sm text-gray-700 space-y-1">
                    {sum.patientLocalized.followUps.map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                </div>
              )}

              {sum.patientLocalized?.redFlags?.length > 0 && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200">
                  <p className="text-sm font-bold text-red-800 mb-1">🚨 {t("redFlags")}</p>
                  <ul className="list-disc list-inside text-sm text-red-800 space-y-1">
                    {sum.patientLocalized.redFlags.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}

              {sum.clinicalEn?.summary && (
                <details className="pt-2 border-t border-gray-100">
                  <summary className="text-sm font-semibold text-gray-600 cursor-pointer">
                    🩺 {t("technicalSummary")}
                  </summary>
                  <p className="mt-2 text-sm text-gray-700 bg-gray-50 p-3 rounded-xl">
                    {sum.clinicalEn.diagnosis && <strong>{sum.clinicalEn.diagnosis}: </strong>}
                    {sum.clinicalEn.summary}
                  </p>
                </details>
              )}
            </div>
          ))}
        </div>
      )}

      <MedicalDisclaimer />
    </div>
  );
};

export default CarePlan;
