import { useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react'
import type { SubtitleCue } from './Subtitle'

export type ReelPlayerHandle = {
  play: () => Promise<void>
  pause: () => void
  seekToRatio: (ratio: number) => void
  seekToTime: (seconds: number) => void
  getCurrentTime: () => number
}

type Props = {
  src: string
  peaks?: number[]
  cues?: SubtitleCue[]
  autoPlay?: boolean
  onCue?: (cue: SubtitleCue | null, index: number) => void
  onDuration?: (seconds: number) => void
  onEnded?: () => void
  onError?: () => void
  onPlayingChange?: (playing: boolean) => void
  onControlsToggle?: () => void
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export const ReelPlayer = forwardRef<ReelPlayerHandle, Props>(function ReelPlayer(
  { src, peaks, cues = [], autoPlay = false, onCue, onDuration, onEnded, onError, onPlayingChange, onControlsToggle },
  ref,
) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [blocked, setBlocked] = useState(false)

  const bars = useMemo(() => {
    if (peaks && peaks.length >= 8) return peaks
    return Array.from({ length: 48 }, (_, i) => 0.25 + ((i * 19) % 55) / 100)
  }, [peaks])

  useImperativeHandle(ref, () => ({
    play: async () => {
      const el = audioRef.current
      if (!el) return
      try {
        await el.play()
        setBlocked(false)
      } catch {
        setBlocked(true)
      }
    },
    pause: () => audioRef.current?.pause(),
    seekToRatio: (ratio: number) => {
      const el = audioRef.current
      if (!el || !el.duration) return
      el.currentTime = Math.max(0, Math.min(1, ratio)) * el.duration
    },
    seekToTime: (seconds: number) => {
      const el = audioRef.current
      if (!el) return
      el.currentTime = Math.max(0, seconds)
    },
    getCurrentTime: () => audioRef.current?.currentTime || 0,
  }))

  useEffect(() => {
    const el = audioRef.current
    if (!el || !autoPlay || !src) return
    el.play()
      .then(() => setBlocked(false))
      .catch(() => setBlocked(true))
  }, [autoPlay, src])

  const emitCue = (time: number) => {
    if (!onCue) return
    const idx = cues.findIndex((c) => time >= c.start && time <= c.end + 0.15)
    onCue(idx >= 0 ? cues[idx] : null, idx)
  }

  const toggle = async () => {
    onControlsToggle?.()
    const el = audioRef.current
    if (!el) return
    if (el.paused) {
      try {
        await el.play()
        setBlocked(false)
      } catch {
        setBlocked(true)
      }
    } else {
      el.pause()
    }
  }

  const progress = duration > 0 ? current / duration : 0

  return (
    <div className="rounded-2xl border border-[#F6EFE2]/16 bg-[#0E0F22]/90 px-3 py-2.5">
      <div className="film-sprockets mb-2 rounded opacity-70" />
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => {
          setPlaying(true)
          setBlocked(false)
          onPlayingChange?.(true)
        }}
        onPause={() => {
          setPlaying(false)
          onPlayingChange?.(false)
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration || 0
          setDuration(d)
          if (d > 0) onDuration?.(d)
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime
          setCurrent(t)
          if (e.currentTarget.duration && e.currentTarget.duration !== duration) {
            setDuration(e.currentTarget.duration)
            onDuration?.(e.currentTarget.duration)
          }
          emitCue(t)
        }}
        onEnded={() => {
          setPlaying(false)
          onPlayingChange?.(false)
          onEnded?.()
        }}
        onError={() => onError?.()}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void toggle()}
          aria-label={playing ? 'Pause' : 'Play'}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F2A33A] text-lg font-bold text-[#0E0F22]"
        >
          {playing ? '❚❚' : '▶'}
        </button>

        <div
          role="slider"
          aria-label="Playback position"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(current)}
          tabIndex={0}
          className="flex h-12 flex-1 cursor-pointer items-center gap-[2px]"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
            if (audioRef.current && audioRef.current.duration) {
              audioRef.current.currentTime = ratio * audioRef.current.duration
            }
          }}
        >
          {bars.map((peak, i) => {
            const active = i / bars.length <= progress
            return (
              <span
                key={i}
                className="flex-1 rounded-full transition-opacity duration-150"
                style={{
                  height: `${Math.max(16, Math.round(peak * 100))}%`,
                  background: active ? '#F2A33A' : 'rgba(246, 239, 226, 0.28)',
                }}
              />
            )
          })}
        </div>

        <span className="w-10 shrink-0 text-right text-xs tabular-nums text-[#F6EFE2]/75">
          {fmtTime(current || 0)}
        </span>
      </div>

      {blocked && (
        <button type="button" className="btn mt-2 w-full" onClick={() => void toggle()}>
          Tap to play
        </button>
      )}
      <div className="film-sprockets mt-2 rounded opacity-70" />
    </div>
  )
})
