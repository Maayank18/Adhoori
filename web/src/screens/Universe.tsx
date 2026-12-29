import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { languageDisplayName } from '../app/i18n'
import { LanguageSelect } from '../components/cinema/LanguageSelect'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { AppShell } from '../components/layout/AppShell'
import { DEMO_MEMBERS, DEMO_MEMORIES } from '../demo/demoData'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

type UniverseTranslation = {
  language: string
  text: string
  audio_url: string | null
  peaks: number[]
  cloned: boolean
  note?: string | null
}

type UniverseMemory = {
  id: string
  title: string
  kind: string
  status: string
  photo_url: string | null
  audio_url: string | null
  peaks: number[]
  language?: string
  transcript?: string | null
  translations?: UniverseTranslation[]
  cloned: boolean
  heard: boolean
  story_id: string | null
}

type UniversePerson = {
  id: string
  name: string
  relation: string
  memories: UniverseMemory[]
}

export function UniverseScreen() {
  const token = useSession((s) => s.token)
  const setPreferredLang = useSession((s) => s.setLanguage)
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const demoHeardIds = useUniverseMode((s) => s.demoHeardIds)
  const demoUnlockedIds = useUniverseMode((s) => s.demoUnlockedIds)
  const markDemoHeard = useUniverseMode((s) => s.markDemoHeard)
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const [params] = useSearchParams()

  const [people, setPeople] = useState<UniversePerson[]>([])
  const [unread, setUnread] = useState(0)
  const [personIdx, setPersonIdx] = useState(0)
  const [memIdx, setMemIdx] = useState(0)
  const [dir, setDir] = useState<'left' | 'right' | 'up' | 'down'>('left')
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [activeLangByMem, setActiveLangByMem] = useState<Record<string, string>>({})
  const [trBusy, setTrBusy] = useState(false)
  const [trError, setTrError] = useState<string | null>(null)
  const [trCache, setTrCache] = useState<Record<string, Record<string, UniverseTranslation>>>({})

  useEffect(() => {
    if (isDemo) {
      const grouped: UniversePerson[] = []
      const pool = [{ id: 'demo-mayank', name: 'Mayank', relation: 'You · Host' }, ...DEMO_MEMBERS]
      for (const p of pool) {
        const mems = DEMO_MEMORIES.filter((m) => m.author_id === p.id)
        if (!mems.length) continue
        grouped.push({
          id: p.id,
          name: p.name,
          relation: p.relation,
          memories: mems.map((m) => ({
            id: m.id,
            title: m.title,
            kind: m.kind,
            status: demoUnlockedIds.includes(m.id) ? 'COMPLETE' : m.status,
            photo_url: m.photo_url,
            audio_url: m.audio_url,
            peaks: m.peaks,
            language: m.language,
            transcript: m.transcript_original,
            translations: m.translations,
            cloned: false,
            heard: demoHeardIds.includes(m.id) || !m.unheard,
            story_id: m.kind === 'adhoori' ? m.id : null,
          })),
        })
      }
      setPeople(grouped)
      setUnread(
        DEMO_MEMORIES.filter((m) => m.author_id !== 'demo-mayank' && m.unheard && !demoHeardIds.includes(m.id)).length,
      )
      const targetPerson = params.get('person')
      if (targetPerson) {
        const pIndex = grouped.findIndex((p) => p.id === targetPerson)
        if (pIndex >= 0) setPersonIdx(pIndex)
      }
      setLoaded(true)
      return
    }
    if (!token) {
      navigate('/')
      return
    }
    api<{ people: UniversePerson[]; unread_notifications: number }>('/universe', { token })
      .then((res) => {
        setPeople(res.people)
        setUnread(res.unread_notifications)
        const targetPerson = params.get('person')
        if (targetPerson) {
          const pIndex = res.people.findIndex((p) => p.id === targetPerson)
          if (pIndex >= 0) {
            setPersonIdx(pIndex)
            const targetMem = params.get('memory')
            if (targetMem) {
              const mIndex = res.people[pIndex].memories.findIndex((m) => m.id === targetMem)
              if (mIndex >= 0) setMemIdx(mIndex)
            }
          }
        }
        setLoaded(true)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not open the Memory Universe.')
        setLoaded(true)
      })
  }, [isDemo, demoHeardIds, demoUnlockedIds, token, navigate, params])

  const person = people[personIdx]
  const memory = person?.memories[memIdx]
  const activeLang = memory ? activeLangByMem[memory.id] || 'original' : 'original'

  const setActiveLangForMem = (memId: string, code: string) => {
    setActiveLangByMem((prev) => ({ ...prev, [memId]: code }))
  }

  const memCached: Record<string, UniverseTranslation> = {
    ...(memory?.id ? trCache[memory.id] || {} : {}),
  }
  for (const t of memory?.translations || []) {
    if (!memCached[t.language]) memCached[t.language] = t
  }
  const activeTranslation = activeLang !== 'original' ? memCached[activeLang] || null : null
  const displayAudio = activeTranslation?.audio_url || memory?.audio_url || ''
  const displayPeaks = activeTranslation?.peaks?.length ? activeTranslation.peaks : memory?.peaks || []
  const displayCaption = activeTranslation?.text || (activeLang === 'original' ? memory?.transcript || null : null)

  const handleLangChange = async (code: string) => {
    if (!memory) return
    setTrError(null)
    if (code === 'original' || code === memory.language) {
      setActiveLangForMem(memory.id, 'original')
      return
    }
    setPreferredLang(code)
    if (memCached[code]) {
      setActiveLangForMem(memory.id, code)
      return
    }
    if (isDemo) {
      setTrBusy(true)
      try {
        const res = await api<UniverseTranslation>('/demo/translate-speak', {
          body: {
            text: memory.transcript || memory.title,
            source_language: memory.language || 'hi-IN',
            target_language: code,
            want_audio: true,
          },
          retries: 0,
        })
        setTrCache((prev) => ({
          ...prev,
          [memory.id]: { ...(prev[memory.id] || {}), [res.language]: res },
        }))
        setActiveLangForMem(memory.id, res.language)
      } catch (err) {
        setTrError(err instanceof Error ? err.message : `Could not translate into ${languageDisplayName(code, true)} right now.`)
      } finally {
        setTrBusy(false)
      }
      return
    }
    if (!token) return
    setTrBusy(true)
    try {
      const res = await api<UniverseTranslation & { skipped?: boolean }>(`/memories/${memory.id}/translate`, {
        token,
        body: { language: code, mode: 'narrate' },
      })
      if (res.skipped) {
        setActiveLangForMem(memory.id, 'original')
        return
      }
      setTrCache((prev) => ({
        ...prev,
        [memory.id]: { ...(prev[memory.id] || {}), [res.language]: res },
      }))
      setActiveLangForMem(memory.id, res.language)
    } catch (err) {
      setTrError(err instanceof Error ? err.message : 'Translation unavailable right now.')
    } finally {
      setTrBusy(false)
    }
  }

  const nextMemory = useCallback(() => {
    if (!person) return
    if (memIdx < person.memories.length - 1) {
      setDir('left')
      setMemIdx((i) => i + 1)
    }
  }, [person, memIdx])

  const prevMemory = useCallback(() => {
    if (memIdx > 0) {
      setDir('right')
      setMemIdx((i) => i - 1)
    }
  }, [memIdx])

  const nextPerson = useCallback(() => {
    if (personIdx < people.length - 1) {
      setDir('up')
      setPersonIdx((i) => i + 1)
      setMemIdx(0)
    }
  }, [personIdx, people.length])

  const prevPerson = useCallback(() => {
    if (personIdx > 0) {
      setDir('down')
      setPersonIdx((i) => i - 1)
      setMemIdx(0)
    }
  }, [personIdx])

  // Keyboard arrow navigation for laptops
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') nextMemory()
      else if (e.key === 'ArrowLeft') prevMemory()
      else if (e.key === 'ArrowDown') nextPerson()
      else if (e.key === 'ArrowUp') prevPerson()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nextMemory, prevMemory, nextPerson, prevPerson])

  const initialOffset = reduce
    ? { opacity: 0 }
    : dir === 'left'
      ? { opacity: 0, x: 48, scale: 0.96 }
      : dir === 'right'
        ? { opacity: 0, x: -48, scale: 0.96 }
        : dir === 'up'
          ? { opacity: 0, y: 48, scale: 0.96 }
          : { opacity: 0, y: -48, scale: 0.96 }

  return (
    <AppShell unreadCount={unread} fullBleed>
      <div data-tour="universe-stage" className="relative flex min-h-[calc(100dvh-132px)] flex-col items-center justify-center overflow-hidden px-4 py-5 md:min-h-[calc(100dvh-76px)]">
        {/* Soft parallax atmospheric backdrop */}
        {memory?.photo_url && (
          <img
            src={memory.photo_url}
            alt=""
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 h-full w-full scale-110 object-cover opacity-20 blur-2xl transition-opacity duration-500"
          />
        )}

        {!loaded && <p className="muted relative z-10">Travelling into your Memory Universe…</p>}
        {error && <p className="dark-card relative z-10">{error}</p>}

        {loaded && people.length === 0 && !error && (
          <div className="relative z-10 max-w-lg overflow-hidden rounded-[28px] border border-[#F2A33A]/28 bg-[radial-gradient(circle_at_50%_0%,rgba(242,163,58,0.16),rgba(20,21,46,0.96)_62%)] p-7 text-center shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
            <div className="film-sprockets mb-5 opacity-45" />
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#F2A33A]/45 bg-[#F2A33A]/12 text-[#F8C268]">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-7 w-7" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-24 12 12)" />
                <circle cx="18.5" cy="7" r="1.2" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <h1 className="display mt-4 text-3xl text-[#F6EFE2]">Memory Universe</h1>
            <p className="muted mt-2 text-sm leading-relaxed">
              Swipe left &amp; right through one person’s speaking photos, and up &amp; down to move between people you love. Add your first memory to begin.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
              <Link to="/share-memory" className="btn inline-flex items-center justify-center">
                Share a speaking photo
              </Link>
              <Link to="/heirlooms" className="btn secondary inline-flex items-center justify-center">
                Scan old letters
              </Link>
            </div>
            <div className="film-sprockets mt-6 opacity-45" />
          </div>
        )}

        {person && memory && (
          <div className="relative z-10 flex w-full max-w-lg flex-col items-center gap-3.5">
            {/* Person indicator */}
            <div className="flex w-full items-center justify-between gap-2 text-xs text-[#F6EFE2]/82">
              <button
                type="button"
                disabled={personIdx === 0}
                onClick={prevPerson}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#F6EFE2]/18 bg-[#0E0F22]/78 px-3 font-medium backdrop-blur-md transition-colors hover:border-[#F2A33A]/55 disabled:opacity-30"
              >
                <span aria-hidden="true">↑</span>
                <span>Prev</span>
              </button>
              <Link
                to={`/aangan/${person.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#F2A33A]/35 bg-[#0E0F22]/82 px-3.5 py-1 font-semibold text-[#F8C268] backdrop-blur-md transition-colors hover:border-[#F2A33A]"
              >
                <span>{person.name}</span>
                <span className="text-[#F6EFE2]/45">·</span>
                <span className="text-[#F6EFE2]/75">
                  {personIdx + 1}/{people.length}
                </span>
              </Link>
              <button
                type="button"
                disabled={personIdx >= people.length - 1}
                onClick={nextPerson}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#F6EFE2]/18 bg-[#0E0F22]/78 px-3 font-medium backdrop-blur-md transition-colors hover:border-[#F2A33A]/55 disabled:opacity-30"
              >
                <span>Next</span>
                <span aria-hidden="true">↓</span>
              </button>
            </div>

            {/* Swipeable World Card (Left/Right = memories, Up/Down = people) */}
            <AnimatePresence mode="wait">
              <motion.article
                key={`${person.id}-${memory.id}`}
                initial={initialOffset}
                animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: reduce ? 0.18 : 0.3, ease: [0.2, 0.8, 0.2, 1] }}
                drag={reduce ? false : true}
                dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
                dragElastic={0.28}
                onDragEnd={(_, info) => {
                  if (Math.abs(info.offset.x) > Math.abs(info.offset.y)) {
                    if (info.offset.x < -60) nextMemory()
                    else if (info.offset.x > 60) prevMemory()
                  } else {
                    if (info.offset.y < -60) nextPerson()
                    else if (info.offset.y > 60) prevPerson()
                  }
                }}
                className="w-full cursor-grab overflow-hidden rounded-[28px] border border-[#F2A33A]/35 bg-[#0E0F22]/92 shadow-[0_28px_60px_rgba(0,0,0,0.55)] active:cursor-grabbing"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
                  {memory.photo_url && (
                    <img
                      src={memory.photo_url}
                      alt={memory.title}
                      draggable={false}
                      className={`h-full w-full object-cover ${
                        memory.kind === 'adhoori' && memory.status !== 'COMPLETE' ? 'sepia' : ''
                      }`}
                    />
                  )}
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 p-4 pt-12"
                    style={{ background: 'linear-gradient(180deg, transparent, rgba(14,15,34,0.92))' }}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F2A33A]">
                      {person.name} · {memIdx + 1} of {person.memories.length}
                    </p>
                    <h2 className="display mt-0.5 text-2xl text-[#F6EFE2]">{memory.title}</h2>
                  </div>
                </div>

                <div className="grid gap-3 p-4">
                  {/* Inline Sarvam 10-Language Switcher */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#F6B95E]/85">
                      {activeLang === 'original'
                        ? `Original · ${languageDisplayName(memory.language || 'hi-IN', true)}`
                        : `${languageDisplayName(activeLang)} · Sarvam`}
                    </span>
                    <LanguageSelect
                      variant="pill"
                      busy={trBusy}
                      value={activeLang}
                      originalCode={memory.language || 'hi-IN'}
                      excludeCode={memory.language}
                      cachedCodes={Object.keys(memCached)}
                      ariaLabel="Switch memory language in Universe (Sarvam Translate)"
                      title="Switch Indian language · Powered by Sarvam Translate & Bulbul"
                      onChange={(code) => void handleLangChange(code)}
                    />
                  </div>
                  {trError && <p className="text-[11px] text-[#F09A88]">{trError}</p>}

                  {/* Never autoplay before a tap */}
                  {displayAudio && (
                    <ReelPlayer
                      src={displayAudio}
                      peaks={displayPeaks}
                      onPlayingChange={(playing) => {
                        if (!playing || memory.heard) return
                        if (isDemo) markDemoHeard(memory.id)
                        else if (token) void api(`/memories/${memory.id}/heard`, { token, method: 'POST' }).catch(() => undefined)
                      }}
                    />
                  )}

                  {displayCaption && activeLang !== 'original' && (
                    <p className="rounded-xl border border-[#F6EFE2]/12 bg-[#161730]/75 px-3 py-2 text-xs leading-relaxed text-[#F6EFE2]/90">
                      {displayCaption}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link to={`/memory/${memory.id}`} className="btn secondary !min-h-10 !px-4 !text-xs inline-flex items-center">
                      Open &amp; Reply
                    </Link>
                    {memory.kind === 'adhoori' && memory.story_id && memory.status !== 'COMPLETE' && (
                      <Link
                        to={isDemo ? `/memory/${memory.id}` : `/story/${memory.story_id}/call`}
                        className="btn !min-h-10 !px-4 !text-xs inline-flex items-center"
                      >
                        {isDemo ? 'Simulate call' : 'Call to unlock'}
                      </Link>
                    )}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        aria-label="Previous memory"
                        disabled={memIdx === 0}
                        onClick={prevMemory}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A] disabled:opacity-30"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label="Next memory"
                        disabled={memIdx >= person.memories.length - 1}
                        onClick={nextMemory}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A] disabled:opacity-30"
                      >
                        →
                      </button>
                    </div>
                  </div>
                </div>
              </motion.article>
            </AnimatePresence>

            {/* Progress dots for current person's memories */}
            {person.memories.length > 1 && (
              <div className="flex items-center gap-1.5" aria-label="Memory position">
                {person.memories.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={`Memory ${idx + 1}: ${m.title}`}
                    onClick={() => {
                      setDir(idx > memIdx ? 'left' : 'right')
                      setMemIdx(idx)
                    }}
                    className="h-1.5 rounded-full transition-all"
                    style={{
                      width: idx === memIdx ? 22 : 6,
                      backgroundColor: idx === memIdx ? '#F2A33A' : 'rgba(246,239,226,0.28)',
                    }}
                  />
                ))}
              </div>
            )}

            <p className="muted flex flex-wrap items-center justify-center gap-1.5 text-center text-[11px]">
              <span>Swipe or press</span>
              <kbd className="rounded border border-[#F6EFE2]/20 bg-[#1B1C3A]/85 px-1.5 py-0.5 font-sans text-[10px] text-[#F6EFE2]/85">←</kbd>
              <kbd className="rounded border border-[#F6EFE2]/20 bg-[#1B1C3A]/85 px-1.5 py-0.5 font-sans text-[10px] text-[#F6EFE2]/85">→</kbd>
              <span>memories</span>
              <span className="text-[#F6EFE2]/35">·</span>
              <kbd className="rounded border border-[#F6EFE2]/20 bg-[#1B1C3A]/85 px-1.5 py-0.5 font-sans text-[10px] text-[#F6EFE2]/85">↑</kbd>
              <kbd className="rounded border border-[#F6EFE2]/20 bg-[#1B1C3A]/85 px-1.5 py-0.5 font-sans text-[10px] text-[#F6EFE2]/85">↓</kbd>
              <span>people</span>
              <span className="text-[#F6EFE2]/35">·</span>
              <Link to="/heirlooms" className="font-semibold text-[#F6B95E] hover:underline">
                Heirloom letters →
              </Link>
            </p>
          </div>
        )}
      </div>
    </AppShell>
  )
}
