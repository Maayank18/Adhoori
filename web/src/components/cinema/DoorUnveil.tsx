import { motion, useReducedMotion } from 'motion/react'
import { useEffect } from 'react'

type Props = {
  open: boolean
  name: string
  circleColor?: string
  onDone: () => void
}

const SPARKS = [
  { x: -120, y: -90, delay: 0.1 },
  { x: 118, y: -76, delay: 0.14 },
  { x: -145, y: 24, delay: 0.16 },
  { x: 140, y: 42, delay: 0.12 },
  { x: -86, y: 110, delay: 0.18 },
  { x: 92, y: 112, delay: 0.15 },
  { x: 0, y: -135, delay: 0.08 },
]

/**
 * Dramatic haveli double-door portal unveiling overlay triggered when entering a person's room.
 */
export function DoorUnveil({ open, name, circleColor = '#F2A33A', onDone }: Props) {
  const reduce = useReducedMotion()

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(onDone, reduce ? 190 : 740)
    return () => window.clearTimeout(timer)
  }, [open, reduce, onDone])

  if (!open) return null

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#060712]/88 backdrop-blur-md"
    >
      {/* Expanding portal glow behind the parting doors */}
      <motion.div
        className="absolute h-64 w-64 rounded-full"
        style={{
          background: `radial-gradient(circle, ${circleColor}E0 0%, ${circleColor}44 42%, transparent 72%)`,
        }}
        initial={reduce ? { opacity: 0 } : { scale: 0.25, opacity: 0 }}
        animate={reduce ? { opacity: 1 } : { scale: 4.2, opacity: 1 }}
        transition={{ duration: reduce ? 0.18 : 0.7, ease: [0.22, 1, 0.36, 1] }}
      />

      {/* Light beam bursting vertically through the center seam */}
      {!reduce && (
        <motion.div
          className="absolute h-80 w-24 rounded-full blur-2xl"
          style={{ background: `linear-gradient(180deg, transparent, ${circleColor}, transparent)` }}
          initial={{ scaleX: 0.1, opacity: 0 }}
          animate={{ scaleX: 2.2, opacity: [0, 1, 0.55] }}
          transition={{ duration: 0.65, ease: 'easeOut' }}
        />
      )}

      {/* Drifting golden embers escaping the doorway */}
      {!reduce &&
        SPARKS.map((s, idx) => (
          <motion.span
            key={idx}
            aria-hidden="true"
            className="absolute h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: circleColor, boxShadow: `0 0 12px ${circleColor}` }}
            initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
            animate={{ x: s.x, y: s.y, scale: [0, 1.4, 0], opacity: [0, 1, 0] }}
            transition={{ duration: 0.58, delay: s.delay, ease: 'easeOut' }}
          />
        ))}

      {/* Ornate carved arch frame + brass double doors swinging open in 3D */}
      {!reduce && (
        <div className="relative h-[340px] w-[268px] [perspective:1000px]">
          {/* Outer brass arch surround */}
          <div
            className="pointer-events-none absolute -inset-2 rounded-t-[136px] rounded-b-2xl border opacity-75"
            style={{
              borderColor: `${circleColor}88`,
              boxShadow: `0 0 50px ${circleColor}33, inset 0 0 30px ${circleColor}22`,
            }}
          />

          {/* Left panel */}
          <motion.div
            className="absolute inset-y-0 left-0 w-1/2 origin-left overflow-hidden rounded-tl-[124px] rounded-bl-xl border-2 border-r border-[#F2A33A]/75 bg-gradient-to-br from-[#301E2B] via-[#1B1C3A] to-[#0E0F22] shadow-2xl"
            initial={{ rotateY: 0 }}
            animate={{ rotateY: -108 }}
            transition={{ duration: 0.66, ease: [0.65, 0, 0.25, 1] }}
          >
            <div className="absolute inset-3 rounded-tl-[100px] border border-[#F2A33A]/22" />
            <span className="absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-[#F8C268] shadow-[0_0_16px_#F2A33A]" />
          </motion.div>

          {/* Right panel */}
          <motion.div
            className="absolute inset-y-0 right-0 w-1/2 origin-right overflow-hidden rounded-tr-[124px] rounded-br-xl border-2 border-l border-[#F2A33A]/75 bg-gradient-to-bl from-[#301E2B] via-[#1B1C3A] to-[#0E0F22] shadow-2xl"
            initial={{ rotateY: 0 }}
            animate={{ rotateY: 108 }}
            transition={{ duration: 0.66, ease: [0.65, 0, 0.25, 1] }}
          >
            <div className="absolute inset-3 rounded-tr-[100px] border border-[#F2A33A]/22" />
            <span className="absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-[#F8C268] shadow-[0_0_16px_#F2A33A]" />
          </motion.div>
        </div>
      )}

      {/* Illuminated world name */}
      <motion.div
        className="absolute px-6 text-center"
        initial={{ opacity: 0, scale: 0.88, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.34, delay: reduce ? 0 : 0.14 }}
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.36em] text-[#F8C268]">
          Unveiling doorway
        </p>
        <p
          className="display mt-2 text-4xl text-[#F6EFE2] md:text-5xl"
          style={{ textShadow: `0 4px 28px ${circleColor}99` }}
        >
          {name}’s World
        </p>
      </motion.div>
    </div>
  )
}
