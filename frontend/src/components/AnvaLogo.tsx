import React from 'react';
import { assetUrl } from '../utils/assetUrl';

interface AnvaLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const ANVA_LOGO_SRC = assetUrl('/assets/aistudio/image_ca612ea9.png');

/**
 * Official Anva World brand logo:
 * Bold italic pure-black "Anva" set inside a crisp horizontal white band
 * slicing cleanly across the iconic electric-blue (#2563EB) C emblem.
 */
export const AnvaLogo: React.FC<AnvaLogoProps> = ({
  size = 'md',
  className = '',
}) => {
  const heightClass =
    size === 'sm'
      ? 'h-9'
      : size === 'lg'
      ? 'h-24'
      : size === 'xl'
      ? 'h-36 sm:h-44'
      : 'h-12';

  return (
    <span
      className={`inline-flex items-center justify-center select-none whitespace-nowrap shrink-0 ${className}`}
      aria-label="Anva World"
    >
      <img
        src={ANVA_LOGO_SRC}
        alt="Anva"
        draggable={false}
        className={`${heightClass} w-auto object-contain mix-blend-multiply pointer-events-none select-none`}
      />
    </span>
  );
};
