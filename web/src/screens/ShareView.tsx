import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { AdhooriLogo } from '../components/cinema/AdhooriLogo'
import { FilmFrame } from '../components/cinema/FilmFrame'
import { ReelPlayer } from '../components/cinema/ReelPlayer'

type SharedMemory = {
  title: string
  author_name: string
  photo_url: string | null
  kind: string
  status: string
  is_locked: boolean
  audio_url: string | null
  peaks: number[]
  cloned: boolean
  expires_at: string
}

export function ShareViewScreen() {
  const { token } = useParams()
  const [data, setData] = useState<SharedMemory | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    api<SharedMemory>(`/share/${token}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'This share link is no longer active.'))
  }, [token])

  return (
    <FilmFrame>
      <main className="screen flex min-h-dvh flex-col justify-between py-6">
        <div className="flex items-center justify-between">
          <AdhooriLogo size="sm" />
          <span className="text-[10px] uppercase tracking-[0.22em] text-[#F2A33A]">Shared memory</span>
        </div>

        <div className="my-auto py-6">
          {!data && !error && <p className="muted text-center">Opening shared memory…</p>}
          {error && (
            <div className="dark-card text-center">
              <p className="text-[#F6EFE2]">{error}</p>
              <Link to="/" className="btn secondary mt-4 inline-flex">
                Explore Adhoori
              </Link>
            </div>
          )}

          {data && (
            <article className="grid gap-4">
              {data.photo_url && (
                <div className="overflow-hidden rounded-3xl border border-[#F2A33A]/35 bg-[#0E0F22] shadow-2xl">
                  <img
                    src={data.photo_url}
                    alt={data.title}
                    className={`max-h-80 w-full object-cover ${data.is_locked ? 'sepia' : ''}`}
                  />
                </div>
              )}
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#F2A33A]">
                  Shared by {data.author_name}
                </p>
                <h1 className="display mt-1 text-3xl text-[#F6EFE2]">{data.title}</h1>
                <span className="translated-label mt-2">
                  {data.cloned ? `Translated, in ${data.author_name}’s voice` : 'Original voice'}
                </span>
              </div>

              {data.audio_url && <ReelPlayer src={data.audio_url} peaks={data.peaks} />}

              {data.is_locked && (
                <div className="dark-card text-center">
                  <p className="text-xs uppercase tracking-[0.28em] text-[#F2A33A]">मध्यांतर · ADHOORI</p>
                  <p className="mt-1 text-sm text-[#F6EFE2]/80">
                    The ending of this story stays sealed until {data.author_name}’s call unlocks it.
                  </p>
                </div>
              )}
            </article>
          )}
        </div>

        <div className="border-t border-[#F6EFE2]/12 pt-4 text-center">
          <p className="muted text-xs">Shared privately via expiring link. Only this memory is visible.</p>
          <Link to="/" className="mt-2 inline-block text-xs font-semibold text-[#F2A33A] underline">
            Start your own Aangan on Adhoori
          </Link>
        </div>
      </main>
    </FilmFrame>
  )
}
