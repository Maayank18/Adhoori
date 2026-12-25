import { motion, useReducedMotion } from 'motion/react'

type Props = {
  title: string
  subtitle?: string
  kicker?: string
}

export function TitleCard({ title, subtitle, kicker }: Props) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className="flex flex-col items-center justify-center rounded-2xl border border-[#F2A33A]/35 bg-[#0E0F22]/92 px-6 py-10 text-center"
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: reduce ? 0.2 : 0.45, ease: [0.2, 0.8, 0.2, 1] }}
    >
      {kicker && <p className="text-xs uppercase tracking-[0.28em] text-[#F2A33A]">{kicker}</p>}
      <h2 className="display mt-3 text-[40px] leading-tight text-[#F6EFE2]">{title}</h2>
      {subtitle && <p className="mt-2 text-base text-[#F6EFE2]/75">{subtitle}</p>}
    </motion.div>
  )
}
