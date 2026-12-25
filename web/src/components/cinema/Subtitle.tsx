export type SubtitleCue = {
  text: string
  start: number
  end: number
}

export function Subtitle({ cue }: { cue: SubtitleCue | null }) {
  if (!cue?.text) return null
  return (
    <div className="pointer-events-none mx-auto max-w-[92%] px-3 text-center">
      <p
        className="line-clamp-2 text-[17px] font-semibold leading-snug tracking-[0.01em] text-[#F6EFE2]"
        style={{
          textShadow: '0 2px 10px rgba(14, 15, 34, 0.95), 0 1px 3px rgba(0, 0, 0, 0.9)',
        }}
      >
        {cue.text}
      </p>
    </div>
  )
}
