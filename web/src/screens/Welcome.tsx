import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { LANGUAGES } from '../app/i18n'
import { useSession } from '../store/session'

type Me = {
  family: { id: string; name: string }
  photos: { id: string }[]
  stories: { id: string; status: string; title: string | null; question: string }[]
}

export function Welcome() {
  const navigate = useNavigate()
  const session = useSession()
  const [familyName, setFamilyName] = useState('')
  const [memberName, setMemberName] = useState('')
  const [language, setLanguage] = useState('hi-IN')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [me, setMe] = useState<Me | null>(null)

  useEffect(() => {
    session.hydrate()
  }, [])

  useEffect(() => {
    if (!session.token) return
    api<Me>('/me', { token: session.token })
      .then(setMe)
      .catch(() => session.clear())
  }, [session.token])

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const created = await api<{
        access_token: string
        family: { name: string }
        member: { id: string; name: string; language: string }
      }>('/families', {
        body: { family_name: familyName, member_name: memberName, language },
      })
      session.setSession({
        token: created.access_token,
        familyName: created.family.name,
        memberId: created.member.id,
        memberName: created.member.name,
        language: created.member.language,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the family.')
    } finally {
      setBusy(false)
    }
  }

  const upload = async (file: File) => {
    if (!session.token) return
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      const photo = await api<{ id: string }>('/photos', { token: session.token, form })
      navigate(`/photo/${photo.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload that photo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen">
      <p className="muted tracking-[0.3em] uppercase text-sm">Call family more</p>
      <h1 className="mt-2 text-5xl">Adhoori</h1>
      <p className="mt-3 max-w-md text-lg text-[#F6EFE2]/80">
        A family photo tells half a story. The ending waits on a phone call.
      </p>

      {!session.token ? (
        <section className="card mt-8">
          <h2 className="text-2xl">Start with your family</h2>
          <div className="mt-4 grid gap-3">
            <input className="field" placeholder="Family name" value={familyName} onChange={(e) => setFamilyName(e.target.value)} />
            <input className="field" placeholder="Your name" value={memberName} onChange={(e) => setMemberName(e.target.value)} />
            <select className="field" value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
            {error && <p className="text-[#C8644A]">{error}</p>}
            <button className="btn" disabled={busy || !familyName || !memberName} onClick={() => void create()}>
              {busy ? 'Creating…' : 'Enter the courtyard'}
            </button>
          </div>
        </section>
      ) : (
        <section className="mt-8 grid gap-4">
          <div className="card">
            <p className="text-sm uppercase tracking-widest text-[#C8644A]">{session.familyName}</p>
            <h2 className="text-2xl">Namaste, {session.memberName}</h2>
            <label className="btn mt-4 inline-flex items-center justify-center">
              {busy ? 'Uploading…' : 'Upload a family photo'}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void upload(file)
                }}
              />
            </label>
            {error && <p className="mt-3 text-[#C8644A]">{error}</p>}
          </div>
          <Link to="/sample" className="card block">
            <p className="text-sm uppercase tracking-widest text-[#C8644A]">For a first listen</p>
            <h2 className="text-2xl">Hear a sample story</h2>
            <p className="mt-2">Reach the cliffhanger in under 30 seconds.</p>
          </Link>
          <Link to="/aangan" className="btn secondary text-center">
            Open the aangan
          </Link>
          {me?.stories?.length ? (
            <div className="card">
              <h3 className="text-xl">Recent stories</h3>
              <ul className="mt-3 grid gap-2">
                {me.stories.map((story) => (
                  <li key={story.id}>
                    <Link to={`/story/${story.id}`} className="block rounded-2xl bg-white px-3 py-3">
                      <strong>{story.title || story.question}</strong>
                      <span className="ml-2 text-sm text-[#C8644A]">{story.status}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="muted">No stories yet. Upload a photo and tag someone you want to ask.</p>
          )}
        </section>
      )}
    </main>
  )
}
