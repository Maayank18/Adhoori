import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { LANGUAGES } from '../app/i18n'
import { AdhooriLogo } from '../components/cinema/AdhooriLogo'
import { Curtains } from '../components/cinema/Curtains'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { Projector } from '../components/cinema/Projector'
import { TicketButton } from '../components/cinema/TicketButton'
import { useSession } from '../store/session'

export function Welcome() {
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const session = useSession()

  const [mode, setMode] = useState<'landing' | 'setup' | 'pair'>('landing')
  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1)
  const [pairCodeInput, setPairCodeInput] = useState('')
  const [trailerScene, setTrailerScene] = useState<0 | 1 | 2 | 3>(0)

  const [familyName, setFamilyName] = useState('')
  const [memberName, setMemberName] = useState('')
  const [language, setLanguage] = useState('hi-IN')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    session.hydrate()
  }, [])

  // Redirect signed-in users straight to their remembered view (/home or /aangan).
  useEffect(() => {
    if (session.token) {
      navigate(session.lastView === 'aangan' ? '/aangan' : '/home', { replace: true })
    }
  }, [session.token, session.lastView, navigate])

  // Trailer sequence (only triggered after explicit user tap).
  useEffect(() => {
    if (trailerScene === 0 || trailerScene === 3) return
    const delays: Record<number, number> = { 1: reduce ? 300 : 1200, 2: reduce ? 500 : 2600 }
    const timer = window.setTimeout(() => {
      setTrailerScene((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : 3))
    }, delays[trailerScene] || 1200)
    return () => window.clearTimeout(timer)
  }, [trailerScene, reduce])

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
      session.setSession({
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
      session.setSession({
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

  // Return on a second device with a one-time 6-digit pairing code
  if (mode === 'pair') {
    return (
      <FilmFrame>
        <main className="screen flex min-h-dvh flex-col justify-between py-8">
          <button type="button" className="muted self-start text-sm" onClick={() => setMode('landing')}>
            ← Back
          </button>
          <form
            className="my-auto"
            onSubmit={(e) => {
              e.preventDefault()
              void redeemPair()
            }}
          >
            <p className="text-xs uppercase tracking-[0.28em] text-[#F2A33A]">Return on another device</p>
            <h1 className="display mt-2 text-3xl">Enter your 6-digit pairing code</h1>
            <p className="muted mt-2 text-sm">Generate one from Account on your already signed-in device.</p>
            <input
              autoFocus
              inputMode="numeric"
              maxLength={6}
              placeholder="000000"
              className="field mt-5 text-center text-3xl tracking-[0.35em]"
              value={pairCodeInput}
              onChange={(e) => setPairCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            {error && <p className="mt-3 text-sm text-[#C8644A]">{error}</p>}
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
              className="muted text-sm"
              onClick={() => (setupStep > 1 ? setSetupStep((setupStep - 1) as 1 | 2 | 3) : setMode('landing'))}
            >
              ← Back
            </button>
            <div className="flex gap-2">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className="h-2 w-8 rounded-full"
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
            <p className="text-xs uppercase tracking-[0.3em] text-[#F2A33A]">Opening credits · {setupStep} / 3</p>
            {setupStep === 1 && (
              <>
                <h1 className="display mt-3 text-4xl">What is your Aangan called?</h1>
                <input
                  autoFocus
                  className="field mt-6 text-xl"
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
                  className="field mt-6 text-xl"
                  placeholder="e.g. Riya"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                />
              </>
            )}
            {setupStep === 3 && (
              <>
                <h1 className="display mt-3 text-4xl">Which language feels like home?</h1>
                <select className="field mt-6 text-xl" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {LANGUAGES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <p className="muted mt-4 text-sm">You can invite family &amp; friends and pair a second device anytime.</p>
              </>
            )}
            {error && <p className="mt-3 text-sm text-[#C8644A]">{error}</p>}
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

  // Public Cinematic Landing screen
  const scrollToHowItWorks = () => {
    document.getElementById('how-it-works')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' })
  }

  return (
    <FilmFrame>
      <main className="relative min-h-dvh overflow-x-hidden">
        <Projector active />
        <Curtains visible={trailerScene === 3} open={false} />

        {trailerScene === 3 && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="fixed inset-0 z-40 mx-auto flex max-w-[480px] flex-col items-center justify-center px-6 text-center"
          >
            <p className="text-xs uppercase tracking-[0.34em] text-[#F2A33A]">मध्यांतर · INTERVAL</p>
            <h2 className="display mt-3 text-4xl text-[#F6EFE2]">कहानी अभी बाकी है</h2>
            <p className="mt-2 max-w-xs text-sm text-[#F6EFE2]/80">
              To hear what happened at the door, you have to call.
            </p>
            <div className="mt-7 grid w-full max-w-xs gap-3">
              <TicketButton
                label="Start your family’s film"
                onClick={() => {
                  setTrailerScene(0)
                  setMode('setup')
                }}
              />
              <Link to="/sample" className="btn secondary text-center">
                Hear the sample
              </Link>
              <button
                type="button"
                className="btn ghost w-full !text-[#F6EFE2]"
                onClick={() => setTrailerScene(0)}
              >
                Close trailer
              </button>
            </div>
          </motion.div>
        )}

        <section className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-between px-4 pb-5 pt-6">
          <div className="flex items-center justify-between">
            <AdhooriLogo size="md" showTagline />
            {trailerScene > 0 && trailerScene < 3 && (
              <button type="button" className="muted text-xs" onClick={() => setTrailerScene(3)}>
                Skip
              </button>
            )}
          </div>

          <div className="my-auto py-3 text-center">
            <motion.div
              className="relative mx-auto overflow-hidden rounded-2xl border border-[#F6EFE2]/25 bg-[#0E0F22] shadow-2xl"
              initial={reduce ? { opacity: 0.9 } : { opacity: 0.88 }}
              animate={{ opacity: 1 }}
            >
              <img
                src="/sample-wedding.jpg"
                alt="Sepia wedding photograph"
                className="sepia h-56 w-full object-cover object-[center_35%] transition-all duration-700"
                style={{
                  filter:
                    trailerScene === 0
                      ? 'sepia(0.9) brightness(0.75)'
                      : trailerScene === 1
                        ? 'sepia(0.85) contrast(1.1) brightness(1.08)'
                        : 'sepia(0.78) brightness(0.85)',
                }}
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0E0F22] via-[#0E0F22]/70 to-transparent px-4 py-3">
                <p className="text-sm italic text-[#F6EFE2]">
                  {trailerScene === 2
                    ? '“…tabhi darwaze par koi aakar khada hua.”'
                    : 'A photo should not just sit in a gallery. It should speak.'}
                </p>
              </div>
            </motion.div>

            <h1 className="display mt-5 text-[30px] leading-[1.15] text-[#F6EFE2]">
              Every family story deserves its second half.
            </h1>
            <p className="muted mx-auto mt-2 max-w-xs text-[15px]">
              The story stops at the interval. The ending waits on a phone call.
            </p>
          </div>

          <div className="grid gap-2.5">
            {trailerScene === 0 && (
              <button type="button" className="btn secondary w-full" onClick={() => setTrailerScene(1)}>
                Play the trailer
              </button>
            )}
            <TicketButton label="Start your family’s film" onClick={() => setMode('setup')} />
            <div className="grid grid-cols-2 gap-2">
              <Link to="/sample" className="btn secondary flex items-center justify-center text-center !text-sm">
                Hear the sample
              </Link>
              <button type="button" className="btn secondary !text-sm" onClick={() => setMode('pair')}>
                Pair a device
              </button>
            </div>

            <button
              type="button"
              onClick={scrollToHowItWorks}
              className="mx-auto mt-1 flex flex-col items-center gap-0.5 border-0 bg-transparent py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#F2A33A]/90 hover:text-[#F6EFE2]"
            >
              <span>How it works</span>
              <motion.span
                aria-hidden="true"
                className="text-base leading-none"
                animate={reduce ? undefined : { y: [0, 4, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
              >
                ↓
              </motion.span>
            </button>
          </div>
        </section>

        <section
          id="how-it-works"
          className="relative z-10 mx-auto grid w-full max-w-[480px] gap-4 px-4 pb-16 pt-6"
        >
          <div className="text-center">
            <p className="text-xs uppercase tracking-[0.28em] text-[#F2A33A]">In three frames</p>
            <h2 className="display mt-1 text-3xl text-[#F6EFE2]">How Adhoori works</h2>
          </div>

          {[
            { num: '01', title: 'Speak', text: 'Upload a photo and record what it means, or tap a face to ask a relative over WhatsApp.' },
            { num: '02', title: 'Listen', text: 'Step into your Aangan, open someone’s door, and hear their voice in your language.' },
            { num: '03', title: 'Call', text: 'Reply by voice right there, or call for 60 seconds to unlock an Adhoori ending.' },
          ].map((frame) => (
            <motion.div
              key={frame.num}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.35 }}
              transition={{ duration: 0.4 }}
              className="dark-card"
            >
              <div className="film-sprockets mb-3 opacity-50" />
              <p className="text-xs uppercase tracking-[0.26em] text-[#F2A33A]">Frame {frame.num}</p>
              <h3 className="display mt-1 text-2xl">{frame.title}</h3>
              <p className="muted mt-1 text-sm leading-relaxed">{frame.text}</p>
              <div className="film-sprockets mt-3 opacity-50" />
            </motion.div>
          ))}

          <div className="mt-2 grid gap-2.5 text-center">
            <TicketButton label="Start your family’s film" onClick={() => setMode('setup')} />
            <Link to="/sample" className="btn secondary text-center">
              Hear the sample
            </Link>
            <button
              type="button"
              className="muted mx-auto mt-1 text-xs underline"
              onClick={() => window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })}
            >
              Back to top ↑
            </button>
          </div>
        </section>
      </main>
    </FilmFrame>
  )
}
