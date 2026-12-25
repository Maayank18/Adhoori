import { motion, useReducedMotion } from 'motion/react'
import { useEffect } from 'react'

type Props = {
  open: boolean
  name: string
  circleColor?: string
  onDone: () => void
}

/**
 * Dramatic haveli-door portal unveiling overlay triggered when entering a person's room.
 */
export function DoorUnveil({ open, name, circleColor = '#F2A33A', onDone }: Props) {
  const reduce = useReducedMotion()

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(onDone, reduce ? 180 : 680)
    return () => window.clearTimeout(timer)
  }, [open, reduce, onDone])

  if (!open) return null

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#080915]/85 backdrop-blur-sm"
    >
      {/* Expanding golden portal glow behind the opening doors */}
      <motion.div
        className="absolute h-64 w-64 rounded-full"
        style={{
          background: `radial-gradient(circle, ${circleColor}CC 0%, ${circleColor}33 45%, transparent 72%)`,
        }}
        initial={reduce ? { opacity: 0 } : { scale: 0.35, opacity: 0 }}
        animate={reduce ? { opacity: 1 } : { scale: 3.4, opacity: 1 }}
        transition={{ duration: reduce ? 0.18 : 0.62, ease: [0.22, 1, 0.36, 1] }}
      />

      {/* Left & Right ornate brass-trimmed double doors swinging open */}
      {!reduce && (
        <div className="relative h-80 w-64 [perspective:900px]">
          <motion.div
            className="absolute inset-y-0 left-0 w-1/2 origin-left rounded-tl-[88px] border-2 border-r border-[#F2A33A]/75 bg-gradient-to-br from-[#2B1B24] via-[#1B1C3A] to-[#0E0F22] shadow-2xl"
            initial={{ rotateY: 0 }}
            animate={{ rotateY: -102 }}
            transition={{ duration: 0.62, ease: [0.65, 0, 0.25, 1] }}
          >
            <span className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-[#F2A33A] shadow-[0_0_14px_#F2A33A]" />
          </motion.div>
          <motion.div
            className="absolute inset-y-0 right-0 w-1/2 origin-right rounded-tr-[88px] border-2 border-l border-[#F2A33A]/75 bg-gradient-to-bl from-[#2B1B24] via-[#1B1C3A] to-[#0E0F22] shadow-2xl"
            initial={{ rotateY: 0 }}
            animate={{ rotateY: 102 }}
            transition={{ duration: 0.62, ease: [0.65, 0, 0.25, 1] }}
          >
            <span className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-[#F2A33A] shadow-[0_0_14px_#F2A33A]" />
          </motion.div>
        </div>
      )}

      {/* Illuminated world name */}
      <motion.div
        className="absolute text-center"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3, delay: reduce ? 0 : 0.14 }}
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.34em] text-[#F2A33A]">
          Opening door
        </p>
        <p className="display mt-2 text-4xl text-[#F6EFE2] drop-shadow-[0_4px_24px_rgba(242,163,58,0.65)]">
          {name}’s World
        </p>
      </motion.div>
    </div>
  )
}
