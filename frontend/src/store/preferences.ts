import { create } from 'zustand'
import type { Preferences } from '../types/preferences'
const key = 'tnci.preferences'
function read(): Preferences {
  let p: Partial<Preferences> = {}
  try {
    p = JSON.parse(localStorage.getItem(key) || '{}') || {}
  } catch {
    /* Private storage may be unavailable. */
  }
  return {
    language: p.language === 'ta' ? 'ta' : 'en',
    size: p.size === 90 || p.size === 115 ? p.size : 100,
    theme: p.theme === 'dark' || p.theme === 'system' ? p.theme : 'light',
    reduced: p.reduced === true,
    sidebarCollapsed: p.sidebarCollapsed === true,
  }
}
export const usePreferences = create<
  Preferences & { update: (patch: Partial<Preferences>) => void }
>((set) => ({ ...read(), update: (patch) => set(patch) }))
usePreferences.subscribe((p) => {
  try {
    localStorage.setItem(key, JSON.stringify(p))
  } catch {
    /* Retain session state. */
  }
})
