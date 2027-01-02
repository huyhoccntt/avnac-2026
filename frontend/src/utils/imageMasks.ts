import type { CSSProperties } from 'react';
import type { BoardImageMask } from '../types/board';

const MASK_PATHS: Record<Exclude<BoardImageMask['shape'], 'none'>, string> = {
  square: 'M0 0H100V100H0Z',
  rounded: 'M12 0H88Q100 0 100 12V88Q100 100 88 100H12Q0 100 0 88V12Q0 0 12 0Z',
  circle: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z',
  triangle: 'M50 3L98 96H2Z',
  diamond: 'M50 2L98 50L50 98L2 50Z',
  heart: 'M50 94L10 55C-4 39 4 12 25 8C37 6 46 13 50 23C55 13 64 6 76 8C97 12 104 39 90 55Z',
  star: 'M50 2L62 36L98 38L70 61L80 97L50 76L20 97L30 61L2 38L38 36Z',
  hexagon: 'M25 3H75L98 50L75 97H25L2 50Z',
  cloud: 'M23 78C7 78 0 66 0 53C0 39 11 29 26 29C30 12 43 3 58 3C75 3 87 14 90 30C96 31 100 40 100 49C100 66 89 78 74 78Z',
};

export function buildBoardImageMaskDataUrl(mask?: BoardImageMask): string | undefined {
  if (!mask || mask.shape === 'none') return undefined;
  const d = MASK_PATHS[mask.shape];
  const feather = Math.max(0, Math.min(24, Number(mask.feather) || 0));
  const radialFade = Math.max(0, Math.min(100, Number(mask.radialFade) || 0));
  const fill = radialFade > 0 ? 'url(#radial)' : 'white';
  const defs = [
    radialFade > 0
      ? `<radialGradient id="radial"><stop offset="0%" stop-color="white"/><stop offset="${Math.round(100 - radialFade * 0.72)}%" stop-color="white"/><stop offset="100%" stop-color="white" stop-opacity="0"/></radialGradient>`
      : '',
    feather > 0
      ? `<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${(feather / 3).toFixed(1)}"/></filter>`
      : '',
  ].join('');
  const filter = feather > 0 ? ' filter="url(#soft)"' : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><defs>${defs}</defs><path d="${d}" fill="${fill}"${filter}/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function getBoardImageMaskStyle(mask?: BoardImageMask): CSSProperties {
  const image = buildBoardImageMaskDataUrl(mask);
  if (!image) return {};
  return {
    maskImage: image,
    WebkitMaskImage: image,
    maskSize: '100% 100%',
    WebkitMaskSize: '100% 100%',
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
  };
}
