import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { languageDisplayName } from '../app/i18n'
import { Curtains } from '../components/cinema/Curtains'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { LanguageSelect } from '../components/cinema/LanguageSelect'
import { ReelPlayer } from '../components/cinema/ReelPlayer'
import { Subtitle, type SubtitleCue } from '../components/cinema/Subtitle'
import { TicketButton } from '../components/cinema/TicketButton'

type Sample = {
  title: string
  question: string
  teller_name: string
  asker_name?: string
  transcript_part1: string
  transcript_part2: string
  follow_up: string
  part1_url: string
  part2_url?: string
  original_url?: string | null
  peaks?: { part1?: number[]; part2?: number[]; original?: number[] }
  using_real_audio?: boolean
  photo_url: string
}

function splitSentences(text: string): string[] {
  return (text || '')
    .split(/(?<=[।.!?؟])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function buildTimedCues(text: string, totalDuration: number): SubtitleCue[] {
  const parts = splitSentences(text)
  if (!parts.length) return []
  const dur = Math.max(totalDuration, parts.length * 1.4)
  const totalChars = parts.reduce((sum, s) => sum + Math.max(1, s.length), 0)
  let cursor = 0
  return parts.map((sentence, idx) => {
    const share = (Math.max(1, sentence.length) / totalChars) * dur
    const end = idx === parts.length - 1 ? dur : cursor + share
    const cue = { text: sentence, start: cursor, end }
    cursor = end
    return cue
  })
}

const STATIC_SAMPLE: Sample = {
  title: 'Nani ki shaadi',
  question: 'नानी, शादी वाले दिन क्या हुआ था?',
  teller_name: 'Nani',
  asker_name: 'Riya',
  transcript_part1:
    'उस सुबह घर भर में चमेली की खुशबू थी। मैं रेशमी साड़ी पहनकर दरवाज़े पर इंतज़ार कर रही थी। तभी ढोल शुरू हुआ। सब हँस रहे थे। अचानक दरवाज़े पर कोई आकर खड़ा हुआ।',
  transcript_part2: 'उनके हाथ में एक छोटी पेटी थी। उसमें मेरी नानी की लिखी चिट्ठी थी।',
  follow_up: 'Ask who came to the door.',
  part1_url: '/sample/part1.wav',
  part2_url: '/sample/part2.wav',
  original_url: '/sample/original.wav',
  peaks: {
    part1: [
      0.601, 1.0, 0.08, 0.851, 0.85, 0.577, 0.771, 0.776, 0.441, 0.556, 0.173, 0.08,
      0.907, 0.782, 0.788, 0.604, 0.808, 0.758, 0.08, 0.934, 0.972, 0.734, 0.723, 0.834,
      0.649, 0.465, 0.22, 0.558, 0.661, 0.967, 0.561, 0.545, 0.316, 0.08, 0.852, 0.749,
      0.484, 0.136, 0.608, 0.863, 0.794, 0.832, 0.643, 0.906, 0.829, 0.526, 0.476, 0.098,
    ],
    part2: [
      0.705, 0.418, 0.779, 0.359, 1.0, 0.092, 0.494, 0.641, 0.173, 0.08, 0.08, 0.08,
      0.619, 0.08, 0.244, 0.797, 0.438, 0.994, 0.08, 0.739, 0.46, 0.601, 0.125, 0.237,
      0.213, 0.08, 0.08, 0.08, 0.728, 0.339, 0.998, 0.95, 0.844, 0.664, 0.979, 0.566,
      0.577, 0.604, 0.526, 0.089, 0.607, 0.36, 0.316, 0.384, 0.647, 0.111, 0.177, 0.08,
    ],
    original: [
      0.799, 0.84, 0.462, 1.0, 0.918, 0.783, 0.648, 0.127, 0.747, 0.471, 0.757, 0.651,
      0.521, 0.722, 0.551, 0.572, 0.184, 0.395, 0.911, 0.868, 0.614, 0.379, 0.615, 0.929,
      0.419, 0.675, 0.511, 0.107, 0.861, 0.668, 0.7, 0.636, 0.7, 0.537, 0.39, 0.752,
      0.767, 0.54, 0.582, 0.798, 0.367, 0.82, 0.74, 0.663, 0.799, 0.681, 0.671, 0.159,
    ],
  },
  using_real_audio: true,
  photo_url: '/sample-wedding.jpg',
}

const ORIGINAL_TA_PART1 =
  'அன்று காலை வீடு முழுவதும் மல்லிகை வாசம். நான் பட்டுப் புடவை கட்டிக்கொண்டு வாசலில் காத்திருந்தேன். அப்போது மேளம் தொடங்கியது. எல்லோரும் சிரித்துக்கொண்டிருந்தார்கள். திடீரென்று வாசலில் யாரோ நின்றார்கள்.'
const EN_PART1 =
  'That morning the whole house smelled of jasmine. I wore a silk saree and waited at the doorway. The drums began, and everyone was laughing. Suddenly, someone stopped at the threshold.'
const EN_PART2 = 'They held a small tin box in their hands. Inside was a letter written by my grandmother.'

export function SampleScreen() {
  const reduce = useReducedMotion()
  const [sample, setSample] = useState<Sample>(STATIC_SAMPLE)
  const [cue, setCue] = useState<SubtitleCue | null>(null)
  const [cueIndex, setCueIndex] = useState(-1)
  const [duration, setDuration] = useState(8)
  const [cliff, setCliff] = useState(false)
  const [simCalling, setSimCalling] = useState(false)
  const [simSeconds, setSimSeconds] = useState(0)
  const [unlocked, setUnlocked] = useState(false)
  const [selectedLang, setSelectedLang] = useState<string>('hi-IN')
  const [trCache, setTrCache] = useState<
    Record<string, { question: string; part1: string; part2: string; audio_url?: string | null; part2_audio_url?: string | null; peaks?: number[] }>
  >({
    'hi-IN': {
      question: STATIC_SAMPLE.question,
      part1: STATIC_SAMPLE.transcript_part1,
      part2: STATIC_SAMPLE.transcript_part2,
      audio_url: STATIC_SAMPLE.part1_url,
      part2_audio_url: STATIC_SAMPLE.part2_url,
      peaks: STATIC_SAMPLE.peaks?.part1,
    },
    'ta-IN': {
      question: 'பாட்டி, திருமண நாளில் என்ன நடந்தது?',
      part1: ORIGINAL_TA_PART1,
      part2: 'அவர் கையில் ஒரு சிறிய பெட்டி இருந்தது. உள்ளே என் பாட்டி எழுதிய கடிதம் இருந்தது.',
      audio_url: STATIC_SAMPLE.original_url,
      peaks: STATIC_SAMPLE.peaks?.original,
    },
    'en-IN': {
      question: 'Nani, what happened on the wedding day?',
      part1: EN_PART1,
      part2: EN_PART2,
    },
  })
  const [trBusy, setTrBusy] = useState(false)
  const [trError, setTrError] = useState<string | null>(null)
  const [showAudioNote, setShowAudioNote] = useState(false)
  const showOriginal = selectedLang === 'ta-IN'

  const handleLangChange = async (code: string) => {
    setTrError(null)
    if (trCache[code] && (code === 'hi-IN' || code === 'ta-IN' || trCache[code].audio_url)) {
      setSelectedLang(code)
      return
    }
    setTrBusy(true)
    try {
      const res = await api<{
        language: string
        question: string
        part1: string
        part2: string
        audio_url?: string | null
        part2_audio_url?: string | null
        peaks?: number[]
      }>('/sample/translate', { body: { language: code }, retries: 0 })
      setTrCache((prev) => ({
        ...prev,
        [res.language]: {
          question: res.question,
          part1: res.part1,
          part2: res.part2,
          audio_url: res.audio_url,
          part2_audio_url: res.part2_audio_url,
          peaks: res.peaks,
        },
      }))
      setSelectedLang(res.language)
    } catch (err) {
      setTrError(
        err instanceof Error
          ? err.message
          : `Could not translate into ${languageDisplayName(code, true)} right now.`,
      )
    } finally {
      setTrBusy(false)
    }
  }

  useEffect(() => {
    // Opportunistically refresh from backend if awake; static CDN audio already plays immediately.
    let cancelled = false
    api<Sample>('/sample', { retries: 0, timeoutMs: 8000 })
      .then((remote) => {
        if (!cancelled && remote?.part1_url && remote?.transcript_part1) setSample(remote)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!simCalling) return
    const timer = window.setInterval(() => {
      setSimSeconds((prev) => {
        const next = prev + 15
        if (next >= 60) {
          setSimCalling(false)
          setUnlocked(true)
          setCliff(false)
          setCue(null)
          setCueIndex(-1)
          return 60
        }
        return next
      })
    }, 550)
    return () => window.clearInterval(timer)
  }, [simCalling])

  const activeTr = trCache[selectedLang] || trCache['hi-IN']
  const part1Sentences = useMemo(() => splitSentences(activeTr.part1 || sample.transcript_part1 || ''), [activeTr.part1, sample.transcript_part1])
  const part2Sentences = useMemo(() => splitSentences(activeTr.part2 || sample.transcript_part2 || ''), [activeTr.part2, sample.transcript_part2])
  const activeText = unlocked ? activeTr.part2 || sample.transcript_part2 || '' : activeTr.part1 || sample.transcript_part1 || ''
  const cues = useMemo(() => buildTimedCues(activeText, duration), [activeText, duration])

  const audioSrc = unlocked
    ? activeTr.part2_audio_url || (selectedLang === 'hi-IN' ? sample.part2_url : activeTr.audio_url) || sample.part1_url
    : showOriginal && sample.original_url
      ? sample.original_url
      : activeTr.audio_url || sample.part1_url

  const activeCue = cue || (cues.length > 0 ? cues[0] : null)

  const replay = () => {
    setCliff(false)
    setUnlocked(false)
    setSelectedLang('hi-IN')
    setSimSeconds(0)
    setCue(null)
    setCueIndex(-1)
  }

  return (
    <FilmFrame letterbox>
      <main className="screen pb-16 pt-10">
        <div className="mb-3 flex items-center justify-between">
          <Link to="/" className="muted text-sm hover:text-[#F6EFE2]">
            ← Back
          </Link>
          <span className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F2A33A]">
            Sample Film
          </span>
        </div>

        {/* Cinematic Photo Frame with soft scrim & single-sentence subtitle */}
        <div className="relative aspect-[4/3] overflow-hidden rounded-[22px] border border-[#F2A33A]/30 bg-[#0E0F22] shadow-2xl">
          <img
            src={sample.photo_url}
            alt={sample.title}
            className={`h-full w-full object-cover object-[center_35%] transition-all duration-1000 ${unlocked ? '' : 'sepia'}`}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5"
            style={{
              background: 'linear-gradient(180deg, transparent 0%, rgba(14, 15, 34, 0.72) 55%, rgba(14, 15, 34, 0.94) 100%)',
            }}
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-3.5">
            <Subtitle cue={activeCue} />
          </div>
          <span className="absolute left-3 top-3 rounded-full bg-[#0E0F22]/75 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#F2A33A] backdrop-blur-sm">
            {unlocked ? 'Second half' : 'Part 1'}
          </span>
        </div>

        {/* Title & Question Header */}
        <div className="mt-5 flex items-start justify-between gap-3">
          <div>
            <h1 className="display text-[36px] leading-none text-[#F6EFE2]">{sample.title}</h1>
            <p className="mt-2 text-sm text-[#F6EFE2]/75">
              <span className="font-semibold text-[#F2A33A]">{sample.asker_name || 'Riya'} asks:</span>{' '}
              {activeTr.question || sample.question}
            </p>
          </div>
        </div>

        {/* Full 10-Indian-Language Sarvam Dropdown */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <span className="translated-label">
            {showOriginal
              ? 'Original Tamil · Bulbul v4'
              : unlocked
                ? 'Second half · Unlocked (simulated)'
                : selectedLang === 'hi-IN'
                  ? 'Hindi narration · Bulbul v4'
                  : `${languageDisplayName(selectedLang, true)} · Sarvam Translate`}
          </span>
          <LanguageSelect
            variant="pill"
            busy={trBusy}
            value={selectedLang}
            cachedCodes={Object.keys(trCache)}
            ariaLabel="Switch sample story language (all 10 Indian languages powered by Sarvam)"
            title="Switch across all 10 Indian languages · Powered by Sarvam Translate"
            onChange={(code) => void handleLangChange(code)}
          />
          {selectedLang !== 'hi-IN' && (
            <button
              type="button"
              onClick={() => setSelectedLang('hi-IN')}
              className="rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/75 px-2.5 py-1 text-[11px] font-semibold text-[#F6EFE2]/82 hover:border-[#F2A33A]"
            >
              Hindi voice
            </button>
          )}
          {sample.using_real_audio === false && (
            <button
              type="button"
              onClick={() => setShowAudioNote((v) => !v)}
              className="rounded-full border border-[#F6EFE2]/20 bg-[#1B1C3A]/80 px-2.5 py-1 text-[11px] font-semibold text-[#F6EFE2]/80"
            >
              {showAudioNote ? 'Hide note' : 'No voice? Why'}
            </button>
          )}
        </div>
        {trError && <p className="mt-2 text-xs text-[#F09A88]">{trError}</p>}

        {sample.using_real_audio === false && showAudioNote && (
          <p className="mt-2.5 rounded-xl border border-[#F2A33A]/30 bg-[#1B1C3A]/90 px-3.5 py-2.5 text-xs leading-relaxed text-[#F6EFE2]/85">
            Local mock mode plays a quiet placeholder tone instead of speech. Add consented recordings (
            <code className="text-[#F2A33A]">part1.wav</code>, <code className="text-[#F2A33A]">part2.wav</code>) to{' '}
            <code className="text-[#F2A33A]">api/app/fixtures/sample_audio/</code>, or configure{' '}
            <code className="text-[#F2A33A]">SARVAM_API_KEY</code> and set <code className="text-[#F2A33A]">MOCK_AI=false</code>.
          </p>
        )}

        {/* Film-strip Reel Player */}
        <div className="mt-4">
          <ReelPlayer
            src={audioSrc}
            peaks={
              showOriginal && sample.original_url
                ? sample.peaks?.original
                : activeTr.peaks?.length
                  ? activeTr.peaks
                  : unlocked
                    ? sample.peaks?.part2
                    : sample.peaks?.part1
            }
            cues={cues}
            autoPlay={unlocked}
            onDuration={(d) => setDuration(d)}
            onCue={(c, idx) => {
              setCue(c)
              if (idx >= 0) setCueIndex(idx)
            }}
            onEnded={() => {
              if (!unlocked) setCliff(true)
            }}
          />
        </div>

        {/* Heirloom Cream Letter Card */}
        <article className="relative mt-6 overflow-hidden rounded-[22px] bg-[#F6EFE2] p-5 text-[#241C16] shadow-2xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-2.5 rounded-[16px] border border-[#8E2F2A]/22"
          />
          <div className="relative px-2 py-1">
            <div className="mb-3 flex items-center justify-between border-b border-[#241C16]/12 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#8E2F2A] text-xs font-bold text-[#F6EFE2] shadow-sm">
                  अ
                </span>
                <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#8E2F2A]">
                  From {sample.teller_name}’s voice
                </span>
              </div>
              <span className="text-[11px] font-semibold text-[#241C16]/55">
                {unlocked ? 'Complete letter' : 'Half letter'}
              </span>
            </div>

            <div className="space-y-1.5 text-[18px] leading-[1.75]">
              {part1Sentences.map((sentence, idx) => {
                const isActive = !unlocked && idx === cueIndex
                return (
                  <p
                    key={idx}
                    className={`rounded-lg px-2 py-0.5 transition-colors duration-200 ${
                      isActive ? 'bg-[#F2A33A]/28 font-semibold text-[#1B1C3A]' : 'text-[#241C16]/90'
                    }`}
                  >
                    {sentence}
                  </p>
                )
              })}
            </div>

            {unlocked ? (
              <motion.div
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-4 space-y-1.5 border-t border-dashed border-[#5E8C6A]/50 pt-4 text-[18px] leading-[1.75]"
              >
                <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#5E8C6A]">
                  Unlocked ending (simulated)
                </p>
                {part2Sentences.map((sentence, idx) => {
                  const isActive = unlocked && idx === cueIndex
                  return (
                    <p
                      key={idx}
                      className={`rounded-lg px-2 py-0.5 transition-colors duration-200 ${
                        isActive ? 'bg-[#5E8C6A]/22 font-semibold text-[#1B1C3A]' : 'text-[#241C16]'
                      }`}
                    >
                      {sentence}
                    </p>
                  )
                })}
              </motion.div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-[#8E2F2A]/40 bg-[#8E2F2A]/[0.06] px-4 py-3 text-center">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#8E2F2A]">
                  Sealed · कहानी अभी बाकी है
                </p>
                <p className="mt-1 text-xs text-[#241C16]/70">
                  The rest of this letter opens after a 60-second call.
                </p>
              </div>
            )}
          </div>
        </article>

        {!unlocked && !cliff && (
          <TicketButton
            label={`Call ${sample.teller_name} (simulated unlock)`}
            className="mt-5"
            onClick={() => {
              setSimSeconds(0)
              setSimCalling(true)
            }}
          />
        )}

        {simCalling && (
          <div className="dark-card mt-4 text-center">
            <p className="text-xs uppercase tracking-widest text-[#F2A33A]">Simulated call demo</p>
            <p className="mt-2 font-semibold">Unlocking Part 2 without placing a real call: {simSeconds}s / 60s</p>
          </div>
        )}

        {unlocked && (
          <div className="dark-card mt-5 text-center">
            <p className="text-xs uppercase tracking-widest text-[#5E8C6A]">Simulated unlock complete</p>
            <p className="mt-2 text-sm text-[#F6EFE2]/80">
              Second half revealed above. No real phone call was placed.
            </p>
            <button type="button" className="btn secondary mt-3 w-full" onClick={replay}>
              Replay sample
            </button>
          </div>
        )}

        <Curtains visible={cliff && !unlocked} open={false} />
        {cliff && !unlocked && (
          <motion.div
            className="fixed inset-0 z-40 flex flex-col items-center justify-center px-6 text-center"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="text-xs uppercase tracking-[0.3em] text-[#F2A33A]">मध्यांतर · SAMPLE</p>
            <h2 className="display mt-2 text-3xl text-[#F6EFE2] md:text-4xl">कहानी अभी बाकी है</h2>
            <p className="mt-2 max-w-md text-sm text-[#F6EFE2]/80">{sample.follow_up}</p>
            <div className="mt-6 grid w-full max-w-sm gap-2">
              <TicketButton
                label="Simulate call & unlock Part 2"
                onClick={() => {
                  setCliff(false)
                  setSimSeconds(0)
                  setSimCalling(true)
                }}
              />
              <button type="button" className="btn secondary w-full" onClick={replay}>
                Replay first half
              </button>
              <button type="button" className="btn ghost w-full !text-[#F6EFE2]" onClick={() => setCliff(false)}>
                Save for tonight
              </button>
            </div>
          </motion.div>
        )}
      </main>
    </FilmFrame>
  )
}
