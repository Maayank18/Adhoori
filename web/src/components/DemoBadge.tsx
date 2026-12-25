import { useEffect, useState } from 'react'
import { api } from '../api/client'

type Health = {
  mock_ai?: boolean
  mock_calls?: boolean
  demo_mode?: boolean
}

export function DemoBadge() {
  const [demo, setDemo] = useState(false)

  useEffect(() => {
    let active = true
    api<Health>('/health')
      .then((health) => {
        if (!active) return
        setDemo(Boolean(health.demo_mode || health.mock_ai || health.mock_calls))
      })
      .catch(() => {
        /* ignore badge check errors */
      })
    return () => {
      active = false
    }
  }, [])

  if (!demo) return null

  return (
    <div
      role="status"
      className="pointer-events-none fixed left-1/2 top-1 z-50 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#F2A33A]/50 bg-[#0E0F22]/95 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#F2A33A] shadow backdrop-blur"
    >
      Demo mode
    </div>
  )
}
