import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { documentsAPI, visitSummariesAPI } from "../services/api";
import { formatFullLocalDate } from "../utils/dates";
import MedicalDisclaimer from "../components/MedicalDisclaimer";

const ALLOWED_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];

const emptyMed = () => ({
  brandName: "",
  genericIngredients: [],
  strength: "",
  form: "tablet",
  schedule: { morning: false, afternoon: false, evening: false, bedtime: false },
  asNeeded: false,
  foodRule: "after_food",
  durationText: "",
  purposePlain: "",
  instructionsPlain: "",
  confidence: "high",
  uncertaintyNote: "",
  sourceQuote: "",
});

const UploadNotes = () => {
  const { activeProfile } = useProfile();
  const { lang, t } = useI18n();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [scanningId, setScanningId] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Side-by-side review modal state
  const [reviewSummary, setReviewSummary] = useState(null);
  const [reviewMeds, setReviewMeds] = useState([]);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewType, setPreviewType] = useState("");
  const [confirming, setConfirming] = useState(false);

  const loadDocs = useCallback(async () => {
    if (!activeProfile) return;
    setLoading(true);
    try {
      const { data } = await documentsAPI.list(activeProfile.id);
      setDocuments(data.documents || []);
    } catch (err) {
      setError(err.response?.data?.error || "Failed to load documents");
    } finally {
      setLoading(false);
    }
  }, [activeProfile]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const validateFile = (file) => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return "Only PDF, JPG, and PNG files are allowed.";
    }
    if (file.size > 10 * 1024 * 1024) {
      return "File exceeds 10 MB limit.";
    }
    return null;
  };

  const handleUpload = async (file) => {
    if (!file || !activeProfile) return;
    const msg = validateFile(file);
    if (msg) {
      setError(msg);
      return;
    }
    setError("");
    setSuccess("");
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      await documentsAPI.upload(activeProfile.id, fd);
      setSuccess(t("uploadSuccess"));
      await loadDocs();
    } catch (err) {
      setError(err.response?.data?.error || "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const openReviewModal = async (doc, summaryObj = null) => {
    if (!activeProfile) return;
    setError("");
    try {
      let summary = summaryObj;
      if (!summary && doc.summaryId) {
        const { data } = await visitSummariesAPI.get(activeProfile.id, doc.summaryId);
        summary = data.summary;
      }
      if (!summary) return;
      setReviewSummary(summary);
      setReviewMeds((summary.extractedMedications || []).map((m) => ({ ...emptyMed(), ...m })));

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const blobResp = await documentsAPI.fetchFileBlob(activeProfile.id, doc.id);
      const url = URL.createObjectURL(blobResp.data);
      setPreviewUrl(url);
      setPreviewType(doc.fileType);
    } catch (err) {
      setError(err.response?.data?.error || "Could not open review");
    }
  };

  const closeReviewModal = () => {
    setReviewSummary(null);
    setReviewMeds([]);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setPreviewType("");
  };

  const handleScan = async (doc) => {
    if (!activeProfile) return;
    setScanningId(doc.id);
    setError("");
    setSuccess("");
    try {
      const { data } = await documentsAPI.extract(activeProfile.id, doc.id, lang);
      await loadDocs();
      await openReviewModal({ ...doc, summaryId: data.summary.id }, data.summary);
    } catch (err) {
      setError(err.response?.data?.error || "Could not scan document. Please try again.");
      await loadDocs();
    } finally {
      setScanningId(null);
    }
  };

  const handleDelete = async (doc) => {
    if (!activeProfile || !confirm(t("deleteDocConfirm"))) return;
    try {
      await documentsAPI.remove(activeProfile.id, doc.id);
      await loadDocs();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to delete document");
    }
  };

  const updateMedField = (idx, field, value) => {
    setReviewMeds((prev) => prev.map((m, i) => (i === idx ? { ...m, [field]: value } : m)));
  };

  const toggleMedSlot = (idx, slot) => {
    setReviewMeds((prev) =>
      prev.map((m, i) =>
        i === idx ? { ...m, schedule: { ...m.schedule, [slot]: !m.schedule?.[slot] } } : m
      )
    );
  };

  const handleConfirm = async () => {
    if (!activeProfile || !reviewSummary) return;
    setConfirming(true);
    setError("");
    try {
      const cleanedMeds = reviewMeds
        .filter((m) => m.brandName.trim())
        .map((m) => ({
          ...m,
          brandName: m.brandName.trim(),
          genericIngredients: Array.isArray(m.genericIngredients)
            ? m.genericIngredients
            : String(m.genericIngredients || "")
                .split(",")
                .map((x) => x.trim().toLowerCase())
                .filter(Boolean),
        }));
      await visitSummariesAPI.confirm(activeProfile.id, reviewSummary.id, cleanedMeds);
      closeReviewModal();
      setSuccess(t("confirmSuccess"));
      await loadDocs();
      navigate("/care-plan");
    } catch (err) {
      setError(err.response?.data?.error || "Failed to confirm summary");
    } finally {
      setConfirming(false);
    }
  };

  const statusPill = (status) => {
    const styles = {
      uploaded: "bg-gray-100 text-gray-700",
      extracting: "bg-blue-100 text-blue-700",
      needs_review: "bg-amber-100 text-amber-800 border border-amber-300",
      confirmed: "bg-emerald-100 text-emerald-800",
      failed: "bg-red-100 text-red-700",
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${styles[status] || styles.uploaded}`}>
        {t(`status_${status}`) || status}
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{t("uploadTitle")}</h1>
        <p className="text-sm sm:text-base text-slate-500 mt-1">{t("uploadSubtitle")}</p>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm" role="alert">{error}</div>}
      {success && <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">{success}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Zone */}
        <div className="card space-y-5">
          <div
            onDragEnter={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={(e) => { e.preventDefault(); setDragActive(false); }}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.[0]) handleUpload(e.dataTransfer.files[0]);
            }}
            className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all ${
              dragActive ? "border-medical-teal bg-medical-light/50" : "border-gray-300 bg-white/50"
            }`}
          >
            {uploading ? (
              <div className="py-6 flex flex-col items-center gap-3">
                <div className="spinner" />
                <p className="font-medium text-medical-blue">{t("loading")}</p>
              </div>
            ) : (
              <>
                <span className="text-5xl block mb-3" aria-hidden="true">📤</span>
                <p className="font-semibold text-gray-700 mb-4">{t("dropHere")}</p>
                <div className="flex flex-wrap justify-center gap-3">
                  <label className="btn-primary cursor-pointer inline-flex items-center gap-2">
                    <span>📄 {t("chooseFile")}</span>
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(e) => {
                        if (e.target.files?.[0]) handleUpload(e.target.files[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <label className="btn-secondary cursor-pointer inline-flex items-center gap-2">
                    <span>📷 {t("takePhoto")}</span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/jpeg,image/png"
                      capture="environment"
                      onChange={(e) => {
                        if (e.target.files?.[0]) handleUpload(e.target.files[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <p className="text-xs text-gray-500 mt-4">PDF, JPG, PNG • Max 10 MB</p>
              </>
            )}
          </div>
          <MedicalDisclaimer showPrivacy />
        </div>

        {/* Documents List */}
        <div className="card">
          <h2 className="text-lg font-bold text-gray-800 mb-4">{t("yourDocs")}</h2>
          {loading ? (
            <div className="flex justify-center py-10"><div className="spinner" /></div>
          ) : documents.length === 0 ? (
            <p className="text-center text-gray-500 py-10 text-sm">{t("noDocs")}</p>
          ) : (
            <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="text-2xl flex-shrink-0" aria-hidden="true">
                      {doc.fileType === "application/pdf" ? "📄" : "🖼️"}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-800 truncate max-w-[200px] sm:max-w-[260px]">
                        {doc.fileName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        {statusPill(doc.status)}
                        <span className="text-xs text-gray-500">
                          {formatFullLocalDate(doc.createdAt, lang)}
                        </span>
                      </div>
                      {doc.errorMessage && (
                        <p className="text-xs text-red-600 mt-1">{doc.errorMessage}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {(doc.status === "uploaded" || doc.status === "failed") && (
                      <button
                        type="button"
                        onClick={() => handleScan(doc)}
                        disabled={scanningId === doc.id}
                        className="btn-primary text-xs py-2 px-3 flex items-center gap-1.5"
                      >
                        {scanningId === doc.id && <div className="spinner !h-4 !w-4 !border-2" />}
                        <span>{scanningId === doc.id ? t("scanning") : t("scanBtn")}</span>
                      </button>
                    )}
                    {doc.status === "needs_review" && (
                      <button
                        type="button"
                        onClick={() => openReviewModal(doc)}
                        className="px-3 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-white hover:bg-amber-600"
                      >
                        {t("openReview")}
                      </button>
                    )}
                    {doc.status === "confirmed" && (
                      <Link
                        to="/care-plan"
                        className="px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        {t("viewPlan")}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      className="text-gray-500 hover:text-red-600 p-2 rounded-lg hover:bg-red-50"
                      aria-label={`${t("delete")} ${doc.fileName}`}
                      title={t("delete")}
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Side-by-Side Human-in-the-Loop Verification Modal */}
      {reviewSummary && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("reviewTitle")}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-200 flex items-start justify-between gap-4 bg-amber-50/70">
              <div>
                <h2 className="text-xl font-bold text-gray-800">{t("reviewTitle")}</h2>
                <p className="text-sm text-amber-900 mt-0.5">{t("reviewSubtitle")}</p>
              </div>
              <button
                type="button"
                onClick={closeReviewModal}
                className="text-gray-600 hover:text-gray-900 text-2xl leading-none px-2"
                aria-label={t("close")}
              >
                ×
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-gray-200">
              {/* Left: Original Document */}
              <div className="p-4 bg-gray-50 flex flex-col min-h-[280px]">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
                  {t("originalDocument")} — {reviewSummary.documentName}
                </p>
                {previewUrl && previewType === "application/pdf" ? (
                  <iframe
                    src={previewUrl}
                    title={t("originalDocument")}
                    className="w-full flex-1 min-h-[380px] rounded-xl border border-gray-200 bg-white"
                  />
                ) : previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={t("originalDocument")}
                    className="w-full max-h-[540px] object-contain rounded-xl border border-gray-200 bg-white"
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center"><div className="spinner" /></div>
                )}
              </div>

              {/* Right: Editable Extracted Medicines */}
              <div className="p-4 sm:p-5 space-y-4">
                {reviewSummary.patientLocalized?.plainSummary && (
                  <div className="p-3.5 rounded-xl bg-medical-light/40 border border-medical-mint text-sm text-gray-800">
                    <p className="font-semibold text-medical-dark mb-1">{t("plainExplanation")}</p>
                    <p className="leading-relaxed">{reviewSummary.patientLocalized.plainSummary}</p>
                  </div>
                )}

                {!reviewSummary.isReadable && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                    ⚠️ {reviewSummary.readabilityNote || "Part of this document was hard to read. Please verify carefully."}
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-gray-800">{t("currentMeds")} ({reviewMeds.length})</h3>
                  <button
                    type="button"
                    onClick={() => setReviewMeds((prev) => [...prev, emptyMed()])}
                    className="text-xs font-semibold text-medical-blue hover:underline"
                  >
                    {t("addMedicine")}
                  </button>
                </div>

                <div className="space-y-4">
                  {reviewMeds.map((med, idx) => (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-xl border-2 space-y-3 ${
                        med.confidence === "low"
                          ? "border-amber-400 bg-amber-50/40"
                          : "border-emerald-200 bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                            med.confidence === "low"
                              ? "bg-amber-200 text-amber-900"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {med.confidence === "low" ? `⚠️ ${t("lowConfidenceBadge")}` : `✓ ${t("highConfidenceBadge")}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setReviewMeds((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-xs text-red-600 hover:underline"
                        >
                          {t("delete")}
                        </button>
                      </div>

                      {med.uncertaintyNote && (
                        <p className="text-xs text-amber-800 font-medium">{med.uncertaintyNote}</p>
                      )}
                      {med.sourceQuote && (
                        <p className="text-xs text-gray-500 italic bg-gray-100 px-2 py-1 rounded">
                          {t("sourceQuote")} "{med.sourceQuote}"
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-xs font-medium text-gray-600">{t("brandName")}</label>
                          <input
                            type="text"
                            value={med.brandName}
                            onChange={(e) => updateMedField(idx, "brandName", e.target.value)}
                            className="input-field text-sm py-2"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-medium text-gray-600">{t("strength")}</label>
                          <input
                            type="text"
                            value={med.strength}
                            onChange={(e) => updateMedField(idx, "strength", e.target.value)}
                            className="input-field text-sm py-2"
                            placeholder="e.g. 500 mg"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-medium text-gray-600">{t("genericIngredients")}</label>
                        <input
                          type="text"
                          value={
                            Array.isArray(med.genericIngredients)
                              ? med.genericIngredients.join(", ")
                              : med.genericIngredients
                          }
                          onChange={(e) =>
                            updateMedField(
                              idx,
                              "genericIngredients",
                              e.target.value.split(",").map((s) => s.trim())
                            )
                          }
                          className="input-field text-sm py-1.5"
                          placeholder="e.g. acetaminophen, pantoprazole"
                        />
                      </div>

                      <div>
                        <p className="text-xs font-medium text-gray-600 mb-1.5">{t("timingLabel")}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {["morning", "afternoon", "evening", "bedtime"].map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => toggleMedSlot(idx, slot)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                                med.schedule?.[slot]
                                  ? "bg-medical-blue text-white border-medical-blue"
                                  : "bg-gray-50 text-gray-600 border-gray-200"
                              }`}
                            >
                              {t(slot)}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => updateMedField(idx, "asNeeded", !med.asNeeded)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                              med.asNeeded
                                ? "bg-purple-600 text-white border-purple-600"
                                : "bg-gray-50 text-gray-600 border-gray-200"
                            }`}
                          >
                            {t("asNeeded")}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <select
                          value={med.foodRule}
                          onChange={(e) => updateMedField(idx, "foodRule", e.target.value)}
                          className="input-field text-sm py-1.5"
                        >
                          {["before_food", "with_food", "after_food", "any"].map((f) => (
                            <option key={f} value={f}>{t(`food_${f}`)}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={med.durationText}
                          onChange={(e) => updateMedField(idx, "durationText", e.target.value)}
                          className="input-field text-sm py-1.5"
                          placeholder={t("duration")}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-gray-200 flex flex-wrap items-center justify-end gap-3 bg-gray-50">
              <button type="button" onClick={closeReviewModal} className="btn-secondary">
                {t("cancel")}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={confirming}
                className="btn-primary flex items-center gap-2"
              >
                {confirming && <div className="spinner !h-4 !w-4 !border-2" />}
                <span>{confirming ? t("confirming") : t("confirmSaveBtn")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UploadNotes;
