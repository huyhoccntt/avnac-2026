import { assetUrl } from '../utils/assetUrl';
/** Small, authored Usagi Lady variants that the actor can select from emoji reactions. */
export const USAGI_LADY_WALK_FRAMES = [
  assetUrl('/sprites/usagi-lady/walk-1.webp'),
  assetUrl('/sprites/usagi-lady/walk-2.webp'),
  assetUrl('/sprites/usagi-lady/walk-3.webp'),
  assetUrl('/sprites/usagi-lady/walk-4.webp'),
] as const;

export const USAGI_LADY_EMOTE_SPRITES = {
  sleeping: assetUrl('/sprites/usagi-lady/sleeping.webp'),
  laughingBalloon: assetUrl('/sprites/usagi-lady/laughing-balloon.webp'),
  angry: assetUrl('/sprites/usagi-lady/angry.webp'),
  angryRage: assetUrl('/sprites/usagi-lady/angry-rage.webp'),
  crying: assetUrl('/sprites/usagi-lady/crying.webp'),
  shy: assetUrl('/sprites/usagi-lady/shy.webp'),
  joy: assetUrl('/sprites/usagi-lady/joy.webp'),
  confident: assetUrl('/sprites/usagi-lady/confident.webp'),
} as const;
