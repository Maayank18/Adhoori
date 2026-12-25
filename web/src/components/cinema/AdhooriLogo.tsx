type Props = {
  size?: 'sm' | 'md' | 'lg'
  showTagline?: boolean
  className?: string
}

export function AdhooriLogo({ size = 'md', showTagline = false, className = '' }: Props) {
  const markSize = size === 'sm' ? 30 : size === 'lg' ? 52 : 38
  const wordClass = size === 'sm' ? 'text-[22px]' : size === 'lg' ? 'text-[42px]' : 'text-[26px]'

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={markSize}
        height={markSize}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-[0_4px_12px_rgba(242,163,58,0.28)]"
      >
        <defs>
          <linearGradient id="adhoori-arc" x1="12" y1="8" x2="36" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8C268" />
            <stop offset="55%" stopColor="#F2A33A" />
            <stop offset="100%" stopColor="#D47B24" />
          </linearGradient>
        </defs>

        {/* Deep midnight medallion base */}
        <circle cx="32" cy="32" r="29" fill="#0E0F22" />

        {/* Left solid half-circle (Part 1: told story) */}
        <path
          d="M 32 6 A 26 26 0 0 0 32 58"
          stroke="url(#adhoori-arc)"
          strokeWidth="4.2"
          strokeLinecap="round"
        />

        {/* Right dashed half-circle (Part 2: unfinished, awaiting the call) */}
        <path
          d="M 32 6 A 26 26 0 0 1 32 58"
          stroke="#F6EFE2"
          strokeOpacity="0.48"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeDasharray="4.5 6"
        />

        {/* Inner burgundy wax-seal core */}
        <circle cx="32" cy="32" r="18" fill="#8E2F2A" stroke="#F2A33A" strokeOpacity="0.45" strokeWidth="1.2" />

        {/* Refined Devanagari 'अ' monogram */}
        <text
          x="32"
          y="39"
          textAnchor="middle"
          fill="#F6EFE2"
          fontSize="24"
          fontWeight="600"
          fontFamily="Rozha One, Noto Serif Devanagari, Georgia, serif"
        >
          अ
        </text>

        {/* Tiny marigold spark where the two halves meet */}
        <circle cx="32" cy="6" r="3" fill="#F8C268" />
      </svg>

      <div className="flex flex-col leading-none">
        <div className="flex items-baseline gap-2">
          <span className={`display ${wordClass} tracking-[0.015em] text-[#F6EFE2]`}>Adhoori</span>
          <span className="text-[12px] font-semibold tracking-[0.08em] text-[#F2A33A]">अधूरी</span>
        </div>
        {showTagline && (
          <span className="mt-1 text-[10px] uppercase tracking-[0.26em] text-[#F6EFE2]/60">
            Half a story · One call
          </span>
        )}
      </div>
    </div>
  )
}
