import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { DoorUnveil } from '../components/cinema/DoorUnveil'
import { Sheet } from '../components/cinema/Sheet'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { DEMO_FAMILY_NAME, DEMO_ME, DEMO_MEMBERS, DEMO_MEMORIES } from '../demo/demoData'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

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

type JoinCodePayload = {
  formatted_code: string
  whatsapp_url: string
}

const CIRCLE_COLOR: Record<Circle, string> = {
  family: '#F2A33A',
  friends: '#6FA980',
  others: '#C8A9E0',
}

const STARS = Array.from({ length: 48 }, (_, i) => ({
  left: `${((i * 37 + 11) % 94) + 3}%`,
  top: `${((i * 53 + 17) % 92) + 4}%`,
  size: i % 6 === 0 ? 3 : i % 3 === 0 ? 2 : 1.5,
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
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const demoHeardIds = useUniverseMode((s) => s.demoHeardIds)
  const demoUnlockedIds = useUniverseMode((s) => s.demoUnlockedIds)
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const recorder = useRecorder()

  const [mesh, setMesh] = useState<MeshPayload | null>(null)
  const [joinCode, setJoinCode] = useState<JoinCodePayload | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | Circle>('all')
  const [viewMode, setViewMode] = useState<'mesh' | 'list'>('mesh')
  const [openingDoor, setOpeningDoor] = useState<{ id: string; name: string; color: string; preview?: boolean } | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)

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

  // Scroll-reactive multiverse parallax on the hero cosmic stage
  const stageRef = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end start'],
  })
  const astrolabeRotate = useTransform(scrollYProgress, [0, 1], [0, 26])
  const starShiftY = useTransform(scrollYProgress, [0, 1], [0, 56])
  const canvasScale = useTransform(scrollYProgress, [0, 1], [1, 0.94])

  const load = useCallback(() => {
    if (isDemo) {
      const nodes: MeshNode[] = DEMO_MEMBERS.map((m) => {
        const mems = DEMO_MEMORIES.filter((x) => x.author_id === m.id)
        const unheard = mems.filter((x) => x.unheard && !demoHeardIds.includes(x.id)).length
        const waiting = mems.filter((x) => x.kind === 'adhoori' && !demoUnlockedIds.includes(x.id)).length
        const glowCount = unheard + waiting
        return {
          id: m.id,
          name: m.name,
          relation: m.relation,
          language: m.language,
          circle: m.circle,
          memory_count: mems.length,
          unheard_memories: unheard,
          waiting_stories: waiting,
          pending_questions: 0,
          glow_count: glowCount,
          glow: glowCount > 0,
        }
      })
      setMesh({
        family_name: DEMO_FAMILY_NAME,
        me: { id: DEMO_ME.id, name: DEMO_ME.name, relation: DEMO_ME.relation, language: DEMO_ME.language },
        nodes,
        unread_notifications: nodes.reduce((sum, n) => sum + n.glow_count, 0),
      })
      setJoinCode({ formatted_code: 'GAR-G78', whatsapp_url: 'https://wa.me/' })
      setError(null)
      return
    }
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
    api<JoinCodePayload>('/families/join-code', { token })
      .then(setJoinCode)
      .catch(() => undefined)
  }, [isDemo, demoHeardIds, demoUnlockedIds, token, navigate])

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

  const glowingNodes = useMemo(() => (mesh ? mesh.nodes.filter((n) => n.glow) : []), [mesh])
  const positioned = useMemo(() => layoutNodes(filteredNodes), [filteredNodes])
  const dense = positioned.length > 14
  const hoveredNode = positioned.find((n) => n.id === hoveredId) || null
  const hasPeople = Boolean(mesh && mesh.nodes.length > 0)

  const enterDoor = (node: { id: string; name: string; color: string }) => {
    setOpeningDoor(node)
  }

  const copyCode = () => {
    if (!joinCode) return
    void navigator.clipboard.writeText(joinCode.formatted_code)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <AppShell unreadCount={mesh?.unread_notifications || 0} fullBleed>
      {/* Signature 3-beat Cinema Door Opening Sequence: Shrink to B&W Film Mode -> Double Doors -> Living Color */}
      <DoorUnveil
        open={Boolean(openingDoor)}
        name={openingDoor?.name || ''}
        circleColor={openingDoor?.color}
        onDone={() => {
          if (openingDoor) {
            const target = openingDoor.id
            const isPreview = Boolean(openingDoor.preview)
            setOpeningDoor(null)
            if (!isPreview) navigate(`/aangan/${target}`)
          }
        }}
      />

      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 pt-5 md:px-7">
        {/* Clean Header & Controls */}
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#F6B95E]">
              {mesh?.family_name && mesh.family_name.toLowerCase() !== 'home'
                ? `${mesh.family_name} · Living Courtyard`
                : 'Living Courtyard · Multiverse'}
            </p>
            <h1 className="display mt-1 text-3xl text-[#F6EFE2] md:text-[42px]">Aangan</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {joinCode && (
              <button
                type="button"
                onClick={copyCode}
                title="Copy Aangan join code so family or friends can enter with their own door"
                className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-[#F2A33A]/35 bg-[#0E0F22]/85 px-3.5 text-xs font-semibold text-[#F6EFE2] backdrop-blur transition-colors hover:border-[#F2A33A]"
              >
                <span className="text-[#F6EFE2]/55">Code</span>
                <span className="font-mono font-bold tracking-[0.14em] text-[#F8C268]">
                  {joinCode.formatted_code}
                </span>
                <span className="text-[10px] text-[#6FA980]">{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}

            {hasPeople && (
              <div className="relative">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#F6EFE2]/45"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  type="search"
                  placeholder="Search people…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="field-dark h-9 w-40 !rounded-full !py-0 !pl-8 !pr-3 !text-xs sm:w-48"
                />
              </div>
            )}

            {hasPeople && (
              <div className="inline-flex h-9 items-center rounded-full border border-[#F6EFE2]/14 bg-[#0E0F22]/80 p-0.5">
                {(['mesh', 'list'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewMode(m)}
                    className="inline-flex h-8 items-center rounded-full px-3 text-xs font-bold capitalize transition-colors"
                    style={{
                      backgroundColor: viewMode === m ? '#F2A33A' : 'transparent',
                      color: viewMode === m ? '#0E0F22' : 'rgba(246,239,226,0.72)',
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            <Link
              to="/account"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-4 text-xs font-bold text-[#0E0F22] shadow-[0_4px_16px_rgba(242,163,58,0.3)] transition-transform hover:scale-[1.02] active:scale-95"
            >
              + Invite
            </Link>
          </div>
        </div>

        {/* New Activity Pulse Strip when someone shared a speaking photo or question */}
        {glowingNodes.length > 0 && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#F2A33A]/35 bg-gradient-to-r from-[#2A203E]/90 via-[#1B1C3A]/85 to-[#161730]/90 px-4 py-2.5 backdrop-blur-md"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-[#F8C268]">
              <span className="diya-flicker h-2 w-2 rounded-full bg-[#F2A33A] shadow-[0_0_10px_#F2A33A]" />
              New waiting
            </span>
            <div className="flex flex-wrap gap-2">
              {glowingNodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => enterDoor({ id: n.id, name: n.name, color: CIRCLE_COLOR[n.circle] })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#F2A33A]/45 bg-[#0E0F22]/75 px-3 py-1 text-xs font-semibold text-[#F6EFE2] transition-transform hover:scale-105"
                >
                  <span>{n.name}</span>
                  <span className="rounded-full bg-[#F2A33A] px-1.5 py-0.2 text-[10px] font-bold text-[#0E0F22]">
                    {n.glow_count}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}

        {/* Circle filter bar */}
        {hasPeople && (
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'family', 'friends', 'others'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFilter(c)}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold capitalize backdrop-blur-sm transition-colors"
                style={{
                  borderColor: filter === c ? '#F2A33A' : 'rgba(246,239,226,0.14)',
                  backgroundColor: filter === c ? 'rgba(242,163,58,0.18)' : 'rgba(14,15,34,0.55)',
                  color: '#F6EFE2',
                }}
              >
                {c !== 'all' && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CIRCLE_COLOR[c] }} />}
                {c}
              </button>
            ))}
            <span className="text-xs text-[#F6EFE2]/55">{filteredNodes.length} doors</span>
          </div>
        )}

        {error && <p className="rounded-2xl border border-[#C84A3A]/45 bg-[#2A1720]/85 px-4 py-2.5 text-sm">{error}</p>}

        {/* Scroll-reactive Cosmic Multiverse Canvas */}
        <div ref={stageRef}>
          {/* Living Cosmic Empty State */}
          {mesh && mesh.nodes.length === 0 && (
            <motion.div
              style={reduce ? undefined : { scale: canvasScale }}
              className="relative flex min-h-[500px] w-full flex-col items-center justify-center overflow-hidden rounded-[32px] border border-[#F2A33A]/28 px-5 py-8 text-center shadow-[0_32px_90px_rgba(0,0,0,0.65)] md:min-h-[520px]"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 42%, rgba(242,163,58,0.24) 0%, rgba(74,40,94,0.42) 26%, rgba(16,17,38,0.96) 64%, #060711 100%)',
                }}
              />

              {/* Subtle architectural haveli arch silhouettes framing left & right edges */}
              <svg
                aria-hidden="true"
                viewBox="0 0 1200 600"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
              >
                <path
                  d="M 0 600 L 0 0 L 210 0 L 210 210 Q 170 290 130 350 Q 90 420 90 600 Z"
                  fill="none"
                  stroke="#F2A33A"
                  strokeWidth="1.2"
                />
                <path
                  d="M 1200 600 L 1200 0 L 990 0 L 990 210 Q 1030 290 1070 350 Q 1110 420 1110 600 Z"
                  fill="none"
                  stroke="#F2A33A"
                  strokeWidth="1.2"
                />
                <line x1="160" y1="600" x2="1040" y2="600" stroke="#F2A33A" strokeWidth="1" strokeOpacity="0.4" />
              </svg>

              {/* Soft warm courtyard floor reflection glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-32"
                style={{
                  background: 'radial-gradient(ellipse 55% 80% at 50% 100%, rgba(242,163,58,0.16) 0%, transparent 72%)',
                }}
              />

              {/* Decorative wide astronomical rings filling the night sky gracefully */}
              <svg
                aria-hidden="true"
                viewBox="-500 -260 1000 520"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
              >
                <ellipse cx="0" cy="-20" rx="330" ry="185" fill="none" stroke="#F2A33A" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="3 10" />
                <ellipse cx="0" cy="-20" rx="430" ry="230" fill="none" stroke="#C8A9E0" strokeOpacity="0.11" strokeWidth="1" strokeDasharray="2 14" />
                <circle cx="-310" cy="-55" r="2.5" fill="#F2A33A" fillOpacity="0.65" />
                <circle cx="318" cy="24" r="2.5" fill="#6FA980" fillOpacity="0.65" />
                <circle cx="255" cy="-120" r="2" fill="#C8A9E0" fillOpacity="0.6" />
                <circle cx="-250" cy="110" r="2" fill="#F6EFE2" fillOpacity="0.5" />
              </svg>

              {/* Scroll-parallax twinkling starfield */}
              <motion.div
                aria-hidden="true"
                style={reduce ? undefined : { y: starShiftY }}
                className="pointer-events-none absolute inset-0"
              >
                {STARS.map((s, i) => (
                  <span
                    key={i}
                    className="star-twinkle absolute rounded-full bg-[#F6EFE2]"
                    style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay }}
                  />
                ))}
              </motion.div>

              {/* Scroll-rotating brass astrolabe + clickable ghost doors */}
              <motion.div
                style={reduce ? undefined : { rotate: astrolabeRotate }}
                className="relative flex h-[280px] w-[280px] items-center justify-center sm:h-[320px] sm:w-[320px]"
              >
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox="-180 -180 360 360"
                  aria-hidden="true"
                >
                  <g className={reduce ? '' : 'astrolabe-spin'}>
                    <circle r="112" fill="none" stroke="#F2A33A" strokeOpacity="0.38" strokeWidth="1.2" strokeDasharray="6 9" />
                    <circle cx="112" cy="0" r="3" fill="#F2A33A" fillOpacity="0.88" />
                  </g>
                  <g className={reduce ? '' : 'astrolabe-spin-rev'}>
                    <circle r="154" fill="none" stroke="#6FA980" strokeOpacity="0.3" strokeWidth="1.1" strokeDasharray="4 11" />
                    <circle cx="-154" cy="0" r="2.5" fill="#6FA980" fillOpacity="0.8" />
                  </g>
                  <path d="M 0 0 Q -52 -58 -86 -82" fill="none" stroke="#F2A33A" strokeOpacity="0.32" strokeWidth="1.2" strokeDasharray="3 5" />
                  <path d="M 0 0 Q 62 -36 106 -52" fill="none" stroke="#6FA980" strokeOpacity="0.32" strokeWidth="1.2" strokeDasharray="3 5" />
                  <path d="M 0 0 Q 12 72 18 112" fill="none" stroke="#C8A9E0" strokeOpacity="0.32" strokeWidth="1.2" strokeDasharray="3 5" />
                </svg>

                {/* Center Sun: YOU */}
                <div className="relative z-10 flex h-24 w-24 items-center justify-center">
                  <span aria-hidden="true" className="door-pulse absolute inset-[-12px] rounded-full border border-[#F2A33A]/45" />
                  <div className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-[#F2A33A] bg-gradient-to-br from-[#9D3831] via-[#8E2F2A] to-[#5B1C18] shadow-[0_0_54px_rgba(242,163,58,0.62)]">
                    <span className="display text-4xl text-[#F6EFE2]">{mesh.me.name.charAt(0).toUpperCase()}</span>
                  </div>
                </div>

                {/* Clickable translucent ghost invite doors */}
                {[
                  { label: 'Family', color: CIRCLE_COLOR.family, pos: 'left-[4%] top-[8%]', delay: '0s' },
                  { label: 'Friends', color: CIRCLE_COLOR.friends, pos: 'right-[0%] top-[18%]', delay: '0.8s' },
                  { label: 'Others', color: CIRCLE_COLOR.others, pos: 'left-[44%] bottom-[0%] -translate-x-1/2', delay: '1.5s' },
                ].map((ghost) => (
                  <button
                    key={ghost.label}
                    type="button"
                    onClick={() => navigate('/account')}
                    style={{ animationDelay: ghost.delay }}
                    className={`orbit-float group absolute ${ghost.pos} z-20 flex flex-col items-center border-0 bg-transparent p-0`}
                  >
                    <div
                      className="flex h-14 w-12 flex-col items-center justify-center rounded-t-[28px] rounded-b-md border border-dashed bg-[#161730]/75 backdrop-blur-sm transition-transform group-hover:scale-110"
                      style={{
                        borderColor: `${ghost.color}B3`,
                        boxShadow: `0 0 22px ${ghost.color}28`,
                      }}
                    >
                      <span className="text-lg font-bold leading-none" style={{ color: ghost.color }}>
                        +
                      </span>
                    </div>
                    <span className="mt-1 rounded-full border border-[#F6EFE2]/12 bg-[#0E0F22]/85 px-2 py-0.5 text-[10px] font-semibold text-[#F6EFE2]/82">
                      {ghost.label}
                    </span>
                  </button>
                ))}
              </motion.div>

              <div className="relative z-10 mt-6 max-w-xl">
                <h2 className="display text-balance text-3xl leading-tight text-[#F6EFE2] md:text-4xl">
                  Your Aangan begins with you
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#F6EFE2]/74">
                  Share your code <strong className="font-mono text-[#F8C268]">{joinCode?.formatted_code || 'in Account'}</strong> so family and friends appear around you as glowing doorways holding speaking photos.
                </p>
                {/* Fixed crisp single-line button layout */}
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <TicketButton
                    label="Invite someone dear"
                    className="whitespace-nowrap sm:w-auto sm:px-8"
                    onClick={() => navigate('/account')}
                  />
                  <Link
                    to="/share-memory"
                    className="inline-flex h-[54px] shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-[#F6EFE2]/24 bg-[#0E0F22]/75 px-6 text-sm font-semibold text-[#F6EFE2] backdrop-blur transition-colors hover:border-[#F2A33A]"
                  >
                    Share a speaking photo
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      setOpeningDoor({
                        id: 'preview',
                        name: mesh.me.name || 'Nani',
                        color: '#F2A33A',
                        preview: true,
                      })
                    }
                    className="inline-flex h-[54px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#F2A33A]/40 bg-[#F2A33A]/10 px-5 text-xs font-bold uppercase tracking-[0.14em] text-[#F8C268] backdrop-blur transition-colors hover:bg-[#F2A33A]/20"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
                      <path d="M7 5.5v13l11-6.5-11-6.5Z" />
                    </svg>
                    Preview door animation
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* Populated Interactive Multiverse Mesh View */}
          {mesh && mesh.nodes.length > 0 && viewMode === 'mesh' && (
            <motion.div
              style={reduce ? undefined : { scale: canvasScale }}
              className="relative h-[64dvh] min-h-[460px] w-full overflow-hidden rounded-[32px] border border-[#F2A33A]/28 shadow-[0_32px_90px_rgba(0,0,0,0.68)] md:h-[72dvh]"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, rgba(242,163,58,0.18) 0%, rgba(44,31,82,0.56) 28%, rgba(14,15,34,0.96) 64%, #060711 100%)',
                }}
              />

              {/* Scroll-parallax starlight */}
              <motion.div
                aria-hidden="true"
                style={reduce ? undefined : { y: starShiftY }}
                className="pointer-events-none absolute inset-0"
              >
                {STARS.map((s, i) => (
                  <span
                    key={i}
                    className="star-twinkle absolute rounded-full bg-[#F6EFE2]"
                    style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay }}
                  />
                ))}
              </motion.div>

              {/* Hover preview chip */}
              {hoveredNode && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="pointer-events-none absolute left-4 top-4 z-20 rounded-2xl border border-[#F2A33A]/40 bg-[#0E0F22]/90 px-4 py-2.5 backdrop-blur-md shadow-xl"
                >
                  <p className="text-sm font-bold text-[#F6EFE2]">{hoveredNode.name}</p>
                  <p className="text-[11px] capitalize text-[#F6EFE2]/68">
                    {hoveredNode.circle} · {hoveredNode.relation} ·{' '}
                    {hoveredNode.glow ? (
                      <span className="font-semibold text-[#F8C268]">{hoveredNode.glow_count} new waiting</span>
                    ) : (
                      `${hoveredNode.memory_count} photos`
                    )}
                  </p>
                </motion.div>
              )}

              {/* Glassmorphic zoom / reset HUD */}
              <div className="absolute right-4 top-4 z-20 flex flex-col gap-1.5">
                <button
                  type="button"
                  aria-label="Zoom in"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#0E0F22]/82 text-base font-bold backdrop-blur-md transition-colors hover:border-[#F2A33A]"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.18).toFixed(2))))}
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label="Zoom out"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#0E0F22]/82 text-base font-bold backdrop-blur-md transition-colors hover:border-[#F2A33A]"
                  onClick={() => setZoom((z) => Math.max(0.42, Number((z - 0.18).toFixed(2))))}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="Center on me"
                  title="Center on me"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6EFE2]/20 bg-[#0E0F22]/82 text-xs font-bold backdrop-blur-md transition-colors hover:border-[#F2A33A]"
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
                  {/* Orbital astrolabe rings + animated energy pulses on new posts! */}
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
                      <circle r="265" fill="none" stroke="#6FA980" strokeOpacity="0.25" strokeWidth="1.2" strokeDasharray="4 12" />
                      <circle cx="0" cy="-265" r="3" fill="#6FA980" fillOpacity="0.65" />
                    </g>
                    <circle r="350" fill="none" stroke="#C8A9E0" strokeOpacity="0.18" strokeWidth="1" strokeDasharray="3 14" />

                    {positioned.map((node) => {
                      const pathD = `M ${node.x} ${node.y} Q ${node.cx} ${node.cy} 0 0`
                      return (
                        <g key={node.id}>
                          <path
                            d={pathD}
                            fill="none"
                            stroke={node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle]}
                            strokeOpacity={node.glow || hoveredId === node.id ? 0.85 : 0.3}
                            strokeWidth={node.glow || hoveredId === node.id ? 2.4 : 1.25}
                            filter={node.glow || hoveredId === node.id ? 'url(#thread-glow)' : undefined}
                          />
                          {/* Travelling golden spark pulse along thread when someone has a new post waiting! */}
                          {node.glow && !reduce && (
                            <circle r="4" fill="#F9BE62" filter="url(#thread-glow)">
                              <animateMotion dur="2.6s" repeatCount="indefinite" path={pathD} />
                            </circle>
                          )}
                        </g>
                      )
                    })}
                  </svg>

                  {/* Centre Sun: YOU */}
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
                    <p className="mt-2 whitespace-nowrap rounded-full border border-[#F2A33A]/45 bg-[#0E0F22]/90 px-3 py-0.5 text-xs font-bold text-[#F6B95E] backdrop-blur">
                      {mesh.me.name} · You
                    </p>
                  </div>

                  {/* Ornate Arched Haveli Door Portals */}
                  {positioned.map((node) => (
                    <motion.button
                      key={node.id}
                      type="button"
                      whileHover={reduce ? undefined : { scale: 1.12 }}
                      whileTap={reduce ? undefined : { scale: 0.95 }}
                      onMouseEnter={() => setHoveredId(node.id)}
                      onMouseLeave={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                      onFocus={() => setHoveredId(node.id)}
                      onBlur={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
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
                          <span aria-hidden="true" className="pointer-events-none absolute inset-y-2 left-1/2 w-px -translate-x-1/2 bg-[#F2A33A]/20" />
                          <span
                            className={`display relative z-10 text-[#F6EFE2] ${dense ? 'text-xl' : 'text-3xl'}`}
                            style={{ textShadow: node.glow ? '0 0 14px rgba(242,163,58,0.65)' : undefined }}
                          >
                            {node.name.charAt(0).toUpperCase()}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`absolute bottom-1.5 h-1.5 w-4 rounded-full ${node.glow ? 'diya-flicker' : ''}`}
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
                          {node.glow ? 'Tap for film mode' : node.relation}
                        </p>
                      )}
                    </motion.button>
                  ))}
                </div>
              </div>

              <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
                <p className="rounded-full border border-[#F6EFE2]/14 bg-[#0E0F22]/80 px-3 py-1 text-[11px] text-[#F6EFE2]/75 backdrop-blur-md">
                  Drag to pan · Scroll to zoom · Tap any door for B&amp;W film reveal
                </p>
                <span className="hidden rounded-full border border-[#F2A33A]/35 bg-[#0E0F22]/80 px-3 py-1 text-[11px] text-[#F6B95E] backdrop-blur-md sm:inline-block">
                  Scroll down for full circle directory ↓
                </span>
              </div>
            </motion.div>
          )}

          {/* Accessible List View */}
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
                    backgroundColor: node.glow ? 'rgba(242,163,58,0.1)' : 'rgba(22,23,48,0.85)',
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
                    <span className="text-xs text-[#F6EFE2]/55">{node.memory_count}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scroll-Reveal Family & Friends Doorway Directory (keeps everyone organized below the canvas!) */}
        {mesh && mesh.nodes.length > 0 && viewMode === 'mesh' && (
          <motion.section
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="mt-4 pb-8"
          >
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F6B95E]">All doorways</p>
                <h2 className="display mt-0.5 text-2xl text-[#F6EFE2] md:text-3xl">Your circle at a glance</h2>
              </div>
              <Link to="/universe" className="text-xs font-semibold text-[#F6EFE2]/72 hover:text-[#F6B95E]">
                Swipe Universe →
              </Link>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {(['family', 'friends', 'others'] as const).map((circle) => {
                const members = filteredNodes.filter((n) => n.circle === circle)
                return (
                  <div
                    key={circle}
                    className="rounded-3xl border border-[#F6EFE2]/12 bg-[#14152B]/80 p-4 backdrop-blur-md"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-[#F6EFE2]/85">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: CIRCLE_COLOR[circle] }} />
                        {circle}
                      </span>
                      <span className="text-[11px] text-[#F6EFE2]/50">{members.length}</span>
                    </div>

                    {members.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => navigate('/account')}
                        className="flex w-full items-center justify-center rounded-2xl border border-dashed border-[#F6EFE2]/16 bg-[#0E0F22]/45 py-5 text-xs font-semibold text-[#F6EFE2]/58 hover:border-[#F2A33A]/50 hover:text-[#F6B95E]"
                      >
                        + Invite into {circle}
                      </button>
                    ) : (
                      <ul className="grid gap-2">
                        {members.map((node) => (
                          <li key={node.id}>
                            <button
                              type="button"
                              onClick={() => enterDoor({ id: node.id, name: node.name, color: CIRCLE_COLOR[node.circle] })}
                              className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-[#F6EFE2]/8 bg-[#0E0F22]/70 px-3 py-2.5 text-left transition-colors hover:border-[#F2A33A]/50"
                            >
                              <div className="flex items-center gap-3">
                                <div
                                  className="flex h-10 w-9 items-center justify-center rounded-t-full rounded-b border bg-[#1B1C3A]"
                                  style={{ borderColor: node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle] }}
                                >
                                  <span className="display text-lg text-[#F6EFE2]">
                                    {node.name.charAt(0).toUpperCase()}
                                  </span>
                                </div>
                                <div>
                                  <p className="text-sm font-semibold text-[#F6EFE2] group-hover:text-[#F8C268]">
                                    {node.name}
                                  </p>
                                  <p className="text-[11px] capitalize text-[#F6EFE2]/58">{node.relation}</p>
                                </div>
                              </div>
                              {node.glow_count > 0 ? (
                                <span className="rounded-full bg-[#F2A33A] px-2 py-0.5 text-[10px] font-bold text-[#0E0F22]">
                                  {node.glow_count} new
                                </span>
                              ) : (
                                <span className="text-xs text-[#F6EFE2]/40 group-hover:text-[#F6B95E]">→</span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
            </div>
          </motion.section>
        )}

        {voiceNote && <p className="text-xs text-[#F6EFE2]/65">Heard: “{voiceNote}”</p>}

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
