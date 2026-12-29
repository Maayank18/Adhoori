import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { LANGUAGES } from '../app/i18n'
import { LanguageSelect } from '../components/cinema/LanguageSelect'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { DEMO_HEIRLOOMS } from '../demo/demoData'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

type HeirloomNarration = {
  audio_url: string
  peaks: number[]
}

type Heirloom = {
  id: string
  title: string
  doc_kind: 'letter' | 'wedding_card' | 'album_page' | 'postcard' | 'other'
  source_language: string
  year_label: string
  status: 'PROCESSING' | 'READY' | 'FAILED'
  extracted_text: string | null
  translations: Record<string, string>
  narrations: Record<string, HeirloomNarration>
  prism: { doc_kind?: string; tone?: string; confidence?: number; provider?: string }
  error: string | null
  photo_url: string | null
  is_author: boolean
  created_at: string
}

type Stats = {
  total: number
  ready: number
  processing: number
  letters: number
  wedding_cards: number
  album_pages: number
  postcards: number
}

const DOC_TYPES: Array<{ id: Heirloom['doc_kind']; label: string; hint: string }> = [
  { id: 'letter', label: 'Old letter', hint: 'Handwritten or typed' },
  { id: 'wedding_card', label: 'Wedding card', hint: 'Invitation or program' },
  { id: 'album_page', label: 'Album page', hint: 'Notes & captions' },
  { id: 'postcard', label: 'Postcard', hint: 'Greeting or wish' },
]

function langName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.label || code
}

export function HeirloomsScreen() {
  const token = useSession((s) => s.token)
  const myLang = useSession((s) => s.language) || 'en-IN'
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const [items, setItems] = useState<Heirloom[]>([])
  const [stats, setStats] = useState<Stats>({
    total: 0,
    ready: 0,
    processing: 0,
    letters: 0,
    wedding_cards: 0,
    album_pages: 0,
    postcards: 0,
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showScanner, setShowScanner] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  // Scanner form state
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [docKind, setDocKind] = useState<Heirloom['doc_kind']>('wedding_card')
  const [sourceLang, setSourceLang] = useState('hi-IN')
  const [yearLabel, setYearLabel] = useState('')
  const [scanning, setScanning] = useState(false)

  // Reader state
  const [viewLang, setViewLang] = useState<string>('original')
  const [trBusy, setTrBusy] = useState(false)
  const [ttsBusy, setTtsBusy] = useState(false)
  const [retryingId, setRetryingId] = useState<string | null>(null)
  const [pollCount, setPollCount] = useState(0)

  const load = useCallback(() => {
    if (isDemo) {
      const mapped: Heirloom[] = DEMO_HEIRLOOMS.map((d) => ({
        id: d.id,
        title: d.title,
        doc_kind: d.doc_kind,
        source_language: d.source_language,
        year_label: d.year_label,
        status: 'READY',
        extracted_text: d.extracted_text,
        translations: d.translations,
        narrations: {
          [d.source_language]: { audio_url: d.audio_url, peaks: d.audio_peaks },
          'en-IN': { audio_url: d.audio_url, peaks: d.audio_peaks },
        },
        prism: d.prism,
        error: null,
        photo_url: d.photo_url,
        is_author: false,
        created_at: '2026-12-26T10:00:00Z',
      }))
      setItems(mapped)
      setStats({
        total: mapped.length,
        ready: mapped.length,
        processing: 0,
        letters: mapped.filter((m) => m.doc_kind === 'letter').length,
        wedding_cards: mapped.filter((m) => m.doc_kind === 'wedding_card').length,
        album_pages: mapped.filter((m) => m.doc_kind === 'album_page').length,
        postcards: mapped.filter((m) => m.doc_kind === 'postcard').length,
      })
      setSelectedId((prev) => prev || mapped[0]?.id || null)
      setError(null)
      return
    }
    if (!token) {
      navigate('/')
      return
    }
    api<{ heirlooms: Heirloom[]; stats: Stats }>('/heirlooms', { token })
      .then((res) => {
        setItems(res.heirlooms)
        setStats(res.stats)
        setError(null)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load your heirloom archive.'))
  }, [isDemo, token, navigate])

  useEffect(() => {
    load()
  }, [load])

  // Gentle poll while any Document AI scan is PROCESSING (capped at ~3 min to avoid endless polling).
  useEffect(() => {
    if (stats.processing === 0) {
      if (pollCount !== 0) setPollCount(0)
      return
    }
    if (pollCount >= 65) return
    const timer = window.setInterval(() => {
      setPollCount((c) => c + 1)
      load()
    }, 2800)
    return () => window.clearInterval(timer)
  }, [stats.processing, pollCount, load])

  const retryScan = async (item: Heirloom) => {
    if (isDemo || !token) return
    setRetryingId(item.id)
    setError(null)
    try {
      const updated = await api<Heirloom>(`/heirlooms/${item.id}/retry`, { token, method: 'POST' })
      setItems((prev) => prev.map((h) => (h.id === item.id ? updated : h)))
      setStats((prev) => ({ ...prev, processing: prev.processing + 1 }))
      setPollCount(0)
      setNote('Retrying document scan with Sarvam Vision…')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not retry scan.')
    } finally {
      setRetryingId(null)
    }
  }

  const selected = items.find((i) => i.id === selectedId) || null

  const onPickFile = (f: File) => {
    if (f.size > 8 * 1024 * 1024) {
      setError('This document photo is larger than 8 MB. Please pick a smaller image.')
      return
    }
    setError(null)
    setFile(f)
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(f)
    })
  }

  const submitScan = async () => {
    if (isDemo) {
      setNote('Demo Universe is read-only — switch to My World to scan your own letters & wedding cards with Sarvam Vision.')
      return
    }
    if (!token || !file) return
    setScanning(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('photo', file)
      form.append('title', title.trim())
      form.append('doc_kind', docKind)
      form.append('source_language', sourceLang)
      form.append('year_label', yearLabel.trim())
      const created = await api<Heirloom>('/heirlooms', { token, form })
      setShowScanner(false)
      setFile(null)
      setPreview(null)
      setTitle('')
      setYearLabel('')
      setItems((prev) => [created, ...prev])
      setStats((prev) => ({ ...prev, total: prev.total + 1, processing: prev.processing + 1 }))
      setSelectedId(created.id)
      setViewLang('original')
      setNote('Scan started — Sarvam Vision is reading your document.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan this document.')
    } finally {
      setScanning(false)
    }
  }

  const switchLang = async (item: Heirloom, target: string) => {
    if (target === 'original' || target === item.source_language) {
      setViewLang('original')
      return
    }
    if (item.translations[target]) {
      setViewLang(target)
      return
    }
    if (isDemo) {
      setTrBusy(true)
      setError(null)
      try {
        const res = await api<{
          language: string
          text: string
          audio_url: string | null
          peaks: number[]
          note?: string | null
        }>('/demo/translate-speak', {
          body: {
            text: item.extracted_text || item.title,
            source_language: item.source_language,
            target_language: target,
            want_audio: true,
          },
          retries: 0,
        })
        setItems((prev) =>
          prev.map((h) =>
            h.id === item.id
              ? {
                  ...h,
                  translations: { ...h.translations, [res.language]: res.text },
                  narrations: res.audio_url
                    ? { ...h.narrations, [res.language]: { audio_url: res.audio_url, peaks: res.peaks || [] } }
                    : h.narrations,
                }
              : h,
          ),
        )
        setViewLang(res.language)
        if (res.note) setNote(res.note)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not translate this document right now.')
      } finally {
        setTrBusy(false)
      }
      return
    }
    if (!token) return
    setTrBusy(true)
    setError(null)
    try {
      const res = await api<{ language: string; text: string }>(`/heirlooms/${item.id}/translate`, {
        token,
        body: { language: target },
      })
      setItems((prev) =>
        prev.map((h) =>
          h.id === item.id ? { ...h, translations: { ...h.translations, [res.language]: res.text } } : h,
        ),
      )
      setViewLang(res.language)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not translate this document.')
    } finally {
      setTrBusy(false)
    }
  }

  const readAloud = async (item: Heirloom) => {
    if (isDemo) {
      setNote('Demo preview uses pre-recorded Sarvam Bulbul narration. Live mode generates cached audio in any language.')
      return
    }
    if (!token) return
    const lang = viewLang === 'original' ? item.source_language : viewLang
    if (item.narrations[lang]) return
    setTtsBusy(true)
    setError(null)
    try {
      const res = await api<{ language: string; audio_url: string; peaks: number[] }>(
        `/heirlooms/${item.id}/read-aloud`,
        { token, body: { language: lang } },
      )
      setItems((prev) =>
        prev.map((h) =>
          h.id === item.id
            ? { ...h, narrations: { ...h.narrations, [res.language]: { audio_url: res.audio_url, peaks: res.peaks } } }
            : h,
        ),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read aloud right now.')
    } finally {
      setTtsBusy(false)
    }
  }

  const remove = async (item: Heirloom) => {
    if (isDemo) {
      setNote('Demo heirlooms cannot be deleted. Switch to My World to manage your own archive.')
      return
    }
    if (!token || !window.confirm('Delete this scanned heirloom?')) return
    await api(`/heirlooms/${item.id}`, { token, method: 'DELETE' })
    setSelectedId(null)
    load()
  }

  const activeText = selected
    ? viewLang === 'original'
      ? selected.extracted_text
      : selected.translations[viewLang] || null
    : null
  const activeNarrationLang = selected ? (viewLang === 'original' ? selected.source_language : viewLang) : ''
  const activeNarration = selected ? selected.narrations[activeNarrationLang] || null : null

  return (
    <AppShell>
      <div data-tour="heirloom-stage" className="mx-auto flex max-w-6xl flex-col gap-6">
        {/* Header */}
        <section className="flex flex-col justify-between gap-4 border-b border-[#F6EFE2]/10 pb-5 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#F6B95E]">
              Document AI · Sarvam Vision + Prism
            </p>
            <h1 className="display mt-1 text-3xl text-[#F6EFE2] md:text-[42px]">Heirloom Archive</h1>
            <p className="mt-1 max-w-xl text-sm text-[#F6EFE2]/70">
              Scan old handwritten letters, wedding cards, postcards, and album notes. Read them in any language—or listen aloud.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/universe"
              className="inline-flex h-[52px] items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/70 px-5 text-sm font-semibold text-[#F6EFE2] hover:border-[#F2A33A]"
            >
              ← Universe
            </Link>
            <TicketButton
              label={showScanner ? 'Close scanner' : '+ Scan heirloom'}
              className="w-auto px-7"
              onClick={() => setShowScanner((prev) => !prev)}
            />
          </div>
        </section>

        {/* Live Archive Tracker Strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Preserved', value: stats.total, color: '#F6B95E' },
            { label: 'Letters', value: stats.letters, color: '#F6EFE2' },
            { label: 'Wedding cards', value: stats.wedding_cards, color: '#F09A88' },
            { label: 'Album pages', value: stats.album_pages, color: '#96CCA5' },
            { label: 'Postcards', value: stats.postcards, color: '#C8A9E0' },
          ].map((tile) => (
            <div
              key={tile.label}
              className="rounded-2xl border border-[#F6EFE2]/12 bg-[#161730]/80 px-4 py-3.5"
            >
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#F6EFE2]/55">{tile.label}</p>
              <p className="display mt-1 text-3xl" style={{ color: tile.color }}>
                {tile.value}
              </p>
            </div>
          ))}
        </section>

        {note && <p className="rounded-2xl border border-[#6FA980]/40 bg-[#5E8C6A]/20 px-4 py-2.5 text-sm">{note}</p>}
        {error && <p className="rounded-2xl border border-[#C84A3A]/45 bg-[#2A1720]/85 px-4 py-2.5 text-sm">{error}</p>}

        {/* Scanner Form */}
        {showScanner && (
          <motion.section
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid gap-5 rounded-3xl border border-[#F2A33A]/35 bg-[#161730]/92 p-6 shadow-2xl md:grid-cols-12"
          >
            <div className="md:col-span-5">
              {preview ? (
                <div className="relative overflow-hidden rounded-2xl border border-[#F2A33A]/35 bg-black">
                  <img src={preview} alt="Document preview" className="sepia h-64 w-full object-cover" />
                  <label className="absolute bottom-3 right-3 inline-flex h-8 cursor-pointer items-center rounded-full border border-[#F6EFE2]/35 bg-[#0E0F22]/85 px-3 text-xs font-semibold text-[#F6EFE2]">
                    Change
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) onPickFile(f)
                      }}
                    />
                  </label>
                </div>
              ) : (
                <label className="flex h-64 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#F2A33A]/45 bg-[#0E0F22]/65 p-4 text-center transition-colors hover:border-[#F2A33A]">
                  <span className="display text-2xl text-[#F6EFE2]">Upload letter or card</span>
                  <span className="mt-1 text-xs text-[#F6EFE2]/55">Handwritten or printed · JPEG, PNG, WebP</span>
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) onPickFile(f)
                    }}
                  />
                </label>
              )}
            </div>

            <div className="grid content-start gap-3 md:col-span-7">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DOC_TYPES.map((dt) => (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => setDocKind(dt.id)}
                    className="rounded-2xl border px-3 py-2 text-left transition-colors"
                    style={{
                      borderColor: docKind === dt.id ? '#F2A33A' : 'rgba(246,239,226,0.14)',
                      backgroundColor: docKind === dt.id ? 'rgba(242,163,58,0.15)' : 'rgba(14,15,34,0.65)',
                    }}
                  >
                    <p className="text-xs font-bold text-[#F6EFE2]">{dt.label}</p>
                    <p className="mt-0.5 text-[10px] text-[#F6EFE2]/55">{dt.hint}</p>
                  </button>
                ))}
              </div>

              <input
                className="field-dark"
                placeholder="Title (e.g. Nana’s 1978 wedding invitation)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  className="field-dark"
                  placeholder="Year (optional, e.g. 1978)"
                  value={yearLabel}
                  onChange={(e) => setYearLabel(e.target.value)}
                />
                <select
                  className="field-dark"
                  value={sourceLang}
                  onChange={(e) => setSourceLang(e.target.value)}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code} className="bg-[#0E0F22]">
                      Written in: {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <TicketButton
                busy={scanning}
                disabled={!file}
                label="Scan with Sarvam Vision"
                className="mt-1"
                onClick={() => void submitScan()}
              />
            </div>
          </motion.section>
        )}

        {/* Active Split Reader */}
        {selected && (
          <motion.section
            key={selected.id}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid items-start gap-6 rounded-3xl border border-[#F2A33A]/35 bg-[#121329]/95 p-5 shadow-[0_28px_80px_rgba(0,0,0,0.6)] md:grid-cols-12 md:p-6"
          >
            {/* Left: Original archival image + brass scan beam while processing */}
            <div className="md:col-span-5">
              <div className="relative overflow-hidden rounded-2xl border border-[#F2A33A]/30 bg-black">
                {selected.photo_url && (
                  <img
                    src={selected.photo_url}
                    alt={selected.title}
                    className={`max-h-[460px] w-full object-contain ${selected.status === 'PROCESSING' ? 'sepia opacity-80' : ''}`}
                  />
                )}
                {selected.status === 'PROCESSING' && !reduce && (
                  <motion.div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#F9BE62] to-transparent shadow-[0_0_20px_#F2A33A]"
                    initial={{ top: '0%' }}
                    animate={{ top: ['0%', '96%', '0%'] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  />
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#F6EFE2]/65">
                <span className="capitalize">
                  {selected.doc_kind.replace('_', ' ')} {selected.year_label && `· ${selected.year_label}`}
                </span>
                {selected.prism?.tone && (
                  <span className="rounded-full border border-[#F2A33A]/40 bg-[#F2A33A]/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F6B95E]">
                    Prism: {selected.prism.tone}
                    {typeof selected.prism.confidence === 'number' && selected.prism.confidence > 0
                      ? ` · ${Math.round(selected.prism.confidence * 100)}%`
                      : ''}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Cream Parchment Letter Card */}
            <div className="md:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="display text-3xl text-[#F6EFE2]">{selected.title}</h2>
                <button
                  type="button"
                  className="text-xs font-semibold text-[#F6EFE2]/60 hover:text-[#F6EFE2]"
                  onClick={() => setSelectedId(null)}
                >
                  Close ✕
                </button>
              </div>

              {selected.status === 'PROCESSING' && (
                <div className="mt-4 rounded-2xl border border-[#F2A33A]/35 bg-[#0E0F22]/75 p-6 text-center">
                  <p className="display text-2xl text-[#F6B95E]">Reading faded ink…</p>
                  <p className="mt-1 text-xs text-[#F6EFE2]/65">
                    {pollCount >= 65
                      ? 'This scan is taking longer than usual. You can check again or retry it below.'
                      : 'Sarvam Vision is extracting text and Prism is classifying its tone.'}
                  </p>
                  {pollCount >= 65 && (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPollCount(0)
                          load()
                        }}
                        className="inline-flex h-9 items-center rounded-full border border-[#F6EFE2]/24 px-4 text-xs font-semibold text-[#F6EFE2]/85 hover:border-[#F2A33A]"
                      >
                        Refresh status
                      </button>
                      {selected.is_author && !isDemo && (
                        <button
                          type="button"
                          disabled={retryingId === selected.id}
                          onClick={() => void retryScan(selected)}
                          className="inline-flex h-9 items-center rounded-full border border-[#F2A33A]/55 bg-[#F2A33A]/15 px-4 text-xs font-bold text-[#F8C268] hover:bg-[#F2A33A]/25"
                        >
                          Retry scan
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {selected.status === 'FAILED' && (
                <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-[#C84A3A]/45 bg-[#2A1720]/80 p-5 text-sm">
                  <p>{selected.error || 'Could not scan this document.'}</p>
                  {selected.is_author && !isDemo && (
                    <button
                      type="button"
                      disabled={retryingId === selected.id}
                      onClick={() => void retryScan(selected)}
                      className="inline-flex h-9 w-fit items-center rounded-full border border-[#F2A33A]/55 bg-[#F2A33A]/15 px-4 text-xs font-bold text-[#F8C268] hover:bg-[#F2A33A]/25 disabled:opacity-50"
                    >
                      {retryingId === selected.id ? 'Retrying…' : 'Retry scan'}
                    </button>
                  )}
                </div>
              )}

              {selected.status === 'READY' && (
                <>
                  {/* Language Switcher */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void switchLang(selected, 'original')}
                      className="rounded-full px-3 py-1 text-xs font-bold"
                      style={{
                        backgroundColor: viewLang === 'original' ? '#F2A33A' : 'rgba(246,239,226,0.1)',
                        color: viewLang === 'original' ? '#0E0F22' : '#F6EFE2',
                      }}
                    >
                      Original ({langName(selected.source_language).split(' ')[0]})
                    </button>
                    {myLang.split('-')[0] !== selected.source_language.split('-')[0] && (
                      <button
                        type="button"
                        disabled={trBusy}
                        onClick={() => void switchLang(selected, myLang)}
                        className="rounded-full border border-[#F2A33A]/45 px-3 py-1 text-xs font-bold"
                        style={{
                          backgroundColor: viewLang === myLang ? '#F2A33A' : 'rgba(242,163,58,0.12)',
                          color: viewLang === myLang ? '#0E0F22' : '#F6B95E',
                        }}
                      >
                        {langName(myLang).split(' ')[0]}
                      </button>
                    )}
                    <LanguageSelect
                      variant="pill"
                      busy={trBusy}
                      value={viewLang === 'original' ? '' : viewLang}
                      excludeCode={selected.source_language}
                      cachedCodes={Object.keys(selected.translations)}
                      placeholder="All 10 Indian languages…"
                      ariaLabel="Translate heirloom (Sarvam Translate)"
                      title="Translate heirloom · Powered by Sarvam Translate"
                      onChange={(code) => {
                        if (code) void switchLang(selected, code)
                      }}
                    />
                  </div>

                  {/* Cream Parchment Text Card */}
                  <div className="relative mt-4 rounded-2xl border border-[#D8C5A0]/60 bg-[#F6EFE2] p-5 text-[#241C16] shadow-inner">
                    <span
                      aria-hidden="true"
                      className="absolute -right-2.5 -top-2.5 flex h-9 w-9 items-center justify-center rounded-full border border-[#F2A33A]/60 bg-[#8E2F2A] text-sm font-bold text-[#F6EFE2] shadow"
                    >
                      अ
                    </span>
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed md:text-[16px]">
                      {activeText}
                    </p>
                  </div>

                  {/* Listen Aloud (cached Bulbul v4 Flash narration) */}
                  <div className="mt-4">
                    {activeNarration ? (
                      <ReelPlayer src={activeNarration.audio_url} peaks={activeNarration.peaks} />
                    ) : (
                      <button
                        type="button"
                        disabled={ttsBusy}
                        onClick={() => void readAloud(selected)}
                        className="inline-flex h-10 items-center gap-2 rounded-full border border-[#F2A33A]/50 bg-[#F2A33A]/14 px-5 text-xs font-bold text-[#F6B95E] hover:bg-[#F2A33A]/24 disabled:opacity-50"
                      >
                        <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
                          <path d="M7 5.5v13l11-6.5-11-6.5Z" />
                        </svg>
                        <span>{ttsBusy ? 'Preparing voice…' : 'Listen aloud (Bulbul)'}</span>
                      </button>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded-full border border-[#F6EFE2]/20 px-4 py-1.5 text-xs font-semibold text-[#F6EFE2]/82 hover:border-[#F2A33A]"
                      onClick={() => {
                        if (activeText) void navigator.clipboard.writeText(activeText)
                        setNote('Heirloom text copied.')
                      }}
                    >
                      Copy text
                    </button>
                    {selected.is_author && (
                      <button
                        type="button"
                        className="rounded-full border border-[#C84A3A]/35 px-4 py-1.5 text-xs font-semibold text-[#F09A88] hover:border-[#C84A3A]"
                        onClick={() => void remove(selected)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </motion.section>
        )}

        {/* Archive Grid */}
        {items.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#F2A33A]/30 bg-[#14152B]/65 px-6 py-16 text-center">
            <h2 className="display text-3xl text-[#F6EFE2]">Preserve your first heirloom</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#F6EFE2]/68">
              Upload an old wedding invitation, handwritten postcard, or album note. Sarvam Vision digitizes the ink, Prism tags the mood, and elders can listen aloud in any language.
            </p>
            <TicketButton
              label="Scan a letter or wedding card"
              className="mx-auto mt-6 max-w-xs"
              onClick={() => setShowScanner(true)}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id)
                  setViewLang('original')
                }}
                className="group overflow-hidden rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/85 text-left shadow-xl transition-all hover:-translate-y-0.5 hover:border-[#F2A33A]/50"
              >
                <div className="relative h-48 overflow-hidden bg-black">
                  {item.photo_url && (
                    <img
                      src={item.photo_url}
                      alt={item.title}
                      className="sepia h-full w-full object-cover opacity-85 transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                  <span className="absolute left-3 top-3 rounded-full bg-[#0E0F22]/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F6B95E] backdrop-blur">
                    {item.doc_kind.replace('_', ' ')}
                    {item.year_label ? ` · ${item.year_label}` : ''}
                  </span>
                  {item.status === 'PROCESSING' && (
                    <span className="absolute right-3 top-3 rounded-full bg-[#F2A33A] px-2.5 py-0.5 text-[10px] font-bold text-[#0E0F22]">
                      Scanning…
                    </span>
                  )}
                </div>
                <div className="p-4">
                  <h3 className="display text-xl text-[#F6EFE2] group-hover:text-[#F8C268]">{item.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-[#F6EFE2]/62">
                    {item.extracted_text || (item.status === 'FAILED' ? item.error : 'Reading text with Sarvam Vision…')}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
