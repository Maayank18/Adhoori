import { motion, useReducedMotion } from 'motion/react'
import { useEffect } from 'react'

type Props = {
  open: boolean
  onDone?: () => void
  visible?: boolean
  fullWidth?: boolean
}

export function Curtains({ open, onDone, visible = true, fullWidth = false }: Props) {
  const reduce = useReducedMotion()
  const widthClass = fullWidth ? '' : 'mx-auto max-w-[480px]'

  useEffect(() => {
    if (!visible || !onDone) return
    const timer = window.setTimeout(onDone, reduce ? 220 : 920)
    return () => window.clearTimeout(timer)
  }, [open, visible, reduce, onDone])

  if (!visible) return null

  if (reduce) {
    return (
      <motion.div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-30 bg-[#8E2F2A] ${widthClass}`}
        initial={{ opacity: open ? 0.92 : 0 }}
        animate={{ opacity: open ? 0 : 0.92 }}
        transition={{ duration: 0.2 }}
      />
    )
  }

  return (
    <div aria-hidden="true" className={`pointer-events-none fixed inset-0 z-30 flex overflow-hidden ${widthClass}`}>
      <motion.svg
        viewBox="0 0 240 800"
        preserveAspectRatio="none"
        className="h-full w-1/2"
        initial={{ x: open ? '0%' : '-100%' }}
        animate={{ x: open ? '-100%' : '0%' }}
        transition={{ duration: 0.9, ease: [0.7, 0, 0.3, 1] }}
      >
        <defs>
          <linearGradient id="curtain-l" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#5C1B18" />
            <stop offset="35%" stopColor="#8E2F2A" />
            <stop offset="65%" stopColor="#6D221E" />
            <stop offset="100%" stopColor="#9A3630" />
          </linearGradient>
        </defs>
        <rect width="240" height="800" fill="url(#curtain-l)" />
        <line x1="236" y1="0" x2="236" y2="800" stroke="#F2A33A" strokeWidth="4" strokeOpacity="0.65" />
      </motion.svg>
      <motion.svg
        viewBox="0 0 240 800"
        preserveAspectRatio="none"
        className="h-full w-1/2"
        initial={{ x: open ? '0%' : '100%' }}
        animate={{ x: open ? '100%' : '0%' }}
        transition={{ duration: 0.9, ease: [0.7, 0, 0.3, 1] }}
      >
        <defs>
          <linearGradient id="curtain-r" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#9A3630" />
            <stop offset="35%" stopColor="#6D221E" />
            <stop offset="65%" stopColor="#8E2F2A" />
            <stop offset="100%" stopColor="#5C1B18" />
          </linearGradient>
        </defs>
        <rect width="240" height="800" fill="url(#curtain-r)" />
        <line x1="4" y1="0" x2="4" y2="800" stroke="#F2A33A" strokeWidth="4" strokeOpacity="0.65" />
      </motion.svg>
    </div>
  )
}
