/**
 * Homeloop's illustrations: flat shapes in the app's own colours, all built on one idea,
 * a single loop line that ties the family together. Decorative only (aria-hidden).
 */
const AMBER = '#ffb020'
const TEAL = '#34c3a9'
const CORAL = '#ff7a59'
const BLUE = '#5b8def'
const PLUM = '#a07ee8'
const CREAM = '#fff3dc'
const DEEP = '#0d1526'
const LINE = 'rgba(255,255,255,.22)'

type ArtProps = { className?: string }
const svg = (className: string | undefined, w: number, h: number, children: React.ReactNode) => (
  <svg className={'art ' + (className ?? '')} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
    {children}
  </svg>
)

/** Welcome: a house drawn as one loop, four family members on the line. */
export function ArtHome({ className }: ArtProps) {
  return svg(
    className,
    320,
    170,
    <>
      <circle cx="262" cy="34" r="16" fill={CREAM} opacity=".9" />
      <circle cx="270" cy="28" r="13" fill="#1a2744" />
      <path d="M40 150 H280" stroke={LINE} strokeWidth="3" strokeLinecap="round" />
      <path
        d="M70 150 V86 L160 26 L250 86 V150 M118 150 V112 a18 18 0 0 1 36 0 V150"
        fill="none"
        stroke={AMBER}
        strokeWidth="7"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <rect x="188" y="98" width="34" height="30" rx="6" fill={AMBER} opacity=".9" />
      <path d="M205 98 V128 M188 113 H222" stroke="#1a2744" strokeWidth="3" />
      <path d="M22 150 C 40 120, 60 130, 70 150 M250 150 C 262 128, 290 126, 300 150" fill="none" stroke={TEAL} strokeWidth="4" strokeLinecap="round" />
      {[
        [40, 150, CORAL],
        [136, 150, BLUE],
        [178, 150, PLUM],
        [292, 150, TEAL],
      ].map(([x, y, c]) => (
        <g key={String(x)}>
          <circle cx={x as number} cy={(y as number) - 16} r="10" fill={c as string} />
          <circle cx={x as number} cy={(y as number) - 16} r="10" fill="none" stroke={DEEP} strokeWidth="3" />
        </g>
      ))}
      {[[110, 40], [214, 18], [300, 74], [26, 70]].map(([x, y]) => (
        <path key={`${x}-${y}`} d={`M${x} ${y - 5} V${y + 5} M${x - 5} ${y} H${x + 5}`} stroke={CREAM} strokeWidth="2" strokeLinecap="round" opacity=".7" />
      ))}
    </>,
  )
}

/** Shopping: a paper bag with bread, greens and a bottle. */
export function ArtShopping({ className }: ArtProps) {
  return svg(
    className,
    160,
    120,
    <>
      <ellipse cx="86" cy="110" rx="56" ry="6" fill="rgba(0,0,0,.25)" />
      <rect x="104" y="22" width="16" height="44" rx="5" fill={TEAL} />
      <rect x="107" y="14" width="10" height="12" rx="3" fill={CREAM} />
      <path d="M58 40 C 50 18, 74 8, 84 30" fill="none" stroke={TEAL} strokeWidth="8" strokeLinecap="round" />
      <rect x="62" y="12" width="14" height="52" rx="7" transform="rotate(-22 69 38)" fill="#e9b26b" />
      <path d="M64 26 l6 -3 M66 36 l6 -3 M68 46 l6 -3" stroke="#b77a33" strokeWidth="2.5" strokeLinecap="round" transform="rotate(-22 69 38)" />
      <path d="M38 52 H134 L124 108 H48 Z" fill={AMBER} />
      <path d="M38 52 H134 L131 66 H41 Z" fill="#e69a0a" />
      <path d="M68 74 a18 18 0 0 0 36 0" fill="none" stroke={DEEP} strokeWidth="4" strokeLinecap="round" />
      <circle cx="132" cy="96" r="13" fill={CORAL} />
      <path d="M132 83 q4 -6 9 -5" stroke={TEAL} strokeWidth="3" fill="none" strokeLinecap="round" />
    </>,
  )
}

/** Calendar: a page with rings and the family's coloured days. */
export function ArtCalendar({ className }: ArtProps) {
  return svg(
    className,
    160,
    120,
    <>
      <ellipse cx="80" cy="112" rx="54" ry="6" fill="rgba(0,0,0,.25)" />
      <rect x="30" y="20" width="100" height="88" rx="14" fill={CREAM} />
      <path d="M30 34 a14 14 0 0 1 14 -14 H116 a14 14 0 0 1 14 14 V44 H30 Z" fill={CORAL} />
      {[52, 80, 108].map((x) => (
        <rect key={x} x={x - 3} y="12" width="6" height="18" rx="3" fill={DEEP} />
      ))}
      {[0, 1, 2, 3].flatMap((c) =>
        [0, 1, 2].map((r) => {
          const fills = [BLUE, null, TEAL, null, AMBER, null, null, PLUM, null, CORAL, null, null]
          const f = fills[r * 4 + c]
          return <rect key={`${c}-${r}`} x={42 + c * 20} y={52 + r * 17} width="14" height="11" rx="3" fill={f ?? 'rgba(13,21,38,.12)'} />
        }),
      )}
      <circle cx="128" cy="96" r="17" fill={DEEP} />
      <circle cx="128" cy="96" r="13" fill={AMBER} />
      <path d="M128 88 V96 L134 99" stroke={DEEP} strokeWidth="3" strokeLinecap="round" fill="none" />
    </>,
  )
}

/** Chores: a star chart, one row per child. */
export function ArtChores({ className }: ArtProps) {
  const star = (x: number, y: number, r: number, fill: string) => {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = (Math.PI / 5) * i - Math.PI / 2
      const rr = i % 2 ? r * 0.45 : r
      return `${(x + rr * Math.cos(a)).toFixed(1)},${(y + rr * Math.sin(a)).toFixed(1)}`
    }).join(' ')
    return <polygon key={`${x}-${y}`} points={pts} fill={fill} />
  }
  return svg(
    className,
    160,
    120,
    <>
      <ellipse cx="80" cy="112" rx="54" ry="6" fill="rgba(0,0,0,.25)" />
      <rect x="26" y="16" width="108" height="90" rx="14" fill="#1f2d4b" stroke={LINE} strokeWidth="2" />
      {[0, 1, 2].map((r) => (
        <g key={r}>
          <circle cx="44" cy={38 + r * 26} r="8" fill={[CORAL, BLUE, PLUM][r]} />
          {[0, 1, 2, 3].map((c) => star(66 + c * 18, 38 + r * 26, 7, c <= 2 - r + (r === 0 ? 1 : 0) ? AMBER : 'rgba(255,255,255,.14)'))}
        </g>
      ))}
      {star(134, 22, 16, AMBER)}
      <circle cx="134" cy="22" r="22" fill="none" stroke={AMBER} strokeWidth="2" opacity=".35" />
    </>,
  )
}

/** Pickup: a school backpack and a clock on the way home. */
export function ArtPickup({ className }: ArtProps) {
  return svg(
    className,
    150,
    120,
    <>
      <path d="M0 104 C 40 92, 70 116, 150 96" fill="none" stroke={LINE} strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
      <ellipse cx="62" cy="108" rx="34" ry="5" fill="rgba(0,0,0,.25)" />
      <path d="M46 34 a16 16 0 0 1 32 0" fill="none" stroke="#e69a0a" strokeWidth="6" />
      <rect x="36" y="32" width="52" height="72" rx="16" fill={CORAL} />
      <rect x="44" y="64" width="36" height="28" rx="8" fill="#e25e3f" />
      <path d="M44 74 H80" stroke="#c94a2e" strokeWidth="3" />
      <circle cx="62" cy="48" r="4" fill={CREAM} />
      <circle cx="112" cy="46" r="24" fill={DEEP} />
      <circle cx="112" cy="46" r="19" fill={CREAM} />
      <path d="M112 34 V46 L120 51" stroke={DEEP} strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <circle cx="112" cy="46" r="23" fill="none" stroke={AMBER} strokeWidth="3" strokeDasharray="100 50" transform="rotate(-90 112 46)" />
    </>,
  )
}

/** Map: a folded map with family pins. */
export function ArtMap({ className }: ArtProps) {
  return svg(
    className,
    160,
    120,
    <>
      <ellipse cx="80" cy="112" rx="56" ry="6" fill="rgba(0,0,0,.25)" />
      <path d="M24 30 L60 20 L100 30 L136 20 V96 L100 106 L60 96 L24 106 Z" fill="#203158" />
      <path d="M60 20 V96 M100 30 V106" stroke={LINE} strokeWidth="2" />
      <path d="M30 80 C 60 60, 80 90, 130 50" fill="none" stroke={AMBER} strokeWidth="4" strokeDasharray="1 8" strokeLinecap="round" />
      {[
        [44, 70, CORAL],
        [92, 66, TEAL],
        [122, 44, BLUE],
      ].map(([x, y, c]) => (
        <g key={String(x)}>
          <path d={`M${x} ${(y as number) + 14} C ${(x as number) - 12} ${(y as number) - 2}, ${(x as number) - 10} ${(y as number) - 16}, ${x} ${(y as number) - 16} C ${(x as number) + 10} ${(y as number) - 16}, ${(x as number) + 12} ${(y as number) - 2}, ${x} ${(y as number) + 14} Z`} fill={c as string} />
          <circle cx={x as number} cy={(y as number) - 4} r="5" fill={CREAM} />
        </g>
      ))}
    </>,
  )
}

/** The section heading with its illustration (Shopping, Calendar, Chores, Map). */
export function Hero({ title, sub, art, children }: { title: string; sub?: React.ReactNode; art: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="hero">
      <div className="hero-text">
        <h2 className="screen">{title}</h2>
        {sub && <p className="hero-sub">{sub}</p>}
        {children}
      </div>
      {art}
    </section>
  )
}
