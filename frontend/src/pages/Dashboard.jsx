import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { profilesAPI } from "../services/api";
import MedicalDisclaimer from "../components/MedicalDisclaimer";

const Dashboard = () => {
  const { activeProfile, loadingProfiles, profileError } = useProfile();
  const { t } = useI18n();
  const [stats, setStats] = useState(null);

  useEffect(() => {
    let cancelled = false;
    if (!activeProfile) return;
    profilesAPI
      .stats(activeProfile.id)
      .then(({ data }) => {
        if (!cancelled) setStats(data);
      })
      .catch(() => {
        if (!cancelled) setStats(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProfile]);

  const actions = [
    {
      title: t("actionCheckInTitle"),
      desc: t("actionCheckInDesc"),
      icon: "📋",
      path: "/symptoms",
      accent: "from-emerald-500 to-teal-600",
    },
    {
      title: t("actionBriefTitle"),
      desc: t("actionBriefDesc"),
      icon: "🩺",
      path: "/doctor-brief",
      accent: "from-medical-blue to-medical-teal",
    },
    {
      title: t("actionScanTitle"),
      desc: t("actionScanDesc"),
      icon: "📸",
      path: "/upload-notes",
      accent: "from-indigo-500 to-purple-600",
    },
    {
      title: t("actionPillTitle"),
      desc: t("actionPillDesc"),
      icon: "💊",
      path: "/care-plan",
      accent: "from-orange-500 to-rose-500",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="animate-fade-in">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">
            {t("welcomeBack")},{" "}
            <span className="text-medical-blue">
              {activeProfile?.displayName || "..."}
            </span>
            !
          </h1>
          {activeProfile && (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-medical-light text-medical-dark">
              {t(`relation_${activeProfile.relation}`)}
            </span>
          )}
        </div>
        <p className="text-gray-600">{t("dashboardSubtitle")}</p>
      </div>

      {profileError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {profileError}
        </div>
      )}

      {/* Pending confirmation banner */}
      {stats?.pendingReviewsCount > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-2xl" aria-hidden="true">📝</span>
            <p className="text-sm sm:text-base font-medium text-amber-900">
              {t("pendingBanner")} ({stats.pendingReviewsCount})
            </p>
          </div>
          <Link to="/upload-notes" className="btn-primary text-sm">
            {t("reviewNow")}
          </Link>
        </div>
      )}

      {/* Live Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: t("statSymptoms"), value: stats?.symptomsCount, icon: "📊", bg: "bg-teal-50 text-teal-700" },
          { label: t("statDocs"), value: stats?.documentsCount, icon: "📄", bg: "bg-blue-50 text-blue-700" },
          { label: t("statActiveMeds"), value: stats?.activeMedsCount, icon: "💊", bg: "bg-purple-50 text-purple-700" },
          { label: t("statPendingReviews"), value: stats?.pendingReviewsCount, icon: "⏳", bg: "bg-amber-50 text-amber-700" },
        ].map((item) => (
          <div key={item.label} className="card flex items-center justify-between gap-2">
            <div>
              <p className="text-xs sm:text-sm text-gray-500 font-medium">{item.label}</p>
              <p className="text-2xl sm:text-3xl font-bold text-gray-800 mt-1">
                {loadingProfiles || stats === null ? "–" : item.value}
              </p>
            </div>
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0 ${item.bg}`}>
              <span aria-hidden="true">{item.icon}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Core 4 Actions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {actions.map((action) => (
          <Link
            key={action.path}
            to={action.path}
            className="card-interactive flex items-start gap-4 group"
          >
            <div
              className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${action.accent} flex items-center justify-center text-2xl text-white shadow-md flex-shrink-0 group-hover:scale-105 transition-transform`}
            >
              <span aria-hidden="true">{action.icon}</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-gray-800 group-hover:text-medical-blue transition-colors">
                {action.title}
              </h2>
              <p className="text-sm text-gray-600 mt-1 leading-relaxed">{action.desc}</p>
            </div>
          </Link>
        ))}
      </div>

      {/* Allergy / Condition Snapshot */}
      {activeProfile && (activeProfile.allergies?.length > 0 || activeProfile.conditions?.length > 0) && (
        <div className="card grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-red-700 mb-1.5">
              {t("allergiesLabel")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {activeProfile.allergies?.length > 0 ? (
                activeProfile.allergies.map((a) => (
                  <span key={a} className="px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                    {a}
                  </span>
                ))
              ) : (
                <span className="text-sm text-gray-400">{t("noneRecorded")}</span>
              )}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-medical-dark mb-1.5">
              {t("conditionsLabel")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {activeProfile.conditions?.length > 0 ? (
                activeProfile.conditions.map((c) => (
                  <span key={c} className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                    {c}
                  </span>
                ))
              ) : (
                <span className="text-sm text-gray-400">{t("noneRecorded")}</span>
              )}
            </div>
          </div>
        </div>
      )}

      <MedicalDisclaimer showPrivacy />
    </div>
  );
};

export default Dashboard;
