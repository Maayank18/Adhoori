import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { PosterCard } from '../components/cinema/PosterCard'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'

type MemoryItem = {
  id: string
  title: string
  kind: string
  status: string
  author_name: string
  photo_url: string | null
  heard: boolean
}

type StoryItem = {
  id: string
  title: string | null
  question: string
  status: string
  photo_url: string | null
  teller_name: string
  asker_name: string
}

type ReplyItem = {
  id: string
  target_type: string
  target_id: string
  kind: string
  text_content: string | null
  reaction: string | null
  author_name: string
}

type HomePayload = {
  family: { id: string; name: string }
  me: { id: string; name: string; relation: string; language: string }
  memory_of_the_day: MemoryItem | null
  questions_for_me: StoryItem[]
  new_memories: MemoryItem[]
  interval_stories: StoryItem[]
  processing_stories: StoryItem[]
  completed_stories: StoryItem[]
  recent_replies: ReplyItem[]
  photos: { id: string; url: string }[]
  unread_notifications: number
}

export function HomeScreen() {
  const token = useSession((s) => s.token)
  const clear = useSession((s) => s.clear)
  const navigate = useNavigate()
  const [data, setData] = useState<HomePayload | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!token) {
      navigate('/')
      return
    }
    api<HomePayload>('/home', { token })
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Could not load your home.'
        if (msg.toLowerCase().includes('session') || msg.toLowerCase().includes('token')) {
          clear()
          navigate('/')
          return
        }
        setError(msg)
      })
  }, [token, navigate, clear])

  useEffect(() => {
    load()
  }, [load])

  return (
    <AppShell unreadCount={data?.unread_notifications || 0}>
      {/* Calm Header + Single Main Action */}
      <section className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.26em] text-[#F2A33A]">
            {data?.family.name || 'Your Aangan'}
          </p>
          <h1 className="display mt-1 text-3xl leading-tight md:text-4xl">
            What needs my heart today{data?.me.name ? `, ${data.me.name}` : ''}?
          </h1>
          <p className="muted mt-1 text-sm">Quiet reminders of who has something waiting to share.</p>
        </div>
        <div className="flex w-full gap-2 md:w-auto md:shrink-0">
          <TicketButton
            label="Share a memory"
            className="md:w-52"
            onClick={() => navigate('/share-memory')}
          />
        </div>
      </section>

      {error && (
        <div className="dark-card mt-5 flex items-center justify-between gap-3">
          <p className="text-sm text-[#F6EFE2]">{error}</p>
          <button type="button" className="btn secondary !min-h-9 !px-4 !text-xs" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {!data && !error && <p className="muted mt-10 text-center">Gathering your memories…</p>}

      {data && (
        <div className="mt-6 grid gap-6 md:grid-cols-12">
          {/* Left / Main Priority Column */}
          <div className="grid gap-6 md:col-span-8">
            {/* Memory of the Day Glance */}
            {data.memory_of_the_day && (
              <Link
                to={`/memory/${data.memory_of_the_day.id}`}
                className="group relative flex overflow-hidden rounded-3xl border border-[#F2A33A]/35 bg-[#0E0F22] shadow-2xl"
              >
                {data.memory_of_the_day.photo_url && (
                  <img
                    src={data.memory_of_the_day.photo_url}
                    alt={data.memory_of_the_day.title}
                    className="h-44 w-full object-cover opacity-80 transition-transform duration-500 group-hover:scale-105 md:h-52"
                  />
                )}
                <div
                  className="absolute inset-0 flex flex-col justify-end p-5"
                  style={{
                    background: 'linear-gradient(180deg, rgba(14,15,34,0.12) 0%, rgba(14,15,34,0.92) 85%)',
                  }}
                >
                  <span className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F2A33A]">
                    Memory of the day
                  </span>
                  <h2 className="display mt-1 text-2xl text-[#F6EFE2] md:text-3xl">
                    {data.memory_of_the_day.title || `From ${data.memory_of_the_day.author_name}`}
                  </h2>
                  <p className="text-xs text-[#F6EFE2]/75">
                    Tap to listen to {data.memory_of_the_day.author_name}’s voice →
                  </p>
                </div>
              </Link>
            )}

            {/* New Memories Shared With Me */}
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-[0.24em] text-[#F2A33A]">
                  New memories shared with me
                </h2>
                <Link to="/aangan" className="text-xs text-[#F6EFE2]/70 underline">
                  Open Aangan
                </Link>
              </div>
              {data.new_memories.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {data.new_memories.map((m) => (
                    <PosterCard
                      key={m.id}
                      to={`/memory/${m.id}`}
                      photo={m.photo_url}
                      title={m.title || `From ${m.author_name}`}
                      status={m.kind === 'adhoori' && m.status !== 'COMPLETE' ? 'ADHOORI' : 'COMPLETE'}
                    />
                  ))}
                </div>
              ) : (
                <div className="dark-card flex flex-col justify-between gap-3 border-dashed border-[#F6EFE2]/18 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-semibold text-[#F6EFE2]">No unread speaking photos</p>
                    <p className="muted mt-0.5 text-xs">
                      When family or friends record a photo for you, it will glow right here.
                    </p>
                  </div>
                  <Link
                    to="/share-memory"
                    className="btn secondary !min-h-9 shrink-0 !px-4 !text-xs inline-flex items-center justify-center"
                  >
                    + Share one
                  </Link>
                </div>
              )}
            </section>

            {/* Stories at the Interval (Waiting for a Call) */}
            <section>
              <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-[#8E2F2A]">
                At the interval · Waiting for a call
              </h2>
              {data.interval_stories.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {data.interval_stories.map((s) => (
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
                <div className="dark-card flex flex-col justify-between gap-3 border-dashed border-[#8E2F2A]/40 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-semibold text-[#F6EFE2]">No stories paused at an interval</p>
                    <p className="muted mt-0.5 text-xs">
                      Half-told stories unlock their ending once you spend 60 seconds together on a call.
                    </p>
                  </div>
                  <Link
                    to="/sample"
                    className="btn secondary !min-h-9 shrink-0 !px-4 !text-xs inline-flex items-center justify-center"
                  >
                    Try sample
                  </Link>
                </div>
              )}
            </section>
          </div>

          {/* Right / Tasks & Conversations Column */}
          <div className="grid content-start gap-5 md:col-span-4">
            {/* Questions Waiting For My Answer */}
            <section className="dark-card">
              <h2 className="text-xs font-bold uppercase tracking-[0.24em] text-[#F2A33A]">
                Questions waiting for you
              </h2>
              {data.questions_for_me.length > 0 ? (
                <ul className="mt-3 grid gap-2">
                  {data.questions_for_me.map((q) => (
                    <li key={q.id}>
                      <Link
                        to={`/story/${q.id}`}
                        className="block rounded-xl bg-[#0E0F22]/75 px-3 py-2.5 text-sm hover:bg-[#0E0F22]"
                      >
                        <p className="font-semibold text-[#F6EFE2]">{q.question}</p>
                        <p className="mt-0.5 text-xs text-[#F2A33A]">Asked by {q.asker_name}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted mt-2 text-sm">No unanswered questions right now.</p>
              )}
            </section>

            {/* Voice & Text Replies Received */}
            <section className="dark-card">
              <h2 className="text-xs font-bold uppercase tracking-[0.24em] text-[#5E8C6A]">
                Replies received
              </h2>
              {data.recent_replies.length > 0 ? (
                <ul className="mt-3 grid gap-2">
                  {data.recent_replies.map((r) => (
                    <li key={r.id}>
                      <Link
                        to={r.target_type === 'memory' ? `/memory/${r.target_id}` : `/story/${r.target_id}`}
                        className="block rounded-xl bg-[#0E0F22]/75 px-3 py-2.5 text-sm hover:bg-[#0E0F22]"
                      >
                        <p className="font-semibold text-[#F6EFE2]">
                          {r.author_name}{' '}
                          {r.kind === 'reaction' ? r.reaction : r.kind === 'voice' ? 'sent a voice reply' : 'replied'}
                        </p>
                        {r.text_content && <p className="muted mt-0.5 line-clamp-1 text-xs">{r.text_content}</p>}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted mt-2 text-sm">Replies from your dearest people will appear here.</p>
              )}
            </section>

            {/* Quick Links: Photos, Invite, Sample */}
            <section className="dark-card">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-[0.24em] text-[#F6EFE2]/70">
                  Family photos
                </h2>
                <Link to="/account" className="text-xs text-[#F2A33A] underline">
                  + Invite
                </Link>
              </div>
              {data.photos.length > 0 ? (
                <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                  {data.photos.map((p) => (
                    <Link
                      key={p.id}
                      to={`/photo/${p.id}`}
                      className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#F6EFE2]/20"
                    >
                      <img src={p.url} alt="" className="h-full w-full object-cover" />
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="muted mt-2 text-sm">Share a photo to tag loved ones and ask a story.</p>
              )}
              <Link to="/sample" className="btn secondary mt-4 block text-center !min-h-10 !py-2 !text-xs">
                Hear the sample film
              </Link>
            </section>
          </div>
        </div>
      )}
    </AppShell>
  )
}
