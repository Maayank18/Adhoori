import { useRef, type PointerEvent } from 'react'

export type Tag = {
  id: string
  x: number
  y: number
  member_id: string
  name: string
  relation: string
  language: string
}

type Props = {
  src: string
  tags: Tag[]
  sepia?: boolean
  draftPin?: { x: number; y: number } | null
  onTap: (x: number, y: number) => void
  onTag?: (tag: Tag) => void
}

export function PhotoCanvas({ src, tags, sepia, draftPin, onTap, onTag }: Props) {
  const imgRef = useRef<HTMLImageElement>(null)

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const image = imgRef.current
    if (!image) return
    const rect = image.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    if (x < 0 || x > 1 || y < 0 || y > 1) return
    onTap(Number(x.toFixed(4)), Number(y.toFixed(4)))
  }

  return (
    <div className="relative mx-auto w-full overflow-hidden rounded-[24px] border border-[#F6EFE2]/20 bg-[#0E0F22]" onPointerDown={point}>
      <img
        ref={imgRef}
        src={src}
        alt="Family photograph"
        className={`block h-auto w-full select-none ${sepia ? 'sepia' : ''}`}
        draggable={false}
      />
      {tags.map((tag) => (
        <button
          key={tag.id}
          type="button"
          className="absolute -translate-x-1/2 -translate-y-1/2 border-0 bg-transparent p-0"
          style={{ left: `${tag.x * 100}%`, top: `${tag.y * 100}%` }}
          onPointerDown={(event) => {
            event.stopPropagation()
            onTag?.(tag)
          }}
        >
          <span
            className="block h-14 w-14 rounded-full border-2 border-[#F2A33A]"
            style={{ boxShadow: '0 0 18px rgba(242, 163, 58, 0.7)' }}
          />
          <span className="absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#0E0F22]/88 px-2.5 py-0.5 text-xs font-bold text-[#F6EFE2] shadow">
            {tag.name}
          </span>
        </button>
      ))}
      {draftPin && (
        <span
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-10 w-10 rounded-full border-2 border-dashed border-[#F6EFE2] bg-[#F2A33A]/35"
          style={{ left: `${draftPin.x * 100}%`, top: `${draftPin.y * 100}%` }}
        />
      )}
    </div>
  )
}
