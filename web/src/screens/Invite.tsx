import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { LANGUAGES, languageDisplayName } from '../app/i18n'
import { AdhooriLogo } from '../components/cinema/AdhooriLogo'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { TicketButton } from '../components/cinema/TicketButton'
import { useSession } from '../store/session'

type InvitePreview = {
  family_name: string
  inviter_name: string
  circle: string
  relation_label: string
  target_name: string | null
  target_language: string
}

export function InviteScreen() {
  const { token } = useParams()
  const navigate = useNavigate()
  const setSession = useSession((s) => s.setSession)
  const [preview, setPreview] = useState<InvitePreview | null>(null)
  const [name, setName] = useState('')
  const [language, setLanguage] = useState('hi-IN')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    api<InvitePreview>(`/invites/${token}`)
      .then((res) => {
        setPreview(res)
        if (res.target_name) setName(res.target_name)
        if (res.target_language) setLanguage(res.target_language)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'This invite link is not valid.'))
  }, [token])

  const accept = async () => {
    if (!token || !name.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await api<{
        access_token: string
        family: { name: string }
        member: { id: string; name: string; language: string }
      }>(`/invites/${token}/accept`, {
        body: { name: name.trim(), language, device_label: 'Web browser' },
      })
      setSession({
        token: res.access_token,
        familyName: res.family.name,
        memberId: res.member.id,
        memberName: res.member.name,
        language: res.member.language,
      })
      navigate('/home')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join right now.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <FilmFrame>
      <main className="screen flex min-h-dvh flex-col justify-between py-8">
        <AdhooriLogo size="md" showTagline />
        <div className="my-auto">
          {!preview && !error && <p className="muted text-center">Opening your invitation…</p>}
          {error && (
            <div className="dark-card text-center">
              <p className="text-[#F6EFE2]">{error}</p>
              <Link to="/" className="btn secondary mt-4 inline-flex">
                Go to Adhoori
              </Link>
            </div>
          )}
          {preview && (
            <form
              className="card"
              onSubmit={(e) => {
                e.preventDefault()
                void accept()
              }}
            >
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#8E2F2A]">
                You’re invited · {preview.circle}
              </p>
              <h1 className="display mt-2 text-3xl text-[#241C16]">
                {preview.inviter_name} invited you to {preview.family_name}
              </h1>
              <p className="mt-2 text-sm text-[#241C16]/75">
                Get your own door in the Aangan to hear photos that speak, reply, and call.
              </p>
              <div className="mt-4 grid gap-3">
                <input
                  className="field"
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <select className="field" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {languageDisplayName(l.code)}
                    </option>
                  ))}
                </select>
                <TicketButton type="submit" busy={busy} disabled={!name.trim()} label="Step into the Aangan" />
              </div>
            </form>
          )}
        </div>
        <p className="muted text-center text-xs">Private by default. Only your circle sees what you share.</p>
      </main>
    </FilmFrame>
  )
}
