/** A cartoon shape generated from a name, so the same name always looks the same. */
const COLORS = ['#ffd23f', '#8fd3ff', '#ffb3c7', '#b9a5ff', '#ff9d5c', '#f6f1e7'];
const SHAPES = [
  <rect key="0" x="16" y="22" width="68" height="82" rx="34" />,
  <rect key="1" x="14" y="30" width="72" height="72" rx="14" />,
  <path key="2" d="M50 14 90 100Q50 112 10 100Z" />,
  <path key="3" d="M50 16c14-10 32 2 28 18 16 6 16 28 2 34 4 18-14 32-30 24-16 8-34-6-30-24-14-6-14-28 2-34-4-16 14-28 28-18Z" />,
  <path key="4" d="M26 102C6 74 18 22 50 22s44 52 24 80Z" />,
];

export function Face({ name }: { name: string }) {
  let h = 7;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  const y = h % 5 === 2 ? 70 : 56;
  const mouth = [`M40 ${y + 16} q10 9 20 0`, `M41 ${y + 16} h18`, `M42 ${y + 16} q8 -7 16 0`][(h >>> 6) % 3];
  return (
    <svg viewBox="0 0 100 132" aria-hidden="true">
      <path d="M38 98v32h-9M62 98v32h9" fill="none" stroke="#2a0f12" strokeWidth="6" />
      <g fill={COLORS[(h >>> 3) % 6]} stroke="#2a0f12" strokeWidth="4">{SHAPES[h % 5]}</g>
      <g fill="#fff" stroke="#2a0f12" strokeWidth="3">
        <circle cx="39" cy={y} r="8" />
        <circle cx="61" cy={y} r="8" />
      </g>
      <g fill="#2a0f12">
        <circle cx="41" cy={y + 1} r="3.5" />
        <circle cx="63" cy={y + 1} r="3.5" />
      </g>
      <path d={mouth} fill="none" stroke="#2a0f12" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
