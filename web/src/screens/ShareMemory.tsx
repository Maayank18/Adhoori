import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useRecorder } from '../audio/useRecorder'
import { LetterboxUploadOverlay } from '../components/cinema/LetterboxUploadOverlay'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'

export function ShareMemoryScreen() {
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const recorder = useRecorder()
  const consentRecorder = useRecorder()

  const [photo, setPhoto] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'open' | 'adhoori'>('open')
  const [visibility, setVisibility] = useState<'private' | 'circle' | 'all'>('private')
  const [circles, setCircles] = useState<string[]>(['family'])
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onPickPhoto = (file: File) => {
    setPhoto(file)
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
  }

  const toggleCircle = (circle: string) => {
    setCircles((prev) => (prev.includes(circle) ? prev.filter((c) => c !== circle) : [...prev, circle]))
  }

  const submit = async () => {
    if (!token || !photo || !recorder.blob) return
    if (consent && !consentRecorder.blob) {
      setError('Please record a quick spoken yes for voice cloning, or turn off the toggle.')
      return
    }
    setBusy(true)
    setError(null)
    const started = Date.now()
    try {
      const form = new FormData()
      form.append('photo', photo)
      form.append('audio', recorder.blob, 'memory.webm')
      form.append('title', title.trim())
      form.append('kind', kind)
      form.append('visibility', visibility)
      form.append('circles', JSON.stringify(visibility === 'circle' ? circles : []))
      form.append('consent_granted', String(consent))
      if (consent && consentRecorder.blob) {
        form.append('consent_file', consentRecorder.blob, 'consent.webm')
      }
      const res = await api<{ id: string }>('/memories', { token, form })
      const wait = Math.max(0, 1650 - (Date.now() - started))
      if (wait > 0) await new Promise((r) => window.setTimeout(r, wait))
      navigate(`/memory/${res.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share this memory.')
      setBusy(false)
    }
  }

  return (
    <AppShell>
      <LetterboxUploadOverlay open={busy} previewUrl={previewUrl} />
      <div className="mx-auto max-w-2xl">
        <p className="text-xs font-bold uppercase tracking-[0.26em] text-[#F2A33A]">Speaking photo</p>
        <h1 className="display mt-1 text-3xl md:text-4xl">Share a photo that speaks</h1>
        <p className="muted mt-1 text-sm">
          Upload a photograph, speak what it means to you, and choose exactly who can hear it.
        </p>

        <div className="mt-6 grid gap-5">
          {/* 1. Photo */}
          <section className="dark-card">
            <h2 className="text-xs font-bold uppercase tracking-[0.22em] text-[#F2A33A]">1 · Photograph</h2>
            {previewUrl ? (
              <div className="relative mt-3 overflow-hidden rounded-2xl border border-[#F6EFE2]/20">
                <img src={previewUrl} alt="Selected memory" className="h-60 w-full object-cover" />
                <label className="btn secondary absolute bottom-3 right-3 !min-h-9 !px-3 !text-xs">
                  Change
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) onPickPhoto(f)
                    }}
                  />
                </label>
              </div>
            ) : (
              <label className="mt-3 flex h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#F2A33A]/45 bg-[#0E0F22]/60 text-center">
                <span className="display text-2xl text-[#F2A33A]">+ Choose a photo</span>
                <span className="muted mt-1 text-xs">JPEG, PNG, or WebP up to 8 MB</span>
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) onPickPhoto(f)
                  }}
                />
              </label>
            )}
            <input
              className="field mt-3"
              placeholder="Optional title (e.g. Sunday chai on the terrace)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </section>

          {/* 2. Voice message */}
          <section className="dark-card">
            <h2 className="text-xs font-bold uppercase tracking-[0.22em] text-[#F2A33A]">2 · Speak your heart</h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className={`btn ${recorder.recording ? 'danger' : ''}`}
                onClick={() => {
                  if (recorder.recording) recorder.stop()
                  else {
                    recorder.reset()
                    void recorder.start()
                  }
                }}
              >
                {recorder.recording ? 'Stop recording' : recorder.blob ? 'Record again' : 'Tap to record voice'}
              </button>
              {recorder.url && !recorder.recording && (
                <audio className="flex-1 min-w-[200px]" controls src={recorder.url} />
              )}
            </div>
            {recorder.error === 'denied' && (
              <p className="mt-2 text-xs text-[#C8644A]">Microphone access is blocked. Please allow mic permission.</p>
            )}

            {/* Optional consent for translation/cloning */}
            <label className="mt-4 flex items-start gap-2.5 text-xs text-[#F6EFE2]/80">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => {
                  setConsent(e.target.checked)
                  if (!e.target.checked) consentRecorder.reset()
                }}
                className="mt-0.5"
              />
              <span>Allow translating this memory into listeners’ languages in my voice (requires spoken yes).</span>
            </label>
            {consent && (
              <div className="mt-2 rounded-xl bg-[#0E0F22]/75 p-3">
                <p className="text-xs text-[#F6EFE2]/80">Say “Yes, you may translate this in my voice.”</p>
                <button
                  type="button"
                  className="btn secondary mt-2 !min-h-9 !px-3 !text-xs"
                  onClick={() => {
                    if (consentRecorder.recording) {
                      consentRecorder.stop()
                    } else {
                      consentRecorder.reset()
                      void consentRecorder.start()
                    }
                  }}
                >
                  {consentRecorder.recording ? 'Stop permission clip' : consentRecorder.blob ? 'Permission recorded ✓' : 'Record permission'}
                </button>
              </div>
            )}
          </section>

          {/* 3. Type & Visibility (Private by default!) */}
          <section className="dark-card">
            <h2 className="text-xs font-bold uppercase tracking-[0.22em] text-[#F2A33A]">3 · Story mode &amp; privacy</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {[
                { id: 'open', label: 'Open memory', sub: 'Plays fully right away' },
                { id: 'adhoori', label: 'Adhoori', sub: 'Ending unlocks on a call' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKind(opt.id as 'open' | 'adhoori')}
                  className="rounded-xl border p-3 text-left transition-colors"
                  style={{
                    borderColor: kind === opt.id ? '#F2A33A' : 'rgba(246,239,226,0.18)',
                    backgroundColor: kind === opt.id ? 'rgba(242,163,58,0.14)' : 'rgba(14,15,34,0.6)',
                  }}
                >
                  <p className="font-bold text-[#F6EFE2]">{opt.label}</p>
                  <p className="muted text-xs">{opt.sub}</p>
                </button>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {[
                { id: 'private', label: 'Private (Only me)' },
                { id: 'circle', label: 'Selected circles' },
                { id: 'all', label: 'Everyone in Aangan' },
              ].map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVisibility(v.id as 'private' | 'circle' | 'all')}
                  className="rounded-full px-3.5 py-1.5 text-xs font-bold"
                  style={{
                    backgroundColor: visibility === v.id ? '#F2A33A' : 'rgba(246,239,226,0.1)',
                    color: visibility === v.id ? '#0E0F22' : '#F6EFE2',
                  }}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {visibility === 'circle' && (
              <div className="mt-3 flex gap-2">
                {(['family', 'friends', 'others'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCircle(c)}
                    className="rounded-full border px-3 py-1 text-xs capitalize"
                    style={{
                      borderColor: circles.includes(c) ? '#5E8C6A' : 'rgba(246,239,226,0.2)',
                      backgroundColor: circles.includes(c) ? 'rgba(94,140,106,0.35)' : 'transparent',
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </section>

          {error && <p className="rounded-xl bg-[#8E2F2A]/35 px-3 py-2 text-sm">{error}</p>}

          <TicketButton
            busy={busy}
            disabled={!photo || !recorder.blob || recorder.recording}
            label="Slip into the Aangan"
            onClick={() => void submit()}
          />
        </div>
      </div>
    </AppShell>
  )
}
