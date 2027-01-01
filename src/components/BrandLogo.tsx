interface BrandLogoProps {
  variant?: 'light' | 'dark' | 'mono';
  size?: number;
  className?: string;
  title?: string;
}

export function BrandLogo({
  variant = 'light',
  size = 36,
  className = '',
  title = 'Sahakari Bazar Nepal',
}: BrandLogoProps) {
  const frameColor = variant === 'dark' ? '#FFFFFF' : variant === 'mono' ? '#20352C' : '#155D43';
  const goldColor = variant === 'mono' ? '#20352C' : '#DDA638';
  const leafColor = variant === 'mono' ? '#20352C' : '#91B85A';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      role="img"
      aria-label={title}
      className={`shrink-0 ${className}`}
    >
      <path
        d="M31 77 Q31 39 69 39 H131 Q169 39 169 77 V123 Q169 161 131 161 H69 Q31 161 31 123Z"
        fill="none"
        stroke={frameColor}
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path d="M48 100 H152" stroke={goldColor} strokeWidth="12" strokeLinecap="round" />
      <path d="M100 48 V152" stroke={leafColor} strokeWidth="12" strokeLinecap="round" />
      <path d="M100 119 C75 108 74 82 89 69 C105 81 112 100 100 119Z" fill={frameColor} />
      <path d="M101 119 C99 94 114 76 134 76 C137 99 123 116 101 119Z" fill={goldColor} />
      <path
        d="M100 119 Q100 132 100 143"
        fill="none"
        stroke={frameColor}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="31" cy="100" r="10" fill={goldColor} />
      <circle cx="169" cy="100" r="10" fill={goldColor} />
      <circle cx="100" cy="39" r="10" fill={leafColor} />
      <circle cx="100" cy="161" r="10" fill={leafColor} />
    </svg>
  );
}
