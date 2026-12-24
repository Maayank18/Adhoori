import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { useSession } from '../store/session'

type Courtyard = {
  family_name: string
  members: { id: string; name: string; relation: string }[]
  completed: { id: string; teller_id: string; title: string | null }[]
  waiting: { id: string; teller_id: string; status: string }[]
}

export function AanganScreen() {
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const recorder = useRecorder()
  const [data, setData] = useState<Courtyard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pendingCall, setPendingCall] = useState<string | null>(null)
  const [commandNote, setCommandNote] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      navigate('/')
      return
    }
    api<Courtyard>('/courtyard', { token })
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open the courtyard.'))
  }, [token, navigate])

  const listen = async () => {
    if (recorder.recording) {
      recorder.stop()
      return
    }
    recorder.reset()
    await recorder.start()
  }

  useEffect(() => {
    if (!recorder.blob || !token || recorder.recording) return
    const form = new FormData()
    form.append('file', recorder.blob, 'command.webm')
    api<{ action: string; person: string | null; transcript: string }>('/voice-command', { token, form })
      .then((result) => {
        setCommandNote(result.transcript)
        if (result.action === 'open_courtyard') return
        if (result.action === 'call_person') {
          const story = data?.waiting[0]
          if (story) setPendingCall(story.id)
        }
        if (result.action === 'play_story' && data?.completed[0]) navigate(`/story/${data.completed[0].id}`)
        if (result.action === 'ask_question') navigate('/')
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not understand that.'))
  }, [recorder.blob, recorder.recording, token])

  if (!data) {
    return (
      <main className="screen">
        <p>{error || 'Opening the aangan…'}</p>
      </main>
    )
  }

  return (
    <main className="screen relative pb-28">
      <Link to="/" className="muted">
        Back
      </Link>
      <h1 className="mt-2 text-4xl">{data.family_name} aangan</h1>
      {data.members.length === 0 && <p className="mt-4">No one is in the courtyard yet.</p>}
      <svg viewBox="0 0 360 420" className="mt-4 w-full rounded-[28px] bg-[#12132a]">
        <rect width="360" height="420" fill="#1B1C3A" />
        <polygon points="20,180 180,60 340,180" fill="#C8644A" />
        <rect x="40" y="180" width="280" height="200" fill="#F6EFE2" />
        {data.members.map((member, index) => {
          const x = 70 + (index % 3) * 90
          const y = 210 + Math.floor(index / 3) * 80
          const finished = data.completed.filter((story) => story.teller_id === member.id)
          return (
            <g key={member.id}>
              <rect x={x} y={y} width="54" height="48" rx="6" fill="#1B1C3A" />
              <text x={x + 27} y={y + 68} textAnchor="middle" fontSize="11" fill="#1B1C3A">
                {member.name}
              </text>
              {finished.map((story, storyIndex) => (
                <circle key={story.id} cx={x + 10 + storyIndex * 12} cy={y - 10} r="5" fill="#F2A33A" />
              ))}
            </g>
          )
        })}
      </svg>
      <div className="mt-4 grid gap-2">
        {data.completed.map((story) => (
          <Link key={story.id} to={`/story/${story.id}`} className="card">
            {story.title || 'A finished story'}
          </Link>
        ))}
        {data.waiting.map((story) => (
          <Link key={story.id} to={`/story/${story.id}`} className="card">
            Waiting · {story.status}
          </Link>
        ))}
      </div>
      {commandNote && <p className="mt-3 muted">Heard: {commandNote}</p>}
      {error && <p className="mt-3 text-[#C8644A]">{error}</p>}
      <button
        type="button"
        className="fixed bottom-6 right-6 h-16 w-16 rounded-full bg-[#F2A33A] text-2xl text-[#1B1C3A] shadow-lg"
        onClick={() => void listen()}
      >
        {recorder.recording ? '■' : '🎤'}
      </button>
      {pendingCall && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-4">
          <div className="card max-w-sm">
            <p>Call now to hear the ending?</p>
            <button className="btn mt-4 w-full" onClick={() => navigate(`/story/${pendingCall}/call`)}>
              Start call
            </button>
            <button className="btn ghost mt-2 w-full" onClick={() => setPendingCall(null)}>
              Not now
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
