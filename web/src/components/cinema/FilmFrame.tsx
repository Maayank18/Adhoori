import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  letterbox?: boolean
  className?: string
}

export function FilmFrame({ children, letterbox = false, className = '' }: Props) {
  return (
    <div className={`theatre-shell relative overflow-x-hidden ${letterbox ? 'pt-6 pb-6' : ''} ${className}`}>
      {letterbox && <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-30 h-6 bg-black" />}
      {children}
      {letterbox && <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-6 bg-black" />}

      {/* Full-viewport soft Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40"
        style={{
          background: 'radial-gradient(ellipse at center, transparent 62%, rgba(14, 15, 34, 0.45) 100%)',
        }}
      />
      {/* Full-viewport subtle SVG Film Grain (4.5% opacity) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 h-full w-full opacity-[0.045]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <filter id="adhoori-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#adhoori-grain)" />
      </svg>
    </div>
  )
}
