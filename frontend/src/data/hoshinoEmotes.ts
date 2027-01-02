import { assetUrl } from '../utils/assetUrl';
/**
 * Takanashi Hoshino (Blue Archive · Abydos) emote sprites & 8-frame walk sheet.
 */
export const HOSHINO_WALK_SHEET = assetUrl('/sprites/hoshino_walk.webp');
export const HOSHINO_AVATAR_SPRITE = assetUrl('/sprites/hoshino_avatar.webp');

export const HOSHINO_EMOTE_SPRITES = {
  idle: assetUrl('/sprites/hoshino_idle.webp'),
  sleepy: assetUrl('/sprites/hoshino_sleepy.webp'),
  angry: assetUrl('/sprites/hoshino_angry.webp'),
  uhe: assetUrl('/sprites/hoshino_uhe.webp'),
  shield: assetUrl('/sprites/hoshino_shield.webp'),
  heart: assetUrl('/sprites/hoshino_heart.webp'),
  sit: assetUrl('/sprites/hoshino_sit.webp'),
  surprised: assetUrl('/sprites/hoshino_surprised.webp'),
  shy: assetUrl('/sprites/hoshino_shy.webp'),
} as const;
