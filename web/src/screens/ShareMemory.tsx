import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { LetterboxUploadOverlay } from '../components/cinema/LetterboxUploadOverlay'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function ShareMemoryScreen() {
  const token = useSession((s) => s.token)
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const recorder = useRecorder()
  const consentRecorder = useRecorder()

  const [photo, setPhoto] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'open' | 'adhoori'>('open')
  const [visibility, setVisibility] = useState<'private' | 'circle' | 'all'>('private')
  const [circles, setCircles] = useState<string[]>(['family'])
  const [consent, setConsent] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!recorder.recording) return
    const started = Date.now()
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - started) / 1000))
    }, 250)
    return () => window.clearInterval(timer)
  }, [recorder.recording])

  const onPickPhoto = (file: File) => {
    if (file.size > 8 * 1024 * 1024) {
      setError('This photo is larger than 8 MB. Please pick a smaller image.')
      return
    }
    setError(null)
    setPhoto(file)
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
  }

  const toggleCircle = (circle: string) => {
    setCircles((prev) => (prev.includes(circle) ? prev.filter((c) => c !== circle) : [...prev, circle]))
  }

  const submit = async () => {
    if (isDemo) {
      setError('You are in Demo Universe. Switch to My World on the Landing page to upload your own speaking photos.')
      return
    }
    if (!token) {
      setError('Please sign in or create your Aangan first before uploading a memory.')
      return
    }
    if (!photo) {
      setError('Please choose a photo in Step 1 first.')
      return
    }
    if (!recorder.blob) {
      setError('Please record your voice in Step 2 first.')
      return
    }
    if (recorder.blob.size === 0) {
      setError('Your recording was empty — please tap Record again and speak for a second or two.')
      return
    }
    if (consent && !consentRecorder.blob) {
      setError('Please record a quick spoken yes for voice cloning, or turn off the toggle.')
      return
    }
    setBusy(true)
    setError(null)
    const started = Date.now()
    try {
      const form = new FormData()
      form.append('photo', photo)
      form.append('audio', recorder.blob, 'memory.webm')
      form.append('title', title.trim())
      form.append('kind', kind)
      form.append('visibility', visibility)
      form.append('circles', JSON.stringify(visibility === 'circle' ? circles : []))
      form.append('consent_granted', String(consent))
      if (consent && consentRecorder.blob) {
        form.append('consent_file', consentRecorder.blob, 'consent.webm')
      }
      const res = await api<{ id: string }>('/memories', { token, form })
      const wait = Math.max(0, 1650 - (Date.now() - started))
      if (wait > 0) await new Promise((r) => window.setTimeout(r, wait))
      navigate(`/memory/${res.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share this memory.')
      setBusy(false)
    }
  }

  return (
    <AppShell>
      <LetterboxUploadOverlay open={busy} previewUrl={previewUrl} />
      <div data-tour="share-stage" className="mx-auto max-w-2xl">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#F6B95E]">Speaking photo</p>
        <h1 className="display mt-1 text-3xl text-[#F6EFE2] md:text-[40px]">Share a photo that speaks</h1>
        <p className="mt-1.5 text-sm text-[#F6EFE2]/70">
          Slip a photograph into your Aangan, record what it means in your voice, and choose exactly who can hear it.
        </p>

        <div className="mt-6 grid gap-5">
          {/* 1. Photograph */}
          <motion.section
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-5 shadow-[0_18px_40px_rgba(0,0,0,0.28)]"
          >
            <h2 className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F6B95E]">1 · Photograph</h2>
            {previewUrl ? (
              <div className="relative mt-3 overflow-hidden rounded-2xl border border-[#F2A33A]/35 bg-black">
                <img src={previewUrl} alt="Selected memory" className="h-64 w-full object-cover" />
                <label className="absolute bottom-3 right-3 inline-flex h-9 cursor-pointer items-center rounded-full border border-[#F6EFE2]/35 bg-[#0E0F22]/80 px-4 text-xs font-semibold text-[#F6EFE2] backdrop-blur hover:border-[#F2A33A]">
                  Change photo
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) onPickPhoto(f)
                    }}
                  />
                </label>
              </div>
            ) : (
              <label className="group mt-3 flex h-48 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#F2A33A]/45 bg-[#0E0F22]/60 text-center transition-colors hover:border-[#F2A33A] hover:bg-[#0E0F22]/85">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[#F2A33A]/40 bg-[#F2A33A]/12 text-[#F6B95E] transition-transform group-hover:scale-105">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
                    <circle cx="12" cy="13" r="3" />
                  </svg>
                </span>
                <span className="display mt-3 text-2xl text-[#F6EFE2]">Choose a photo</span>
                <span className="mt-1 text-xs text-[#F6EFE2]/55">JPEG, PNG, or WebP · up to 8 MB</span>
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) onPickPhoto(f)
                  }}
                />
              </label>
            )}
            <input
              className="field-dark mt-3"
              placeholder="Optional title (e.g. Sunday chai on the terrace)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </motion.section>

          {/* 2. Speak your heart — Live pulsing mic + cinema waveform preview */}
          <motion.section
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.06 }}
            className="rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-5 shadow-[0_18px_40px_rgba(0,0,0,0.28)]"
          >
            <h2 className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F6B95E]">2 · Speak your heart</h2>

            <div className="mt-4 flex flex-col gap-3">
              {recorder.url && !recorder.recording ? (
                <>
                  <ReelPlayer src={recorder.url} />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      className="inline-flex h-9 items-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/70 px-4 text-xs font-semibold text-[#F6EFE2]/82 hover:border-[#F2A33A]"
                      onClick={() => {
                        setElapsed(0)
                        recorder.reset()
                        void recorder.start()
                      }}
                    >
                      Record again
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-4 rounded-2xl border border-[#F6EFE2]/10 bg-[#0E0F22]/65 p-4">
                  <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                    {recorder.recording && !reduce && (
                      <motion.span
                        aria-hidden="true"
                        animate={{ scale: 1 + recorder.level * 0.55, opacity: 0.32 + recorder.level * 0.5 }}
                        transition={{ duration: 0.08 }}
                        className="pointer-events-none absolute inset-0 rounded-full bg-[#F2A33A]"
                      />
                    )}
                    <button
                      type="button"
                      aria-label={recorder.recording ? 'Stop recording' : 'Start recording'}
                      onClick={() => {
                        if (recorder.recording) recorder.stop()
                        else {
                          setElapsed(0)
                          recorder.reset()
                          void recorder.start()
                        }
                      }}
                      className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition-transform active:scale-95"
                      style={{
                        background: recorder.recording
                          ? 'linear-gradient(180deg, #D9534F 0%, #8E2F2A 100%)'
                          : 'linear-gradient(180deg, #F9BE62 0%, #E69329 100%)',
                        color: recorder.recording ? '#F6EFE2' : '#0E0F22',
                      }}
                    >
                      {recorder.recording ? (
                        <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                          <rect x="6" y="6" width="12" height="12" rx="2" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
                          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <line x1="12" x2="12" y1="19" y2="22" />
                        </svg>
                      )}
                    </button>
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-[#F6EFE2]">
                      {recorder.recording ? 'Listening… tap to stop' : 'Tap to record your voice'}
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums text-[#F6EFE2]/60">
                      {recorder.recording
                        ? `${fmtSec(elapsed)} recorded · Speak naturally`
                        : 'Tell the story behind this photograph in your own language.'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {recorder.error === 'denied' && (
              <p className="mt-2.5 text-xs text-[#F09A88]">
                Microphone access is blocked. Please allow mic permission in your browser.
              </p>
            )}

            {/* Optional spoken consent */}
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs text-[#F6EFE2]/78">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => {
                  setConsent(e.target.checked)
                  if (!e.target.checked) consentRecorder.reset()
                }}
                className="mt-0.5 accent-[#F2A33A]"
              />
              <span>Allow translating this memory into listeners’ languages in my voice (requires spoken yes).</span>
            </label>
            {consent && (
              <div className="mt-2.5 rounded-2xl border border-[#F2A33A]/25 bg-[#0E0F22]/75 p-3.5">
                <p className="text-xs text-[#F6EFE2]/82">
                  Read aloud: <span className="italic text-[#F6B95E]">“Yes, you may translate this in my voice.”</span>
                </p>
                <button
                  type="button"
                  className="mt-2.5 inline-flex h-9 items-center rounded-full border border-[#F2A33A]/45 bg-[#F2A33A]/12 px-4 text-xs font-semibold text-[#F6B95E] hover:bg-[#F2A33A]/22"
                  onClick={() => {
                    if (consentRecorder.recording) {
                      consentRecorder.stop()
                    } else {
                      consentRecorder.reset()
                      void consentRecorder.start()
                    }
                  }}
                >
                  {consentRecorder.recording
                    ? 'Stop permission clip'
                    : consentRecorder.blob
                      ? 'Permission recorded ✓'
                      : 'Record permission'}
                </button>
              </div>
            )}
          </motion.section>

          {/* 3. Story mode & privacy */}
          <motion.section
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.12 }}
            className="rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-5 shadow-[0_18px_40px_rgba(0,0,0,0.28)]"
          >
            <h2 className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F6B95E]">3 · Story mode &amp; privacy</h2>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {[
                { id: 'open', label: 'Open memory', sub: 'Plays fully right away' },
                { id: 'adhoori', label: 'Adhoori', sub: 'Ending unlocks on a 60s call' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKind(opt.id as 'open' | 'adhoori')}
                  className="rounded-2xl border p-3.5 text-left transition-colors"
                  style={{
                    borderColor: kind === opt.id ? '#F2A33A' : 'rgba(246,239,226,0.14)',
                    backgroundColor: kind === opt.id ? 'rgba(242,163,58,0.14)' : 'rgba(14,15,34,0.65)',
                  }}
                >
                  <p className="font-bold text-[#F6EFE2]">{opt.label}</p>
                  <p className="mt-0.5 text-xs text-[#F6EFE2]/65">{opt.sub}</p>
                </button>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {[
                { id: 'private', label: 'Private (Only me)' },
                { id: 'circle', label: 'Selected circles' },
                { id: 'all', label: 'Everyone in Aangan' },
              ].map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVisibility(v.id as 'private' | 'circle' | 'all')}
                  className="rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors"
                  style={{
                    backgroundColor: visibility === v.id ? '#F2A33A' : 'rgba(246,239,226,0.1)',
                    color: visibility === v.id ? '#0E0F22' : '#F6EFE2',
                  }}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {visibility === 'circle' && (
              <div className="mt-3 flex gap-2">
                {(['family', 'friends', 'others'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCircle(c)}
                    className="rounded-full border px-3 py-1 text-xs font-semibold capitalize"
                    style={{
                      borderColor: circles.includes(c) ? '#6FA980' : 'rgba(246,239,226,0.18)',
                      backgroundColor: circles.includes(c) ? 'rgba(111,169,128,0.28)' : 'transparent',
                      color: '#F6EFE2',
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </motion.section>

          {isDemo && (
            <div className="rounded-2xl border border-[#6FD4C5]/40 bg-[#0D2326]/90 px-4 py-3 text-sm text-[#A7EFE4]">
              You’re exploring <strong>Demo Universe</strong> (read-only).{' '}
              <Link to="/?landing=1" className="font-bold underline decoration-[#6FD4C5] underline-offset-2 hover:text-[#F6EFE2]">
                Switch to My World on Landing
              </Link>{' '}
              to upload your own speaking photos.
            </div>
          )}

          {/* Clear step readiness hint so users never wonder why Submit is waiting */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#F6EFE2]/12 bg-[#0E0F22]/70 px-4 py-2.5 text-xs">
            <span className={photo ? 'font-semibold text-[#96CCA5]' : 'text-[#F6EFE2]/60'}>
              {photo ? '✓ Photo attached' : '○ Step 1: Choose a photo'}
            </span>
            <span className="text-[#F6EFE2]/25">·</span>
            <span className={recorder.blob && !recorder.recording ? 'font-semibold text-[#96CCA5]' : 'text-[#F6EFE2]/60'}>
              {recorder.recording
                ? '● Recording… tap stop when done'
                : recorder.blob
                  ? '✓ Voice recorded'
                  : '○ Step 2: Record your voice'}
            </span>
          </div>

          {error && <p className="rounded-2xl border border-[#C84A3A]/45 bg-[#2A1720]/85 px-4 py-2.5 text-sm">{error}</p>}

          <TicketButton
            busy={busy}
            disabled={isDemo || !photo || !recorder.blob || recorder.recording}
            label="Slip into the Aangan"
            onClick={() => void submit()}
          />
        </div>
      </div>
    </AppShell>
  )
}
