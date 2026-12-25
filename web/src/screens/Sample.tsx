import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { Curtains } from '../components/cinema/Curtains'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { Subtitle, type SubtitleCue } from '../components/cinema/Subtitle'
import { TicketButton } from '../components/cinema/TicketButton'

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
  const [sample, setSample] = useState<Sample | null>(null)
  const [cue, setCue] = useState<SubtitleCue | null>(null)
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
    }, 550)
    return () => window.clearInterval(timer)
  }, [simCalling])

  if (!sample) {
    return (
      <FilmFrame>
        <main className="screen flex flex-col justify-center text-center">
          <p className="muted">Preparing the sample film…</p>
        </main>
      </FilmFrame>
    )
  }

  const audioSrc =
    showOriginal && sample.original_url
      ? sample.original_url
      : unlocked && sample.part2_url
        ? sample.part2_url
        : sample.part1_url

  const cueText = unlocked ? sample.transcript_part2 : sample.transcript_part1
  const cues: SubtitleCue[] = cueText
    ? [{ text: cueText, start: 0, end: 60 }]
    : []

  const replay = () => {
    setCliff(false)
    setUnlocked(false)
    setShowOriginal(false)
    setSimSeconds(0)
  }

  return (
    <FilmFrame letterbox>
      <main className="screen pb-14">
        <div className="mb-3 flex items-center justify-between">
          <Link to="/" className="muted text-sm">
            ← Back
          </Link>
          <span className="text-xs uppercase tracking-[0.22em] text-[#F2A33A]">Sample film</span>
        </div>

        <div className="relative overflow-hidden rounded-[22px]">
          <img
            src={sample.photo_url}
            alt={sample.title}
            className={`h-64 w-full object-cover ${unlocked ? '' : 'sepia'}`}
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-3">
            <Subtitle cue={cue} />
          </div>
        </div>

        <h1 className="display mt-4 text-3xl">{sample.title}</h1>
        <p className="muted mt-1 text-sm">{sample.question}</p>

        {sample.using_real_audio === false && (
          <p className="mt-3 rounded-xl border border-[#F2A33A]/40 bg-[#F2A33A]/10 px-3 py-2 text-xs text-[#F6EFE2]">
            Placeholder tones active until consented recordings are committed to{' '}
            <code>api/app/fixtures/sample_audio/</code>.
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="translated-label">
            {showOriginal ? 'Original voice' : unlocked ? 'Second half unlocked (simulated)' : 'Sample trailer'}
          </span>
          {sample.original_url && (
            <button
              type="button"
              className="btn secondary !min-h-8 !px-3 !py-1 !text-xs"
              onClick={() => setShowOriginal((prev) => !prev)}
            >
              {showOriginal ? 'Translated' : 'Original'}
            </button>
          )}
        </div>

        <div className="mt-4">
          <ReelPlayer
            src={audioSrc}
            cues={cues}
            onCue={(c) => setCue(c)}
            onEnded={() => {
              if (!unlocked) setCliff(true)
            }}
          />
        </div>

        <p className="mt-4 text-base leading-relaxed text-[#F6EFE2]/90">
          {unlocked ? `${sample.transcript_part1} ${sample.transcript_part2}` : sample.transcript_part1}
        </p>

        {!unlocked && !cliff && (
          <TicketButton
            label={`Call ${sample.teller_name} (simulated unlock)`}
            className="mt-5"
            onClick={() => {
              setSimSeconds(0)
              setSimCalling(true)
            }}
          />
        )}

        {simCalling && (
          <div className="dark-card mt-4 text-center">
            <p className="text-xs uppercase tracking-widest text-[#F2A33A]">Simulated call demo</p>
            <p className="mt-2 font-semibold">Unlocking Part 2 without placing a real call: {simSeconds}s / 60s</p>
          </div>
        )}

        {unlocked && (
          <div className="dark-card mt-5 text-center">
            <p className="text-xs uppercase tracking-widest text-[#5E8C6A]">Simulated unlock complete</p>
            <p className="mt-2 text-sm text-[#F6EFE2]/80">
              Second half revealed above. No real phone call was placed.
            </p>
            <button type="button" className="btn secondary mt-3 w-full" onClick={replay}>
              Replay sample
            </button>
          </div>
        )}

        <Curtains visible={cliff && !unlocked} open={false} />
        {cliff && !unlocked && (
          <motion.div
            className="fixed inset-0 z-40 mx-auto flex max-w-[480px] flex-col items-center justify-center px-6 text-center"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="text-xs uppercase tracking-[0.3em] text-[#F2A33A]">मध्यांतर · SAMPLE</p>
            <h2 className="display mt-2 text-3xl text-[#F6EFE2]">कहानी अभी बाकी है</h2>
            <p className="mt-2 text-sm text-[#F6EFE2]/80">{sample.follow_up}</p>
            <div className="mt-6 grid w-full gap-2">
              <TicketButton
                label="Simulate call & unlock Part 2"
                onClick={() => {
                  setCliff(false)
                  setSimSeconds(0)
                  setSimCalling(true)
                }}
              />
              <button type="button" className="btn secondary w-full" onClick={replay}>
                Replay first half
              </button>
              <button type="button" className="btn ghost w-full !text-[#F6EFE2]" onClick={() => setCliff(false)}>
                Save for tonight
              </button>
            </div>
          </motion.div>
        )}
      </main>
    </FilmFrame>
  )
}
