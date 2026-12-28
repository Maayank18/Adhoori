import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { LANGUAGES, languageDisplayName } from '../app/i18n'
import { AdhooriLogo } from '../components/cinema/AdhooriLogo'
import { Curtains } from '../components/cinema/Curtains'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { triggerReplayTour } from '../components/cinema/GuidedTour'
import { Projector } from '../components/cinema/Projector'
import { TicketButton } from '../components/cinema/TicketButton'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

// Real loudness peaks extracted from /nani-demo.wav (13.28s, Sarvam Bulbul v4 Flash)
const DEMO_AUDIO_SRC = '/nani-demo.wav'
const DEMO_DURATION_S = 13.28
const WAVE_BARS = [
  0.91, 0.35, 0.56, 0.96, 0.57, 0.73, 0.8, 0.88, 0.64, 0.53, 0.63, 0.12,
  0.81, 0.84, 0.65, 0.52, 0.69, 0.77, 0.68, 0.49, 0.5, 1.0, 0.8, 0.59,
  0.96, 0.55, 0.75, 0.68, 0.2, 0.93, 0.77, 0.72, 0.78, 0.98, 0.69, 0.42,
]
const DEMO_CUES = [
  { start: 0, end: 4.1, hi: '“बेटा, इस तस्वीर में देख… ये तेरी माँ की शादी की शाम थी।”', en: 'Beta, look at this photo… it was your mother’s wedding evening.' },
  { start: 4.1, end: 7.4, hi: '“घर भर में गेंदे के फूल और दीयों की रौशनी थी।”', en: 'Marigolds and glowing lamps filled the entire house.' },
  { start: 7.4, end: 10.3, hi: '“मैं दरवाज़े पर खड़ी बारात का इंतज़ार कर रही थी…”', en: 'I stood at the doorway, waiting for the baraat…' },
  { start: 10.3, end: 14.0, hi: '“तभी अचानक पीछे से किसी ने मेरा नाम पुकारा।”', en: 'Just then, someone behind me suddenly called my name.' },
]

function fmtTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

export function Welcome() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const reduce = useReducedMotion()
  const hydrate = useSession((s) => s.hydrate)
  const token = useSession((s) => s.token)
  const lastView = useSession((s) => s.lastView)
  const setSession = useSession((s) => s.setSession)
  const universeMode = useUniverseMode((s) => s.mode)
  const startWarp = useUniverseMode((s) => s.startWarp)

  const selectUniverse = (target: 'live' | 'demo') => {
    stopTrailer()
    if (target === 'demo') {
      startWarp('demo', () => navigate('/aangan'))
    } else if (universeMode === 'demo') {
      startWarp('live')
    }
  }

  const showLanding = searchParams.get('landing') === '1'
  const isSignedIn = Boolean(token)
  const homePath = lastView === 'aangan' ? '/aangan' : '/home'

  const [mode, setMode] = useState<'landing' | 'setup' | 'join' | 'pair'>('landing')
  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1)
  const [pairCodeInput, setPairCodeInput] = useState('')
  const [joinCodeInput, setJoinCodeInput] = useState('')
  const [joinRelation, setJoinRelation] = useState('')
  const [joinCircle, setJoinCircle] = useState<'family' | 'friends' | 'others'>('family')
  const [trailerScene, setTrailerScene] = useState<0 | 1 | 2 | 3>(0)
  const [splitPct, setSplitPct] = useState(52)
  const [demoTime, setDemoTime] = useState(0)
  const [demoDuration, setDemoDuration] = useState(DEMO_DURATION_S)
  const [demoPaused, setDemoPaused] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)

  const [familyName, setFamilyName] = useState('')
  const [memberName, setMemberName] = useState('')
  const [language, setLanguage] = useState('hi-IN')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const trailerAudioRef = useRef<HTMLAudioElement>(null)
  const curtainTimerRef = useRef<number | null>(null)

  // Smooth GPU-only 3D tilt for the centerpiece Split-Time Living Plate
  const plateX = useMotionValue(0)
  const plateY = useMotionValue(0)
  const tiltY = useSpring(useTransform(plateX, [-0.5, 0.5], [-5.5, 5.5]), { stiffness: 180, damping: 24 })
  const tiltX = useSpring(useTransform(plateY, [-0.5, 0.5], [4.5, -4.5]), { stiffness: 180, damping: 24 })

  useEffect(() => {
    hydrate()
  }, [hydrate])

  // Redirect signed-in users straight to their remembered view (/home or /aangan)
  // unless they explicitly opened the landing page (e.g. clicking the logo).
  useEffect(() => {
    if (token && !showLanding) {
      navigate(homePath, { replace: true })
    }
  }, [token, showLanding, homePath, navigate])

  // Cleanup any playing trailer audio & timers on unmount
  useEffect(() => {
    const audioEl = trailerAudioRef.current
    return () => {
      audioEl?.pause()
      if (curtainTimerRef.current) window.clearTimeout(curtainTimerRef.current)
    }
  }, [])

  const startTrailer = () => {
    if (curtainTimerRef.current) {
      window.clearTimeout(curtainTimerRef.current)
      curtainTimerRef.current = null
    }
    setDemoError(null)
    const audio = trailerAudioRef.current

    // Toggle pause/resume when already in the speaking scene
    if (trailerScene === 1 && audio && !audio.ended) {
      if (audio.paused) {
        setDemoPaused(false)
        void audio.play().catch((err) => {
          setDemoPaused(true)
          setDemoError(err instanceof Error ? `Audio blocked: ${err.message}` : 'Tap once more to allow audio.')
        })
      } else {
        audio.pause()
        setDemoPaused(true)
      }
      return
    }

    // Start fresh from the beginning
    setDemoTime(0)
    setDemoPaused(false)
    setTrailerScene(1)
    setSplitPct(0)

    if (!audio) {
      setDemoError('Audio player is not ready. Please refresh the page.')
      return
    }
    try {
      audio.currentTime = 0
    } catch {
      // Ignore if metadata hasn't finished loading yet
    }
    audio.muted = false
    audio.volume = 1
    void audio.play().catch((err) => {
      setDemoPaused(true)
      setDemoError(err instanceof Error ? err.message : 'Your browser blocked playback. Tap Play again.')
    })
  }

  const stopTrailer = () => {
    if (curtainTimerRef.current) {
      window.clearTimeout(curtainTimerRef.current)
      curtainTimerRef.current = null
    }
    const audio = trailerAudioRef.current
    if (audio) {
      audio.pause()
      try {
        audio.currentTime = 0
      } catch {
        // ignore
      }
    }
    setDemoTime(0)
    setDemoPaused(false)
    setDemoError(null)
    setTrailerScene(0)
    setSplitPct(52)
  }

  const activeCue =
    trailerScene === 1
      ? DEMO_CUES.find((c) => demoTime >= c.start && demoTime < c.end) || DEMO_CUES[DEMO_CUES.length - 1]
      : trailerScene === 2
        ? DEMO_CUES[DEMO_CUES.length - 1]
        : null
  const demoProgress = demoDuration > 0 ? Math.min(1, demoTime / demoDuration) : 0

  const onPlateMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reduce) return
    if ((e.target as HTMLElement).closest('button')) return
    const rect = e.currentTarget.getBoundingClientRect()
    const rx = (e.clientX - rect.left) / rect.width
    const ry = (e.clientY - rect.top) / rect.height
    plateX.set(rx - 0.5)
    plateY.set(ry - 0.5)
    if (trailerScene === 0) {
      setSplitPct(Math.max(12, Math.min(88, Math.round(rx * 100))))
    }
  }

  const onPlateLeave = () => {
    plateX.set(0)
    plateY.set(0)
    if (trailerScene === 0) setSplitPct(52)
  }

  const create = async () => {
    if (!familyName.trim() || !memberName.trim()) return
    setBusy(true)
    setError(null)
    try {
      const created = await api<{
        access_token: string
        family: { name: string }
        member: { id: string; name: string; language: string }
      }>('/families', {
        body: { family_name: familyName.trim(), member_name: memberName.trim(), language },
      })
      setSession({
        token: created.access_token,
        familyName: created.family.name,
        memberId: created.member.id,
        memberName: created.member.name,
        language: created.member.language,
      })
      navigate('/home', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the family.')
    } finally {
      setBusy(false)
    }
  }

  const redeemPair = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await api<{
        access_token: string
        family: { name: string }
        member: { id: string; name: string; language: string }
      }>('/auth/pair', {
        body: { code: pairCodeInput.trim(), device_label: 'Paired device' },
      })
      setSession({
        token: res.access_token,
        familyName: res.family.name,
        memberId: res.member.id,
        memberName: res.member.name,
        language: res.member.language,
      })
      navigate('/home', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid pairing code.')
    } finally {
      setBusy(false)
    }
  }

  const joinByCode = async () => {
    const clean = joinCodeInput.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    if (clean.length !== 6 || !memberName.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await api<{
        access_token: string
        family: { name: string }
        member: { id: string; name: string; language: string }
      }>('/families/join', {
        body: {
          code: clean,
          member_name: memberName.trim(),
          relation: joinRelation.trim() || joinCircle,
          circle: joinCircle,
          language,
          device_label: 'Joined device',
        },
      })
      setSession({
        token: res.access_token,
        familyName: res.family.name,
        memberId: res.member.id,
        memberName: res.member.name,
        language: res.member.language,
      })
      navigate('/aangan', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join this Aangan.')
    } finally {
      setBusy(false)
    }
  }

  // Join an existing Aangan with its unique 6-character code (gives own identity & doorway!)
  if (mode === 'join') {
    const cleanCode = joinCodeInput.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6)
    const formattedCode = cleanCode.length > 3 ? `${cleanCode.slice(0, 3)}-${cleanCode.slice(3)}` : cleanCode
    return (
      <FilmFrame>
        <main className="screen flex min-h-dvh flex-col justify-between py-8">
          <button
            type="button"
            className="muted self-start text-sm hover:text-[#F6EFE2]"
            onClick={() => {
              setError(null)
              setMode('landing')
            }}
          >
            ← Back
          </button>
          <form
            className="my-auto grid gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              void joinByCode()
            }}
          >
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#F6B95E]">Join a living Aangan</p>
              <h1 className="display mt-2 text-3xl md:text-4xl">Enter your Aangan code</h1>
              <p className="muted mt-1.5 text-sm">
                You’ll get your own glowing doorway, voice notes, and privacy settings inside the same courtyard.
              </p>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F6EFE2]/65">
                Aangan code
              </label>
              <input
                autoFocus
                maxLength={7}
                placeholder="K7M-4P9"
                className="field-dark mt-1.5 py-3.5 text-center text-2xl font-bold uppercase tracking-[0.28em]"
                value={formattedCode}
                onChange={(e) =>
                  setJoinCodeInput(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6))
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F6EFE2]/65">
                  Your name
                </label>
                <input
                  className="field-dark mt-1.5"
                  placeholder="e.g. Nani, Aarav"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F6EFE2]/65">
                  Relation (optional)
                </label>
                <input
                  className="field-dark mt-1.5"
                  placeholder="e.g. Grandmother, Friend"
                  value={joinRelation}
                  onChange={(e) => setJoinRelation(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F6EFE2]/65">
                  Circle
                </label>
                <div className="mt-1.5 flex gap-2">
                  {(['family', 'friends', 'others'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setJoinCircle(c)}
                      className="flex-1 rounded-full py-2 text-xs font-bold capitalize transition-colors"
                      style={{
                        backgroundColor: joinCircle === c ? '#F2A33A' : 'rgba(246,239,226,0.1)',
                        color: joinCircle === c ? '#0E0F22' : '#F6EFE2',
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F6EFE2]/65">
                  Your language
                </label>
                <select
                  className="field-dark mt-1.5"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  {LANGUAGES.map((item) => (
                    <option key={item.code} value={item.code} className="bg-[#0E0F22] text-[#F6EFE2]">
                      {languageDisplayName(item.code)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {error && <p className="rounded-xl bg-[#8E2F2A]/30 px-3 py-2 text-sm text-[#F6EFE2]">{error}</p>}

            <TicketButton
              type="submit"
              busy={busy}
              disabled={cleanCode.length !== 6 || !memberName.trim()}
              label="Join this Aangan"
              className="mt-2"
            />
          </form>
          <p className="muted text-center text-xs">
            Already in this Aangan on another phone?{' '}
            <button type="button" className="text-[#F6B95E] underline" onClick={() => setMode('pair')}>
              Pair your device instead
            </button>
          </p>
        </main>
      </FilmFrame>
    )
  }

  // Return on a second device with a one-time 6-digit pairing code
  if (mode === 'pair') {
    return (
      <FilmFrame>
        <main className="screen flex min-h-dvh flex-col justify-between py-8">
          <button type="button" className="muted self-start text-sm hover:text-[#F6EFE2]" onClick={() => setMode('landing')}>
            ← Back
          </button>
          <form
            className="my-auto"
            onSubmit={(e) => {
              e.preventDefault()
              void redeemPair()
            }}
          >
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#F6B95E]">Return on another device</p>
            <h1 className="display mt-2 text-3xl md:text-4xl">Enter your 6-digit pairing code</h1>
            <p className="muted mt-2 text-sm">Generate one from Account on your already signed-in device.</p>
            <input
              autoFocus
              inputMode="numeric"
              maxLength={6}
              placeholder="000000"
              className="field-dark mt-5 py-4 text-center text-3xl tracking-[0.38em]"
              value={pairCodeInput}
              onChange={(e) => setPairCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            {error && <p className="mt-3 text-sm text-[#F09A88]">{error}</p>}
            <TicketButton
              type="submit"
              busy={busy}
              disabled={pairCodeInput.length !== 6}
              label="Enter my Aangan"
              className="mt-5"
            />
          </form>
          <p className="muted text-center text-xs">Codes expire after 15 minutes and work once.</p>
        </main>
      </FilmFrame>
    )
  }

  // Opening-credits 3-step family setup
  if (mode === 'setup') {
    const advance = () => {
      if (setupStep === 1 && familyName.trim()) setSetupStep(2)
      else if (setupStep === 2 && memberName.trim()) setSetupStep(3)
      else if (setupStep === 3) void create()
    }
    return (
      <FilmFrame>
        <main className="screen flex min-h-dvh flex-col justify-between py-8">
          <div className="flex items-center justify-between">
            <button
              type="button"
              className="muted text-sm hover:text-[#F6EFE2]"
              onClick={() => (setupStep > 1 ? setSetupStep((setupStep - 1) as 1 | 2 | 3) : setMode('landing'))}
            >
              ← Back
            </button>
            <div className="flex gap-2">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className="h-2 w-8 rounded-full transition-colors"
                  style={{ backgroundColor: n <= setupStep ? '#F2A33A' : 'rgba(246,239,226,0.22)' }}
                />
              ))}
            </div>
          </div>

          <motion.form
            key={setupStep}
            onSubmit={(e) => {
              e.preventDefault()
              advance()
            }}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="my-auto"
          >
            <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[#F6B95E]">
              Opening credits · {setupStep} / 3
            </p>
            {setupStep === 1 && (
              <>
                <h1 className="display mt-3 text-4xl">What is your Aangan called?</h1>
                <input
                  autoFocus
                  className="field-dark mt-6 py-3.5 text-xl"
                  placeholder="e.g. Sharma Parivar"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                />
              </>
            )}
            {setupStep === 2 && (
              <>
                <h1 className="display mt-3 text-4xl">And what is your name?</h1>
                <input
                  autoFocus
                  className="field-dark mt-6 py-3.5 text-xl"
                  placeholder="e.g. Riya"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                />
              </>
            )}
            {setupStep === 3 && (
              <>
                <h1 className="display mt-3 text-4xl">Which language feels like home?</h1>
                <select className="field-dark mt-6 py-3.5 text-xl" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {LANGUAGES.map((item) => (
                    <option key={item.code} value={item.code} className="bg-[#0E0F22] text-[#F6EFE2]">
                      {languageDisplayName(item.code)}
                    </option>
                  ))}
                </select>
                <p className="muted mt-4 text-sm">You can invite family &amp; friends and pair a second device anytime.</p>
              </>
            )}
            {error && <p className="mt-3 text-sm text-[#F09A88]">{error}</p>}
            <TicketButton
              type="submit"
              busy={busy}
              disabled={(setupStep === 1 && !familyName.trim()) || (setupStep === 2 && !memberName.trim())}
              label={setupStep < 3 ? 'Next' : 'Open your Aangan'}
              className="mt-6"
            />
          </motion.form>

          <p className="muted text-center text-xs">A photo should not just sit in a gallery. It should speak.</p>
        </main>
      </FilmFrame>
    )
  }

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-[#090A18] text-[#F6EFE2]">
      {/* Rich multi-layered velvet midnight cinema backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 72% 38%, rgba(242,163,58,0.16) 0%, rgba(142,47,42,0.12) 34%, transparent 68%), radial-gradient(ellipse 70% 50% at 15% 10%, rgba(58,52,118,0.42) 0%, transparent 60%), linear-gradient(180deg, #161733 0%, #0D0E22 48%, #070812 100%)',
        }}
      />

      {/* Subtle architectural vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{ boxShadow: 'inset 0 0 180px rgba(0,0,0,0.68)' }}
      />

      {/* Fine cinema film grain */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 h-full w-full opacity-[0.045]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <filter id="adhoori-landing-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#adhoori-landing-grain)" />
      </svg>

      <Projector active />
      <Curtains visible={trailerScene === 3} open={false} fullWidth />

      {/* Attached DOM audio element for reliable cross-browser playback */}
      <audio
        ref={trailerAudioRef}
        src={DEMO_AUDIO_SRC}
        preload="metadata"
        playsInline
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setDemoDuration(d)
        }}
        onPlay={() => {
          setDemoPaused(false)
          setDemoError(null)
        }}
        onPause={(e) => {
          if (trailerScene === 1 && !e.currentTarget.ended) {
            setDemoPaused(true)
          }
        }}
        onTimeUpdate={(e) => {
          setDemoTime(e.currentTarget.currentTime)
        }}
        onEnded={() => {
          setDemoPaused(false)
          setTrailerScene(2)
          curtainTimerRef.current = window.setTimeout(() => {
            setTrailerScene(3)
          }, reduce ? 350 : 1200)
        }}
        onError={() => {
          setDemoError('Could not load /nani-demo.wav audio.')
          setDemoPaused(true)
        }}
      />

      {/* Interactive Interval overlay when trailer finishes */}
      {trailerScene === 3 && (
        <motion.div
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center"
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.38em] text-[#F6B95E]">मध्यांतर · INTERVAL</p>
          <h2 className="display mt-3 text-4xl text-[#F6EFE2] md:text-6xl">कहानी अभी बाकी है</h2>
          <p className="mt-3 max-w-md text-sm text-[#F6EFE2]/82 md:text-base">
            To hear who was standing at the door, you have to call.
          </p>
          <div className="mt-8 grid w-full max-w-xs gap-3">
            <TicketButton
              label={isSignedIn ? 'Back to Home' : 'Start your family’s film'}
              onClick={() => {
                stopTrailer()
                if (isSignedIn) navigate(homePath)
                else setMode('setup')
              }}
            />
            <Link
              to="/sample"
              onClick={() => stopTrailer()}
              className="inline-flex h-12 items-center justify-center rounded-full border border-[#F6EFE2]/30 bg-[#0E0F22]/65 text-sm font-semibold text-[#F6EFE2] backdrop-blur hover:border-[#F2A33A]"
            >
              Hear the full sample
            </Link>
            <button
              type="button"
              className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-[#F6EFE2]/70 hover:text-[#F6EFE2]"
              onClick={stopTrailer}
            >
              Close trailer
            </button>
          </div>
        </motion.div>
      )}

      {/* Sleek Minimal Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0C0D1F]/78 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 lg:px-8">
          <AdhooriLogo size="md" showTagline />
          <nav className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={() => triggerReplayTour()}
              className="rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-[#F6EFE2]/76 transition-colors hover:text-[#F6B95E]"
            >
              Guide
            </button>
            <Link
              to="/sample"
              className="rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-[#F6EFE2]/76 transition-colors hover:text-[#F6EFE2]"
            >
              Sample
            </Link>
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-[#F6EFE2]/14" />
            {isSignedIn ? (
              <>
                <Link
                  to="/home"
                  className="inline-flex h-9 items-center rounded-full border border-[#F6EFE2]/20 px-4 text-[13px] font-semibold text-[#F6EFE2] transition-colors hover:border-[#F2A33A]/60"
                >
                  Home
                </Link>
                <Link
                  to="/aangan"
                  className="inline-flex h-9 items-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-5 text-[13px] font-bold text-[#0E0F22] shadow-[0_4px_18px_rgba(242,163,58,0.32)] transition-transform hover:scale-[1.02]"
                >
                  Open Aangan
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setMode('join')
                  }}
                  className="inline-flex h-9 items-center rounded-full border border-[#F2A33A]/45 bg-[#F2A33A]/10 px-4 text-[13px] font-semibold text-[#F6B95E] transition-colors hover:bg-[#F2A33A]/20"
                >
                  Join Aangan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setMode('setup')
                  }}
                  className="inline-flex h-9 items-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-5 text-[13px] font-bold text-[#0E0F22] shadow-[0_4px_18px_rgba(242,163,58,0.32)] transition-transform hover:scale-[1.02]"
                >
                  Create Aangan
                </button>
              </>
            )}
          </nav>

          {trailerScene > 0 && trailerScene < 3 && (
            <button
              type="button"
              className="rounded-full border border-[#F6EFE2]/24 bg-[#0E0F22]/70 px-3 py-1 text-xs font-semibold text-[#F6EFE2]/82 md:hidden"
              onClick={() => {
                trailerAudioRef.current?.pause()
                setTrailerScene(3)
              }}
            >
              Skip
            </button>
          )}
        </div>
        <div
          aria-hidden="true"
          className="h-px w-full bg-gradient-to-r from-transparent via-[#F2A33A]/35 to-transparent"
        />
      </header>

      {/* Hero Section — Monumental Editorial Premiere */}
      <section className="relative z-10 mx-auto grid min-h-[calc(100dvh-65px)] max-w-7xl items-center gap-10 px-5 py-10 md:grid-cols-12 md:gap-12 lg:px-8 lg:py-14">
        {/* Left: Calm, razor-sharp editorial copy + single primary CTA */}
        <motion.div
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="order-2 flex flex-col justify-center text-center md:order-1 md:col-span-6 md:text-left"
        >
          {/* Exclusive Landing-Page World Switcher: My World ⇄ Demo Universe */}
          <div className="mx-auto flex w-fit flex-wrap items-center justify-center gap-3 md:mx-0 md:justify-start">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#F2A33A]/28 bg-[#F2A33A]/[0.08] px-3.5 py-1 backdrop-blur-sm">
              <span className="diya-flicker h-1.5 w-1.5 rounded-full bg-[#F2A33A] shadow-[0_0_8px_#F2A33A]" />
              <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#F6B95E]">
                Living Aangan · Voice Cinema
              </span>
            </div>

            <div
              role="group"
              data-tour="landing-toggle"
              aria-label="Switch between My World and Demo Universe"
              className="inline-flex h-10 items-center gap-1 rounded-full border border-[#F6EFE2]/18 bg-[#101126]/90 p-1 shadow-[0_8px_24px_rgba(0,0,0,0.38)] backdrop-blur-md"
            >
              {(
                [
                  { id: 'live', label: 'My World', dot: '#F2A33A' },
                  { id: 'demo', label: 'Demo Universe', dot: '#6FD4C5' },
                ] as const
              ).map((opt) => {
                const active = opt.id === universeMode
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectUniverse(opt.id)}
                    className="relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12px] font-bold leading-none transition-colors"
                    style={{
                      color: active
                        ? opt.id === 'demo'
                          ? '#062024'
                          : '#0E0F22'
                        : 'rgba(246,239,226,0.75)',
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId={reduce ? undefined : 'landing-universe-toggle'}
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-full"
                        style={{
                          background:
                            opt.id === 'demo'
                              ? 'linear-gradient(180deg, #8DE6D8 0%, #4FBDAE 100%)'
                              : 'linear-gradient(180deg, #F9BE62 0%, #E69329 100%)',
                          boxShadow:
                            opt.id === 'demo'
                              ? '0 2px 14px rgba(111,212,197,0.45)'
                              : '0 2px 14px rgba(242,163,58,0.45)',
                        }}
                      />
                    )}
                    <span
                      className="relative z-10 h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: active ? (opt.id === 'demo' ? '#062024' : '#0E0F22') : opt.dot,
                      }}
                    />
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <h1 className="display mt-5 text-balance text-[38px] leading-[1.06] tracking-[-0.01em] text-[#F6EFE2] sm:text-[46px] lg:text-[62px]">
            Every family photo holds{' '}
            <span className="bg-gradient-to-r from-[#F9C674] via-[#F2A33A] to-[#D9793B] bg-clip-text text-transparent">
              half a story.
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-lg text-[15px] leading-relaxed text-[#F6EFE2]/74 md:mx-0 md:text-[17px]">
            Hear your loved ones speak in your language — then watch the film pause at its turning point until you make a real call to unlock the ending.
          </p>

          {/* Clean primary + tactile secondary action pair */}
          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center md:justify-start">
            <div data-tour="landing-start" className="sm:w-auto">
              <TicketButton
                label={
                  isSignedIn
                    ? lastView === 'aangan'
                      ? 'Back to Aangan'
                      : 'Back to Home'
                    : 'Start your family’s film'
                }
                className="sm:w-auto sm:px-8"
                onClick={() => (isSignedIn ? navigate(homePath) : setMode('setup'))}
              />
            </div>

            <button
              type="button"
              data-tour="landing-trailer"
              onClick={startTrailer}
              className="group inline-flex h-[54px] shrink-0 items-center justify-center gap-2.5 rounded-full border border-[#F6EFE2]/24 bg-[#161730]/65 px-6 text-[15px] font-semibold text-[#F6EFE2] backdrop-blur-md transition-all hover:border-[#F2A33A]/65 hover:bg-[#1B1C3A]/85 active:scale-[0.98]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F2A33A]/18 text-[#F6B95E] transition-transform group-hover:scale-105">
                {trailerScene === 1 && !demoPaused ? (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3" aria-hidden="true">
                    <rect x="6" y="5" width="4" height="14" rx="1" />
                    <rect x="14" y="5" width="4" height="14" rx="1" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5 translate-x-[1px]" aria-hidden="true">
                    <path d="M7 5.5v13l11-6.5-11-6.5Z" />
                  </svg>
                )}
              </span>
              <span>
                {trailerScene === 1 && !demoPaused
                  ? 'Pause story'
                  : trailerScene === 1 && demoPaused
                    ? 'Resume story'
                    : 'Play the trailer'}
              </span>
            </button>
          </div>

          {/* Quiet secondary utility links */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] md:justify-start">
            <Link
              to="/sample"
              className="font-medium text-[#F6EFE2]/70 underline decoration-[#F6EFE2]/25 underline-offset-4 transition-colors hover:text-[#F6B95E] hover:decoration-[#F6B95E]/60"
            >
              Hear the full sample
            </Link>
            <span aria-hidden="true" className="text-[#F6EFE2]/22">
              •
            </span>
            {isSignedIn ? (
              <Link
                to={lastView === 'aangan' ? '/home' : '/aangan'}
                className="font-medium text-[#F6EFE2]/70 transition-colors hover:text-[#F6EFE2]"
              >
                {lastView === 'aangan' ? 'Open Home →' : 'Explore Aangan →'}
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setMode('join')
                  }}
                  className="border-0 bg-transparent p-0 font-semibold text-[#F6B95E] transition-colors hover:text-[#F9C674]"
                >
                  Join Aangan with code
                </button>
                <span aria-hidden="true" className="text-[#F6EFE2]/22">
                  •
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setMode('pair')
                  }}
                  className="border-0 bg-transparent p-0 font-medium text-[#F6EFE2]/65 transition-colors hover:text-[#F6EFE2]"
                >
                  Pair device
                </button>
              </>
            )}
          </div>
        </motion.div>

        {/* Right: Out-of-the-Box Centerpiece — Interactive Split-Time Living 35mm Plate */}
        <div className="order-1 md:order-2 md:col-span-6 [perspective:1200px]">
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            style={reduce ? undefined : { rotateX: tiltX, rotateY: tiltY }}
            onMouseMove={onPlateMove}
            onMouseLeave={onPlateLeave}
            className="relative mx-auto max-w-[540px]"
          >
            {/* Warm ambient projection glow behind the frame */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-6 rounded-[44px] opacity-70 blur-3xl"
              style={{
                background:
                  'radial-gradient(circle at 60% 45%, rgba(242,163,58,0.28) 0%, rgba(142,47,42,0.18) 45%, transparent 72%)',
              }}
            />

            {/* Floating Burgundy Wax Seal Monogram */}
            <motion.div
              aria-hidden="true"
              animate={reduce ? undefined : { y: [0, -5, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -right-3 -top-4 z-30 flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#F6B95E]/70 bg-gradient-to-br from-[#A63D35] to-[#6E1F1B] shadow-[0_12px_28px_rgba(0,0,0,0.6),0_0_24px_rgba(242,163,58,0.3)] sm:h-14 sm:w-14"
            >
              <span className="display text-xl text-[#F6EFE2] sm:text-2xl">अ</span>
            </motion.div>

            {/* The Heirloom Brass-Trimmed 35mm Film Frame */}
            <div className="relative overflow-hidden rounded-[26px] border border-[#F2A33A]/35 bg-[#0C0D1C] p-1.5 shadow-[0_36px_90px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(246,239,226,0.16)]">
              {/* Top sprocket & archival timecode header (padded away from wax seal!) */}
              <div className="flex items-center justify-between py-1.5 pl-3 pr-14 text-[9px] font-bold uppercase tracking-[0.24em] text-[#F6EFE2]/52">
                <span>35mm · Reel 01</span>
                <span className="text-[#F6B95E]/82">
                  {trailerScene === 1 && !demoPaused ? 'Speaking…' : 'Half told'}
                </span>
              </div>
              <div className="film-sprockets mx-2 mb-1.5 opacity-55" />

              {/* Split-Time Living Photograph (Sepia Past ↔ Golden Living Color!) */}
              <div className="relative h-[270px] w-full overflow-hidden rounded-[18px] bg-black sm:h-[340px] lg:h-[400px]">
                {/* Base layer: Warm Living Color (Part II — After the Call) */}
                <img
                  src="/sample-wedding.jpg"
                  alt="Grandmother's wedding doorway scene"
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-cover object-[center_32%] transition-transform duration-700"
                  style={{
                    filter: 'saturate(1.12) contrast(1.06) brightness(0.98) sepia(0.14)',
                    transform: trailerScene === 1 ? 'scale(1.06)' : 'scale(1.01)',
                  }}
                />

                {/* Top clipped layer: Archival Sepia (Part I — Told Memory) */}
                <img
                  src="/sample-wedding.jpg"
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[center_32%] transition-[clip-path] duration-150 ease-out"
                  style={{
                    clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                    filter: 'sepia(0.9) contrast(1.02) brightness(0.84)',
                  }}
                />

                {/* Glowing Vertical Brass Seam separating Past & Living Present */}
                {trailerScene === 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 z-10 w-[2px] -translate-x-1/2 bg-gradient-to-b from-transparent via-[#F8C268] to-transparent shadow-[0_0_16px_#F2A33A]"
                    style={{ left: `${splitPct}%` }}
                  />
                )}

                {/* Tiny corner film labels */}
                {trailerScene === 0 && (
                  <>
                    <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-full border border-[#F6EFE2]/18 bg-[#0E0F22]/72 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-[#F6EFE2]/80 backdrop-blur-md">
                      Part I · Told
                    </span>
                    <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-full border border-[#F2A33A]/45 bg-[#0E0F22]/72 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-[#F6B95E] backdrop-blur-md">
                      Part II · On Call
                    </span>
                  </>
                )}

                {/* Deep bottom gradient scrim for legible subtitles & floating voice chip */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#090A18] via-[#090A18]/72 to-transparent"
                />

                {/* Live synced Devanagari + English subtitle while Nani speaks */}
                {activeCue && (
                  <motion.div
                    key={activeCue.hi}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28 }}
                    className="pointer-events-none absolute inset-x-4 bottom-[74px] z-20 text-center"
                  >
                    <p
                      className="text-balance text-[15px] font-semibold leading-snug text-[#F6EFE2] sm:text-[17px]"
                      style={{ textShadow: '0 2px 14px rgba(0,0,0,0.92)' }}
                    >
                      {activeCue.hi}
                    </p>
                    <p
                      className="mt-1 text-[11px] italic text-[#F6B95E]/92 sm:text-xs"
                      style={{ textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}
                    >
                      {activeCue.en}
                    </p>
                  </motion.div>
                )}

                {/* Tactile Floating Voice Waveform Bar (real 36-bar peaks + live progress!) */}
                <div className="absolute inset-x-3 bottom-3 z-20 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={startTrailer}
                    aria-label={trailerScene === 1 && !demoPaused ? 'Pause Nani’s story' : 'Play Nani’s story'}
                    className="group flex w-full items-center gap-3 rounded-2xl border border-[#F6EFE2]/18 bg-[#0E0F22]/85 px-3 py-2 text-left backdrop-blur-md transition-colors hover:border-[#F2A33A]/65"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] text-[#0E0F22] shadow-[0_2px_12px_rgba(242,163,58,0.45)] transition-transform group-hover:scale-105">
                      {trailerScene === 1 && !demoPaused ? (
                        <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
                          <rect x="6" y="5" width="4" height="14" rx="1" />
                          <rect x="14" y="5" width="4" height="14" rx="1" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 translate-x-[1px]" aria-hidden="true">
                          <path d="M7 5.5v13l11-6.5-11-6.5Z" />
                        </svg>
                      )}
                    </span>

                    <div className="flex h-7 min-w-0 flex-1 items-center justify-between gap-[1px] sm:gap-[2px]" aria-hidden="true">
                      {WAVE_BARS.map((h, i) => {
                        const played = trailerScene >= 1 && i / WAVE_BARS.length <= demoProgress
                        return (
                          <span
                            key={i}
                            className="w-[2px] rounded-full transition-colors duration-150 sm:w-[3px]"
                            style={{
                              height: `${Math.max(18, Math.round(h * 100))}%`,
                              backgroundColor: played
                                ? '#F9BE62'
                                : trailerScene === 1
                                  ? 'rgba(246,239,226,0.32)'
                                  : 'rgba(242,163,58,0.48)',
                            }}
                          />
                        )
                      })}
                    </div>

                    <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold tabular-nums text-[#F6EFE2]/86">
                      {trailerScene === 1 ? (
                        `${fmtTime(demoTime)} / ${fmtTime(demoDuration)}`
                      ) : (
                        <>
                          <span className="hidden sm:inline">Nani’s memory · </span>
                          {fmtTime(demoDuration)}
                        </>
                      )}
                    </span>
                  </button>
                </div>
              </div>

              <div className="film-sprockets mx-2 mt-1.5 opacity-55" />
            </div>

            {demoError ? (
              <p className="mt-3 text-center text-xs font-medium text-[#F09A88]">{demoError}</p>
            ) : (
              <p className="mt-3 text-center text-[11px] text-[#F6EFE2]/45">
                Hover across the frame to slide between memory and living color
              </p>
            )}
          </motion.div>
        </div>
      </section>

      {/* Quiet Three-Pillar Trust Band */}
      <section className="relative z-10 mx-auto max-w-7xl px-5 py-6 lg:px-8">
        <div className="grid grid-cols-1 gap-4 rounded-3xl border border-[#F6EFE2]/10 bg-[#121329]/70 p-5 backdrop-blur-md sm:grid-cols-3 sm:divide-x sm:divide-[#F6EFE2]/10 sm:p-6">
          {[
            { top: '10+ Indian languages', sub: 'Hear stories translated with your loved one’s consented voice' },
            { top: '60-second real call', sub: 'The interval lifts only when you actually speak together' },
            { top: 'Human voices only', sub: 'Zero AI chatting clones — every word belongs to someone real' },
          ].map((item) => (
            <div key={item.top} className="sm:px-5 first:sm:pl-1 last:sm:pr-1">
              <p className="text-sm font-bold text-[#F6B95E]">{item.top}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#F6EFE2]/65">{item.sub}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Three-Act Cinema Storyboard */}
      <section id="how-it-works" className="relative z-10 mx-auto max-w-7xl px-5 py-16 lg:px-8 lg:py-20">
        <div className="mx-auto max-w-xl text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[#F6B95E]">In three acts</p>
          <h2 className="display mt-2 text-balance text-3xl text-[#F6EFE2] md:text-5xl">
            How a photograph comes alive
          </h2>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {[
            {
              act: 'Act I · Ask',
              title: 'Tap a face, send a voice',
              text: 'Upload a cherished photo, tag a relative, and send your question over WhatsApp — or speak what a moment means to you.',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" x2="12" y1="19" y2="22" />
                </svg>
              ),
            },
            {
              act: 'Act II · Listen',
              title: 'Pause at the interval',
              text: 'Hear the first half in your own language with synced subtitles. Just as the story peaks, the curtains gently close.',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <line x1="12" x2="12" y1="4" y2="20" />
                </svg>
              ),
            },
            {
              act: 'Act III · Call',
              title: 'Unlock in living color',
              text: 'Share 60 seconds together on a real call. The curtains part, color floods the photo, and the second half finally plays.',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92Z" />
                </svg>
              ),
            },
          ].map((frame, i) => (
            <motion.article
              key={frame.act}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.45, delay: i * 0.08 }}
              className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#F6EFE2]/12 bg-[#14152B]/88 p-6 shadow-[0_18px_48px_rgba(0,0,0,0.4)] transition-colors hover:border-[#F2A33A]/40"
            >
              <div className="film-sprockets mb-5 opacity-45" />
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F6B95E]">
                    {frame.act}
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F2A33A]/30 bg-[#F2A33A]/10 text-[#F6B95E]">
                    {frame.icon}
                  </span>
                </div>
                <h3 className="display mt-4 text-2xl text-[#F6EFE2]">{frame.title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#F6EFE2]/68">{frame.text}</p>
              </div>
              <div className="film-sprockets mt-6 opacity-45" />
            </motion.article>
          ))}
        </div>
      </section>

      {/* Living Aangan Multiverse Teaser Band */}
      <section className="relative z-10 mx-auto max-w-7xl px-5 pb-16 lg:px-8 lg:pb-24">
        <div className="relative grid items-center gap-8 overflow-hidden rounded-[32px] border border-[#F2A33A]/28 bg-[radial-gradient(circle_at_75%_50%,rgba(242,163,58,0.16),rgba(26,24,56,0.88)_42%,rgba(11,12,26,0.98)_80%)] p-7 shadow-[0_32px_90px_rgba(0,0,0,0.6)] md:grid-cols-12 md:p-12">
          <div className="md:col-span-7">
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#F6B95E]">
              Inside your Aangan
            </p>
            <h2 className="display mt-2 text-balance text-3xl text-[#F6EFE2] md:text-4xl">
              Every dear person gets a glowing doorway around you.
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#F6EFE2]/72 md:text-base">
              Keep family, friends, and loved ones in one quiet living courtyard. Open a glowing door to hear their speaking photos, trade real voice notes, or swipe through your Memory Universe.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <TicketButton
                label={
                  isSignedIn
                    ? 'Enter your Aangan'
                    : 'Start your family’s film'
                }
                className="w-auto px-8"
                onClick={() => (isSignedIn ? navigate('/aangan') : setMode('setup'))}
              />
              <Link
                to="/sample"
                className="inline-flex h-[54px] items-center justify-center rounded-full border border-[#F6EFE2]/24 px-6 text-sm font-semibold text-[#F6EFE2] hover:border-[#F2A33A]"
              >
                Preview sample film
              </Link>
            </div>
          </div>

          {/* Miniature Decorative Cosmic Astrolabe */}
          <div aria-hidden="true" className="relative mx-auto flex h-56 w-56 items-center justify-center md:col-span-5 md:h-64 md:w-64">
            <svg viewBox="-140 -140 280 280" className="h-full w-full">
              <g className={reduce ? '' : 'astrolabe-spin'}>
                <circle r="76" fill="none" stroke="#F2A33A" strokeOpacity="0.4" strokeWidth="1.2" strokeDasharray="5 8" />
                <circle cx="76" cy="0" r="8" fill="#1B1C3A" stroke="#F2A33A" strokeWidth="1.8" />
                <circle cx="-54" cy="-53" r="9" fill="#1B1C3A" stroke="#F2A33A" strokeWidth="2" />
              </g>
              <g className={reduce ? '' : 'astrolabe-spin-rev'}>
                <circle r="114" fill="none" stroke="#6FA980" strokeOpacity="0.32" strokeWidth="1.1" strokeDasharray="4 10" />
                <circle cx="0" cy="-114" r="7" fill="#1B1C3A" stroke="#6FA980" strokeWidth="1.8" />
                <circle cx="82" cy="78" r="7" fill="#1B1C3A" stroke="#C8A9E0" strokeWidth="1.8" />
              </g>
              <path d="M 0 0 Q -22 -30 -54 -53" fill="none" stroke="#F2A33A" strokeOpacity="0.55" strokeWidth="1.4" />
              <path d="M 0 0 Q 34 12 76 0" fill="none" stroke="#F2A33A" strokeOpacity="0.4" strokeWidth="1.2" />
              <circle r="24" fill="#8E2F2A" stroke="#F2A33A" strokeWidth="3" />
              <text
                x="0"
                y="8"
                textAnchor="middle"
                fill="#F6EFE2"
                fontSize="20"
                fontFamily="Rozha One, Noto Serif Devanagari, serif"
              >
                अ
              </text>
            </svg>
          </div>
        </div>
      </section>

      {/* Hairline Footer */}
      <footer className="relative z-10 border-t border-[#F6EFE2]/10 bg-[#070812]/85">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-5 py-7 text-center sm:flex-row sm:text-left lg:px-8">
          <AdhooriLogo size="sm" />
          <p className="text-xs text-[#F6EFE2]/50">A photo should not just sit in a gallery. It should speak.</p>
          <button
            type="button"
            className="text-xs font-semibold text-[#F6EFE2]/65 transition-colors hover:text-[#F6B95E]"
            onClick={() => window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })}
          >
            Back to top ↑
          </button>
        </div>
      </footer>
    </div>
  )
}
