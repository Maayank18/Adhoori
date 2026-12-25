import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  letterbox?: boolean
  className?: string
}

export function FilmFrame({ children, letterbox = false, className = '' }: Props) {
  return (
    <div className={`theatre-shell relative overflow-x-hidden ${letterbox ? 'pt-6 pb-6' : ''} ${className}`}>
      {letterbox && <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto h-6 max-w-[480px] bg-black" />}
      {children}
      {letterbox && <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto h-6 max-w-[480px] bg-black" />}

      {/* Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 mx-auto max-w-[480px]"
        style={{
          background: 'radial-gradient(ellipse at center, transparent 58%, rgba(14, 15, 34, 0.55) 100%)',
        }}
      />
      {/* SVG Film Grain (6% opacity) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 mx-auto h-full w-full max-w-[480px] opacity-[0.06]"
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
