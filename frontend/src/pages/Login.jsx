import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/AuthContext";
import { useI18n } from "../i18n/I18nContext";
import { LANGUAGES } from "../i18n/translations";
import MedicalDisclaimer from "../components/MedicalDisclaimer";

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const { lang, setLang, t } = useI18n();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email, password);
      navigate("/dashboard");
    } catch (err) {
      if (
        err.code === "auth/invalid-credential" ||
        err.code === "auth/wrong-password" ||
        err.code === "auth/user-not-found"
      ) {
        setError("Incorrect email or password. Please try again.");
      } else if (err.code === "auth/invalid-email") {
        setError("Please enter a valid email address.");
      } else if (err.code === "auth/too-many-requests") {
        setError("Too many failed attempts. Please wait a minute and try again.");
      } else {
        setError("Failed to sign in. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5 animate-fade-in">
        {/* Top language switch */}
        <div className="flex justify-center">
          <div className="inline-flex bg-white border border-slate-200 p-1 rounded-full shadow-sm">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLang(l.code)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  lang === l.code ? "bg-teal-700 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {l.nativeName}
              </button>
            ))}
          </div>
        </div>

        {/* Brand */}
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-600 text-white shadow-sm mb-3">
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            CarePrep <span className="text-teal-700">AI</span>
          </h1>
          <p className="text-slate-500 text-sm mt-1">{t("tagline")}</p>
        </div>

        {/* Form Card */}
        <div className="card p-7 shadow-card-hover">
          <h2 className="text-xl font-bold text-slate-900 mb-5">{t("loginTitle")}</h2>

          {error && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-sm" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t("email")}</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t("password")}</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field"
                placeholder="••••••••"
                autoComplete="current-password"
                required
              />
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2">
              {loading && <div className="spinner !h-4 !w-4 !border-2 !border-white/30 !border-t-white" />}
              <span>{loading ? t("loading") : t("signIn")}</span>
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-600">
            {t("noAccount")}{" "}
            <Link to="/register" className="text-teal-700 font-semibold hover:underline">
              {t("createAccount")}
            </Link>
          </p>
        </div>

        <MedicalDisclaimer compact />
      </div>
    </div>
  );
};

export default Login;
