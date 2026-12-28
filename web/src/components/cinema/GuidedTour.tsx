import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSession } from '../../store/session'
import { useUniverseMode } from '../../store/universeMode'

export const TOUR_STORAGE_KEY = 'adhoori-tour-done-v1'
export const TOUR_REPLAY_EVENT = 'adhoori:replay-tour'

type TourStep = {
  id: string
  target?: string
  badge: string
  title: string
  body: string
  tip?: string
}

const LANDING_STEPS: TourStep[] = [
  {
    id: 'l-welcome',
    badge: 'Adhoori Guide',
    title: 'Every family photo holds half a story',
    body: 'Ask about a photo, hear the memory in their language, and pause at मध्यांतर (Interval) until a 60-second real call unlocks the ending.',
    tip: 'Click Guide anytime to replay this quick tour.',
  },
  {
    id: 'l-toggle',
    target: '[data-tour="landing-toggle"]',
    badge: 'Step 1 of 3 · Choose World',
    title: 'My World or Demo Universe',
    body: 'Explore the pre-seeded 16-member Garg Parivaar Demo Universe with zero login, or stay in My World for your private family space.',
  },
  {
    id: 'l-trailer',
    target: '[data-tour="landing-trailer"]',
    badge: 'Step 2 of 3 · Hear It Live',
    title: 'Play the living trailer',
    body: 'Tap Play to watch Nani’s photo bloom into color and pause mid-story — feel the Adhoori interval right from the landing page.',
  },
  {
    id: 'l-start',
    target: '[data-tour="landing-start"]',
    badge: 'Step 3 of 3 · Get Started',
    title: 'Start or enter your family’s film',
    body: 'Create your private Aangan in seconds, or tap Join Aangan with a family code to enter as yourself.',
  },
]

const APP_STEPS: TourStep[] = [
  {
    id: 'welcome',
    badge: 'Welcome to My World',
    title: 'Your private family cinema',
    body: 'A quick 30-second guide so you know where everything lives. You can skip anytime — this only appears on your first visit.',
    tip: 'Powered by 7 Sarvam AI products across 10 Indian languages.',
  },
  {
    id: 'aangan',
    target: '[data-tour="nav-aangan"]',
    badge: 'Step 1 of 5 · Living Courtyard',
    title: 'Explore your Aangan Multiverse',
    body: 'Every family member and friend appears as a glowing portal around you. Drag portals freely, or tap any door to unveil their speaking photo in 35mm cinema.',
  },
  {
    id: 'new',
    target: '[data-tour="nav-new"]',
    badge: 'Step 2 of 5 · Speaking Photos',
    title: 'Share a photo that speaks',
    body: 'Upload a photograph and record your voice. Choose Open Memory (plays fully) or Adhoori (pauses at मध्यांतर until a 60-second call unlocks the ending).',
  },
  {
    id: 'universe',
    target: '[data-tour="nav-universe"]',
    badge: 'Step 3 of 5 · Swipe & Reply',
    title: 'Travel through voices in Universe',
    body: 'Swipe left/right between one person’s memories and up/down between loved ones. Switch languages on demand and reply with voice notes or Polaroids.',
  },
  {
    id: 'heirlooms',
    target: '[data-tour="nav-heirlooms"]',
    badge: 'Step 4 of 5 · Document AI',
    title: 'Preserve old letters & wedding cards',
    body: 'Scan handwritten letters, invitations, or postcards with Sarvam Vision. Extract the text, tag the mood with Prism, translate it, or listen aloud.',
  },
  {
    id: 'account',
    target: '[data-tour="account"]',
    badge: 'Step 5 of 5 · Invite Family',
    title: 'Grow your circle with one code',
    body: 'Open Settings anytime to copy your unique Aangan join code, create private invite links, pair a second device, or replay this guide.',
    tip: 'Tip: You can also explore the pre-seeded Demo Universe from the Landing page.',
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
  try {
    localStorage.removeItem(TOUR_STORAGE_KEY)
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(TOUR_REPLAY_EVENT))
}

export function GuidedTour() {
  const token = useSession((s) => s.token)
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const [open, setOpen] = useState(false)
  const [stepIdx, setStepIdx] = useState(0)
  const [tourKind, setTourKind] = useState<'app' | 'landing'>('app')
  const [rect, setRect] = useState<Rect | null>(null)
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280))
  const [vh, setVh] = useState(() => (typeof window !== 'undefined' ? window.innerHeight : 720))

  const activeSteps = tourKind === 'landing' ? LANDING_STEPS : APP_STEPS

  // Eligible screens where persistent nav anchors live
  const onAppScreen =
    pathname === '/home' ||
    pathname.startsWith('/aangan') ||
    pathname.startsWith('/universe') ||
    pathname.startsWith('/heirlooms') ||
    pathname.startsWith('/account')

  // Auto-launch strictly ONCE on first signed-in visit to My World (never in Demo Universe!)
  useEffect(() => {
    if (!token || isDemo || !onAppScreen) return
    if (isTourDone()) return
    const timer = window.setTimeout(() => {
      setTourKind('app')
      setStepIdx(0)
      setOpen(true)
    }, 650)
    return () => window.clearTimeout(timer)
  }, [token, isDemo, onAppScreen])

  // Close immediately if user switches into Demo Universe during the app tour
  useEffect(() => {
    if (isDemo && open && tourKind === 'app') setOpen(false)
  }, [isDemo, open, tourKind])

  // Listen for manual Guide replay trigger — works unlimited times on Landing OR inside My World!
  useEffect(() => {
    const onReplay = () => {
      if (pathname === '/') {
        setTourKind('landing')
        setStepIdx(0)
        setOpen(true)
        return
      }
      if (isDemo) return
      if (pathname !== '/home') navigate('/home')
      window.setTimeout(() => {
        setTourKind('app')
        setStepIdx(0)
        setOpen(true)
      }, 220)
    }
    window.addEventListener(TOUR_REPLAY_EVENT, onReplay)
    return () => window.removeEventListener(TOUR_REPLAY_EVENT, onReplay)
  }, [isDemo, pathname, navigate])

  const measure = useCallback(() => {
    if (typeof window === 'undefined') return
    setVw(window.innerWidth)
    setVh(window.innerHeight)
    const step = activeSteps[stepIdx]
    const el = findVisibleTarget(step?.target)
    if (!el) {
      setRect(null)
      return
    }
    const r = el.getBoundingClientRect()
    const pad = 8
    setRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    })
  }, [stepIdx, activeSteps])

  useEffect(() => {
    if (!open) return
    const el = findVisibleTarget(activeSteps[stepIdx]?.target)
    el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center', inline: 'nearest' })
    const t = window.setTimeout(measure, 120)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, stepIdx, measure, reduce, activeSteps])

  const finish = useCallback(() => {
    if (tourKind === 'app') markTourDone()
    setOpen(false)
  }, [tourKind])

  // Keyboard shortcuts: Esc to skip, Right/Enter to advance, Left to go back
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
      else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (stepIdx >= activeSteps.length - 1) finish()
        else setStepIdx((i) => i + 1)
      } else if (e.key === 'ArrowLeft' && stepIdx > 0) {
        setStepIdx((i) => i - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, stepIdx, finish, activeSteps.length])

  if (!open) return null

  const step = activeSteps[stepIdx]
  const isLast = stepIdx === activeSteps.length - 1
  const cardW = Math.min(352, vw - 24)
  const cardEstH = 216

  // Smart positioning that never clips off-screen on 360px phones or wide laptops
  let cardStyle: React.CSSProperties = {
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: `${cardW}px`,
  }

  if (rect) {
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
        aria-label="First-visit guide"
        className="fixed inset-0 z-[70]"
      >
        {/* SVG Spotlight Overlay with smooth cutout around the live DOM anchor */}
        <svg
          aria-hidden="true"
          className="fixed inset-0 h-full w-full"
          width={vw}
          height={vh}
          onClick={finish}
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
                  rx="20"
                  ry="20"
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
            fill="rgba(5, 6, 15, 0.78)"
            mask="url(#adhoori-tour-mask)"
          />
        </svg>

        {/* Glowing Marigold Brass Frame around spotlighted UI element */}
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
            transition={reduce ? { duration: 0.1 } : { type: 'spring', stiffness: 360, damping: 32 }}
            className="pointer-events-none fixed rounded-[20px] border-2 border-[#F2A33A] shadow-[0_0_0_4px_rgba(242,163,58,0.22),0_0_32px_rgba(242,163,58,0.55)]"
          />
        )}

        {/* Warm Cream & Gold Cinema Guide Card */}
        <motion.div
          key={step.id}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          style={cardStyle}
          className="fixed z-10 rounded-3xl border border-[#D8C5A0]/80 bg-[#F6EFE2] p-5 text-[#1B1612] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#8E2F2A]/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#8E2F2A]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#8E2F2A]" />
              {step.badge}
            </span>
            <button
              type="button"
              onClick={finish}
              className="shrink-0 text-[11px] font-bold text-[#5A493A] underline decoration-[#5A493A]/35 underline-offset-2 hover:text-[#1B1612]"
            >
              Skip
            </button>
          </div>

          <h2 className="display mt-2.5 text-2xl leading-tight text-[#1B1612]">{step.title}</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#3E3228]">{step.body}</p>
          {step.tip && (
            <p className="mt-2.5 rounded-xl bg-[#E8DAC0]/65 px-3 py-1.5 text-[11.5px] font-semibold text-[#5A3F1A]">
              {step.tip}
            </p>
          )}

          <div className="mt-4 flex items-center justify-between gap-2">
            {/* Step progress dots */}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {activeSteps.map((s, i) => (
                <span
                  key={s.id}
                  className="h-1.5 rounded-full transition-all"
                  style={{
                    width: i === stepIdx ? '18px' : '6px',
                    backgroundColor: i === stepIdx ? '#8E2F2A' : 'rgba(27,22,18,0.2)',
                  }}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {stepIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => i - 1)}
                  className="inline-flex h-9 items-center rounded-full border border-[#1B1612]/20 px-3.5 text-xs font-bold text-[#3E3228] hover:border-[#1B1612]/45"
                >
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isLast) finish()
                  else setStepIdx((i) => i + 1)
                }}
                className="inline-flex h-9 items-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-4 text-xs font-bold text-[#0E0F22] shadow transition-transform active:scale-95"
              >
                {isLast ? 'Start exploring' : 'Next →'}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
