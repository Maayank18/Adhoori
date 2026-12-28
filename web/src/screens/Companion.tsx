import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { languageDisplayName } from '../app/i18n'
import { useRecorder } from '../audio/useRecorder'
import { LanguageSelect } from '../components/cinema/LanguageSelect'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

type CompanionStatus = {
  enabled: boolean
  has_groq: boolean
  groq_key_count: number
  model: string
  provider_label: string
  has_my_voice_consent: boolean
  has_my_voice_id: boolean
}

type Turn = {
  id: string
  role: 'user' | 'assistant'
  text: string
  audio_url?: string | null
  peaks?: number[]
  language: string
  voice_mode?: 'my_clone' | 'bulbul' | 'text'
  provider?: string
  note?: string
}

const MAX_SECONDS = 35

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
}

export function CompanionScreen() {
  const token = useSession((s) => s.token)
  const myLang = useSession((s) => s.language) || 'hi-IN'
  const setPreferredLang = useSession((s) => s.setLanguage)
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const recorder = useRecorder()

  const [status, setStatus] = useState<CompanionStatus | null>(null)
  const [lang, setLang] = useState(myLang)
  const [useMyVoice, setUseMyVoice] = useState(false)
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const endRef = useRef<HTMLDivElement>(null)
  const stopRef = useRef(recorder.stop)

  useEffect(() => {
    stopRef.current = recorder.stop
  }, [recorder.stop])

  useEffect(() => {
    if (!recorder.recording) {
      setElapsed(0)
      return
    }
    const started = Date.now()
    const timer = window.setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000)
      setElapsed(s)
      if (s >= MAX_SECONDS) stopRef.current()
    }, 250)
    return () => window.clearInterval(timer)
  }, [recorder.recording])

  useEffect(() => {
    if (isDemo) {
      setStatus({
        enabled: true,
        has_groq: false,
        groq_key_count: 0,
        model: 'demo-preview',
        provider_label: 'Demo Preview',
        has_my_voice_consent: false,
        has_my_voice_id: false,
      })
      return
    }
    if (!token) {
      navigate('/')
      return
    }
    api<CompanionStatus>('/companion/status', { token })
      .then(setStatus)
      .catch(() => undefined)
  }, [isDemo, token, navigate])

  const sendTurn = async (audioBlob?: Blob | null, typedText?: string) => {
    const cleanText = (typedText ?? draft).trim()
    if (!audioBlob && !cleanText) return
    setError(null)

    if (isDemo) {
      const userText = cleanText || 'Recorded a short reflection about an old family evening.'
      const assistantText = lang.startsWith('hi')
        ? 'यह बहुत प्यारी याद लग रही है! उस शाम की सबसे ख़ास बात क्या थी जो आज भी याद है? तैयार हों तो इसे बोलती तस्वीर बनाकर आँगन में साझा करें।'
        : 'That sounds like a really warm memory! What tiny detail from that moment still makes you smile? Whenever you’re ready, save it as a speaking photo in your Aangan.'
      setTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text: userText, language: lang },
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: assistantText,
          language: lang,
          voice_mode: 'text',
          provider: 'demo',
          note: 'Demo preview — switch to My World on the Landing page for live Groq + Sarvam voice responses.',
        },
      ])
      setDraft('')
      recorder.reset()
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 80)
      return
    }

    if (!token || busy) return
    setBusy(true)
    try {
      const historyPayload = turns.slice(-6).map((t) => ({ role: t.role, content: t.text }))
      const form = new FormData()
      if (audioBlob) form.append('file', audioBlob, 'companion.webm')
      if (cleanText) form.append('text_content', cleanText)
      form.append('language', lang)
      form.append('history', JSON.stringify(historyPayload))
      form.append('use_my_voice', String(useMyVoice))

      const res = await api<{
        user_text: string
        reply_text: string
        language: string
        audio_url: string | null
        peaks: number[]
        voice_mode: 'my_clone' | 'bulbul' | 'text'
        provider: string
        note: string
      }>('/companion/turn', { token, form })

      setTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text: res.user_text, language: res.language },
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: res.reply_text,
          audio_url: res.audio_url,
          peaks: res.peaks,
          language: res.language,
          voice_mode: res.voice_mode,
          provider: res.provider,
          note: res.note,
        },
      ])
      setDraft('')
      recorder.reset()
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 80)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach AI Companion right now.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppShell>
      <div className="mx-auto grid max-w-3xl gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/aangan" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F6EFE2]/75 hover:text-[#F8C268]">
            ← Back to Aangan
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6FD4C5]/40 bg-[#0D2326]/85 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#9EF0E3]">
            {status?.provider_label || 'AI Companion'} · Honest AI
          </span>
        </div>

        <header className="rounded-[26px] border-2 border-dashed border-[#F2A33A]/35 bg-[#15162E]/90 p-5 shadow-xl">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F6B95E]">
                Self-Talk &amp; Story Practice
              </p>
              <h1 className="display mt-1 text-3xl text-[#F6EFE2] md:text-4xl">Talk aloud, save the story</h1>
              <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-[#F6EFE2]/72">
                No one online right now? Think out loud or rehearse a family memory with an honest AI companion in any of 10 Indian languages. It never pretends to be another person.
              </p>
            </div>
            <Link
              to="/share-memory"
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-[#F2A33A]/55 bg-[#F2A33A]/14 px-4 text-xs font-bold text-[#F8C268] hover:bg-[#F2A33A] hover:text-[#0E0F22]"
            >
              Turn into speaking photo →
            </Link>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#F6EFE2]/14 pt-3.5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-[#F6EFE2]/65">Language:</span>
              <LanguageSelect
                variant="pill"
                value={lang}
                ariaLabel="Choose companion language (Groq + Sarvam)"
                onChange={(code) => {
                  setLang(code)
                  setPreferredLang(code)
                }}
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#F6EFE2]/18 bg-[#0E0F22]/75 px-3 py-1.5 text-[11px] font-semibold text-[#F6EFE2]/86">
              <input
                type="checkbox"
                checked={useMyVoice}
                onChange={(e) => setUseMyVoice(e.target.checked)}
                className="accent-[#F2A33A]"
              />
              <span>
                Reply in <strong className="text-[#F8C268]">my own</strong> consented voice
              </span>
            </label>
          </div>
          {useMyVoice && status && !(status.has_my_voice_consent && status.has_my_voice_id) && (
            <p className="mt-2 text-[11px] text-[#F6B95E]/85">
              Voice cloning is strictly consent-gated — record your spoken permission when sharing a story first. Until then, replies speak with Sarvam Bulbul.
            </p>
          )}
        </header>

        {/* Doodle Scrapbook Self-Talk Timeline */}
        <section className="doodle-bg flex flex-col overflow-hidden rounded-[28px] border border-[#F2A33A]/28 shadow-[0_22px_60px_rgba(0,0,0,0.45)]">
          <div className="min-h-[260px] max-h-[440px] space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
            {turns.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#F6EFE2]/16 bg-[#0E0F22]/55 px-6 py-10 text-center">
                <p className="display text-2xl text-[#F6EFE2]">Start a quiet thought</p>
                <p className="mt-1 max-w-md text-xs text-[#F6EFE2]/65">
                  Try speaking in {languageDisplayName(lang)} — or tap a prompt below.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {[
                    lang.startsWith('hi') ? 'आज मुझे बचपन की एक पुरानी शाम याद आई…' : 'Today I remembered a favorite childhood evening…',
                    lang.startsWith('hi') ? 'मुझे एक तस्वीर की कहानी रिकॉर्ड करनी है।' : 'Help me practice telling the story behind an old photo.',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendTurn(null, prompt)}
                      className="rounded-full border border-[#F2A33A]/38 bg-[#0E0F22]/85 px-3.5 py-1.5 text-xs text-[#F6EFE2]/88 hover:border-[#F2A33A]"
                    >
                      “{prompt}”
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((t) => {
                const isUser = t.role === 'user'
                return (
                  <div key={t.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`w-full max-w-[90%] rounded-2xl border-2 border-dashed px-4 py-3 sm:max-w-[82%] ${
                        isUser ? 'rounded-br-sm border-[#F2A33A]/55 bg-[#3A2A1A]/90' : 'rounded-bl-sm border-[#6FD4C5]/45 bg-[#12222C]/92'
                      }`}
                    >
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <span className={`text-[11px] font-bold ${isUser ? 'text-[#F8C268]' : 'text-[#9EF0E3]'}`}>
                          {isUser ? 'You' : 'AI Companion'}
                        </span>
                        {!isUser && (
                          <span className="rounded-full border border-[#F6EFE2]/16 bg-[#0E0F22]/75 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[#F6EFE2]/75">
                            {t.voice_mode === 'my_clone'
                              ? 'Your consented voice'
                              : t.provider === 'groq'
                                ? 'Groq · Bulbul'
                                : t.provider === 'sarvam'
                                  ? 'Sarvam 105B'
                                  : 'Preview'}
                          </span>
                        )}
                      </div>
                      <p className="text-sm leading-relaxed text-[#F6EFE2]">{t.text}</p>
                      {t.audio_url && (
                        <div className="mt-2.5">
                          <ReelPlayer src={t.audio_url} peaks={t.peaks || []} autoPlay />
                        </div>
                      )}
                      {t.note && <p className="mt-1.5 text-[10px] text-[#F6EFE2]/55">{t.note}</p>}
                    </div>
                  </div>
                )
              })
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div className="px-4 pb-2">
              <p className="rounded-xl bg-[#8E2F2A]/45 px-3 py-2 text-xs text-[#F6EFE2]">{error}</p>
            </div>
          )}

          {/* Composer: Voice mic + optional text input */}
          <div className="border-t border-dashed border-[#F6EFE2]/18 bg-[#0D0E20]/90 px-4 py-3.5 backdrop-blur-md">
            {recorder.blob && recorder.url && !recorder.recording ? (
              <div className="grid gap-2.5">
                <ReelPlayer src={recorder.url} peaks={[]} />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => recorder.reset()}
                    className="inline-flex h-10 flex-1 items-center justify-center rounded-full border border-[#F6EFE2]/22 text-xs font-semibold text-[#F6EFE2]/82"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void sendTurn(recorder.blob, draft)}
                    className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] text-xs font-bold text-[#0E0F22] disabled:opacity-55"
                  >
                    {busy ? 'Thinking…' : 'Send voice'}
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void sendTurn(null, draft)
                }}
                className="flex items-center gap-2.5"
              >
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
                  {recorder.recording && !reduce && (
                    <motion.span
                      aria-hidden="true"
                      animate={{ scale: 1 + recorder.level * 0.55, opacity: 0.4 + recorder.level * 0.45 }}
                      className="pointer-events-none absolute inset-0 rounded-full bg-[#F2A33A]"
                    />
                  )}
                  <button
                    type="button"
                    aria-label={recorder.recording ? 'Stop recording' : 'Speak to AI companion'}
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

                <input
                  className="field-dark flex-1 !rounded-full !py-2.5 !text-sm"
                  placeholder={
                    recorder.recording
                      ? `Listening… ${fmtSec(elapsed)} / ${fmtSec(MAX_SECONDS)}`
                      : `Speak or type in ${languageDisplayName(lang, true)}…`
                  }
                  value={draft}
                  disabled={recorder.recording || busy}
                  onChange={(e) => setDraft(e.target.value)}
                />

                <button
                  type="submit"
                  disabled={busy || recorder.recording || !draft.trim()}
                  className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-5 text-xs font-bold text-[#0E0F22] disabled:opacity-45"
                >
                  {busy ? '…' : 'Send'}
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  )
}
