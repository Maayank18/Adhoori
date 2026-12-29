import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../api/client'
import { languageDisplayName } from '../../app/i18n'
import { useRecorder } from '../../audio/useRecorder'
import { useSession } from '../../store/session'
import { useUniverseMode } from '../../store/universeMode'
import { LanguageSelect } from './LanguageSelect'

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
  memoryId?: string
  kind: string
  author_id?: string
  author_name: string
  text_content: string | null
  reaction: string | null
  audio_url: string | null
  audioBlob?: Blob | null
  photo_url?: string | null
  peaks?: number[]
  duration_ms?: number
  language?: string
  same_language?: boolean
  transcript?: string | null
  translated?: VoiceReplyTranslation | null
  translations?: VoiceReplyTranslation[]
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
  onSendPhoto?: (photoFile: File, audioBlob: Blob | null) => Promise<void>
  onPhotoClick?: (photoUrl: string, title?: string) => void
  isLive?: boolean
  maxSeconds?: number
  doodle?: boolean
  allowPhotos?: boolean
}

const REACTIONS = ['♥', '🥹', '🙏', '😂', '✨', '📸']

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
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-md transition-transform active:scale-95"
        style={{
          backgroundColor: isMine ? '#F2A33A' : '#F6EFE2',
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
                height: `${Math.max(22, Math.min(100, Math.round(peak * 100)))}%`,
                backgroundColor: active
                  ? '#F2A33A'
                  : isMine
                    ? 'rgba(242,163,58,0.3)'
                    : 'rgba(246,239,226,0.28)',
              }}
            />
          )
        })}
      </div>

      <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-[#F6EFE2]/72">
        {fmtSec(playing || current > 0 ? current : duration)}
      </span>
    </div>
  )
}

function VoiceBubble({
  reply,
  isMine,
  token,
  isDemo,
  doodle,
  idx,
  onTranslated,
  onPhotoClick,
}: {
  reply: ThreadReply
  isMine: boolean
  token: string | null
  isDemo: boolean
  doodle: boolean
  idx: number
  onTranslated: (replyId: string, tr: VoiceReplyTranslation) => void
  onPhotoClick?: (photoUrl: string, title?: string) => void
}) {
  const setPreferredLang = useSession((s) => s.setLanguage)
  const [trMap, setTrMap] = useState<Record<string, VoiceReplyTranslation>>(() => {
    const init: Record<string, VoiceReplyTranslation> = {}
    if (reply.translated) init[reply.translated.language] = reply.translated
    for (const t of reply.translations || []) init[t.language] = t
    return init
  })
  const [localTranscript, setLocalTranscript] = useState<string | null>(reply.transcript || null)
  const [activeLang, setActiveLang] = useState<string>('original')
  const [trBusy, setTrBusy] = useState(false)
  const [trError, setTrError] = useState<string | null>(null)

  const cachedByLang: Record<string, VoiceReplyTranslation> = { ...trMap }
  if (reply.translated && !cachedByLang[reply.translated.language]) {
    cachedByLang[reply.translated.language] = reply.translated
  }
  for (const t of reply.translations || []) {
    if (!cachedByLang[t.language]) cachedByLang[t.language] = t
  }

  const activeTr = activeLang !== 'original' ? cachedByLang[activeLang] || null : null
  const useTrAudio = Boolean(activeTr?.audio_url)
  const playSrc = useTrAudio ? activeTr!.audio_url! : reply.audio_url || ''
  const playPeaks = useTrAudio && activeTr?.peaks?.length ? activeTr.peaks : reply.peaks
  const srcLang = reply.language || 'hi-IN'
  const tilt = doodle ? (idx % 2 === 0 ? '-rotate-[0.45deg]' : 'rotate-[0.45deg]') : ''

  const switchLang = async (target: string) => {
    setTrError(null)
    if (target === 'original' || target === srcLang) {
      setActiveLang('original')
      return
    }
    setPreferredLang(target)
    if (cachedByLang[target]) {
      setActiveLang(target)
      return
    }
    if (isDemo) {
      if (trBusy) return
      const knownText = (localTranscript || reply.transcript || reply.text_content || '').trim()
      if (!knownText && !reply.audioBlob && !reply.audio_url) {
        setTrError('Record or select a speaking note with audio to translate.')
        return
      }
      setTrBusy(true)
      try {
        let next: VoiceReplyTranslation
        if (knownText) {
          const res = await api<VoiceReplyTranslation>('/demo/translate-speak', {
            body: {
              text: knownText,
              source_language: srcLang,
              target_language: target,
              want_audio: true,
            },
            retries: 0,
          })
          next = {
            language: res.language,
            text: res.text,
            audio_url: res.audio_url,
            peaks: res.peaks || [],
            cloned: false,
            note: res.note,
          }
        } else {
          // Real-time audio clip recorded in Demo mode -> Saaras v4 STT + Translate + Bulbul speech!
          const blob = reply.audioBlob || (await (await fetch(reply.audio_url!)).blob())
          const form = new FormData()
          form.append('file', blob, 'note.webm')
          form.append('source_language', 'auto')
          form.append('target_language', target)
          const res = await api<VoiceReplyTranslation & { transcript?: string }>('/demo/translate-speak-audio', {
            form,
            retries: 0,
          })
          if (res.transcript) setLocalTranscript(res.transcript)
          next = {
            language: res.language,
            text: res.text,
            audio_url: res.audio_url,
            peaks: res.peaks || [],
            cloned: false,
            note: res.note,
          }
        }
        setTrMap((prev) => ({ ...prev, [next.language]: next }))
        setActiveLang(next.language)
        onTranslated(reply.id, next)
      } catch (err) {
        setTrError(err instanceof Error ? err.message : `Could not translate into ${languageDisplayName(target, true)} right now.`)
      } finally {
        setTrBusy(false)
      }
      return
    }
    if (!token || trBusy) return
    setTrBusy(true)
    try {
      const url = reply.memoryId
        ? `/memories/${reply.memoryId}/translate`
        : `/replies/${reply.id}/translate`
      const res = await api<VoiceReplyTranslation & { skipped?: boolean }>(url, {
        token,
        // Use consented voice clone if permitted; otherwise narrate cleanly via Sarvam Bulbul so every language plays aloud!
        body: { language: target, mode: reply.can_translate_in_voice ? 'voice' : 'narrate' },
      })
      if (res.skipped) {
        setActiveLang('original')
        return
      }
      const next: VoiceReplyTranslation = {
        language: res.language,
        text: res.text,
        audio_url: res.audio_url,
        peaks: res.peaks || [],
        cloned: Boolean(res.cloned),
        note: res.note,
      }
      setTrMap((prev) => ({ ...prev, [next.language]: next }))
      setActiveLang(next.language)
      onTranslated(reply.id, next)
    } catch (err) {
      setTrError(err instanceof Error ? err.message : 'Could not translate right now.')
    } finally {
      setTrBusy(false)
    }
  }

  // Polaroid photo card inside doodle chat
  if (reply.photo_url) {
    return (
      <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
        <div
          className={`relative w-full max-w-[290px] rounded-xl border-2 p-2.5 pb-3 text-[#231B15] shadow-[0_14px_34px_rgba(0,0,0,0.45)] transition-transform hover:rotate-0 ${
            isMine
              ? 'border-[#F2A33A]/80 bg-[#FBF2E1]'
              : 'border-[#D8C7A5]/80 bg-[#F6EFE2]'
          } ${idx % 2 === 0 ? '-rotate-[1.1deg]' : 'rotate-[1.1deg]'}`}
        >
          {/* Decorative washi tape strip */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-2.5 left-1/2 h-4 w-14 -translate-x-1/2 -rotate-2 rounded-xs opacity-90 shadow-sm"
            style={{ backgroundColor: isMine ? '#F2A33A' : '#6FD4C5' }}
          />
          <button
            type="button"
            onClick={() => onPhotoClick?.(reply.photo_url!, reply.text_content || undefined)}
            className="block w-full overflow-hidden rounded border-0 bg-black p-0"
          >
            <img
              src={reply.photo_url}
              alt={reply.text_content || 'Shared moment'}
              className="aspect-[4/3] w-full object-cover transition-transform duration-300 hover:scale-105"
            />
          </button>
          <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11px] font-bold text-[#4B3A2C]">
              {isMine ? 'You' : reply.author_name}
            </span>
            {reply.audio_url && (
              <span className="rounded-full bg-[#8E2F2A] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#F6EFE2]">
                Speaking photo
              </span>
            )}
          </div>
          {reply.text_content && (
            <p className="mt-1 px-0.5 text-xs font-medium leading-snug text-[#2E2219]">{reply.text_content}</p>
          )}
          {reply.audio_url && (
            <div className="mt-2 grid gap-2 rounded-xl bg-[#0E0F22] p-2.5">
              <MiniWavePlayer src={playSrc} peaks={playPeaks} durationMs={reply.duration_ms} isMine={isMine} />
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#F6B95E]/85">
                  {activeTr
                    ? `${languageDisplayName(activeTr.language, true)} · Sarvam`
                    : `Original · ${languageDisplayName(srcLang, true)}`}
                </span>
                <LanguageSelect
                  variant="pill"
                  busy={trBusy}
                  value={activeLang}
                  originalCode={srcLang}
                  excludeCode={srcLang}
                  cachedCodes={Object.keys(cachedByLang)}
                  ariaLabel="Switch speaking photo language while listening"
                  title="Switch language right here · Powered by Sarvam Translate"
                  className="!h-7"
                  onChange={(code) => void switchLang(code)}
                />
              </div>
              {activeTr?.text && (
                <p className="rounded-lg bg-[#1B1C3A]/85 px-2.5 py-1.5 text-[11px] leading-relaxed text-[#F6EFE2]/92">
                  {activeTr.text}
                </p>
              )}
              {trError && <p className="text-[10px] text-[#F09A88]">{trError}</p>}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
      <div
        className={`relative w-full max-w-[92%] rounded-2xl px-3.5 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.28)] sm:max-w-[82%] ${tilt} ${
          isMine ? 'rounded-br-sm' : 'rounded-bl-sm'
        } ${doodle ? 'border-2 border-dashed' : 'border'}`}
        style={{
          borderColor: isMine ? 'rgba(242,163,58,0.55)' : 'rgba(246,239,226,0.26)',
          backgroundColor: isMine ? 'rgba(58,42,26,0.9)' : 'rgba(24,26,52,0.92)',
        }}
      >
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <span className={`text-[11px] font-bold ${isMine ? 'text-[#F8C268]' : 'text-[#8DE6D8]'}`}>
            {isMine ? 'You' : reply.author_name}
          </span>
          {activeTr && (
            <span className="rounded-full border border-[#F2A33A]/40 bg-[#F2A33A]/15 px-2 py-0.5 text-[10px] font-semibold text-[#F6B95E]">
              {activeTr.cloned ? `In ${reply.author_name}’s voice` : `${languageDisplayName(activeTr.language, true)} · Sarvam`}
            </span>
          )}
        </div>

        {reply.kind === 'reaction' && <p className="text-3xl leading-none">{reply.reaction}</p>}

        {reply.text_content && <p className="text-sm leading-relaxed text-[#F6EFE2]">{reply.text_content}</p>}

        {reply.kind === 'voice' && playSrc && (
          <MiniWavePlayer src={playSrc} peaks={playPeaks} durationMs={reply.duration_ms} isMine={isMine} />
        )}

        {activeTr?.text && (
          <p className="mt-2 rounded-xl bg-[#0E0F22]/80 px-2.5 py-1.5 text-xs leading-relaxed text-[#F6EFE2]/92">
            {activeTr.text}
          </p>
        )}

        {activeTr?.note && (
          <p className="mt-1 text-[10px] text-[#F6EFE2]/55">{activeTr.note}</p>
        )}

        {/* Inline 10-Language switcher right on every voice note so either person can switch mid-conversation */}
        {reply.kind === 'voice' && playSrc && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <LanguageSelect
                variant="pill"
                busy={trBusy}
                value={activeLang}
                originalCode={srcLang}
                excludeCode={srcLang}
                cachedCodes={Object.keys(cachedByLang)}
                ariaLabel="Switch voice message language (Sarvam Translate)"
                title="Switch Indian language mid-conversation · Powered by Sarvam"
                className="!h-7"
                onChange={(code) => void switchLang(code)}
              />
              {activeTr && (
                <button
                  type="button"
                  onClick={() => setActiveLang('original')}
                  className="rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A]/85 px-2.5 py-0.5 text-[10px] font-semibold text-[#F6EFE2]/85 hover:border-[#F2A33A]"
                >
                  Original
                </button>
              )}
            </div>
            <span className="text-[9px] text-[#F6EFE2]/45">
              {activeTr ? 'Sarvam Translate' : languageDisplayName(srcLang, true)}
            </span>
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
  title = 'Voice & photo notes',
  subtitle = 'Share photos and voice notes — no clutter, just real moments.',
  emptyText = 'Tap the mic or camera below to drop the first voice note or photo.',
  onRefresh,
  onReplyUpdate,
  onLocalSend,
  onSendPhoto,
  onPhotoClick,
  isLive = false,
  maxSeconds = 35,
  doodle = true,
  allowPhotos = true,
}: Props) {
  const token = useSession((s) => s.token)
  const myId = useSession((s) => s.memberId)
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const reduce = useReducedMotion()
  const recorder = useRecorder()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const [pickedPhoto, setPickedPhoto] = useState<{ file: File; url: string } | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stopRef = useRef(recorder.stop)
  useEffect(() => {
    stopRef.current = recorder.stop
  }, [recorder.stop])

  useEffect(() => {
    if (!recorder.recording) {
      setElapsed(0)
      return
    }
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000)
      setElapsed(s)
      if (s >= maxSeconds) stopRef.current()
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

  const sendPhotoAndOrVoice = async () => {
    const hasPhoto = Boolean(pickedPhoto)
    const hasVoice = Boolean(recorder.blob)
    if (!hasPhoto && !hasVoice) return

    if (onLocalSend) {
      const audioUrl = recorder.blob ? URL.createObjectURL(recorder.blob) : null
      onLocalSend({
        id: `demo-m-${Date.now()}`,
        kind: hasPhoto ? 'photo' : 'voice',
        author_id: myId || 'demo-mayank',
        author_name: 'You',
        reaction: null,
        text_content: null,
        photo_url: pickedPhoto?.url || null,
        audio_url: audioUrl,
        audioBlob: recorder.blob || null,
        duration_ms: elapsed * 1000,
        language: 'auto',
        same_language: true,
        created_at: new Date().toISOString(),
      })
      setPickedPhoto(null)
      recorder.reset()
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 80)
      return
    }

    if (!token || busy) return
    setBusy(true)
    setError(null)
    try {
      if (hasPhoto && pickedPhoto) {
        if (onSendPhoto) {
          await onSendPhoto(pickedPhoto.file, recorder.blob || null)
        } else {
          const form = new FormData()
          form.append('photo', pickedPhoto.file)
          if (recorder.blob) form.append('audio', recorder.blob, 'reply.webm')
          form.append('title', 'Speaking photo')
          form.append('kind', 'open')
          form.append('visibility', 'all')
          await api('/memories', { token, form })
        }
        setPickedPhoto(null)
        recorder.reset()
        onRefresh()
      } else if (hasVoice && recorder.blob) {
        const form = new FormData()
        form.append('kind', 'voice')
        form.append('file', recorder.blob, 'reply.webm')
        await api(endpoint, { token, form })
        recorder.reset()
        onRefresh()
      }
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 80)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send right now.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className={`flex flex-col overflow-hidden rounded-[28px] border border-[#F2A33A]/28 shadow-[0_22px_60px_rgba(0,0,0,0.45)] ${
        doodle ? 'doodle-bg' : 'bg-[#161730]/88'
      }`}
    >
      {/* Header strip with subtle dashed notebook divider */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[#F6EFE2]/18 bg-[#0E0F22]/70 px-5 py-3.5 backdrop-blur-sm">
        <div>
          <h2 className="display text-2xl leading-tight text-[#F6EFE2]">{title}</h2>
          <p className="text-[11px] text-[#F6EFE2]/65">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isLive && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6FD4C5]/40 bg-[#0D2326]/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#9EF0E3]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6FD4C5]" />
              Live · auto-syncs
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F2A33A]/35 bg-[#F2A33A]/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#F8C268]">
            Voice &amp; Photos Only
          </span>
        </div>
      </div>

      {/* Scrapbook chat timeline */}
      <div className="min-h-[260px] max-h-[460px] space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
        {replies.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#F6EFE2]/16 bg-[#0E0F22]/45 px-6 py-12 text-center">
            <svg
              viewBox="0 0 80 48"
              fill="none"
              stroke="#F2A33A"
              strokeOpacity="0.65"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="mb-3 h-10 w-16"
              aria-hidden="true"
            >
              <rect x="6" y="10" width="28" height="24" rx="4" transform="rotate(-7 20 22)" />
              <circle cx="20" cy="20" r="4" />
              <path d="M44 26q6-12 12 0t12 0" />
            </svg>
            <p className="text-sm font-semibold text-[#F6EFE2]/82">{emptyText}</p>
          </div>
        ) : (
          replies.map((r, idx) => (
            <VoiceBubble
              key={r.id}
              reply={r}
              idx={idx}
              doodle={doodle}
              isMine={Boolean((myId && r.author_id === myId) || (onLocalSend && r.author_id === 'demo-mayank'))}
              token={token}
              isDemo={isDemo}
              onTranslated={(id, tr) => onReplyUpdate?.(id, tr)}
              onPhotoClick={onPhotoClick}
            />
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Errors */}
      {(error || recorder.error === 'denied') && (
        <div className="px-4 pb-2">
          <p className="rounded-xl bg-[#8E2F2A]/35 px-3 py-2 text-xs text-[#F6EFE2]">
            {error || 'Microphone permission is blocked. Allow mic access to record voice notes.'}
          </p>
        </div>
      )}

      {/* Polaroid Photo Preview (if user attached a photo) */}
      {pickedPhoto && (
        <div className="mx-4 mb-2 flex items-center gap-3 rounded-2xl border-2 border-dashed border-[#F2A33A]/45 bg-[#0E0F22]/85 p-2.5">
          <img
            src={pickedPhoto.url}
            alt="Attached preview"
            className="h-16 w-16 shrink-0 -rotate-2 rounded-lg border-2 border-[#F6EFE2] object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#F8C268]">Photo ready to share</p>
            <p className="text-[11px] text-[#F6EFE2]/65">
              Tap the mic to speak over this photo — or send it right away.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPickedPhoto(null)}
            className="rounded-full border border-[#F6EFE2]/20 px-2.5 py-1 text-[11px] text-[#F6EFE2]/75 hover:border-[#F2A33A]"
          >
            Remove
          </button>
        </div>
      )}

      {/* Sticker Reaction Row + Voice & Photo ONLY Composer Dock */}
      <div className="border-t border-dashed border-[#F6EFE2]/18 bg-[#0D0E20]/88 px-4 py-3.5 backdrop-blur-md sm:px-5">
        {/* Quick Doodle Sticker Reactions + Speaking Photo activity shortcut */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                disabled={busy}
                onClick={() => void sendReaction(emoji)}
                aria-label={`React with ${emoji}`}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-[#F6EFE2]/22 bg-[#1B1C3A]/75 text-sm transition-transform hover:scale-110 hover:border-[#F2A33A] active:scale-95"
              >
                {emoji}
              </button>
            ))}
          </div>
          {allowPhotos && !pickedPhoto && !recorder.recording && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-full border border-[#6FD4C5]/40 bg-[#0D2326]/75 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#9EF0E3] transition-colors hover:border-[#6FD4C5]"
            >
              + Photo + Voice Story
            </button>
          )}
        </div>

        {/* Recorded voice ready state */}
        {recorder.blob && recorder.url && !recorder.recording ? (
          <div className="grid gap-2.5">
            <div className="rounded-2xl border border-[#F2A33A]/45 bg-[#121329] px-3 py-2">
              <MiniWavePlayer src={recorder.url} isMine />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => recorder.reset()}
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/70 text-xs font-semibold text-[#F6EFE2]/82"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendPhotoAndOrVoice()}
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] text-xs font-bold text-[#0E0F22] shadow-lg active:scale-95 disabled:opacity-55"
              >
                {busy ? 'Sending…' : pickedPhoto ? 'Send photo + voice' : 'Send voice note'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            {/* Hidden photo picker */}
            {allowPhotos && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) setPickedPhoto({ file: f, url: URL.createObjectURL(f) })
                    e.currentTarget.value = ''
                  }}
                />
                <button
                  type="button"
                  aria-label="Attach photo"
                  title="Share a photo Polaroid"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed border-[#8DE6D8]/50 bg-[#0D2326]/75 text-[#8DE6D8] transition-transform hover:scale-105 hover:border-[#8DE6D8] active:scale-95"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </button>
              </>
            )}

            {/* Central tactile Golden Mic button */}
            <div className="flex flex-1 items-center gap-3 rounded-full border-2 border-dashed border-[#F2A33A]/35 bg-[#15162E]/85 px-2.5 py-1.5">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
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
                  className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full shadow-lg transition-transform active:scale-95"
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
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-semibold text-[#F6EFE2]">
                  {recorder.recording ? 'Listening… tap to stop' : pickedPhoto ? 'Add your voice to photo' : 'Tap to speak a voice note'}
                </p>
                <p className="text-[10px] tabular-nums text-[#F6EFE2]/55">
                  {recorder.recording ? `${fmtSec(elapsed)} / ${fmtSec(maxSeconds)}` : `Direct voice · up to ${maxSeconds}s`}
                </p>
              </div>
            </div>

            {/* Instant Send button if only photo is attached */}
            {pickedPhoto && !recorder.recording && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendPhotoAndOrVoice()}
                className="inline-flex h-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-5 text-xs font-bold text-[#0E0F22] shadow-lg active:scale-95 disabled:opacity-55"
              >
                {busy ? '…' : 'Send'}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
