import { LANGUAGES, languageDisplayName } from '../../app/i18n'

type Props = {
  value: string
  onChange: (code: string) => void
  variant?: 'nav' | 'pill' | 'full'
  disabled?: boolean
  busy?: boolean
  label?: string
  ariaLabel?: string
  title?: string
  /** If set, adds an "Original (<lang>)" entry with value `'original'`. */
  originalCode?: string
  /** Hide specific language codes (e.g., when already shown via Original). */
  excludeCode?: string
  /** Mark already-cached languages with a checkmark (zero repeat Sarvam API cost). */
  cachedCodes?: string[]
  placeholder?: string
  className?: string
  id?: string
}

function GlobeIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a14 14 0 0 1 0 18" />
      <path d="M12 3a14 14 0 0 0 0 18" />
    </svg>
  )
}

function ChevronIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

/**
 * Reusable 10-Indian-Language selector powered by Sarvam Translate & Bulbul.
 * Displays native script + English names for accessibility across every family generation.
 */
export function LanguageSelect({
  value,
  onChange,
  variant = 'pill',
  disabled = false,
  busy = false,
  label,
  ariaLabel = 'Choose Indian language (powered by Sarvam)',
  title = 'Switch Indian language · Powered by Sarvam Translate',
  originalCode,
  excludeCode,
  cachedCodes = [],
  placeholder,
  className = '',
  id,
}: Props) {
  const options = LANGUAGES.filter((l) => l.code !== excludeCode)
  const cachedSet = new Set(cachedCodes)

  if (variant === 'full') {
    return (
      <div className={`grid gap-1.5 ${className}`}>
        {label && (
          <label htmlFor={id} className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#F6B95E]">
            <span className="inline-flex items-center gap-1.5">
              <GlobeIcon className="h-3.5 w-3.5" />
              {label}
            </span>
            <span className="rounded-full border border-[#F2A33A]/35 bg-[#F2A33A]/10 px-2 py-0.5 text-[9px] font-bold tracking-[0.14em] text-[#F8C268]">
              Sarvam Translate
            </span>
          </label>
        )}
        <div className="relative">
          <select
            id={id}
            aria-label={ariaLabel}
            title={title}
            disabled={disabled || busy}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="field-dark w-full appearance-none !pr-10 text-sm font-semibold disabled:opacity-55"
          >
            {placeholder && (
              <option value="" className="bg-[#0E0F22] text-[#F6EFE2]">
                {busy ? 'Translating with Sarvam…' : placeholder}
              </option>
            )}
            {originalCode && (
              <option value="original" className="bg-[#0E0F22] text-[#F6EFE2]">
                Original · {languageDisplayName(originalCode)}
              </option>
            )}
            {options.map((l) => {
              const cached = cachedSet.has(l.code)
              return (
                <option key={l.code} value={l.code} className="bg-[#0E0F22] text-[#F6EFE2]">
                  {languageDisplayName(l.code)}{cached ? ' ✓' : ''}
                </option>
              )
            })}
          </select>
          <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[#F6B95E]">
            <ChevronIcon className="h-4 w-4" />
          </span>
        </div>
      </div>
    )
  }

  const isNav = variant === 'nav'

  return (
    <div
      title={title}
      className={`relative inline-flex items-center rounded-full border backdrop-blur-md transition-colors ${
        isNav
          ? 'h-9 border-[#F6EFE2]/16 bg-[#161730]/82 text-[#F6EFE2]/90 hover:border-[#F2A33A]/55'
          : 'h-8 border-[#F2A33A]/45 bg-[#0E0F22]/78 text-[#F6EFE2] hover:border-[#F2A33A]'
      } ${disabled || busy ? 'opacity-60' : ''} ${className}`}
    >
      <GlobeIcon
        className={`pointer-events-none absolute left-2.5 shrink-0 ${
          isNav ? 'h-3.5 w-3.5 text-[#F6B95E]' : 'h-3.5 w-3.5 text-[#F8C268]'
        }`}
      />
      <select
        id={id}
        aria-label={ariaLabel}
        disabled={disabled || busy}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-full cursor-pointer appearance-none bg-transparent pl-7 pr-6 font-semibold leading-none outline-none ${
          isNav
            ? 'max-w-[104px] text-[11px] lg:max-w-[132px] lg:text-xs'
            : 'max-w-[168px] text-[11px]'
        }`}
      >
        {placeholder && (
          <option value="" className="bg-[#0E0F22] text-[#F6EFE2]">
            {busy ? 'Translating…' : placeholder}
          </option>
        )}
        {originalCode && (
          <option value="original" className="bg-[#0E0F22] text-[#F6EFE2]">
            Original ({languageDisplayName(originalCode, true)})
          </option>
        )}
        {options.map((l) => {
          const cached = cachedSet.has(l.code)
          return (
            <option key={l.code} value={l.code} className="bg-[#0E0F22] text-[#F6EFE2]">
              {isNav ? `${l.label}` : languageDisplayName(l.code)}{cached ? ' ✓' : ''}
            </option>
          )
        })}
      </select>
      <span className="pointer-events-none absolute right-2 text-[#F6B95E]/85">
        <ChevronIcon />
      </span>
    </div>
  )
}
