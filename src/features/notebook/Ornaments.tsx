/** Printer's ornaments of the planner's pages, drawn in the current text colour. */

/** Laurel wreath, as printed above a title. */
export function Laurel({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 36" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
        <path d="M32 33C20 31 12 22 11 8M32 33c12-2 20-11 21-25" />
      </g>
      <g fill="currentColor">
        {[0, 1, 2, 3, 4].map((i) => {
          const t = 0.18 + i * 0.17;
          const x = 11 + (32 - 11) * t * t;
          const y = 8 + 25 * t;
          const r = -60 + i * 14;
          return (
            <g key={i}>
              <ellipse cx={x - 3} cy={y} rx="4.2" ry="1.7" transform={`rotate(${r} ${x - 3} ${y})`} />
              <ellipse cx={x + 2.5} cy={y - 2.5} rx="4" ry="1.6" transform={`rotate(${r + 70} ${x + 2.5} ${y - 2.5})`} />
              <ellipse cx={64 - x + 3} cy={y} rx="4.2" ry="1.7" transform={`rotate(${-r} ${64 - x + 3} ${y})`} />
              <ellipse cx={64 - x - 2.5} cy={y - 2.5} rx="4" ry="1.6" transform={`rotate(${-r - 70} ${64 - x - 2.5} ${y - 2.5})`} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** A printer's rule with a small flourish in the middle. */
export function Flourish({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 160 12" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round">
        <path d="M4 6h56M100 6h56" />
        <path d="M80 6c-4-5-10-5-12 0 2 4 6 3 7 0M80 6c4-5 10-5 12 0-2 4-6 3-7 0M80 6c-3 3-8 3-14 0M80 6c3 3 8 3 14 0" />
      </g>
      <circle cx="80" cy="6" r="1.4" fill="currentColor" />
      <circle cx="62" cy="6" r="0.9" fill="currentColor" />
      <circle cx="98" cy="6" r="0.9" fill="currentColor" />
    </svg>
  );
}
