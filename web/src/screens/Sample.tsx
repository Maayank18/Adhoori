import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { Waveform } from '../components/Waveform'

type Sample = {
  title: string
  question: string
  teller_name: string
  asker_name?: string
  transcript_part1: string
  transcript_part2: string
  follow_up: string
  part1_url: string
  part2_url?: string
  original_url?: string | null
  using_real_audio?: boolean
  photo_url: string
}

export function SampleScreen() {
  const reduce = useReducedMotion()
  const audioRef = useRef<HTMLAudioElement>(null)
  const [sample, setSample] = useState<Sample | null>(null)
  const [progress, setProgress] = useState(0)
  const [cliff, setCliff] = useState(false)
  const [simCalling, setSimCalling] = useState(false)
  const [simSeconds, setSimSeconds] = useState(0)
  const [unlocked, setUnlocked] = useState(false)
  const [showOriginal, setShowOriginal] = useState(false)

  useEffect(() => {
    api<Sample>('/sample').then(setSample).catch(() => setSample(null))
  }, [])

  useEffect(() => {
    if (!simCalling) return
    const timer = window.setInterval(() => {
      setSimSeconds((prev) => {
        const next = prev + 15
        if (next >= 60) {
          setSimCalling(false)
          setUnlocked(true)
          setCliff(false)
          return 60
        }
        return next
      })
    }, 600)
    return () => window.clearInterval(timer)
  }, [simCalling])

  if (!sample) {
    return (
      <main className="screen">
        <p>Preparing the sample story…</p>
      </main>
    )
  }

  const audioSrc = showOriginal && sample.original_url
    ? sample.original_url
    : unlocked && sample.part2_url
      ? sample.part2_url
      : sample.part1_url

  const replay = () => {
    setCliff(false)
    setUnlocked(false)
    setShowOriginal(false)
    setSimSeconds(0)
    setProgress(0)
    if (audioRef.current) {
      audioRef.current.currentTime = 0
      void audioRef.current.play().catch(() => undefined)
    }
  }

  return (
    <main className="screen">
      <Link to="/" className="muted">
        Back
      </Link>
      <img
        src={sample.photo_url}
        alt=""
        className={`mt-4 max-h-72 w-full rounded-[28px] object-cover ${unlocked ? '' : 'sepia'}`}
      />
      <h1 className="mt-4 text-4xl">{sample.title}</h1>
      <p className="muted mt-2">{sample.question}</p>

      {sample.using_real_audio === false && (
        <p className="mt-3 rounded-2xl border border-[#F2A33A]/40 bg-[#F2A33A]/10 px-3 py-2 text-sm text-[#F6EFE2]">
          Placeholder audio is active until consented sample recordings are committed to{' '}
          <code>api/app/fixtures/sample_audio/</code>.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="translated-label">
          {showOriginal ? 'Original voice' : unlocked ? 'Part 2 unlocked (simulated)' : 'Translated sample'}
        </span>
        {sample.original_url && (
          <button
            type="button"
            className="btn ghost !min-h-8 !px-3 !py-1 !text-xs !text-[#F6EFE2] border border-white/20"
            onClick={() => setShowOriginal((prev) => !prev)}
          >
            {showOriginal ? 'Hear translated' : 'Hear original'}
          </button>
        )}
      </div>

      <div className="mt-4">
        <Waveform progress={progress} />
      </div>
      <audio
        ref={audioRef}
        className="mt-3 w-full"
        controls
        src={audioSrc}
        onTimeUpdate={(event) => {
          const el = event.currentTarget
          setProgress(el.duration ? el.currentTime / el.duration : 0)
        }}
        onEnded={() => {
          if (!unlocked) setCliff(true)
        }}
      />
      <p className="mt-4 text-lg leading-relaxed">
        {unlocked ? `${sample.transcript_part1} ${sample.transcript_part2}` : sample.transcript_part1}
      </p>

      {!unlocked && !cliff && (
        <button
          type="button"
          className="btn mt-5 w-full"
          onClick={() => {
            setSimSeconds(0)
            setSimCalling(true)
          }}
        >
          Call {sample.teller_name} (simulated unlock)
        </button>
      )}

      {simCalling && (
        <div className="card mt-5">
          <p className="text-sm uppercase tracking-widest text-[#8E2F2A]">Simulated call demo</p>
          <p className="mt-2 font-semibold">
            Demonstrating the 60-second unlock without placing a real call: {simSeconds}s / 60s
          </p>
        </div>
      )}

      {unlocked && (
        <div className="card mt-5">
          <p className="text-sm uppercase tracking-widest text-[#5E8C6A]">Simulated unlock complete</p>
          <p className="mt-2">Part 2 is now playing above. No real call was placed in this sample preview.</p>
          <button type="button" className="btn ghost mt-3 w-full" onClick={replay}>
            Replay sample
          </button>
        </div>
      )}

      {cliff && !unlocked && (
        <motion.div
          className="fixed inset-0 z-20 flex items-end justify-center bg-[#0E0F22]/85 p-6"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0 : 0.4 }}
        >
          <div className="card mb-6 w-full max-w-md text-center">
            <p className="text-sm uppercase tracking-widest text-[#8E2F2A]">Interval · Sample</p>
            <h2 className="mt-2 text-2xl">Call {sample.teller_name} to hear the ending</h2>
            <p className="mt-2 text-sm opacity-80">{sample.follow_up}</p>
            <button
              type="button"
              className="btn mt-4 w-full"
              onClick={() => {
                setCliff(false)
                setSimSeconds(0)
                setSimCalling(true)
              }}
            >
              Simulate call &amp; unlock Part 2
            </button>
            <button type="button" className="btn ghost mt-2 w-full" onClick={replay}>
              Replay part 1
            </button>
            <button type="button" className="btn ghost mt-1 w-full" onClick={() => setCliff(false)}>
              Save for tonight
            </button>
          </div>
        </motion.div>
      )}
    </main>
  )
}
