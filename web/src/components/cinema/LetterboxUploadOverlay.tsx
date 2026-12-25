import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

type Props = {
  previewUrl: string | null
  open: boolean
}

export function LetterboxUploadOverlay({ previewUrl, open }: Props) {
  const reduce = useReducedMotion()
  const [stage, setStage] = useState<'glide' | 'slot' | 'seal'>('glide')

  useEffect(() => {
    if (!open) {
      setStage('glide')
      return
    }
    const t1 = window.setTimeout(() => setStage('slot'), reduce ? 120 : 480)
    const t2 = window.setTimeout(() => setStage('seal'), reduce ? 240 : 1280)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [open, reduce])

  if (!open) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 mx-auto flex max-w-[480px] flex-col items-center justify-center bg-[#0E0F22]/94 px-6 text-center backdrop-blur-sm"
    >
      {/* Ambient golden dust motes */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {[
          { left: '22%', top: '34%', delay: '0s' },
          { left: '74%', top: '28%', delay: '0.6s' },
          { left: '36%', top: '62%', delay: '1.1s' },
          { left: '66%', top: '58%', delay: '1.6s' },
        ].map((dot, idx) => (
          <span
            key={idx}
            className="dust-dot absolute h-1.5 w-1.5 rounded-full bg-[#F2A33A]/75"
            style={{ left: dot.left, top: dot.top, animationDelay: dot.delay }}
          />
        ))}
      </div>

      {/* Letterbox & Sliding Photo Stage */}
      <div className="relative flex h-80 w-72 flex-col items-center justify-end">
        {/* Soft warm glow behind the slot */}
        <motion.div
          aria-hidden="true"
          className="absolute bottom-24 h-28 w-56 rounded-full"
          style={{
            background: 'radial-gradient(ellipse at center, rgba(242,163,58,0.42) 0%, transparent 72%)',
          }}
          animate={{ opacity: stage === 'slot' ? 1 : 0.4, scale: stage === 'slot' ? 1.15 : 0.9 }}
          transition={{ duration: 0.45 }}
        />

        {/* The sliding photograph (clipped at the slot rim!) */}
        <div className="absolute inset-x-0 bottom-[132px] h-48 overflow-hidden">
          {previewUrl && (
            <motion.div
              className="mx-auto w-44 rounded-lg border-4 border-[#F6EFE2] bg-[#F6EFE2] p-1 shadow-2xl"
              initial={reduce ? { opacity: 0, y: 0 } : { y: -16, rotate: -3, scale: 1.04, opacity: 1 }}
              animate={
                stage === 'glide'
                  ? reduce
                    ? { opacity: 1, y: 0 }
                    : { y: 8, rotate: -1, scale: 1, opacity: 1 }
                  : stage === 'slot'
                    ? reduce
                      ? { opacity: 0.5, y: 20 }
                      : { y: 175, rotate: 0, scale: 0.94, opacity: 1 }
                    : { y: 200, scale: 0.92, opacity: 0 }
              }
              transition={{ duration: reduce ? 0.2 : 0.72, ease: [0.6, 0.04, 0.22, 1] }}
            >
              <img
                src={previewUrl}
                alt="Uploading memory"
                className="sepia h-32 w-full rounded object-cover"
              />
            </motion.div>
          )}
        </div>

        {/* Ornate Vintage Brass Letterbox Body */}
        <div className="relative z-10 h-36 w-full rounded-2xl border-2 border-[#F2A33A]/55 bg-gradient-to-b from-[#1B1C3A] via-[#151630] to-[#0E0F22] shadow-[0_24px_50px_rgba(0,0,0,0.6)]">
          {/* Brass letterbox slot opening */}
          <div className="mx-auto mt-3 h-3 w-52 rounded-full border border-[#F2A33A]/70 bg-black shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]" />

          {/* Cream envelope pocket detail */}
          <div className="mx-4 mt-4 flex h-[86px] flex-col items-center justify-center rounded-xl border border-[#F2A33A]/25 bg-[#F6EFE2]/[0.06]">
            <motion.div
              className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#F2A33A]/60 bg-[#8E2F2A] text-lg font-bold text-[#F6EFE2] shadow-lg"
              initial={false}
              animate={
                stage === 'seal'
                  ? { scale: [0.7, 1.15, 1], opacity: 1 }
                  : { scale: 0.85, opacity: 0.55 }
              }
              transition={{ duration: 0.38, ease: [0.2, 0.8, 0.2, 1] }}
            >
              अ
            </motion.div>
            <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.26em] text-[#F2A33A]/85">
              Adhoori Post
            </p>
          </div>
        </div>
      </div>

      <motion.p
        key={stage}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="display mt-7 text-2xl text-[#F6EFE2]"
      >
        {stage === 'glide'
          ? 'Slipping your photo into the letterbox…'
          : stage === 'slot'
            ? 'Keeping this memory safe…'
            : 'Let the story begin…'}
      </motion.p>
      <p className="muted mt-2 text-xs">Preparing your face-tagging frame</p>
    </div>
  )
}
