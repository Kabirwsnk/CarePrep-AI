import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/AuthContext";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { LANGUAGES } from "../i18n/translations";
import ProfileModal from "./ProfileModal";

const Navbar = () => {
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [modalState, setModalState] = useState({ open: false, mode: "create" });

  const navLinks = [
    { path: "/dashboard", label: t("navDashboard"), icon: "🏠" },
    { path: "/symptoms", label: t("navSymptoms"), icon: "📋" },
    { path: "/upload-notes", label: t("navUpload"), icon: "📸" },
    { path: "/care-plan", label: t("navCarePlan"), icon: "💊" },
    { path: "/doctor-brief", label: t("navBrief"), icon: "🩺" },
    { path: "/chat", label: t("navChat"), icon: "💬" },
  ];

  const handleLangChange = async (code) => {
    setLang(code);
    if (activeProfile && activeProfile.preferredLang !== code) {
      try {
        await updateProfile(activeProfile.id, { preferredLang: code });
      } catch {
        // Keep local language change even if offline
      }
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const isActive = (path) =>
    location.pathname === path || (path === "/dashboard" && location.pathname === "/");

  return (
    <>
      <nav className="glass-dark sticky top-0 z-40 shadow-lg no-print">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-2">
            {/* Logo */}
            <Link to="/dashboard" className="flex items-center gap-2 flex-shrink-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-medical-teal to-medical-mint flex items-center justify-center shadow">
                <span className="text-white font-bold text-lg">+</span>
              </div>
              <span className="text-white font-bold text-lg hidden sm:block">
                CarePrep<span className="text-medical-mint"> AI</span>
              </span>
            </Link>

            {/* Desktop Links */}
            <div className="hidden xl:flex items-center gap-1">
              {navLinks.map((link) => (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`px-3 py-2 rounded-xl text-sm font-medium transition-colors flex items-center gap-1.5 ${
                    isActive(link.path)
                      ? "bg-white/20 text-white"
                      : "text-white/80 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <span aria-hidden="true">{link.icon}</span>
                  <span>{link.label}</span>
                </Link>
              ))}
            </div>

            {/* Right Controls: Profile + Lang + Logout */}
            <div className="flex items-center gap-2">
              {/* Profile Switcher */}
              {profiles.length > 0 && (
                <div className="flex items-center gap-1 bg-white/10 rounded-xl px-2 py-1">
                  <select
                    aria-label={t("switchProfile")}
                    value={activeProfile?.id || ""}
                    onChange={(e) => {
                      if (e.target.value === "__add__") {
                        setModalState({ open: true, mode: "create" });
                      } else {
                        selectProfile(e.target.value);
                      }
                    }}
                    className="bg-transparent text-white text-xs sm:text-sm font-medium focus:outline-none max-w-[110px] sm:max-w-[140px] cursor-pointer"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id} className="text-gray-900">
                        {p.displayName} ({t(`relation_${p.relation}`)})
                      </option>
                    ))}
                    <option value="__add__" className="text-medical-blue font-semibold">
                      + {t("addProfile")}
                    </option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setModalState({ open: true, mode: "edit" })}
                    className="text-white/80 hover:text-white p-1 text-xs"
                    aria-label={t("editProfile")}
                    title={t("editProfile")}
                  >
                    ⚙️
                  </button>
                </div>
              )}

              {/* Language Switcher */}
              <div className="hidden sm:flex items-center bg-white/10 rounded-xl p-0.5">
                {LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => handleLangChange(l.code)}
                    className={`px-2 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      lang === l.code
                        ? "bg-white text-medical-dark"
                        : "text-white/80 hover:text-white"
                    }`}
                    aria-label={`Switch language to ${l.nativeName}`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="hidden sm:inline-block text-white/80 hover:text-white text-xs sm:text-sm font-medium px-2.5 py-1.5 rounded-xl hover:bg-white/10"
              >
                {t("logout")}
              </button>

              {/* Mobile drawer button */}
              <button
                type="button"
                className="xl:hidden text-white p-2 rounded-lg hover:bg-white/10"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  {mobileMenuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  )}
                </svg>
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="xl:hidden pb-4 space-y-2 animate-fade-in">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                {navLinks.map((link) => (
                  <Link
                    key={link.path}
                    to={link.path}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`px-3 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 ${
                      isActive(link.path)
                        ? "bg-white/20 text-white"
                        : "text-white/80 hover:bg-white/10"
                    }`}
                  >
                    <span aria-hidden="true">{link.icon}</span>
                    <span>{link.label}</span>
                  </Link>
                ))}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/15 sm:hidden">
                <div className="flex items-center gap-1 bg-white/10 rounded-xl p-0.5">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => handleLangChange(l.code)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        lang === l.code ? "bg-white text-medical-dark" : "text-white/80"
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-white/90 text-sm font-medium px-3 py-1.5 rounded-xl bg-white/10"
                >
                  {t("logout")}
                </button>
              </div>
            </div>
          )}
        </div>
      </nav>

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
    </>
  );
};

export default Navbar;
