import { Link } from 'react-router-dom'

type Props = {
  to: string
  photo?: string | null
  title: string
  status: string
}

const RIBBON: Record<string, { label: string; color: string }> = {
  ASKED: { label: 'Waiting for answer', color: '#1B1C3A' },
  RECORDED: { label: 'Editing', color: '#1B1C3A' },
  PROCESSING: { label: 'Editing', color: '#1B1C3A' },
  ADHOORI: { label: 'Interval', color: '#8E2F2A' },
  CALLING: { label: 'Calling now', color: '#5E8C6A' },
  COMPLETE: { label: 'Complete', color: '#5E8C6A' },
  FAILED: { label: 'Needs retry', color: '#8E2F2A' },
}

export function PosterCard({ to, photo, title, status }: Props) {
  const ribbon = RIBBON[status] || { label: 'Film', color: '#1B1C3A' }
  const unfinished = status !== 'COMPLETE'

  return (
    <Link
      to={to}
      className="group relative block aspect-[2/3] overflow-hidden rounded-2xl border border-[#F6EFE2]/20 bg-[#1B1C3A] shadow-xl"
    >
      {photo ? (
        <img
          src={photo}
          alt={title}
          className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${
            unfinished ? 'sepia' : ''
          }`}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-[#1B1C3A] to-[#0E0F22] p-3 text-center">
          <span className="display text-lg text-[#F6EFE2]/70">{title}</span>
        </div>
      )}
      <div
        className="absolute inset-x-0 bottom-0 p-3 pt-10"
        style={{ background: 'linear-gradient(180deg, transparent 0%, rgba(14,15,34,0.92) 70%)' }}
      >
        <p className="line-clamp-2 text-sm font-semibold leading-tight text-[#F6EFE2]">{title}</p>
      </div>
      <span
        className="absolute left-2 top-2 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#F6EFE2] shadow"
        style={{ backgroundColor: ribbon.color }}
      >
        {ribbon.label}
      </span>
    </Link>
  )
}
