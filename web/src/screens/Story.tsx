import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { languageDisplayName } from '../app/i18n'
import { Countdown } from '../components/cinema/Countdown'
import { Curtains } from '../components/cinema/Curtains'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { KenBurns } from '../components/cinema/KenBurns'
import { LanguageSelect } from '../components/cinema/LanguageSelect'
import { ReelPlayer, type ReelPlayerHandle } from '../components/cinema/ReelPlayer'
import { Subtitle, type SubtitleCue } from '../components/cinema/Subtitle'
import { TicketButton } from '../components/cinema/TicketButton'
import { TitleCard } from '../components/cinema/TitleCard'
import { usePolling } from '../hooks/usePolling'
import { useSession } from '../store/session'

type Phase =
  | 'loading'
  | 'countdown'
  | 'title'
  | 'playing'
  | 'silence'
  | 'curtain'
  | 'interval'
  | 'secondHalf'
  | 'credits'

type StoryData = {
  id: string
  status: string
  question: string
  title: string | null
  follow_up: string | null
  error: string | null
  suspense: boolean | null
  teller: { name: string; relation: string; language?: string }
  asker?: { name: string; language?: string }
  photo_url: string | null
  tag?: { x: number; y: number } | null
  audio: Record<string, { url: string; language: string; translated: boolean }>
  transcript_part1: string | null
  transcript_original_part1: string | null
  transcript_part2?: string | null
  cloned: boolean
  clone_status?: string
  step?: string
  subtitles?: Record<string, SubtitleCue[]>
  peaks?: Record<string, number[]>
}

type Action =
  | { type: 'LOADED_READY'; complete: boolean; revisit: boolean }
  | { type: 'COUNTDOWN_DONE' }
  | { type: 'TITLE_DONE' }
  | { type: 'PART1_ENDED' }
  | { type: 'SILENCE_DONE' }
  | { type: 'CURTAIN_CLOSED' }
  | { type: 'REPLAY_PART1' }
  | { type: 'WATCH_SECOND_HALF' }
  | { type: 'PART2_ENDED' }
  | { type: 'DISMISS_INTERVAL' }

function phaseReducer(state: Phase, action: Action): Phase {
  switch (action.type) {
    case 'LOADED_READY':
      if (state !== 'loading') return state
      if (action.complete) return 'secondHalf'
      if (action.revisit) return 'interval'
      return 'countdown'
    case 'COUNTDOWN_DONE':
      return 'title'
    case 'TITLE_DONE':
      return 'playing'
    case 'PART1_ENDED':
      return 'silence'
    case 'SILENCE_DONE':
      return 'curtain'
    case 'CURTAIN_CLOSED':
      return 'interval'
    case 'REPLAY_PART1':
      return 'playing'
    case 'WATCH_SECOND_HALF':
      return 'secondHalf'
    case 'PART2_ENDED':
      return 'credits'
    case 'DISMISS_INTERVAL':
      return 'playing'
    default:
      return state
  }
}

const STEPS = [
  { key: 'listening', label: 'Listening' },
  { key: 'cutting', label: 'Finding the moment' },
  { key: 'translating', label: 'Translating' },
  { key: 'voice', label: 'Preparing the voice' },
]

export function StoryScreen() {
  const { id } = useParams()
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const playerRef = useRef<ReelPlayerHandle>(null)
  const timersRef = useRef<number[]>([])

  const [story, setStory] = useState<StoryData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [phase, dispatch] = useReducer(phaseReducer, 'loading')
  const [original, setOriginal] = useState(false)
  const [trLang, setTrLang] = useState<string>('default')
  const [trMap, setTrMap] = useState<Record<string, { part1: string; part2: string | null }>>({})
  const [trBusy, setTrBusy] = useState(false)
  const [trError, setTrError] = useState<string | null>(null)
  const [cue, setCue] = useState<SubtitleCue | null>(null)
  const [cueIndex, setCueIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [activeSrc, setActiveSrc] = useState('')
  const srcKeyRef = useRef('')

  const schedule = useCallback((fn: () => void, ms: number) => {
    const t = window.setTimeout(fn, ms)
    timersRef.current.push(t)
    return t
  }, [])

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t))
      timersRef.current = []
    }
  }, [])

  const pickAudioInfo = useCallback((data: StoryData, useOriginal: boolean, currentPhase: Phase) => {
    const isPart2 = (currentPhase === 'secondHalf' || currentPhase === 'credits') && data.status === 'COMPLETE'
    if (isPart2) {
      const key = useOriginal && data.audio.part2_original ? 'part2_original' : 'part2'
      return { key, entry: data.audio[key] || data.audio.part1 }
    }
    const key = useOriginal && data.audio.part1_original ? 'part1_original' : 'part1'
    return { key, entry: data.audio[key] || data.audio.part1_original }
  }, [])

  const load = useCallback(
    async (forceRefreshSrc = false) => {
      if (!id || !token) return
      try {
        const data = await api<StoryData>(`/stories/${id}`, { token })
        setStory(data)
        setError(null)
        if (['ADHOORI', 'CALLING', 'COMPLETE'].includes(data.status)) {
          const seenKey = `adhoori.seen.${data.id}`
          const alreadySeen = Boolean(sessionStorage.getItem(seenKey))
          dispatch({
            type: 'LOADED_READY',
            complete: data.status === 'COMPLETE',
            revisit: alreadySeen && data.suspense !== false && data.status !== 'COMPLETE',
          })
          if (forceRefreshSrc) {
            const info = pickAudioInfo(data, original, data.status === 'COMPLETE' ? 'secondHalf' : 'playing')
            if (info.entry?.url) setActiveSrc(info.entry.url)
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not open this story.')
      }
    },
    [id, token, original, pickAudioInfo],
  )

  useEffect(() => {
    srcKeyRef.current = ''
    setActiveSrc('')
    if (!token) {
      navigate('/')
      return
    }
    void load()
  }, [id, token])

  // Keep polling while incomplete (including ADHOORI) so late unlocks appear; pause on hidden tab.
  const shouldPoll = Boolean(
    story && ['ASKED', 'RECORDED', 'PROCESSING', 'ADHOORI', 'CALLING'].includes(story.status),
  )
  usePolling(() => void load(false), 3000, shouldPoll)

  // Stable audio src: only update when part/language key changes, never on routine polls.
  useEffect(() => {
    if (!story) return
    if (!['ADHOORI', 'CALLING', 'COMPLETE'].includes(story.status)) return
    const info = pickAudioInfo(story, original, phase)
    const logicalKey = `${story.id}:${info.key}`
    if (info.entry?.url && (!activeSrc || srcKeyRef.current !== logicalKey)) {
      srcKeyRef.current = logicalKey
      setActiveSrc(info.entry.url)
    }
  }, [story, original, phase, activeSrc, pickAudioInfo])

  // When story transitions to COMPLETE during a revisit, jump smoothly to secondHalf.
  useEffect(() => {
    if (story?.status === 'COMPLETE' && (phase === 'interval' || phase === 'curtain' || phase === 'silence')) {
      dispatch({ type: 'WATCH_SECOND_HALF' })
    }
  }, [story?.status, phase])

  // Title card auto-advance after 1.5s.
  useEffect(() => {
    if (phase !== 'title') return
    const t = schedule(() => dispatch({ type: 'TITLE_DONE' }), reduce ? 350 : 1500)
    return () => window.clearTimeout(t)
  }, [phase, reduce, schedule])

  // Silence -> Curtain -> Interval sequence.
  useEffect(() => {
    if (phase !== 'silence') return
    const t = schedule(() => dispatch({ type: 'SILENCE_DONE' }), reduce ? 200 : 1100)
    return () => window.clearTimeout(t)
  }, [phase, reduce, schedule])

  // Auto-hide controls after 3s while playing.
  const showControls = !isPlaying || (phase !== 'playing' && phase !== 'secondHalf') || controlsVisible
  useEffect(() => {
    if (!isPlaying || (phase !== 'playing' && phase !== 'secondHalf')) return
    const t = schedule(() => setControlsVisible(false), 3000)
    return () => window.clearTimeout(t)
  }, [isPlaying, phase, controlsVisible, schedule])

  const switchLanguage = () => {
    const nextOriginal = !original
    setOriginal(nextOriginal)
    if (!story) return
    const nextInfo = pickAudioInfo(story, nextOriginal, phase)
    const nextCues = story.subtitles?.[nextInfo.key] || []
    const targetCue = nextCues[Math.min(cueIndex, Math.max(0, nextCues.length - 1))]
    if (nextInfo.entry?.url) {
      srcKeyRef.current = `${story.id}:${nextInfo.key}`
      setActiveSrc(nextInfo.entry.url)
      if (targetCue) {
        schedule(() => playerRef.current?.seekToTime(targetCue.start), 120)
      }
    }
  }

  const handleAudioError = () => {
    const savedTime = playerRef.current?.getCurrentTime() || 0
    void load(true).then(() => {
      if (savedTime > 0) schedule(() => playerRef.current?.seekToTime(savedTime), 250)
    })
  }

  const retry = async () => {
    if (!id || !token) return
    await api(`/stories/${id}/retry`, { token, method: 'POST' })
    void load()
  }

  if (!story) {
    return (
      <FilmFrame>
        <main className="screen flex flex-col items-center justify-center gap-4 text-center">
          <p className={error ? 'text-[#F6EFE2]' : 'muted'}>{error || 'Opening the film reel…'}</p>
          {error && (
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={() => void load()}>
                Try again
              </button>
              <Link to="/" className="btn secondary">
                Back
              </Link>
            </div>
          )}
        </main>
      </FilmFrame>
    )
  }

  const activeInfo = pickAudioInfo(story, original, phase)
  const activeCues = story.subtitles?.[activeInfo.key] || []
  const activePeaks = story.peaks?.[activeInfo.key]
  const isPart2 = (phase === 'secondHalf' || phase === 'credits') && story.status === 'COMPLETE'
  const processing = ['ASKED', 'RECORDED', 'PROCESSING'].includes(story.status)
  const stepIndex = Math.max(
    0,
    STEPS.findIndex((s) => s.key === (story.step || 'listening')),
  )
  const tagX = story.tag?.x ?? 0.5
  const tagY = story.tag?.y ?? 0.4
  const voiceBadge = (() => {
    if (original || !story.cloned) {
      if (story.clone_status === 'failed') return 'Original voice (cloning unavailable)'
      if (story.clone_status === 'rejected') return 'Original voice (chosen by teller)'
      return `Original voice · ${story.teller.name}`
    }
    return `Translated, in ${story.teller.name}'s voice`
  })()

  return (
    <FilmFrame letterbox={['playing', 'silence', 'secondHalf'].includes(phase)}>
      <main
        className="screen relative pb-14"
        onClick={() => {
          if (isPlaying && !controlsVisible) setControlsVisible(true)
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <Link to="/" className="muted text-sm">
            ← Back
          </Link>
          <span className="text-xs uppercase tracking-[0.22em] text-[#F2A33A]">
            {story.status === 'COMPLETE' ? 'Complete film' : story.status === 'ADHOORI' ? 'First half' : 'In progress'}
          </span>
        </div>

        {/* Processing / Editing screen with real step indicator */}
        {processing && (
          <section className="mt-4">
            {story.photo_url && (
              <img src={story.photo_url} alt="" className="sepia h-52 w-full rounded-[22px] object-cover opacity-85" />
            )}
            <div className="dark-card mt-5 text-center">
              <svg viewBox="0 0 64 64" className="reel-spin mx-auto h-14 w-14 text-[#F2A33A]" fill="none">
                <circle cx="32" cy="32" r="28" stroke="currentColor" strokeWidth="4" />
                <circle cx="32" cy="18" r="5" fill="currentColor" />
                <circle cx="46" cy="32" r="5" fill="currentColor" />
                <circle cx="32" cy="46" r="5" fill="currentColor" />
                <circle cx="18" cy="32" r="5" fill="currentColor" />
                <circle cx="32" cy="32" r="4" fill="#F6EFE2" />
              </svg>
              <h1 className="display mt-3 text-3xl">
                {story.status === 'ASKED' ? `Waiting for ${story.teller.name}` : 'Editing your film…'}
              </h1>
              {story.status !== 'ASKED' && (
                <ul className="mt-4 grid gap-2 text-left">
                  {STEPS.map((st, idx) => {
                    const done = story.step === 'done' || idx < stepIndex
                    const active = story.step !== 'done' && idx === stepIndex
                    return (
                      <li key={st.key} className="flex items-center gap-3 text-sm">
                        <span
                          className="flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold"
                          style={{
                            borderColor: done || active ? '#F2A33A' : 'rgba(246,239,226,0.25)',
                            backgroundColor: done ? '#F2A33A' : 'transparent',
                            color: done ? '#0E0F22' : '#F6EFE2',
                          }}
                        >
                          {done ? '✓' : idx + 1}
                        </span>
                        <span className={active ? 'font-bold text-[#F2A33A]' : done ? 'text-[#F6EFE2]' : 'text-[#F6EFE2]/50'}>
                          {st.label}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
              <p className="muted mt-4 text-sm">You can close this and come back.</p>
            </div>
          </section>
        )}

        {story.status === 'FAILED' && (
          <div className="card mt-6">
            <h2 className="display text-2xl">The reel jammed</h2>
            <p className="mt-2">{story.error || 'We could not finish this story.'}</p>
            <TicketButton label="Try again" className="mt-4" onClick={() => void retry()} />
          </div>
        )}

        {/* Ready states */}
        {['ADHOORI', 'CALLING', 'COMPLETE'].includes(story.status) && (
          <section className="mt-2">
            {phase === 'countdown' && (
              <Countdown onDone={() => dispatch({ type: 'COUNTDOWN_DONE' })} />
            )}

            {phase === 'title' && (
              <button
                type="button"
                className="w-full"
                onClick={() => dispatch({ type: 'TITLE_DONE' })}
              >
                <TitleCard
                  kicker={story.teller.name}
                  title={story.title || 'An unfinished story'}
                  subtitle={story.question}
                />
              </button>
            )}

            {['playing', 'silence', 'curtain', 'interval', 'secondHalf', 'credits'].includes(phase) && (
              <>
                <div className="relative">
                  {story.photo_url && (
                    <KenBurns
                      src={story.photo_url}
                      alt={story.title || 'Family photo'}
                      originX={tagX}
                      originY={tagY}
                      playing={isPlaying && !['silence', 'curtain', 'interval'].includes(phase)}
                      sepia={story.status !== 'COMPLETE'}
                      revealColor={isPart2}
                      className="h-72 w-full"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 rounded-b-[22px]"
                    style={{
                      background:
                        'linear-gradient(180deg, transparent 0%, rgba(14, 15, 34, 0.72) 55%, rgba(14, 15, 34, 0.94) 100%)',
                    }}
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-3.5">
                    <Subtitle
                      cue={
                        phase === 'silence'
                          ? { text: `${cue?.text || story.transcript_part1 || ''}…`, start: 0, end: 1 }
                          : cue
                      }
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <h1 className="display text-3xl leading-tight">{story.title || 'An unfinished story'}</h1>
                  <span className="translated-label">{voiceBadge}</span>
                </div>

                {activeSrc && (
                  <div
                    className="mt-4 transition-opacity duration-300"
                    style={{ opacity: showControls ? 1 : 0.45 }}
                  >
                    <ReelPlayer
                      ref={playerRef}
                      src={activeSrc}
                      peaks={activePeaks}
                      cues={activeCues}
                      autoPlay={phase === 'playing'}
                      onCue={(c, idx) => {
                        setCue(c)
                        if (idx >= 0) setCueIndex(idx)
                      }}
                      onPlayingChange={setIsPlaying}
                      onError={handleAudioError}
                      onEnded={() => {
                        if (phase === 'secondHalf') {
                          dispatch({ type: 'PART2_ENDED' })
                        } else if (story.status === 'COMPLETE' && phase === 'playing') {
                          dispatch({ type: 'WATCH_SECOND_HALF' })
                          schedule(() => void playerRef.current?.play(), 220)
                        } else if (story.status !== 'COMPLETE' && story.suspense !== false) {
                          sessionStorage.setItem(`adhoori.seen.${story.id}`, '1')
                          dispatch({ type: 'PART1_ENDED' })
                        }
                      }}
                    />
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="btn secondary !min-h-10 !px-4 !text-sm"
                        onClick={() => {
                          setTrLang('default')
                          switchLanguage()
                        }}
                      >
                        {original ? 'Translated' : 'Original'}
                      </button>
                      <LanguageSelect
                        variant="pill"
                        busy={trBusy}
                        value={trLang === 'default' ? '' : trLang}
                        cachedCodes={Object.keys(trMap)}
                        placeholder="All 10 Indian languages…"
                        ariaLabel="Translate story letter (Sarvam Translate)"
                        title="Switch letter & captions to any Indian language · Powered by Sarvam Translate"
                        className="!h-10"
                        onChange={(code) => {
                          if (!code || !token || !story) return
                          setTrError(null)
                          if (trMap[code]) {
                            setTrLang(code)
                            return
                          }
                          setTrBusy(true)
                          api<{ language: string; part1: string; part2: string | null }>(
                            `/stories/${story.id}/translate`,
                            { token, body: { language: code } },
                          )
                            .then((res) => {
                              setTrMap((prev) => ({ ...prev, [res.language]: { part1: res.part1, part2: res.part2 } }))
                              setTrLang(res.language)
                            })
                            .catch((err) =>
                              setTrError(
                                err instanceof Error
                                  ? err.message
                                  : `Could not translate into ${languageDisplayName(code, true)} right now.`,
                              ),
                            )
                            .finally(() => setTrBusy(false))
                        }}
                      />
                      {story.status === 'COMPLETE' && (
                        <button
                          type="button"
                          className="btn secondary !min-h-10 !px-4 !text-sm"
                          onClick={() => {
                            dispatch({ type: 'REPLAY_PART1' })
                            schedule(() => void playerRef.current?.play(), 150)
                          }}
                        >
                          Watch first half
                        </button>
                      )}
                    </div>
                    {trError && <p className="mt-2 text-xs text-[#F09A88]">{trError}</p>}
                  </div>
                )}

                {/* Heirloom Cream Letter Card */}
                {(story.transcript_part1 || story.transcript_original_part1) && (
                  <article className="relative mt-6 overflow-hidden rounded-[22px] bg-[#F6EFE2] p-5 text-[#241C16] shadow-2xl">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-2.5 rounded-[16px] border border-[#8E2F2A]/22"
                    />
                    <div className="relative px-2 py-1">
                      <div className="mb-3 flex items-center justify-between border-b border-[#241C16]/12 pb-2.5">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#8E2F2A] text-xs font-bold text-[#F6EFE2] shadow-sm">
                            अ
                          </span>
                          <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#8E2F2A]">
                            From {story.teller.name}’s voice
                          </span>
                        </div>
                        <span className="text-[11px] font-semibold text-[#241C16]/55">
                          {story.status === 'COMPLETE' ? 'Complete letter' : 'Half letter'}
                        </span>
                      </div>
                      <p className="text-[17px] leading-[1.75] text-[#241C16]/92">
                        {trLang !== 'default' && trMap[trLang]
                          ? trMap[trLang].part1
                          : original
                            ? story.transcript_original_part1
                            : story.transcript_part1}
                      </p>
                      {story.status === 'COMPLETE' && story.transcript_part2 ? (
                        <div className="mt-4 border-t border-dashed border-[#5E8C6A]/50 pt-4">
                          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#5E8C6A]">
                            Unlocked ending
                          </p>
                          <p className="text-[17px] leading-[1.75] text-[#241C16]">
                            {trLang !== 'default' && trMap[trLang]?.part2
                              ? trMap[trLang].part2
                              : story.transcript_part2}
                          </p>
                        </div>
                      ) : story.suspense !== false ? (
                        <div className="mt-4 rounded-xl border border-dashed border-[#8E2F2A]/40 bg-[#8E2F2A]/[0.06] px-4 py-3 text-center">
                          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#8E2F2A]">
                            Sealed · कहानी अभी बाकी है
                          </p>
                          <p className="mt-1 text-xs text-[#241C16]/70">
                            The rest of this letter opens after a 60-second call with {story.teller.name}.
                          </p>
                        </div>
                      ) : null}
                    </div>
                  </article>
                )}

                {story.suspense === false && story.status !== 'COMPLETE' && (
                  <div className="dark-card mt-5">
                    <h2 className="display text-2xl">A story to talk about</h2>
                    <p className="muted mt-2">
                      There is no locked ending for this memory. Call {story.teller.name} whenever you feel ready.
                    </p>
                    <TicketButton
                      label={`Call ${story.teller.name}`}
                      className="mt-4"
                      onClick={() => navigate(`/story/${story.id}/call`)}
                    />
                  </div>
                )}

                {phase === 'credits' && story.status === 'COMPLETE' && (
                  <motion.div
                    className="dark-card mt-6 text-center"
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <p className="text-xs uppercase tracking-[0.28em] text-[#F2A33A]">End credits</p>
                    <p className="display mt-3 text-2xl">
                      Told by {story.teller.name}
                    </p>
                    <p className="muted mt-1">
                      Asked by {story.asker?.name || 'you'}
                    </p>
                    <div className="mt-5 grid gap-2">
                      <TicketButton label="Ask the next question" onClick={() => navigate('/')} />
                      <button
                        type="button"
                        className="btn secondary w-full"
                        onClick={() => {
                          dispatch({ type: 'REPLAY_PART1' })
                          schedule(() => void playerRef.current?.play(), 150)
                        }}
                      >
                        Watch the full film
                      </button>
                    </div>
                  </motion.div>
                )}
              </>
            )}
          </section>
        )}

        {/* Signature Interval Curtains & Card */}
        <Curtains
          visible={phase === 'curtain' || phase === 'interval'}
          open={false}
          onDone={phase === 'curtain' ? () => dispatch({ type: 'CURTAIN_CLOSED' }) : undefined}
        />

        {phase === 'interval' && story.suspense !== false && (
          <motion.div
            className="fixed inset-0 z-40 flex flex-col items-center justify-center px-6 text-center"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0.2 : 0.45 }}
          >
            <p className="text-xs uppercase tracking-[0.34em] text-[#F2A33A]">मध्यांतर · INTERVAL</p>
            <h2 className="display mt-3 text-4xl text-[#F6EFE2] md:text-5xl">कहानी अभी बाकी है</h2>
            {story.follow_up && <p className="mt-3 max-w-md text-base text-[#F6EFE2]/85">{story.follow_up}</p>}
            <div className="mt-8 grid w-full max-w-sm gap-3">
              <TicketButton
                label={`Call ${story.teller.name} for the second half`}
                onClick={() => navigate(`/story/${story.id}/call`)}
              />
              <button
                type="button"
                className="btn secondary w-full"
                onClick={() => {
                  dispatch({ type: 'REPLAY_PART1' })
                  schedule(() => void playerRef.current?.play(), 150)
                }}
              >
                Replay first half
              </button>
              <button
                type="button"
                className="btn ghost w-full !text-[#F6EFE2]"
                onClick={() => dispatch({ type: 'DISMISS_INTERVAL' })}
              >
                Later · Save for tonight
              </button>
            </div>
          </motion.div>
        )}
      </main>
    </FilmFrame>
  )
}
