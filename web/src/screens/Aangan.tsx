import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { BottomNav } from '../components/cinema/BottomNav'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { PosterCard } from '../components/cinema/PosterCard'
import { Sheet } from '../components/cinema/Sheet'
import { TicketButton } from '../components/cinema/TicketButton'
import { useSession } from '../store/session'

type StoryItem = {
  id: string
  teller_id: string
  teller_name?: string
  title: string | null
  question?: string
  status: string
}

type Courtyard = {
  family_name: string
  members: { id: string; name: string; relation: string }[]
  completed: StoryItem[]
  waiting: StoryItem[]
}

function matchesQuery(story: StoryItem, person?: string | null, topic?: string | null): boolean {
  const personOk = !person || (story.teller_name || '').toLowerCase().includes(person.toLowerCase())
  const hay = `${story.title || ''} ${story.question || ''}`.toLowerCase()
  const topicOk = !topic || hay.includes(topic.toLowerCase())
  return personOk && topicOk
}

export function AanganScreen() {
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const recorder = useRecorder()
  const [data, setData] = useState<Courtyard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pendingCall, setPendingCall] = useState<StoryItem | null>(null)
  const [disambiguate, setDisambiguate] = useState<StoryItem[] | null>(null)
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
    if (!recorder.blob || !token || recorder.recording || !data) return
    const form = new FormData()
    form.append('file', recorder.blob, 'command.webm')
    api<{ action: string; person: string | null; topic: string | null; transcript: string }>('/voice-command', {
      token,
      form,
    })
      .then((result) => {
        setCommandNote(result.transcript)
        if (result.action === 'open_courtyard') return
        if (result.action === 'ask_question') {
          navigate('/')
          return
        }
        if (result.action === 'call_person') {
          const matches = data.waiting.filter((s) => matchesQuery(s, result.person, result.topic))
          if (matches.length === 1) {
            setPendingCall(matches[0])
          } else if (matches.length > 1 || data.waiting.length > 0) {
            setDisambiguate(matches.length > 0 ? matches : data.waiting)
          } else {
            setError('No stories are waiting for a call right now.')
          }
          return
        }
        if (result.action === 'play_story') {
          const all = [...data.completed, ...data.waiting]
          const matches = all.filter((s) => matchesQuery(s, result.person, result.topic))
          if (matches.length === 1) {
            navigate(`/story/${matches[0].id}`)
          } else {
            setDisambiguate(matches.length > 0 ? matches : all)
          }
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not understand that.'))
  }, [recorder.blob, recorder.recording, token, data, navigate])

  if (!data) {
    return (
      <FilmFrame>
        <main className="screen flex flex-col justify-center text-center">
          <p className="muted">{error || 'Opening the aangan…'}</p>
        </main>
      </FilmFrame>
    )
  }

  return (
    <FilmFrame>
      <main className="screen relative pb-40">
        <Link to="/" className="muted text-sm">
          ← Back
        </Link>
        <h1 className="display mt-2 text-4xl">{data.family_name} aangan</h1>
        <p className="muted mt-1 text-sm">A lit lamp for every finished story.</p>

        {/* Horizontally scrollable courtyard fits any family size without overflow */}
        {data.members.length === 0 ? (
          <div className="dark-card mt-5 text-center">
            <p className="muted">No one is in the courtyard yet. Upload a photo and tag your family.</p>
          </div>
        ) : (
          <div className="-mx-4 mt-5 overflow-x-auto px-4 pb-3">
            <div className="flex min-w-max gap-4">
              {data.members.map((member) => {
                const finished = data.completed.filter((s) => s.teller_id === member.id)
                const waiting = data.waiting.filter((s) => s.teller_id === member.id)
                return (
                  <div
                    key={member.id}
                    className="flex w-44 shrink-0 flex-col rounded-2xl border border-[#F2A33A]/25 bg-[#1B1C3A]/85 p-3"
                  >
                    {/* House window + lit lamps */}
                    <div className="relative mx-auto flex h-24 w-28 flex-col items-center justify-center rounded-t-full border-2 border-[#F2A33A]/55 bg-[#0E0F22]">
                      <span className="display text-2xl text-[#F2A33A]">
                        {member.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                        {finished.map((s) => (
                          <span
                            key={s.id}
                            title={s.title || 'Completed story'}
                            className="h-2.5 w-2.5 rounded-full bg-[#F2A33A]"
                            style={{ boxShadow: '0 0 10px #F2A33A' }}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="mt-2 text-center font-bold text-[#F6EFE2]">{member.name}</p>
                    <p className="text-center text-xs capitalize text-[#F6EFE2]/60">{member.relation || 'Family'}</p>

                    <div className="mt-3 grid gap-2">
                      {finished.map((s) => (
                        <PosterCard
                          key={s.id}
                          to={`/story/${s.id}`}
                          title={s.title || s.question || 'Finished film'}
                          status="COMPLETE"
                        />
                      ))}
                      {waiting.map((s) => (
                        <Link
                          key={s.id}
                          to={`/story/${s.id}`}
                          className="rounded-xl border border-[#F2A33A]/35 bg-[#0E0F22]/75 px-2.5 py-2 text-center text-xs text-[#F2A33A]"
                        >
                          {s.status === 'ADHOORI' ? 'Interval' : s.status === 'CALLING' ? 'Calling' : 'Editing'}
                        </Link>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {commandNote && <p className="muted mt-4 text-xs">Heard: “{commandNote}”</p>}
        {recorder.error === 'denied' && (
          <p className="mt-3 text-sm text-[#C8644A]">Microphone permission was denied. Allow mic access to use voice commands.</p>
        )}
        {error && <p className="mt-3 text-sm text-[#C8644A]">{error}</p>}

        {/* Voice command mic button */}
        <button
          type="button"
          aria-label={recorder.recording ? 'Stop voice command' : 'Speak a command'}
          className="fixed bottom-24 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#F2A33A] text-2xl text-[#0E0F22] shadow-2xl"
          onClick={() => void listen()}
        >
          {recorder.recording ? '■' : '🎤'}
        </button>

        {/* Confirm before calling */}
        <Sheet open={Boolean(pendingCall)} onClose={() => setPendingCall(null)} title="Start this call?">
          {pendingCall && (
            <div className="grid gap-3">
              <p className="text-sm text-[#241C16]/80">
                Call {pendingCall.teller_name || 'your relative'} about{' '}
                <strong>{pendingCall.title || pendingCall.question || 'this story'}</strong>?
              </p>
              <TicketButton
                label="Start call"
                onClick={() => navigate(`/story/${pendingCall.id}/call`)}
              />
            </div>
          )}
        </Sheet>

        {/* Disambiguate when person/topic does not uniquely match */}
        <Sheet open={Boolean(disambiguate)} onClose={() => setDisambiguate(null)} title="Which story?">
          <div className="grid gap-2">
            {(disambiguate || []).length === 0 ? (
              <p className="text-sm text-[#241C16]/75">No matching stories found yet.</p>
            ) : (
              (disambiguate || []).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="btn ghost w-full text-left !px-4 !text-sm"
                  onClick={() => {
                    setDisambiguate(null)
                    if (item.status === 'COMPLETE') navigate(`/story/${item.id}`)
                    else setPendingCall(item)
                  }}
                >
                  {item.title || item.question || 'Story'} · {item.teller_name || 'Family'}
                </button>
              ))
            )}
          </div>
        </Sheet>
      </main>
      <BottomNav />
    </FilmFrame>
  )
}
