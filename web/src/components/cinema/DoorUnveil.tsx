import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

type Props = {
  open: boolean
  name: string
  circleColor?: string
  onDone: () => void
}

const SPARKS = [
  { x: -150, y: -96, delay: 0.24 },
  { x: 146, y: -88, delay: 0.26 },
  { x: -175, y: 20, delay: 0.28 },
  { x: 170, y: 34, delay: 0.25 },
  { x: -110, y: 120, delay: 0.3 },
  { x: 118, y: 118, delay: 0.27 },
  { x: 0, y: -152, delay: 0.22 },
  { x: 0, y: 150, delay: 0.31 },
]

/**
 * Cinema-grade 3-beat doorway sequence:
 * 1. Screen shrinks into a monochrome 35mm cinema aperture (film mode).
 * 2. Ornate brass haveli double doors swing open in 3D, flooding living color.
 * 3. Projector title card illuminates before diving into the person's world.
 */
export function DoorUnveil({ open, name, circleColor = '#F2A33A', onDone }: Props) {
  const reduce = useReducedMotion()
  const [phase, setPhase] = useState<'bw' | 'open'>('bw')

  useEffect(() => {
    if (!open) {
      setPhase('bw')
      return
    }
    if (reduce) {
      const fast = window.setTimeout(onDone, 220)
      return () => window.clearTimeout(fast)
    }
    const tOpen = window.setTimeout(() => setPhase('open'), 320)
    const tDone = window.setTimeout(onDone, 1180)
    return () => {
      window.clearTimeout(tOpen)
      window.clearTimeout(tDone)
    }
  }, [open, reduce, onDone])

  if (!open) return null

  if (reduce) {
    return (
      <motion.div
        aria-live="polite"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060712]/92 px-6 text-center backdrop-blur-md"
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.34em] text-[#F6B95E]">Opening door</p>
        <p className="display mt-2 text-4xl text-[#F6EFE2]">{name}’s World</p>
      </motion.div>
    )
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black"
    >
      {/* Subtle monochrome film grain backdrop */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-[0.09]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <filter id="door-bw-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#door-bw-grain)" />
      </svg>

      {/* Step 1: Shrinking Black-and-White 35mm Cinema Viewport */}
      <motion.div
        className="relative z-10 flex h-full w-full flex-col items-center justify-center overflow-hidden border border-white/20 bg-[#111216] shadow-[0_0_120px_rgba(0,0,0,0.95)]"
        initial={{ scale: 1.04, borderRadius: 0, filter: 'grayscale(0)' }}
        animate={{
          scale: phase === 'bw' ? 0.72 : 0.88,
          borderRadius: phase === 'bw' ? 28 : 36,
          filter: phase === 'bw' ? 'grayscale(1) contrast(1.16) brightness(0.92)' : 'grayscale(0) contrast(1.06) brightness(1)',
        }}
        transition={{ duration: phase === 'bw' ? 0.32 : 0.62, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Top & Bottom 35mm Film Sprocket Matte Bars */}
        <div className="absolute inset-x-0 top-0 z-30 flex h-11 items-center justify-between border-b border-white/15 bg-black/90 px-6">
          <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/65">
            35mm Film Mode · {phase === 'bw' ? 'Archive B&W' : 'Living Color'}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/50">
            Reel 01 · Frame 24
          </span>
        </div>
        <div className="film-sprockets absolute inset-x-0 top-11 z-30 opacity-50" />

        <div className="film-sprockets absolute inset-x-0 bottom-11 z-30 opacity-50" />
        <div className="absolute inset-x-0 bottom-0 z-30 flex h-11 items-center justify-between border-t border-white/15 bg-black/90 px-6">
          <span className="text-[10px] uppercase tracking-[0.24em] text-white/50">Adhoori Cinema</span>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-[#F6B95E]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F6B95E]" />
            {phase === 'bw' ? 'Focusing…' : 'Unveiling'}
          </span>
        </div>

        {/* Center glowing portal flooding warm living color as doors swing open */}
        <motion.div
          className="absolute h-64 w-64 rounded-full"
          style={{
            background: `radial-gradient(circle, ${circleColor}EE 0%, ${circleColor}55 38%, transparent 72%)`,
          }}
          initial={{ scale: 0.2, opacity: 0 }}
          animate={{ scale: phase === 'open' ? 5.2 : 0.65, opacity: phase === 'open' ? 0.95 : 0.2 }}
          transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
        />

        {/* Vertical seam flare */}
        <motion.div
          className="absolute h-96 w-28 rounded-full blur-2xl"
          style={{ background: `linear-gradient(180deg, transparent, ${circleColor}, transparent)` }}
          initial={{ scaleX: 0.08, opacity: 0 }}
          animate={{ scaleX: phase === 'open' ? 2.8 : 0.2, opacity: phase === 'open' ? 0.95 : 0.25 }}
          transition={{ duration: 0.62, ease: 'easeOut' }}
        />

        {/* Golden embers flying outward */}
        {phase === 'open' &&
          SPARKS.map((s, idx) => (
            <motion.span
              key={idx}
              aria-hidden="true"
              className="absolute h-2 w-2 rounded-full"
              style={{ backgroundColor: circleColor, boxShadow: `0 0 14px ${circleColor}` }}
              initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
              animate={{ x: s.x, y: s.y, scale: [0, 1.5, 0], opacity: [0, 1, 0] }}
              transition={{ duration: 0.65, delay: s.delay - 0.18, ease: 'easeOut' }}
            />
          ))}

        {/* Ornate Haveli Arch + 3D Swinging Double Doors */}
        <div className="relative z-20 h-[320px] w-[260px] [perspective:1100px] sm:h-[360px] sm:w-[290px]">
          <div
            className="pointer-events-none absolute -inset-2.5 rounded-t-[150px] rounded-b-2xl border-2 opacity-80"
            style={{
              borderColor: phase === 'open' ? circleColor : 'rgba(255,255,255,0.45)',
              boxShadow: phase === 'open' ? `0 0 60px ${circleColor}55` : '0 0 24px rgba(255,255,255,0.12)',
            }}
          />

          {/* Left carved door leaf */}
          <motion.div
            className="absolute inset-y-0 left-0 w-1/2 origin-left overflow-hidden rounded-tl-[135px] rounded-bl-xl border-2 border-r border-[#F2A33A]/75 bg-gradient-to-br from-[#2B1D29] via-[#1B1C3A] to-[#0B0C1A] shadow-2xl"
            initial={{ rotateY: 0 }}
            animate={{ rotateY: phase === 'open' ? -114 : 0 }}
            transition={{ duration: 0.72, ease: [0.68, 0, 0.22, 1] }}
          >
            <div className="absolute inset-3 rounded-tl-[110px] border border-[#F2A33A]/28" />
            <span className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[#F8C268] shadow-[0_0_16px_#F2A33A]" />
          </motion.div>

          {/* Right carved door leaf */}
          <motion.div
            className="absolute inset-y-0 right-0 w-1/2 origin-right overflow-hidden rounded-tr-[135px] rounded-br-xl border-2 border-l border-[#F2A33A]/75 bg-gradient-to-bl from-[#2B1D29] via-[#1B1C3A] to-[#0B0C1A] shadow-2xl"
            initial={{ rotateY: 0 }}
            animate={{ rotateY: phase === 'open' ? 114 : 0 }}
            transition={{ duration: 0.72, ease: [0.68, 0, 0.22, 1] }}
          >
            <div className="absolute inset-3 rounded-tr-[110px] border border-[#F2A33A]/28" />
            <span className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[#F8C268] shadow-[0_0_16px_#F2A33A]" />
          </motion.div>
        </div>

        {/* Illuminated Projector Title Card */}
        <motion.div
          className="absolute z-30 px-6 text-center"
          initial={{ opacity: 0, scale: 0.9, y: 12 }}
          animate={{ opacity: phase === 'open' ? 1 : 0.78, scale: phase === 'open' ? 1 : 0.94, y: 0 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.38em] text-[#F8C268]">
            {phase === 'bw' ? 'Entering film mode' : 'Now entering'}
          </p>
          <p
            className="display mt-2 text-4xl text-[#F6EFE2] sm:text-5xl md:text-6xl"
            style={{ textShadow: `0 6px 32px ${circleColor}B3, 0 2px 10px rgba(0,0,0,0.85)` }}
          >
            {name}’s World
          </p>
        </motion.div>
      </motion.div>
    </div>
  )
}
