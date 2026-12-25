import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'

type UniverseMemory = {
  id: string
  title: string
  kind: string
  status: string
  photo_url: string | null
  audio_url: string | null
  peaks: number[]
  cloned: boolean
  heard: boolean
  story_id: string | null
}

type UniversePerson = {
  id: string
  name: string
  relation: string
  memories: UniverseMemory[]
}

export function UniverseScreen() {
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const [params] = useSearchParams()

  const [people, setPeople] = useState<UniversePerson[]>([])
  const [unread, setUnread] = useState(0)
  const [personIdx, setPersonIdx] = useState(0)
  const [memIdx, setMemIdx] = useState(0)
  const [dir, setDir] = useState<'left' | 'right' | 'up' | 'down'>('left')
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!token) {
      navigate('/')
      return
    }
    api<{ people: UniversePerson[]; unread_notifications: number }>('/universe', { token })
      .then((res) => {
        setPeople(res.people)
        setUnread(res.unread_notifications)
        const targetPerson = params.get('person')
        if (targetPerson) {
          const pIndex = res.people.findIndex((p) => p.id === targetPerson)
          if (pIndex >= 0) {
            setPersonIdx(pIndex)
            const targetMem = params.get('memory')
            if (targetMem) {
              const mIndex = res.people[pIndex].memories.findIndex((m) => m.id === targetMem)
              if (mIndex >= 0) setMemIdx(mIndex)
            }
          }
        }
        setLoaded(true)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not open the Memory Universe.')
        setLoaded(true)
      })
  }, [token, navigate, params])

  const person = people[personIdx]
  const memory = person?.memories[memIdx]

  const nextMemory = useCallback(() => {
    if (!person) return
    if (memIdx < person.memories.length - 1) {
      setDir('left')
      setMemIdx((i) => i + 1)
    }
  }, [person, memIdx])

  const prevMemory = useCallback(() => {
    if (memIdx > 0) {
      setDir('right')
      setMemIdx((i) => i - 1)
    }
  }, [memIdx])

  const nextPerson = useCallback(() => {
    if (personIdx < people.length - 1) {
      setDir('up')
      setPersonIdx((i) => i + 1)
      setMemIdx(0)
    }
  }, [personIdx, people.length])

  const prevPerson = useCallback(() => {
    if (personIdx > 0) {
      setDir('down')
      setPersonIdx((i) => i - 1)
      setMemIdx(0)
    }
  }, [personIdx])

  // Keyboard arrow navigation for laptops
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') nextMemory()
      else if (e.key === 'ArrowLeft') prevMemory()
      else if (e.key === 'ArrowDown') nextPerson()
      else if (e.key === 'ArrowUp') prevPerson()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nextMemory, prevMemory, nextPerson, prevPerson])

  const initialOffset = reduce
    ? { opacity: 0 }
    : dir === 'left'
      ? { opacity: 0, x: 48, scale: 0.96 }
      : dir === 'right'
        ? { opacity: 0, x: -48, scale: 0.96 }
        : dir === 'up'
          ? { opacity: 0, y: 48, scale: 0.96 }
          : { opacity: 0, y: -48, scale: 0.96 }

  return (
    <AppShell unreadCount={unread} fullBleed>
      <div className="relative flex min-h-[calc(100dvh-132px)] flex-col items-center justify-center overflow-hidden px-4 py-5 md:min-h-[calc(100dvh-76px)]">
        {/* Soft parallax atmospheric backdrop */}
        {memory?.photo_url && (
          <img
            src={memory.photo_url}
            alt=""
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 h-full w-full scale-110 object-cover opacity-20 blur-2xl transition-opacity duration-500"
          />
        )}

        {!loaded && <p className="muted relative z-10">Travelling into your Memory Universe…</p>}
        {error && <p className="dark-card relative z-10">{error}</p>}

        {loaded && people.length === 0 && !error && (
          <div className="dark-card relative z-10 max-w-md text-center">
            <h1 className="display text-3xl">Your Universe is waiting</h1>
            <p className="muted mt-2 text-sm">
              Share your first speaking photo to begin travelling between worlds and voices.
            </p>
            <Link to="/share-memory" className="btn mt-5 inline-flex">
              Share a speaking photo
            </Link>
          </div>
        )}

        {person && memory && (
          <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-3">
            {/* Person indicator */}
            <div className="flex w-full items-center justify-between text-xs text-[#F6EFE2]/80">
              <button
                type="button"
                disabled={personIdx === 0}
                onClick={prevPerson}
                className="rounded-full border border-[#F6EFE2]/20 bg-[#0E0F22]/70 px-3 py-1 disabled:opacity-30"
              >
                ↑ Prev person
              </button>
              <Link to={`/aangan/${person.id}`} className="font-bold text-[#F2A33A]">
                {person.name} · {personIdx + 1}/{people.length}
              </Link>
              <button
                type="button"
                disabled={personIdx >= people.length - 1}
                onClick={nextPerson}
                className="rounded-full border border-[#F6EFE2]/20 bg-[#0E0F22]/70 px-3 py-1 disabled:opacity-30"
              >
                ↓ Next
              </button>
            </div>

            {/* Swipeable World Card (Left/Right = memories, Up/Down = people) */}
            <AnimatePresence mode="wait">
              <motion.article
                key={`${person.id}-${memory.id}`}
                initial={initialOffset}
                animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: reduce ? 0.18 : 0.3, ease: [0.2, 0.8, 0.2, 1] }}
                drag={reduce ? false : true}
                dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
                dragElastic={0.28}
                onDragEnd={(_, info) => {
                  if (Math.abs(info.offset.x) > Math.abs(info.offset.y)) {
                    if (info.offset.x < -60) nextMemory()
                    else if (info.offset.x > 60) prevMemory()
                  } else {
                    if (info.offset.y < -60) nextPerson()
                    else if (info.offset.y > 60) prevPerson()
                  }
                }}
                className="w-full cursor-grab overflow-hidden rounded-[28px] border border-[#F2A33A]/35 bg-[#0E0F22]/92 shadow-[0_28px_60px_rgba(0,0,0,0.55)] active:cursor-grabbing"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
                  {memory.photo_url && (
                    <img
                      src={memory.photo_url}
                      alt={memory.title}
                      draggable={false}
                      className={`h-full w-full object-cover ${
                        memory.kind === 'adhoori' && memory.status !== 'COMPLETE' ? 'sepia' : ''
                      }`}
                    />
                  )}
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 p-4 pt-12"
                    style={{ background: 'linear-gradient(180deg, transparent, rgba(14,15,34,0.92))' }}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F2A33A]">
                      {person.name} · {memIdx + 1} of {person.memories.length}
                    </p>
                    <h2 className="display mt-0.5 text-2xl text-[#F6EFE2]">{memory.title}</h2>
                  </div>
                </div>

                <div className="grid gap-3 p-4">
                  {/* Never autoplay before a tap */}
                  {memory.audio_url && (
                    <ReelPlayer
                      src={memory.audio_url}
                      peaks={memory.peaks}
                      onPlayingChange={(playing) => {
                        if (playing && token && !memory.heard) {
                          void api(`/memories/${memory.id}/heard`, { token, method: 'POST' }).catch(() => undefined)
                        }
                      }}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link to={`/memory/${memory.id}`} className="btn secondary !min-h-10 !px-4 !text-xs inline-flex items-center">
                      Open &amp; Reply
                    </Link>
                    {memory.kind === 'adhoori' && memory.story_id && memory.status !== 'COMPLETE' && (
                      <Link to={`/story/${memory.story_id}/call`} className="btn !min-h-10 !px-4 !text-xs inline-flex items-center">
                        Call to unlock
                      </Link>
                    )}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        aria-label="Previous memory"
                        disabled={memIdx === 0}
                        onClick={prevMemory}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A] disabled:opacity-30"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label="Next memory"
                        disabled={memIdx >= person.memories.length - 1}
                        onClick={nextMemory}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A] disabled:opacity-30"
                      >
                        →
                      </button>
                    </div>
                  </div>
                </div>
              </motion.article>
            </AnimatePresence>

            <p className="muted text-center text-[11px]">
              Swipe or use arrow keys: ← → memories · ↑ ↓ people
            </p>
          </div>
        )}
      </div>
    </AppShell>
  )
}
