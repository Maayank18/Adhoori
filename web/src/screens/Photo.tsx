import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { LANGUAGES, languageDisplayName } from '../app/i18n'
import { AskSheet } from '../components/AskSheet'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { Sheet } from '../components/cinema/Sheet'
import { TicketButton } from '../components/cinema/TicketButton'
import { PhotoCanvas, type Tag } from '../components/PhotoCanvas'
import { useSession } from '../store/session'

type PhotoData = {
  id: string
  url: string
  tags: Tag[]
  stories: { id: string; teller_id: string; status: string; question: string; title: string | null }[]
}

const RELATIONS = ['grandmother', 'grandfather', 'mother', 'father', 'aunt', 'uncle', 'sibling', 'friend']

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
  const [selected, setSelected] = useState<Tag | null>(null)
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
      <FilmFrame>
        <main className="screen flex flex-col items-center justify-center gap-4 text-center">
          <p className={error ? 'text-[#F6EFE2]' : 'muted'}>{error || 'Opening the photograph…'}</p>
          {error && (
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={load}>
                Try again
              </button>
              <Link to="/" className="btn secondary">
                Back
              </Link>
            </div>
          )}
        </main>
      </FilmFrame>
    )
  }

  const unfinished = photo.stories.some((story) => story.status !== 'COMPLETE')
  const memberStories = selected ? photo.stories.filter((s) => s.teller_id === selected.member_id) : []

  return (
    <FilmFrame>
      <main className="screen pb-14">
        <Link to="/" className="muted text-sm">
          ← Back
        </Link>
        <h1 className="display mt-2 text-4xl">Tap a face</h1>
        <p className="muted mt-1 text-sm">Tag the person who holds the rest of the story.</p>

        <div className="mt-4">
          <PhotoCanvas
            src={photo.url}
            tags={photo.tags}
            sepia={unfinished}
            draftPin={draft}
            onTap={(x, y) => setDraft({ x, y })}
            onTag={setSelected}
          />
        </div>

        {error && <p className="mt-3 text-sm text-[#C8644A]">{error}</p>}

        {photo.stories.length > 0 && (
          <div className="dark-card mt-5">
            <h2 className="display text-xl">Films from this photo</h2>
            <ul className="mt-3 grid gap-2">
              {photo.stories.map((story) => (
                <li key={story.id}>
                  <Link
                    to={`/story/${story.id}`}
                    className="flex items-center justify-between rounded-xl bg-[#0E0F22]/70 px-3 py-2.5 text-sm text-[#F6EFE2]"
                  >
                    <span className="line-clamp-1">{story.title || story.question}</span>
                    <span className="ml-2 shrink-0 text-xs font-bold text-[#F2A33A]">
                      {story.status === 'ADHOORI' ? 'Interval' : story.status === 'COMPLETE' ? 'Complete' : 'Waiting'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Tag new person sheet */}
        <Sheet open={Boolean(draft)} onClose={() => setDraft(null)} title="Who is this?">
          <div className="grid gap-3">
            <input className="field" placeholder="Name (e.g. Nani)" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="flex flex-wrap gap-1.5">
              {RELATIONS.map((rel) => (
                <button
                  key={rel}
                  type="button"
                  onClick={() => setRelation(rel)}
                  className="rounded-full px-3 py-1.5 text-xs font-bold capitalize"
                  style={{
                    backgroundColor: relation === rel ? '#1B1C3A' : 'rgba(27,28,58,0.08)',
                    color: relation === rel ? '#F6EFE2' : '#241C16',
                  }}
                >
                  {rel}
                </button>
              ))}
            </div>
            <select className="field" value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((item) => (
                <option key={item.code} value={item.code}>
                  {languageDisplayName(item.code)}
                </option>
              ))}
            </select>
            <TicketButton label="Save tag" disabled={!name.trim()} onClick={() => void saveTag()} />
          </div>
        </Sheet>

        {/* Character card sheet when tapping an existing face */}
        <Sheet open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.name || ''}>
          {selected && (
            <div className="grid gap-3">
              <p className="text-sm capitalize text-[#241C16]/75">
                {selected.relation || 'Family'} · {LANGUAGES.find((l) => l.code === selected.language)?.label || selected.language}
              </p>
              <TicketButton
                label={`Ask ${selected.name} a question`}
                onClick={() => {
                  const tag = selected
                  setSelected(null)
                  setAsk(tag)
                }}
              />
              {memberStories.length > 0 && (
                <div className="mt-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#241C16]/60">Past stories</p>
                  <ul className="mt-2 grid gap-1.5">
                    {memberStories.map((s) => (
                      <li key={s.id}>
                        <Link to={`/story/${s.id}`} className="block rounded-xl bg-white px-3 py-2 text-sm text-[#241C16]">
                          {s.title || s.question}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Sheet>

        {ask && id && (
          <AskSheet
            photoId={id}
            tellerId={ask.member_id}
            tellerName={ask.name}
            onClose={() => setAsk(null)}
            onCreated={() => load()}
          />
        )}
      </main>
    </FilmFrame>
  )
}
