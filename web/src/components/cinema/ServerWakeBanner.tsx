import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { SERVER_STATUS_EVENT, type ServerStatusDetail } from '../../api/client'

/**
 * Non-intrusive floating pill shown ONLY when a request takes longer than ~3.8s
 * (e.g. Render free-tier cold start or a large media upload) or is auto-retrying.
 */
export function ServerWakeBanner() {
  const [status, setStatus] = useState<ServerStatusDetail>({ state: 'idle' })

  useEffect(() => {
    const onStatus = (e: Event) => {
      const custom = e as CustomEvent<ServerStatusDetail>
      if (custom.detail) setStatus(custom.detail)
    }
    window.addEventListener(SERVER_STATUS_EVENT, onStatus)
    return () => window.removeEventListener(SERVER_STATUS_EVENT, onStatus)
  }, [])

  return (
    <AnimatePresence>
      {status.state !== 'idle' && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4"
        >
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#F2A33A]/50 bg-[#0E0F22]/94 px-4 py-2 text-xs font-semibold text-[#F6EFE2] shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md">
            <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-[#F2A33A]/30 border-t-[#F9BE62]" />
            <span>{status.message || 'Connecting to Adhoori server…'}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
