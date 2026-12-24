import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { LANGUAGES } from '../app/i18n'
import { AskSheet } from '../components/AskSheet'
import { PhotoCanvas, type Tag } from '../components/PhotoCanvas'
import { useSession } from '../store/session'

type PhotoData = {
  id: string
  url: string
  tags: Tag[]
  stories: { id: string; status: string; question: string; title: string | null }[]
}

export function PhotoScreen() {
  const { id } = useParams()
  const token = useSession((s) => s.token)
  const navigate = useNavigate()
  const [photo, setPhoto] = useState<PhotoData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null)
  const [name, setName] = useState('')
  const [relation, setRelation] = useState('grandmother')
  const [language, setLanguage] = useState('ta-IN')
  const [ask, setAsk] = useState<Tag | null>(null)

  const load = () => {
    if (!id || !token) return
    api<PhotoData>(`/photos/${id}`, { token })
      .then(setPhoto)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not open this photo.'))
  }

  useEffect(() => {
    if (!token) navigate('/')
    load()
  }, [id, token])

  const saveTag = async () => {
    if (!id || !token || !draft) return
    try {
      await api(`/photos/${id}/tags`, {
        token,
        body: { ...draft, name, relation, language },
      })
      setDraft(null)
      setName('')
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not tag this person.')
    }
  }

  if (!photo) {
    return (
      <main className="screen">
        <p>{error || 'Opening the photograph…'}</p>
      </main>
    )
  }

  const unfinished = photo.stories.some((story) => story.status !== 'COMPLETE')

  return (
    <main className="screen">
      <Link to="/" className="muted">
        Back
      </Link>
      <h1 className="mt-2 text-4xl">Tap a face</h1>
      <p className="muted mt-2">Tag the person who holds the rest of the story.</p>
      <div className="mt-4">
        <PhotoCanvas src={photo.url} tags={photo.tags} sepia={unfinished} onTap={(x, y) => setDraft({ x, y })} onTag={setAsk} />
      </div>
      {error && <p className="mt-3 text-[#C8644A]">{error}</p>}
      {photo.stories.length > 0 && (
        <div className="card mt-4">
          <h2 className="text-xl">Stories from this photo</h2>
          <ul className="mt-3 grid gap-2">
            {photo.stories.map((story) => (
              <li key={story.id}>
                <Link to={`/story/${story.id}`}>
                  {story.title || story.question} · {story.status}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {draft && (
        <div className="fixed inset-0 z-20 flex items-end bg-black/50 p-3">
          <div className="card mx-auto w-full max-w-xl">
            <h2 className="text-2xl">Who is this?</h2>
            <div className="mt-3 grid gap-3">
              <input className="field" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
              <input className="field" placeholder="Relation" value={relation} onChange={(e) => setRelation(e.target.value)} />
              <select className="field" value={language} onChange={(e) => setLanguage(e.target.value)}>
                {LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
              <button className="btn" disabled={!name.trim()} onClick={() => void saveTag()}>
                Save tag
              </button>
              <button className="btn ghost" onClick={() => setDraft(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {ask && id && (
        <AskSheet
          photoId={id}
          tellerId={ask.member_id}
          tellerName={ask.name}
          onClose={() => setAsk(null)}
          onCreated={() => undefined}
        />
      )}
    </main>
  )
}
