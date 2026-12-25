import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { TicketButton } from '../components/cinema/TicketButton'
import { VoiceThread, type ThreadReply } from '../components/cinema/VoiceThread'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'

type MemoryData = {
  id: string
  title: string
  kind: string
  status: string
  visibility: string
  circles: string[]
  is_author: boolean
  author: { id: string; name: string; relation: string } | null
  photo_url: string | null
  audio_url: string | null
  peaks: number[]
  cloned: boolean
  transcript: string | null
  transcript_original: string | null
  heard: boolean
  story: { id: string; status: string; follow_up: string | null } | null
}

export function MemoryScreen() {
  const { id } = useParams()
  const token = useSession((s) => s.token)
  const navigate = useNavigate()

  const [memory, setMemory] = useState<MemoryData | null>(null)
  const [replies, setReplies] = useState<ThreadReply[]>([])
  const [shareInfo, setShareInfo] = useState<{ share_url: string; whatsapp_url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!id || !token) return
    api<MemoryData>(`/memories/${id}`, { token })
      .then((res) => {
        setMemory(res)
        setError(null)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open this memory.'))
    api<{ replies: ThreadReply[] }>(`/memories/${id}/replies`, { token })
      .then((res) => setReplies(res.replies))
      .catch(() => undefined)
  }, [id, token])

  useEffect(() => {
    if (!token) {
      navigate('/')
      return
    }
    load()
  }, [token, navigate, load])

  const markHeard = () => {
    if (!id || !token || !memory || memory.heard) return
    void api(`/memories/${id}/heard`, { token, method: 'POST' }).catch(() => undefined)
  }

  const createShare = async () => {
    if (!id || !token) return
    try {
      const res = await api<{ share_url: string; whatsapp_url: string }>(`/memories/${id}/shares`, {
        token,
        method: 'POST',
      })
      setShareInfo(res)
      if (navigator.share) {
        void navigator.share({ title: memory?.title || 'A speaking photo on Adhoori', url: res.share_url }).catch(() => undefined)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Share links are not available yet.')
    }
  }

  const remove = async () => {
    if (!id || !token) return
    if (!window.confirm('Delete this memory and its replies?')) return
    await api(`/memories/${id}`, { token, method: 'DELETE' })
    navigate('/home')
  }

  return (
    <AppShell>
      {error && !memory && (
        <div className="dark-card mx-auto max-w-lg text-center">
          <p>{error}</p>
          <Link to="/home" className="btn secondary mt-4 inline-flex">
            Back to Home
          </Link>
        </div>
      )}

      {!memory && !error && <p className="muted mt-10 text-center">Opening speaking photo…</p>}

      {memory && (
        <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-12">
          <div className="md:col-span-7">
            {memory.photo_url && (
              <div className="overflow-hidden rounded-3xl border border-[#F2A33A]/30 bg-[#0E0F22] shadow-2xl">
                <img
                  src={memory.photo_url}
                  alt={memory.title || 'Speaking photo'}
                  className={`max-h-[420px] w-full object-cover ${
                    memory.kind === 'adhoori' && memory.status !== 'COMPLETE' ? 'sepia' : ''
                  }`}
                />
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#F2A33A]">
                  {memory.author?.name || 'Family'} · {memory.visibility}
                </p>
                <h1 className="display mt-1 text-3xl">{memory.title || 'A speaking photo'}</h1>
              </div>
              <span className="translated-label">
                {memory.cloned ? `Translated, in ${memory.author?.name}’s voice` : 'Original voice'}
              </span>
            </div>

            {memory.audio_url && (
              <div className="mt-4">
                <ReelPlayer
                  src={memory.audio_url}
                  peaks={memory.peaks}
                  onPlayingChange={(playing) => {
                    if (playing) markHeard()
                  }}
                />
              </div>
            )}

            {memory.story && memory.kind === 'adhoori' && memory.status !== 'COMPLETE' && (
              <TicketButton
                label="Open the interval & call to unlock"
                className="mt-4"
                onClick={() => navigate(`/story/${memory.story!.id}`)}
              />
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {memory.is_author && (
                <button type="button" className="btn secondary !min-h-10 !px-4 !text-xs" onClick={() => void createShare()}>
                  Share this memory
                </button>
              )}
              {memory.author && (
                <Link to={`/aangan/${memory.author.id}`} className="btn secondary !min-h-10 !px-4 !text-xs inline-flex items-center">
                  Visit {memory.author.name}’s room
                </Link>
              )}
              {memory.is_author && (
                <button type="button" className="btn ghost !min-h-10 !px-4 !text-xs !text-[#C8644A]" onClick={() => void remove()}>
                  Delete
                </button>
              )}
            </div>

            {shareInfo && (
              <div className="dark-card mt-4">
                <p className="text-xs font-bold uppercase tracking-widest text-[#F2A33A]">Expiring share link</p>
                <p className="mt-1 break-all text-xs text-[#F6EFE2]/80">{shareInfo.share_url}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a className="btn tulsi !min-h-9 !px-3 !text-xs inline-flex items-center" href={shareInfo.whatsapp_url} target="_blank" rel="noreferrer">
                    WhatsApp
                  </a>
                  <button
                    type="button"
                    className="btn secondary !min-h-9 !px-3 !text-xs"
                    onClick={() => {
                      void navigator.clipboard.writeText(shareInfo.share_url)
                      setNote('Share link copied.')
                    }}
                  >
                    Copy
                  </button>
                </div>
                {note && <p className="mt-2 text-xs text-[#5E8C6A]">{note}</p>}
              </div>
            )}
          </div>

          {/* Voice-first reply thread */}
          <aside className="md:col-span-5">
            <VoiceThread
              endpoint={`/memories/${memory.id}/replies`}
              replies={replies}
              title="Reply by voice"
              subtitle={`Answer ${memory.author?.name || 'them'} with your real voice, note, or reaction.`}
              onRefresh={load}
              onReplyUpdate={(replyId, tr) => {
                setReplies((prev) => prev.map((r) => (r.id === replyId ? { ...r, translated: tr } : r)))
              }}
            />
          </aside>
        </div>
      )}
    </AppShell>
  )
}
