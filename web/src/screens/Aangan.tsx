import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { DoorUnveil } from '../components/cinema/DoorUnveil'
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

// Deterministic twinkling starlight field for the cosmic courtyard
const STARS = Array.from({ length: 34 }, (_, i) => ({
  left: `${((i * 37 + 11) % 94) + 3}%`,
  top: `${((i * 53 + 17) % 92) + 4}%`,
  size: i % 5 === 0 ? 3 : i % 3 === 0 ? 2 : 1.5,
  delay: `${((i * 0.43) % 4.5).toFixed(2)}s`,
}))

function layoutNodes(nodes: MeshNode[]) {
  const byCircle: Record<Circle, MeshNode[]> = { family: [], friends: [], others: [] }
  for (const n of nodes) byCircle[n.circle].push(n)

  const placed: Array<MeshNode & { x: number; y: number; cx: number; cy: number }> = []
  const rings: Array<{ circle: Circle; baseRadius: number; startAngle: number; cap: number }> = [
    { circle: 'family', baseRadius: 165, startAngle: -Math.PI / 2, cap: 8 },
    { circle: 'friends', baseRadius: 265, startAngle: -Math.PI / 3, cap: 12 },
    { circle: 'others', baseRadius: 350, startAngle: -Math.PI / 4, cap: 16 },
  ]

  for (const cfg of rings) {
    const group = byCircle[cfg.circle]
    if (!group.length) continue
    group.forEach((node, idx) => {
      const tier = Math.floor(idx / cfg.cap)
      const inTier = Math.min(cfg.cap, group.length - tier * cfg.cap)
      const posInTier = idx % cfg.cap
      const radius = cfg.baseRadius + tier * 92
      const angle = cfg.startAngle + (posInTier / Math.max(1, inTier)) * Math.PI * 2 + tier * 0.35
      const x = Math.cos(angle) * radius
      const y = Math.sin(angle) * radius
      // Slight graceful curve control point for organic constellation threads
      const curveAngle = angle + (idx % 2 === 0 ? 0.24 : -0.24)
      const cx = Math.cos(curveAngle) * (radius * 0.56)
      const cy = Math.sin(curveAngle) * (radius * 0.56)
      placed.push({ ...node, x, y, cx, cy })
    })
  }
  return placed
}

export function AanganScreen() {
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const recorder = useRecorder()

  const [mesh, setMesh] = useState<MeshPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | Circle>('all')
  const [viewMode, setViewMode] = useState<'mesh' | 'list'>('mesh')
  const [openingDoor, setOpeningDoor] = useState<{ id: string; name: string; color: string } | null>(null)

  // Pan & zoom state for the multiverse canvas
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(0.95)
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  })
  const [voiceNote, setVoiceNote] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<{ id: string; name: string; color: string } | null>(null)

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
            setPendingAction({ id: match.id, name: match.name, color: CIRCLE_COLOR[match.circle] })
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

  const enterDoor = (node: { id: string; name: string; color: string }) => {
    setOpeningDoor(node)
  }

  return (
    <AppShell unreadCount={mesh?.unread_notifications || 0} fullBleed>
      <DoorUnveil
        open={Boolean(openingDoor)}
        name={openingDoor?.name || ''}
        circleColor={openingDoor?.color}
        onDone={() => {
          if (openingDoor) {
            const target = openingDoor.id
            setOpeningDoor(null)
            navigate(`/aangan/${target}`)
          }
        }}
      />

      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 pt-4 md:px-6">
        {/* Header & Search/Controls */}
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.28em] text-[#F2A33A]">
              {mesh?.family_name || 'Your Multiverse'} · Living Courtyard
            </p>
            <h1 className="display mt-0.5 text-3xl md:text-4xl">Aangan</h1>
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
                  className="rounded-full px-3.5 py-1 text-xs font-bold capitalize"
                  style={{
                    backgroundColor: viewMode === m ? '#F2A33A' : 'transparent',
                    color: viewMode === m ? '#0E0F22' : 'rgba(246,239,226,0.75)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
            <Link to="/account" className="btn !min-h-9 !px-3.5 !text-xs inline-flex items-center">
              + Invite
            </Link>
          </div>
        </div>

        {/* Circle filters & legend */}
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'family', 'friends', 'others'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setFilter(c)}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold capitalize backdrop-blur-sm transition-colors"
              style={{
                borderColor: filter === c ? '#F2A33A' : 'rgba(246,239,226,0.18)',
                backgroundColor: filter === c ? 'rgba(242,163,58,0.2)' : 'rgba(14,15,34,0.55)',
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

        {/* Empty Aangan state — cosmic preview ring inviting first person */}
        {mesh && mesh.nodes.length === 0 && (
          <div className="relative overflow-hidden rounded-3xl border border-[#F2A33A]/30 bg-[radial-gradient(ellipse_at_center,#241F4A_0%,#0E0F22_60%,#070812_100%)] px-6 py-16 text-center shadow-2xl">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              {STARS.slice(0, 18).map((s, i) => (
                <span
                  key={i}
                  className="star-twinkle absolute rounded-full bg-[#F6EFE2]"
                  style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay }}
                />
              ))}
            </div>
            <div className="relative z-10 mx-auto max-w-md">
              <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border-4 border-[#F2A33A] bg-[#8E2F2A] shadow-[0_0_48px_rgba(242,163,58,0.55)]">
                <span className="display text-4xl text-[#F6EFE2]">{mesh.me.name.charAt(0).toUpperCase()}</span>
              </div>
              <h2 className="display mt-6 text-3xl text-[#F6EFE2]">Your Multiverse begins with you</h2>
              <p className="muted mt-2 text-sm leading-relaxed">
                Every family member, friend, and loved one you invite gets a glowing ornate doorway around you — holding photos that speak in their own voice.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <TicketButton label="Invite someone dear" className="max-w-xs" onClick={() => navigate('/account')} />
                <Link to="/share-memory" className="btn secondary inline-flex items-center">
                  Share a speaking photo
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Glamorous Interactive Multiverse Mesh View */}
        {mesh && mesh.nodes.length > 0 && viewMode === 'mesh' && (
          <div
            className="relative h-[62dvh] min-h-[420px] w-full overflow-hidden rounded-[28px] border border-[#F2A33A]/28 shadow-[0_28px_80px_rgba(0,0,0,0.65)] md:h-[70dvh]"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(242,163,58,0.16) 0%, rgba(44,31,82,0.55) 28%, rgba(14,15,34,0.96) 64%, #060711 100%)',
            }}
          >
            {/* Twinkling cosmic starlight */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              {STARS.map((s, i) => (
                <span
                  key={i}
                  className="star-twinkle absolute rounded-full bg-[#F6EFE2]"
                  style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay }}
                />
              ))}
            </div>

            {/* Subtle glassmorphic zoom / reset HUD */}
            <div className="absolute right-3 top-3 z-20 flex flex-col gap-1.5">
              <button
                type="button"
                aria-label="Zoom in"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/75 text-base font-bold backdrop-blur-md hover:border-[#F2A33A]"
                onClick={() => setZoom((z) => Math.min(2, Number((z + 0.18).toFixed(2))))}
              >
                +
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/75 text-base font-bold backdrop-blur-md hover:border-[#F2A33A]"
                onClick={() => setZoom((z) => Math.max(0.42, Number((z - 0.18).toFixed(2))))}
              >
                −
              </button>
              <button
                type="button"
                aria-label="Center on me"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/75 text-xs font-bold backdrop-blur-md hover:border-[#F2A33A]"
                onClick={() => {
                  setPan({ x: 0, y: 0 })
                  setZoom(0.95)
                }}
              >
                ◎
              </button>
            </div>

            {/* Pan & Zoom Stage */}
            <div
              className="relative h-full w-full cursor-grab touch-none active:cursor-grabbing"
              onWheel={(e) => {
                e.preventDefault()
                const delta = e.deltaY < 0 ? 0.08 : -0.08
                setZoom((z) => Math.max(0.42, Math.min(2, Number((z + delta).toFixed(2)))))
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
                {/* Rotating orbital brass astrolabe rings + luminous curved threads */}
                <svg
                  className="pointer-events-none absolute -left-[520px] -top-[520px] h-[1040px] w-[1040px]"
                  viewBox="-520 -520 1040 1040"
                >
                  <defs>
                    <filter id="thread-glow" x="-30%" y="-30%" width="160%" height="160%">
                      <feGaussianBlur stdDeviation="2.8" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  <g className={reduce ? '' : 'astrolabe-spin'}>
                    <circle r="165" fill="none" stroke="#F2A33A" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="6 10" />
                    <circle cx="165" cy="0" r="3" fill="#F2A33A" fillOpacity="0.7" />
                    <circle cx="-165" cy="0" r="2.5" fill="#F2A33A" fillOpacity="0.5" />
                  </g>
                  <g className={reduce ? '' : 'astrolabe-spin-rev'}>
                    <circle r="265" fill="none" stroke="#5E8C6A" strokeOpacity="0.24" strokeWidth="1.2" strokeDasharray="4 12" />
                    <circle cx="0" cy="-265" r="3" fill="#5E8C6A" fillOpacity="0.65" />
                  </g>
                  <circle r="350" fill="none" stroke="#C8A9E0" strokeOpacity="0.18" strokeWidth="1" strokeDasharray="3 14" />

                  {/* Curved Constellation Threads */}
                  {positioned.map((node) => (
                    <path
                      key={node.id}
                      d={`M 0 0 Q ${node.cx} ${node.cy} ${node.x} ${node.y}`}
                      fill="none"
                      stroke={node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle]}
                      strokeOpacity={node.glow ? 0.8 : 0.3}
                      strokeWidth={node.glow ? 2.4 : 1.25}
                      filter={node.glow ? 'url(#thread-glow)' : undefined}
                    />
                  ))}
                </svg>

                {/* Centre Sun / Core: ME */}
                <div className="absolute -translate-x-1/2 -translate-y-1/2 text-center">
                  <div className="relative flex h-24 w-24 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="door-pulse absolute inset-[-10px] rounded-full border border-[#F2A33A]/45"
                    />
                    <div className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-[#F2A33A] bg-gradient-to-br from-[#9D3831] via-[#8E2F2A] to-[#5B1C18] shadow-[0_0_52px_rgba(242,163,58,0.62)]">
                      <span className="display text-4xl text-[#F6EFE2]">
                        {mesh.me.name.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 whitespace-nowrap rounded-full border border-[#F2A33A]/45 bg-[#0E0F22]/90 px-3 py-0.5 text-xs font-bold text-[#F2A33A] backdrop-blur">
                    {mesh.me.name} · You
                  </p>
                </div>

                {/* Ornate Arched Haveli Door Portals */}
                {positioned.map((node) => (
                  <motion.button
                    key={node.id}
                    type="button"
                    whileHover={reduce ? undefined : { scale: 1.1 }}
                    whileTap={reduce ? undefined : { scale: 0.96 }}
                    onClick={() => enterDoor({ id: node.id, name: node.name, color: CIRCLE_COLOR[node.circle] })}
                    className="group absolute -translate-x-1/2 -translate-y-1/2 border-0 bg-transparent p-0 text-center"
                    style={{ left: `${node.x}px`, top: `${node.y}px` }}
                  >
                    <div className="relative mx-auto">
                      {node.glow && (
                        <span
                          aria-hidden="true"
                          className="door-pulse pointer-events-none absolute -inset-2.5 rounded-t-full border border-[#F2A33A]/65 bg-[#F2A33A]/15"
                        />
                      )}
                      <div
                        className="relative flex flex-col items-center justify-center rounded-t-[42px] rounded-b-lg border-2 bg-gradient-to-b from-[#2A1E3D] via-[#1B1C3A] to-[#0E0F22] shadow-2xl"
                        style={{
                          width: dense ? '52px' : '70px',
                          height: dense ? '62px' : '82px',
                          borderColor: node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle],
                          boxShadow: node.glow
                            ? '0 0 32px rgba(242,163,58,0.75), inset 0 0 18px rgba(242,163,58,0.22)'
                            : '0 10px 26px rgba(0,0,0,0.5)',
                        }}
                      >
                        {/* Miniature brass door center seam & knobs */}
                        <span aria-hidden="true" className="pointer-events-none absolute inset-y-2 left-1/2 w-px -translate-x-1/2 bg-[#F2A33A]/20" />
                        <span
                          className={`display relative z-10 text-[#F6EFE2] ${dense ? 'text-xl' : 'text-3xl'}`}
                          style={{ textShadow: node.glow ? '0 0 14px rgba(242,163,58,0.65)' : undefined }}
                        >
                          {node.name.charAt(0).toUpperCase()}
                        </span>
                        {/* Tiny doorstep diya */}
                        <span
                          aria-hidden="true"
                          className="absolute bottom-1.5 h-1.5 w-4 rounded-full"
                          style={{
                            backgroundColor: node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle],
                            opacity: node.glow ? 0.95 : 0.45,
                            boxShadow: node.glow ? '0 0 10px #F2A33A' : undefined,
                          }}
                        />
                        {node.glow_count > 0 && (
                          <span className="absolute -right-2.5 -top-2.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F2A33A] px-1 text-[11px] font-bold text-[#0E0F22] shadow-lg">
                            {node.glow_count}
                          </span>
                        )}
                      </div>
                    </div>
                    <p
                      className={`mt-1.5 whitespace-nowrap rounded-full border border-[#F6EFE2]/12 bg-[#0E0F22]/90 px-2.5 py-0.5 font-semibold text-[#F6EFE2] ${
                        dense ? 'text-[10px]' : 'text-xs'
                      }`}
                    >
                      {node.name}
                    </p>
                    {!dense && (
                      <p className="mt-0.5 text-[10px] capitalize tracking-wide text-[#F6EFE2]/65">
                        {node.glow ? 'Tap to unveil' : node.relation}
                      </p>
                    )}
                  </motion.button>
                ))}
              </div>
            </div>

            <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
              <p className="rounded-full border border-[#F6EFE2]/14 bg-[#0E0F22]/80 px-3 py-1 text-[11px] text-[#F6EFE2]/75 backdrop-blur-md">
                Drag to pan · Scroll to zoom · Tap any door to unveil
              </p>
              <span className="hidden rounded-full border border-[#F2A33A]/35 bg-[#0E0F22]/80 px-3 py-1 text-[11px] text-[#F2A33A] backdrop-blur-md sm:inline-block">
                Glowing door = unheard waiting
              </span>
            </div>
          </div>
        )}

        {/* Accessible List View Fallback */}
        {mesh && mesh.nodes.length > 0 && viewMode === 'list' && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredNodes.map((node) => (
              <button
                key={node.id}
                type="button"
                onClick={() => enterDoor({ id: node.id, name: node.name, color: CIRCLE_COLOR[node.circle] })}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-[#F2A33A]/65"
                style={{
                  borderColor: node.glow ? 'rgba(242,163,58,0.65)' : 'rgba(246,239,226,0.14)',
                  backgroundColor: node.glow ? 'rgba(242,163,58,0.1)' : 'rgba(27,28,58,0.78)',
                }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-12 w-11 items-center justify-center rounded-t-full rounded-b border-2 bg-[#0E0F22]"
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
              </button>
            ))}
          </div>
        )}

        {voiceNote && <p className="muted text-xs">Heard: “{voiceNote}”</p>}

        {/* Voice command mic button */}
        <button
          type="button"
          aria-label={recorder.recording ? 'Stop voice command' : 'Speak a command'}
          title="Voice command: say a person's name"
          className="fixed bottom-24 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] text-[#0E0F22] shadow-[0_8px_28px_rgba(242,163,58,0.48)] transition-transform hover:scale-105 active:scale-95 md:bottom-6"
          onClick={() => {
            if (recorder.recording) recorder.stop()
            else {
              recorder.reset()
              void recorder.start()
            }
          }}
        >
          {recorder.recording ? (
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" x2="12" y1="19" y2="22" />
            </svg>
          )}
        </button>

        <Sheet
          open={Boolean(pendingAction)}
          onClose={() => setPendingAction(null)}
          title={pendingAction ? `Open ${pendingAction.name}’s world?` : ''}
        >
          {pendingAction && (
            <TicketButton
              label={`Unveil ${pendingAction.name}’s door`}
              onClick={() => {
                const target = pendingAction
                setPendingAction(null)
                enterDoor(target)
              }}
            />
          )}
        </Sheet>
      </div>
    </AppShell>
  )
}
