import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { PosterCard } from '../components/cinema/PosterCard'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { DEMO_FAMILY_NAME, DEMO_ME, DEMO_MEMORIES } from '../demo/demoData'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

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

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function SectionHeading({
  title,
  count,
  tone = 'gold',
  action,
}: {
  title: string
  count?: number
  tone?: 'gold' | 'coral' | 'sage' | 'cream'
  action?: { label: string; to: string }
}) {
  const toneClass =
    tone === 'coral'
      ? 'text-[#F09A88]'
      : tone === 'sage'
        ? 'text-[#96CCA5]'
        : tone === 'cream'
          ? 'text-[#F6EFE2]/82'
          : 'text-[#F6B95E]'

  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <h2 className={`text-[11px] font-bold uppercase tracking-[0.22em] ${toneClass}`}>{title}</h2>
        {typeof count === 'number' && count > 0 && (
          <span className="rounded-full bg-[#F6EFE2]/12 px-2 py-0.5 text-[10px] font-bold text-[#F6EFE2]/85">
            {count}
          </span>
        )}
      </div>
      {action && (
        <Link
          to={action.to}
          className="text-xs font-semibold text-[#F6EFE2]/70 transition-colors hover:text-[#F6B95E]"
        >
          {action.label} →
        </Link>
      )}
    </div>
  )
}

export function HomeScreen() {
  const token = useSession((s) => s.token)
  const clear = useSession((s) => s.clear)
  const reduce = useReducedMotion()
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const startWarp = useUniverseMode((s) => s.startWarp)
  const demoHeardIds = useUniverseMode((s) => s.demoHeardIds)
  const demoUnlockedIds = useUniverseMode((s) => s.demoUnlockedIds)
  const navigate = useNavigate()
  const [data, setData] = useState<HomePayload | null>(null)
  const [error, setError] = useState<string | null>(null)

  const switchUniverse = (target: 'live' | 'demo') => {
    if ((target === 'demo') === isDemo) return
    startWarp(target, () => {
      if (target === 'live' && !token) navigate('/?landing=1')
    })
  }

  const load = useCallback(() => {
    if (isDemo) {
      const demoData: HomePayload = {
        family: { id: 'demo-fam', name: DEMO_FAMILY_NAME },
        me: { id: DEMO_ME.id, name: DEMO_ME.name, relation: DEMO_ME.relation, language: DEMO_ME.language },
        memory_of_the_day: {
          id: 'demo-mem-kanchan',
          title: 'Our favourite evening together',
          kind: 'open',
          status: 'COMPLETE',
          author_name: 'Kanchan',
          photo_url: '/demo/kanchan-deepak.jpg',
          heard: demoHeardIds.includes('demo-mem-kanchan'),
        },
        questions_for_me: [
          {
            id: 'demo-mem-emily',
            title: 'Midnight valley lights',
            question: 'What made you smile most on the Manali road?',
            status: 'ASKED',
            photo_url: '/demo/night-lights.png',
            teller_name: 'Mayank',
            asker_name: 'Emily',
          },
        ],
        new_memories: DEMO_MEMORIES.filter(
          (m) => m.author_id !== DEMO_ME.id && m.unheard && !demoHeardIds.includes(m.id),
        ).map((m) => ({
          id: m.id,
          title: m.title,
          kind: m.kind,
          status: demoUnlockedIds.includes(m.id) ? 'COMPLETE' : m.status,
          author_name: m.author_name,
          photo_url: m.photo_url,
          heard: false,
        })),
        interval_stories: DEMO_MEMORIES.filter(
          (m) => m.kind === 'adhoori' && !demoUnlockedIds.includes(m.id),
        ).map((m) => ({
          id: m.id,
          title: m.title,
          question: m.follow_up || m.title,
          status: 'ADHOORI',
          photo_url: m.photo_url,
          teller_name: m.author_name,
          asker_name: 'Mayank',
        })),
        processing_stories: [],
        completed_stories: DEMO_MEMORIES.filter(
          (m) => m.kind === 'open' || demoUnlockedIds.includes(m.id),
        ).map((m) => ({
          id: m.id,
          title: m.title,
          question: m.title,
          status: 'COMPLETE',
          photo_url: m.photo_url,
          teller_name: m.author_name,
          asker_name: 'Mayank',
        })),
        recent_replies: [
          {
            id: 'dr-1',
            target_type: 'memory',
            target_id: 'demo-mem-kanchan',
            kind: 'reaction',
            text_content: null,
            reaction: '♥',
            author_name: 'Deepak',
          },
          {
            id: 'dr-3',
            target_type: 'memory',
            target_id: 'demo-mem-emily',
            kind: 'voice',
            text_content: 'Sent a 9s voice reply',
            reaction: null,
            author_name: 'Steve',
          },
        ],
        photos: DEMO_MEMORIES.map((m) => ({ id: m.id, url: m.photo_url })),
        unread_notifications: 3,
      }
      setData(demoData)
      setError(null)
      return
    }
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
  }, [isDemo, demoHeardIds, demoUnlockedIds, token, navigate, clear])

  useEffect(() => {
    load()
  }, [load])

  const isEmpty =
    data &&
    !data.memory_of_the_day &&
    data.new_memories.length === 0 &&
    data.interval_stories.length === 0 &&
    data.processing_stories.length === 0 &&
    data.completed_stories.length === 0 &&
    data.questions_for_me.length === 0 &&
    data.recent_replies.length === 0 &&
    data.photos.length === 0

  return (
    <AppShell unreadCount={data?.unread_notifications || 0}>
      {/* Clean, natural header */}
      <section className="flex flex-col justify-between gap-4 border-b border-[#F6EFE2]/10 pb-6 md:flex-row md:items-end">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F6B95E]">
            {data?.family.name || 'Your Aangan'}
          </p>
          <h1 className="display mt-1.5 text-3xl leading-[1.12] text-[#F6EFE2] md:text-[42px]">
            {getGreeting()}
            {data?.me.name ? `, ${data.me.name}` : ''}
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-[#F6EFE2]/72 md:text-[15px]">
            Stories waiting for your ear, and loved ones waiting for a call.
          </p>
        </div>
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2.5 md:w-auto md:flex-nowrap">
          <div
            role="group"
            aria-label="Switch between My World and Demo Universe"
            className="inline-flex h-[52px] shrink-0 items-center gap-1 rounded-full border border-[#F6EFE2]/15 bg-[#121329]/90 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          >
            {(
              [
                { id: 'live', label: 'My World', dot: '#F2A33A' },
                { id: 'demo', label: 'Demo', dot: '#6FD4C5' },
              ] as const
            ).map((opt) => {
              const active = (opt.id === 'demo') === isDemo
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => switchUniverse(opt.id)}
                  className="relative inline-flex h-[42px] items-center gap-2 whitespace-nowrap rounded-full px-4 text-[13px] font-bold leading-none transition-colors"
                  style={{
                    color: active
                      ? opt.id === 'demo'
                        ? '#062024'
                        : '#0E0F22'
                      : 'rgba(246,239,226,0.72)',
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId={reduce ? undefined : 'home-universe-toggle'}
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full"
                      style={{
                        background:
                          opt.id === 'demo'
                            ? 'linear-gradient(180deg, #8DE6D8 0%, #4FBDAE 100%)'
                            : 'linear-gradient(180deg, #F9BE62 0%, #E69329 100%)',
                        boxShadow:
                          opt.id === 'demo'
                            ? '0 2px 14px rgba(111,212,197,0.4)'
                            : '0 2px 14px rgba(242,163,58,0.4)',
                      }}
                    />
                  )}
                  <span
                    className="relative z-10 h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: active ? (opt.id === 'demo' ? '#062024' : '#0E0F22') : opt.dot,
                    }}
                  />
                  <span className="relative z-10">{opt.label}</span>
                </button>
              )
            })}
          </div>
          <TicketButton
            label="Share a memory"
            className="!min-h-[52px] h-[52px] flex-1 shrink-0 whitespace-nowrap px-7 text-[15px] md:w-auto md:flex-none"
            onClick={() => navigate('/share-memory')}
          />
        </div>
      </section>

      {error && (
        <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-[#C84A3A]/45 bg-[#2A1720]/85 px-4 py-3.5">
          <p className="text-sm text-[#F6EFE2]">{error}</p>
          <button type="button" className="btn secondary !min-h-9 !px-4 !text-xs" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {!data && !error && (
        <div className="mt-8 grid gap-5 md:grid-cols-12">
          <div className="h-56 animate-pulse rounded-3xl bg-[#1B1C3A]/70 md:col-span-8" />
          <div className="h-56 animate-pulse rounded-3xl bg-[#1B1C3A]/70 md:col-span-4" />
        </div>
      )}

      {/* First-run / Empty State: Clean, inspiring, zero stacked blank boxes */}
      {data && isEmpty && (
        <div className="mt-7 grid gap-6">
          <div className="grid items-stretch gap-6 md:grid-cols-12">
            {/* Left: Feature Sample Film Card */}
            <div className="group relative overflow-hidden rounded-3xl border border-[#F2A33A]/30 bg-[#0E0F22] shadow-[0_24px_60px_rgba(0,0,0,0.45)] md:col-span-7">
              <img
                src="/sample-wedding.jpg"
                alt="Vintage sepia wedding scene"
                className="sepia h-64 w-full object-cover object-[center_32%] opacity-80 transition-transform duration-700 group-hover:scale-[1.03] md:h-full md:min-h-[300px]"
              />
              <div
                className="absolute inset-0 flex flex-col justify-end p-6 md:p-7"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(14,15,34,0.16) 0%, rgba(14,15,34,0.72) 55%, rgba(14,15,34,0.96) 100%)',
                }}
              >
                <span className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F6B95E]">
                  Start with a preview
                </span>
                <h2 className="display mt-1.5 text-2xl leading-snug text-[#F6EFE2] md:text-3xl">
                  See how a photo becomes a half-told film
                </h2>
                <p className="mt-1.5 max-w-md text-sm text-[#F6EFE2]/78">
                  Listen to a real voice memory pause at its turning point — then unlock the ending with a call.
                </p>
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <Link
                    to="/sample"
                    className="inline-flex h-10 items-center justify-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-5 text-sm font-bold text-[#0E0F22] shadow transition-transform hover:scale-[1.02]"
                  >
                    Play sample film
                  </Link>
                  <Link
                    to="/aangan"
                    className="inline-flex h-10 items-center justify-center rounded-full border border-[#F6EFE2]/30 bg-[#0E0F22]/60 px-5 text-sm font-semibold text-[#F6EFE2] backdrop-blur hover:border-[#F6B95E]"
                  >
                    Explore Aangan
                  </Link>
                </div>
              </div>
            </div>

            {/* Right: Clear 3-step Checklist */}
            <section className="flex flex-col justify-between rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-6 md:col-span-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F6B95E]">
                  Get started in 3 steps
                </p>
                <h2 className="display mt-1 text-2xl text-[#F6EFE2]">Build your circle</h2>

                <ol className="mt-5 grid gap-3">
                  {[
                    {
                      num: '01',
                      title: 'Invite someone dear',
                      sub: 'Send a private link so family or friends get a door in your Aangan.',
                      to: '/account',
                    },
                    {
                      num: '02',
                      title: 'Share a speaking photo',
                      sub: 'Upload a photograph and record what it means in your voice.',
                      to: '/share-memory',
                    },
                    {
                      num: '03',
                      title: 'Talk to unlock endings',
                      sub: 'Adhoori stories wait at the interval until you share a 60-second call.',
                      to: '/universe',
                    },
                  ].map((step) => (
                    <li key={step.num}>
                      <Link
                        to={step.to}
                        className="group flex items-start gap-3.5 rounded-2xl border border-[#F6EFE2]/10 bg-[#0E0F22]/55 p-3.5 transition-colors hover:border-[#F2A33A]/45 hover:bg-[#0E0F22]/85"
                      >
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#F2A33A]/40 bg-[#F2A33A]/12 text-[11px] font-bold text-[#F6B95E]">
                          {step.num}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#F6EFE2] group-hover:text-[#F8C268]">
                            {step.title}
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-[#F6EFE2]/66">{step.sub}</p>
                        </div>
                        <span aria-hidden="true" className="mt-0.5 text-sm text-[#F6EFE2]/35 group-hover:text-[#F6B95E]">
                          →
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          </div>

          {/* Quiet summary row explaining what appears here later */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Shared with you', value: '0', hint: 'Unheard memories' },
              { label: 'At the interval', value: '0', hint: 'Waiting for a call' },
              { label: 'Questions for you', value: '0', hint: 'Asked by family' },
              { label: 'Replies received', value: '0', hint: 'Voice & reactions' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-[#F6EFE2]/10 bg-[#161730]/55 px-4 py-3.5"
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F6EFE2]/55">
                  {stat.label}
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="display text-2xl text-[#F6EFE2]/85">{stat.value}</span>
                  <span className="text-xs text-[#F6EFE2]/48">{stat.hint}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active / Populated Editorial Hub — items-start prevents stretched gaps */}
      {data && !isEmpty && (
        <div className="mt-7 grid items-start gap-7 md:grid-cols-12">
          {/* Left / Main Priority Column */}
          <div className="flex flex-col gap-7 md:col-span-8">
            {/* Memory of the Day Glance */}
            {data.memory_of_the_day && (
              <Link
                to={`/memory/${data.memory_of_the_day.id}`}
                className="group relative flex overflow-hidden rounded-3xl border border-[#F2A33A]/35 bg-[#0E0F22] shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
              >
                {data.memory_of_the_day.photo_url && (
                  <img
                    src={data.memory_of_the_day.photo_url}
                    alt={data.memory_of_the_day.title}
                    className="h-48 w-full object-cover opacity-82 transition-transform duration-500 group-hover:scale-105 md:h-56"
                  />
                )}
                <div
                  className="absolute inset-0 flex flex-col justify-end p-5 md:p-6"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(14,15,34,0.12) 0%, rgba(14,15,34,0.92) 86%)',
                  }}
                >
                  <span className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F6B95E]">
                    Memory of the day
                  </span>
                  <h2 className="display mt-1 text-2xl text-[#F6EFE2] md:text-3xl">
                    {data.memory_of_the_day.title || `From ${data.memory_of_the_day.author_name}`}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#F6EFE2]/78">
                    Tap to listen to {data.memory_of_the_day.author_name}’s voice →
                  </p>
                </div>
              </Link>
            )}

            {/* Shared With You */}
            <section>
              <SectionHeading
                title="Shared with you"
                count={data.new_memories.length}
                tone="gold"
                action={{ label: 'Open Aangan', to: '/aangan' }}
              />
              {data.new_memories.length > 0 ? (
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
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
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-dashed border-[#F6EFE2]/16 bg-[#161730]/60 px-5 py-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-semibold text-[#F6EFE2]">All caught up</p>
                    <p className="mt-0.5 text-xs text-[#F6EFE2]/65">
                      New speaking photos from your circle will appear here.
                    </p>
                  </div>
                  <Link
                    to="/share-memory"
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/60 px-4 text-xs font-semibold text-[#F6EFE2] hover:border-[#F6B95E]"
                  >
                    + Share one
                  </Link>
                </div>
              )}
            </section>

            {/* Paused at the Interval */}
            <section>
              <SectionHeading
                title="Paused at the interval · Waiting for a call"
                count={data.interval_stories.length}
                tone="coral"
              />
              {data.interval_stories.length > 0 ? (
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                  {data.interval_stories.map((s) => (
                    <PosterCard
                      key={s.id}
                      to={isDemo ? `/memory/${s.id}` : `/story/${s.id}`}
                      photo={s.photo_url}
                      title={s.title || s.question}
                      status={s.status}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-dashed border-[#E08672]/35 bg-[#1C1629]/55 px-5 py-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-semibold text-[#F6EFE2]">No stories paused right now</p>
                    <p className="mt-0.5 text-xs text-[#F6EFE2]/65">
                      Half-told stories unlock their ending after a 60-second call together.
                    </p>
                  </div>
                  <Link
                    to="/sample"
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-[#E08672]/40 bg-[#0E0F22]/60 px-4 text-xs font-semibold text-[#F4B3A4] hover:border-[#F4B3A4]"
                  >
                    Sample film
                  </Link>
                </div>
              )}
            </section>

            {/* Completed Stories (only when present) */}
            {data.completed_stories.length > 0 && (
              <section>
                <SectionHeading
                  title="Completed films"
                  count={data.completed_stories.length}
                  tone="sage"
                />
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                  {data.completed_stories.map((s) => (
                    <PosterCard
                      key={s.id}
                      to={isDemo ? `/memory/${s.id}` : `/story/${s.id}`}
                      photo={s.photo_url}
                      title={s.title || s.question}
                      status={s.status}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Processing Stories (only when present) */}
            {data.processing_stories.length > 0 && (
              <section>
                <SectionHeading
                  title="Preparing your stories"
                  count={data.processing_stories.length}
                  tone="cream"
                />
                <div className="grid gap-2.5">
                  {data.processing_stories.map((s) => (
                    <Link
                      key={s.id}
                      to={`/story/${s.id}`}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#F6EFE2]/12 bg-[#161730]/80 px-4 py-3 text-sm hover:border-[#F2A33A]/45"
                    >
                      <span className="truncate font-medium text-[#F6EFE2]">{s.title || s.question}</span>
                      <span className="shrink-0 rounded-full bg-[#F2A33A]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#F6B95E]">
                        {s.status === 'FAILED' ? 'Retry needed' : 'Editing'}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Right / Side Tasks & Circle Column */}
          <aside className="flex flex-col gap-5 md:col-span-4">
            {/* Questions Waiting For You */}
            <section className="rounded-2xl border border-[#F6EFE2]/12 bg-[#161730]/85 p-5">
              <SectionHeading
                title="Questions for you"
                count={data.questions_for_me.length}
                tone="gold"
              />
              {data.questions_for_me.length > 0 ? (
                <ul className="grid gap-2.5">
                  {data.questions_for_me.map((q) => (
                    <li key={q.id}>
                      <Link
                        to={isDemo ? `/memory/${q.id}` : `/story/${q.id}`}
                        className="block rounded-xl border border-[#F6EFE2]/8 bg-[#0E0F22]/75 px-3.5 py-3 text-sm transition-colors hover:border-[#F2A33A]/45"
                      >
                        <p className="font-semibold text-[#F6EFE2]">{q.question}</p>
                        <p className="mt-1 text-xs text-[#F6B95E]">Asked by {q.asker_name}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[#F6EFE2]/62">No unanswered questions right now.</p>
              )}
            </section>

            {/* Replies Received */}
            <section className="rounded-2xl border border-[#F6EFE2]/12 bg-[#161730]/85 p-5">
              <SectionHeading
                title="Replies received"
                count={data.recent_replies.length}
                tone="sage"
              />
              {data.recent_replies.length > 0 ? (
                <ul className="grid gap-2.5">
                  {data.recent_replies.map((r) => (
                    <li key={r.id}>
                      <Link
                        to={r.target_type === 'memory' ? `/memory/${r.target_id}` : `/story/${r.target_id}`}
                        className="block rounded-xl border border-[#F6EFE2]/8 bg-[#0E0F22]/75 px-3.5 py-3 text-sm transition-colors hover:border-[#96CCA5]/45"
                      >
                        <p className="font-semibold text-[#F6EFE2]">
                          {r.author_name}{' '}
                          {r.kind === 'reaction' ? r.reaction : r.kind === 'voice' ? 'sent a voice reply' : 'replied'}
                        </p>
                        {r.text_content && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-[#F6EFE2]/62">{r.text_content}</p>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[#F6EFE2]/62">Voice replies and reactions will show up here.</p>
              )}
            </section>

            {/* Family Photos (strictly photos) */}
            <section className="rounded-2xl border border-[#F6EFE2]/12 bg-[#161730]/85 p-5">
              <SectionHeading
                title="Family photos"
                count={data.photos.length}
                tone="cream"
              />
              {data.photos.length > 0 ? (
                <div className="grid grid-cols-4 gap-2">
                  {data.photos.slice(0, 8).map((p) => (
                    <Link
                      key={p.id}
                      to={isDemo ? `/memory/${p.id}` : `/photo/${p.id}`}
                      className="aspect-square overflow-hidden rounded-xl border border-[#F6EFE2]/18 transition-transform hover:scale-[1.03]"
                    >
                      <img src={p.url} alt="" className="h-full w-full object-cover" />
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#F6EFE2]/62">
                  Tag loved ones on a photo to ask them about the moment.
                </p>
              )}
            </section>

            {/* Separate, clear Heirloom & Invite Cards */}
            <section className="rounded-2xl border border-[#F6EFE2]/12 bg-[#161730]/85 p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F6B95E]">
                Heirloom Vault · Document AI
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#F6EFE2]/74">
                Scan old handwritten letters, wedding cards, or album notes and listen aloud in any language.
              </p>
              <Link
                to="/heirlooms"
                className="mt-3.5 inline-flex h-10 w-full items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/70 text-xs font-bold text-[#F6EFE2] transition-colors hover:border-[#F2A33A]"
              >
                Open Heirloom Archive →
              </Link>
            </section>

            <section className="rounded-2xl border border-[#F2A33A]/25 bg-gradient-to-br from-[#231D3F]/90 to-[#14152B]/90 p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F6B95E]">
                Grow your circle
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#F6EFE2]/78">
                Invite family or close friends so they each get a glowing door inside your Aangan.
              </p>
              <Link
                to="/account"
                className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-full border border-[#F2A33A]/50 bg-[#F2A33A]/12 text-xs font-bold text-[#F8C268] transition-colors hover:bg-[#F2A33A]/22"
              >
                + Invite loved ones
              </Link>
            </section>
          </aside>
        </div>
      )}
    </AppShell>
  )
}
