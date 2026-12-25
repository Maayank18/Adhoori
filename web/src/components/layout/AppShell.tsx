import { useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useSession } from '../../store/session'
import { AdhooriLogo } from '../cinema/AdhooriLogo'

type Props = {
  children: ReactNode
  unreadCount?: number
  fullBleed?: boolean
}

export function AppShell({ children, unreadCount = 0, fullBleed = false }: Props) {
  const { pathname } = useLocation()
  const setLastView = useSession((s) => s.setLastView)
  const isHome = pathname === '/home'
  const isAangan = pathname.startsWith('/aangan')
  const isUniverse = pathname.startsWith('/universe')
  const isAlerts = pathname.startsWith('/notifications')
  const isAccount = pathname.startsWith('/account')

  useEffect(() => {
    if (isHome) setLastView('home')
    else if (isAangan) setLastView('aangan')
  }, [isHome, isAangan, setLastView])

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
      <header className="sticky top-0 z-30 hidden border-b border-[#F6EFE2]/12 bg-[#0E0F22]/90 backdrop-blur-md md:block">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <Link to="/?landing=1" aria-label="Adhoori welcome page and guide" className="shrink-0">
            <AdhooriLogo size="sm" />
          </Link>

          {/* Primary Home ⇄ Aangan Toggle */}
          <nav
            aria-label="Workspace view"
            className="inline-flex items-center rounded-full border border-[#F6EFE2]/16 bg-[#1B1C3A]/85 p-1"
          >
            <Link
              to="/home"
              className="rounded-full px-5 py-1.5 text-sm font-semibold transition-colors"
              style={{
                backgroundColor: isHome ? '#F2A33A' : 'transparent',
                color: isHome ? '#0E0F22' : 'rgba(246,239,226,0.78)',
              }}
            >
              Home
            </Link>
            <Link
              to="/aangan"
              className="rounded-full px-5 py-1.5 text-sm font-semibold transition-colors"
              style={{
                backgroundColor: isAangan ? '#F2A33A' : 'transparent',
                color: isAangan ? '#0E0F22' : 'rgba(246,239,226,0.78)',
              }}
            >
              Aangan
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/universe"
              className="rounded-full border border-[#F6EFE2]/18 px-3.5 py-1.5 text-xs font-semibold text-[#F6EFE2]/85 hover:border-[#F2A33A]/55"
              style={{ color: isUniverse ? '#F2A33A' : undefined }}
            >
              Universe
            </Link>
            <Link
              to="/share-memory"
              className="rounded-full bg-[#F2A33A] px-4 py-1.5 text-xs font-bold text-[#0E0F22] shadow"
            >
              + Share
            </Link>
            <Link
              to="/notifications"
              aria-label="Notifications"
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/18 text-sm hover:border-[#F2A33A]/55"
              style={{ color: isAlerts ? '#F2A33A' : '#F6EFE2' }}
            >
              🔔
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#8E2F2A] px-1 text-[10px] font-bold text-[#F6EFE2]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>
            <Link
              to="/account"
              aria-label="Account and invites"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/18 text-sm hover:border-[#F2A33A]/55"
              style={{ color: isAccount ? '#F2A33A' : '#F6EFE2' }}
            >
              ⚙
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Bar (< 768px) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#F6EFE2]/12 bg-[#0E0F22]/92 px-3.5 backdrop-blur-md md:hidden">
        <Link to="/?landing=1" aria-label="Adhoori welcome page and guide" className="shrink-0">
          <AdhooriLogo size="sm" />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/notifications"
            aria-label="Notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/18 text-sm"
            style={{ color: isAlerts ? '#F2A33A' : '#F6EFE2' }}
          >
            🔔
            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#8E2F2A] px-1 text-[10px] font-bold text-[#F6EFE2]">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>
          <Link
            to="/account"
            aria-label="Account and invites"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/18 text-sm"
            style={{ color: isAccount ? '#F2A33A' : '#F6EFE2' }}
          >
            ⚙
          </Link>
        </div>
      </header>

      {/* Main content area */}
      <main className={fullBleed ? 'relative pb-24 md:pb-6' : 'mx-auto w-full max-w-6xl px-4 pb-28 pt-5 md:px-6 md:pb-12 md:pt-7'}>
        {children}
      </main>

      {/* Mobile Bottom Dock (< 768px) */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#F6EFE2]/12 bg-[#0E0F22]/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-1.5 backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-4 gap-1">
          {[
            { to: '/home', label: 'Home', icon: '⌂', active: isHome },
            { to: '/aangan', label: 'Aangan', icon: '✦', active: isAangan },
            { to: '/share-memory', label: 'Share', icon: '+', active: pathname === '/share-memory', accent: true },
            { to: '/universe', label: 'Universe', icon: '◉', active: isUniverse },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="flex flex-col items-center justify-center rounded-xl py-1.5 text-[11px] font-semibold"
              style={{
                color: item.accent ? '#0E0F22' : item.active ? '#F2A33A' : 'rgba(246,239,226,0.7)',
                backgroundColor: item.accent
                  ? '#F2A33A'
                  : item.active
                    ? 'rgba(242,163,58,0.14)'
                    : 'transparent',
              }}
            >
              <span aria-hidden="true" className="text-base leading-none font-bold">
                {item.icon}
              </span>
              <span className="mt-1">{item.label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  )
}
