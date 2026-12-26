/**
 * Browser Web Speech API wrappers for EN / HI / MR with graceful feature detection.
 */

const LOCALE_MAP = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
};

export function isSpeechRecognitionSupported() {
  return typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function startListening({ lang = "en", onResult, onError, onEnd }) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    onError?.("unsupported");
    return null;
  }

  const recognition = new SpeechRec();
  recognition.lang = LOCALE_MAP[lang] || "en-IN";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || "";
    onResult?.(transcript.trim());
  };
  recognition.onerror = (event) => {
    onError?.(event?.error || "error");
  };
  recognition.onend = () => {
    onEnd?.();
  };

  try {
    recognition.start();
    return recognition;
  } catch (err) {
    onError?.(err?.message || "start_failed");
    return null;
  }
}

export function isSpeechSynthesisSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function findVoiceForLang(lang = "en") {
  if (!isSpeechSynthesisSupported()) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  const target = (LOCALE_MAP[lang] || "en-IN").toLowerCase();
  const shortCode = lang.toLowerCase();

  return (
    voices.find((v) => v.lang?.toLowerCase() === target) ||
    voices.find((v) => v.lang?.toLowerCase().startsWith(`${shortCode}-`)) ||
    voices.find((v) => v.lang?.toLowerCase() === shortCode) ||
    (lang === "en" ? voices.find((v) => v.lang?.toLowerCase().startsWith("en")) : null) ||
    null
  );
}

export function speakText(text, lang = "en", { onEnd, onUnavailable } = {}) {
  if (!isSpeechSynthesisSupported() || !text) {
    onUnavailable?.();
    return false;
  }

  window.speechSynthesis.cancel();
  const voice = findVoiceForLang(lang);
  if (!voice && lang !== "en") {
    // Some desktop browsers lack Marathi/Hindi TTS voices — report gracefully instead of reading Devanagari with an English voice
    onUnavailable?.();
    return false;
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = LOCALE_MAP[lang] || "en-IN";
  if (voice) utterance.voice = voice;
  utterance.rate = 0.9; // Slightly slower for clarity / elderly listeners
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking() {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}
