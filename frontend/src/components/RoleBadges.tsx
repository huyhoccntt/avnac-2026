import React, { useId } from 'react';

interface RoleBadgeProps {
  size?: 'xs' | 'sm';
  testId?: string;
  className?: string;
}

/**
 * Hollow thin-border animated blue-to-black gradient ADMIN tag (no fill),
 * matching the animated blue-to-black Admin name gradient.
 */
export const AdminBadge: React.FC<RoleBadgeProps> = ({
  size = 'xs',
  testId,
  className = '',
}) => (
  <span
    data-testid={testId}
    className={`admin-badge-tag shrink-0 font-mono-tech font-extrabold uppercase tracking-[0.14em] leading-none select-none ${
      size === 'sm' ? 'px-2 py-1 text-[10px]' : 'px-1.5 py-[3px] text-[9px]'
    } ${className}`}
  >
    <span className="admin-name-gradient">ADMIN</span>
  </span>
);

/**
 * Discord-Nitro-inspired compact NÔTRI badge with hollow thin animated blue-to-black
 * blinking border and animated text/spark emblem.
 */
export const NotriBadge: React.FC<RoleBadgeProps & { label?: string }> = ({
  size = 'xs',
  testId,
  label = 'NÔTRI',
  className = '',
}) => {
  const gradId = useId();
  return (
    <span
      data-testid={testId}
      className={`notri-badge-tag shrink-0 gap-1 font-mono-tech font-extrabold uppercase tracking-[0.12em] leading-none select-none ${
        size === 'sm' ? 'px-2 py-1 text-[10px]' : 'px-1.5 py-[3px] text-[9px]'
      } ${className}`}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        className={size === 'sm' ? 'h-3 w-3 shrink-0' : 'h-2.5 w-2.5 shrink-0'}
        aria-hidden="true"
      >
        <path
          d="M8 1.2L9.7 5.8L14.5 7.5L9.7 9.2L8 13.8L6.3 9.2L1.5 7.5L6.3 5.8L8 1.2Z"
          fill={`url(#${gradId})`}
        />
        <defs>
          <linearGradient id={gradId} x1="1" y1="1" x2="15" y2="15" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#000000" />
          </linearGradient>
        </defs>
      </svg>
      <span className="admin-name-gradient">{label}</span>
    </span>
  );
};
