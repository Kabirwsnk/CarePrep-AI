import axios from "axios";
import { signOut } from "firebase/auth";
import { auth } from "../config/firebase";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3001").replace(/\/+$/, "");

const api = axios.create({
  baseURL: API_URL,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use(
  async (config) => {
    const user = auth.currentUser;
    if (user && !config.skipAuth) {
      const token = await user.getIdToken();
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let handling401 = false;
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const isPublicPath =
      window.location.pathname.startsWith("/login") ||
      window.location.pathname.startsWith("/register") ||
      window.location.pathname.startsWith("/share/");

    if (status === 401 && !isPublicPath && !error.config?.skipAuth && !handling401) {
      handling401 = true;
      try {
        await signOut(auth);
      } catch {
        // ignore
      } finally {
        handling401 = false;
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export const profilesAPI = {
  list: () => api.get("/profiles"),
  create: (payload) => api.post("/profiles", payload),
  update: (id, payload) => api.patch(`/profiles/${id}`, payload),
  remove: (id) => api.delete(`/profiles/${id}`),
  stats: (id) => api.get(`/profiles/${id}/stats`),
};

export const symptomsAPI = {
  list: (profileId) => api.get(`/profiles/${profileId}/symptoms`),
  add: (profileId, payload) => api.post(`/profiles/${profileId}/symptoms`, payload),
  remove: (profileId, symptomId) => api.delete(`/profiles/${profileId}/symptoms/${symptomId}`),
};

export const documentsAPI = {
  list: (profileId) => api.get(`/profiles/${profileId}/documents`),
  upload: (profileId, formData) =>
    api.post(`/profiles/${profileId}/documents`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    }),
  extract: (profileId, docId, targetLang) =>
    api.post(`/profiles/${profileId}/documents/${docId}/extract`, { targetLang }),
  fetchFileBlob: (profileId, docId) =>
    api.get(`/profiles/${profileId}/documents/${docId}/file`, { responseType: "blob" }),
  remove: (profileId, docId) => api.delete(`/profiles/${profileId}/documents/${docId}`),
};

export const visitSummariesAPI = {
  list: (profileId) => api.get(`/profiles/${profileId}/visit-summaries`),
  get: (profileId, summaryId) => api.get(`/profiles/${profileId}/visit-summaries/${summaryId}`),
  confirm: (profileId, summaryId, medications) =>
    api.post(`/profiles/${profileId}/visit-summaries/${summaryId}/confirm`, { medications }),
};

export const medicationsAPI = {
  list: (profileId, includeInactive = false) =>
    api.get(`/profiles/${profileId}/medications`, { params: { includeInactive } }),
  update: (profileId, medId, payload) =>
    api.patch(`/profiles/${profileId}/medications/${medId}`, payload),
  safetyCheck: (profileId) => api.get(`/profiles/${profileId}/medications/safety-check`),
};

export const briefsAPI = {
  generate: (profileId, targetLang) =>
    api.post(`/profiles/${profileId}/briefs/generate`, { targetLang }),
  createShare: (profileId, brief, expiresInHours = 24) =>
    api.post(`/profiles/${profileId}/briefs/share`, { brief, expiresInHours }),
  listShares: (profileId) => api.get(`/profiles/${profileId}/briefs/shares`),
  revokeShare: (profileId, shareId) =>
    api.delete(`/profiles/${profileId}/briefs/shares/${shareId}`),
};

export const chatAPI = {
  history: (profileId, mode) =>
    api.get(`/profiles/${profileId}/chat`, { params: { mode } }),
  send: (profileId, { message, mode, lang }) =>
    api.post(`/profiles/${profileId}/chat`, { message, mode, lang }),
};

export const publicShareAPI = {
  get: (token) => axios.get(`${API_URL}/share/${token}`),
};

export default api;
