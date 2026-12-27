import { motion, useReducedMotion } from 'motion/react'
import { useUniverseMode } from '../../store/universeMode'

const WARP_RINGS = [1, 2, 3, 4]

/**
 * Full-screen cinematic portal warp triggered when toggling between My Universe and Demo Universe.
 */
export function UniverseWarpOverlay() {
  const warping = useUniverseMode((s) => s.warping)
  const target = useUniverseMode((s) => s.warpTarget)
  const reduce = useReducedMotion()

  if (!warping || !target) return null

  const isDemo = target === 'demo'
  const accent = isDemo ? '#6FD4C5' : '#F2A33A'

  return (
    <motion.div
      aria-live="polite"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 0] }}
      transition={{ duration: reduce ? 0.35 : 1.02, times: [0, 0.22, 0.72, 1] }}
      className="pointer-events-none fixed inset-0 z-[80] flex flex-col items-center justify-center overflow-hidden bg-[#050610]/95 backdrop-blur-xl"
    >
      {/* Expanding cosmic hyperspace rings */}
      {!reduce &&
        WARP_RINGS.map((n) => (
          <motion.span
            key={n}
            aria-hidden="true"
            className="absolute rounded-full border"
            style={{
              width: 140,
              height: 140,
              borderColor: `${accent}88`,
              boxShadow: `0 0 42px ${accent}33`,
            }}
            initial={{ scale: 0.2, opacity: 0 }}
            animate={{ scale: n * 3.1, opacity: [0, 0.85, 0] }}
            transition={{ duration: 0.85, delay: n * 0.06, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}

      {/* Core iris flash */}
      <motion.div
        aria-hidden="true"
        className="absolute h-64 w-64 rounded-full blur-2xl"
        style={{
          background: `radial-gradient(circle, ${accent}CC 0%, ${accent}33 45%, transparent 72%)`,
        }}
        initial={reduce ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
        animate={reduce ? { opacity: 0.6 } : { scale: [0.4, 2.8, 0.9], opacity: [0, 0.9, 0] }}
        transition={{ duration: 0.92, ease: 'easeInOut' }}
      />

      {/* Portal headline */}
      <motion.div
        className="relative z-10 px-6 text-center"
        initial={reduce ? { opacity: 0 } : { scale: 0.88, opacity: 0, y: 10 }}
        animate={reduce ? { opacity: 1 } : { scale: [0.88, 1.04, 1], opacity: [0, 1, 1], y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <p
          className="text-[11px] font-bold uppercase tracking-[0.38em]"
          style={{ color: accent }}
        >
          {isDemo ? 'Entering Parallel Universe' : 'Returning Home'}
        </p>
        <h2 className="display mt-2 text-4xl text-[#F6EFE2] sm:text-5xl md:text-6xl">
          {isDemo ? 'Demo Universe · Garg Parivaar' : 'My Universe'}
        </h2>
        <p className="mt-2.5 text-sm text-[#F6EFE2]/75">
          {isDemo
            ? '9 loved ones · Pre-seeded speaking photos, voices, wedding card & stories'
            : 'Switching back to your private live family space'}
        </p>
      </motion.div>
    </motion.div>
  )
}
