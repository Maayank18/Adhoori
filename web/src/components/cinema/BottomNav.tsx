import { Link, useLocation } from 'react-router-dom'

const TABS = [
  { to: '/', label: 'Home', icon: '⌂' },
  { to: '/aangan', label: 'Aangan', icon: '✦' },
  { to: '/sample', label: 'Sample', icon: '▶' },
]

export function BottomNav() {
  const { pathname } = useLocation()

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[480px] border-t border-[#F6EFE2]/12 bg-[#0E0F22]/92 px-3 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur-md"
    >
      <div className="grid grid-cols-3 gap-1">
        {TABS.map((tab) => {
          const active = pathname === tab.to
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className="flex flex-col items-center justify-center rounded-xl py-1.5 text-[11px] font-semibold transition-colors"
              style={{
                color: active ? '#F2A33A' : 'rgba(246, 239, 226, 0.65)',
                backgroundColor: active ? 'rgba(242, 163, 58, 0.12)' : 'transparent',
              }}
            >
              <span aria-hidden="true" className="text-base leading-none">
                {tab.icon}
              </span>
              <span className="mt-1">{tab.label}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
