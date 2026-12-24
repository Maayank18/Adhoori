import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { Waveform } from '../components/Waveform'

type Sample = {
  title: string
  question: string
  teller_name: string
  transcript_part1: string
  follow_up: string
  part1_url: string
  photo_url: string
}

export function SampleScreen() {
  const reduce = useReducedMotion()
  const audioRef = useRef<HTMLAudioElement>(null)
  const [sample, setSample] = useState<Sample | null>(null)
  const [progress, setProgress] = useState(0)
  const [cliff, setCliff] = useState(false)

  useEffect(() => {
    api<Sample>('/sample').then(setSample).catch(() => setSample(null))
  }, [])

  if (!sample) {
    return (
      <main className="screen">
        <p>Preparing the sample story…</p>
      </main>
    )
  }

  return (
    <main className="screen">
      <Link to="/" className="muted">
        Back
      </Link>
      <img src={sample.photo_url} alt="" className="sepia mt-4 max-h-72 w-full rounded-[28px] object-cover" />
      <h1 className="mt-4 text-4xl">{sample.title}</h1>
      <p className="muted mt-2">{sample.question}</p>
      <span className="translated-label mt-4">Translated</span>
      <div className="mt-4">
        <Waveform progress={progress} />
      </div>
      <audio
        ref={audioRef}
        className="mt-3 w-full"
        controls
        autoPlay
        src={sample.part1_url}
        onTimeUpdate={(event) => {
          const el = event.currentTarget
          setProgress(el.duration ? el.currentTime / el.duration : 0)
        }}
        onEnded={() => setCliff(true)}
      />
      <p className="mt-4 text-lg">{sample.transcript_part1}</p>
      {cliff && (
        <motion.div
          className="fixed inset-0 z-20 flex items-end justify-center bg-[#1B1C3A]/80 p-6"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0 : 0.6 }}
        >
          <p className="mb-10 text-center text-2xl">Call {sample.teller_name} to hear it</p>
        </motion.div>
      )}
    </main>
  )
}
