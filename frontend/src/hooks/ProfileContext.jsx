import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { useI18n } from "../i18n/I18nContext";
import { profilesAPI } from "../services/api";

const ProfileContext = createContext({});

export const useProfile = () => useContext(ProfileContext);

export const ProfileProvider = ({ children }) => {
  const { user } = useAuth();
  const { setLang } = useI18n();
  const [profiles, setProfiles] = useState([]);
  const [activeProfileId, setActiveProfileId] = useState(
    () => localStorage.getItem("careprep_active_profile") || null
  );
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [profileError, setProfileError] = useState("");

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;

  const refreshProfiles = useCallback(async () => {
    if (!user) {
      setProfiles([]);
      setActiveProfileId(null);
      return;
    }
    setLoadingProfiles(true);
    setProfileError("");
    try {
      const { data } = await profilesAPI.list();
      const list = data.profiles || [];
      setProfiles(list);

      const savedId = localStorage.getItem("careprep_active_profile");
      const chosen = list.find((p) => p.id === savedId) || list[0] || null;
      if (chosen) {
        setActiveProfileId(chosen.id);
        localStorage.setItem("careprep_active_profile", chosen.id);
        if (chosen.preferredLang) setLang(chosen.preferredLang);
      }
    } catch (err) {
      console.error("Failed to load profiles:", err);
      setProfileError(err.response?.data?.error || "Could not load profiles");
    } finally {
      setLoadingProfiles(false);
    }
  }, [user, setLang]);

  useEffect(() => {
    refreshProfiles();
  }, [refreshProfiles]);

  // Apply simple_large accessibility mode class to root element
  useEffect(() => {
    if (activeProfile?.accessibilityMode === "simple_large") {
      document.documentElement.classList.add("simple-large");
    } else {
      document.documentElement.classList.remove("simple-large");
    }
  }, [activeProfile?.accessibilityMode]);

  const selectProfile = (id) => {
    const found = profiles.find((p) => p.id === id);
    if (!found) return;
    setActiveProfileId(found.id);
    localStorage.setItem("careprep_active_profile", found.id);
    if (found.preferredLang) setLang(found.preferredLang);
  };

  const createProfile = async (payload) => {
    const { data } = await profilesAPI.create(payload);
    const created = data.profile;
    setProfiles((prev) => [...prev, created]);
    setActiveProfileId(created.id);
    localStorage.setItem("careprep_active_profile", created.id);
    if (created.preferredLang) setLang(created.preferredLang);
    return created;
  };

  const updateProfile = async (id, payload) => {
    const { data } = await profilesAPI.update(id, payload);
    const updated = data.profile;
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (updated.id === activeProfile?.id && updated.preferredLang) {
      setLang(updated.preferredLang);
    }
    return updated;
  };

  const deleteProfile = async (id) => {
    await profilesAPI.remove(id);
    const remaining = profiles.filter((p) => p.id !== id);
    setProfiles(remaining);
    if (activeProfile?.id === id && remaining.length > 0) {
      selectProfile(remaining[0].id);
    }
  };

  return (
    <ProfileContext.Provider
      value={{
        profiles,
        activeProfile,
        loadingProfiles,
        profileError,
        refreshProfiles,
        selectProfile,
        createProfile,
        updateProfile,
        deleteProfile,
      }}
    >
      {children}
    </ProfileContext.Provider>
  );
};
