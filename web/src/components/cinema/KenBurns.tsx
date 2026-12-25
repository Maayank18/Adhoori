import { useReducedMotion } from 'motion/react'

type Props = {
  src: string
  alt?: string
  originX?: number
  originY?: number
  playing?: boolean
  sepia?: boolean
  revealColor?: boolean
  className?: string
}

export function KenBurns({
  src,
  alt = '',
  originX = 0.5,
  originY = 0.4,
  playing = true,
  sepia = false,
  revealColor = false,
  className = '',
}: Props) {
  const reduce = useReducedMotion()
  const origin = `${Math.round(originX * 100)}% ${Math.round(originY * 100)}%`

  return (
    <div className={`relative overflow-hidden rounded-[22px] bg-[#0E0F22] ${className}`}>
      <img
        src={src}
        alt={alt}
        className={`block h-full w-full object-cover ${sepia && !revealColor ? 'sepia' : ''} ${
          playing && !reduce ? 'ken-burns' : ''
        }`}
        style={{
          transformOrigin: origin,
          objectPosition: origin,
        }}
      />
      {revealColor && (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{
            objectPosition: origin,
            transition: reduce ? 'opacity 200ms ease-out' : 'clip-path 1500ms ease-in-out',
            clipPath: `circle(150% at ${origin})`,
          }}
        />
      )}
    </div>
  )
}
