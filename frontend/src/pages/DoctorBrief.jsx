import { useCallback, useEffect, useState } from "react";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { briefsAPI } from "../services/api";
import { formatFullLocalDate } from "../utils/dates";
import MedicalDisclaimer from "../components/MedicalDisclaimer";
import QrCodeSvg from "../components/QrCodeSvg";
import { ReadAloudButton } from "../components/ReadAloudButton";

const formatScheduleSummary = (med) => {
  if (med.asNeeded) return "As needed (SOS)";
  const parts = [];
  if (med.schedule?.morning) parts.push("Morning");
  if (med.schedule?.afternoon) parts.push("Afternoon");
  if (med.schedule?.evening) parts.push("Evening");
  if (med.schedule?.bedtime) parts.push("Bedtime");
  const food = med.foodRule ? med.foodRule.replace(/_/g, " ") : "";
  return [parts.join(" / ") || "Schedule unspecified", food].filter(Boolean).join(" • ");
};

const DoctorBrief = () => {
  const { activeProfile } = useProfile();
  const { lang, t } = useI18n();

  const [brief, setBrief] = useState(null);
  const [viewMode, setViewMode] = useState("doctor"); // "doctor" | "patient"
  const [generating, setGenerating] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [shareResult, setShareResult] = useState(null);
  const [shares, setShares] = useState([]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const loadShares = useCallback(async () => {
    if (!activeProfile) return;
    try {
      const { data } = await briefsAPI.listShares(activeProfile.id);
      setShares(data.shares || []);
    } catch {
      // non-fatal
    }
  }, [activeProfile]);

  useEffect(() => {
    setBrief(null);
    setShareResult(null);
    loadShares();
  }, [activeProfile?.id, loadShares]);

  const handleGenerate = async () => {
    if (!activeProfile) return;
    setGenerating(true);
    setError("");
    setShareResult(null);
    try {
      const { data } = await briefsAPI.generate(activeProfile.id, lang);
      setBrief(data.brief);
    } catch (err) {
      setError(err.response?.data?.error || "Could not generate brief. Log a symptom or confirm a medicine first.");
    } finally {
      setGenerating(false);
    }
  };

  const handleCreateQr = async () => {
    if (!activeProfile || !brief) return;
    setCreatingLink(true);
    setError("");
    try {
      const { data } = await briefsAPI.createShare(activeProfile.id, brief, 24);
      setShareResult(data);
      await loadShares();
    } catch (err) {
      setError(err.response?.data?.error || "Could not create share link");
    } finally {
      setCreatingLink(false);
    }
  };

  const handleRevoke = async (shareId) => {
    if (!activeProfile) return;
    try {
      await briefsAPI.revokeShare(activeProfile.id, shareId);
      if (shareResult?.shareId === shareId) setShareResult(null);
      await loadShares();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to revoke link");
    }
  };

  const handleCopy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const activeText = viewMode === "doctor" ? brief?.briefEn : brief?.briefLocalized;
  const activeLang = viewMode === "doctor" ? "en" : brief?.briefLocalized?.lang || lang;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="no-print flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{t("briefTitle")}</h1>
          <p className="text-sm sm:text-base text-slate-500 mt-1">{t("briefSubtitle")}</p>
        </div>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          className="btn-primary flex items-center gap-2"
        >
          {generating && <div className="spinner !h-4 !w-4 !border-2" />}
          <span>{generating ? t("generatingBrief") : t("generateBrief")}</span>
        </button>
      </div>

      {error && <div className="no-print p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm" role="alert">{error}</div>}

      {brief && (
        <>
          {/* Controls */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex bg-white/80 p-1 rounded-xl border border-gray-200 shadow-sm">
              <button
                type="button"
                onClick={() => setViewMode("doctor")}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  viewMode === "doctor" ? "bg-medical-blue text-white" : "text-gray-600"
                }`}
              >
                {t("doctorView")}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("patient")}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  viewMode === "patient" ? "bg-medical-blue text-white" : "text-gray-600"
                }`}
              >
                {t("patientView")}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeText && (
                <ReadAloudButton
                  text={`${activeText.chiefConcern}. ${activeText.symptomTimeline}. ${(activeText.questionsToAsk || []).join(". ")}`}
                  lang={activeLang}
                />
              )}
              <button type="button" onClick={() => window.print()} className="btn-secondary text-sm py-2">
                🖨️ {t("printBrief")}
              </button>
              <button
                type="button"
                onClick={handleCreateQr}
                disabled={creatingLink}
                className="btn-primary text-sm py-2"
              >
                {creatingLink ? t("loading") : `📱 ${t("createQrLink")}`}
              </button>
            </div>
          </div>

          {/* QR Share Panel */}
          {shareResult && (
            <div className="no-print card border-2 border-medical-teal flex flex-col sm:flex-row items-center gap-5">
              <QrCodeSvg value={shareResult.shareUrl} size={172} label="Doctor Brief QR code" />
              <div className="space-y-2 text-center sm:text-left min-w-0">
                <p className="font-bold text-gray-800">Doctor can scan this — no login required</p>
                <p className="text-xs text-gray-500 break-all bg-gray-100 p-2 rounded-lg">
                  {shareResult.shareUrl}
                </p>
                <p className="text-xs text-gray-600">
                  {t("linkExpires")}: {new Date(shareResult.expiresAt).toLocaleString()}
                </p>
                <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                  <button type="button" onClick={() => handleCopy(shareResult.shareUrl)} className="btn-secondary text-xs py-1.5 px-3">
                    {copied ? t("linkCopied") : t("copyLink")}
                  </button>
                  <button type="button" onClick={() => handleRevoke(shareResult.shareId)} className="text-xs font-semibold text-red-600 px-3 py-1.5 rounded-xl border border-red-200 hover:bg-red-50">
                    {t("revokeLink")}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 1-Page Printable Doctor Brief */}
          <div className="card print-sheet space-y-5 border-2 border-gray-200">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-gray-200">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-medical-blue">
                  CarePrep AI — Pre-Visit Patient Brief
                </p>
                <h2 className="text-2xl font-bold text-gray-900 mt-0.5">
                  {viewMode === "doctor" ? "Patient Clinical Snapshot" : t("briefTitle")}
                </h2>
              </div>
              <div className="text-right text-xs text-gray-500">
                <p>{formatFullLocalDate(brief.generatedAt, viewMode === "doctor" ? "en" : lang)}</p>
                <p className="capitalize">Profile: {brief.relation}</p>
              </div>
            </div>

            {/* Allergies & Conditions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                <span className="font-bold text-red-800">{t("allergiesLabel")}: </span>
                <span className="text-red-900">
                  {brief.allergies?.length > 0 ? brief.allergies.join(", ") : t("noneRecorded")}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                <span className="font-bold text-medical-dark">{t("conditionsLabel")}: </span>
                <span className="text-gray-800">
                  {brief.conditions?.length > 0 ? brief.conditions.join(", ") : t("noneRecorded")}
                </span>
              </div>
            </div>

            {activeText?.chiefConcern && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">
                  {t("chiefConcern")}
                </h3>
                <p className="text-lg font-semibold text-gray-900">{activeText.chiefConcern}</p>
              </div>
            )}

            {activeText?.symptomTimeline && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">
                  {t("symptomTimeline")}
                </h3>
                <p className="text-sm text-gray-800 leading-relaxed">{activeText.symptomTimeline}</p>
              </div>
            )}

            {/* Duplicate ingredient flags */}
            {brief.duplicateFlags?.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-sm text-amber-900">
                {brief.duplicateFlags.map((f, i) => (
                  <p key={i} className="font-medium">⚠️ {f.message}</p>
                ))}
              </div>
            )}

            {/* Structured Medications Table */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">
                {t("currentMeds")} ({brief.activeMeds?.length || 0})
              </h3>
              {brief.activeMeds?.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-gray-100 text-left text-xs uppercase text-gray-600">
                        <th className="p-2 border border-gray-200">Medicine</th>
                        <th className="p-2 border border-gray-200">Generic</th>
                        <th className="p-2 border border-gray-200">Schedule</th>
                      </tr>
                    </thead>
                    <tbody>
                      {brief.activeMeds.map((med, i) => (
                        <tr key={i}>
                          <td className="p-2 border border-gray-200 font-semibold text-gray-900">
                            {med.brandName} {med.strength}
                          </td>
                          <td className="p-2 border border-gray-200 text-gray-700">
                            {med.genericIngredients?.join(" + ") || "—"}
                          </td>
                          <td className="p-2 border border-gray-200 text-gray-700">
                            {formatScheduleSummary(med)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-gray-500">{t("noneRecorded")}</p>
              )}
            </div>

            {/* Recent Logged Symptoms */}
            {brief.symptoms?.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">
                  Recent Logged Symptoms
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm text-gray-800">
                  {brief.symptoms.slice(0, 8).map((s, i) => (
                    <li key={i} className="p-2 rounded-lg bg-gray-50 border border-gray-100">
                      <span className="font-semibold">{s.label}</span> ({s.severity}/10) —{" "}
                      <span className="text-gray-500">{s.date}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Questions */}
            {activeText?.questionsToAsk?.length > 0 && (
              <div className="p-4 rounded-xl bg-medical-light/40 border border-medical-mint">
                <h3 className="text-sm font-bold text-medical-dark mb-2">
                  {t("questionsToAsk")}
                </h3>
                <ol className="list-decimal list-inside text-sm text-gray-800 space-y-1">
                  {activeText.questionsToAsk.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ol>
              </div>
            )}

            <p className="text-[11px] text-gray-500 pt-2 border-t border-gray-100">
              Patient-prepared organizational summary (not a medical diagnosis). Confirmed by patient/caregiver before sharing.
            </p>
          </div>
        </>
      )}

      {/* Active Share Links Management */}
      {shares.filter((s) => !s.revoked && !s.expired).length > 0 && (
        <div className="no-print card space-y-2">
          <h3 className="font-bold text-gray-800 text-sm">{t("activeLinks")}</h3>
          {shares
            .filter((s) => !s.revoked && !s.expired)
            .map((s) => (
              <div key={s.shareId} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-gray-50">
                <span className="text-gray-600">
                  {t("linkExpires")}: {new Date(s.expiresAt).toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => handleRevoke(s.shareId)}
                  className="text-red-600 font-semibold hover:underline"
                >
                  {t("revokeLink")}
                </button>
              </div>
            ))}
        </div>
      )}

      <div className="no-print">
        <MedicalDisclaimer compact />
      </div>
    </div>
  );
};

export default DoctorBrief;
