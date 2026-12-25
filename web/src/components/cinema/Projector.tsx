export function Projector({ active = true }: { active?: boolean }) {
  if (!active) return null
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute -top-10 left-1/2 h-[380px] w-[520px] -translate-x-1/2"
        style={{
          background:
            'conic-gradient(from 180deg at 50% 0%, transparent 0deg, rgba(242,163,58,0.18) 18deg, rgba(246,239,226,0.12) 28deg, transparent 48deg)',
          filter: 'blur(8px)',
        }}
      />
      {[
        { left: '34%', top: '18%', delay: '0s' },
        { left: '52%', top: '12%', delay: '1.3s' },
        { left: '61%', top: '26%', delay: '2.4s' },
        { left: '42%', top: '34%', delay: '3.2s' },
        { left: '56%', top: '42%', delay: '4.1s' },
      ].map((dot, idx) => (
        <span
          key={idx}
          className="dust-dot absolute h-1.5 w-1.5 rounded-full bg-[#F6EFE2]/60"
          style={{ left: dot.left, top: dot.top, animationDelay: dot.delay }}
        />
      ))}
    </div>
  )
}
