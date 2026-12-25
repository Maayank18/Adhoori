import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

type Props = {
  onDone: () => void
}

export function Countdown({ onDone }: Props) {
  const reduce = useReducedMotion()
  const [count, setCount] = useState(3)

  useEffect(() => {
    if (reduce) {
      const t = window.setTimeout(onDone, 220)
      return () => window.clearTimeout(t)
    }
    const timer = window.setInterval(() => {
      setCount((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer)
          onDone()
          return 0
        }
        return prev - 1
      })
    }, 650)
    return () => window.clearInterval(timer)
  }, [onDone, reduce])

  return (
    <button
      type="button"
      onClick={onDone}
      className="flex h-64 w-full flex-col items-center justify-center rounded-[22px] border border-[#F6EFE2]/18 bg-[#0E0F22] text-[#F6EFE2]"
    >
      <motion.div
        key={count}
        initial={reduce ? { opacity: 0 } : { scale: 0.75, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.25 }}
        className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-[#F2A33A]"
      >
        <span className="display text-6xl text-[#F2A33A]">{reduce ? '•' : count}</span>
      </motion.div>
      <span className="mt-4 text-xs uppercase tracking-[0.22em] text-[#F6EFE2]/60">Tap to skip</span>
    </button>
  )
}
