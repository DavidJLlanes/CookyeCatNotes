/**
 * Engraving-style illustration for the cover page: a wicker basket with bread,
 * grapes, cheese and an apple, a carafe of oil and a sprig of olives beside
 * it. Line art in the ink colour, hatching for shade. Original drawing.
 */
export function Basket({ className }: { className?: string }) {
  const ribs = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    return { top: 74 + t * 172, bottom: 94 + t * 132 };
  });
  return (
    <svg className={className} viewBox="0 0 320 230" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      {/* Ground shadow, hatched. */}
      <g strokeWidth="0.7" opacity="0.5">
        {Array.from({ length: 16 }, (_, i) => (
          <path key={i} d={`M${86 + i * 12} 214 l10 -8`} />
        ))}
      </g>

      {/* Leaves behind the basket. */}
      <g strokeWidth="1">
        <path d="M70 108c-14-10-22-26-20-40 14 6 22 22 20 40Z" />
        <path d="M70 108c-6-12-11-24-16-34" strokeWidth="0.7" />
        <path d="M84 96c-4-16 2-30 14-38 4 14-2 30-14 38Z" />
        <path d="M84 96c2-12 6-24 12-32" strokeWidth="0.7" />
      </g>

      {/* Handle with its wrapping. */}
      <g strokeWidth="1.2">
        <path d="M98 122C102 34 222 34 226 122" />
        <path d="M110 122C113 48 211 48 214 122" />
        {Array.from({ length: 11 }, (_, i) => {
          const a = Math.PI * (0.12 + (i * 0.76) / 10);
          const cx = 162;
          const x1 = cx - Math.cos(a) * 64;
          const y1 = 122 - Math.sin(a) * 86;
          const x2 = cx - Math.cos(a) * 52;
          const y2 = 122 - Math.sin(a) * 72;
          return <path key={i} d={`M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`} strokeWidth="0.8" />;
        })}
      </g>

      {/* Baguette leaning out on the right, with its scoring. */}
      <g strokeWidth="1.1">
        <path d="M196 120c4-30 40-62 64-60 12 2 8 18-6 30-16 14-36 26-50 34" />
        <path d="M222 92c6-2 10 2 10 6M236 80c6-2 10 2 10 6M248 70c5-1 8 2 8 5" strokeWidth="0.9" />
        <path d="M210 112c10-8 24-20 38-30" strokeWidth="0.6" opacity="0.6" />
      </g>

      {/* Cheese wedge with holes. */}
      <g strokeWidth="1">
        <path d="M134 120l40-26 14 18z" />
        <path d="M134 120l2 -8 38 -26" strokeWidth="0.7" />
        <circle cx="160" cy="111" r="2.6" strokeWidth="0.8" />
        <circle cx="172" cy="106" r="1.8" strokeWidth="0.8" />
        <circle cx="150" cy="116" r="1.4" strokeWidth="0.8" />
      </g>

      {/* Apple with stem and leaf. */}
      <g strokeWidth="1.1">
        <path d="M188 108c-6-10 2-20 10-16 4-4 14-2 14 8 0 10-8 14-12 12-4 2-10 0-12-4Z" />
        <path d="M199 92c0-4 2-7 4-9" />
        <path d="M203 86c4-4 10-4 12-2-3 4-8 5-12 2Z" strokeWidth="0.8" />
        <path d="M206 98c2 2 3 5 2 8" strokeWidth="0.6" opacity="0.6" />
      </g>

      {/* Grapes spilling over the rim on the left. */}
      <g strokeWidth="1">
        {[
          [96, 112], [108, 112], [120, 114], [102, 122], [114, 124], [126, 126], [108, 134], [120, 136], [114, 146], [102, 132],
        ].map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="6.2" />
            <path d={`M${x! - 2.6} ${y! - 2.2}a3 3 0 0 1 2.6-1.6`} strokeWidth="0.7" />
          </g>
        ))}
        <path d="M110 106c2-8 8-14 14-16" />
        <path d="M124 90c8-6 20-4 24 2-8 6-18 6-24-2Z" strokeWidth="0.8" />
        <path d="M124 90c8 0 16 1 24 2" strokeWidth="0.6" />
      </g>

      {/* The basket: rim, ribs, woven rows, shade. */}
      <g strokeWidth="1.2">
        <path d="M64 120Q162 106 260 120L258 132Q162 118 66 132Z" />
        <path d="M70 132L88 196Q90 206 102 206H222Q234 206 236 196L254 132" />
      </g>
      <g strokeWidth="0.8">
        {ribs.map((r, i) => (
          <path key={i} d={`M${r.top} 131Q${(r.top + r.bottom) / 2 + 1} 170 ${r.bottom} 205`} />
        ))}
        {[146, 160, 174, 188].map((y, i) => (
          <path
            key={y}
            d={`M${72 + i * 4.4} ${y}Q162 ${y + 8} ${252 - i * 4.4} ${y}`}
            strokeWidth="2.2"
            strokeDasharray="7 5"
            strokeDashoffset={i % 2 ? 6 : 0}
            opacity="0.75"
          />
        ))}
      </g>
      <g strokeWidth="0.6" opacity="0.55">
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${222 + i * 3} ${138 + i * 7}l8 4`} />
        ))}
        <path d="M70 136Q162 122 254 136" />
      </g>

      {/* Carafe of oil on the right. */}
      <g strokeWidth="1.1">
        <path d="M270 128h12v14c10 6 16 18 16 32 0 20-12 32-22 32s-22-12-22-32c0-14 6-26 16-32z" />
        <path d="M268 126h16" />
        <path d="M296 160c8 0 10 12 2 18" />
        <path d="M258 182c6 4 30 4 36 0" strokeWidth="0.8" />
        {Array.from({ length: 6 }, (_, i) => (
          <path key={i} d={`M${262 + i * 5} 188l${4} ${10 - Math.abs(i - 2.5) * 2}`} strokeWidth="0.6" opacity="0.6" />
        ))}
      </g>

      {/* Olive sprig on the ground. */}
      <g strokeWidth="1">
        <path d="M196 212c18-4 36-12 52-24" />
        {[
          [208, 206, -20], [224, 200, -30], [238, 192, -40],
        ].map(([x, y, r], i) => (
          <g key={i}>
            <ellipse cx={x} cy={y! + 6} rx="5" ry="3.6" transform={`rotate(${r} ${x} ${y! + 6})`} />
            <path d={`M${x} ${y}c6-10 14-12 20-10-4 8-12 12-20 10Z`} strokeWidth="0.8" />
          </g>
        ))}
      </g>
    </svg>
  );
}
