import { useEffect, useRef, useState } from "react";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Filler,
} from "chart.js";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { COMMON_SYMPTOM_CHIPS, TRIGGER_CHIPS } from "../i18n/translations";
import { medicationsAPI, symptomsAPI } from "../services/api";
import { formatFullLocalDate, formatShortLocalDate, todayLocalISO } from "../utils/dates";
import { isSpeechRecognitionSupported, startListening } from "../utils/speech";
import MedicalDisclaimer from "../components/MedicalDisclaimer";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler);

const BODY_AREAS = [
  { key: "head", icon: "🧠" },
  { key: "eyes_ears", icon: "👁️" },
  { key: "throat_neck", icon: "🗣️" },
  { key: "chest", icon: "🫁" },
  { key: "stomach", icon: "🤢" },
  { key: "back", icon: "🧍" },
  { key: "joints_limbs", icon: "🦵" },
  { key: "skin", icon: "🩹" },
  { key: "whole_body", icon: "🌡️" },
  { key: "other", icon: "➕" },
];

const DURATIONS = ["dur_today", "dur_2_3_days", "dur_1_week", "dur_2_plus_weeks", "dur_1_month_plus"];

const SEVERITY_FACE = (n) => {
  if (n <= 2) return "🙂";
  if (n <= 4) return "😐";
  if (n <= 6) return "😕";
  if (n <= 8) return "😣";
  return "😫";
};

const Symptoms = () => {
  const { activeProfile } = useProfile();
  const { lang, t } = useI18n();
  const [symptoms, setSymptoms] = useState([]);
  const [activeMeds, setActiveMeds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Guided check-in state
  const [bodyArea, setBodyArea] = useState("whole_body");
  const [symptomKey, setSymptomKey] = useState("");
  const [label, setLabel] = useState("");
  const [severity, setSeverity] = useState(5);
  const [duration, setDuration] = useState("dur_2_3_days");
  const [triggers, setTriggers] = useState([]);
  const [notes, setNotes] = useState("");
  const [recordedAt, setRecordedAt] = useState(todayLocalISO());
  const [source, setSource] = useState("tap");
  const [listeningField, setListeningField] = useState(null);
  const recognitionRef = useRef(null);

  const loadData = async () => {
    if (!activeProfile) return;
    setLoading(true);
    setError("");
    try {
      const [symResp, medResp] = await Promise.all([
        symptomsAPI.list(activeProfile.id),
        medicationsAPI.list(activeProfile.id, false),
      ]);
      setSymptoms(symResp.data.symptoms || []);
      setActiveMeds(medResp.data.medications || []);
    } catch (err) {
      setError(err.response?.data?.error || "Failed to load symptoms");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    return () => recognitionRef.current?.stop?.();
  }, [activeProfile?.id]);

  const handleChipClick = (chip) => {
    setSymptomKey(chip.key);
    setLabel(chip[lang] || chip.en);
    setBodyArea(chip.bodyArea);
    setSource("tap");
  };

  const toggleTrigger = (key) => {
    setTriggers((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleVoice = (field) => {
    if (listeningField) {
      recognitionRef.current?.stop?.();
      setListeningField(null);
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setError(t("micUnavailable"));
      return;
    }
    setError("");
    setListeningField(field);
    recognitionRef.current = startListening({
      lang,
      onResult: (text) => {
        if (field === "label") {
          setLabel(text);
          setSymptomKey("");
          setSource("voice");
        } else {
          setNotes((prev) => (prev ? `${prev} ${text}` : text));
          setSource("voice");
        }
      },
      onError: (code) => {
        if (code === "unsupported") setError(t("micUnavailable"));
        setListeningField(null);
      },
      onEnd: () => setListeningField(null),
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!activeProfile || !label.trim()) return;
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const triggerLabels = triggers.map((k) => {
        const chip = TRIGGER_CHIPS.find((c) => c.key === k);
        return chip ? chip.en : k;
      });
      await symptomsAPI.add(activeProfile.id, {
        symptomKey,
        label: label.trim(),
        bodyArea,
        severity,
        duration: t(duration),
        triggers: triggerLabels,
        notes: notes.trim(),
        source,
        lang,
        recordedAt,
      });
      setSuccess(t("symptomSaved"));
      setLabel("");
      setSymptomKey("");
      setNotes("");
      setTriggers([]);
      setSeverity(5);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to save symptom");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!activeProfile || !confirm(t("deleteSymptomConfirm"))) return;
    try {
      await symptomsAPI.remove(activeProfile.id, id);
      setSymptoms((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err.response?.data?.error || "Failed to delete symptom");
    }
  };

  // Sort chronologically for chart (oldest -> newest)
  const chronological = [...symptoms].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)).slice(-14);
  const medStartDates = new Set(activeMeds.map((m) => m.startDate).filter(Boolean));

  const chartData = {
    labels: chronological.map((s) => {
      const base = formatShortLocalDate(s.recordedAt, lang);
      return medStartDates.has(s.recordedAt) ? `${base} 💊` : base;
    }),
    datasets: [
      {
        label: t("severityTrend"),
        data: chronological.map((s) => s.severity),
        fill: true,
        backgroundColor: "rgba(0, 119, 182, 0.12)",
        borderColor: "rgba(0, 119, 182, 1)",
        borderWidth: 3,
        tension: 0.35,
        pointBackgroundColor: chronological.map((s) =>
          s.severity >= 7 ? "#dc2626" : s.severity >= 4 ? "#d97706" : "#059669"
        ),
        pointBorderColor: "#fff",
        pointBorderWidth: 2,
        pointRadius: 6,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      y: { min: 0, max: 10, ticks: { stepSize: 2 } },
      x: { grid: { display: false } },
    },
    plugins: {
      legend: { display: false },
    },
  };

  const severityBadge = (val) =>
    val <= 3 ? "severity-low" : val <= 6 ? "severity-medium" : "severity-high";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{t("checkInTitle")}</h1>
        <p className="text-sm sm:text-base text-slate-500 mt-1">{t("checkInSubtitle")}</p>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm" role="alert">{error}</div>}
      {success && <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">{success}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Guided Intake Form */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 card space-y-6">
          {/* Step 1: Body area */}
          <div>
            <p className="font-semibold text-gray-800 mb-2.5">{t("whereHurts")}</p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {BODY_AREAS.map((area) => (
                <button
                  key={area.key}
                  type="button"
                  onClick={() => setBodyArea(area.key)}
                  className={`p-2.5 rounded-xl border text-center transition-all text-xs sm:text-sm font-medium ${
                    bodyArea === area.key
                      ? "bg-medical-blue text-white border-medical-blue shadow"
                      : "bg-white border-gray-200 text-gray-700 hover:bg-medical-light/40"
                  }`}
                >
                  <span className="block text-lg mb-0.5" aria-hidden="true">{area.icon}</span>
                  <span>{t(`body_${area.key}`)}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Step 2: Symptom chips + voice */}
          <div>
            <p className="font-semibold text-gray-800 mb-2.5">{t("whatSymptom")}</p>
            <div className="flex flex-wrap gap-2 mb-3">
              {COMMON_SYMPTOM_CHIPS.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => handleChipClick(chip)}
                  className={`px-3 py-1.5 rounded-full text-sm border font-medium transition-colors ${
                    symptomKey === chip.key
                      ? "bg-medical-teal text-white border-medical-teal"
                      : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-medical-light/50"
                  }`}
                >
                  {chip[lang] || chip.en}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={label}
                onChange={(e) => {
                  setLabel(e.target.value);
                  setSymptomKey("");
                  setSource("text");
                }}
                className="input-field flex-1"
                placeholder={t("customSymptomPlaceholder")}
                required
              />
              <button
                type="button"
                onClick={() => handleVoice("label")}
                className={`px-4 rounded-xl border-2 font-medium flex-shrink-0 transition-colors ${
                  listeningField === "label"
                    ? "bg-red-50 border-red-400 text-red-700 animate-pulse"
                    : "bg-white border-medical-teal text-medical-blue hover:bg-medical-light/40"
                }`}
                aria-label={listeningField === "label" ? t("stopListening") : t("speak")}
              >
                {listeningField === "label" ? "⏹️" : "🎤"}
              </button>
            </div>
            {listeningField && (
              <p className="text-xs text-red-600 mt-1.5 font-medium">{t("listening")}</p>
            )}
          </div>

          {/* Step 3: Severity */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="font-semibold text-gray-800">{t("howBad")}</p>
              <span className={`px-3 py-1 rounded-full text-sm font-bold border ${severityBadge(severity)}`}>
                {SEVERITY_FACE(severity)} {severity}/10
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={severity}
              onChange={(e) => setSeverity(Number(e.target.value))}
              className="w-full h-3 bg-gray-200 rounded-lg accent-medical-blue cursor-pointer"
              aria-label={t("howBad")}
            />
            <div className="flex justify-between text-xs text-gray-500 mt-1">
              <span>1 — {t("mild")}</span>
              <span>5 — {t("moderate")}</span>
              <span>10 — {t("severe")}</span>
            </div>
          </div>

          {/* Step 4: Duration + Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p className="font-semibold text-gray-800 mb-2">{t("sinceWhen")}</p>
              <div className="flex flex-wrap gap-1.5">
                {DURATIONS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDuration(key)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                      duration === key
                        ? "bg-medical-blue text-white border-medical-blue"
                        : "bg-gray-50 text-gray-700 border-gray-200"
                    }`}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block font-semibold text-gray-800 mb-2">Date</label>
              <input
                type="date"
                value={recordedAt}
                onChange={(e) => setRecordedAt(e.target.value)}
                className="input-field"
                required
              />
            </div>
          </div>

          {/* Step 5: Triggers + Notes */}
          <div>
            <p className="font-semibold text-gray-800 mb-2">{t("triggersLabel")}</p>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {TRIGGER_CHIPS.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => toggleTrigger(chip.key)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                    triggers.includes(chip.key)
                      ? "bg-amber-100 text-amber-900 border-amber-400"
                      : "bg-white text-gray-600 border-gray-200"
                  }`}
                >
                  {chip[lang] || chip.en}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input-field min-h-[72px] resize-none flex-1"
                placeholder={t("notesPlaceholder")}
              />
              <button
                type="button"
                onClick={() => handleVoice("notes")}
                className={`px-3 rounded-xl border-2 self-stretch transition-colors ${
                  listeningField === "notes"
                    ? "bg-red-50 border-red-400 text-red-700 animate-pulse"
                    : "bg-white border-gray-200 text-medical-blue hover:bg-medical-light/40"
                }`}
                aria-label={t("speak")}
              >
                {listeningField === "notes" ? "⏹️" : "🎤"}
              </button>
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? t("loading") : t("logSymptomBtn")}
          </button>
        </form>

        {/* Timeline + History */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card">
            <h2 className="text-lg font-bold text-gray-800 mb-3">{t("severityTrend")}</h2>
            {chronological.length > 0 ? (
              <>
                <div className="h-52">
                  <Line data={chartData} options={chartOptions} />
                </div>
                {activeMeds.length > 0 && (
                  <p className="text-xs text-gray-500 mt-2">
                    💊 = active medicine start date overlaid on timeline
                  </p>
                )}
              </>
            ) : (
              <div className="h-40 flex items-center justify-center text-gray-400 text-sm">
                {t("noSymptoms")}
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="text-lg font-bold text-gray-800 mb-3">{t("recentSymptoms")}</h2>
            {loading ? (
              <div className="flex justify-center py-8"><div className="spinner" /></div>
            ) : symptoms.length === 0 ? (
              <p className="text-sm text-gray-500 py-6 text-center">{t("noSymptoms")}</p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {symptoms.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-gray-50 border border-gray-100 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${severityBadge(s.severity)}`}>
                          {s.severity}/10
                        </span>
                        <span className="font-semibold text-gray-800 break-words">{s.label}</span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {formatFullLocalDate(s.recordedAt, lang)}
                        {s.duration ? ` • ${s.duration}` : ""}
                      </p>
                      {s.notes && <p className="text-xs text-gray-600 mt-1">{s.notes}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id)}
                      className="text-gray-500 hover:text-red-600 p-2 rounded-lg hover:bg-red-50 flex-shrink-0"
                      aria-label={`${t("delete")} ${s.label}`}
                      title={t("delete")}
                    >
                      🗑️
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <MedicalDisclaimer compact />
        </div>
      </div>
    </div>
  );
};

export default Symptoms;
