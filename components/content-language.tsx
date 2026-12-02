"use client"

import { createContext, useContext, useEffect, useState } from "react"
import type { Language } from "@/lib/types"

interface ContentLanguageValue {
  language: Language
  setLanguage: (language: Language) => void
}

const ContentLanguageContext = createContext<ContentLanguageValue | null>(null)

export function ContentLanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("en")

  useEffect(() => {
    const saved = window.localStorage.getItem("hypecast-content-lang")
    if (saved === "zh" || saved === "en") setLanguageState(saved)
  }, [])

  const setLanguage = (next: Language) => {
    setLanguageState(next)
    window.localStorage.setItem("hypecast-content-lang", next)
  }

  return (
    <ContentLanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </ContentLanguageContext.Provider>
  )
}

export function useContentLanguage(): ContentLanguageValue {
  const value = useContext(ContentLanguageContext)
  if (!value) throw new Error("useContentLanguage must be used inside ContentLanguageProvider")
  return value
}
