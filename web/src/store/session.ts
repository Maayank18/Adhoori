import { create } from 'zustand'

const KEY = 'adhoori.session'

export type SessionState = {
  token: string | null
  familyName: string
  memberId: string
  memberName: string
  language: string
  setSession: (value: Omit<SessionState, 'setSession' | 'clear' | 'hydrate'>) => void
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

export const useSession = create<SessionState>((set) => ({
  token: null,
  familyName: '',
  memberId: '',
  memberName: '',
  language: 'hi-IN',
  hydrate: () => {
    const saved = read()
    set({
      token: saved.token || null,
      familyName: saved.familyName || '',
      memberId: saved.memberId || '',
      memberName: saved.memberName || '',
      language: saved.language || 'hi-IN',
    })
  },
  setSession: (value) => {
    localStorage.setItem(KEY, JSON.stringify(value))
    set(value)
  },
  clear: () => {
    localStorage.removeItem(KEY)
    set({ token: null, familyName: '', memberId: '', memberName: '', language: 'hi-IN' })
  },
}))
