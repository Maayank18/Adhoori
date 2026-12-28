import { create } from 'zustand'

const KEY = 'adhoori.session'
const VIEW_KEY = 'adhoori.lastView'
const LANG_KEY = 'adhoori.preferredLang'

export type ViewMode = 'home' | 'aangan'

export type SessionState = {
  token: string | null
  familyName: string
  memberId: string
  memberName: string
  language: string
  lastView: ViewMode
  setSession: (value: Omit<SessionState, 'setSession' | 'clear' | 'hydrate' | 'lastView' | 'setLastView' | 'setLanguage'>) => void
  setLanguage: (language: string) => void
  setLastView: (view: ViewMode) => void
  clear: () => void
  hydrate: () => void
}

function read(): Partial<SessionState> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

function readView(): ViewMode {
  try {
    return localStorage.getItem(VIEW_KEY) === 'aangan' ? 'aangan' : 'home'
  } catch {
    return 'home'
  }
}

function readLang(): string | null {
  try {
    const val = localStorage.getItem(LANG_KEY)
    return val && val.trim() ? val : null
  } catch {
    return null
  }
}

export const useSession = create<SessionState>((set, get) => ({
  token: null,
  familyName: '',
  memberId: '',
  memberName: '',
  language: 'hi-IN',
  lastView: 'home',
  hydrate: () => {
    const saved = read()
    set({
      token: saved.token || null,
      familyName: saved.familyName || '',
      memberId: saved.memberId || '',
      memberName: saved.memberName || '',
      language: readLang() || saved.language || 'hi-IN',
      lastView: readView(),
    })
  },
  setSession: (value) => {
    const nextLang = value.language || readLang() || 'hi-IN'
    localStorage.setItem(KEY, JSON.stringify({ ...value, language: nextLang }))
    localStorage.setItem(LANG_KEY, nextLang)
    set({ ...value, language: nextLang })
  },
  setLanguage: (language) => {
    try {
      localStorage.setItem(LANG_KEY, language)
      const current = get()
      if (current.token) {
        const saved = read()
        localStorage.setItem(KEY, JSON.stringify({ ...saved, language }))
      }
    } catch {
      // ignore storage errors
    }
    set({ language })
  },
  setLastView: (view) => {
    localStorage.setItem(VIEW_KEY, view)
    set({ lastView: view })
  },
  clear: () => {
    localStorage.removeItem(KEY)
    set({ token: null, familyName: '', memberId: '', memberName: '', language: readLang() || 'hi-IN' })
  },
}))
