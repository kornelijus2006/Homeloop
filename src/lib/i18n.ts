import { useEffect, useState } from 'react'

// Each phone picks its own language: one parent can use Lithuanian while a nanny uses English.
export type Lang = 'lt' | 'en'
const KEY = 'homeloop-lang'
const listeners = new Set<(l: Lang) => void>()

function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'lt' || saved === 'en') return saved
  } catch {
    /* storage can be unavailable */
  }
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'lt'
  return /^lt\b/i.test(navigator.language) ? 'lt' : 'en'
}

let current: Lang = initial()

function applyToPage() {
  if (typeof document === 'undefined') return
  document.documentElement.lang = current
  document.title = current === 'en' ? 'Homeloop – the whole family in one app' : 'Homeloop – visa šeima vienoje programėlėje'
}
applyToPage()

export function lang(): Lang {
  return current
}

export function setLang(l: Lang) {
  current = l
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, l)
  } catch {
    /* ignore */
  }
  applyToPage()
  listeners.forEach((f) => f(l))
}

/** Re-renders the component when the language changes. */
export function useLang(): Lang {
  const [l, set] = useState(current)
  useEffect(() => {
    listeners.add(set)
    return () => {
      listeners.delete(set)
    }
  }, [])
  return l
}

/** The text in the phone's language: L('Pirkiniai', 'Shopping'). */
export function L(lt: string, en: string): string {
  return current === 'en' ? en : lt
}

/** Date and number formatting for the phone's language. */
export function locale(): string {
  return current === 'en' ? 'en-GB' : 'lt-LT'
}

// Family feed messages are saved once but read on phones in either language, so they keep both.
const MARK = 'i18n:'

export function both(lt: string, en: string): string {
  return MARK + JSON.stringify({ lt, en })
}

/** A feed message in this phone's language (older messages are plain text). */
export function shown(text: string): string {
  if (!text.startsWith(MARK)) return text
  try {
    const t = JSON.parse(text.slice(MARK.length)) as { lt: string; en: string }
    return current === 'en' ? t.en : t.lt
  } catch {
    return text
  }
}
