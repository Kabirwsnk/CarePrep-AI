import { createContext, useContext, useEffect, useState } from "react";
import { translations } from "./translations";

const I18nContext = createContext({});

export const useI18n = () => useContext(I18nContext);

export const I18nProvider = ({ children }) => {
  const [lang, setLangState] = useState(() => {
    const saved = localStorage.getItem("careprep_lang");
    return ["en", "hi", "mr"].includes(saved) ? saved : "en";
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("careprep_lang", lang);
  }, [lang]);

  const setLang = (next) => {
    if (["en", "hi", "mr"].includes(next)) {
      setLangState(next);
    }
  };

  const t = (key) => translations[lang]?.[key] ?? translations.en[key] ?? key;

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
};
