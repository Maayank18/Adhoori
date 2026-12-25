import { useEffect, useRef } from 'react'

/**
 * Poll a callback on an interval, pausing automatically while the tab is hidden.
 */
export function usePolling(fn: () => void, intervalMs: number, enabled: boolean) {
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    if (!enabled) return
    let timer: number | undefined

    const start = () => {
      if (timer !== undefined) return
      timer = window.setInterval(() => {
        if (!document.hidden) fnRef.current()
      }, intervalMs)
    }

    const stop = () => {
      if (timer !== undefined) {
        window.clearInterval(timer)
        timer = undefined
      }
    }

    const onVisibility = () => {
      if (document.hidden) {
        stop()
      } else {
        fnRef.current()
        start()
      }
    }

    start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [intervalMs, enabled])
}
