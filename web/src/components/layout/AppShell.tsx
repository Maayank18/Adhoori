import { motion, useReducedMotion } from 'motion/react'
import { useEffect, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useSession } from '../../store/session'
import { useUniverseMode } from '../../store/universeMode'
import { AdhooriLogo } from '../cinema/AdhooriLogo'

type Props = {
  children: ReactNode
  unreadCount?: number
  fullBleed?: boolean
}

function HomeIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5" />
    </svg>
  )
}

function AanganIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 21V10a6 6 0 0 1 12 0v11" />
      <path d="M12 4v17" />
      <path d="M4 21h16" />
      <circle cx="9.5" cy="13.5" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="13.5" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  )
}

function UniverseIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-24 12 12)" />
      <circle cx="18.5" cy="7" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

function HeirloomIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <path d="M8 13h8" />
      <path d="M8 17h5" />
    </svg>
  )
}

function PlusIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function BellIcon({ className = 'h-[18px] w-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  )
}

function SettingsIcon({ className = 'h-[18px] w-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  )
}

export function AppShell({ children, unreadCount = 0, fullBleed = false }: Props) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const setLastView = useSession((s) => s.setLastView)
  const token = useSession((s) => s.token)
  const mode = useUniverseMode((s) => s.mode)
  const startWarp = useUniverseMode((s) => s.startWarp)
  const isDemo = mode === 'demo'

  const toggleUniverseMode = () => {
    const target = isDemo ? 'live' : 'demo'
    startWarp(target, () => {
      if (target === 'live' && !token) {
        navigate('/?landing=1')
      } else if (pathname.startsWith('/memory/') || pathname.startsWith('/aangan/')) {
        navigate('/aangan')
      }
    })
  }
  const isHome = pathname === '/home'
  const isAangan = pathname.startsWith('/aangan')
  const isUniverse = pathname.startsWith('/universe')
  const isHeirlooms = pathname.startsWith('/heirlooms')
  const isShare = pathname.startsWith('/share-memory')
  const isAlerts = pathname.startsWith('/notifications')
  const isAccount = pathname.startsWith('/account')

  useEffect(() => {
    if (isHome) setLastView('home')
    else if (isAangan) setLastView('aangan')
  }, [isHome, isAangan, setLastView])

  const primaryTabs = [
    {
      to: '/home',
      label: 'Home',
      hint: 'Your inbox, questions & stories waiting for a call',
      active: isHome,
      Icon: HomeIcon,
    },
    {
      to: '/aangan',
      label: 'Aangan',
      hint: 'Your family & friends circle of glowing doors',
      active: isAangan,
      Icon: AanganIcon,
    },
    {
      to: '/universe',
      label: 'Universe',
      hint: 'Swipe through speaking photos and voices',
      active: isUniverse,
      Icon: UniverseIcon,
    },
    {
      to: '/heirlooms',
      label: 'Heirlooms',
      hint: 'Scan old letters, wedding cards & album notes (Document AI)',
      active: isHeirlooms,
      Icon: HeirloomIcon,
    },
  ]

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-gradient-to-b from-[#1B1C3A] to-[#0E0F22] text-[#F6EFE2]">
      {/* Subtle film grain overlay (non-blocking) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 h-full w-full opacity-[0.04]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <filter id="adhoori-shell-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#adhoori-shell-grain)" />
      </svg>

      {/* Desktop / Tablet Top Bar (>= 768px) */}
      <header className="sticky top-0 z-30 hidden bg-[#0D0E20]/88 backdrop-blur-xl md:block">
        <div className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-5 lg:px-7">
          {/* Left: Brand Logo -> opens Welcome guide & sample */}
          <Link
            to="/?landing=1"
            aria-label="Adhoori welcome page and guide"
            title="View welcome page, trailer & guide"
            className="group inline-flex w-fit shrink-0 items-center gap-2.5 rounded-xl pr-2 transition-opacity hover:opacity-95"
          >
            <AdhooriLogo size="sm" />
            <span className="hidden rounded-full border border-[#F6EFE2]/12 bg-[#1B1C3A]/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F6EFE2]/55 transition-colors group-hover:border-[#F2A33A]/40 group-hover:text-[#F2A33A] xl:inline-flex">
              Guide
            </span>
          </Link>

          {/* Center: Unified Primary Navigation (Home · Aangan · Universe) */}
          <nav
            aria-label="Primary navigation"
            className="inline-flex h-10 items-center gap-0.5 rounded-full border border-[#F6EFE2]/14 bg-[#161730]/92 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_24px_rgba(0,0,0,0.3)]"
          >
            {primaryTabs.map(({ to, label, hint, active, Icon }) => (
              <Link
                key={to}
                to={to}
                title={hint}
                aria-current={active ? 'page' : undefined}
                className="relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] font-semibold leading-none transition-colors lg:px-3.5"
                style={{
                  color: active ? '#0E0F22' : 'rgba(246,239,226,0.78)',
                }}
              >
                {active && (
                  <motion.span
                    layoutId={reduce ? undefined : 'adhoori-nav-pill'}
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] shadow-[0_2px_14px_rgba(242,163,58,0.42)]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                <span className="relative z-10">{label}</span>
              </Link>
            ))}
          </nav>

          {/* Right: World Switch Toggle (My World ⇄ Demo) + Create + Notifications + Account */}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={toggleUniverseMode}
              title={isDemo ? 'Switch back to your private live Aangan' : 'Explore pre-seeded Garg Parivaar Demo Universe'}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12px] font-bold leading-none transition-all"
              style={{
                borderColor: isDemo ? 'rgba(111,212,197,0.65)' : 'rgba(246,239,226,0.18)',
                backgroundColor: isDemo ? 'rgba(111,212,197,0.16)' : 'rgba(27,28,58,0.65)',
                color: isDemo ? '#8DE6D8' : 'rgba(246,239,226,0.86)',
                boxShadow: isDemo ? '0 0 18px rgba(111,212,197,0.22)' : 'none',
              }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: isDemo ? '#6FD4C5' : '#F2A33A',
                  boxShadow: isDemo ? '0 0 8px #6FD4C5' : '0 0 8px #F2A33A',
                }}
              />
              <span>{isDemo ? 'Demo' : 'My World'}</span>
              <span className="hidden text-[#F6EFE2]/45 xl:inline">⇄</span>
            </button>

            <Link
              to="/share-memory"
              title="Upload a photo and record a speaking memory"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-bold leading-none transition-all lg:px-3.5"
              style={{
                borderColor: isShare ? '#F9BE62' : 'rgba(242,163,58,0.55)',
                background: isShare
                  ? 'linear-gradient(180deg, #F9BE62 0%, #E69329 100%)'
                  : 'rgba(242,163,58,0.14)',
                color: isShare ? '#0E0F22' : '#F8C268',
                boxShadow: isShare ? '0 4px 16px rgba(242,163,58,0.38)' : 'none',
              }}
            >
              <PlusIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden lg:inline">New memory</span>
              <span className="lg:hidden">Add</span>
            </Link>

            <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-[#F6EFE2]/12" />

            <Link
              to="/notifications"
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              title="Notifications"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors"
              style={{
                borderColor: isAlerts ? 'rgba(242,163,58,0.65)' : 'rgba(246,239,226,0.14)',
                backgroundColor: isAlerts ? 'rgba(242,163,58,0.16)' : 'rgba(27,28,58,0.55)',
                color: isAlerts ? '#F8C268' : 'rgba(246,239,226,0.82)',
              }}
            >
              <BellIcon />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C84A3A] px-1 text-[10px] font-bold leading-none text-[#F6EFE2] ring-2 ring-[#0D0E20]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>

            <Link
              to="/account"
              aria-label="Account, invites and linked devices"
              title="Account, invites & devices"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors"
              style={{
                borderColor: isAccount ? 'rgba(242,163,58,0.65)' : 'rgba(246,239,226,0.14)',
                backgroundColor: isAccount ? 'rgba(242,163,58,0.16)' : 'rgba(27,28,58,0.55)',
                color: isAccount ? '#F8C268' : 'rgba(246,239,226,0.82)',
              }}
            >
              <SettingsIcon />
            </Link>
          </div>
        </div>
        {/* Subtle cinema brass bottom hairline */}
        <div
          aria-hidden="true"
          className="h-px w-full bg-gradient-to-r from-transparent via-[#F2A33A]/35 to-transparent"
        />
      </header>

      {/* Mobile Compact Top Bar (< 768px) */}
      <header className="sticky top-0 z-30 bg-[#0D0E20]/92 backdrop-blur-xl md:hidden">
        <div className="flex h-14 items-center justify-between px-3.5">
          <Link to="/?landing=1" aria-label="Adhoori welcome page and guide" className="shrink-0">
            <AdhooriLogo size="sm" />
          </Link>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleUniverseMode}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-bold"
              style={{
                borderColor: isDemo ? 'rgba(111,212,197,0.6)' : 'rgba(246,239,226,0.18)',
                backgroundColor: isDemo ? 'rgba(111,212,197,0.16)' : 'rgba(27,28,58,0.65)',
                color: isDemo ? '#8DE6D8' : 'rgba(246,239,226,0.88)',
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: isDemo ? '#6FD4C5' : '#F2A33A' }}
              />
              {isDemo ? 'Demo' : 'Live'}
            </button>
            <Link
              to="/notifications"
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              className="relative flex h-9 w-9 items-center justify-center rounded-full border transition-colors"
              style={{
                borderColor: isAlerts ? 'rgba(242,163,58,0.65)' : 'rgba(246,239,226,0.15)',
                backgroundColor: isAlerts ? 'rgba(242,163,58,0.16)' : 'rgba(27,28,58,0.55)',
                color: isAlerts ? '#F8C268' : 'rgba(246,239,226,0.86)',
              }}
            >
              <BellIcon />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C84A3A] px-1 text-[10px] font-bold leading-none text-[#F6EFE2] ring-2 ring-[#0D0E20]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>
            <Link
              to="/account"
              aria-label="Account and invites"
              className="flex h-9 w-9 items-center justify-center rounded-full border transition-colors"
              style={{
                borderColor: isAccount ? 'rgba(242,163,58,0.65)' : 'rgba(246,239,226,0.15)',
                backgroundColor: isAccount ? 'rgba(242,163,58,0.16)' : 'rgba(27,28,58,0.55)',
                color: isAccount ? '#F8C268' : 'rgba(246,239,226,0.86)',
              }}
            >
              <SettingsIcon />
            </Link>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="h-px w-full bg-gradient-to-r from-transparent via-[#F2A33A]/30 to-transparent"
        />
      </header>

      {/* Subtle persistent Demo Universe ribbon when exploring Garg Parivaar */}
      {isDemo && (
        <div className="border-b border-[#6FD4C5]/25 bg-[#0D2326]/90 px-4 py-1.5 text-center text-[11px] font-semibold text-[#A7EFE4]">
          <span>Exploring </span>
          <strong className="text-[#F6EFE2]">Demo Universe · Garg Parivaar</strong>
          <span className="hidden sm:inline"> — pre-seeded photos, real Sarvam voices &amp; wedding card. </span>
          <button
            type="button"
            onClick={toggleUniverseMode}
            className="ml-2 underline decoration-[#6FD4C5]/70 underline-offset-2 hover:text-[#F6EFE2]"
          >
            Switch to My Universe
          </button>
        </div>
      )}

      {/* Main content area */}
      <main className={fullBleed ? 'relative pb-24 md:pb-6' : 'mx-auto w-full max-w-6xl px-4 pb-28 pt-5 md:px-6 md:pb-12 md:pt-7'}>
        {children}
      </main>

      {/* Mobile Bottom Dock (< 768px) */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#F6EFE2]/12 bg-[#0D0E20]/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-1.5 backdrop-blur-xl md:hidden"
      >
        <div className="grid grid-cols-5 gap-1">
          {[
            { to: '/home', label: 'Home', active: isHome, Icon: HomeIcon, accent: false },
            { to: '/aangan', label: 'Aangan', active: isAangan, Icon: AanganIcon, accent: false },
            { to: '/universe', label: 'Universe', active: isUniverse, Icon: UniverseIcon, accent: false },
            { to: '/heirlooms', label: 'Letters', active: isHeirlooms, Icon: HeirloomIcon, accent: false },
            { to: '/share-memory', label: 'New', active: isShare, Icon: PlusIcon, accent: true },
          ].map(({ to, label, active, Icon, accent }) => (
            <Link
              key={to}
              to={to}
              aria-current={active ? 'page' : undefined}
              className="flex flex-col items-center justify-center rounded-2xl py-2 text-[11px] font-semibold leading-none transition-colors"
              style={{
                color: accent ? '#0E0F22' : active ? '#F8C268' : 'rgba(246,239,226,0.72)',
                background: accent
                  ? 'linear-gradient(180deg, #F9BE62 0%, #E69329 100%)'
                  : active
                    ? 'rgba(242,163,58,0.14)'
                    : 'transparent',
              }}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span className="mt-1">{label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  )
}
