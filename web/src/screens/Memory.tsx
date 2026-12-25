import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { TicketButton } from '../components/cinema/TicketButton'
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

type Reply = {
  id: string
  kind: string
  author_name: string
  text_content: string | null
  reaction: string | null
  audio_url: string | null
  created_at: string
}

const REACTIONS = ['♥', '🥹', '🙏', '😂', '✨']

export function MemoryScreen() {
  const { id } = useParams()
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const recorder = useRecorder()

  const [memory, setMemory] = useState<MemoryData | null>(null)
  const [replies, setReplies] = useState<Reply[]>([])
  const [replyText, setReplyText] = useState('')
  const [shareInfo, setShareInfo] = useState<{ share_url: string; whatsapp_url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    if (!id || !token) return
    api<MemoryData>(`/memories/${id}`, { token })
      .then((res) => {
        setMemory(res)
        setError(null)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open this memory.'))
    api<{ replies: Reply[] }>(`/memories/${id}/replies`, { token })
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

  const sendReaction = async (emoji: string) => {
    if (!id || !token) return
    const form = new FormData()
    form.append('kind', 'reaction')
    form.append('reaction', emoji)
    await api(`/memories/${id}/replies`, { token, form })
    load()
  }

  const sendTextReply = async () => {
    if (!id || !token || !replyText.trim()) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('kind', 'text')
      form.append('text_content', replyText.trim())
      await api(`/memories/${id}/replies`, { token, form })
      setReplyText('')
      load()
    } finally {
      setBusy(false)
    }
  }

  const sendVoiceReply = async () => {
    if (!id || !token || !recorder.blob) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('kind', 'voice')
      form.append('file', recorder.blob, 'reply.webm')
      await api(`/memories/${id}/replies`, { token, form })
      recorder.reset()
      load()
    } finally {
      setBusy(false)
    }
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

          {/* Inline Replies Panel */}
          <aside className="dark-card flex flex-col gap-4 md:col-span-5">
            <div>
              <h2 className="display text-2xl">Reply right here</h2>
              <p className="muted text-xs">Send a reaction, a note, or your own voice.</p>
            </div>

            <div className="flex flex-wrap gap-2">
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => void sendReaction(emoji)}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#0E0F22]/70 text-lg hover:border-[#F2A33A]"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {replies.length === 0 ? (
                <p className="muted text-sm">No replies yet. Be the first to respond.</p>
              ) : (
                replies.map((r) => (
                  <div key={r.id} className="rounded-xl bg-[#0E0F22]/75 px-3 py-2 text-sm">
                    <p className="text-xs font-bold text-[#F2A33A]">{r.author_name}</p>
                    {r.kind === 'reaction' && <p className="text-2xl">{r.reaction}</p>}
                    {r.text_content && <p className="mt-0.5 text-[#F6EFE2]">{r.text_content}</p>}
                    {r.audio_url && <audio className="mt-1.5 w-full" controls src={r.audio_url} />}
                  </div>
                ))
              )}
            </div>

            <div className="grid gap-2 border-t border-[#F6EFE2]/12 pt-3">
              <div className="flex gap-2">
                <input
                  className="field !py-2 !text-sm"
                  placeholder="Write a warm reply…"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
                <button type="button" className="btn !min-h-10 !px-4 !text-xs" disabled={busy || !replyText.trim()} onClick={() => void sendTextReply()}>
                  Send
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={`btn ${recorder.recording ? 'danger' : 'secondary'} !min-h-10 !px-4 !text-xs flex-1`}
                  onClick={() => {
                    if (recorder.recording) recorder.stop()
                    else {
                      recorder.reset()
                      void recorder.start()
                    }
                  }}
                >
                  {recorder.recording ? 'Stop voice reply' : 'Record voice reply'}
                </button>
                {recorder.blob && !recorder.recording && (
                  <button type="button" className="btn !min-h-10 !px-4 !text-xs" disabled={busy} onClick={() => void sendVoiceReply()}>
                    Send voice
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </AppShell>
  )
}
