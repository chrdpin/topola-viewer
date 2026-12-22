import {useAppStyle} from '../theme/app_theme';

/** The logo of "Arbre familial", drawn in the colours of the current look. */
export function Logo(props: {size?: number}) {
  const {style} = useAppStyle();
  const size = props.size ?? 34;
  if (style === 'chaleureux') {
    return (
      <svg
        className="topbar-logo"
        width={size}
        height={size}
        viewBox="0 0 40 40"
        aria-hidden="true"
      >
        <circle
          cx="20"
          cy="20"
          r="19"
          fill="none"
          stroke="var(--af-primary)"
          strokeWidth="1.5"
        />
        <path
          d="M20 33 V20 M20 24 L13 17 M20 22 L27 15 M20 27 L25 23"
          stroke="var(--af-primary)"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <g fill="var(--af-primary)" opacity="0.85">
          <circle cx="13" cy="15" r="4" />
          <circle cx="20" cy="11" r="5" />
          <circle cx="27" cy="14" r="4" />
          <circle cx="16" cy="9" r="3" />
          <circle cx="25" cy="9" r="3" />
        </g>
        <path d="M12 33 H28" stroke="var(--af-primary)" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg
      className="topbar-logo"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="11" fill="var(--af-primary)" />
      <path
        d="M13 14 L20 27 L27 14"
        stroke="var(--af-primary-ink)"
        strokeWidth="1.6"
        fill="none"
        opacity="0.6"
      />
      <g fill="var(--af-primary-ink)">
        <circle cx="13" cy="14" r="5" />
        <circle cx="27" cy="14" r="5" opacity="0.7" />
        <circle cx="20" cy="27" r="5" opacity="0.85" />
      </g>
    </svg>
  );
}
