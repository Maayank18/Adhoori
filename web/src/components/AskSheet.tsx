import { useState } from 'react'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { useSession } from '../store/session'

type Props = {
  photoId: string
  tellerId: string
  tellerName: string
  onClose: () => void
  onCreated: (storyId: string) => void
}

export function AskSheet({ photoId, tellerId, tellerName, onClose, onCreated }: Props) {
  const token = useSession((s) => s.token)
  const recorder = useRecorder()
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [share, setShare] = useState<{ link: string; whatsapp: string; storyId: string } | null>(null)

  const speak = async () => {
    if (recorder.recording) {
      recorder.stop()
      return
    }
    recorder.reset()
    await recorder.start()
  }

  const transcribe = async () => {
    if (!recorder.blob || !token) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('file', recorder.blob, 'question.webm')
      const result = await api<{ transcript: string }>('/transcribe', { token, form })
      setQuestion(result.transcript)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not hear that question.')
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    if (!token || !question.trim()) return
    setBusy(true)
    setError(null)
    try {
      const created = await api<{ id: string; elder_link: string; whatsapp_url: string }>('/stories', {
        token,
        body: { photo_id: photoId, teller_id: tellerId, question: question.trim() },
      })
      setShare({ link: created.elder_link, whatsapp: created.whatsapp_url, storyId: created.id })
      onCreated(created.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the question.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/50 p-3">
      <div className="card w-full max-w-xl mx-auto">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-2xl">Ask {tellerName}</h2>
          <button type="button" className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {!share ? (
          <>
            <textarea
              className="field min-h-28"
              placeholder="What do you want to know?"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => void speak()}>
                {recorder.recording ? 'Stop speaking' : 'Hold to speak'}
              </button>
              {recorder.blob && !recorder.recording && (
                <button type="button" className="btn ghost" onClick={() => void transcribe()} disabled={busy}>
                  Use this recording
                </button>
              )}
            </div>
            {recorder.error === 'denied' && <p className="mt-2 text-[#C8644A]">Microphone permission was denied. You can still type.</p>}
            {error && <p className="mt-2 text-[#C8644A]">{error}</p>}
            <button type="button" className="btn mt-4 w-full" disabled={busy || !question.trim()} onClick={() => void send()}>
              {busy ? 'Sending…' : 'Send question'}
            </button>
          </>
        ) : (
          <>
            <p>Send this link to {tellerName}. They can answer without signing up.</p>
            <p className="mt-3 break-all rounded-2xl bg-white p-3 text-sm">{share.link}</p>
            <a className="btn mt-4 block text-center" href={share.whatsapp} target="_blank" rel="noreferrer">
              Share on WhatsApp
            </a>
            <button type="button" className="btn ghost mt-2 w-full" onClick={() => navigator.clipboard.writeText(share.link)}>
              Copy link
            </button>
          </>
        )}
      </div>
    </div>
  )
}
