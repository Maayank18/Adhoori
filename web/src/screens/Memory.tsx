import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { languageDisplayName } from '../app/i18n'
import { LanguageSelect } from '../components/cinema/LanguageSelect'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { TicketButton } from '../components/cinema/TicketButton'
import { VoiceThread, type ThreadReply } from '../components/cinema/VoiceThread'
import { AppShell } from '../components/layout/AppShell'
import { DEMO_MEMORIES, DEMO_SEED_REPLIES } from '../demo/demoData'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

type MemoryTranslation = {
  language: string
  text: string
  audio_url: string | null
  peaks: number[]
  cloned: boolean
  note?: string | null
}

type MemoryData = {
  id: string
  title: string
  kind: string
  status: string
  visibility: string
  circles: string[]
  is_author: boolean
  author: { id: string; name: string; relation: string; language?: string } | null
  photo_url: string | null
  audio_url: string | null
  peaks: number[]
  language: string
  cloned: boolean
  transcript: string | null
  transcript_original: string | null
  translations?: MemoryTranslation[]
  can_translate_in_voice?: boolean
  heard: boolean
  story: { id: string; status: string; follow_up: string | null } | null
}

function langLabel(code: string | undefined): string {
  return languageDisplayName(code, true)
}

export function MemoryScreen() {
  const { id } = useParams()
  const token = useSession((s) => s.token)
  const myLang = useSession((s) => s.language) || 'hi-IN'
  const setPreferredLang = useSession((s) => s.setLanguage)
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const demoReplies = useUniverseMode((s) => s.demoReplies)
  const addDemoReply = useUniverseMode((s) => s.addDemoReply)
  const markDemoHeard = useUniverseMode((s) => s.markDemoHeard)
  const demoUnlockedIds = useUniverseMode((s) => s.demoUnlockedIds)
  const unlockDemoMemory = useUniverseMode((s) => s.unlockDemoMemory)
  const navigate = useNavigate()

  const [memory, setMemory] = useState<MemoryData | null>(null)
  const [replies, setReplies] = useState<ThreadReply[]>([])
  const [activeLang, setActiveLang] = useState<string>('original')
  const [trBusy, setTrBusy] = useState(false)
  const [trError, setTrError] = useState<string | null>(null)
  const [simCalling, setSimCalling] = useState(false)
  const [shareInfo, setShareInfo] = useState<{ share_url: string; whatsapp_url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!id) return
    if (isDemo) {
      const dm = DEMO_MEMORIES.find((m) => m.id === id) || DEMO_MEMORIES[0]
      const unlocked = demoUnlockedIds.includes(dm.id)
      setMemory({
        id: dm.id,
        title: dm.title,
        kind: dm.kind,
        status: unlocked ? 'COMPLETE' : dm.status,
        visibility: dm.visibility,
        circles: ['family'],
        is_author: false,
        author: { id: dm.author_id, name: dm.author_name, relation: 'Garg Parivaar', language: dm.language },
        photo_url: dm.photo_url,
        audio_url: dm.audio_url,
        peaks: dm.peaks,
        language: dm.language,
        cloned: false,
        transcript: dm.transcript_original,
        transcript_original: dm.transcript_original,
        translations: dm.translations,
        can_translate_in_voice: dm.cloned_preview,
        heard: !dm.unheard,
        story:
          dm.kind === 'adhoori'
            ? { id: dm.id, status: unlocked ? 'COMPLETE' : 'ADHOORI', follow_up: dm.follow_up || null }
            : null,
      })
      setReplies([...(DEMO_SEED_REPLIES[dm.id] || []), ...(demoReplies[dm.id] || [])])
      setError(null)
      return
    }
    if (!token) return
    api<MemoryData>(`/memories/${id}`, { token })
      .then((res) => {
        setMemory(res)
        setError(null)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open this memory.'))
    api<{ replies: ThreadReply[] }>(`/memories/${id}/replies`, { token })
      .then((res) => setReplies(res.replies))
      .catch(() => undefined)
  }, [id, isDemo, demoReplies, demoUnlockedIds, token])

  useEffect(() => {
    if (!isDemo && !token) {
      navigate('/')
      return
    }
    load()
  }, [isDemo, token, navigate, load])

  // Keep memory reply thread live for connected family members.
  useEffect(() => {
    if (isDemo || !token || !id) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        api<{ replies: ThreadReply[] }>(`/memories/${id}/replies`, { token })
          .then((res) => setReplies(res.replies))
          .catch(() => undefined)
      }
    }, 8000)
    return () => window.clearInterval(timer)
  }, [isDemo, token, id])

  const cachedMap = useMemo(() => {
    const map: Record<string, MemoryTranslation> = {}
    for (const t of memory?.translations || []) {
      map[t.language] = t
    }
    return map
  }, [memory?.translations])

  const activeTranslation = activeLang !== 'original' ? cachedMap[activeLang] || null : null
  const playSrc = activeTranslation?.audio_url || memory?.audio_url || ''
  const playPeaks = activeTranslation?.audio_url ? activeTranslation.peaks : memory?.peaks || []
  const displayTranscript =
    activeLang === 'original'
      ? memory?.transcript_original || memory?.transcript
      : activeTranslation?.text || null

  const selectLanguage = async (target: string) => {
    setTrError(null)
    setNote(null)
    if (!memory || target === 'original' || target === memory.language) {
      setActiveLang('original')
      return
    }
    // Cached hit -> instant zero-cost switch (works in BOTH Demo & My World!)
    if (cachedMap[target]) {
      setActiveLang(target)
      return
    }
    if (isDemo) {
      setTrBusy(true)
      try {
        const res = await api<MemoryTranslation>('/demo/translate-speak', {
          body: {
            text: memory.transcript_original || memory.transcript || memory.title,
            source_language: memory.language,
            target_language: target,
            want_audio: true,
          },
          retries: 0,
        })
        const next: MemoryTranslation = {
          language: res.language,
          text: res.text,
          audio_url: res.audio_url,
          peaks: res.peaks || [],
          cloned: false,
          note: res.note,
        }
        setMemory((prev) =>
          prev
            ? { ...prev, translations: [...(prev.translations || []).filter((t) => t.language !== next.language), next] }
            : prev,
        )
        setActiveLang(next.language)
      } catch (err) {
        setTrError(err instanceof Error ? err.message : `Could not translate into ${langLabel(target)} right now.`)
      } finally {
        setTrBusy(false)
      }
      return
    }
    if (!token) return
    setTrBusy(true)
    try {
      const res = await api<MemoryTranslation & { skipped?: boolean }>(`/memories/${memory.id}/translate`, {
        token,
        // Use consented voice clone if permitted; otherwise speak via neutral Sarvam Bulbul narration!
        body: { language: target, mode: memory.can_translate_in_voice ? 'voice' : 'narrate' },
      })
      if (res.skipped) {
        setActiveLang('original')
        return
      }
      const next: MemoryTranslation = {
        language: res.language,
        text: res.text,
        audio_url: res.audio_url,
        peaks: res.peaks || [],
        cloned: Boolean(res.cloned),
        note: res.note,
      }
      setMemory((prev) =>
        prev
          ? {
              ...prev,
              translations: [
                ...(prev.translations || []).filter((t) => t.language !== next.language),
                next,
              ],
            }
          : prev,
      )
      setActiveLang(next.language)
    } catch (err) {
      setTrError(err instanceof Error ? err.message : 'Could not translate this memory right now.')
    } finally {
      setTrBusy(false)
    }
  }

  const markHeard = () => {
    if (!id || !memory) return
    if (isDemo) {
      markDemoHeard(memory.id)
      return
    }
    if (!token || memory.heard) return
    void api(`/memories/${id}/heard`, { token, method: 'POST' }).catch(() => undefined)
  }

  const createShare = async () => {
    if (!id || !token) return
    try {
      const res = await api<{ share_url: string; whatsapp_url: string }>(`/memories/${id}/shares`, {
        token,
        method: 'POST',
      })
      setShareInfo(res)
      if (navigator.share) {
        void navigator
          .share({ title: memory?.title || 'A speaking photo on Adhoori', url: res.share_url })
          .catch(() => undefined)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Share links are not available yet.')
    }
  }

  const remove = async () => {
    if (!id || !token) return
    if (!window.confirm('Delete this memory and its replies?')) return
    await api(`/memories/${id}`, { token, method: 'DELETE' })
    navigate('/home')
  }

  const sameAsMyLang = Boolean(
    memory && memory.language.split('-')[0].toLowerCase() === myLang.split('-')[0].toLowerCase(),
  )

  return (
    <AppShell>
      {error && !memory && (
        <div className="mx-auto max-w-lg rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-6 text-center">
          <p>{error}</p>
          <Link to="/home" className="btn secondary mt-4 inline-flex">
            Back to Home
          </Link>
        </div>
      )}

      {!memory && !error && <p className="muted mt-10 text-center">Opening speaking photo…</p>}

      {memory && (
        <div className="mx-auto grid max-w-5xl items-start gap-6 md:grid-cols-12">
          <div className="md:col-span-7">
            {memory.photo_url && (
              <div className="overflow-hidden rounded-3xl border border-[#F2A33A]/30 bg-[#0E0F22] shadow-2xl">
                <img
                  src={memory.photo_url}
                  alt={memory.title || 'Speaking photo'}
                  className={`max-h-[440px] w-full object-cover ${
                    memory.kind === 'adhoori' && memory.status !== 'COMPLETE' ? 'sepia' : ''
                  }`}
                />
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F6B95E]">
                  {memory.author?.name || 'Family'} · {memory.visibility}
                </p>
                <h1 className="display mt-1 text-3xl text-[#F6EFE2]">{memory.title || 'A speaking photo'}</h1>
              </div>
              <span className="translated-label">
                {activeTranslation?.cloned
                  ? `Translated · ${memory.author?.name}’s voice`
                  : activeTranslation
                    ? `Translated text · Original voice`
                    : `Original · ${langLabel(memory.language)}`}
              </span>
            </div>

            {/* Multilingual Listening Bar (cached once per language, zero AI waste!) */}
            <div className="mt-4 rounded-2xl border border-[#F6EFE2]/12 bg-[#161730]/85 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={trBusy}
                    onClick={() => void selectLanguage('original')}
                    className="rounded-full px-3 py-1 text-xs font-bold transition-colors"
                    style={{
                      backgroundColor: activeLang === 'original' ? '#F2A33A' : 'rgba(246,239,226,0.08)',
                      color: activeLang === 'original' ? '#0E0F22' : 'rgba(246,239,226,0.82)',
                    }}
                  >
                    Original ({langLabel(memory.language).split(' ')[0]})
                  </button>

                  {!sameAsMyLang && (
                    <button
                      type="button"
                      disabled={trBusy}
                      onClick={() => void selectLanguage(myLang)}
                      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors"
                      style={{
                        borderColor: activeLang === myLang ? '#F2A33A' : 'rgba(242,163,58,0.45)',
                        backgroundColor: activeLang === myLang ? '#F2A33A' : 'rgba(242,163,58,0.12)',
                        color: activeLang === myLang ? '#0E0F22' : '#F6B95E',
                      }}
                    >
                      {cachedMap[myLang] && <span className="h-1.5 w-1.5 rounded-full bg-[#6FA980]" />}
                      <span>{langLabel(myLang).split(' ')[0]}</span>
                    </button>
                  )}

                  {(memory.translations || [])
                    .filter((t) => t.language !== myLang && t.language !== memory.language)
                    .map((t) => (
                      <button
                        key={t.language}
                        type="button"
                        disabled={trBusy}
                        onClick={() => void selectLanguage(t.language)}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: activeLang === t.language ? '#F2A33A' : 'rgba(246,239,226,0.08)',
                          color: activeLang === t.language ? '#0E0F22' : 'rgba(246,239,226,0.82)',
                        }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-[#6FA980]" />
                        {langLabel(t.language).split(' ')[0]}
                      </button>
                    ))}
                </div>

                <LanguageSelect
                  variant="pill"
                  busy={trBusy}
                  value={activeLang === 'original' ? '' : activeLang}
                  excludeCode={memory.language}
                  cachedCodes={Object.keys(cachedMap)}
                  placeholder="All 10 Indian languages…"
                  ariaLabel="Translate speaking photo into any Indian language (Sarvam)"
                  title="Switch Indian language · Powered by Sarvam Translate & Bulbul"
                  onChange={(code) => {
                    if (!code) return
                    setPreferredLang(code)
                    void selectLanguage(code)
                  }}
                />
              </div>
              {trError && <p className="mt-2 text-xs text-[#F09A88]">{trError}</p>}
              {activeTranslation?.note && (
                <p className="mt-2 text-[11px] text-[#F6EFE2]/60">{activeTranslation.note}</p>
              )}
              <p className="mt-1.5 text-[10px] text-[#F6EFE2]/48">
                <strong className="text-[#F6B95E]/85">Powered by Sarvam Translate</strong> ·{' '}
                {memory.can_translate_in_voice
                  ? 'Hear this memory in your language in the speaker’s consented voice. Each language is cached once for free replay.'
                  : 'Listen to the original voice or switch languages to read the translation (voice cloning requires speaker permission).'}
              </p>
            </div>

            {playSrc && (
              <div className="mt-4">
                <ReelPlayer
                  src={playSrc}
                  peaks={playPeaks}
                  onPlayingChange={(playing) => {
                    if (playing) markHeard()
                  }}
                />
              </div>
            )}

            {displayTranscript && (
              <div className="mt-3 rounded-2xl border border-[#F6EFE2]/10 bg-[#0E0F22]/65 px-4 py-3 text-sm leading-relaxed text-[#F6EFE2]/88">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#F6B95E]/80">
                  {activeLang === 'original' ? 'Transcript' : `${langLabel(activeLang)} translation`}
                </p>
                {displayTranscript}
              </div>
            )}

            {memory.story && memory.kind === 'adhoori' && memory.status !== 'COMPLETE' && (
              <TicketButton
                busy={simCalling}
                label={
                  isDemo
                    ? simCalling
                      ? 'Simulating 60s family call…'
                      : `Simulate call with ${memory.author?.name || 'them'} to unlock`
                    : 'Open the interval & call to unlock'
                }
                className="mt-4"
                onClick={() => {
                  if (isDemo) {
                    setSimCalling(true)
                    window.setTimeout(() => {
                      setSimCalling(false)
                      unlockDemoMemory(memory.id)
                      setNote('Simulated call complete — living color & ending unlocked!')
                    }, 1200)
                  } else {
                    navigate(`/story/${memory.story!.id}`)
                  }
                }}
              />
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {memory.is_author && (
                <button type="button" className="btn secondary !min-h-10 !px-4 !text-xs" onClick={() => void createShare()}>
                  Share this memory
                </button>
              )}
              {memory.author && (
                <Link to={`/aangan/${memory.author.id}`} className="btn secondary !min-h-10 !px-4 !text-xs inline-flex items-center">
                  Visit {memory.author.name}’s room
                </Link>
              )}
              {memory.is_author && (
                <button type="button" className="btn ghost !min-h-10 !px-4 !text-xs !text-[#F09A88]" onClick={() => void remove()}>
                  Delete
                </button>
              )}
            </div>

            {shareInfo && (
              <div className="mt-4 rounded-2xl border border-[#F2A33A]/30 bg-[#161730]/88 p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-[#F6B95E]">Expiring share link</p>
                <p className="mt-1 break-all text-xs text-[#F6EFE2]/80">{shareInfo.share_url}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a className="btn tulsi !min-h-9 !px-3 !text-xs inline-flex items-center" href={shareInfo.whatsapp_url} target="_blank" rel="noreferrer">
                    WhatsApp
                  </a>
                  <button
                    type="button"
                    className="btn secondary !min-h-9 !px-3 !text-xs"
                    onClick={() => {
                      void navigator.clipboard.writeText(shareInfo.share_url)
                      setNote('Share link copied.')
                    }}
                  >
                    Copy
                  </button>
                </div>
                {note && <p className="mt-2 text-xs text-[#96CCA5]">{note}</p>}
              </div>
            )}
          </div>

          {/* Voice-first reply thread */}
          <aside className="md:col-span-5">
            <VoiceThread
              isLive={!isDemo && Boolean(token)}
              endpoint={`/memories/${memory.id}/replies`}
              replies={replies}
              title="Reply by voice"
              subtitle={`Answer ${memory.author?.name || 'them'} with your real voice, note, or reaction.`}
              onRefresh={load}
              onLocalSend={isDemo ? (reply) => addDemoReply(memory.id, reply) : undefined}
              onReplyUpdate={(replyId, tr) => {
                setReplies((prev) => prev.map((r) => (r.id === replyId ? { ...r, translated: tr } : r)))
              }}
            />
          </aside>
        </div>
      )}
    </AppShell>
  )
}
