import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { TicketButton } from '../components/cinema/TicketButton'
import { AppShell } from '../components/layout/AppShell'
import { useSession } from '../store/session'

type SessionRow = {
  id: string
  device_label: string
  created_at: string
}

export function AccountScreen() {
  const session = useSession()
  const navigate = useNavigate()
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [pairCode, setPairCode] = useState<{ code: string; ttl_minutes: number } | null>(null)
  const [circle, setCircle] = useState<'family' | 'friends' | 'others'>('family')
  const [relationLabel, setRelationLabel] = useState('')
  const [invite, setInvite] = useState<{ invite_link: string; whatsapp_url: string } | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadSessions = useCallback(() => {
    if (!session.token) {
      navigate('/')
      return
    }
    api<{ current_session_id: string | null; sessions: SessionRow[] }>('/auth/sessions', {
      token: session.token,
    })
      .then((res) => {
        setSessions(res.sessions)
        setCurrentId(res.current_session_id)
      })
      .catch(() => undefined)
  }, [session.token, navigate])

  useEffect(() => {
    loadSessions()
  }, [loadSessions])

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
    loadSessions()
  }

  const signOut = () => {
    session.clear()
    navigate('/')
  }

  return (
    <AppShell>
      <div className="mx-auto grid max-w-3xl gap-6">
        <header>
          <p className="text-xs font-bold uppercase tracking-[0.26em] text-[#F2A33A]">{session.familyName}</p>
          <h1 className="display mt-1 text-3xl md:text-4xl">{session.memberName}</h1>
          <p className="muted mt-1 text-sm">Invites, second-device access, and privacy controls.</p>
        </header>

        {note && <p className="rounded-xl bg-[#5E8C6A]/25 px-3 py-2 text-sm text-[#F6EFE2]">{note}</p>}
        {error && <p className="rounded-xl bg-[#8E2F2A]/30 px-3 py-2 text-sm text-[#F6EFE2]">{error}</p>}

        {/* Invite someone dear */}
        <section className="dark-card">
          <h2 className="display text-2xl">Invite someone to your Aangan</h2>
          <p className="muted mt-1 text-sm">They get their own door, identity, and circle permissions.</p>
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
            className="field mt-3"
            placeholder="Relation label (optional, e.g. Nani, College friend)"
            value={relationLabel}
            onChange={(e) => setRelationLabel(e.target.value)}
          />
          <TicketButton label="Create invite link" className="mt-4" onClick={() => void makeInvite()} />

          {invite && (
            <div className="mt-4 rounded-xl bg-[#0E0F22]/80 p-3 text-sm">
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

        {/* Second device pairing */}
        <section className="dark-card">
          <h2 className="display text-2xl">Open on a second device</h2>
          <p className="muted mt-1 text-sm">
            Generate a one-time 6-digit code valid for 15 minutes to sign in on your laptop or another phone.
          </p>
          <button type="button" className="btn secondary mt-4" onClick={() => void makePairCode()}>
            Generate pairing code
          </button>
          {pairCode && (
            <div className="mt-4 rounded-xl border border-[#F2A33A]/40 bg-[#0E0F22] p-4 text-center">
              <p className="display text-4xl tracking-[0.28em] text-[#F2A33A]">{pairCode.code}</p>
              <p className="muted mt-1 text-xs">Expires in {pairCode.ttl_minutes} minutes · One-time use</p>
            </div>
          )}
        </section>

        {/* Active devices */}
        <section className="dark-card">
          <h2 className="display text-2xl">Signed-in devices</h2>
          <ul className="mt-3 grid gap-2">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-xl bg-[#0E0F22]/70 px-3 py-2.5 text-sm">
                <div>
                  <p className="font-semibold">
                    {s.device_label} {s.id === currentId && <span className="text-xs text-[#F2A33A]">(this device)</span>}
                  </p>
                  <p className="muted text-xs">{new Date(s.created_at).toLocaleString()}</p>
                </div>
                {s.id !== currentId && (
                  <button
                    type="button"
                    className="btn ghost !min-h-8 !px-3 !text-xs !text-[#F6EFE2]"
                    onClick={() => void revoke(s.id)}
                  >
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="btn danger mt-5 w-full" onClick={signOut}>
            Sign out of this device
          </button>
        </section>
      </div>
    </AppShell>
  )
}
