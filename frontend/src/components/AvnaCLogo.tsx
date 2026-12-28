import React from 'react';
import { AnvaLogo } from './AnvaLogo';

interface AvnaCLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export const AvnaCLogo: React.FC<AvnaCLogoProps> = ({
  size = 'md',
  className = '',
}) => {
  return <AnvaLogo size={size} className={className} />;
};
