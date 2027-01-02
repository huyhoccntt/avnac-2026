import React from 'react';

export function NotriBadge({
  pro = false,
  className = 'h-12 w-[78px]',
}: {
  pro?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 126 78"
      role="img"
      aria-label={pro ? 'NOTRI PRO' : 'NOTRI'}
      className={`shrink-0 ${className}`}
    >
      <path d="M5 17 63 3l58 14v43L63 75 5 60Z" fill="#111827" stroke="#05070C" strokeWidth="5" />
      <path d="M10 20 63 8l53 12v37L63 69 10 57Z" fill="none" stroke="#FFFFFF" strokeWidth="2" />
      <text
        x="63"
        y={pro ? '39' : '48'}
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Arial, sans-serif"
        fontSize={pro ? '22' : '25'}
        fontWeight="900"
        letterSpacing="1.2"
      >
        NOTRI
      </text>
      {pro && (
        <text
          x="63"
          y="59"
          textAnchor="middle"
          fill="#60A5FA"
          fontFamily="Arial, sans-serif"
          fontSize="12"
          fontWeight="900"
          letterSpacing="1.8"
        >
          PRO
        </text>
      )}
    </svg>
  );
}
