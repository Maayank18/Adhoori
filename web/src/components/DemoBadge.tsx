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
      className="fixed right-3 top-3 z-50 rounded-full border border-[#F2A33A]/50 bg-[#0E0F22]/90 px-3 py-1 text-xs font-semibold tracking-wide text-[#F2A33A] backdrop-blur"
    >
      Demo mode
    </div>
  )
}
