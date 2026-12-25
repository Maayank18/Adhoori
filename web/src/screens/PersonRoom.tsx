import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { PosterCard } from '../components/cinema/PosterCard'
import { TicketButton } from '../components/cinema/TicketButton'
import { VoiceThread, type ThreadReply } from '../components/cinema/VoiceThread'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'

type RoomPayload = {
  person: { id: string; name: string; relation: string; language: string; circle: 'family' | 'friends' | 'others' }
  memories: { id: string; title: string; kind: string; status: string; photo_url: string | null; heard: boolean }[]
  shared_stories: { id: string; title: string | null; question: string; status: string; photo_url: string | null }[]
  call_story_id: string | null
  unread_notifications: number
}

export function PersonRoomScreen() {
  const { memberId } = useParams()
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const [room, setRoom] = useState<RoomPayload | null>(null)
  const [voiceReplies, setVoiceReplies] = useState<ThreadReply[]>([])
  const [error, setError] = useState<string | null>(null)

  const loadReplies = useCallback(() => {
    if (!token || !memberId) return
    api<{ replies: ThreadReply[] }>(`/aangan/rooms/${memberId}/replies`, { token })
      .then((res) => setVoiceReplies(res.replies))
      .catch(() => undefined)
  }, [token, memberId])

  const load = useCallback(() => {
    if (!token || !memberId) {
      navigate('/')
      return
    }
    api<RoomPayload>(`/aangan/rooms/${memberId}`, { token })
      .then((res) => {
        setRoom(res)
        setError(null)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open this room.'))
    loadReplies()
  }, [token, memberId, navigate, loadReplies])

  useEffect(() => {
    load()
  }, [load])

  const changeCircle = async (circle: 'family' | 'friends' | 'others') => {
    if (!token || !memberId || !room) return
    await api(`/aangan/relationships/${memberId}`, {
      token,
      method: 'PUT',
      body: { circle, relation_label: room.person.relation },
    })
    load()
  }

  return (
    <AppShell unreadCount={room?.unread_notifications || 0}>
      <Link to="/aangan" className="muted text-sm">
        ← Back to Aangan
      </Link>

      {error && <p className="dark-card mt-4 text-center">{error}</p>}
      {!room && !error && <p className="muted mt-10 text-center">Opening door…</p>}

      {room && (
        <div className="mt-4 grid gap-6">
          <header className="dark-card flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-16 items-center justify-center rounded-t-full border-2 border-[#F2A33A] bg-[#0E0F22] shadow-[0_0_24px_rgba(242,163,58,0.35)]">
                <span className="display text-3xl text-[#F6EFE2]">{room.person.name.charAt(0).toUpperCase()}</span>
              </div>
              <div>
                <h1 className="display text-3xl">{room.person.name}</h1>
                <p className="muted text-sm capitalize">{room.person.relation}</p>
                <div className="mt-2 flex gap-1.5">
                  {(['family', 'friends', 'others'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => void changeCircle(c)}
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize"
                      style={{
                        backgroundColor: room.person.circle === c ? '#F2A33A' : 'rgba(246,239,226,0.1)',
                        color: room.person.circle === c ? '#0E0F22' : '#F6EFE2',
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {room.call_story_id && (
                <TicketButton
                  label={`Call ${room.person.name}`}
                  className="md:w-auto"
                  onClick={() => navigate(`/story/${room.call_story_id}/call`)}
                />
              )}
              <Link
                to={`/universe?person=${room.person.id}`}
                className="btn secondary inline-flex items-center !min-h-11 !px-4 !text-sm"
              >
                Open in Universe
              </Link>
            </div>
          </header>

          <section>
            <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-[#F2A33A]">
              Their speaking photos
            </h2>
            {room.memories.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {room.memories.map((m) => (
                  <PosterCard
                    key={m.id}
                    to={`/memory/${m.id}`}
                    photo={m.photo_url}
                    title={m.title || `From ${room.person.name}`}
                    status={m.kind === 'adhoori' && m.status !== 'COMPLETE' ? 'ADHOORI' : 'COMPLETE'}
                  />
                ))}
              </div>
            ) : (
              <div className="dark-card text-sm text-[#F6EFE2]/75">
                No speaking photos from {room.person.name} yet.
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-[#96CCA5]">
              Our shared stories
            </h2>
            {room.shared_stories.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {room.shared_stories.map((s) => (
                  <PosterCard
                    key={s.id}
                    to={`/story/${s.id}`}
                    photo={s.photo_url}
                    title={s.title || s.question}
                    status={s.status}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#F6EFE2]/16 bg-[#161730]/60 px-5 py-4 text-sm text-[#F6EFE2]/75">
                No shared stories yet.{' '}
                <Link to="/share-memory" className="text-[#F6B95E] underline">
                  Share a memory
                </Link>
                .
              </div>
            )}
          </section>

          <VoiceThread
            endpoint={`/aangan/rooms/${room.person.id}/replies`}
            replies={voiceReplies}
            title={`Voice notes with ${room.person.name}`}
            subtitle="Exchange real voice notes right here — zero AI cost in the same language."
            emptyText={`Send ${room.person.name} a short voice note to say hello.`}
            onRefresh={loadReplies}
            onReplyUpdate={(replyId, tr) => {
              setVoiceReplies((prev) => prev.map((r) => (r.id === replyId ? { ...r, translated: tr } : r)))
            }}
          />
        </div>
      )}
    </AppShell>
  )
}
