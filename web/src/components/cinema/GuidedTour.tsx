import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSession } from '../../store/session'
import { useUniverseMode } from '../../store/universeMode'

export const TOUR_STORAGE_KEY = 'adhoori-tour-done-v1'
export const TOUR_REPLAY_EVENT = 'adhoori:replay-tour'

type TourStep = {
  id: string
  route: string
  demoOnlyRoute?: string
  target?: string
  badge: string
  title: string
  body: string
  tip?: string
}

const FULL_TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    route: '/?landing=1',
    target: '[data-tour="landing-toggle"]',
    badge: '1 of 9 · Welcome',
    title: 'Choose My World or Demo Universe',
    body: 'Adhoori turns silent family photos into half-told voice films. Stay in My World for your private family space, or try the 16-member Garg Parivaar Demo anytime.',
    tip: 'Click Next → to take a live guided tour across every screen.',
  },
  {
    id: 'trailer',
    route: '/?landing=1',
    target: '[data-tour="landing-trailer"]',
    badge: '2 of 9 · The Feeling',
    title: 'Feel the Adhoori interval',
    body: 'Tap Play the trailer on this page to hear Nani’s memory bloom from archive black-and-white into warm living color — then pause mid-story at मध्यांतर.',
  },
  {
    id: 'home',
    route: '/home',
    target: '[data-tour="home-stage"]',
    badge: '3 of 9 · Home',
    title: 'What needs your heart today',
    body: 'Your Home hub gathers new speaking photos, questions waiting for your voice, stories paused at the interval for a call, and your latest replies — calm and clutter-free.',
  },
  {
    id: 'aangan',
    route: '/aangan',
    target: '[data-tour="aangan-stage"]',
    badge: '4 of 9 · Aangan Multiverse',
    title: 'Your living family & friends web',
    body: 'Every loved one appears as an arched portal around you, grouped into Family, Friends, and Others. Hold & drag portals freely, use + / − to zoom, or enter Fullscreen.',
    tip: 'Tap any glowing portal to swing open 35mm double doors directly into their speaking photo.',
  },
  {
    id: 'chat',
    route: '/aangan',
    demoOnlyRoute: '/aangan/demo-nani',
    target: '[data-tour="room-chat"]',
    badge: '5 of 9 · Voice & Photo Chat',
    title: 'Doodle scrapbook chat',
    body: 'Inside any person’s room, exchange voice notes, washi-taped Polaroid photos, and quick stickers. Direct voice notes cost ₹0, and tapping a Polaroid re-opens it in 35mm cinema.',
    tip: 'Translations happen only on demand — cached permanently for everyone.',
  },
  {
    id: 'universe',
    route: '/universe',
    target: '[data-tour="universe-stage"]',
    badge: '6 of 9 · Memory Universe',
    title: 'Swipe between stories & languages',
    body: 'Swipe left/right (or ← → keys) between one person’s photos, and up/down to travel to the next loved one. Switch languages across Hindi, Tamil, Telugu, Marathi, English & more.',
  },
  {
    id: 'share',
    route: '/share-memory',
    target: '[data-tour="share-stage"]',
    badge: '7 of 9 · Add a Memory',
    title: 'Share a photo that speaks',
    body: 'Attach any photo, record your voice, and choose Open Memory (plays fully) or Adhoori (pauses at मध्यांतर until a 60-second call unlocks the ending). Private by default.',
    tip: 'Voice cloning always requires the speaker’s recorded yes.',
  },
  {
    id: 'heirlooms',
    route: '/heirlooms',
    target: '[data-tour="heirloom-stage"]',
    badge: '8 of 9 · Document AI',
    title: 'Heirloom Archive — Sarvam Vision',
    body: 'Scan old handwritten letters, 1978 wedding cards, postcards, or album notes. Document AI reads the ink, Prism tags the mood, Translate converts it, and Bulbul reads it aloud.',
  },
  {
    id: 'account',
    route: '/account',
    target: '[data-tour="account-code"]',
    badge: '9 of 9 · Invite & Replay',
    title: 'Grow your circle with one code',
    body: 'Share your unique XXX-XXX Aangan code or personal invite link on WhatsApp so family & friends join with their own glowing door. Pair a second device or replay this tour here anytime.',
    tip: 'That’s the entire Adhoori journey — every photo deserves to speak.',
  },
]

type Rect = { top: number; left: number; width: number; height: number }

function findVisibleTarget(selector?: string): HTMLElement | null {
  if (!selector) return null
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector))
  for (const el of nodes) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

function isTourDone(): boolean {
  try {
    return localStorage.getItem(TOUR_STORAGE_KEY) === '1'
  } catch {
    return true
  }
}

function markTourDone(): void {
  try {
    localStorage.setItem(TOUR_STORAGE_KEY, '1')
  } catch {
    // ignore storage errors
  }
}

export function triggerReplayTour(): void {
  window.dispatchEvent(new Event(TOUR_REPLAY_EVENT))
}

export function GuidedTour() {
  const token = useSession((s) => s.token)
  const mode = useUniverseMode((s) => s.mode)
  const setMode = useUniverseMode((s) => s.setModeInstant)
  const isDemo = mode === 'demo'
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const [open, setOpen] = useState(false)
  const [stepIdx, setStepIdx] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280))
  const [vh, setVh] = useState(() => (typeof window !== 'undefined' ? window.innerHeight : 720))

  // Tracks whether the tour temporarily flipped a signed-out visitor into Demo mode to preview screens
  const tempDemoRef = useRef(false)
  const [inTempDemo, setInTempDemo] = useState(false)
  const originRef = useRef<{ path: string; mode: 'live' | 'demo' }>({ path: '/home', mode: 'live' })

  const onAppScreen =
    pathname === '/home' ||
    pathname.startsWith('/aangan') ||
    pathname.startsWith('/universe') ||
    pathname.startsWith('/heirlooms') ||
    pathname.startsWith('/account')

  const resolveRoute = useCallback(
    (step: TourStep) => {
      if ((isDemo || tempDemoRef.current) && step.demoOnlyRoute) return step.demoOnlyRoute
      return step.route
    },
    [isDemo],
  )

  const goToStep = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(FULL_TOUR_STEPS.length - 1, nextIdx))
      const step = FULL_TOUR_STEPS[clamped]
      setStepIdx(clamped)
      setRect(null)
      const targetRoute = resolveRoute(step)
      navigate(targetRoute)
    },
    [navigate, resolveRoute],
  )

  const startTour = useCallback(
    (startIndex = 0) => {
      originRef.current = { path: pathname, mode }
      // For signed-out visitors exploring from Landing, temporarily preview real screens via Demo Universe
      if (!token && mode !== 'demo') {
        tempDemoRef.current = true
        setInTempDemo(true)
        setMode('demo')
      } else {
        tempDemoRef.current = false
        setInTempDemo(false)
      }
      setOpen(true)
      const step = FULL_TOUR_STEPS[startIndex]
      setStepIdx(startIndex)
      setRect(null)
      const targetRoute = !token && step.demoOnlyRoute ? step.demoOnlyRoute : resolveRoute(step)
      navigate(targetRoute)
    },
    [pathname, mode, token, setMode, navigate, resolveRoute],
  )

  // Auto-launch strictly ONCE on first signed-in visit to My World (never in Demo Universe!)
  useEffect(() => {
    if (!token || isDemo || !onAppScreen) return
    if (isTourDone()) return
    const timer = window.setTimeout(() => {
      originRef.current = { path: pathname, mode: 'live' }
      tempDemoRef.current = false
      setStepIdx(2) // Start inside Home when already signed in on first visit
      setRect(null)
      setOpen(true)
    }, 700)
    return () => window.clearTimeout(timer)
  }, [token, isDemo, onAppScreen, pathname])

  // Listen for manual Guide clicks from Landing, Account, or anywhere — repeatable unlimited times!
  useEffect(() => {
    const onReplay = () => {
      startTour(pathname === '/' ? 0 : 2)
    }
    window.addEventListener(TOUR_REPLAY_EVENT, onReplay)
    return () => window.removeEventListener(TOUR_REPLAY_EVENT, onReplay)
  }, [startTour, pathname])

  const measure = useCallback(() => {
    if (typeof window === 'undefined') return
    setVw(window.innerWidth)
    setVh(window.innerHeight)
    const step = FULL_TOUR_STEPS[stepIdx]
    const el = findVisibleTarget(step?.target)
    if (!el) {
      setRect(null)
      return
    }
    const r = el.getBoundingClientRect()
    // Cap huge full-page stage spotlights so the floating guide card always has clean space!
    const clampedH = Math.min(r.height, Math.round(window.innerHeight * 0.56))
    const pad = 8
    setRect({
      top: Math.max(8, r.top - pad),
      left: Math.max(8, r.left - pad),
      width: Math.min(window.innerWidth - 16, r.width + pad * 2),
      height: Math.min(window.innerHeight - 16, clampedH + pad * 2),
    })
  }, [stepIdx])

  // Re-measure smoothly as routes transition in and animations settle
  useEffect(() => {
    if (!open) return
    const t1 = window.setTimeout(() => {
      const el = findVisibleTarget(FULL_TOUR_STEPS[stepIdx]?.target)
      el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center', inline: 'nearest' })
      measure()
    }, 180)
    const t2 = window.setTimeout(measure, 480)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, stepIdx, pathname, measure, reduce])

  const finish = useCallback(
    (stayInDemo = false) => {
      markTourDone()
      setOpen(false)
      if (tempDemoRef.current && !stayInDemo) {
        setMode(originRef.current.mode)
        navigate(originRef.current.path === '/' ? '/?landing=1' : originRef.current.path)
      }
      tempDemoRef.current = false
      setInTempDemo(false)
    },
    [setMode, navigate],
  )

  // Keyboard shortcuts: Esc to skip, Right/Enter to advance, Left to go back
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(false)
      else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (stepIdx >= FULL_TOUR_STEPS.length - 1) finish(false)
        else goToStep(stepIdx + 1)
      } else if (e.key === 'ArrowLeft' && stepIdx > 0) {
        goToStep(stepIdx - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, stepIdx, finish, goToStep])

  if (!open) return null

  const step = FULL_TOUR_STEPS[stepIdx]
  const isLast = stepIdx === FULL_TOUR_STEPS.length - 1
  const progressPct = ((stepIdx + 1) / FULL_TOUR_STEPS.length) * 100
  const cardW = Math.min(380, vw - 24)
  const cardEstH = 250

  // Dock-style smart placement: anchors cleanly near the bottom-right on wide stages,
  // or directly above/below compact targets — NEVER covers the whole spotlighted feature!
  let cardStyle: React.CSSProperties = {
    bottom: '20px',
    right: vw >= 768 ? '24px' : undefined,
    left: vw < 768 ? '50%' : undefined,
    transform: vw < 768 ? 'translateX(-50%)' : undefined,
    width: `${cardW}px`,
  }

  if (rect && rect.height < vh * 0.42 && rect.width < vw * 0.65) {
    const centerX = rect.left + rect.width / 2
    const left = Math.max(12, Math.min(vw - cardW - 12, centerX - cardW / 2))
    const spaceBelow = vh - (rect.top + rect.height)
    const placeAbove = spaceBelow < cardEstH + 22 && rect.top > cardEstH + 22
    const top = placeAbove
      ? Math.max(12, rect.top - cardEstH - 16)
      : Math.min(vh - cardEstH - 12, rect.top + rect.height + 16)
    cardStyle = {
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      width: `${cardW}px`,
    }
  }

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Full website guided tour"
        className="pointer-events-none fixed inset-0 z-[70]"
      >
        {/* Subtle SVG Spotlight Mask (click outside to dismiss) */}
        <svg
          aria-hidden="true"
          className="pointer-events-auto fixed inset-0 h-full w-full"
          width={vw}
          height={vh}
          onClick={() => finish(false)}
        >
          <defs>
            <mask id="adhoori-tour-mask">
              <rect x="0" y="0" width={vw} height={vh} fill="white" />
              {rect && (
                <rect
                  x={rect.left}
                  y={rect.top}
                  width={rect.width}
                  height={rect.height}
                  rx="22"
                  ry="22"
                  fill="black"
                />
              )}
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width={vw}
            height={vh}
            fill="rgba(5, 6, 15, 0.68)"
            mask="url(#adhoori-tour-mask)"
          />
        </svg>

        {/* Glowing Marigold Brass Frame around spotlighted feature */}
        {rect && (
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            }}
            transition={reduce ? { duration: 0.1 } : { type: 'spring', stiffness: 320, damping: 30 }}
            className="pointer-events-none fixed rounded-[22px] border-2 border-[#F2A33A] shadow-[0_0_0_4px_rgba(242,163,58,0.2),0_0_30px_rgba(242,163,58,0.5)]"
          />
        )}

        {/* Warm Cream & Brass Cinema Guide Card */}
        <motion.div
          key={step.id}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          style={cardStyle}
          className="pointer-events-auto fixed z-10 overflow-hidden rounded-3xl border border-[#D8C5A0]/85 bg-[#F6EFE2] text-[#1B1612] shadow-[0_26px_72px_rgba(0,0,0,0.72)]"
        >
          {/* Thin animated top progress rail */}
          <div className="h-1 w-full bg-[#1B1612]/10">
            <motion.div
              className="h-full bg-gradient-to-r from-[#8E2F2A] via-[#F2A33A] to-[#E69329]"
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>

          <div className="p-5">
            <div className="flex items-start justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#8E2F2A]/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#8E2F2A]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#8E2F2A]" />
                {step.badge}
              </span>
              <button
                type="button"
                onClick={() => finish(false)}
                className="shrink-0 text-[11px] font-bold text-[#5A493A] underline decoration-[#5A493A]/35 underline-offset-2 hover:text-[#1B1612]"
              >
                Skip tour
              </button>
            </div>

            <h2 className="display mt-2.5 text-2xl leading-tight text-[#1B1612]">{step.title}</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#3E3228]">{step.body}</p>
            {step.tip && (
              <p className="mt-2.5 rounded-xl bg-[#E8DAC0]/70 px-3 py-1.5 text-[11.5px] font-semibold text-[#5A3F1A]">
                {step.tip}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1" aria-hidden="true">
                {FULL_TOUR_STEPS.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    tabIndex={-1}
                    aria-label={`Jump to step ${i + 1}`}
                    onClick={() => goToStep(i)}
                    className="h-1.5 rounded-full border-0 p-0 transition-all"
                    style={{
                      width: i === stepIdx ? '16px' : '5px',
                      backgroundColor: i === stepIdx ? '#8E2F2A' : 'rgba(27,22,18,0.22)',
                    }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {stepIdx > 0 && (
                  <button
                    type="button"
                    onClick={() => goToStep(stepIdx - 1)}
                    className="inline-flex h-9 items-center rounded-full border border-[#1B1612]/20 px-3 text-xs font-bold text-[#3E3228] hover:border-[#1B1612]/45"
                  >
                    Back
                  </button>
                )}
                {isLast && inTempDemo && (
                  <button
                    type="button"
                    onClick={() => finish(true)}
                    className="inline-flex h-9 items-center rounded-full border border-[#0D6B62]/40 bg-[#D7F5F0] px-3 text-xs font-bold text-[#064A44]"
                  >
                    Stay in Demo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (isLast) finish(false)
                    else goToStep(stepIdx + 1)
                  }}
                  className="inline-flex h-9 items-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-4 text-xs font-bold text-[#0E0F22] shadow transition-transform active:scale-95"
                >
                  {isLast ? 'Finish tour' : 'Next →'}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
