import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { languageDisplayName } from '../../app/i18n'
import { DEMO_MEMORIES } from '../../demo/demoData'
import { useSession } from '../../store/session'
import { useUniverseMode } from '../../store/universeMode'
import { LanguageSelect } from './LanguageSelect'
import { ReelPlayer } from './ReelPlayer'
import { TicketButton } from './TicketButton'

export type CinemaMemoryItem = {
  id: string
  author_name: string
  title: string
  kind: 'open' | 'adhoori'
  status: string
  photo_url: string | null
  audio_url: string | null
  peaks: number[]
  language: string
  transcript: string
  translations: Array<{
    language: string
    text: string
    audio_url: string | null
    peaks: number[]
    cloned: boolean
    note?: string | null
  }>
  follow_up?: string | null
  prism_tone?: string | null
  story_id?: string | null
}

type Props = {
  open: boolean
  personId: string
  personName: string
  personRelation?: string
  circleColor?: string
  initialMemoryId?: string | null
  previewOnly?: boolean
  onClose: () => void
  onOpenChat: (personId: string) => void
  onOpenCall?: (memoryId: string) => void
}

const SPARKS = [
  { x: -165, y: -102, delay: 0.16 },
  { x: 162, y: -92, delay: 0.18 },
  { x: -195, y: 24, delay: 0.2 },
  { x: 188, y: 38, delay: 0.17 },
  { x: -120, y: 128, delay: 0.22 },
  { x: 128, y: 126, delay: 0.19 },
  { x: 0, y: -168, delay: 0.14 },
  { x: 0, y: 164, delay: 0.23 },
]

function langLabel(code: string): string {
  return languageDisplayName(code, true)
}

/**
 * Unifies the 35mm Double-Door Reveal directly with the Person's Speaking Photo Theatre!
 * Clicking any person's door on the Aangan Multiverse shrinks into 35mm B&W film mode,
 * swings open the ornate haveli doors in living color, and reveals their latest speaking
 * photo RIGHT INSIDE that exact 35mm frame — playable immediately, zero extra clicks.
 */
export function CinemaPortalViewer({
  open,
  personId,
  personName,
  personRelation = '',
  circleColor = '#F2A33A',
  initialMemoryId = null,
  previewOnly = false,
  onClose,
  onOpenChat,
  onOpenCall,
}: Props) {
  const token = useSession((s) => s.token)
  const myLang = useSession((s) => s.language) || 'en-IN'
  const setPreferredLang = useSession((s) => s.setLanguage)
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const demoUnlockedIds = useUniverseMode((s) => s.demoUnlockedIds)
  const markDemoHeard = useUniverseMode((s) => s.markDemoHeard)
  const unlockDemoMemory = useUniverseMode((s) => s.unlockDemoMemory)
  const reduce = useReducedMotion()

  const [phase, setPhase] = useState<'bw' | 'opening' | 'playing'>('bw')
  const [memories, setMemories] = useState<CinemaMemoryItem[]>([])
  const [loading, setLoading] = useState(false)
  const [index, setIndex] = useState(0)
  const [activeLang, setActiveLang] = useState<'original' | string>('original')
  const [simCalling, setSimCalling] = useState(false)
  const [showTranscript, setShowTranscript] = useState(true)
  const [trBusy, setTrBusy] = useState(false)
  const [trError, setTrError] = useState<string | null>(null)

  const loadPersonMemories = useCallback(async () => {
    if (!open || previewOnly || !personId) {
      setMemories([])
      return
    }
    setLoading(true)
    setTrError(null)
    try {
      if (isDemo) {
        const list: CinemaMemoryItem[] = DEMO_MEMORIES.filter((m) => m.author_id === personId).map((m) => ({
          id: m.id,
          author_name: m.author_name,
          title: m.title,
          kind: m.kind,
          status: demoUnlockedIds.includes(m.id) ? 'COMPLETE' : m.status,
          photo_url: m.photo_url,
          audio_url: m.audio_url,
          peaks: m.peaks,
          language: m.language,
          transcript: m.transcript_original,
          translations: m.translations,
          follow_up: m.follow_up || null,
          prism_tone: m.prism_tone,
        }))
        setMemories(list)
        if (initialMemoryId) {
          const found = list.findIndex((x) => x.id === initialMemoryId)
          setIndex(found >= 0 ? found : 0)
        } else {
          setIndex(0)
        }
        return
      }
      if (!token) {
        setMemories([])
        return
      }
      const room = await api<{
        memories: Array<{ id: string; title: string; kind: string; status: string; photo_url: string | null }>
      }>(`/aangan/rooms/${personId}`, { token })

      const full = await Promise.all(
        room.memories.slice(0, 8).map(async (m) => {
          try {
            const detail = await api<{
              id: string
              author?: { id: string; name: string; relation?: string; language?: string } | null
              title: string
              kind: 'open' | 'adhoori'
              status: string
              photo_url: string | null
              audio_url: string | null
              peaks?: number[]
              language?: string
              transcript_original?: string | null
              transcript?: string | null
              translations?: CinemaMemoryItem['translations']
              story?: { id: string; status: string; follow_up?: string | null } | null
            }>(`/memories/${m.id}`, { token })
            return {
              id: detail.id,
              author_name: detail.author?.name || personName,
              title: detail.title || m.title || `${personName}’s memory`,
              kind: detail.kind || (m.kind as 'open' | 'adhoori') || 'open',
              status: detail.status || m.status,
              photo_url: detail.photo_url || m.photo_url,
              audio_url: detail.audio_url || null,
              peaks: detail.peaks || [],
              language: detail.language || 'hi-IN',
              transcript: detail.transcript_original || detail.transcript || '',
              translations: detail.translations || [],
              follow_up: detail.story?.follow_up || null,
              prism_tone: null,
              story_id: detail.story?.id || null,
            } satisfies CinemaMemoryItem
          } catch {
            return {
              id: m.id,
              author_name: personName,
              title: m.title || `${personName}’s memory`,
              kind: (m.kind as 'open' | 'adhoori') || 'open',
              status: m.status,
              photo_url: m.photo_url,
              audio_url: null,
              peaks: [],
              language: 'hi-IN',
              transcript: '',
              translations: [],
              follow_up: null,
              prism_tone: null,
            } satisfies CinemaMemoryItem
          }
        }),
      )
      setMemories(full)
      if (initialMemoryId) {
        const found = full.findIndex((x) => x.id === initialMemoryId)
        setIndex(found >= 0 ? found : 0)
      } else {
        setIndex(0)
      }
    } finally {
      setLoading(false)
    }
  }, [open, previewOnly, personId, isDemo, demoUnlockedIds, initialMemoryId, token, personName])

  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  // Load person memories whenever the portal opens for a person (or when demo unlock state changes)
  useEffect(() => {
    if (!open) return
    void loadPersonMemories()
  }, [open, loadPersonMemories])

  // Drive the 3-beat doorway sequence strictly once per portal open (never restarts on re-render or unlock!)
  useEffect(() => {
    if (!open) {
      setPhase('bw')
      setActiveLang('original')
      setSimCalling(false)
      setTrError(null)
      return
    }
    setPhase('bw')
    setActiveLang('original')
    setSimCalling(false)

    if (reduce) {
      if (previewOnly) {
        const t = window.setTimeout(() => onCloseRef.current(), 380)
        return () => window.clearTimeout(t)
      }
      setPhase('playing')
      return
    }

    const tOpen = window.setTimeout(() => setPhase('opening'), 280)
    const tDone = window.setTimeout(() => {
      if (previewOnly) onCloseRef.current()
      else setPhase('playing')
    }, 1180)
    return () => {
      window.clearTimeout(tOpen)
      window.clearTimeout(tDone)
    }
  }, [open, personId, previewOnly, reduce])

  // Mark memory as heard once unveiled (both Demo and Live My World)
  const active = memories[index] || null
  useEffect(() => {
    if (phase !== 'playing' || !active?.id) return
    if (isDemo) {
      markDemoHeard(active.id)
    } else if (token) {
      void api(`/memories/${active.id}/heard`, { token, method: 'POST' }).catch(() => undefined)
    }
  }, [phase, isDemo, token, active?.id, markDemoHeard])

  // Keyboard navigation: Esc closes, Left/Right flips memories inside the 35mm frame
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (phase === 'playing' && memories.length > 1) {
        if (e.key === 'ArrowRight') {
          setIndex((i) => (i + 1) % memories.length)
          setActiveLang('original')
        }
        if (e.key === 'ArrowLeft') {
          setIndex((i) => (i - 1 + memories.length) % memories.length)
          setActiveLang('original')
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, phase, memories.length, onClose])

  if (!open) return null

  const activeTranslation =
    active && activeLang !== 'original'
      ? active.translations.find((t) => t.language === activeLang) || null
      : null
  const displaySrc = activeTranslation?.audio_url || active?.audio_url || ''
  const displayPeaks = activeTranslation?.peaks?.length ? activeTranslation.peaks : active?.peaks || []
  const displayText = activeTranslation?.text || active?.transcript || ''
  const isLockedInterval = Boolean(active && active.kind === 'adhoori' && active.status !== 'COMPLETE')

  const switchLanguage = async (target: string) => {
    if (!active) return
    setTrError(null)
    if (target === 'original' || target === active.language) {
      setActiveLang('original')
      return
    }
    if (active.translations.some((t) => t.language === target)) {
      setActiveLang(target)
      return
    }
    if (isDemo) {
      setTrBusy(true)
      try {
        const res = await api<{
          language: string
          text: string
          audio_url: string | null
          peaks: number[]
          cloned: boolean
          note?: string | null
        }>('/demo/translate-speak', {
          body: {
            text: active.transcript || active.title,
            source_language: active.language,
            target_language: target,
            want_audio: true,
          },
          retries: 0,
        })
        setMemories((prev) =>
          prev.map((m) =>
            m.id === active.id
              ? { ...m, translations: [...m.translations.filter((t) => t.language !== res.language), res] }
              : m,
          ),
        )
        setActiveLang(res.language)
      } catch (err) {
        setTrError(err instanceof Error ? err.message : `Could not translate into ${langLabel(target)} right now.`)
      } finally {
        setTrBusy(false)
      }
      return
    }
    if (!token) return
    setTrBusy(true)
    try {
      const res = await api<{
        skipped?: boolean
        language: string
        text: string
        audio_url: string | null
        peaks: number[]
        cloned: boolean
        note?: string | null
      }>(`/memories/${active.id}/translate`, { token, body: { language: target, mode: 'narrate' } })
      if (res.skipped) {
        setActiveLang('original')
        return
      }
      setMemories((prev) =>
        prev.map((m) =>
          m.id === active.id
            ? { ...m, translations: [...m.translations.filter((t) => t.language !== res.language), res] }
            : m,
        ),
      )
      setActiveLang(res.language)
    } catch (err) {
      setTrError(err instanceof Error ? err.message : 'Translation unavailable right now.')
    } finally {
      setTrBusy(false)
    }
  }

  const handleUnlockCall = () => {
    if (!active) return
    if (isDemo) {
      setSimCalling(true)
      window.setTimeout(() => {
        unlockDemoMemory(active.id)
        setMemories((prev) => prev.map((m) => (m.id === active.id ? { ...m, status: 'COMPLETE' } : m)))
        setSimCalling(false)
      }, 1150)
      return
    }
    if (onOpenCall && active.story_id) onOpenCall(active.story_id)
    else onOpenChat(personId)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${personName}’s speaking photo cinema`}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black/96 p-2 sm:p-4"
    >
      {/* Film grain backdrop */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-[0.07]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <filter id="portal-cinema-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#portal-cinema-grain)" />
      </svg>

      {/* Main 35mm Film Mode Viewport */}
      <motion.div
        className="relative z-10 flex h-full max-h-[820px] w-full max-w-5xl flex-col overflow-hidden border border-[#F6EFE2]/18 bg-[#0C0D16] shadow-[0_0_120px_rgba(0,0,0,0.98)]"
        initial={reduce ? { opacity: 0 } : { scale: 1.03, borderRadius: 12, filter: 'grayscale(0)' }}
        animate={
          reduce
            ? { opacity: 1 }
            : phase === 'bw'
              ? { scale: 0.9, borderRadius: 28, filter: 'grayscale(1) contrast(1.16) brightness(0.9)' }
              : phase === 'opening'
                ? { scale: 0.96, borderRadius: 30, filter: 'grayscale(0) contrast(1.06) brightness(1)' }
                : { scale: 1, borderRadius: 24, filter: 'grayscale(0) contrast(1) brightness(1)' }
        }
        transition={{ duration: phase === 'bw' ? 0.28 : 0.56, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Top 35mm Film Matte Bar */}
        <div className="relative z-40 flex h-11 shrink-0 items-center justify-between border-b border-white/12 bg-black/92 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: phase === 'playing' ? circleColor : '#F6B95E',
                boxShadow: `0 0 10px ${circleColor}`,
              }}
            />
            <span className="text-[10px] font-bold uppercase tracking-[0.26em] text-white/75">
              35mm Film Mode · {phase === 'bw' ? 'Archive B&W' : 'Living Color'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {phase === 'playing' && memories.length > 1 && (
              <span className="hidden text-[10px] font-bold uppercase tracking-[0.22em] text-white/55 sm:inline">
                Reel {String(index + 1).padStart(2, '0')} / {String(memories.length).padStart(2, '0')}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cinema view"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-white/20 bg-white/8 px-3 text-[11px] font-semibold text-white/85 transition-colors hover:border-[#F2A33A] hover:text-[#F8C268]"
            >
              <span>Close</span>
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        </div>
        <div className="film-sprockets relative z-40 shrink-0 opacity-45" />

        {/* Stage Content: Doors swing open -> Living Speaking Photo fills the EXACT same 35mm viewport */}
        <div className="relative flex-1 overflow-hidden bg-[#090A13]">
          {/* Living Memory View (sits right behind the swinging doors so they literally unveil it!) */}
          {phase === 'playing' && (
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.div
                  key="loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex h-full flex-col items-center justify-center px-6 text-center"
                >
                  <div className="h-12 w-12 animate-spin rounded-full border-2 border-[#F2A33A]/25 border-t-[#F2A33A]" />
                  <p className="display mt-4 text-2xl text-[#F6EFE2]">Threading {personName}’s film…</p>
                </motion.div>
              ) : active ? (
                <motion.div
                  key={active.id}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="relative flex h-full w-full flex-col justify-between overflow-hidden"
                >
                  {/* Full-bleed living photo with Ken Burns drift */}
                  {active.photo_url ? (
                    <img
                      src={active.photo_url}
                      alt={active.title}
                      className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${
                        isLockedInterval ? 'sepia-[0.55] contrast-[1.05]' : ''
                      } ${!reduce ? 'ken-burns' : ''}`}
                    />
                  ) : (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background: `radial-gradient(circle at 50% 45%, ${circleColor}44 0%, #14152B 55%, #070811 100%)`,
                      }}
                    />
                  )}

                  {/* Cinematic gradient scrims so text & controls always pop with high contrast */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(6,7,16,0.72) 0%, rgba(6,7,16,0.16) 36%, rgba(6,7,16,0.52) 66%, rgba(6,7,16,0.95) 100%)',
                    }}
                  />

                  {/* Top overlay: Person badge + Title + Mood + Language Switcher */}
                  <div className="relative z-20 flex flex-wrap items-start justify-between gap-3 p-4 sm:p-6">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full border bg-black/55 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#F6EFE2] backdrop-blur-md"
                          style={{ borderColor: `${circleColor}99` }}
                        >
                          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: circleColor }} />
                          {active.author_name}
                          {personRelation ? ` · ${personRelation}` : ''}
                        </span>
                        {active.prism_tone && (
                          <span className="rounded-full border border-[#F2A33A]/40 bg-black/55 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#F8C268] backdrop-blur-md">
                            {active.prism_tone}
                          </span>
                        )}
                        {isLockedInterval && (
                          <span className="rounded-full bg-[#8E2F2A] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#F6EFE2] shadow">
                            Interval · Half Told
                          </span>
                        )}
                      </div>
                      <h2 className="display mt-2 text-2xl leading-tight text-[#F6EFE2] drop-shadow-lg sm:text-4xl">
                        {active.title}
                      </h2>
                    </div>

                    {/* Inline Sarvam 10-Language Dropdown */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <LanguageSelect
                        variant="pill"
                        busy={trBusy}
                        value={activeLang}
                        originalCode={active.language}
                        excludeCode={active.language}
                        cachedCodes={active.translations.map((t) => t.language)}
                        ariaLabel="Switch speaking photo language (powered by Sarvam)"
                        title="Switch Indian language · Powered by Sarvam Translate & Bulbul"
                        onChange={(code) => {
                          if (code !== 'original') setPreferredLang(code)
                          void switchLanguage(code)
                        }}
                      />
                      {activeLang !== 'original' && (
                        <button
                          type="button"
                          onClick={() => void switchLanguage('original')}
                          className="rounded-full border border-[#F6EFE2]/24 bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-[#F6EFE2]/82 backdrop-blur-md hover:border-[#F2A33A]"
                        >
                          Original
                        </button>
                      )}
                      {!isDemo && activeLang === 'original' && myLang !== active.language && (
                        <button
                          type="button"
                          disabled={trBusy}
                          onClick={() => void switchLanguage(myLang)}
                          className="rounded-full border border-[#F2A33A]/55 bg-[#F2A33A]/18 px-2.5 py-1 text-[11px] font-bold text-[#F8C268] backdrop-blur-md hover:bg-[#F2A33A] hover:text-[#0E0F22]"
                        >
                          Hear in {langLabel(myLang)}
                        </button>
                      )}
                      {displayText && (
                        <button
                          type="button"
                          onClick={() => setShowTranscript((v) => !v)}
                          className="rounded-full border border-[#F6EFE2]/22 bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-[#F6EFE2]/80 backdrop-blur-md hover:border-[#F2A33A]"
                        >
                          {showTranscript ? 'Hide captions' : 'Captions'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Side arrows to flip between this person's memories without leaving the cinema frame */}
                  {memories.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Previous memory"
                        onClick={() => {
                          setIndex((i) => (i - 1 + memories.length) % memories.length)
                          setActiveLang('original')
                        }}
                        className="absolute left-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/60 text-xl text-[#F6EFE2] backdrop-blur-md transition-all hover:scale-105 hover:border-[#F2A33A]"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        aria-label="Next memory"
                        onClick={() => {
                          setIndex((i) => (i + 1) % memories.length)
                          setActiveLang('original')
                        }}
                        className="absolute right-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/60 text-xl text-[#F6EFE2] backdrop-blur-md transition-all hover:scale-105 hover:border-[#F2A33A]"
                      >
                        ›
                      </button>
                    </>
                  )}

                  {/* Bottom living cinema console: captions + ReelPlayer + Interval unlock + Chat handoff */}
                  <div className="relative z-20 flex flex-col gap-3 p-4 sm:p-6">
                    {showTranscript && displayText && (
                      <div className="max-w-3xl rounded-2xl border border-white/14 bg-black/62 px-4 py-2.5 backdrop-blur-md">
                        {activeLang !== 'original' && (
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#F6B95E]">
                            {languageDisplayName(activeLang)} · Powered by Sarvam Translate
                          </p>
                        )}
                        <p className="text-sm leading-relaxed text-[#F6EFE2] sm:text-base">{displayText}</p>
                        {activeTranslation?.note && (
                          <p className="mt-1 text-[11px] text-[#F8C268]/85">{activeTranslation.note}</p>
                        )}
                      </div>
                    )}

                    {trError && (
                      <p className="w-fit rounded-full bg-[#8E2F2A]/85 px-3 py-1 text-xs text-[#F6EFE2]">{trError}</p>
                    )}

                    {displaySrc && (
                      <ReelPlayer
                        key={`${active.id}-${activeLang}`}
                        src={displaySrc}
                        peaks={displayPeaks}
                        autoPlay
                      />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {isLockedInterval && (
                          <TicketButton
                            busy={simCalling}
                            label={
                              isDemo
                                ? simCalling
                                  ? 'Unlocking…'
                                  : 'Call to unlock ending (demo)'
                                : `Call ${personName} for ending`
                            }
                            className="!min-h-11 h-11 w-auto px-5 text-sm"
                            onClick={handleUnlockCall}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenChat(personId)}
                          className="inline-flex h-11 items-center gap-2 rounded-full border border-[#F2A33A]/55 bg-[#0E0F22]/85 px-5 text-xs font-bold text-[#F8C268] backdrop-blur-md transition-all hover:bg-[#F2A33A] hover:text-[#0E0F22]"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                          </svg>
                          <span>Voice &amp; Photo Chat with {personName}</span>
                        </button>
                      </div>

                      {/* Filmstrip memory selector dots */}
                      {memories.length > 1 && (
                        <div className="flex items-center gap-1.5">
                          {memories.map((m, idx) => (
                            <button
                              key={m.id}
                              type="button"
                              aria-label={`Jump to ${m.title}`}
                              onClick={() => {
                                setIndex(idx)
                                setActiveLang('original')
                              }}
                              className="h-2 rounded-full transition-all"
                              style={{
                                width: idx === index ? '24px' : '8px',
                                backgroundColor: idx === index ? '#F2A33A' : 'rgba(246,239,226,0.35)',
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex h-full flex-col items-center justify-center px-6 text-center"
                  style={{
                    background: `radial-gradient(circle at 50% 45%, ${circleColor}26 0%, #0E0F22 65%)`,
                  }}
                >
                  <div
                    className="flex h-24 w-20 items-center justify-center rounded-t-[48px] rounded-b-xl border-2 bg-[#161730]"
                    style={{ borderColor: circleColor, boxShadow: `0 0 36px ${circleColor}44` }}
                  >
                    <span className="display text-4xl text-[#F6EFE2]">{personName.charAt(0).toUpperCase()}</span>
                  </div>
                  <h2 className="display mt-5 text-3xl text-[#F6EFE2]">{personName}’s World</h2>
                  <p className="mt-2 max-w-md text-sm text-[#F6EFE2]/70">
                    No speaking photos posted yet. Open their doodle scrapbook chat to send a voice note or photo!
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <TicketButton
                      label={`Open chat with ${personName}`}
                      className="w-auto px-7"
                      onClick={() => onOpenChat(personId)}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          )}

          {/* Opening Doors Layer (Beats 1 & 2) — swings open smoothly to unveil the photo underneath */}
          <AnimatePresence>
            {phase !== 'playing' && (
              <motion.div
                key="doors-overlay"
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden bg-[#090A13]"
              >
                {/* Warm radial portal halo */}
                <motion.div
                  className="absolute h-72 w-72 rounded-full"
                  style={{
                    background: `radial-gradient(circle, ${circleColor}E6 0%, ${circleColor}44 42%, transparent 72%)`,
                  }}
                  initial={{ scale: 0.25, opacity: 0.15 }}
                  animate={{
                    scale: phase === 'opening' ? 5.2 : 0.75,
                    opacity: phase === 'opening' ? 0.92 : 0.22,
                  }}
                  transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Golden embers */}
                {phase === 'opening' &&
                  SPARKS.map((s, idx) => (
                    <motion.span
                      key={idx}
                      aria-hidden="true"
                      className="absolute h-2 w-2 rounded-full"
                      style={{ backgroundColor: circleColor, boxShadow: `0 0 14px ${circleColor}` }}
                      initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
                      animate={{ x: s.x, y: s.y, scale: [0, 1.5, 0], opacity: [0, 1, 0] }}
                      transition={{ duration: 0.65, delay: s.delay, ease: 'easeOut' }}
                    />
                  ))}

                {/* Haveli double doors */}
                <div className="relative z-20 h-[310px] w-[250px] [perspective:1100px] sm:h-[360px] sm:w-[290px]">
                  <div
                    className="pointer-events-none absolute -inset-2.5 rounded-t-[150px] rounded-b-2xl border-2 opacity-85"
                    style={{
                      borderColor: phase === 'opening' ? circleColor : 'rgba(255,255,255,0.42)',
                      boxShadow: phase === 'opening' ? `0 0 60px ${circleColor}66` : '0 0 24px rgba(255,255,255,0.1)',
                    }}
                  />
                  <motion.div
                    className="absolute inset-y-0 left-0 w-1/2 origin-left overflow-hidden rounded-tl-[135px] rounded-bl-xl border-2 border-r border-[#F2A33A]/75 bg-gradient-to-br from-[#2B1D29] via-[#1B1C3A] to-[#0B0C1A] shadow-2xl"
                    initial={{ rotateY: 0 }}
                    animate={{ rotateY: phase === 'opening' ? -116 : 0 }}
                    transition={{ duration: 0.72, ease: [0.68, 0, 0.22, 1] }}
                  >
                    <div className="absolute inset-3 rounded-tl-[110px] border border-[#F2A33A]/28" />
                    <span className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[#F8C268] shadow-[0_0_16px_#F2A33A]" />
                  </motion.div>
                  <motion.div
                    className="absolute inset-y-0 right-0 w-1/2 origin-right overflow-hidden rounded-tr-[135px] rounded-br-xl border-2 border-l border-[#F2A33A]/75 bg-gradient-to-bl from-[#2B1D29] via-[#1B1C3A] to-[#0B0C1A] shadow-2xl"
                    initial={{ rotateY: 0 }}
                    animate={{ rotateY: phase === 'opening' ? 116 : 0 }}
                    transition={{ duration: 0.72, ease: [0.68, 0, 0.22, 1] }}
                  >
                    <div className="absolute inset-3 rounded-tr-[110px] border border-[#F2A33A]/28" />
                    <span className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[#F8C268] shadow-[0_0_16px_#F2A33A]" />
                  </motion.div>
                </div>

                {/* Projector title card */}
                <motion.div
                  className="absolute z-30 px-6 text-center"
                  initial={{ opacity: 0, scale: 0.9, y: 10 }}
                  animate={{ opacity: phase === 'opening' ? 1 : 0.85, scale: phase === 'opening' ? 1 : 0.95, y: 0 }}
                  transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                >
                  <p className="text-[11px] font-bold uppercase tracking-[0.38em] text-[#F8C268]">
                    {phase === 'bw' ? 'Entering film mode' : 'Now entering'}
                  </p>
                  <p
                    className="display mt-2 text-4xl text-[#F6EFE2] sm:text-5xl md:text-6xl"
                    style={{ textShadow: `0 6px 32px ${circleColor}B3, 0 2px 10px rgba(0,0,0,0.85)` }}
                  >
                    {personName}’s World
                  </p>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom 35mm Film Matte Bar */}
        <div className="film-sprockets relative z-40 shrink-0 opacity-45" />
        <div className="relative z-40 flex h-11 shrink-0 items-center justify-between border-t border-white/12 bg-black/92 px-4 sm:px-6">
          <span className="text-[10px] uppercase tracking-[0.24em] text-white/50">Adhoori Cinema</span>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-[#F6B95E]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F6B95E]" />
            {phase === 'bw' ? 'Focusing…' : phase === 'opening' ? 'Unveiling' : 'Now Playing'}
          </span>
        </div>
      </motion.div>
    </div>
  )
}
