"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

export type AppLanguage = "EN" | "MM";

type AppLanguageContextValue = readonly [AppLanguage, (language: AppLanguage) => void];

const storageKey = "ko-kyaw-gyi-language";
const AppLanguageContext = createContext<AppLanguageContextValue | null>(null);

function readStoredLanguage(): AppLanguage {
  try {
    return window.localStorage.getItem(storageKey) === "MM" ? "MM" : "EN";
  } catch {
    return "EN";
  }
}

export function AppLanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("EN");

  useEffect(() => {
    setLanguageState(readStoredLanguage());

    function handleStorage(event: StorageEvent) {
      if (event.key === storageKey) setLanguageState(event.newValue === "MM" ? "MM" : "EN");
    }

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === "MM" ? "my" : "en";
    document.documentElement.dir = "ltr";
    const skipLink = document.querySelector<HTMLElement>("[data-skip-link]");
    if (skipLink) skipLink.textContent = language === "MM" ? "ပင်မအကြောင်းအရာသို့ ကျော်သွားရန်" : "Skip to main content";
  }, [language]);

  const setLanguage = useCallback((nextLanguage: AppLanguage) => {
    setLanguageState(nextLanguage);
    try {
      window.localStorage.setItem(storageKey, nextLanguage);
    } catch {
      // The current page still updates when storage is unavailable.
    }
  }, []);

  return <AppLanguageContext.Provider value={[language, setLanguage]}>{children}</AppLanguageContext.Provider>;
}

export function useAppLanguage() {
  const context = useContext(AppLanguageContext);
  if (!context) throw new Error("useAppLanguage must be used inside AppLanguageProvider");
  return context;
}
