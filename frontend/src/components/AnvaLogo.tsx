import React from 'react';
import { assetUrl } from '../utils/assetUrl';

export const ANVA_LOGO_SRC = assetUrl('/anva-logo.svg');

interface AnvaLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  imgClassName?: string;
}

/**
 * Official ANCAV World brand logo:
 * Bold italic black "ANCAV" wordmark slicing cleanly across a geometric electric-blue (#2563EB) emblem.
 */
export const AnvaLogo: React.FC<AnvaLogoProps> = ({
  size = 'md',
  className = '',
  imgClassName = '',
}) => {
  const scaleConfig =
    size === 'sm'
      ? { box: 'h-9 px-2', text: 'text-xl', ring: 'h-7 w-7 border-[3.5px]', dot: 'h-1.5 w-1.5' }
      : size === 'lg'
      ? { box: 'h-20 px-4', text: 'text-5xl', ring: 'h-16 w-16 border-[6px]', dot: 'h-2.5 w-2.5' }
      : size === 'xl'
      ? { box: 'h-28 sm:h-32 px-5', text: 'text-6xl sm:text-7xl', ring: 'h-22 w-22 sm:h-26 sm:w-26 border-[8px]', dot: 'h-3 w-3' }
      : { box: 'h-11 px-2.5', text: 'text-2xl', ring: 'h-9 w-9 border-[4px]', dot: 'h-2 w-2' };

  return (
    <span
      className={`relative inline-flex items-center justify-center select-none whitespace-nowrap shrink-0 ${scaleConfig.box} ${className}`}
      aria-label="ANCAV World"
    >
      {/* Geometric Electric-Blue Ring Emblem */}
      <span
        aria-hidden="true"
        className={`absolute rounded-full border-[#2563EB] ${scaleConfig.ring} opacity-90`}
        style={{ clipPath: 'polygon(0 0, 82% 0, 82% 28%, 100% 28%, 100% 72%, 82% 72%, 82% 100%, 0 100%)' }}
      />
      {/* Crisp White Band + Bold Italic ANCAV Wordmark */}
      <span className="relative z-10 inline-flex items-baseline gap-0.5 bg-white/95 px-1.5 py-0.5 leading-none">
        <span
          className={`font-display font-black italic tracking-[-0.04em] text-[#0F172A] ${scaleConfig.text}`}
        >
          ANCAV
        </span>
        <span className={`inline-block rounded-full bg-[#2563EB] ${scaleConfig.dot}`} />
      </span>
    </span>
  );
};
