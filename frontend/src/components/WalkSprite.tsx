import type { CSSProperties, HTMLAttributes } from 'react';

export function walkDurationSeconds(character: { id: string; walkFrameIntervalMs?: number; walkFrameCount?: number }) {
  return character.id === 'tieu_dat' ? 0.72 : (character.walkFrameIntervalMs ?? 100) * (character.walkFrameCount ?? 8) / 1000;
}

export interface WalkSpriteProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  src: string;
  size?: number | string;
  /** Seconds per complete eight-frame cycle. */
  duration?: number;
  flipX?: boolean;
  frameCount?: number;
}

export function WalkSprite({
  src, size = 256, duration = 0.72, flipX = false, frameCount = 8, className = '', style, ...attributes
}: WalkSpriteProps) {
  const spriteStyle: CSSProperties = {
    width: size,
    height: size,
    backgroundImage: `url(${JSON.stringify(src)})`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: `${frameCount * 100}% 100%`,
    backgroundPosition: '0% 0%',
    animation: `walk-sprite-eight ${duration}s steps(${frameCount}, end) infinite`,
    '--walk-end': `${100 * frameCount / (frameCount - 1)}%`,
    transform: flipX ? 'scaleX(-1)' : undefined,
    contain: 'paint',
    ...style,
  } as CSSProperties;
  return (
    <div {...attributes} role="img" className={`walk-sprite-eight ${className}`} style={spriteStyle} />
  );
}
