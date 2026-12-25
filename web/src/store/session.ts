import { create } from 'zustand'

const KEY = 'adhoori.session'
const VIEW_KEY = 'adhoori.lastView'

export type ViewMode = 'home' | 'aangan'

export type SessionState = {
  token: string | null
  familyName: string
  memberId: string
  memberName: string
  language: string
  lastView: ViewMode
  setSession: (value: Omit<SessionState, 'setSession' | 'clear' | 'hydrate' | 'lastView' | 'setLastView'>) => void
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

export const useSession = create<SessionState>((set) => ({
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
      language: saved.language || 'hi-IN',
      lastView: readView(),
    })
  },
  setSession: (value) => {
    localStorage.setItem(KEY, JSON.stringify(value))
    set(value)
  },
  setLastView: (view) => {
    localStorage.setItem(VIEW_KEY, view)
    set({ lastView: view })
  },
  clear: () => {
    localStorage.removeItem(KEY)
    set({ token: null, familyName: '', memberId: '', memberName: '', language: 'hi-IN' })
  },
}))
