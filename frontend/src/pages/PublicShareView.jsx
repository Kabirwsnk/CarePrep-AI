import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { publicShareAPI } from "../services/api";

const formatSched = (med) => {
  if (med.asNeeded) return "As needed (SOS)";
  const slots = [];
  if (med.schedule?.morning) slots.push("Morning");
  if (med.schedule?.afternoon) slots.push("Afternoon");
  if (med.schedule?.evening) slots.push("Evening");
  if (med.schedule?.bedtime) slots.push("Bedtime");
  return `${slots.join(" / ") || "Unspecified"}${med.foodRule ? ` • ${med.foodRule.replace(/_/g, " ")}` : ""}`;
};

const PublicShareView = () => {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    publicShareAPI
      .get(token)
      .then((resp) => setData(resp.data))
      .catch((err) => setError(err.response?.data?.error || "This link is invalid or has expired."))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="spinner" />
      </div>
    );
  }

  if (error || !data?.brief) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="card max-w-md text-center space-y-2">
          <span className="text-4xl block">🔒</span>
          <h1 className="text-xl font-bold text-gray-800">Brief Unavailable</h1>
          <p className="text-sm text-gray-600">{error}</p>
        </div>
      </div>
    );
  }

  const { brief, expiresAt } = data;
  return (
    <div className="min-h-screen py-6 px-4">
      <div className="max-w-3xl mx-auto card print-sheet space-y-5 border border-gray-200">
        <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-gray-200">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-medical-blue">
              CarePrep AI — Read-Only Doctor Brief
            </p>
            <h1 className="text-2xl font-bold text-gray-900 mt-0.5">Patient Clinical Snapshot</h1>
          </div>
          <div className="text-right text-xs text-gray-500">
            <p>Expires: {new Date(expiresAt).toLocaleString()}</p>
            <button type="button" onClick={() => window.print()} className="no-print text-medical-blue font-semibold hover:underline mt-1">
              Print / Save PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="p-3 rounded-xl bg-red-50 border border-red-200">
            <strong className="text-red-800">Allergies: </strong>
            {brief.allergies?.length ? brief.allergies.join(", ") : "None recorded"}
          </div>
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
            <strong className="text-medical-dark">Conditions: </strong>
            {brief.conditions?.length ? brief.conditions.join(", ") : "None recorded"}
          </div>
        </div>

        {brief.briefEn?.chiefConcern && (
          <div>
            <h2 className="text-xs font-bold uppercase text-gray-500 mb-1">Chief Concern</h2>
            <p className="text-lg font-semibold text-gray-900">{brief.briefEn.chiefConcern}</p>
          </div>
        )}

        {brief.briefEn?.symptomTimeline && (
          <div>
            <h2 className="text-xs font-bold uppercase text-gray-500 mb-1">Symptom Timeline</h2>
            <p className="text-sm text-gray-800 leading-relaxed">{brief.briefEn.symptomTimeline}</p>
          </div>
        )}

        {brief.duplicateFlags?.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-sm text-amber-900">
            {brief.duplicateFlags.map((f, i) => (
              <p key={i} className="font-medium">⚠️ {f.message}</p>
            ))}
          </div>
        )}

        <div>
          <h2 className="text-xs font-bold uppercase text-gray-500 mb-2">
            Confirmed Active Medications ({brief.activeMeds?.length || 0})
          </h2>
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
                      <td className="p-2 border border-gray-200 font-semibold">{med.brandName} {med.strength}</td>
                      <td className="p-2 border border-gray-200">{med.genericIngredients?.join(" + ") || "—"}</td>
                      <td className="p-2 border border-gray-200">{formatSched(med)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-gray-500">None recorded</p>
          )}
        </div>

        {brief.briefEn?.questionsToAsk?.length > 0 && (
          <div className="p-4 rounded-xl bg-medical-light/40 border border-medical-mint">
            <h2 className="text-sm font-bold text-medical-dark mb-1.5">Patient Questions</h2>
            <ol className="list-decimal list-inside text-sm text-gray-800 space-y-1">
              {brief.briefEn.questionsToAsk.map((q, i) => <li key={i}>{q}</li>)}
            </ol>
          </div>
        )}

        <p className="text-[11px] text-gray-500 pt-2 border-t border-gray-100">
          Shared via expiring read-only link. Contains no account email or login credentials. Patient-prepared organizational summary (not medical diagnosis).
        </p>
      </div>
    </div>
  );
};

export default PublicShareView;
