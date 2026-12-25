import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { useSession } from '../store/session'
import { Sheet } from './cinema/Sheet'
import { TicketButton } from './cinema/TicketButton'

type Props = {
  photoId: string
  tellerId: string
  tellerName: string
  onClose: () => void
  onCreated: (storyId: string) => void
}

const CHIPS = [
  'What happened on your wedding day?',
  'What was your very first job like?',
  'What mischief do you remember from childhood?',
]

export function AskSheet({ photoId, tellerId, tellerName, onClose, onCreated }: Props) {
  const token = useSession((s) => s.token)
  const reduce = useReducedMotion()
  const recorder = useRecorder()
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [clapping, setClapping] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [share, setShare] = useState<{ link: string; whatsapp: string; storyId: string } | null>(null)

  const toggleRecord = async () => {
    if (recorder.recording) {
      recorder.stop()
      return
    }
    recorder.reset()
    await recorder.start()
  }

  // Transcribe automatically when recording stops.
  useEffect(() => {
    if (!recorder.blob || recorder.recording || !token) return
    setBusy(true)
    setError(null)
    const form = new FormData()
    form.append('file', recorder.blob, 'question.webm')
    api<{ transcript: string }>('/transcribe', { token, form })
      .then((res) => {
        if (res.transcript) setQuestion(res.transcript)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not transcribe that recording.'))
      .finally(() => setBusy(false))
  }, [recorder.blob, recorder.recording, token])

  const send = async () => {
    if (!token || !question.trim()) return
    setBusy(true)
    setError(null)
    setClapping(true)
    try {
      const created = await api<{ id: string; elder_link: string; whatsapp_url: string }>('/stories', {
        token,
        body: { photo_id: photoId, teller_id: tellerId, question: question.trim() },
      })
      window.setTimeout(() => {
        setClapping(false)
        setShare({ link: created.elder_link, whatsapp: created.whatsapp_url, storyId: created.id })
        onCreated(created.id)
      }, reduce ? 120 : 300)
    } catch (err) {
      setClapping(false)
      setError(err instanceof Error ? err.message : 'Could not send the question.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onClose={onClose} title={`Ask ${tellerName}`}>
      {/* Clapperboard bar */}
      <div className="mb-3 overflow-hidden rounded-xl bg-[#0E0F22] text-[#F6EFE2]">
        <motion.div
          className="h-4 origin-left"
          style={{
            background:
              'repeating-linear-gradient(-45deg, #F6EFE2 0px, #F6EFE2 12px, #0E0F22 12px, #0E0F22 24px)',
          }}
          animate={clapping && !reduce ? { rotate: 0 } : { rotate: -8 }}
          transition={{ duration: 0.25 }}
        />
        <div className="flex items-center justify-between px-3 py-1.5 text-xs uppercase tracking-widest">
          <span>Scene: {tellerName}</span>
          <span>Take 1</span>
        </div>
      </div>

      {!share ? (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                className="rounded-full border border-[#1B1C3A]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#1B1C3A]"
                onClick={() => setQuestion(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <textarea
            className="field min-h-24"
            placeholder="What do you want to know?"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
          />

          <button
            type="button"
            className="btn secondary mt-3 w-full !border-[#1B1C3A]/30 !bg-white !text-[#1B1C3A]"
            onClick={() => void toggleRecord()}
          >
            {recorder.recording ? 'Tap to stop recording' : 'Tap to start speaking'}
          </button>

          {recorder.error === 'denied' && (
            <p className="mt-2 text-sm text-[#8E2F2A]">Microphone permission was denied. You can still type.</p>
          )}
          {error && <p className="mt-2 text-sm text-[#8E2F2A]">{error}</p>}

          <TicketButton
            label={busy ? 'Sending…' : 'Send question'}
            busy={busy}
            disabled={!question.trim()}
            className="mt-4"
            onClick={() => void send()}
          />
        </>
      ) : (
        <div className="text-center">
          <p className="text-base">
            Send this link to <strong>{tellerName}</strong>. No signup needed.
          </p>
          <p className="mt-3 break-all rounded-xl bg-white p-3 text-xs">{share.link}</p>
          <a className="btn tulsi mt-4 flex w-full items-center justify-center" href={share.whatsapp} target="_blank" rel="noreferrer">
            Share on WhatsApp
          </a>
          <button
            type="button"
            className="btn ghost mt-2 w-full"
            onClick={() => void navigator.clipboard.writeText(share.link)}
          >
            Copy link
          </button>
        </div>
      )}
    </Sheet>
  )
}
