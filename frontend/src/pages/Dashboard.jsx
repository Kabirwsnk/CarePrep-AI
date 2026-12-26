import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { profilesAPI } from "../services/api";
import MedicalDisclaimer from "../components/MedicalDisclaimer";
import {
  IconAlert,
  IconChat,
  IconClipboard,
  IconPill,
  IconQr,
  IconScan,
  IconShield,
  IconStethoscope,
} from "../components/Icons";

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

  const journeySteps = [
    {
      step: "01",
      title: t("navSymptoms"),
      desc: t("actionCheckInDesc"),
      path: "/symptoms",
      icon: IconClipboard,
      accent: "bg-teal-50 text-teal-700 border-teal-100",
      count: stats ? `${stats.symptomsCount}` : null,
      countLabel: t("statSymptoms"),
    },
    {
      step: "02",
      title: t("navUpload"),
      desc: t("actionScanDesc"),
      path: "/upload-notes",
      icon: IconScan,
      accent: "bg-sky-50 text-sky-700 border-sky-100",
      count: stats ? `${stats.documentsCount}` : null,
      countLabel: t("statDocs"),
    },
    {
      step: "03",
      title: t("navCarePlan"),
      desc: t("actionPillDesc"),
      path: "/care-plan",
      icon: IconPill,
      accent: "bg-emerald-50 text-emerald-700 border-emerald-100",
      count: stats ? `${stats.activeMedsCount}` : null,
      countLabel: t("statActiveMeds"),
    },
    {
      step: "04",
      title: t("navBrief"),
      desc: t("actionBriefDesc"),
      path: "/doctor-brief",
      icon: IconStethoscope,
      accent: "bg-amber-50 text-amber-700 border-amber-100",
      count: stats?.pendingReviewsCount ? `${stats.pendingReviewsCount}` : null,
      countLabel: t("statPendingReviews"),
    },
  ];

  const quickTools = [
    { label: t("runSafetyCheck"), path: "/care-plan", icon: IconShield, tone: "text-rose-600 bg-rose-50" },
    { label: t("createQrLink"), path: "/doctor-brief", icon: IconQr, tone: "text-teal-700 bg-teal-50" },
    { label: t("navChat"), path: "/chat", icon: IconChat, tone: "text-sky-700 bg-sky-50" },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-7 py-6 sm:py-8 space-y-6 animate-fade-in">
      {/* Original Hero Care Summary Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-teal-700 via-teal-700 to-emerald-700 text-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <p className="text-teal-100 text-xs font-semibold uppercase tracking-widest">
              {t("tagline")}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {t("welcomeBack")},{" "}
              {activeProfile?.displayName || "..."}
            </h1>
            <p className="text-teal-50/90 text-sm max-w-xl">
              {t("dashboardSubtitle")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 flex-shrink-0">
            <Link
              to="/upload-notes"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-teal-800 font-semibold text-sm hover:bg-teal-50 transition-colors shadow-sm"
            >
              <IconScan className="w-4 h-4" />
              <span>{t("navUpload")}</span>
            </Link>
            <Link
              to="/doctor-brief"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-800/60 border border-white/25 text-white font-semibold text-sm hover:bg-teal-800 transition-colors"
            >
              <IconStethoscope className="w-4 h-4" />
              <span>{t("navBrief")}</span>
            </Link>
          </div>
        </div>

        {/* Inline compact stats strip */}
        <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: t("statSymptoms"), value: stats?.symptomsCount },
            { label: t("statDocs"), value: stats?.documentsCount },
            { label: t("statActiveMeds"), value: stats?.activeMedsCount },
            { label: t("statPendingReviews"), value: stats?.pendingReviewsCount },
          ].map((item) => (
            <div key={item.label}>
              <p className="text-2xl font-bold leading-none">
                {loadingProfiles || stats === null ? "–" : item.value}
              </p>
              <p className="text-xs text-teal-100/90 mt-1">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      {profileError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {profileError}
        </div>
      )}

      {/* Pending confirmation banner */}
      {stats?.pendingReviewsCount > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
              <IconAlert className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-amber-900">
              {t("pendingBanner")} ({stats.pendingReviewsCount})
            </p>
          </div>
          <Link to="/upload-notes" className="btn-primary text-xs sm:text-sm py-2 px-4">
            {t("reviewNow")}
          </Link>
        </div>
      )}

      {/* Asymmetric 2-section workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: 2x2 Visit Journey steps */}
        <div className="lg:col-span-8 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 px-1">
            Doctor-Visit Bridge
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {journeySteps.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.step}
                  to={card.path}
                  className="card-interactive flex flex-col justify-between gap-4 group min-h-[158px]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${card.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold tracking-widest text-slate-300 group-hover:text-teal-600 transition-colors">
                      {card.step}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
                      {card.title}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-slate-500 leading-relaxed">
                      {card.desc}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Right: Quick Tools list + Care Profile Snapshot */}
        <div className="lg:col-span-4 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 px-1">
            Quick Tools
          </h2>
          <div className="card p-3 space-y-1">
            {quickTools.map((tool) => {
              const Icon = tool.icon;
              return (
                <Link
                  key={tool.label}
                  to={tool.path}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-slate-50 transition-colors group"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${tool.tone}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-semibold text-slate-800 group-hover:text-teal-700 truncate">
                      {tool.label}
                    </span>
                  </span>
                  <span className="text-slate-300 group-hover:text-teal-600 text-sm">→</span>
                </Link>
              );
            })}
          </div>

          {/* Care profile snapshot */}
          {activeProfile && (
            <div className="card p-4 space-y-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 mb-1.5">
                  {t("allergiesLabel")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeProfile.allergies?.length > 0 ? (
                    activeProfile.allergies.map((a) => (
                      <span key={a} className="px-2 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
                        {a}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">{t("noneRecorded")}</span>
                  )}
                </div>
              </div>
              <div className="pt-2.5 border-t border-slate-100">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 mb-1.5">
                  {t("conditionsLabel")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeProfile.conditions?.length > 0 ? (
                    activeProfile.conditions.map((c) => (
                      <span key={c} className="px-2 py-0.5 rounded-full text-xs font-medium bg-teal-50 text-teal-800 border border-teal-100">
                        {c}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">{t("noneRecorded")}</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <MedicalDisclaimer showPrivacy />
    </div>
  );
};

export default Dashboard;
