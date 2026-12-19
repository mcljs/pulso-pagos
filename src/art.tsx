import QRCode from 'qrcode'

export function Waves() {
  return (
    <svg className="waves" viewBox="0 0 680 248" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="thread" x1="0" y1="0" x2="1" y2=".1">
          <stop stopColor="#75e5c0" stopOpacity="0" />
          <stop offset=".38" stopColor="#7becba" stopOpacity=".35" />
          <stop offset=".7" stopColor="#bbfb6f" stopOpacity=".95" />
          <stop offset="1" stopColor="#98efab" stopOpacity=".65" />
        </linearGradient>
      </defs>
      {Array.from({ length: 53 }, (_, i) => (
        <path
          key={i}
          d={`M 90 ${244 - i * 1.1} C 320 ${350 - i * 5},355 ${20 + i * 4.7},498 ${112 + i * 2.6} S 685 ${75 - i * 4.6},760 ${-36 + i * 2.4}`}
          fill="none"
          stroke="url(#thread)"
          strokeWidth=".87"
        />
      ))}
    </svg>
  )
}
const qr = QRCode.create('Pulso').modules
export function GuideArt() {
  return (
    <svg viewBox="0 0 336 166" className="guideArt" aria-hidden="true">
      <defs>
        <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" fill="#bac6b8" r=".9" />
        </pattern>
        <linearGradient id="face" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#e6ffaf" />
          <stop offset="1" stopColor="#b9ee74" />
        </linearGradient>
      </defs>
      <rect width="336" height="166" fill="url(#dots)" opacity=".72" />
      <g fill="none" stroke="#578a65" strokeWidth="1.5" strokeDasharray="4 5" strokeLinecap="round">
        <path d="M96 116C-15 93 84 17 188 36S358 113 245 139" />
      </g>
      <g
        stroke="#182e26"
        strokeWidth="2.2"
        strokeLinejoin="round"
        transform="translate(79 29) rotate(-12 44 73)"
      >
        <rect x="-4" y="3" width="88" height="163" rx="17" fill="#183d32" />
        <rect width="88" height="163" rx="17" fill="#fff" />
        <rect x="6" y="6" width="76" height="151" rx="12" fill="#f8faf8" strokeWidth="1.2" />
        <rect x="32" y="10" width="24" height="5" rx="3" fill="#182e26" stroke="none" />
        <g transform="translate(23 46)" fill="#182e26" stroke="none">
          {Array.from(qr.data, (v, i) =>
            v ? (
              <rect key={i} x={(i % 21) * 2} y={Math.floor(i / 21) * 2} width="2.1" height="2.1" />
            ) : null,
          )}
        </g>
        <path d="M25 41h-7v7m45-7h7v7M25 93h-7v-7m45 7h7v-7" fill="none" stroke="#299263" />
        <path d="M31 109h26m-32 8h38" stroke="#ccd7ce" strokeWidth="4" strokeLinecap="round" />
      </g>
      <g
        stroke="#182e26"
        strokeWidth="2.3"
        strokeLinejoin="round"
        transform="translate(169 15) rotate(11 45 80)"
      >
        <rect x="4" y="2" width="91" height="173" rx="18" fill="#173a2e" />
        <rect width="91" height="173" rx="18" fill="#fff" />
        <rect x="6" y="6" width="79" height="161" rx="12" fill="url(#face)" strokeWidth="1.3" />
        <rect x="33" y="10" width="25" height="5" rx="3" fill="#182e26" stroke="none" />
        <circle cx="45" cy="72" r="23" fill="#173e31" />
        <path
          d="m35 72 7 7 14-15"
          fill="none"
          stroke="#deffad"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path d="M30 111h30m-38 9h46" stroke="#729c57" strokeWidth="4" strokeLinecap="round" />
      </g>
      <g fill="none" stroke="#20392d" strokeLinecap="round" strokeWidth="2.3">
        <path d="m270 34 7-9m-1 17 11-4M56 77l-8-6m6 15-10 2" />
      </g>
      <path
        d="M63 25q0 11 11 11-11 0-11 11 0-11-11-11 11 0 11-11ZM282 98q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8Z"
        stroke="#183929"
        strokeWidth="1.3"
        fill="#c6f77f"
      />
    </svg>
  )
}
