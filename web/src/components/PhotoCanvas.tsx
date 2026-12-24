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
  onTap: (x: number, y: number) => void
  onTag?: (tag: Tag) => void
}

export function PhotoCanvas({ src, tags, sepia, onTap, onTag }: Props) {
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
    <div className="relative mx-auto w-full overflow-hidden rounded-[28px] bg-black/30" onPointerDown={point}>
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
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#F6EFE2] bg-[#F2A33A] px-3 py-1 text-sm font-bold text-[#1B1C3A] shadow"
          style={{ left: `${tag.x * 100}%`, top: `${tag.y * 100}%` }}
          onPointerDown={(event) => {
            event.stopPropagation()
            onTag?.(tag)
          }}
        >
          {tag.name}
        </button>
      ))}
    </div>
  )
}
