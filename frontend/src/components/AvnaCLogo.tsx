import React from 'react';
import { assetUrl } from '../utils/assetUrl';

interface AvnaCLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const AVNAC_LOGO_SRC = assetUrl('/assets/aistudio/image_a0a7c214.png');

/**
 * Brand logo using the custom AvnaC artwork (bold italic black 'Avna' slicing across
 * a giant geometric electric-blue 'C'), framed cleanly with subtle sizing variants.
 */
export const AvnaCLogo: React.FC<AvnaCLogoProps> = ({
  size = 'md',
  className = '',
}) => {
  const boxClass =
    size === 'sm'
      ? 'h-8 w-[84px]'
      : size === 'lg'
      ? 'h-14 w-[148px]'
      : 'h-10 w-[106px]';

  return (
    <span
      className={`inline-flex items-center select-none whitespace-nowrap shrink-0 ${className}`}
      aria-label="AvnaC World"
    >
      <span className={`relative inline-flex items-center justify-center overflow-hidden ${boxClass}`}>
        <img
          src={AVNAC_LOGO_SRC}
          alt="AvnaC"
          draggable={false}
          className="h-full w-full object-contain scale-[1.52] pointer-events-none select-none"
        />
      </span>
    </span>
  );
};
