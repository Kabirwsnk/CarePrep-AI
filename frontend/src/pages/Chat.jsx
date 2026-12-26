import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useProfile } from "../hooks/ProfileContext";
import { useI18n } from "../i18n/I18nContext";
import { chatAPI } from "../services/api";
import { isSpeechRecognitionSupported, startListening } from "../utils/speech";
import MedicalDisclaimer from "../components/MedicalDisclaimer";
import { ReadAloudButton } from "../components/ReadAloudButton";

const Chat = () => {
  const { activeProfile } = useProfile();
  const { lang, t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMode = searchParams.get("mode") === "post_visit" ? "post_visit" : "pre_visit";
  const [mode, setMode] = useState(urlMode);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);
  const recRef = useRef(null);

  useEffect(() => {
    setMode(urlMode);
  }, [urlMode]);

  useEffect(() => {
    if (!activeProfile) return;
    setError("");
    chatAPI
      .history(activeProfile.id, mode)
      .then(({ data }) => setMessages(data.messages || []))
      .catch(() => setMessages([]));
    return () => recRef.current?.stop?.();
  }, [activeProfile?.id, mode]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const switchMode = (next) => {
    setMode(next);
    setSearchParams({ mode: next });
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop?.();
      setListening(false);
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setError(t("micUnavailable"));
      return;
    }
    setError("");
    setListening(true);
    recRef.current = startListening({
      lang,
      onResult: (text) => setInput((prev) => (prev ? `${prev} ${text}` : text)),
      onError: () => setListening(false),
      onEnd: () => setListening(false),
    });
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!activeProfile || !input.trim() || loading) return;
    const text = input.trim();
    setInput("");
    setError("");
    setLoading(true);

    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, role: "user", content: text }]);

    try {
      const { data } = await chatAPI.send(activeProfile.id, { message: text, mode, lang });
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        data.userMessage,
        data.assistantMessage,
      ]);
    } catch (err) {
      setError(err.response?.data?.error || "Could not send message.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{t("chatTitle")}</h1>
          <p className="text-slate-500 text-sm mt-1">{t("chatSubtitle")}</p>
        </div>
        <div className="inline-flex bg-white p-1 rounded-xl border border-gray-200 shadow-sm">
          <button
            type="button"
            onClick={() => switchMode("pre_visit")}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
              mode === "pre_visit" ? "bg-medical-blue text-white" : "text-gray-600"
            }`}
          >
            {t("preVisit")}
          </button>
          <button
            type="button"
            onClick={() => switchMode("post_visit")}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${
              mode === "post_visit" ? "bg-medical-blue text-white" : "text-gray-600"
            }`}
          >
            {t("postVisit")}
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm" role="alert">{error}</div>}

      <div className="card flex flex-col min-h-[460px]">
        <div className="flex-1 overflow-y-auto space-y-4 mb-4 max-h-[520px] pr-1">
          {messages.length === 0 ? (
            <div className="text-center py-14 text-gray-500 text-sm max-w-md mx-auto">
              <span className="text-4xl block mb-2" aria-hidden="true">💬</span>
              <p>{t("chatEmpty")}</p>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={msg.role === "user" ? "chat-bubble-user" : "chat-bubble-ai"}>
                <p className="whitespace-pre-wrap text-sm sm:text-base leading-relaxed">{msg.content}</p>
                {msg.role === "assistant" && (
                  <div className="mt-2 pt-2 border-t border-gray-100">
                    <ReadAloudButton text={msg.content} lang={msg.lang || lang} />
                  </div>
                )}
              </div>
            ))
          )}
          {loading && (
            <div className="chat-bubble-ai">
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <div className="spinner !h-4 !w-4 !border-2" />
                <span>{t("loading")}</span>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={handleSend} className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="input-field flex-1"
            placeholder={t("chatPlaceholder")}
            disabled={loading}
          />
          <button
            type="button"
            onClick={toggleMic}
            className={`px-3.5 rounded-xl border-2 transition-colors ${
              listening
                ? "bg-red-50 border-red-400 text-red-700 animate-pulse"
                : "bg-white border-gray-200 text-medical-blue"
            }`}
            aria-label={listening ? t("stopListening") : t("speak")}
          >
            {listening ? "⏹️" : "🎤"}
          </button>
          <button type="submit" disabled={loading || !input.trim()} className="btn-primary px-5">
            {t("send")}
          </button>
        </form>
      </div>

      <MedicalDisclaimer compact />
    </div>
  );
};

export default Chat;
