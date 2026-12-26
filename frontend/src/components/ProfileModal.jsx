import { useEffect, useState } from "react";
import { useI18n } from "../i18n/I18nContext";
import { LANGUAGES } from "../i18n/translations";

const RELATIONS = ["self", "mother", "father", "spouse", "child", "other"];

const ProfileModal = ({ open, mode = "create", initialProfile = null, onClose, onSave, onDelete }) => {
  const { t } = useI18n();
  const [displayName, setDisplayName] = useState("");
  const [relation, setRelation] = useState("mother");
  const [preferredLang, setPreferredLang] = useState("en");
  const [accessibilityMode, setAccessibilityMode] = useState("standard");
  const [allergiesText, setAllergiesText] = useState("");
  const [conditionsText, setConditionsText] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (mode === "edit" && initialProfile) {
      setDisplayName(initialProfile.displayName || "");
      setRelation(initialProfile.relation || "self");
      setPreferredLang(initialProfile.preferredLang || "en");
      setAccessibilityMode(initialProfile.accessibilityMode || "standard");
      setAllergiesText((initialProfile.allergies || []).join(", "));
      setConditionsText((initialProfile.conditions || []).join(", "));
      setEmergencyContact(initialProfile.emergencyContact || "");
    } else {
      setDisplayName("");
      setRelation("mother");
      setPreferredLang("hi");
      setAccessibilityMode("simple_large");
      setAllergiesText("");
      setConditionsText("");
      setEmergencyContact("");
    }
  }, [open, mode, initialProfile]);

  if (!open) return null;

  const parseList = (str) =>
    str
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave({
        displayName: displayName.trim(),
        relation,
        preferredLang,
        accessibilityMode,
        allergies: parseList(allergiesText),
        conditions: parseList(conditionsText),
        emergencyContact: emergencyContact.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "edit" ? t("editProfile") : t("addProfile")}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 animate-fade-in">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-800">
            {mode === "edit" ? t("editProfile") : t("addProfile")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-500 hover:text-gray-800 text-2xl leading-none px-2"
            aria-label={t("close")}
          >
            ×
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t("profileName")}</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="input-field"
              placeholder="e.g., Mom / Aai / Rahul"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t("relation")}</label>
              <select
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                className="input-field"
              >
                {RELATIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {t(`relation_${rel}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t("preferredLanguage")}</label>
              <select
                value={preferredLang}
                onChange={(e) => setPreferredLang(e.target.value)}
                className="input-field"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-3 p-3 rounded-xl bg-medical-light/40 border border-medical-mint cursor-pointer">
            <input
              type="checkbox"
              checked={accessibilityMode === "simple_large"}
              onChange={(e) =>
                setAccessibilityMode(e.target.checked ? "simple_large" : "standard")
              }
              className="w-5 h-5 accent-medical-blue"
            />
            <span className="text-sm font-medium text-gray-800">{t("simpleMode")}</span>
          </label>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t("allergies")}</label>
            <input
              type="text"
              value={allergiesText}
              onChange={(e) => setAllergiesText(e.target.value)}
              className="input-field"
              placeholder="e.g., Penicillin, Sulfa drugs"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t("conditions")}</label>
            <input
              type="text"
              value={conditionsText}
              onChange={(e) => setConditionsText(e.target.value)}
              className="input-field"
              placeholder="e.g., Diabetes, High BP"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t("emergencyContact")}</label>
            <input
              type="text"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              className="input-field"
              placeholder="Name & phone (kept private, not sent to AI)"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-gray-100">
            {mode === "edit" && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  if (confirm(`Delete profile "${initialProfile?.displayName}" and all its records?`)) {
                    try {
                      await onDelete(initialProfile.id);
                      onClose();
                    } catch (err) {
                      setError(err.response?.data?.error || "Could not delete profile");
                    }
                  }
                }}
                className="text-sm text-red-600 hover:text-red-800 font-medium px-2 py-1"
              >
                {t("delete")}
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="btn-secondary">
                {t("cancel")}
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? t("loading") : t("save")}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProfileModal;
