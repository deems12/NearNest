/**
 * NearNest original geometric vector mark (compass-pin + concentric nest arc).
 * Refined for crisp rendering at 16px, 24px, 36px, 48px, and 128px.
 */
export default function Logo({ compact = false, light = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[#141416] shadow-sm dark:bg-white">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          {/* Outer nest arc */}
          <path
            d="M4.5 11.5C4.5 7.358 7.858 4 12 4C16.142 4 19.5 7.358 19.5 11.5C19.5 16.05 14.95 19.7 12.68 21.17C12.26 21.44 11.74 21.44 11.32 21.17C9.05 19.7 4.5 16.05 4.5 11.5Z"
            className="fill-[#2563EB]"
          />
          {/* Inner nest ring */}
          <circle cx="12" cy="11.2" r="4.2" className="fill-white dark:fill-[#141416]" />
          {/* Live core beacon */}
          <circle cx="12" cy="11.2" r="2" fill="#14B8A6" />
        </svg>
      </div>
      <div className="leading-none">
        <div
          className={`font-display text-[17px] font-extrabold tracking-[-0.03em] ${
            light ? 'text-white' : 'text-[#141416] dark:text-[#F4F4F5]'
          }`}
        >
          Near<span className="text-[#2563EB] dark:text-[#3B82F6]">Nest</span>
        </div>
        {!compact && (
          <div
            className={`mt-0.5 text-[10px] font-medium tracking-[0.02em] ${
              light ? 'text-white/70' : 'text-[#5C5C58] dark:text-[#9095A2]'
            }`}
          >
            Discover Everything Around You.
          </div>
        )}
      </div>
    </div>
  );
}
