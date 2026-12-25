type Props = {
  image?: string | null
  name: string
  speaking?: boolean
  x?: number
  y?: number
}

export function Portrait({ image, name, speaking = false, x = 0.5, y = 0.4 }: Props) {
  const initial = (name || '?').trim().charAt(0).toUpperCase()
  return (
    <div className="text-center">
      <div
        className="mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 bg-[#1B1C3A] transition-transform duration-150"
        style={{
          borderColor: speaking ? '#F2A33A' : 'rgba(246, 239, 226, 0.35)',
          transform: speaking ? 'scale(1.08)' : 'scale(1)',
          boxShadow: speaking ? '0 0 24px rgba(242, 163, 58, 0.5)' : 'none',
        }}
      >
        {image ? (
          <img
            src={image}
            alt={name}
            className="h-full w-full object-cover"
            style={{ objectPosition: `${Math.round(x * 100)}% ${Math.round(y * 100)}%` }}
          />
        ) : (
          <span className="display text-3xl text-[#F2A33A]">{initial}</span>
        )}
      </div>
      <p className="mt-2 text-base font-semibold text-[#F6EFE2]">{name}</p>
    </div>
  )
}
