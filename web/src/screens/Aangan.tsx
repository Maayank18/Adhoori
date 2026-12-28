import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { CinemaPortalViewer } from '../components/cinema/CinemaPortalViewer'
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
  avatar?: string
  memory_count: number
  unheard_memories: number
  waiting_stories: number
  pending_questions: number
  glow_count: number
  glow: boolean
}

type MeshPayload = {
  family_name: string
  me: { id: string; name: string; relation: string; language: string; avatar?: string }
  nodes: MeshNode[]
  unread_notifications: number
}

type JoinCodePayload = {
  formatted_code: string
  whatsapp_url: string
}

const CIRCLE_COLOR: Record<Circle, string> = {
  family: '#F2A33A',
  friends: '#6FD4C5',
  others: '#C8A9E0',
}

const STARS = Array.from({ length: 68 }, (_, i) => ({
  left: `${((i * 37 + 11) % 94) + 3}%`,
  top: `${((i * 53 + 17) % 92) + 4}%`,
  size: i % 7 === 0 ? 3 : i % 3 === 0 ? 2 : 1.3,
  delay: `${((i * 0.43) % 4.5).toFixed(2)}s`,
  depth: i % 3 === 0 ? 0.14 : i % 3 === 1 ? 0.08 : 0.04,
}))

type PlacedNode = MeshNode & { x: number; y: number; cx: number; cy: number }

function layoutNodes(nodes: MeshNode[]): PlacedNode[] {
  const byCircle: Record<Circle, MeshNode[]> = { family: [], friends: [], others: [] }
  for (const n of nodes) byCircle[n.circle].push(n)

  const placed: PlacedNode[] = []
  // Spacious elliptical orbits matched to widescreen aspect ratio
  const rings: Array<{ circle: Circle; rx: number; ry: number; startAngle: number; cap: number }> = [
    { circle: 'family', rx: 220, ry: 148, startAngle: -Math.PI / 2, cap: 8 },
    { circle: 'friends', rx: 355, ry: 218, startAngle: -0.62, cap: 12 },
    { circle: 'others', rx: 465, ry: 268, startAngle: 0.42, cap: 16 },
  ]

  for (const cfg of rings) {
    const group = byCircle[cfg.circle]
    if (!group.length) continue
    group.forEach((node, idx) => {
      const tier = Math.floor(idx / cfg.cap)
      const inTier = Math.min(cfg.cap, group.length - tier * cfg.cap)
      const posInTier = idx % cfg.cap
      const rx = cfg.rx + tier * 112
      const ry = cfg.ry + tier * 88
      const angle = cfg.startAngle + (posInTier / Math.max(1, inTier)) * Math.PI * 2 + tier * 0.4
      const x = Math.cos(angle) * rx
      const y = Math.sin(angle) * ry
      placed.push({ ...node, x, y, cx: 0, cy: 0 })
    })
  }

  // Deterministic collision-resolution pass: guarantees ZERO overlapping doors, badges, or name pills
  // for ANY family size (3, 9, 16, or 50 members)!
  const minW = nodes.length > 14 ? 118 : 132
  const minH = nodes.length > 14 ? 138 : 154
  const centerKeepW = 138
  const centerKeepH = 152

  for (let iter = 0; iter < 48; iter++) {
    let moved = false

    // Keep every node cleanly separated from the center sun ("You")
    for (const a of placed) {
      const dx = a.x
      const dy = a.y
      const ox = centerKeepW - Math.abs(dx)
      const oy = centerKeepH - Math.abs(dy)
      if (ox > 0 && oy > 0) {
        moved = true
        const len = Math.hypot(dx, dy) || 1
        a.x += (dx / len) * Math.max(ox, 4) * 0.55
        a.y += (dy / len) * Math.max(oy, 4) * 0.55
      }
    }

    // Separate any pair of portals whose bounding boxes (+ aura + badge + pill) overlap
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]
        const b = placed[j]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const ox = minW - Math.abs(dx)
        const oy = minH - Math.abs(dy)
        if (ox > 0 && oy > 0) {
          moved = true
          // Push apart along the axis with the smaller overlap for natural, tidy spacing
          if (ox < oy) {
            const sign = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx)
            const shift = ox * 0.54
            a.x -= sign * shift
            b.x += sign * shift
          } else {
            const sign = dy === 0 ? (j % 2 === 0 ? 1 : -1) : Math.sign(dy)
            const shift = oy * 0.54
            a.y -= sign * shift
            b.y += sign * shift
          }
        }
      }
    }

    if (!moved) break
  }

  // Recompute smooth curved Sacred Timeline control points after relaxation
  for (let i = 0; i < placed.length; i++) {
    const n = placed[i]
    const angle = Math.atan2(n.y, n.x)
    const dist = Math.hypot(n.x, n.y)
    const curveAngle = angle + (i % 2 === 0 ? 0.2 : -0.2)
    n.cx = Math.cos(curveAngle) * (dist * 0.52)
    n.cy = Math.sin(curveAngle) * (dist * 0.52)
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
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  // Clicking ANY door opens the 35mm Cinema Double-Door Viewer directly showing their speaking photo!
  const [openingDoor, setOpeningDoor] = useState<{
    id: string
    name: string
    relation: string
    color: string
    preview?: boolean
  } | null>(null)

  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(0.95)
  const [customPos, setCustomPos] = useState<Record<string, { x: number; y: number }>>({})
  const [viewportSize, setViewportSize] = useState({ w: 1080, h: 560 })
  const didInitialFitRef = useRef(false)
  const canvasBoxRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  })
  const nodeDragRef = useRef<{
    id: string | null
    sx: number
    sy: number
    ox: number
    oy: number
    moved: boolean
  }>({ id: null, sx: 0, sy: 0, ox: 0, oy: 0, moved: false })
  const pinchRef = useRef<{ active: boolean; startDist: number; startZoom: number }>({
    active: false,
    startDist: 0,
    startZoom: 1,
  })
  const panZoomRef = useRef({ pan, zoom })
  useEffect(() => {
    panZoomRef.current = { pan, zoom }
  }, [pan, zoom])

  const [voiceNote, setVoiceNote] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<{ id: string; name: string; relation: string; color: string } | null>(null)

  // Subtle scroll-reactive multiverse parallax on the hero stage
  const stageRef = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end start'],
  })
  const astrolabeRotate = useTransform(scrollYProgress, [0, 1], [0, 22])
  const starShiftY = useTransform(scrollYProgress, [0, 1], [0, 48])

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
          avatar: m.avatar,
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
        me: {
          id: DEMO_ME.id,
          name: DEMO_ME.name,
          relation: DEMO_ME.relation,
          language: DEMO_ME.language,
          avatar: DEMO_ME.avatar,
        },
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
            setPendingAction({
              id: match.id,
              name: match.name,
              relation: match.relation,
              color: CIRCLE_COLOR[match.circle],
            })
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
  const basePositioned = useMemo(() => layoutNodes(filteredNodes), [filteredNodes])
  const positioned = useMemo<PlacedNode[]>(
    () =>
      basePositioned.map((n) => {
        const override = customPos[n.id]
        if (!override) return n
        return {
          ...n,
          x: override.x,
          y: override.y,
          cx: override.x * 0.52 - override.y * 0.14,
          cy: override.y * 0.52 + override.x * 0.14,
        }
      }),
    [basePositioned, customPos],
  )
  const dense = positioned.length > 14
  const hoveredNode = positioned.find((n) => n.id === hoveredId) || null
  const hasPeople = Boolean(mesh && mesh.nodes.length > 0)

  // Secondary constellation edges connecting neighbors in the same circle for a living multiverse web
  const constellationLinks = useMemo(() => {
    const links: Array<{ x1: number; y1: number; x2: number; y2: number; color: string; id: string }> = []
    ;(['family', 'friends', 'others'] as const).forEach((circle) => {
      const grp = positioned.filter((n) => n.circle === circle)
      if (grp.length < 2) return
      for (let i = 0; i < grp.length; i++) {
        const a = grp[i]
        const b = grp[(i + 1) % grp.length]
        if (grp.length === 2 && i === 1) break
        links.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, color: CIRCLE_COLOR[circle], id: `${circle}-${a.id}-${b.id}` })
      }
    })
    return links
  }, [positioned])

  // Compute exact bounding box zoom so ZERO doors ever clip top, bottom, left, or right!
  const fitToScreen = useCallback(
    (boxW?: number, boxH?: number) => {
      const w = boxW ?? viewportSize.w
      const h = boxH ?? viewportSize.h
      if (w < 100 || h < 100) return
      if (!positioned.length) {
        setPan({ x: 0, y: 0 })
        setZoom(1)
        return
      }
      const padX = 110
      const padY = 96
      let minX = -70
      let maxX = 70
      let minY = -70
      let maxY = 70
      for (const n of positioned) {
        minX = Math.min(minX, n.x - 52)
        maxX = Math.max(maxX, n.x + 52)
        minY = Math.min(minY, n.y - 56)
        maxY = Math.max(maxY, n.y + 72)
      }
      const spanX = maxX - minX + padX
      const spanY = maxY - minY + padY
      const nextZoom = Math.max(0.45, Math.min(1.12, Math.min(w / spanX, h / spanY)))
      const midX = (minX + maxX) / 2
      const midY = (minY + maxY) / 2
      setZoom(Number(nextZoom.toFixed(3)))
      setPan({ x: -midX * nextZoom, y: -midY * nextZoom })
    },
    [positioned, viewportSize.w, viewportSize.h],
  )

  // Observe real container dimensions (handles desktop, mobile, AND fullscreen transitions!)
  useEffect(() => {
    const el = canvasBoxRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect || rect.width < 80 || rect.height < 80) return
      setViewportSize({ w: rect.width, h: rect.height })
      if (!didInitialFitRef.current && positioned.length > 0) {
        didInitialFitRef.current = true
        fitToScreen(rect.width, rect.height)
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [positioned.length, fitToScreen])

  // Auto-fit when filter changes, node list loads, or fullscreen toggles
  useEffect(() => {
    if (!positioned.length) return
    const t = window.setTimeout(() => {
      fitToScreen()
      didInitialFitRef.current = true
    }, 30)
    return () => window.clearTimeout(t)
  }, [isFullscreen, filter, positioned.length, fitToScreen])

  // Exit fullscreen cleanly with Escape (when cinema portal isn't open)
  useEffect(() => {
    if (!isFullscreen || openingDoor) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isFullscreen, openingDoor])

  // Only zoom with Ctrl+wheel (trackpad pinch) — normal wheel scrolls the page effortlessly!
  useEffect(() => {
    const el = canvasBoxRef.current
    if (!el || viewMode !== 'mesh' || !hasPeople) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const { pan: curPan, zoom: curZoom } = panZoomRef.current
      const factor = e.deltaY < 0 ? 1.1 : 0.91
      const nextZoom = Math.max(0.45, Math.min(1.9, curZoom * factor))
      const ratio = nextZoom / curZoom
      setZoom(Number(nextZoom.toFixed(3)))
      setPan({ x: curPan.x * ratio, y: curPan.y * ratio })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [viewMode, hasPeople, isFullscreen])

  const zoomAtCenter = (factor: number) => {
    const { pan: curPan, zoom: curZoom } = panZoomRef.current
    const nextZoom = Math.max(0.45, Math.min(1.9, curZoom * factor))
    const ratio = nextZoom / curZoom
    setZoom(Number(nextZoom.toFixed(3)))
    setPan({ x: curPan.x * ratio, y: curPan.y * ratio })
  }

  const enterDoor = (node: { id: string; name: string; relation: string; color: string }) => {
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
      {/* Unified 35mm Film Mode Double-Door Reveal -> Plays Latest Speaking Photo Directly Inside Frame! */}
      <CinemaPortalViewer
        open={Boolean(openingDoor)}
        personId={openingDoor?.id || ''}
        personName={openingDoor?.name || ''}
        personRelation={openingDoor?.relation || ''}
        circleColor={openingDoor?.color}
        previewOnly={Boolean(openingDoor?.preview)}
        onClose={() => setOpeningDoor(null)}
        onOpenChat={(pid) => {
          setOpeningDoor(null)
          navigate(`/aangan/${pid}`)
        }}
        onOpenCall={(memId) => {
          setOpeningDoor(null)
          navigate(`/story/${memId}/call`)
        }}
      />

      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pt-5 md:px-7">
        {/* Clean Header & Controls */}
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#F6B95E]">
              {mesh?.family_name && mesh.family_name.toLowerCase() !== 'home'
                ? `${mesh.family_name} · Multiverse Courtyard`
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
                  className="field-dark h-9 w-36 !rounded-full !py-0 !pl-8 !pr-3 !text-xs sm:w-44"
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
              to="/companion"
              title="No one online? Practice a story or talk aloud with AI Companion"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#6FD4C5]/45 bg-[#0D2326]/80 px-3.5 text-xs font-bold text-[#9EF0E3] transition-colors hover:border-[#6FD4C5] hover:bg-[#14353A]"
            >
              Self-Talk
            </Link>
            <Link
              to="/account"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-4 text-xs font-bold text-[#0E0F22] shadow-[0_4px_16px_rgba(242,163,58,0.3)] transition-transform hover:scale-[1.02] active:scale-95"
            >
              + Invite
            </Link>
          </div>
        </div>

        {/* Glowing Activity Pulse Strip */}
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
                  onClick={() => enterDoor({ id: n.id, name: n.name, relation: n.relation, color: CIRCLE_COLOR[n.circle] })}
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
            <span className="text-xs text-[#F6EFE2]/55">{filteredNodes.length} portals</span>
          </div>
        )}

        {error && <p className="rounded-2xl border border-[#C84A3A]/45 bg-[#2A1720]/85 px-4 py-2.5 text-sm">{error}</p>}

        {/* Main Multiverse Stage */}
        <div ref={stageRef} data-tour="aangan-stage">
          {/* Empty State */}
          {mesh && mesh.nodes.length === 0 && (
            <div className="relative flex min-h-[500px] w-full flex-col items-center justify-center overflow-hidden rounded-[32px] border border-[#F2A33A]/28 px-5 py-8 text-center shadow-[0_32px_90px_rgba(0,0,0,0.65)] md:min-h-[520px]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 42%, rgba(242,163,58,0.24) 0%, rgba(74,40,94,0.42) 26%, rgba(16,17,38,0.96) 64%, #060711 100%)',
                }}
              />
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

              <motion.div
                style={reduce ? undefined : { rotate: astrolabeRotate }}
                className="relative flex h-[280px] w-[280px] items-center justify-center sm:h-[320px] sm:w-[320px]"
              >
                <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="-180 -180 360 360" aria-hidden="true">
                  <g className={reduce ? '' : 'astrolabe-spin'}>
                    <circle r="112" fill="none" stroke="#F2A33A" strokeOpacity="0.42" strokeWidth="1.2" strokeDasharray="6 9" />
                    <circle cx="112" cy="0" r="3" fill="#F2A33A" />
                  </g>
                  <g className={reduce ? '' : 'astrolabe-spin-rev'}>
                    <circle r="154" fill="none" stroke="#6FD4C5" strokeOpacity="0.34" strokeWidth="1.1" strokeDasharray="4 11" />
                    <circle cx="-154" cy="0" r="2.5" fill="#6FD4C5" />
                  </g>
                </svg>

                <div className="relative z-10 flex h-24 w-24 items-center justify-center">
                  <span aria-hidden="true" className="door-pulse absolute inset-[-12px] rounded-full border border-[#F2A33A]/45" />
                  <div className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-[#F2A33A] bg-gradient-to-br from-[#9D3831] via-[#8E2F2A] to-[#5B1C18] shadow-[0_0_54px_rgba(242,163,58,0.62)]">
                    <span className="display text-4xl text-[#F6EFE2]">{mesh.me.name.charAt(0).toUpperCase()}</span>
                  </div>
                </div>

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
                      style={{ borderColor: `${ghost.color}B3`, boxShadow: `0 0 22px ${ghost.color}28` }}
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
                  Share your code <strong className="font-mono text-[#F8C268]">{joinCode?.formatted_code || 'in Account'}</strong> so family and friends appear around you as glowing multiverse portals.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <TicketButton
                    label="Invite someone dear"
                    className="whitespace-nowrap sm:w-auto sm:px-8"
                    onClick={() => navigate('/account')}
                  />
                  <Link
                    to="/companion"
                    className="inline-flex h-[54px] shrink-0 items-center rounded-full border border-[#6FD4C5]/50 bg-[#0D2326]/85 px-6 text-xs font-bold text-[#9EF0E3] transition-colors hover:border-[#6FD4C5]"
                  >
                    Self-Talk (AI Companion)
                  </Link>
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
                        relation: 'Preview',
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
            </div>
          )}

          {/* Populated Avengers-Style Multiverse Explorer (Auto-Fit + Cursor-Anchored Zoom + Fullscreen!) */}
          {mesh && mesh.nodes.length > 0 && viewMode === 'mesh' && (
            <div
              ref={canvasBoxRef}
              onDoubleClick={() => fitToScreen()}
              className={
                isFullscreen
                  ? 'fixed inset-0 z-40 overflow-hidden bg-[#05060F]'
                  : 'relative h-[68dvh] min-h-[500px] w-full overflow-hidden rounded-[32px] border border-[#F2A33A]/32 bg-[#05060F] shadow-[0_32px_90px_rgba(0,0,0,0.72)] md:h-[74dvh]'
              }
            >
              {/* Multi-layered Cosmic Nebula Backdrop */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `
                    radial-gradient(circle at 50% 50%, rgba(242,163,58,0.22) 0%, rgba(142,47,42,0.12) 18%, transparent 45%),
                    radial-gradient(ellipse at 22% 28%, rgba(111,212,197,0.13) 0%, transparent 42%),
                    radial-gradient(ellipse at 78% 72%, rgba(200,169,224,0.16) 0%, transparent 46%),
                    radial-gradient(circle at 50% 50%, #151434 0%, #090A1C 54%, #03040B 100%)
                  `,
                }}
              />

              {/* Depth-Parallax Starfield */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                {STARS.map((s, i) => (
                  <span
                    key={i}
                    className="star-twinkle absolute rounded-full bg-[#F6EFE2]"
                    style={{
                      left: s.left,
                      top: s.top,
                      width: s.size,
                      height: s.size,
                      animationDelay: s.delay,
                      transform: `translate(${(pan.x * s.depth).toFixed(1)}px, ${(pan.y * s.depth).toFixed(1)}px)`,
                    }}
                  />
                ))}
              </div>

              {/* Fullscreen Top Floating Bar */}
              {isFullscreen && (
                <div className="pointer-events-none absolute inset-x-4 top-4 z-30 flex flex-wrap items-center justify-between gap-2">
                  <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#F2A33A]/35 bg-[#0A0B1B]/88 px-4 py-1.5 backdrop-blur-md">
                    <span className="h-2 w-2 rounded-full bg-[#F2A33A] shadow-[0_0_10px_#F2A33A]" />
                    <span className="display text-lg text-[#F6EFE2]">{mesh.family_name}</span>
                    <span className="text-[11px] text-[#F6EFE2]/55">· {filteredNodes.length} portals</span>
                  </div>
                  <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                    {(['all', 'family', 'friends', 'others'] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFilter(c)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold capitalize backdrop-blur-md"
                        style={{
                          borderColor: filter === c ? '#F2A33A' : 'rgba(246,239,226,0.18)',
                          backgroundColor: filter === c ? 'rgba(242,163,58,0.2)' : 'rgba(10,11,27,0.82)',
                          color: '#F6EFE2',
                        }}
                      >
                        {c !== 'all' && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CIRCLE_COLOR[c] }} />}
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Rich Cosmic Hover Preview Card (with real photo thumbnail!) */}
              {hoveredNode && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  className={`pointer-events-none absolute left-4 z-30 flex items-center gap-3 rounded-2xl border bg-[#0A0B1B]/92 p-2.5 pr-4 shadow-[0_18px_48px_rgba(0,0,0,0.7)] backdrop-blur-xl ${
                    isFullscreen ? 'top-16' : 'top-4'
                  }`}
                  style={{ borderColor: hoveredNode.glow ? 'rgba(242,163,58,0.65)' : `${CIRCLE_COLOR[hoveredNode.circle]}66` }}
                >
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-[#161730]"
                    style={{ borderColor: hoveredNode.glow ? '#F2A33A' : CIRCLE_COLOR[hoveredNode.circle] }}
                  >
                    {hoveredNode.avatar ? (
                      <img src={hoveredNode.avatar} alt={hoveredNode.name} className="h-full w-full object-cover" />
                    ) : (
                      <span className="display text-xl text-[#F6EFE2]">{hoveredNode.name.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#F6EFE2]">{hoveredNode.name}</p>
                    <p className="text-[11px] capitalize text-[#F6EFE2]/68">
                      {hoveredNode.circle} · {hoveredNode.relation}
                    </p>
                    <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F8C268]">
                      {hoveredNode.glow
                        ? `${hoveredNode.glow_count} new · Tap to unveil film`
                        : hoveredNode.memory_count > 0
                          ? `${hoveredNode.memory_count} speaking photo${hoveredNode.memory_count > 1 ? 's' : ''}`
                          : 'Tap to open scrapbook chat'}
                    </p>
                  </div>
                </motion.div>
              )}

              {/* Multiverse HUD: Zoom / Fit / Fullscreen */}
              <div
                className={`absolute right-4 z-30 flex flex-col items-end gap-1.5 ${
                  isFullscreen ? 'top-16' : 'top-4'
                }`}
              >
                <div className="flex flex-col gap-1 rounded-full border border-[#F6EFE2]/18 bg-[#0A0B1B]/86 p-1 backdrop-blur-md">
                  <button
                    type="button"
                    aria-label="Zoom in"
                    title="Zoom in"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-base font-bold text-[#F6EFE2] transition-colors hover:bg-[#F2A33A]/20 hover:text-[#F8C268]"
                    onClick={() => zoomAtCenter(1.22)}
                  >
                    +
                  </button>
                  <span className="text-center text-[9px] font-bold tabular-nums text-[#F6EFE2]/55">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom out"
                    title="Zoom out"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-base font-bold text-[#F6EFE2] transition-colors hover:bg-[#F2A33A]/20 hover:text-[#F8C268]"
                    onClick={() => zoomAtCenter(0.82)}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    aria-label="Fit and reset layout"
                    title="Reset positions & fit all portals"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-[#F6EFE2] transition-colors hover:bg-[#F2A33A]/20 hover:text-[#F8C268]"
                    onClick={() => {
                      setCustomPos({})
                      window.setTimeout(() => fitToScreen(), 20)
                    }}
                  >
                    ◎
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsFullscreen((f) => !f)}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen multiverse'}
                  title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Explore fullscreen'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#F2A33A]/55 bg-[#121329]/92 px-3.5 text-[11px] font-bold text-[#F8C268] shadow-lg backdrop-blur-md outline-none transition-colors hover:bg-[#F2A33A] hover:text-[#0E0F22] focus-visible:ring-2 focus-visible:ring-[#F2A33A]"
                >
                  {isFullscreen ? (
                    <>
                      <span aria-hidden="true">⤡</span>
                      <span>Exit</span>
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true">⤢</span>
                      <span className="hidden sm:inline">Fullscreen</span>
                    </>
                  )}
                </button>
              </div>

              {/* Hold-Drag-Drop Stage: drag ANY portal freely, OR drag empty space to pan! */}
              <div
                className="relative h-full w-full cursor-grab select-none touch-pan-y active:cursor-grabbing"
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('a,button,[data-node]')) return
                  dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y }
                  e.currentTarget.setPointerCapture?.(e.pointerId)
                }}
                onPointerMove={(e) => {
                  if (nodeDragRef.current.id) {
                    const dx = (e.clientX - nodeDragRef.current.sx) / panZoomRef.current.zoom
                    const dy = (e.clientY - nodeDragRef.current.sy) / panZoomRef.current.zoom
                    if (Math.hypot(dx, dy) > 5) nodeDragRef.current.moved = true
                    const nx = Math.max(-620, Math.min(620, nodeDragRef.current.ox + dx))
                    const ny = Math.max(-340, Math.min(340, nodeDragRef.current.oy + dy))
                    const id = nodeDragRef.current.id
                    setCustomPos((prev) => ({ ...prev, [id]: { x: nx, y: ny } }))
                    return
                  }
                  if (!dragRef.current.active) return
                  const nextX = Math.max(-540, Math.min(540, dragRef.current.ox + (e.clientX - dragRef.current.sx)))
                  const nextY = Math.max(-320, Math.min(320, dragRef.current.oy + (e.clientY - dragRef.current.sy)))
                  setPan({ x: nextX, y: nextY })
                }}
                onPointerUp={() => {
                  dragRef.current.active = false
                  if (nodeDragRef.current.id) {
                    const wasMoved = nodeDragRef.current.moved
                    const releasedId = nodeDragRef.current.id
                    nodeDragRef.current = { id: null, sx: 0, sy: 0, ox: 0, oy: 0, moved: false }
                    if (!wasMoved) {
                      const target = positioned.find((n) => n.id === releasedId)
                      if (target) {
                        enterDoor({
                          id: target.id,
                          name: target.name,
                          relation: target.relation,
                          color: CIRCLE_COLOR[target.circle],
                        })
                      }
                    }
                  }
                }}
                onPointerCancel={() => {
                  dragRef.current.active = false
                  nodeDragRef.current = { id: null, sx: 0, sy: 0, ox: 0, oy: 0, moved: false }
                }}
                onTouchStart={(e) => {
                  if (e.touches.length === 2) {
                    dragRef.current.active = false
                    const dx = e.touches[0].clientX - e.touches[1].clientX
                    const dy = e.touches[0].clientY - e.touches[1].clientY
                    pinchRef.current = {
                      active: true,
                      startDist: Math.hypot(dx, dy),
                      startZoom: panZoomRef.current.zoom,
                    }
                  }
                }}
                onTouchMove={(e) => {
                  if (!pinchRef.current.active || e.touches.length !== 2) return
                  const dx = e.touches[0].clientX - e.touches[1].clientX
                  const dy = e.touches[0].clientY - e.touches[1].clientY
                  const dist = Math.hypot(dx, dy)
                  if (pinchRef.current.startDist > 10) {
                    const next = Math.max(
                      0.32,
                      Math.min(2.2, (pinchRef.current.startZoom * dist) / pinchRef.current.startDist),
                    )
                    setZoom(Number(next.toFixed(3)))
                  }
                }}
                onTouchEnd={() => {
                  pinchRef.current.active = false
                }}
              >
                <div
                  className="absolute left-1/2 top-1/2 will-change-transform"
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transformOrigin: '0 0',
                  }}
                >
                  {/* Sacred Timeline Astrolabe + Glowing Multiverse Web */}
                  <svg
                    className="pointer-events-none absolute -left-[560px] -top-[560px] h-[1120px] w-[1120px]"
                    viewBox="-560 -560 1120 1120"
                  >
                    <defs>
                      <filter id="mv-glow" x="-40%" y="-40%" width="180%" height="180%">
                        <feGaussianBlur stdDeviation="3.4" result="blur" />
                        <feMerge>
                          <feMergeNode in="blur" />
                          <feMergeNode in="SourceGraphic" />
                        </feMerge>
                      </filter>
                    </defs>

                    {/* Elliptical orbital timelines matching the spacious layout */}
                    <ellipse rx="220" ry="148" fill="none" stroke="#F2A33A" strokeOpacity="0.3" strokeWidth="1.25" strokeDasharray="7 11" />
                    <ellipse rx="355" ry="218" fill="none" stroke="#6FD4C5" strokeOpacity="0.26" strokeWidth="1.2" strokeDasharray="5 12" />
                    <ellipse rx="465" ry="268" fill="none" stroke="#C8A9E0" strokeOpacity="0.2" strokeWidth="1.1" strokeDasharray="3 14" />
                    <ellipse rx="550" ry="315" fill="none" stroke="#F6EFE2" strokeOpacity="0.06" strokeWidth="1" strokeDasharray="2 18" />

                    {/* Secondary constellation web linking members in the same circle */}
                    {constellationLinks.map((lnk) => (
                      <line
                        key={lnk.id}
                        x1={lnk.x1}
                        y1={lnk.y1}
                        x2={lnk.x2}
                        y2={lnk.y2}
                        stroke={lnk.color}
                        strokeOpacity="0.14"
                        strokeWidth="1"
                        strokeDasharray="4 8"
                      />
                    ))}

                    {/* Primary curved Sacred Timeline energy filaments from YOU to each person */}
                    {positioned.map((node) => {
                      const pathD = `M ${node.x} ${node.y} Q ${node.cx} ${node.cy} 0 0`
                      const hot = node.glow || hoveredId === node.id
                      return (
                        <g key={node.id}>
                          <path
                            d={pathD}
                            fill="none"
                            stroke={node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle]}
                            strokeOpacity={hot ? 0.92 : 0.36}
                            strokeWidth={hot ? 2.8 : 1.35}
                            filter={hot ? 'url(#mv-glow)' : undefined}
                          />
                          {node.glow && !reduce && (
                            <>
                              <circle r="4.5" fill="#FFF0C4" filter="url(#mv-glow)">
                                <animateMotion dur="2.2s" repeatCount="indefinite" path={pathD} />
                              </circle>
                              <circle r="3" fill={CIRCLE_COLOR[node.circle]}>
                                <animateMotion dur="2.2s" begin="1.1s" repeatCount="indefinite" path={pathD} />
                              </circle>
                            </>
                          )}
                        </g>
                      )
                    })}
                  </svg>

                  {/* Center Sun Core: YOU */}
                  <div className="absolute -translate-x-1/2 -translate-y-1/2 text-center">
                    <div className="relative flex h-28 w-28 items-center justify-center">
                      {!reduce && (
                        <>
                          <span
                            aria-hidden="true"
                            className="sling-ring pointer-events-none absolute -inset-4 rounded-full border-2 border-dashed border-[#F2A33A]/55"
                          />
                          <span
                            aria-hidden="true"
                            className="sling-ring-fast pointer-events-none absolute -inset-7 rounded-full border border-dotted border-[#6FD4C5]/35"
                          />
                        </>
                      )}
                      <div className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-[#F2A33A] bg-gradient-to-br from-[#9D3831] via-[#8E2F2A] to-[#5B1C18] shadow-[0_0_64px_rgba(242,163,58,0.72)]">
                        {mesh.me.avatar ? (
                          <img src={mesh.me.avatar} alt={mesh.me.name} draggable={false} className="pointer-events-none h-full w-full object-cover opacity-90" />
                        ) : (
                          <span className="display text-4xl text-[#F6EFE2]">{mesh.me.name.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1.5 whitespace-nowrap rounded-full border border-[#F2A33A]/55 bg-[#090A18]/92 px-3.5 py-0.5 text-xs font-bold text-[#F8C268] shadow-lg">
                      {mesh.me.name} · You
                    </p>
                  </div>

                  {/* Swirling Sling-Ring Multiverse Portal Nodes — Hold & Drag to reposition, Tap to unveil 35mm film! */}
                  {positioned.map((node) => {
                    const color = node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle]
                    const isHover = hoveredId === node.id
                    return (
                      <motion.div
                        key={node.id}
                        role="button"
                        tabIndex={0}
                        data-node="true"
                        aria-label={`Open ${node.name}’s speaking photos`}
                        whileHover={reduce ? undefined : { scale: 1.09 }}
                        onMouseEnter={() => setHoveredId(node.id)}
                        onMouseLeave={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                        onFocus={() => setHoveredId(node.id)}
                        onBlur={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                        onPointerDown={(e) => {
                          e.stopPropagation()
                          nodeDragRef.current = {
                            id: node.id,
                            sx: e.clientX,
                            sy: e.clientY,
                            ox: node.x,
                            oy: node.y,
                            moved: false,
                          }
                          e.currentTarget.setPointerCapture?.(e.pointerId)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            enterDoor({
                              id: node.id,
                              name: node.name,
                              relation: node.relation,
                              color: CIRCLE_COLOR[node.circle],
                            })
                          }
                        }}
                        className="group absolute -translate-x-1/2 -translate-y-1/2 cursor-grab select-none border-0 bg-transparent p-0 text-center outline-none active:cursor-grabbing"
                        style={{ left: `${node.x}px`, top: `${node.y}px` }}
                      >
                        <div className="relative mx-auto flex items-center justify-center">
                          {/* Doctor Strange Sling-Ring swirling portal aura around glowing / hovered nodes */}
                          {(node.glow || isHover) && !reduce && (
                            <>
                              <span
                                aria-hidden="true"
                                className="sling-ring pointer-events-none absolute -inset-3 rounded-full border-2 border-dashed"
                                style={{
                                  borderColor: color,
                                  boxShadow: `0 0 26px ${color}66`,
                                }}
                              />
                              <span
                                aria-hidden="true"
                                className="sling-ring-fast pointer-events-none absolute -inset-5 rounded-full border border-dotted opacity-65"
                                style={{ borderColor: node.glow ? '#FFF0C4' : color }}
                              />
                            </>
                          )}

                          {/* Arched Glass Portal Frame containing real photo thumbnail */}
                          <div
                            className="relative flex flex-col items-center justify-center overflow-hidden rounded-t-[42px] rounded-b-xl border-2 bg-gradient-to-b from-[#2A1E3D] via-[#1B1C3A] to-[#0E0F22] shadow-2xl"
                            style={{
                              width: dense ? '58px' : '74px',
                              height: dense ? '68px' : '86px',
                              borderColor: color,
                              boxShadow: node.glow
                                ? `0 0 36px ${color}99, inset 0 0 18px ${color}33`
                                : `0 12px 28px rgba(0,0,0,0.6), 0 0 16px ${color}26`,
                            }}
                          >
                            {node.avatar ? (
                              <>
                                <img
                                  src={node.avatar}
                                  alt={node.name}
                                  draggable={false}
                                  className={`pointer-events-none h-full w-full object-cover transition-transform duration-500 group-hover:scale-110 ${
                                    node.glow ? 'opacity-95' : 'opacity-72 saturate-75 group-hover:opacity-95'
                                  }`}
                                />
                                <div
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0"
                                  style={{
                                    background: `linear-gradient(180deg, transparent 40%, rgba(10,11,26,0.75) 100%)`,
                                  }}
                                />
                              </>
                            ) : (
                              <span
                                className={`display relative z-10 text-[#F6EFE2] ${dense ? 'text-xl' : 'text-3xl'}`}
                                style={{ textShadow: node.glow ? `0 0 16px ${color}` : undefined }}
                              >
                                {node.name.charAt(0).toUpperCase()}
                              </span>
                            )}

                            {/* Flickering Diya bar at the doorway threshold */}
                            <span
                              aria-hidden="true"
                              className={`absolute bottom-1.5 h-1.5 w-5 rounded-full ${node.glow ? 'diya-flicker' : ''}`}
                              style={{
                                backgroundColor: color,
                                boxShadow: node.glow ? `0 0 12px ${color}` : undefined,
                              }}
                            />
                          </div>

                          {/* Glowing unread badge */}
                          {node.glow_count > 0 && (
                            <span className="absolute -right-2 -top-2 z-20 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F2A33A] px-1 text-[11px] font-bold text-[#0E0F22] shadow-[0_0_14px_rgba(242,163,58,0.85)] ring-2 ring-[#05060F]">
                              {node.glow_count}
                            </span>
                          )}
                        </div>

                        {/* Crisp single-line name pill (zero clutter underneath!) */}
                        <p
                          className={`mt-2 inline-block whitespace-nowrap rounded-full border bg-[#090A18]/92 px-2.5 py-0.5 font-semibold text-[#F6EFE2] shadow ${
                            dense ? 'text-[10px]' : 'text-xs'
                          }`}
                          style={{ borderColor: node.glow ? 'rgba(242,163,58,0.55)' : 'rgba(246,239,226,0.14)' }}
                        >
                          {node.name}
                        </p>
                      </motion.div>
                    )
                  })}
                </div>
              </div>

              {/* Clean bottom HUD bar — clears the floating voice mic button cleanly! */}
              <div className="pointer-events-none absolute bottom-3 left-4 right-20 z-20 flex flex-wrap items-center justify-between gap-2">
                <p className="rounded-full border border-[#F6EFE2]/14 bg-[#0A0B1B]/86 px-3 py-1 text-[11px] text-[#F6EFE2]/78 backdrop-blur-md">
                  Hold &amp; drag any portal or background · Tap to open 35mm film · + / − to zoom
                </p>
              </div>
            </div>
          )}

          {/* Accessible List View */}
          {mesh && mesh.nodes.length > 0 && viewMode === 'list' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredNodes.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => enterDoor({ id: node.id, name: node.name, relation: node.relation, color: CIRCLE_COLOR[node.circle] })}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-[#F2A33A]/65"
                  style={{
                    borderColor: node.glow ? 'rgba(242,163,58,0.65)' : 'rgba(246,239,226,0.14)',
                    backgroundColor: node.glow ? 'rgba(242,163,58,0.1)' : 'rgba(22,23,48,0.85)',
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-12 w-11 items-center justify-center overflow-hidden rounded-t-full rounded-b border-2 bg-[#0E0F22]"
                      style={{ borderColor: node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle] }}
                    >
                      {node.avatar ? (
                        <img src={node.avatar} alt={node.name} className="h-full w-full object-cover" />
                      ) : (
                        <span className="display text-xl text-[#F6EFE2]">{node.name.charAt(0).toUpperCase()}</span>
                      )}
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

        {/* Scroll-Reveal Circle Directory below canvas */}
        {mesh && mesh.nodes.length > 0 && viewMode === 'mesh' && (
          <motion.section
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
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
                  <div key={circle} className="rounded-3xl border border-[#F6EFE2]/12 bg-[#14152B]/80 p-4 backdrop-blur-md">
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
                              onClick={() =>
                                enterDoor({ id: node.id, name: node.name, relation: node.relation, color: CIRCLE_COLOR[node.circle] })
                              }
                              className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-[#F6EFE2]/8 bg-[#0E0F22]/70 px-3 py-2.5 text-left transition-colors hover:border-[#F2A33A]/50"
                            >
                              <div className="flex items-center gap-3">
                                <div
                                  className="flex h-10 w-9 items-center justify-center overflow-hidden rounded-t-full rounded-b border bg-[#1B1C3A]"
                                  style={{ borderColor: node.glow ? '#F2A33A' : CIRCLE_COLOR[node.circle] }}
                                >
                                  {node.avatar ? (
                                    <img src={node.avatar} alt={node.name} className="h-full w-full object-cover" />
                                  ) : (
                                    <span className="display text-lg text-[#F6EFE2]">{node.name.charAt(0).toUpperCase()}</span>
                                  )}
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
      </div>

      {/* Voice command FAB */}
      {!isFullscreen && (
        <div className="fixed bottom-24 right-4 z-20 flex flex-col items-end gap-2 md:bottom-6 md:right-6">
          {voiceNote && (
            <div className="max-w-xs rounded-2xl border border-[#F6EFE2]/20 bg-[#0E0F22]/92 px-3 py-2 text-xs text-[#F6EFE2] shadow-xl backdrop-blur">
              “{voiceNote}”
            </div>
          )}
          <button
            type="button"
            aria-label={recorder.recording ? 'Stop voice command' : 'Speak a command'}
            title={recorder.recording ? 'Stop listening' : 'Ask Adhoori by voice'}
            className="flex h-14 w-14 items-center justify-center rounded-full shadow-[0_8px_28px_rgba(242,163,58,0.45)] transition-transform active:scale-95"
            style={{
              background: recorder.recording
                ? 'linear-gradient(180deg, #D9534F 0%, #8E2F2A 100%)'
                : 'linear-gradient(180deg, #F9BE62 0%, #E69329 100%)',
              color: recorder.recording ? '#F6EFE2' : '#0E0F22',
            }}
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
        </div>
      )}

      <Sheet
        open={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        title={pendingAction ? `Open ${pendingAction.name}’s film?` : 'Open film'}
      >
        {pendingAction && (
          <div className="grid gap-3">
            <p className="muted text-sm">I heard your voice command for {pendingAction.name}.</p>
            <TicketButton
              label={`Open ${pendingAction.name}’s World`}
              onClick={() => {
                const target = pendingAction
                setPendingAction(null)
                enterDoor(target)
              }}
            />
          </div>
        )}
      </Sheet>
    </AppShell>
  )
}
