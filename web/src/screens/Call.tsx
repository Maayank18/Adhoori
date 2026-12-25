import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { copyFor } from '../app/i18n'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { Portrait } from '../components/cinema/Portrait'
import { TicketButton } from '../components/cinema/TicketButton'
import { useSession } from '../store/session'

type Join = { token: string; url: string; room: string; mock: string; story_id: string }

function playUnlockChime() {
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(523.25, ctx.currentTime)
    osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.16)
    gain.gain.setValueAtTime(0.08, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.65)
  } catch {
    /* ignore audio context failure */
  }
}

export function CallScreen({ elder = false }: { elder?: boolean }) {
  const params = useParams()
  const familyToken = useSession((s) => s.token)
  const memberName = useSession((s) => s.memberName)
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const [joined, setJoined] = useState(false)
  const [status, setStatus] = useState('Ready to connect')
  const [muted, setMuted] = useState(false)
  const [askerSpeaking, setAskerSpeaking] = useState(false)
  const [tellerSpeaking, setTellerSpeaking] = useState(false)
  const [audioBlocked, setAudioBlocked] = useState(false)
  const [overlap, setOverlap] = useState(0)
  const [connected, setConnected] = useState(false)
  const [photo, setPhoto] = useState<string | null>(null)
  const [tag, setTag] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.4 })
  const [follow, setFollow] = useState('Ask what happened next.')
  const [teller, setTeller] = useState('them')
  const [language, setLanguage] = useState('hi-IN')
  const [unlocked, setUnlocked] = useState(false)
  const [endedShort, setEndedShort] = useState(false)
  const [elderDone, setElderDone] = useState(false)

  const roomRef = useRef<Room | null>(null)
  const audioElsRef = useRef<Set<HTMLMediaElement>>(new Set())
  const chimedRef = useRef(false)
  const storyId = params.id || ''
  const elderToken = params.token || ''

  const cleanupAudio = () => {
    audioElsRef.current.forEach((el) => el.remove())
    audioElsRef.current.clear()
  }

  const attachAudio = (track: RemoteTrack) => {
    if (track.kind !== Track.Kind.Audio) return
    const el = track.attach()
    el.autoplay = true
    el.setAttribute('playsinline', 'true')
    document.body.appendChild(el)
    audioElsRef.current.add(el)
  }

  const detachAudio = (track: RemoteTrack) => {
    track.detach().forEach((el) => {
      el.remove()
      audioElsRef.current.delete(el)
    })
  }

  const enableAudio = async () => {
    const room = roomRef.current
    if (!room) return
    try {
      await room.startAudio()
      setAudioBlocked(false)
    } catch {
      setAudioBlocked(true)
    }
  }

  useEffect(() => {
    let cancelled = false
    const loadMeta = async () => {
      try {
        if (elder) {
          const page = await api<{
            photo_url: string | null
            follow_up: string | null
            teller_name: string
            language: string
          }>(`/ask/${elderToken}`)
          if (cancelled) return
          setPhoto(page.photo_url)
          setFollow(page.follow_up || 'Ask what happened next.')
          setTeller(page.teller_name)
          setLanguage(page.language || 'hi-IN')
        } else if (familyToken) {
          const story = await api<{
            photo_url: string | null
            follow_up: string | null
            teller: { name: string }
            tag?: { x: number; y: number } | null
          }>(`/stories/${storyId}`, { token: familyToken })
          if (cancelled) return
          setPhoto(story.photo_url)
          setFollow(story.follow_up || 'Ask what happened next.')
          setTeller(story.teller.name)
          if (story.tag) setTag(story.tag)
        }
      } catch {
        /* ignore metadata failure */
      }
    }
    void loadMeta()
    return () => {
      cancelled = true
      cleanupAudio()
      void roomRef.current?.disconnect()
      roomRef.current = null
    }
  }, [elder, elderToken, familyToken, storyId])

  const startCall = async () => {
    setJoined(true)
    setStatus('Asking for microphone…')
    try {
      const join = elder
        ? await api<Join>(`/ask/${elderToken}/call`, { method: 'POST' })
        : await api<Join>(`/stories/${storyId}/call`, { token: familyToken, method: 'POST' })
      if (join.mock === 'true' || join.url.startsWith('mock:')) {
        setConnected(true)
        setStatus('Connected (demo call)')
        return
      }
      const room = new Room()
      roomRef.current = room
      room.on(RoomEvent.TrackSubscribed, (track) => attachAudio(track))
      room.on(RoomEvent.TrackUnsubscribed, (track) => detachAudio(track))
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!room.canPlaybackAudio))
      room.on(RoomEvent.Reconnecting, () => setStatus('Reconnecting…'))
      room.on(RoomEvent.Reconnected, () => setStatus('Connected'))
      room.on(RoomEvent.Disconnected, () => {
        cleanupAudio()
        setConnected(false)
        setStatus('Call ended')
      })
      room.on(RoomEvent.ParticipantConnected, () => {
        setConnected(true)
        setStatus('Connected')
      })
      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setAskerSpeaking(speakers.some((s) => s.identity.startsWith('asker')))
        setTellerSpeaking(speakers.some((s) => s.identity.startsWith('teller')))
      })
      await room.connect(join.url, join.token)
      try {
        await room.startAudio()
        setAudioBlocked(!room.canPlaybackAudio)
      } catch {
        setAudioBlocked(true)
      }
      await room.localParticipant.setMicrophoneEnabled(true)
      if (room.remoteParticipants.size > 0) {
        setConnected(true)
        setStatus('Connected')
      } else {
        setStatus('Waiting for the other person…')
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not start the call.'
      setStatus(
        message.includes('Permission') || message.includes('NotAllowed')
          ? 'Microphone is blocked.'
          : message,
      )
    }
  }

  // Smooth local 1s counter corrected by heartbeat every 5s.
  useEffect(() => {
    if (!joined || !connected || unlocked) return
    const t = window.setInterval(() => {
      setOverlap((prev) => Math.min(60, prev + 1))
    }, 1000)
    return () => window.clearInterval(t)
  }, [joined, connected, unlocked])

  useEffect(() => {
    if (!joined) return
    const tick = async () => {
      try {
        const path = elder ? `/ask/${elderToken}/call/heartbeat` : `/stories/${storyId}/call/heartbeat`
        const result = await api<{ status: string; overlap_seconds: number }>(path, {
          method: 'POST',
          token: elder ? undefined : familyToken,
        })
        setOverlap(result.overlap_seconds)
        if (result.status === 'COMPLETE') {
          setUnlocked(true)
          if (!chimedRef.current) {
            chimedRef.current = true
            playUnlockChime()
          }
        }
      } catch {
        /* ignore while connecting */
      }
    }
    const timer = window.setInterval(() => void tick(), 5000)
    return () => window.clearInterval(timer)
  }, [joined, elder, elderToken, familyToken, storyId])

  const toggleMute = async () => {
    const next = !muted
    setMuted(next)
    await roomRef.current?.localParticipant.setMicrophoneEnabled(!next)
  }

  const end = async () => {
    cleanupAudio()
    await roomRef.current?.disconnect()
    roomRef.current = null
    setConnected(false)
    if (elder) {
      setElderDone(true)
      return
    }
    if (familyToken) {
      const result = await api<{ status: string; overlap_seconds: number }>(`/stories/${storyId}/call/end`, {
        token: familyToken,
        method: 'POST',
      })
      setOverlap(result.overlap_seconds)
      if (result.status === 'COMPLETE') {
        navigate(`/story/${storyId}`)
      } else {
        setEndedShort(true)
      }
    }
  }

  const t = copyFor(language)
  const radius = 58
  const circumference = 2 * Math.PI * radius
  const ratio = Math.min(1, overlap / 60)

  if (elder) {
    if (elderDone) {
      return (
        <main className="elder px-6 py-16 text-center">
          <h1 className="text-4xl font-bold text-[#241C16]">{t.thankYouCall}</h1>
        </main>
      )
    }
    return (
      <main className="elder px-5 py-8">
        <div className="mx-auto flex min-h-[82dvh] max-w-[480px] flex-col justify-between">
          <div>
            {photo && <img src={photo} alt="" className="mb-4 h-52 w-full rounded-3xl object-cover shadow" />}
            <h1 className="text-3xl font-bold text-[#241C16]">{teller}</h1>
            <p className="mt-2 text-lg text-[#241C16]/75">{status}</p>
          </div>
          {!joined ? (
            <button className="btn tulsi elder-action w-full" onClick={() => void startCall()}>
              {t.join}
            </button>
          ) : (
            <div className="grid gap-3">
              {audioBlocked && (
                <button className="btn elder-action w-full" onClick={() => void enableAudio()}>
                  Tap to turn on sound
                </button>
              )}
              <button className="btn ghost elder-action w-full" onClick={() => void toggleMute()}>
                {muted ? t.unmute : t.mute}
              </button>
              <button className="btn danger elder-action w-full" onClick={() => void end()}>
                {t.endCall}
              </button>
            </div>
          )}
        </div>
      </main>
    )
  }

  return (
    <FilmFrame>
      <main className="relative min-h-dvh overflow-hidden">
        {photo && (
          <img
            src={photo}
            alt=""
            className={`absolute inset-0 h-full w-full object-cover opacity-35 ${unlocked ? '' : 'sepia'}`}
          />
        )}
        <div className="relative z-10 flex min-h-dvh flex-col justify-between bg-[#0E0F22]/70 p-5">
          <div>
            <p className="text-xs uppercase tracking-[0.26em] text-[#F2A33A]">{status}</p>
            {unlocked && (
              <motion.p
                className="mt-2 rounded-xl bg-[#5E8C6A]/90 px-3 py-2 text-sm font-semibold text-[#F6EFE2]"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
              >
                Second half unlocked. Keep talking.
              </motion.p>
            )}
            {endedShort && (
              <div className="dark-card mt-4 text-center">
                <p className="text-base">
                  The second half needs a little more time together. {overlap} of 60 seconds saved — time adds up across calls.
                </p>
                <TicketButton
                  label={`Call ${teller} again`}
                  className="mt-4"
                  onClick={() => {
                    setEndedShort(false)
                    void startCall()
                  }}
                />
                <button
                  type="button"
                  className="btn secondary mt-2 w-full"
                  onClick={() => navigate(`/story/${storyId}`)}
                >
                  Back to interval
                </button>
              </div>
            )}
            {audioBlocked && (
              <button className="btn mt-3 w-full" onClick={() => void enableAudio()}>
                Tap to turn on sound
              </button>
            )}
          </div>

          {!endedShort && (
            <div className="flex flex-col items-center gap-6">
              <div className="flex items-center justify-center gap-8">
                <Portrait name={memberName || 'You'} speaking={askerSpeaking} />
                <Portrait image={photo} name={teller} speaking={tellerSpeaking} x={tag.x} y={tag.y} />
              </div>

              <div className="relative flex h-36 w-36 items-center justify-center">
                <svg className="h-36 w-36 -rotate-90" viewBox="0 0 140 140">
                  <circle cx="70" cy="70" r={radius} fill="none" stroke="rgba(246,239,226,0.18)" strokeWidth="8" />
                  <circle
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={unlocked ? '#5E8C6A' : '#F2A33A'}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - ratio)}
                    style={{ transition: 'stroke-dashoffset 400ms ease-out' }}
                  />
                </svg>
                <span className="display absolute text-3xl tabular-nums text-[#F6EFE2]">
                  {unlocked ? '✓' : `${Math.min(60, overlap)}`}
                  {!unlocked && <span className="block text-center text-[11px] uppercase tracking-widest opacity-65">/ 60s</span>}
                </span>
              </div>

              <div className="dark-card w-full text-center">
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#F2A33A]">Cue card</p>
                <p className="mt-1 text-base text-[#F6EFE2]">{follow}</p>
              </div>
            </div>
          )}

          {!endedShort && (
            <div className="grid gap-3">
              {!joined ? (
                <TicketButton label={`Tap to join call with ${teller}`} onClick={() => void startCall()} />
              ) : (
                <>
                  {unlocked && (
                    <TicketButton
                      label="Watch the second half"
                      onClick={() => navigate(`/story/${storyId}`)}
                    />
                  )}
                  <div className="flex gap-3">
                    <button className="btn secondary flex-1" onClick={() => void toggleMute()}>
                      {muted ? 'Unmute' : 'Mute'}
                    </button>
                    <button className="btn danger flex-1" onClick={() => void end()}>
                      End
                    </button>
                  </div>
                </>
              )}
              {!elder && (
                <a
                  className="text-center text-sm text-[#F6EFE2]/75 underline"
                  href={`https://wa.me/?text=${encodeURIComponent('I am calling you on Adhoori. Open the same story link and tap Join call.')}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Ping {teller} on WhatsApp
                </a>
              )}
            </div>
          )}
        </div>
      </main>
    </FilmFrame>
  )
}
