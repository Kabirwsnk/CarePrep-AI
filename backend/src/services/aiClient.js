import axios from "axios";

const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || "http://localhost:5001").replace(/\/+$/, "");

function getHeaders() {
  const headers = { "Content-Type": "application/json" };
  const secret = process.env.AI_SERVICE_SECRET?.trim();
  if (secret) {
    headers["X-Service-Key"] = secret;
  }
  return headers;
}

function normalizeAiError(err) {
  const status = err.response?.status || 502;
  const message =
    err.response?.data?.error ||
    (err.code === "ECONNABORTED"
      ? "Document scanner timed out. Please try again."
      : err.code === "ECONNREFUSED"
      ? "AI service is currently unavailable. Please try again shortly."
      : "AI processing failed. Please try again.");
  const wrapped = new Error(message);
  wrapped.status = status;
  return wrapped;
}

export async function extractDocument({ fileBase64, mimeType, fileName, targetLang }) {
  try {
    const { data } = await axios.post(
      `${AI_SERVICE_URL}/v2/extract-document`,
      { fileBase64, mimeType, fileName, targetLang },
      { headers: getHeaders(), timeout: 100_000 }
    );
    return data;
  } catch (err) {
    throw normalizeAiError(err);
  }
}

export async function generateDoctorBrief({ symptoms, activeMeds, allergies, conditions, targetLang }) {
  try {
    const { data } = await axios.post(
      `${AI_SERVICE_URL}/v2/doctor-brief`,
      { symptoms, activeMeds, allergies, conditions, targetLang },
      { headers: getHeaders(), timeout: 60_000 }
    );
    return data;
  } catch (err) {
    throw normalizeAiError(err);
  }
}

export async function chatWithAI({ message, mode, lang, context, history }) {
  try {
    const { data } = await axios.post(
      `${AI_SERVICE_URL}/v2/chat`,
      { message, mode, lang, context, history },
      { headers: getHeaders(), timeout: 60_000 }
    );
    return data;
  } catch (err) {
    throw normalizeAiError(err);
  }
}
