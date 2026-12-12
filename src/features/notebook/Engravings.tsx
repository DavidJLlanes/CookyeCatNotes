/**
 * Small engravings for the planner's empty pages, in the same hand as the
 * cover's basket: line art in the ink colour, hatching for shade. Original drawings.
 */

/** A quill resting in an inkwell. */
export function Inkwell({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 96 80" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <g strokeWidth="0.6" opacity="0.5">
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${18 + i * 7} 76l6-4`} />
        ))}
      </g>
      {/* Inkwell: rim, shoulder, body, and its shade. */}
      <g strokeWidth="1.1">
        <ellipse cx="40" cy="44" rx="9" ry="2.6" />
        <path d="M31 44v4c-8 2-12 6-12 10v8c0 4 9 7 21 7s21-3 21-7v-8c0-4-4-8-12-10v-4" />
        <path d="M19 58c0 4 9 7 21 7s21-3 21-7" strokeWidth="0.8" />
      </g>
      <g strokeWidth="0.6" opacity="0.6">
        {Array.from({ length: 6 }, (_, i) => (
          <path key={i} d={`M${48 + i * 2.2} ${52 + i}v${12 - i}`} />
        ))}
      </g>
      {/* The quill, leaning out of the ink. */}
      <g strokeWidth="1.1">
        <path d="M40 46L78 6" />
        <path d="M78 6c-6 2-22 12-30 26 6-2 18-10 30-26Z" />
        <path d="M78 6c-2 6-10 20-24 30" />
      </g>
      <g strokeWidth="0.6" opacity="0.7">
        {Array.from({ length: 7 }, (_, i) => {
          const t = 0.18 + i * 0.1;
          const x = 78 - 30 * t;
          const y = 6 + 30 * t;
          return <path key={i} d={`M${x.toFixed(1)} ${y.toFixed(1)}l-5 ${3 + i * 0.4}`} />;
        })}
      </g>
    </svg>
  );
}

/** An empty wicker basket, for a list with nothing on it. */
export function SmallBasket({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 96 80" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <g strokeWidth="0.6" opacity="0.5">
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${16 + i * 8} 76l6-4`} />
        ))}
      </g>
      <g strokeWidth="1.1">
        <path d="M26 40C28 10 68 10 70 40" />
        <path d="M31 40C33 17 63 17 65 40" />
        <path d="M14 40Q48 34 82 40L81 45Q48 39 15 45Z" />
        <path d="M17 45L25 70Q26 73 30 73H66Q70 73 71 70L79 45" />
      </g>
      <g strokeWidth="0.7">
        {Array.from({ length: 9 }, (_, i) => {
          const t = i / 8;
          return <path key={i} d={`M${20 + t * 56} 45L${27 + t * 42} 72`} />;
        })}
        {[52, 59, 66].map((y, i) => (
          <path key={y} d={`M${19 + i * 2} ${y}Q48 ${y + 3} ${77 - i * 2} ${y}`} strokeWidth="1.8" strokeDasharray="4 3" strokeDashoffset={i % 2 ? 3 : 0} opacity="0.75" />
        ))}
      </g>
    </svg>
  );
}
