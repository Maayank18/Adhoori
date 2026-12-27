import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../api/client'
import { useRecorder } from '../../audio/useRecorder'
import { useSession } from '../../store/session'

export type VoiceReplyTranslation = {
  language: string
  text: string
  audio_url: string | null
  peaks: number[]
  cloned: boolean
  note?: string | null
}

export type ThreadReply = {
  id: string
  kind: string
  author_id?: string
  author_name: string
  text_content: string | null
  reaction: string | null
  audio_url: string | null
  peaks?: number[]
  duration_ms?: number
  language?: string
  same_language?: boolean
  transcript?: string | null
  translated?: VoiceReplyTranslation | null
  can_translate_in_voice?: boolean
  created_at: string
}

type Props = {
  endpoint: string
  replies: ThreadReply[]
  title?: string
  subtitle?: string
  emptyText?: string
  onRefresh: () => void
  onReplyUpdate?: (replyId: string, tr: VoiceReplyTranslation) => void
  onLocalSend?: (reply: ThreadReply) => void
  maxSeconds?: number
}

const REACTIONS = ['♥', '🥹', '🙏', '😂', '✨']

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function MiniWavePlayer({
  src,
  peaks,
  durationMs = 0,
  isMine = false,
}: {
  src: string
  peaks?: number[]
  durationMs?: number
  isMine?: boolean
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(durationMs > 0 ? durationMs / 1000 : 0)

  const bars = useMemo(() => {
    const raw = peaks && peaks.length >= 8 ? peaks : Array.from({ length: 28 }, (_, i) => 0.25 + ((i * 23) % 60) / 100)
    // Downsample smoothly to 28 bars for compact chat bubbles
    const target = 28
    if (raw.length <= target) return raw
    const step = raw.length / target
    return Array.from({ length: target }, (_, i) => raw[Math.min(raw.length - 1, Math.floor(i * step))])
  }, [peaks])

  useEffect(() => {
    setPlaying(false)
    setCurrent(0)
  }, [src])

  const toggle = async () => {
    const el = audioRef.current
    if (!el) return
    if (el.paused) {
      try {
        await el.play()
      } catch {
        setPlaying(false)
      }
    } else {
      el.pause()
    }
  }

  const progress = duration > 0 ? current / duration : 0

  return (
    <div className="flex items-center gap-2.5">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setDuration(d)
        }}
        onTimeUpdate={(e) => {
          setCurrent(e.currentTarget.currentTime)
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDuration(e.currentTarget.duration)
          }
        }}
        onEnded={() => {
          setPlaying(false)
          setCurrent(0)
        }}
      />
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95"
        style={{
          backgroundColor: isMine ? '#F2A33A' : 'rgba(246,239,226,0.92)',
          color: '#0E0F22',
        }}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 translate-x-[1px]" aria-hidden="true">
            <path d="M7 5.5v13l11-6.5-11-6.5Z" />
          </svg>
        )}
      </button>

      <div
        role="slider"
        tabIndex={0}
        aria-label="Voice note position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(current)}
        className="flex h-8 flex-1 cursor-pointer items-center gap-[2px]"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
          if (audioRef.current && audioRef.current.duration) {
            audioRef.current.currentTime = ratio * audioRef.current.duration
          }
        }}
      >
        {bars.map((peak, i) => {
          const active = i / bars.length <= progress
          return (
            <span
              key={i}
              className="flex-1 rounded-full transition-colors"
              style={{
                height: `${Math.max(20, Math.min(100, Math.round(peak * 100)))}%`,
                backgroundColor: active
                  ? '#F2A33A'
                  : isMine
                    ? 'rgba(242,163,58,0.28)'
                    : 'rgba(246,239,226,0.26)',
              }}
            />
          )
        })}
      </div>

      <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-[#F6EFE2]/70">
        {fmtSec(playing || current > 0 ? current : duration)}
      </span>
    </div>
  )
}

function VoiceBubble({
  reply,
  isMine,
  token,
  onTranslated,
}: {
  reply: ThreadReply
  isMine: boolean
  token: string | null
  onTranslated: (replyId: string, tr: VoiceReplyTranslation) => void
}) {
  const [localTr, setLocalTr] = useState<VoiceReplyTranslation | null>(reply.translated || null)
  const [showTranslated, setShowTranslated] = useState<boolean>(Boolean(reply.translated))
  const [trBusy, setTrBusy] = useState(false)
  const [trError, setTrError] = useState<string | null>(null)

  const activeTr = localTr || reply.translated || null
  const useTrAudio = Boolean(showTranslated && activeTr?.audio_url)
  const playSrc = useTrAudio ? activeTr!.audio_url! : reply.audio_url || ''
  const playPeaks = useTrAudio ? activeTr!.peaks : reply.peaks
  const canOfferTranslate = Boolean(!isMine && reply.kind === 'voice' && !reply.same_language && !activeTr)

  const requestTranslation = async () => {
    if (!token || trBusy) return
    setTrBusy(true)
    setTrError(null)
    try {
      const res = await api<VoiceReplyTranslation & { skipped?: boolean }>(`/replies/${reply.id}/translate`, {
        token,
        body: { mode: reply.can_translate_in_voice ? 'voice' : 'text' },
      })
      if (!res.skipped) {
        const next: VoiceReplyTranslation = {
          language: res.language,
          text: res.text,
          audio_url: res.audio_url,
          peaks: res.peaks || [],
          cloned: Boolean(res.cloned),
          note: res.note,
        }
        setLocalTr(next)
        setShowTranslated(true)
        onTranslated(reply.id, next)
      }
    } catch (err) {
      setTrError(err instanceof Error ? err.message : 'Could not translate right now.')
    } finally {
      setTrBusy(false)
    }
  }

  return (
    <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
      <div
        className="w-full max-w-[92%] rounded-2xl border px-3.5 py-2.5"
        style={{
          borderColor: isMine ? 'rgba(242,163,58,0.38)' : 'rgba(246,239,226,0.14)',
          backgroundColor: isMine ? 'rgba(242,163,58,0.11)' : 'rgba(14,15,34,0.8)',
        }}
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className={`text-[11px] font-bold ${isMine ? 'text-[#F6B95E]' : 'text-[#F6EFE2]/82'}`}>
            {isMine ? 'You' : reply.author_name}
          </span>
          {activeTr && showTranslated && (
            <span className="rounded-full border border-[#F2A33A]/40 bg-[#F2A33A]/15 px-2 py-0.5 text-[10px] font-semibold text-[#F6B95E]">
              {activeTr.cloned ? `In ${reply.author_name}’s voice` : 'Translated text'}
            </span>
          )}
        </div>

        {reply.kind === 'reaction' && <p className="text-2xl leading-none">{reply.reaction}</p>}

        {reply.text_content && <p className="text-sm leading-relaxed text-[#F6EFE2]">{reply.text_content}</p>}

        {reply.kind === 'voice' && playSrc && (
          <MiniWavePlayer src={playSrc} peaks={playPeaks} durationMs={reply.duration_ms} isMine={isMine} />
        )}

        {activeTr && showTranslated && activeTr.text && (
          <p className="mt-2 rounded-xl bg-[#0E0F22]/65 px-2.5 py-1.5 text-xs leading-relaxed text-[#F6EFE2]/88">
            {activeTr.text}
          </p>
        )}

        {activeTr && showTranslated && activeTr.note && (
          <p className="mt-1 text-[10px] text-[#F6EFE2]/55">{activeTr.note}</p>
        )}

        {/* Language actions — only shown when relevant! */}
        {(canOfferTranslate || activeTr) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {activeTr ? (
              <button
                type="button"
                onClick={() => setShowTranslated((prev) => !prev)}
                className="rounded-full border border-[#F6EFE2]/18 bg-[#1B1C3A]/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#F6EFE2]/82 transition-colors hover:border-[#F2A33A]/55"
              >
                {showTranslated ? 'Play original' : activeTr.cloned ? 'Hear translated' : 'Show translation'}
              </button>
            ) : (
              <button
                type="button"
                disabled={trBusy}
                onClick={() => void requestTranslation()}
                className="rounded-full border border-[#F2A33A]/40 bg-[#F2A33A]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#F6B95E] transition-colors hover:bg-[#F2A33A]/20 disabled:opacity-50"
              >
                {trBusy
                  ? 'Translating…'
                  : reply.can_translate_in_voice
                    ? `Translate in ${reply.author_name}’s voice`
                    : 'Translate text'}
              </button>
            )}
          </div>
        )}

        {trError && <p className="mt-1 text-[11px] text-[#F09A88]">{trError}</p>}
      </div>
    </div>
  )
}

export function VoiceThread({
  endpoint,
  replies,
  title = 'Voice thread',
  subtitle = 'Real voices back and forth — tap the mic to reply.',
  emptyText = 'No notes yet. Send the first voice reply or reaction.',
  onRefresh,
  onReplyUpdate,
  onLocalSend,
  maxSeconds = 35,
}: Props) {
  const token = useSession((s) => s.token)
  const myId = useSession((s) => s.memberId)
  const reduce = useReducedMotion()
  const recorder = useRecorder()

  const [mode, setMode] = useState<'voice' | 'text'>('voice')
  const [replyText, setReplyText] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stopRef = useRef(recorder.stop)
  useEffect(() => {
    stopRef.current = recorder.stop
  }, [recorder.stop])

  // Auto-timer + hard 35s cap so voice notes stay snappy & low-cost
  useEffect(() => {
    if (!recorder.recording) {
      setElapsed(0)
      return
    }
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000)
      setElapsed(s)
      if (s >= maxSeconds) {
        stopRef.current()
      }
    }, 250)
    return () => window.clearInterval(timer)
  }, [recorder.recording, maxSeconds])

  const sendReaction = async (emoji: string) => {
    if (onLocalSend) {
      onLocalSend({
        id: `demo-r-${Date.now()}`,
        kind: 'reaction',
        author_id: myId || 'demo-mayank',
        author_name: 'You',
        reaction: emoji,
        text_content: null,
        audio_url: null,
        created_at: new Date().toISOString(),
      })
      return
    }
    if (!token || busy) return
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('kind', 'reaction')
      form.append('reaction', emoji)
      await api(endpoint, { token, form })
      onRefresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reaction.')
    } finally {
      setBusy(false)
    }
  }

  const sendTextReply = async () => {
    if (!replyText.trim()) return
    if (onLocalSend) {
      onLocalSend({
        id: `demo-t-${Date.now()}`,
        kind: 'text',
        author_id: myId || 'demo-mayank',
        author_name: 'You',
        reaction: null,
        text_content: replyText.trim(),
        audio_url: null,
        created_at: new Date().toISOString(),
      })
      setReplyText('')
      return
    }
    if (!token || busy) return
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('kind', 'text')
      form.append('text_content', replyText.trim())
      await api(endpoint, { token, form })
      setReplyText('')
      onRefresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send note.')
    } finally {
      setBusy(false)
    }
  }

  const sendVoiceReply = async () => {
    if (!recorder.blob) return
    if (onLocalSend) {
      const localUrl = URL.createObjectURL(recorder.blob)
      onLocalSend({
        id: `demo-v-${Date.now()}`,
        kind: 'voice',
        author_id: myId || 'demo-mayank',
        author_name: 'You',
        reaction: null,
        text_content: null,
        audio_url: localUrl,
        duration_ms: elapsed * 1000,
        language: 'hi-IN',
        same_language: true,
        created_at: new Date().toISOString(),
      })
      recorder.reset()
      return
    }
    if (!token || busy) return
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('kind', 'voice')
      form.append('file', recorder.blob, 'reply.webm')
      await api(endpoint, { token, form })
      recorder.reset()
      onRefresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send voice note.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-5 shadow-[0_18px_40px_rgba(0,0,0,0.3)]">
      <div>
        <h2 className="display text-2xl text-[#F6EFE2]">{title}</h2>
        <p className="mt-0.5 text-xs text-[#F6EFE2]/65">{subtitle}</p>
      </div>

      {/* Quick reaction strip */}
      <div className="flex flex-wrap gap-2">
        {REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            disabled={busy}
            onClick={() => void sendReaction(emoji)}
            aria-label={`React with ${emoji}`}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/16 bg-[#0E0F22]/75 text-base transition-transform hover:scale-105 hover:border-[#F2A33A]/60 active:scale-95"
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* Voice letter timeline */}
      <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
        {replies.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#F6EFE2]/14 bg-[#0E0F22]/45 px-4 py-5 text-center text-xs text-[#F6EFE2]/62">
            {emptyText}
          </p>
        ) : (
          replies.map((r) => (
            <VoiceBubble
              key={r.id}
              reply={r}
              isMine={Boolean((myId && r.author_id === myId) || (onLocalSend && r.author_id === 'demo-mayank'))}
              token={token}
              onTranslated={(id, tr) => onReplyUpdate?.(id, tr)}
            />
          ))
        )}
      </div>

      {error && <p className="rounded-xl bg-[#8E2F2A]/30 px-3 py-2 text-xs text-[#F6EFE2]">{error}</p>}

      {recorder.error === 'denied' && (
        <p className="rounded-xl bg-[#8E2F2A]/30 px-3 py-2 text-xs text-[#F6EFE2]">
          Microphone access is blocked. Allow mic permission in your browser to send voice notes.
        </p>
      )}

      {/* Voice-First Composer Dock */}
      <div className="border-t border-[#F6EFE2]/12 pt-3.5">
        {mode === 'voice' ? (
          recorder.blob && recorder.url && !recorder.recording ? (
            <div className="grid gap-2.5">
              <div className="rounded-2xl border border-[#F2A33A]/38 bg-[#0E0F22]/85 px-3 py-2">
                <MiniWavePlayer src={recorder.url} isMine />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => recorder.reset()}
                  className="inline-flex h-10 flex-1 items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/60 text-xs font-semibold text-[#F6EFE2]/82 hover:border-[#F6EFE2]/45"
                >
                  Discard
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void sendVoiceReply()}
                  className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] text-xs font-bold text-[#0E0F22] shadow transition-transform active:scale-95 disabled:opacity-55"
                >
                  {busy ? 'Sending…' : 'Send voice note'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="relative flex h-14 w-14 items-center justify-center">
                  {recorder.recording && !reduce && (
                    <motion.span
                      aria-hidden="true"
                      animate={{ scale: 1 + recorder.level * 0.55, opacity: 0.35 + recorder.level * 0.5 }}
                      transition={{ duration: 0.08 }}
                      className="pointer-events-none absolute inset-0 rounded-full bg-[#F2A33A]"
                    />
                  )}
                  <button
                    type="button"
                    aria-label={recorder.recording ? 'Stop recording voice note' : 'Record voice note'}
                    onClick={() => {
                      if (recorder.recording) recorder.stop()
                      else {
                        recorder.reset()
                        void recorder.start()
                      }
                    }}
                    className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full shadow-lg transition-transform active:scale-95"
                    style={{
                      background: recorder.recording
                        ? 'linear-gradient(180deg, #D9534F 0%, #8E2F2A 100%)'
                        : 'linear-gradient(180deg, #F9BE62 0%, #E69329 100%)',
                      color: recorder.recording ? '#F6EFE2' : '#0E0F22',
                    }}
                  >
                    {recorder.recording ? (
                      <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
                        <rect x="6" y="6" width="12" height="12" rx="2" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <line x1="12" x2="12" y1="19" y2="22" />
                      </svg>
                    )}
                  </button>
                </div>

                <div className="leading-tight">
                  <p className="text-sm font-semibold text-[#F6EFE2]">
                    {recorder.recording ? 'Listening… tap to stop' : 'Tap to speak'}
                  </p>
                  <p className="mt-0.5 text-[11px] tabular-nums text-[#F6EFE2]/58">
                    {recorder.recording ? `${fmtSec(elapsed)} / ${fmtSec(maxSeconds)}` : `Up to ${maxSeconds}s · Direct voice`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Switch to text reply"
                title="Write a short note instead"
                onClick={() => setMode('text')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#F6EFE2]/16 bg-[#0E0F22]/70 text-[#F6EFE2]/75 transition-colors hover:border-[#F2A33A]/55 hover:text-[#F6B95E]"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
                </svg>
              </button>
            </div>
          )
        ) : (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void sendTextReply()
            }}
          >
            <button
              type="button"
              aria-label="Switch back to voice reply"
              title="Switch to voice reply"
              onClick={() => setMode('voice')}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#F2A33A]/40 bg-[#F2A33A]/12 text-[#F6B95E]"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              </svg>
            </button>
            <input
              autoFocus
              className="field-dark !py-2 !text-sm"
              placeholder="Write a warm note…"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
            />
            <button
              type="submit"
              disabled={busy || !replyText.trim()}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-[#F2A33A] px-4 text-xs font-bold text-[#0E0F22] disabled:opacity-50"
            >
              Send
            </button>
          </form>
        )}

        <p className="mt-2.5 text-[10px] leading-relaxed text-[#F6EFE2]/48">
          Direct voice notes play free with zero AI cost. Translated notes are saved once and replayed free.
        </p>
      </div>
    </section>
  )
}
