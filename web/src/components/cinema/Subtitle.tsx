export type SubtitleCue = {
  text: string
  start: number
  end: number
}

export function Subtitle({ cue }: { cue: SubtitleCue | null }) {
  if (!cue?.text) return null
  return (
    <div className="pointer-events-none mx-auto max-w-[92%] rounded-xl bg-[#0E0F22]/82 px-4 py-2 text-center backdrop-blur-sm">
      <p className="line-clamp-2 text-[17px] leading-snug text-[#F6EFE2]">{cue.text}</p>
    </div>
  )
}
