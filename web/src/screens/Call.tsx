import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useSession } from '../store/session'

type Join = { token: string; url: string; room: string; mock: string; story_id: string }

export function CallScreen({ elder = false }: { elder?: boolean }) {
  const params = useParams()
  const familyToken = useSession((s) => s.token)
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const [status, setStatus] = useState('Connecting…')
  const [muted, setMuted] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [audioBlocked, setAudioBlocked] = useState(false)
  const [overlap, setOverlap] = useState(0)
  const [photo, setPhoto] = useState<string | null>(null)
  const [follow, setFollow] = useState('Ask what happened next.')
  const [teller, setTeller] = useState('them')
  const [done, setDone] = useState(false)
  const roomRef = useRef<Room | null>(null)
  const audioElsRef = useRef<Set<HTMLMediaElement>>(new Set())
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
    const start = async () => {
      try {
        if (elder) {
          const page = await api<{ photo_url: string | null; follow_up: string | null; teller_name: string; story_id: string }>(
            `/ask/${elderToken}`,
          )
          if (cancelled) return
          setPhoto(page.photo_url)
          setFollow(page.follow_up || follow)
          setTeller(page.teller_name)
        } else if (familyToken) {
          const story = await api<{ photo_url: string | null; follow_up: string | null; teller: { name: string } }>(
            `/stories/${storyId}`,
            { token: familyToken },
          )
          if (cancelled) return
          setPhoto(story.photo_url)
          setFollow(story.follow_up || follow)
          setTeller(story.teller.name)
        }
        const join = elder
          ? await api<Join>(`/ask/${elderToken}/call`, { method: 'POST' })
          : await api<Join>(`/stories/${storyId}/call`, { token: familyToken, method: 'POST' })
        if (cancelled) return
        if (join.mock === 'true' || join.url.startsWith('mock:')) {
          setStatus('On a local demo call. Stay together for one minute.')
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
          setStatus('Call ended')
        })
        room.on(RoomEvent.ParticipantConnected, () => setStatus('Connected'))
        room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => setSpeaking(speakers.length > 0))
        await room.connect(join.url, join.token)
        if (cancelled) {
          cleanupAudio()
          void room.disconnect()
          return
        }
        try {
          await room.startAudio()
          setAudioBlocked(!room.canPlaybackAudio)
        } catch {
          setAudioBlocked(true)
        }
        await room.localParticipant.setMicrophoneEnabled(true)
        setStatus(room.remoteParticipants.size ? 'Connected' : 'Waiting for the other person…')
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not start the call.'
        setStatus(message.includes('Permission') || message.includes('NotAllowed') ? 'Microphone is blocked.' : message)
      }
    }
    void start()
    return () => {
      cancelled = true
      cleanupAudio()
      void roomRef.current?.disconnect()
      roomRef.current = null
    }
  }, [elder, elderToken, familyToken, storyId])

  useEffect(() => {
    const tick = async () => {
      try {
        const path = elder ? `/ask/${elderToken}/call/heartbeat` : `/stories/${storyId}/call/heartbeat`
        const result = await api<{ status: string; overlap_seconds: number }>(path, {
          method: 'POST',
          token: elder ? undefined : familyToken,
        })
        setOverlap(result.overlap_seconds)
        if (result.status === 'COMPLETE') setDone(true)
      } catch {
        /* call may not have started yet */
      }
    }
    const timer = window.setInterval(() => void tick(), 5000)
    return () => window.clearInterval(timer)
  }, [elder, elderToken, familyToken, storyId])

  const toggleMute = async () => {
    const next = !muted
    setMuted(next)
    await roomRef.current?.localParticipant.setMicrophoneEnabled(!next)
  }

  const end = async () => {
    await roomRef.current?.disconnect()
    if (!elder && familyToken) {
      const result = await api<{ status: string }>(`/stories/${storyId}/call/end`, { token: familyToken, method: 'POST' })
      if (result.status === 'COMPLETE') setDone(true)
      else navigate(`/story/${storyId}`)
    }
  }

  if (done) {
    return (
      <main className="relative min-h-dvh overflow-hidden">
        {photo && (
          <motion.img
            src={photo}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            initial={reduce ? false : { filter: 'sepia(1)', clipPath: 'circle(0% at 50% 40%)' }}
            animate={{ filter: 'sepia(0)', clipPath: 'circle(150% at 50% 40%)' }}
            transition={{ duration: reduce ? 0 : 1.5 }}
          />
        )}
        <div className="relative z-10 flex min-h-dvh flex-col justify-end p-6">
          <p className="text-3xl">You finished this one together.</p>
          {!elder && (
            <button className="btn mt-4" onClick={() => navigate(`/story/${storyId}`)}>
              Hear the ending
            </button>
          )}
        </div>
      </main>
    )
  }

  return (
    <main className="relative min-h-dvh">
      {photo && <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover sepia" />}
      <div className="relative z-10 flex min-h-dvh flex-col justify-between bg-[#1B1C3A]/55 p-5">
        <div>
          <p className="muted">{status}</p>
          <h1 className="mt-2 text-3xl">{follow}</h1>
          <p className="mt-2">Together for {overlap}s · 60s unlocks the ending</p>
          {audioBlocked && (
            <button className="btn mt-4" onClick={() => void enableAudio()}>
              Tap to turn on sound
            </button>
          )}
          {!elder && (
            <a
              className="btn mt-4 inline-flex"
              href={`https://wa.me/?text=${encodeURIComponent('I am calling you on Adhoori. Open the same story link and tap Join call.')}`}
              target="_blank"
              rel="noreferrer"
            >
              Tell them on WhatsApp
            </a>
          )}
        </div>
        <div className="flex justify-center gap-8">
          {['You', teller].map((name) => (
            <div key={name} className="text-center">
              <div
                className="mx-auto h-20 w-20 rounded-full bg-[#F2A33A]"
                style={{ transform: speaking ? 'scale(1.08)' : 'scale(1)', transition: 'transform 160ms' }}
              />
              <p className="mt-2">{name}</p>
            </div>
          ))}
        </div>
        <div className="flex gap-3">
          <button className="btn secondary flex-1" onClick={() => void toggleMute()}>
            {muted ? 'Unmute' : 'Mute'}
          </button>
          <button className="btn danger flex-1" onClick={() => void end()}>
            End
          </button>
        </div>
      </div>
    </main>
  )
}
