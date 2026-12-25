import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { copyFor } from '../app/i18n'
import { useRecorder } from '../audio/useRecorder'
import { usePolling } from '../hooks/usePolling'

type CutCandidate = {
  cut_after: number
  reason: string
  cut_ms: number
}

type Elder = {
  story_id: string
  status: string
  question: string
  question_cloned?: boolean
  asker_name: string
  teller_name: string
  language: string
  photo_url: string | null
  question_audio_url: string
  consent_prompt_audio_url?: string
  consent_granted: boolean | null
  clone_preview_url?: string | null
  clone_approved?: boolean | null
  cut_candidates?: CutCandidate[]
  follow_up: string | null
}

function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function AskScreen() {
  const { token } = useParams()
  const navigate = useNavigate()
  const recorder = useRecorder()
  const [data, setData] = useState<Elder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [keptBlob, setKeptBlob] = useState<Blob | null>(null)
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [elapsed, setElapsed] = useState(0)
  const stopRef = useRef(recorder.stop)
  stopRef.current = recorder.stop

  const load = useCallback(() => {
    if (!token) return
    api<Elder>(`/ask/${token}`)
      .then((res) => {
        setData(res)
        if (res.consent_granted !== null) setStep((prev) => (prev < 3 ? 3 : prev))
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'This link is not valid.'))
  }, [token])

  useEffect(() => {
    load()
  }, [load])

  usePolling(load, 3000, Boolean(token) && !recorder.recording && data?.status !== 'COMPLETE')

  useEffect(() => {
    if (recorder.blob) setKeptBlob(recorder.blob)
  }, [recorder.blob])

  // Recording timer: warn at 3 min (180s), auto-stop at 4 min (240s).
  useEffect(() => {
    if (!recorder.recording) {
      return
    }
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1
        if (next >= 240) stopRef.current()
        return next
      })
    }, 1000)
    return () => {
      window.clearInterval(timer)
      setElapsed(0)
    }
  }, [recorder.recording])

  if (!data) {
    return (
      <main className="elder px-5 py-8">
        <div className="mx-auto max-w-[480px]">
          <p>{error || '…'}</p>
        </div>
      </main>
    )
  }

  const t = copyFor(data.language)
  const blob = keptBlob || recorder.blob

  const submitConsent = async (granted: boolean) => {
    if (!token) return
    if (granted && !blob) {
      setError(t.consentRecord)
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
      setStep(3)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : t.micDenied)
    } finally {
      setBusy(false)
    }
  }

  const sendAnswer = async () => {
    if (!token || !blob) return
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', blob, 'answer.webm')
      await api(`/ask/${token}/answer`, { form })
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : t.retryUpload)
    } finally {
      setBusy(false)
    }
  }

  const approveVoice = async (approved: boolean) => {
    if (!token) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('approved', String(approved))
      await api(`/ask/${token}/approve-voice`, { form })
      load()
    } finally {
      setBusy(false)
    }
  }

  const chooseCut = async (cutAfter: number) => {
    if (!token) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('cut_after', String(cutAfter))
      await api(`/ask/${token}/cut`, { form })
      load()
    } finally {
      setBusy(false)
    }
  }

  if (data.status === 'CALLING' || data.status === 'ADHOORI') {
    return (
      <main className="elder px-5 py-8">
        <div className="mx-auto max-w-[480px]">
          {data.photo_url && (
            <img src={data.photo_url} alt="" className="mb-5 h-60 w-full rounded-3xl object-cover shadow" />
          )}
          <h1 className="text-4xl font-bold text-[#241C16]">{data.teller_name}</h1>
          <p className="mt-2 font-semibold text-[#5E8C6A]">
            {data.status === 'CALLING' ? data.follow_up || t.join : t.waitingCall}
          </p>

          {data.status === 'CALLING' && (
            <button
              className="btn tulsi elder-action mt-6 w-full"
              onClick={() => navigate(`/ask/${token}/call`)}
            >
              {t.join}
            </button>
          )}

          {data.clone_preview_url && data.clone_approved == null && (
            <div className="mt-6 rounded-3xl border-2 border-[#241C16]/15 bg-white p-5">
              <p className="font-semibold">{t.translated}</p>
              <audio className="mt-3 w-full" controls src={data.clone_preview_url} />
              <div className="mt-4 grid gap-3">
                <button className="btn elder-action w-full" disabled={busy} onClick={() => void approveVoice(true)}>
                  {t.approveVoice}
                </button>
                <button className="btn ghost elder-action w-full" disabled={busy} onClick={() => void approveVoice(false)}>
                  {t.keepOriginal}
                </button>
              </div>
            </div>
          )}

          {data.cut_candidates && data.cut_candidates.length > 1 && (
            <div className="mt-6 rounded-3xl border-2 border-[#241C16]/15 bg-white p-5">
              <div className="grid gap-2">
                {data.cut_candidates.map((cand, idx) => (
                  <button
                    key={cand.cut_after}
                    type="button"
                    disabled={busy}
                    className="btn ghost elder-action w-full text-left !px-4 !text-base"
                    onClick={() => void chooseCut(cand.cut_after)}
                  >
                    {idx + 1}. {cand.reason}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    )
  }

  if (['RECORDED', 'PROCESSING', 'COMPLETE'].includes(data.status)) {
    return (
      <main className="elder px-5 py-12 text-center">
        <div className="mx-auto max-w-[480px]">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#5E8C6A] text-4xl text-white">
            ✓
          </div>
          <h1 className="mt-5 text-4xl font-bold text-[#241C16]">{t.sent}</h1>
        </div>
      </main>
    )
  }

  const activeStep = data.consent_granted === null ? step : 3

  return (
    <main className="elder px-5 py-6">
      <div className="mx-auto max-w-[480px]">
        <div className="mb-4 flex items-center justify-between text-base font-bold text-[#241C16]/70">
          <span>
            {t.stepOf} {activeStep} / 3
          </span>
          <div className="flex gap-1.5">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className="h-2.5 w-8 rounded-full"
                style={{ backgroundColor: n <= activeStep ? '#F2A33A' : 'rgba(36,28,22,0.16)' }}
              />
            ))}
          </div>
        </div>

        {/* Step 1: Listen to question */}
        {activeStep === 1 && (
          <section>
            {data.photo_url && (
              <img src={data.photo_url} alt="" className="mb-4 h-64 w-full rounded-3xl object-cover shadow" />
            )}
            <p className="text-lg font-semibold text-[#8E2F2A]">
              {data.asker_name} {t.asked}:
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[#241C16]">{data.question}</h1>
            <audio className="mt-5 w-full" controls src={data.question_audio_url} />
            <p className="mt-2 text-center text-base text-[#241C16]/70">{t.listen}</p>
            <button
              type="button"
              className="btn elder-action mt-5 w-full"
              onClick={() => setStep(2)}
            >
              Next →
            </button>
          </section>
        )}

        {/* Step 2: Spoken permission */}
        {activeStep === 2 && data.consent_granted === null && (
          <section className="rounded-3xl border-2 border-[#241C16]/12 bg-white p-5 shadow-sm">
            <p className="text-xl font-semibold leading-relaxed text-[#241C16]">{t.consentPrompt}</p>
            {data.consent_prompt_audio_url && (
              <audio className="mt-4 w-full" controls src={data.consent_prompt_audio_url} />
            )}

            <button
              type="button"
              className="btn secondary elder-action mt-5 w-full !border-[#241C16]/30 !bg-[#F6EFE2] !text-[#241C16]"
              onClick={() => {
                if (recorder.recording) recorder.stop()
                else {
                  recorder.reset()
                  setKeptBlob(null)
                  void recorder.start()
                }
              }}
            >
              {recorder.recording ? t.tapStop : t.consentRecord}
            </button>

            {recorder.url && !recorder.recording && (
              <audio className="mt-3 w-full" controls src={recorder.url} />
            )}

            {recorder.error === 'denied' && (
              <div className="mt-4 rounded-2xl bg-[#8E2F2A]/10 p-4 text-base text-[#8E2F2A]">
                <p className="font-bold">{t.micDenied}</p>
                <p className="mt-1">{t.openChrome}</p>
              </div>
            )}

            {error && <p className="mt-3 font-semibold text-[#8E2F2A]">{error}</p>}

            <button
              className="btn elder-action mt-5 w-full"
              disabled={busy || recorder.recording || !blob}
              onClick={() => void submitConsent(true)}
            >
              {t.consentYes}
            </button>
            <button
              className="btn ghost elder-action mt-3 w-full"
              disabled={busy || recorder.recording}
              onClick={() => void submitConsent(false)}
            >
              {t.consentNo}
            </button>
          </section>
        )}

        {/* Step 3: Record answer */}
        {activeStep === 3 && (
          <section className="grid gap-4 text-center">
            {data.photo_url && (
              <img src={data.photo_url} alt="" className="h-44 w-full rounded-3xl object-cover shadow" />
            )}
            <p className="text-lg font-semibold text-[#241C16]">{data.question}</p>

            <button
              type="button"
              className="relative mx-auto mt-2 flex h-44 w-44 items-center justify-center rounded-full bg-[#F2A33A] px-4 text-xl font-bold text-[#0E0F22] shadow-lg"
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
                className="pointer-events-none absolute inset-0 rounded-full border-4 border-[#8E2F2A]/70"
                style={{
                  transform: `scale(${1 + recorder.level * 0.28})`,
                  opacity: recorder.recording ? 0.9 : 0,
                }}
              />
              {recorder.recording ? t.tapStop : t.tapStart}
            </button>

            {(recorder.recording || elapsed > 0) && (
              <p className="text-2xl font-bold tabular-nums text-[#241C16]">{fmtSec(elapsed)}</p>
            )}
            {recorder.recording && elapsed >= 180 && (
              <p className="rounded-2xl bg-[#F2A33A]/25 px-4 py-2 text-base font-semibold text-[#241C16]">
                {t.limitWarning}
              </p>
            )}

            {recorder.error === 'denied' && (
              <div className="rounded-2xl bg-[#8E2F2A]/10 p-4 text-left text-base text-[#8E2F2A]">
                <p className="font-bold">{t.micDenied}</p>
                <p className="mt-1">{t.openChrome}</p>
              </div>
            )}

            {recorder.url && !recorder.recording && (
              <audio className="w-full" controls src={recorder.url} />
            )}

            {blob && !recorder.recording && (
              <>
                <button className="btn tulsi elder-action w-full" disabled={busy} onClick={() => void sendAnswer()}>
                  {busy ? t.sending : error ? t.retryUpload : t.send}
                </button>
                <button
                  className="btn ghost elder-action w-full"
                  disabled={busy}
                  onClick={() => {
                    recorder.reset()
                    setKeptBlob(null)
                  }}
                >
                  {t.redo}
                </button>
              </>
            )}

            {error && <p className="font-semibold text-[#8E2F2A]">{error}</p>}
          </section>
        )}
      </div>
    </main>
  )
}
