import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/AuthContext";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { LANGUAGES } from "../i18n/translations";
import { profilesAPI } from "../services/api";
import ProfileModal from "./ProfileModal";
import {
  IconChat,
  IconClipboard,
  IconClose,
  IconGrid,
  IconLogOut,
  IconMenu,
  IconPill,
  IconPlus,
  IconScan,
  IconSettings,
  IconStethoscope,
} from "./Icons";

const BrandMark = () => (
  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-600 text-white flex items-center justify-center shadow-sm flex-shrink-0">
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  </div>
);

const AppShell = ({ children }) => {
  const { logout } = useAuth();
  const {
    profiles,
    activeProfile,
    selectProfile,
    createProfile,
    updateProfile,
    deleteProfile,
  } = useProfile();
  const { lang, setLang, t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [modalState, setModalState] = useState({ open: false, mode: "create" });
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
  }, [activeProfile?.id, location.pathname]);

  const primaryNav = [
    { path: "/dashboard", label: t("navDashboard"), icon: IconGrid },
    { path: "/symptoms", label: t("navSymptoms"), icon: IconClipboard },
    { path: "/upload-notes", label: t("navUpload"), icon: IconScan, badge: stats?.pendingReviewsCount || 0 },
    { path: "/care-plan", label: t("navCarePlan"), icon: IconPill },
    { path: "/doctor-brief", label: t("navBrief"), icon: IconStethoscope },
  ];

  const isActive = (path) =>
    location.pathname === path || (path === "/dashboard" && location.pathname === "/");

  const handleLangChange = async (code) => {
    setLang(code);
    if (activeProfile && activeProfile.preferredLang !== code) {
      try {
        await updateProfile(activeProfile.id, { preferredLang: code });
      } catch {
        // Keep local language change
      }
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const initial = (activeProfile?.displayName || "U").charAt(0).toUpperCase();

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#fbfdfc] border-r border-slate-200/90">
      {/* Brand header */}
      <div className="h-16 px-5 flex items-center justify-between">
        <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5">
          <BrandMark />
          <div className="leading-tight">
            <span className="font-bold text-[15px] tracking-tight text-slate-900 block">
              CarePrep <span className="text-teal-700">AI</span>
            </span>
            <span className="text-[10px] font-medium text-slate-400 tracking-wide uppercase">
              Visit Bridge
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label={t("close")}
        >
          <IconClose className="w-5 h-5" />
        </button>
      </div>

      {/* Grouped nav links with left accent indicator */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-2">
            Care Journey
          </p>
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setMobileOpen(false)}
                className={`relative flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                  active
                    ? "bg-teal-50/90 text-teal-800 font-semibold"
                    : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 font-medium"
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-teal-600"
                    aria-hidden="true"
                  />
                )}
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-[18px] h-[18px] flex-shrink-0 ${active ? "text-teal-700" : "text-slate-400"}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-2">
            Support
          </p>
          <Link
            to="/chat"
            onClick={() => setMobileOpen(false)}
            className={`relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
              isActive("/chat")
                ? "bg-teal-50/90 text-teal-800 font-semibold"
                : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 font-medium"
            }`}
          >
            {isActive("/chat") && (
              <span
                className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-teal-600"
                aria-hidden="true"
              />
            )}
            <IconChat className={`w-[18px] h-[18px] ${isActive("/chat") ? "text-teal-700" : "text-slate-400"}`} />
            <span className="truncate">{t("navChat")}</span>
          </Link>
        </div>
      </nav>

      {/* Bottom profile card */}
      <div className="p-3 m-3 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-2.5">
        {activeProfile && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-teal-100 text-teal-800 font-bold text-sm flex items-center justify-center flex-shrink-0 border border-teal-200">
                {initial}
              </div>
              <div className="min-w-0">
                <select
                  aria-label={t("switchProfile")}
                  value={activeProfile.id}
                  onChange={(e) => {
                    if (e.target.value === "__add__") {
                      setModalState({ open: true, mode: "create" });
                    } else {
                      selectProfile(e.target.value);
                    }
                  }}
                  className="bg-transparent text-sm font-semibold text-slate-900 focus:outline-none truncate max-w-[116px] cursor-pointer block"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                  <option value="__add__">+ {t("addProfile")}</option>
                </select>
                <p className="text-[11px] text-slate-500 truncate">
                  {t(`relation_${activeProfile.relation}`)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setModalState({ open: true, mode: "edit" })}
              className="p-1.5 rounded-lg text-slate-400 hover:text-teal-700 hover:bg-teal-50"
              aria-label={t("editProfile")}
              title={t("editProfile")}
            >
              <IconSettings className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setModalState({ open: true, mode: "create" })}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-xs font-semibold text-teal-800 transition-colors truncate"
          >
            <IconPlus className="w-3.5 h-3.5" />
            <span className="truncate">{t("addProfile")}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
            aria-label={t("logout")}
            title={t("logout")}
          >
            <IconLogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-60 z-30 no-print">
        <SidebarContent />
      </aside>

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[82vw] h-full shadow-xl">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Workspace */}
      <div className="flex-1 lg:ml-60 flex flex-col min-w-0 print-main">
        <header className="sticky top-0 z-20 h-16 bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-7 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <IconMenu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-slate-800 truncate">
                {activeProfile
                  ? `${activeProfile.displayName}`
                  : t("appName")}
              </span>
              {activeProfile && (
                <span className="hidden sm:inline text-xs text-slate-400">
                  · {t(`relation_${activeProfile.relation}`)}
                </span>
              )}
              {stats?.pendingReviewsCount > 0 && (
                <Link
                  to="/upload-notes"
                  className="hidden md:inline-flex ml-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800"
                >
                  {stats.pendingReviewsCount} {t("statPendingReviews")}
                </Link>
              )}
            </div>
          </div>

          {/* Language pill placed neatly in top bar */}
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-full border border-slate-200/70">
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => handleLangChange(l.code)}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-all ${
                    lang === l.code
                      ? "bg-white text-teal-800 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                  aria-label={`Switch language to ${l.nativeName}`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0">{children}</main>
      </div>

      <ProfileModal
        open={modalState.open}
        mode={modalState.mode}
        initialProfile={activeProfile}
        onClose={() => setModalState({ open: false, mode: "create" })}
        onSave={async (payload) => {
          if (modalState.mode === "edit" && activeProfile) {
            await updateProfile(activeProfile.id, payload);
          } else {
            await createProfile(payload);
          }
        }}
        onDelete={profiles.length > 1 ? deleteProfile : null}
      />
    </div>
  );
};

export default AppShell;
