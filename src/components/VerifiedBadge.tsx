interface VerifiedBadgeProps {
  className?: string;
  label?: string;
}

export function VerifiedBadge({
  className = 'h-4 w-4',
  label = 'Verified Owner',
}: VerifiedBadgeProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`inline-block shrink-0 align-middle ${className}`}
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <g fill="#1877F2">
        <circle cx="12" cy="12" r="8.2" />
        <circle cx="18.8" cy="12" r="3.6" />
        <circle cx="16.81" cy="16.81" r="3.6" />
        <circle cx="12" cy="18.8" r="3.6" />
        <circle cx="7.19" cy="16.81" r="3.6" />
        <circle cx="5.2" cy="12" r="3.6" />
        <circle cx="7.19" cy="7.19" r="3.6" />
        <circle cx="12" cy="5.2" r="3.6" />
        <circle cx="16.81" cy="7.19" r="3.6" />
      </g>
      <path
        d="M8.4 12.35l2.35 2.35 4.95-5.15"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
