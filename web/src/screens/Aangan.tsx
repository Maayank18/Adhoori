import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { Sheet } from '../components/cinema/Sheet'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'

type Circle = 'family' | 'friends' | 'others'

type MeshNode = {
  id: string
  name: string
  relation: string
  language: string
  circle: Circle
  memory_count: number
  unheard_memories: number
  waiting_stories: number
  pending_questions: number
  glow_count: number
  glow: boolean
}

type MeshPayload = {
  family_name: string
  me: { id: string; name: string; relation: string; language: string }
  nodes: MeshNode[]
  unread_notifications: number
}

const CIRCLE_COLOR: Record<Circle, string> = {
  family: '#F2A33A',
  friends: '#5E8C6A',
  others: '#C8A9E0',
}

function layoutNodes(nodes: MeshNode[]) {
  const byCircle: Record<Circle, MeshNode[]> = { family: [], friends: [], others: [] }
  for (const n of nodes) byCircle[n.circle].push(n)

  const placed: Array<MeshNode & { x: number; y: number }> = []
  const rings: Array<{ circle: Circle; baseRadius: number; startAngle: number; cap: number }> = [
    { circle: 'family', baseRadius: 155, startAngle: -Math.PI / 2, cap: 8 },
    { circle: 'friends', baseRadius: 245, startAngle: -Math.PI / 3, cap: 12 },
    { circle: 'others', baseRadius: 325, startAngle: -Math.PI / 4, cap: 16 },
  ]

  for (const cfg of rings) {
    const group = byCircle[cfg.circle]
    if (!group.length) continue
    group.forEach((node, idx) => {
      const tier = Math.floor(idx / cfg.cap)
      const inTier = Math.min(cfg.cap, group.length - tier * cfg.cap)
      const posInTier = idx % cfg.cap
      const radius = cfg.baseRadius + tier * 88
      const angle = cfg.startAngle + (posInTier / Math.max(1, inTier)) * Math.PI * 2 + tier * 0.35
      placed.push({
        ...node,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
      })
    })
  }
  return placed
}

export function AanganScreen() {
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const recorder = useRecorder()

  const [mesh, setMesh] = useState<MeshPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | Circle>('all')
  const [viewMode, setViewMode] = useState<'mesh' | 'list'>('mesh')

  // Pan & zoom state for the mesh canvas
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  })
  const [voiceNote, setVoiceNote] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<{ title: string; route: string } | null>(null)

  const load = useCallback(() => {
    if (!token) {
      navigate('/')
      return
    }
    api<MeshPayload>('/aangan/mesh', { token })
      .then((res) => {
        setMesh(res)
        setError(null)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open your Aangan.'))
  }, [token, navigate])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!recorder.blob || !token || recorder.recording || !mesh) return
    const form = new FormData()
    form.append('file', recorder.blob, 'command.webm')
    api<{ action: string; person: string | null; topic: string | null; transcript: string }>('/voice-command', {
      token,
      form,
    })
      .then((res) => {
        setVoiceNote(res.transcript)
        if (res.action === 'ask_question') {
          navigate('/share-memory')
          return
        }
        if (res.person) {
          const match = mesh.nodes.find((n) => n.name.toLowerCase().includes(res.person!.toLowerCase()))
          if (match) {
            setPendingAction({ title: `Open ${match.name}’s room?`, route: `/aangan/${match.id}` })
          }
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not understand command.'))
  }, [recorder.blob, recorder.recording, token, mesh, navigate])

  const filteredNodes = useMemo(() => {
    if (!mesh) return []
    const q = search.trim().toLowerCase()
    return mesh.nodes.filter((n) => {
      if (filter !== 'all' && n.circle !== filter) return false
      if (q && !n.name.toLowerCase().includes(q) && !n.relation.toLowerCase().includes(q)) return false
      return true
    })
  }, [mesh, filter, search])

  const positioned = useMemo(() => layoutNodes(filteredNodes), [filteredNodes])
  const dense = positioned.length > 14

  return (
    <AppShell unreadCount={mesh?.unread_notifications || 0} fullBleed>
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-4 md:px-6">
        {/* Header & Search/Filter Controls */}
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.26em] text-[#F2A33A]">
              {mesh?.family_name || 'Your courtyard'}
            </p>
            <h1 className="display mt-0.5 text-3xl">Aangan</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              placeholder="Search people…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="field !w-44 !py-2 !text-sm"
            />
            <div className="inline-flex rounded-full border border-[#F6EFE2]/16 bg-[#0E0F22]/85 p-0.5">
              {(['mesh', 'list'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className="rounded-full px-3 py-1 text-xs font-bold capitalize"
                  style={{
                    backgroundColor: viewMode === m ? '#F2A33A' : 'transparent',
                    color: viewMode === m ? '#0E0F22' : 'rgba(246,239,226,0.75)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
            <Link to="/account" className="btn secondary !min-h-9 !px-3.5 !text-xs inline-flex items-center">
              + Invite
            </Link>
          </div>
        </div>

        {/* Circle filters */}
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'family', 'friends', 'others'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setFilter(c)}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold capitalize"
              style={{
                borderColor: filter === c ? '#F2A33A' : 'rgba(246,239,226,0.18)',
                backgroundColor: filter === c ? 'rgba(242,163,58,0.18)' : 'rgba(14,15,34,0.55)',
                color: '#F6EFE2',
              }}
            >
              {c !== 'all' && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CIRCLE_COLOR[c] }} />}
              {c}
            </button>
          ))}
          <span className="muted text-xs">{filteredNodes.length} doors</span>
        </div>

        {error && <p className="rounded-xl bg-[#8E2F2A]/30 px-3 py-2 text-sm">{error}</p>}

        {/* Empty Aangan state */}
        {mesh && mesh.nodes.length === 0 && (
          <div className="dark-card mt-4 text-center">
            <h2 className="display text-2xl">Your courtyard is ready</h2>
            <p className="muted mx-auto mt-2 max-w-md text-sm">
              Invite family, friends, or anyone dear. Each gets their own glowing door with photos that speak.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <TicketButton label="Invite someone dear" className="max-w-xs" onClick={() => navigate('/account')} />
              <Link to="/share-memory" className="btn secondary inline-flex items-center">
                Share a speaking photo
              </Link>
            </div>
          </div>
        )}

        {/* Interactive Connected Mesh View */}
        {mesh && mesh.nodes.length > 0 && viewMode === 'mesh' && (
          <div className="relative h-[58dvh] min-h-[380px] w-full overflow-hidden rounded-3xl border border-[#F6EFE2]/16 bg-[#0E0F22] shadow-2xl md:h-[66dvh]">
            {/* Zoom / Reset controls */}
            <div className="absolute right-3 top-3 z-20 flex flex-col gap-1.5">
              <button
                type="button"
                aria-label="Zoom in"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A]/90 text-base font-bold"
                onClick={() => setZoom((z) => Math.min(2, Number((z + 0.18).toFixed(2))))}
              >
                +
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A]/90 text-base font-bold"
                onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.18).toFixed(2))))}
              >
                −
              </button>
              <button
                type="button"
                aria-label="Center on me"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A]/90 text-xs font-bold"
                onClick={() => {
                  setPan({ x: 0, y: 0 })
                  setZoom(1)
                }}
              >
                ◎
              </button>
            </div>

            <div
              className="relative h-full w-full cursor-grab touch-none active:cursor-grabbing"
              onWheel={(e) => {
                e.preventDefault()
                const delta = e.deltaY < 0 ? 0.08 : -0.08
                setZoom((z) => Math.max(0.45, Math.min(2, Number((z + delta).toFixed(2)))))
              }}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('a,button')) return
                dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y }
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return
                setPan({
                  x: dragRef.current.ox + (e.clientX - dragRef.current.sx),
                  y: dragRef.current.oy + (e.clientY - dragRef.current.sy),
                })
              }}
              onPointerUp={() => {
                dragRef.current.active = false
              }}
              onPointerLeave={() => {
                dragRef.current.active = false
              }}
            >
              <div
                className="absolute left-1/2 top-1/2"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              >
                {/* Concentric circle guides + connecting SVG threads */}
                <svg
                  className="pointer-events-none absolute -left-[460px] -top-[460px] h-[920px] w-[920px]"
                  viewBox="-460 -460 920 920"
                >
                  <circle r="155" fill="none" stroke="#F2A33A" strokeOpacity="0.16" strokeDasharray="4 8" />
                  <circle r="245" fill="none" stroke="#5E8C6A" strokeOpacity="0.16" strokeDasharray="4 8" />
                  <circle r="325" fill="none" stroke="#C8A9E0" strokeOpacity="0.14" strokeDasharray="4 8" />
                  {positioned.map((node) => (
                    <line
                      key={node.id}
                      x1="0"
                      y1="0"
                      x2={node.x}
                      y2={node.y}
                      stroke={node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle]}
                      strokeOpacity={node.glow ? 0.58 : 0.24}
                      strokeWidth={node.glow ? 2 : 1.2}
                    />
                  ))}
                </svg>

                {/* Centre: ME */}
                <div className="absolute -translate-x-1/2 -translate-y-1/2 text-center">
                  <div
                    className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-[#F2A33A] bg-[#8E2F2A] shadow-[0_0_32px_rgba(242,163,58,0.45)]"
                  >
                    <span className="display text-3xl text-[#F6EFE2]">
                      {mesh.me.name.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <p className="mt-1.5 whitespace-nowrap rounded-full bg-[#0E0F22]/85 px-2.5 py-0.5 text-xs font-bold text-[#F2A33A]">
                    {mesh.me.name} (You)
                  </p>
                </div>

                {/* People Doors */}
                {positioned.map((node) => (
                  <Link
                    key={node.id}
                    to={`/aangan/${node.id}`}
                    className="group absolute -translate-x-1/2 -translate-y-1/2 text-center"
                    style={{ left: `${node.x}px`, top: `${node.y}px` }}
                  >
                    <div
                      className="relative mx-auto flex items-center justify-center rounded-t-full border-2 bg-[#1B1C3A] transition-transform duration-150 group-hover:scale-110"
                      style={{
                        width: dense ? '48px' : '64px',
                        height: dense ? '54px' : '72px',
                        borderColor: node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle],
                        boxShadow: node.glow ? '0 0 26px rgba(242,163,58,0.68)' : '0 8px 18px rgba(0,0,0,0.4)',
                      }}
                    >
                      <span className={`display text-[#F6EFE2] ${dense ? 'text-lg' : 'text-2xl'}`}>
                        {node.name.charAt(0).toUpperCase()}
                      </span>
                      {node.glow_count > 0 && (
                        <span className="absolute -right-2 -top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F2A33A] px-1 text-[11px] font-bold text-[#0E0F22] shadow">
                          {node.glow_count}
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-1 whitespace-nowrap rounded-full bg-[#0E0F22]/90 px-2 py-0.5 font-semibold text-[#F6EFE2] ${
                        dense ? 'text-[10px]' : 'text-xs'
                      }`}
                    >
                      {node.name}
                    </p>
                    {!dense && <p className="text-[10px] capitalize text-[#F6EFE2]/60">{node.relation}</p>}
                  </Link>
                ))}
              </div>
            </div>

            <p className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-[#0E0F22]/80 px-3 py-1 text-[11px] text-[#F6EFE2]/70">
              Drag to pan · Scroll to zoom · Glowing door = waiting to be heard
            </p>
          </div>
        )}

        {/* Accessible List View Fallback */}
        {mesh && mesh.nodes.length > 0 && viewMode === 'list' && (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredNodes.map((node) => (
              <Link
                key={node.id}
                to={`/aangan/${node.id}`}
                className="flex items-center justify-between gap-3 rounded-2xl border p-4 transition-colors hover:border-[#F2A33A]/60"
                style={{
                  borderColor: node.glow ? 'rgba(242,163,58,0.6)' : 'rgba(246,239,226,0.14)',
                  backgroundColor: node.glow ? 'rgba(242,163,58,0.1)' : 'rgba(27,28,58,0.78)',
                }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-t-full border-2 bg-[#0E0F22]"
                    style={{ borderColor: node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle] }}
                  >
                    <span className="display text-xl text-[#F6EFE2]">{node.name.charAt(0).toUpperCase()}</span>
                  </div>
                  <div>
                    <p className="font-bold text-[#F6EFE2]">{node.name}</p>
                    <p className="text-xs capitalize text-[#F6EFE2]/65">
                      {node.circle} · {node.relation}
                    </p>
                  </div>
                </div>
                {node.glow_count > 0 ? (
                  <span className="rounded-full bg-[#F2A33A] px-2.5 py-0.5 text-xs font-bold text-[#0E0F22]">
                    {node.glow_count} new
                  </span>
                ) : (
                  <span className="muted text-xs">{node.memory_count}</span>
                )}
              </Link>
            ))}
          </div>
        )}

        {voiceNote && <p className="muted text-xs">Heard: “{voiceNote}”</p>}

        {/* Voice command mic button */}
        <button
          type="button"
          aria-label={recorder.recording ? 'Stop voice command' : 'Speak a command'}
          className="fixed bottom-24 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#F2A33A] text-2xl text-[#0E0F22] shadow-2xl md:bottom-6"
          onClick={() => {
            if (recorder.recording) recorder.stop()
            else {
              recorder.reset()
              void recorder.start()
            }
          }}
        >
          {recorder.recording ? '■' : '🎤'}
        </button>

        <Sheet open={Boolean(pendingAction)} onClose={() => setPendingAction(null)} title={pendingAction?.title || ''}>
          {pendingAction && (
            <TicketButton label="Open" onClick={() => navigate(pendingAction.route)} />
          )}
        </Sheet>
      </div>
    </AppShell>
  )
}
