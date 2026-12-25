import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { Waveform } from '../components/Waveform'
import { useSession } from '../store/session'

type Story = {
  id: string
  status: string
  question: string
  title: string | null
  follow_up: string | null
  error: string | null
  suspense: boolean | null
  teller: { name: string; relation: string }
  photo_url: string | null
  audio: Record<string, { url: string; language: string; translated: boolean }>
  transcript_part1: string | null
  transcript_original_part1: string | null
  transcript_part2?: string | null
  cloned: boolean
}

export function StoryScreen() {
  const { id } = useParams()
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const audioRef = useRef<HTMLAudioElement>(null)
  const [story, setStory] = useState<Story | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [original, setOriginal] = useState(false)
  const [progress, setProgress] = useState(0)
  const [cliff, setCliff] = useState(false)
  const [showCall, setShowCall] = useState(false)
  const [unlocked, setUnlocked] = useState(false)

  const load = () => {
    if (!id || !token) return
    api<Story>(`/stories/${id}`, { token })
      .then((data) => {
        setStory(data)
        if (data.status === 'COMPLETE') setUnlocked(true)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open this story.'))
  }

  useEffect(() => {
    if (!token) navigate('/')
    load()
  }, [id, token])

  useEffect(() => {
    if (!story || !['ASKED', 'RECORDED', 'PROCESSING', 'ADHOORI', 'CALLING'].includes(story.status)) return
    const timer = window.setInterval(load, 3000)
    return () => window.clearInterval(timer)
  }, [story?.status, id, token])

  const src = useMemo(() => {
    if (!story) return ''
    if (unlocked && story.audio.part2) return original ? story.audio.part2_original?.url || story.audio.part2.url : story.audio.part2.url
    if (original) return story.audio.part1_original?.url || story.audio.part1?.url || ''
    return story.audio.part1?.url || ''
  }, [story, original, unlocked])

  const retry = async () => {
    if (!id || !token) return
    await api(`/stories/${id}/retry`, { token, method: 'POST' })
    load()
  }

  if (!story) {
    return (
      <main className="screen">
        <p>{error || 'Opening the story…'}</p>
      </main>
    )
  }

  const unfinished = story.status !== 'COMPLETE'
  const processing = ['ASKED', 'RECORDED', 'PROCESSING'].includes(story.status)

  return (
    <main className="screen relative overflow-hidden">
      <Link to="/" className="muted">
        Back
      </Link>
      {story.photo_url && (
        <img src={story.photo_url} alt="" className={`mt-4 max-h-72 w-full rounded-[28px] object-cover ${unfinished ? 'sepia' : ''}`} />
      )}
      <h1 className="mt-4 text-4xl">{story.title || 'An unfinished story'}</h1>
      <p className="muted mt-2">{story.question}</p>

      {processing && (
        <div className="card mt-6">
          <h2 className="text-2xl">Listening back…</h2>
          <p className="mt-2">The story is being prepared. This page refreshes on its own.</p>
        </div>
      )}

      {story.status === 'FAILED' && (
        <div className="card mt-6">
          <p>{story.error || 'We could not finish this story.'}</p>
          <button className="btn mt-4" onClick={() => void retry()}>
            Try again
          </button>
        </div>
      )}

      {story.status === 'ASKED' && <p className="mt-4">Waiting for {story.teller.name} to answer.</p>}

      {['ADHOORI', 'CALLING', 'COMPLETE'].includes(story.status) && src && (
        <section className="mt-6">
          {story.cloned && !original && <span className="translated-label">Translated</span>}
          <Waveform progress={progress} />
          <audio
            ref={audioRef}
            className="mt-3 w-full"
            controls
            src={src}
            onTimeUpdate={(event) => {
              const el = event.currentTarget
              setProgress(el.duration ? el.currentTime / el.duration : 0)
            }}
            onEnded={() => {
              if (!unlocked && story.status !== 'COMPLETE' && story.suspense !== false) {
                setCliff(true)
                window.setTimeout(() => setShowCall(true), reduce ? 0 : 1200)
              }
            }}
          />
          <p className="mt-4 text-lg leading-relaxed">
            {unlocked
              ? original
                ? story.transcript_original_part1
                : `${story.transcript_part1 || ''} ${story.transcript_part2 || ''}`
              : original
                ? story.transcript_original_part1
                : story.transcript_part1}
          </p>
          <button className="btn secondary mt-4" onClick={() => setOriginal((value) => !value)}>
            {original ? 'Play translated' : 'Play original'}
          </button>
          {story.suspense === false && story.status !== 'COMPLETE' && (
            <div className="card mt-6">
              <h2 className="text-xl">A story to talk about</h2>
              <p className="mt-2">There is no locked ending for this memory. Call {story.teller.name} whenever you feel ready.</p>
              <button className="btn mt-4 w-full" onClick={() => navigate(`/story/${story.id}/call`)}>
                Call {story.teller.name}
              </button>
            </div>
          )}
        </section>
      )}

      {cliff && story.suspense !== false && (
        <motion.div
          className="fixed inset-0 z-20 flex flex-col items-center justify-end bg-[#1B1C3A]/85 p-6"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0 : 0.4 }}
        >
          {showCall && (
            <motion.div
              className="mb-8 grid w-full max-w-md gap-2"
              initial={reduce ? false : { y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
            >
              <button
                className="btn w-full text-xl"
                onClick={() => navigate(`/story/${story.id}/call`)}
              >
                Call {story.teller.name} to hear it
              </button>
              <button
                className="btn secondary w-full"
                onClick={() => {
                  setCliff(false)
                  setShowCall(false)
                  if (audioRef.current) {
                    audioRef.current.currentTime = 0
                    void audioRef.current.play().catch(() => undefined)
                  }
                }}
              >
                Replay
              </button>
              <button
                className="btn ghost w-full !text-[#F6EFE2]"
                onClick={() => {
                  setCliff(false)
                  setShowCall(false)
                }}
              >
                Save for tonight
              </button>
            </motion.div>
          )}
        </motion.div>
      )}

      {unlocked && (
        <motion.p className="mt-6 text-2xl" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }}>
          You finished this one together.
        </motion.p>
      )}
    </main>
  )
}
