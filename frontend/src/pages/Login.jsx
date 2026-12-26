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
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-medical-dark via-medical-blue to-medical-teal">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center gap-1">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setLang(l.code)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                lang === l.code ? "bg-white text-medical-dark" : "bg-white/15 text-white hover:bg-white/25"
              }`}
            >
              {l.nativeName}
            </button>
          ))}
        </div>

        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white/15 backdrop-blur mb-3 border border-white/20">
            <span className="text-white text-3xl font-bold">+</span>
          </div>
          <h1 className="text-3xl font-bold text-white">
            CarePrep<span className="text-medical-mint"> AI</span>
          </h1>
          <p className="text-white/80 text-sm mt-1">{t("tagline")}</p>
        </div>

        <div className="glass rounded-3xl shadow-glass p-7">
          <h2 className="text-2xl font-bold text-gray-800 mb-5">{t("loginTitle")}</h2>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t("email")}</label>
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
              <label className="block text-sm font-medium text-gray-700 mb-1">{t("password")}</label>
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
              {loading && <div className="spinner !h-5 !w-5 !border-2" />}
              <span>{loading ? t("loading") : t("signIn")}</span>
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-gray-600">
            {t("noAccount")}{" "}
            <Link to="/register" className="text-medical-blue font-semibold hover:underline">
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
