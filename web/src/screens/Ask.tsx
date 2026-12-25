import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { copyFor } from '../app/i18n'
import { useRecorder } from '../audio/useRecorder'

type Elder = {
  story_id: string
  status: string
  question: string
  asker_name: string
  teller_name: string
  language: string
  photo_url: string | null
  question_audio_url: string
  consent_prompt_audio_url?: string
  consent_granted: boolean | null
  follow_up: string | null
}

export function AskScreen() {
  const { token } = useParams()
  const navigate = useNavigate()
  const recorder = useRecorder()
  const [data, setData] = useState<Elder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [keptBlob, setKeptBlob] = useState<Blob | null>(null)

  const load = () => {
    if (!token) return
    api<Elder>(`/ask/${token}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'This link is not valid.'))
  }

  useEffect(() => {
    load()
    const timer = window.setInterval(load, 3000)
    return () => window.clearInterval(timer)
  }, [token])

  useEffect(() => {
    if (recorder.blob) setKeptBlob(recorder.blob)
  }, [recorder.blob])

  if (!data) {
    return (
      <main className="screen elder">
        <p>{error || '…'}</p>
      </main>
    )
  }

  const t = copyFor(data.language)
  const blob = keptBlob || recorder.blob

  const consent = async (granted: boolean) => {
    if (!token) return
    if (granted && !blob) {
      setError('Please record saying yes before continuing.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('granted', String(granted))
      if (blob) form.append('file', blob, 'consent.webm')
      await api(`/ask/${token}/consent`, { form })
      recorder.reset()
      setKeptBlob(null)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : t.micDenied)
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    if (!token || !blob) return
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', blob, 'answer.webm')
      await api(`/ask/${token}/answer`, { form })
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Your recording is still here.')
    } finally {
      setBusy(false)
    }
  }

  if (data.status === 'CALLING' || data.status === 'ADHOORI') {
    return (
      <main className="screen elder">
        {data.photo_url && <img src={data.photo_url} alt="" className="mb-4 w-full rounded-[28px]" />}
        <h1 className="text-4xl">{data.teller_name}</h1>
        <p className="mt-3">{data.follow_up || t.sent}</p>
        {data.status === 'CALLING' && (
          <button className="btn mt-6 w-full" onClick={() => navigate(`/ask/${token}/call`)}>
            {t.join}
          </button>
        )}
      </main>
    )
  }

  if (['RECORDED', 'PROCESSING', 'COMPLETE'].includes(data.status)) {
    return (
      <main className="screen elder">
        <h1 className="text-4xl">{t.sent}</h1>
      </main>
    )
  }

  return (
    <main className="screen elder">
      {data.photo_url && <img src={data.photo_url} alt="" className="mb-4 max-h-64 w-full rounded-[28px] object-cover" />}
      <p>
        {data.asker_name} {t.asked}
      </p>
      <h1 className="mt-2 text-4xl">{data.question}</h1>
      <audio className="mt-4 w-full" controls src={data.question_audio_url} />
      <p className="mt-2">{t.listen}</p>

      {data.consent_granted === null && (
        <section className="card mt-6">
          <p>{t.consentPrompt}</p>
          {data.consent_prompt_audio_url && (
            <audio className="mt-3 w-full" controls src={data.consent_prompt_audio_url} />
          )}
          <div className="mt-4 grid gap-3">
            <button
              type="button"
              className="btn secondary w-full !border-[#1B1C3A]/30 !text-[#1B1C3A]"
              onClick={() => {
                if (recorder.recording) recorder.stop()
                else {
                  recorder.reset()
                  setKeptBlob(null)
                  void recorder.start()
                }
              }}
            >
              {recorder.recording ? t.tapStop : 'Record yes or no'}
            </button>
            {recorder.error === 'denied' && <p className="text-[#8E2F2A]">{t.micDenied}</p>}
            {recorder.url && !recorder.recording && <audio className="w-full" controls src={recorder.url} />}
          </div>
          {error && <p className="mt-2 text-[#8E2F2A]">{error}</p>}
          <button
            className="btn mt-4 w-full"
            disabled={busy || recorder.recording || !blob}
            onClick={() => void consent(true)}
          >
            {t.consentYes}
          </button>
          <button className="btn ghost mt-3 w-full" disabled={busy || recorder.recording} onClick={() => void consent(false)}>
            {t.consentNo}
          </button>
        </section>
      )}

      {data.consent_granted !== null && (
        <section className="mt-6 grid gap-3">
          <button
            type="button"
            className="relative mx-auto flex h-40 w-40 items-center justify-center rounded-full bg-[#F2A33A] text-[#1B1C3A]"
            onClick={() => {
              if (recorder.recording) recorder.stop()
              else {
                recorder.reset()
                setKeptBlob(null)
                void recorder.start()
              }
            }}
          >
            <span
              className="absolute inset-0 rounded-full border-4 border-[#F6EFE2]"
              style={{ transform: `scale(${1 + recorder.level * 0.25})`, opacity: 0.7 }}
            />
            {recorder.recording ? t.tapStop : t.tapStart}
          </button>
          {recorder.error === 'denied' && <p>{t.micDenied}</p>}
          {recorder.url && !recorder.recording && <audio className="w-full" controls src={recorder.url} />}
          {blob && !recorder.recording && (
            <button
              className="btn secondary w-full"
              onClick={() => {
                recorder.reset()
                setKeptBlob(null)
              }}
            >
              {t.redo}
            </button>
          )}
          {blob && !recorder.recording && (
            <button className="btn w-full" disabled={busy} onClick={() => void send()}>
              {busy ? t.sending : t.send}
            </button>
          )}
          {error && <p>{error}</p>}
        </section>
      )}
    </main>
  )
}
