type Props = {
  progress: number
}

export function Waveform({ progress }: Props) {
  const bars = Array.from({ length: 36 }, (_, i) => 20 + ((i * 17) % 48))
  return (
    <div className="flex h-16 items-end gap-1">
      {bars.map((height, index) => {
        const active = index / bars.length <= progress
        return (
          <span
            key={index}
            className="flex-1 rounded-full"
            style={{
              height: `${height}%`,
              background: active ? '#F2A33A' : 'rgba(246,239,226,0.28)',
            }}
          />
        )
      })}
    </div>
  )
}
