import { create } from 'zustand'
import type { ThreadReply } from '../components/cinema/VoiceThread'

export type UniverseMode = 'live' | 'demo'

type UniverseModeState = {
  mode: UniverseMode
  warping: boolean
  warpTarget: UniverseMode | null
  demoReplies: Record<string, ThreadReply[]>
  demoHeardIds: string[]
  demoUnlockedIds: string[]
  setModeInstant: (mode: UniverseMode) => void
  startWarp: (target: UniverseMode, onMidWarp?: () => void) => void
  addDemoReply: (bucketKey: string, reply: ThreadReply) => void
  markDemoHeard: (memoryId: string) => void
  unlockDemoMemory: (memoryId: string) => void
}

const STORAGE_KEY = 'adhoori_universe_mode'

function readSavedMode(): UniverseMode {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY)
    return val === 'demo' ? 'demo' : 'live'
  } catch {
    return 'live'
  }
}

export const useUniverseMode = create<UniverseModeState>((set, get) => ({
  mode: typeof window !== 'undefined' ? readSavedMode() : 'live',
  warping: false,
  warpTarget: null,
  demoReplies: {},
  demoHeardIds: [],
  demoUnlockedIds: [],

  setModeInstant: (mode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode)
    } catch {
      // ignore storage errors
    }
    set({ mode })
  },

  startWarp: (target, onMidWarp) => {
    if (get().warping) return
    set({ warping: true, warpTarget: target })
    window.setTimeout(() => {
      get().setModeInstant(target)
      onMidWarp?.()
    }, 460)
    window.setTimeout(() => {
      set({ warping: false, warpTarget: null })
    }, 1050)
  },

  addDemoReply: (bucketKey, reply) => {
    set((s) => ({
      demoReplies: {
        ...s.demoReplies,
        [bucketKey]: [...(s.demoReplies[bucketKey] || []), reply],
      },
    }))
  },

  markDemoHeard: (memoryId) => {
    set((s) => ({
      demoHeardIds: s.demoHeardIds.includes(memoryId) ? s.demoHeardIds : [...s.demoHeardIds, memoryId],
    }))
  },

  unlockDemoMemory: (memoryId) => {
    set((s) => ({
      demoUnlockedIds: s.demoUnlockedIds.includes(memoryId)
        ? s.demoUnlockedIds
        : [...s.demoUnlockedIds, memoryId],
    }))
  },
}))
