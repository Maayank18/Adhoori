import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { CinemaPortalViewer } from '../components/cinema/CinemaPortalViewer'
import { TicketButton } from '../components/cinema/TicketButton'
import { VoiceThread, type ThreadReply, type VoiceReplyTranslation } from '../components/cinema/VoiceThread'
import { AppShell } from '../components/layout/AppShell'
import { DEMO_ME, DEMO_MEMBERS, DEMO_MEMORIES, DEMO_SEED_REPLIES } from '../demo/demoData'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

type Circle = 'family' | 'friends' | 'others'

type RoomPayload = {
  person: { id: string; name: string; relation: string; language: string; circle: Circle; avatar?: string }
  memories: {
    id: string
    author_id?: string
    author_name?: string
    title: string
    kind: string
    status: string
    photo_url: string | null
    heard: boolean
    audio_url?: string | null
    peaks?: number[]
    language?: string
    transcript?: string | null
    translations?: VoiceReplyTranslation[]
    story_id?: string | null
    created_at?: string
  }[]
  shared_stories: { id: string; title: string | null; question: string; status: string; photo_url: string | null }[]
  call_story_id: string | null
  unread_notifications: number
}

const CIRCLE_COLOR: Record<Circle, string> = {
  family: '#F2A33A',
  friends: '#6FA980',
  others: '#C8A9E0',
}

export function PersonRoomScreen() {
  const { memberId } = useParams()
  const token = useSession((s) => s.token)
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const demoReplies = useUniverseMode((s) => s.demoReplies)
  const addDemoReply = useUniverseMode((s) => s.addDemoReply)
  const demoHeardIds = useUniverseMode((s) => s.demoHeardIds)
  const demoUnlockedIds = useUniverseMode((s) => s.demoUnlockedIds)
  const navigate = useNavigate()

  const [room, setRoom] = useState<RoomPayload | null>(null)
  const [voiceReplies, setVoiceReplies] = useState<ThreadReply[]>([])
  const [cinemaMemoryId, setCinemaMemoryId] = useState<string | null | 'OPEN_FIRST'>(null)
  const [error, setError] = useState<string | null>(null)

  const loadReplies = useCallback(() => {
    if (isDemo && memberId) {
      const bucket = `room:${memberId}`
      setVoiceReplies([...(DEMO_SEED_REPLIES[bucket] || []), ...(demoReplies[bucket] || [])])
      return
    }
    if (!token || !memberId) return
    api<{ replies: ThreadReply[] }>(`/aangan/rooms/${memberId}/replies`, { token })
      .then((res) => setVoiceReplies(res.replies))
      .catch(() => undefined)
  }, [isDemo, demoReplies, token, memberId])

  const load = useCallback(() => {
    if (isDemo && memberId) {
      const person = DEMO_MEMBERS.find((m) => m.id === memberId) || DEMO_ME
      const mems = DEMO_MEMORIES.filter((m) => m.author_id === person.id)
      const callMem = mems.find((m) => m.kind === 'adhoori' && !demoUnlockedIds.includes(m.id))
      setRoom({
        person: {
          id: person.id,
          name: person.name,
          relation: person.relation,
          language: person.language,
          circle: person.circle,
          avatar: person.avatar,
        },
        memories: mems.map((m) => ({
          id: m.id,
          author_id: m.author_id,
          author_name: m.author_name,
          title: m.title,
          kind: m.kind,
          status: demoUnlockedIds.includes(m.id) ? 'COMPLETE' : m.status,
          photo_url: m.photo_url,
          heard: demoHeardIds.includes(m.id) || !m.unheard,
          audio_url: m.audio_url,
          peaks: m.peaks,
          language: m.language,
          transcript: m.transcript_original,
          translations: m.translations,
          created_at: '2026-12-26T08:00:00Z',
        })),
        shared_stories: mems.map((m) => ({
          id: m.id,
          title: m.title,
          question: m.follow_up || m.title,
          status: demoUnlockedIds.includes(m.id) ? 'COMPLETE' : m.status,
          photo_url: m.photo_url,
        })),
        call_story_id: callMem?.id || null,
        unread_notifications: 0,
      })
      setError(null)
      loadReplies()
      return
    }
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
  }, [isDemo, demoHeardIds, demoUnlockedIds, token, memberId, navigate, loadReplies])

  useEffect(() => {
    load()
  }, [load])

  // Gentle visibility-aware live polling so messages & speaking photos sync automatically on both devices!
  useEffect(() => {
    if (isDemo || !token || !memberId) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadReplies()
        load()
      }
    }, 6000)
    return () => window.clearInterval(timer)
  }, [isDemo, token, memberId, loadReplies, load])

  const changeCircle = async (circle: Circle) => {
    if (isDemo) {
      setRoom((prev) => (prev ? { ...prev, person: { ...prev.person, circle } } : prev))
      return
    }
    if (!token || !memberId || !room) return
    await api(`/aangan/relationships/${memberId}`, {
      token,
      method: 'PUT',
      body: { circle, relation_label: room.person.relation },
    })
    load()
  }

  // Merge both sides' speaking photos + voice replies chronologically so conversation stays alive!
  const combinedReplies = useMemo<ThreadReply[]>(() => {
    if (!room) return voiceReplies
    const photoCards: ThreadReply[] = room.memories
      .filter((m) => m.photo_url)
      .map((m) => ({
        id: `mem-${m.id}`,
        memoryId: m.id,
        kind: 'photo',
        author_id: m.author_id || room.person.id,
        author_name: m.author_name || room.person.name,
        text_content: m.title || 'Speaking photo',
        reaction: null,
        photo_url: m.photo_url,
        audio_url: m.audio_url || null,
        peaks: m.peaks,
        language: m.language || room.person.language || 'hi-IN',
        transcript: m.transcript || null,
        translations: m.translations || [],
        same_language: true,
        created_at: m.created_at || '2026-12-26T08:00:00Z',
      }))
    return [...photoCards, ...voiceReplies].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    )
  }, [room, voiceReplies])

  const sendRoomPhoto = async (photoFile: File, audioBlob: Blob | null) => {
    if (!token || !room) return
    const form = new FormData()
    form.append('photo', photoFile)
    if (audioBlob) form.append('audio', audioBlob, 'speaking-photo.webm')
    form.append('title', audioBlob ? 'Speaking photo' : 'Shared photo')
    form.append('kind', 'open')
    form.append('visibility', 'selected')
    form.append('member_ids', JSON.stringify([room.person.id]))
    await api('/memories', { token, form })
  }

  return (
    <AppShell unreadCount={room?.unread_notifications || 0}>
      {/* Re-open any speaking photo right inside the 35mm Cinema Double-Door Viewer */}
      {room && (
        <CinemaPortalViewer
          open={cinemaMemoryId !== null}
          personId={room.person.id}
          personName={room.person.name}
          personRelation={room.person.relation}
          circleColor={CIRCLE_COLOR[room.person.circle]}
          initialMemoryId={cinemaMemoryId === 'OPEN_FIRST' ? null : cinemaMemoryId}
          onClose={() => setCinemaMemoryId(null)}
          onOpenChat={() => setCinemaMemoryId(null)}
          onOpenCall={(memId) => navigate(`/story/${memId}/call`)}
        />
      )}

      <div className="mb-3 flex items-center justify-between gap-2">
        <Link to="/aangan" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F6EFE2]/75 hover:text-[#F8C268]">
          ← Back to Aangan
        </Link>
        {room && room.memories.length > 0 && (
          <button
            type="button"
            onClick={() => setCinemaMemoryId('OPEN_FIRST')}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#F2A33A]/45 bg-[#F2A33A]/12 px-3.5 text-xs font-bold text-[#F8C268] transition-colors hover:bg-[#F2A33A] hover:text-[#0E0F22]"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3" aria-hidden="true">
              <path d="M7 5.5v13l11-6.5-11-6.5Z" />
            </svg>
            Watch in 35mm Film Mode
          </button>
        )}
      </div>

      {error && <p className="dark-card mt-4 text-center">{error}</p>}
      {!room && !error && <p className="muted mt-10 text-center">Opening door…</p>}

      {room && (
        <div className="grid gap-5">
          {/* Compact Arched Header */}
          <header className="flex flex-col justify-between gap-4 rounded-[26px] border-2 border-dashed border-[#F2A33A]/30 bg-[#15162E]/88 p-4 shadow-xl md:flex-row md:items-center md:p-5">
            <div className="flex items-center gap-4">
              <div
                className="relative flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-t-[36px] rounded-b-lg border-2 bg-[#0E0F22]"
                style={{
                  borderColor: CIRCLE_COLOR[room.person.circle],
                  boxShadow: `0 0 26px ${CIRCLE_COLOR[room.person.circle]}44`,
                }}
              >
                {room.person.avatar ? (
                  <img src={room.person.avatar} alt={room.person.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="display text-3xl text-[#F6EFE2]">{room.person.name.charAt(0).toUpperCase()}</span>
                )}
              </div>
              <div>
                <h1 className="display text-3xl leading-tight text-[#F6EFE2]">{room.person.name}</h1>
                <p className="text-xs capitalize text-[#F6EFE2]/68">{room.person.relation}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(['family', 'friends', 'others'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => void changeCircle(c)}
                      className="rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize transition-colors"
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

            <div className="flex flex-wrap items-center gap-2">
              {room.call_story_id && (
                <TicketButton
                  label={`Call ${room.person.name}`}
                  className="!min-h-11 h-11 w-auto px-5 text-sm"
                  onClick={() => {
                    if (isDemo) setCinemaMemoryId(room.call_story_id!)
                    else navigate(`/story/${room.call_story_id}/call`)
                  }}
                />
              )}
              <Link
                to={`/universe?person=${room.person.id}`}
                className="inline-flex h-11 items-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/75 px-4 text-xs font-semibold text-[#F6EFE2] hover:border-[#F2A33A]"
              >
                Universe
              </Link>
            </div>
          </header>

          {/* Main Doodle Scrapbook Voice + Photo Chat */}
          <div data-tour="room-chat">
          <VoiceThread
            doodle
            allowPhotos
            isLive={!isDemo && Boolean(token)}
            endpoint={`/aangan/rooms/${room.person.id}/replies`}
            replies={combinedReplies}
            title={`Scrapbook chat with ${room.person.name}`}
            subtitle={
              isDemo
                ? `Tap any Polaroid for 35mm film mode, or drop a voice note / photo below.`
                : 'Speaking photos & voice notes stay saved privately between you two — switch language on any message.'
            }
            emptyText={`Send ${room.person.name} a voice note or speaking photo to start your scrapbook.`}
            onRefresh={() => {
              loadReplies()
              load()
            }}
            onSendPhoto={isDemo ? undefined : sendRoomPhoto}
            onLocalSend={isDemo ? (reply) => addDemoReply(`room:${room.person.id}`, reply) : undefined}
            onPhotoClick={(photoUrl) => {
              const matched = room.memories.find((m) => m.photo_url === photoUrl)
              if (matched) setCinemaMemoryId(matched.id)
            }}
            onReplyUpdate={(replyId, tr) => {
              setVoiceReplies((prev) => prev.map((r) => (r.id === replyId ? { ...r, translated: tr } : r)))
            }}
          />
          </div>
        </div>
      )}
    </AppShell>
  )
}
