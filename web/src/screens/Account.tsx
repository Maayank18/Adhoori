import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { languageDisplayName } from '../app/i18n'
import { triggerReplayTour } from '../components/cinema/GuidedTour'
import { LanguageSelect } from '../components/cinema/LanguageSelect'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'
import { useUniverseMode } from '../store/universeMode'

type SessionRow = {
  id: string
  device_label: string
  created_at: string
}

type JoinCodeInfo = {
  family_name: string
  code: string
  formatted_code: string
  whatsapp_url: string
}

export function AccountScreen() {
  const session = useSession()
  const isDemo = useUniverseMode((s) => s.mode === 'demo')
  const navigate = useNavigate()
  const [joinInfo, setJoinInfo] = useState<JoinCodeInfo | null>(null)
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [pairCode, setPairCode] = useState<{ code: string; ttl_minutes: number } | null>(null)
  const [circle, setCircle] = useState<'family' | 'friends' | 'others'>('family')
  const [relationLabel, setRelationLabel] = useState('')
  const [invite, setInvite] = useState<{ invite_link: string; whatsapp_url: string } | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rotating, setRotating] = useState(false)

  const loadData = useCallback(() => {
    if (isDemo) {
      setJoinInfo({
        family_name: 'Garg Parivaar (Demo)',
        code: 'GARG78',
        formatted_code: 'GAR-G78',
        whatsapp_url: 'https://wa.me/',
      })
      setSessions([
        { id: 'demo-device', device_label: 'Demo preview browser', created_at: new Date().toISOString() },
      ])
      setCurrentId('demo-device')
      return
    }
    if (!session.token) {
      navigate('/')
      return
    }
    api<JoinCodeInfo>('/families/join-code', { token: session.token })
      .then(setJoinInfo)
      .catch(() => undefined)
    api<{ current_session_id: string | null; sessions: SessionRow[] }>('/auth/sessions', {
      token: session.token,
    })
      .then((res) => {
        setSessions(res.sessions)
        setCurrentId(res.current_session_id)
      })
      .catch(() => undefined)
  }, [isDemo, session.token, navigate])

  useEffect(() => {
    loadData()
  }, [loadData])

  const rotateJoinCode = async () => {
    if (!session.token) return
    if (!window.confirm('Generate a new Aangan code? The old code will stop working immediately.')) return
    setRotating(true)
    setError(null)
    try {
      const res = await api<JoinCodeInfo>('/families/join-code/rotate', {
        token: session.token,
        method: 'POST',
      })
      setJoinInfo(res)
      setNote('New Aangan code generated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rotate code.')
    } finally {
      setRotating(false)
    }
  }

  const makePairCode = async () => {
    if (!session.token) return
    setError(null)
    try {
      const res = await api<{ code: string; ttl_minutes: number }>('/auth/pair-code', {
        token: session.token,
        method: 'POST',
      })
      setPairCode(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create a pairing code.')
    }
  }

  const makeInvite = async () => {
    if (!session.token) return
    setError(null)
    try {
      const res = await api<{ invite_link: string; whatsapp_url: string }>('/invites', {
        token: session.token,
        body: { circle, relation_label: relationLabel },
      })
      setInvite(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create invite link.')
    }
  }

  const revoke = async (id: string) => {
    if (!session.token) return
    await api(`/auth/sessions/${id}`, { token: session.token, method: 'DELETE' })
    loadData()
  }

  const signOut = () => {
    session.clear()
    navigate('/')
  }

  return (
    <AppShell>
      <div className="mx-auto grid max-w-3xl gap-6">
        <header>
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#F6B95E]">{session.familyName}</p>
          <h1 className="display mt-1 text-3xl text-[#F6EFE2] md:text-4xl">{session.memberName}</h1>
          <p className="mt-1 text-sm text-[#F6EFE2]/68">Aangan join code, personal invites, and linked devices.</p>
        </header>

        {note && <p className="rounded-2xl border border-[#6FA980]/40 bg-[#5E8C6A]/20 px-4 py-2.5 text-sm text-[#F6EFE2]">{note}</p>}
        {error && <p className="rounded-2xl border border-[#C84A3A]/45 bg-[#2A1720]/85 px-4 py-2.5 text-sm text-[#F6EFE2]">{error}</p>}

        {/* 0. Preferred Indian Language (Sarvam Translate & Bulbul) */}
        <section className="rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-6">
          <LanguageSelect
            id="account-lang"
            variant="full"
            label="Preferred Language"
            value={session.language || 'hi-IN'}
            onChange={(code) => {
              session.setLanguage(code)
              setNote(`Preferred language set to ${languageDisplayName(code)}. Powered by Sarvam Translate & Bulbul.`)
            }}
          />
          <p className="mt-2.5 text-xs leading-relaxed text-[#F6EFE2]/65">
            Used as your default translation and caption language across Aangan, Memory Universe, and Heirloom letters. Original voices are always one tap away.
          </p>
        </section>

        {/* 1. Primary: Unique Aangan Join Code */}
        <section data-tour="account-code" className="rounded-3xl border border-[#F2A33A]/35 bg-[radial-gradient(circle_at_50%_0%,rgba(242,163,58,0.16),rgba(22,23,48,0.95)_62%)] p-6 shadow-[0_18px_48px_rgba(0,0,0,0.35)]">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F6B95E]">Share with family &amp; friends</p>
          <h2 className="display mt-1 text-2xl text-[#F6EFE2]">Your Aangan Code</h2>
          <p className="mt-1 text-sm text-[#F6EFE2]/72">
            Anyone can tap <strong className="text-[#F6EFE2]">Join Aangan</strong> on the welcome page and enter this code to join with their own identity and glowing door.
          </p>

          <div className="mt-4 rounded-2xl border border-[#F2A33A]/40 bg-[#0E0F22]/90 px-4 py-5 text-center">
            <p className="display text-4xl tracking-[0.26em] text-[#F8C268] sm:text-5xl">
              {joinInfo?.formatted_code || '•••-•••'}
            </p>
          </div>

          {joinInfo && (
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center rounded-full bg-gradient-to-b from-[#F9BE62] to-[#E69329] px-5 text-xs font-bold text-[#0E0F22] shadow"
                onClick={() => {
                  void navigator.clipboard.writeText(joinInfo.formatted_code)
                  setNote(`Copied code ${joinInfo.formatted_code}.`)
                }}
              >
                Copy code
              </button>
              <a
                className="inline-flex h-10 items-center justify-center rounded-full bg-[#5E8C6A] px-5 text-xs font-bold text-[#F6EFE2]"
                href={joinInfo.whatsapp_url}
                target="_blank"
                rel="noreferrer"
              >
                Share on WhatsApp
              </a>
              <button
                type="button"
                disabled={rotating}
                className="inline-flex h-10 items-center justify-center rounded-full border border-[#F6EFE2]/22 bg-[#0E0F22]/70 px-4 text-xs font-semibold text-[#F6EFE2]/82 hover:border-[#F2A33A]"
                onClick={() => void rotateJoinCode()}
              >
                {rotating ? 'Rotating…' : 'New code'}
              </button>
            </div>
          )}
        </section>

        {/* 2. Personal invite link */}
        <section className="rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-6">
          <h2 className="display text-2xl text-[#F6EFE2]">Create a personal invite link</h2>
          <p className="mt-1 text-sm text-[#F6EFE2]/68">
            Send a direct one-tap link pre-set with a specific circle and relation label.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(['family', 'friends', 'others'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCircle(c)}
                className="rounded-full px-4 py-1.5 text-xs font-bold capitalize"
                style={{
                  backgroundColor: circle === c ? '#F2A33A' : 'rgba(246,239,226,0.1)',
                  color: circle === c ? '#0E0F22' : '#F6EFE2',
                }}
              >
                {c}
              </button>
            ))}
          </div>
          <input
            className="field-dark mt-3"
            placeholder="Relation label (optional, e.g. Nani, College friend)"
            value={relationLabel}
            onChange={(e) => setRelationLabel(e.target.value)}
          />
          <TicketButton label="Create invite link" className="mt-4" onClick={() => void makeInvite()} />

          {invite && (
            <div className="mt-4 rounded-2xl border border-[#F6EFE2]/10 bg-[#0E0F22]/80 p-3.5 text-sm">
              <p className="break-all text-xs text-[#F6EFE2]/80">{invite.invite_link}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a className="btn tulsi !min-h-10 !px-4 !text-xs inline-flex items-center" href={invite.whatsapp_url} target="_blank" rel="noreferrer">
                  Send on WhatsApp
                </a>
                <button
                  type="button"
                  className="btn secondary !min-h-10 !px-4 !text-xs"
                  onClick={() => {
                    void navigator.clipboard.writeText(invite.invite_link)
                    setNote('Invite link copied.')
                  }}
                >
                  Copy link
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 3. Second device pairing (YOUR OWN account only!) */}
        <section className="rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-6">
          <h2 className="display text-2xl text-[#F6EFE2]">Link your own second device</h2>
          <p className="mt-1 text-sm text-[#F6EFE2]/68">
            For <strong className="text-[#F6EFE2]">your account only</strong>. One-time 6-digit code valid for 15 minutes to open your profile on another phone or laptop.
          </p>
          <button type="button" className="btn secondary mt-4 !min-h-11 !text-sm" onClick={() => void makePairCode()}>
            Generate device pairing code
          </button>
          {pairCode && (
            <div className="mt-4 rounded-2xl border border-[#F2A33A]/40 bg-[#0E0F22] p-4 text-center">
              <p className="display text-4xl tracking-[0.28em] text-[#F6B95E]">{pairCode.code}</p>
              <p className="mt-1 text-xs text-[#F6EFE2]/55">Expires in {pairCode.ttl_minutes} minutes · One-time use</p>
            </div>
          )}
        </section>

        {/* 4. Active devices */}
        <section className="rounded-3xl border border-[#F6EFE2]/12 bg-[#161730]/88 p-6">
          <h2 className="display text-2xl text-[#F6EFE2]">Signed-in devices</h2>
          <ul className="mt-3 grid gap-2">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-2xl border border-[#F6EFE2]/8 bg-[#0E0F22]/75 px-3.5 py-2.5 text-sm">
                <div>
                  <p className="font-semibold text-[#F6EFE2]">
                    {s.device_label} {s.id === currentId && <span className="text-xs text-[#F6B95E]">(this device)</span>}
                  </p>
                  <p className="text-xs text-[#F6EFE2]/55">{new Date(s.created_at).toLocaleString()}</p>
                </div>
                {s.id !== currentId && (
                  <button
                    type="button"
                    className="rounded-full border border-[#F6EFE2]/18 px-3 py-1 text-xs font-semibold text-[#F6EFE2]/80 hover:border-[#C84A3A] hover:text-[#F09A88]"
                    onClick={() => void revoke(s.id)}
                  >
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              className="btn secondary flex-1 !min-h-12 !text-sm"
              onClick={() => triggerReplayTour()}
            >
              Replay guided tour
            </button>
            <button type="button" className="btn danger flex-1" onClick={signOut}>
              Sign out of this device
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  )
}
