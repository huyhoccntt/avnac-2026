import { assetUrl } from '../utils/assetUrl';
export type ShizukuEmoteId =
  | 'joy'
  | 'sleepy'
  | 'surprised'
  | 'hmph'
  | 'touchGlasses'
  | 'shy'
  | 'sit'
  | 'kick'
  | 'vacuum';

export interface ShizukuEmotePose {
  id: ShizukuEmoteId;
  image: string;
  reactionIds: readonly string[];
  label: string;
  animation: 'joyHop' | 'dozeOff' | 'inspectBoard' | 'angry';
  durationMs: number;
}

export const SHIZUKU_EMOTE_SPRITES = {
  joy: assetUrl('/sprites/shizuku-emotes/idle-2.webp'),
  sleepy: assetUrl('/sprites/shizuku-emotes/sleepy.webp'),
  surprised: assetUrl('/sprites/shizuku-emotes/wonder.webp'),
  hmph: assetUrl('/sprites/shizuku-emotes/hmph.webp'),
  touchGlasses: assetUrl('/sprites/shizuku-emotes/touch-glasses.webp'),
  shy: assetUrl('/sprites/shizuku-emotes/shy.webp'),
  sit: assetUrl('/sprites/shizuku-emotes/sit.webp'),
  kick: assetUrl('/sprites/shizuku-emotes/angry-kick.webp'),
  vacuum: assetUrl('/sprites/shizuku-emotes/idle-1.webp'),
} as const;

/** Pose exports use only the approved Shizuku walk or idle artwork plus a small drawn cue. */
export const SHIZUKU_EMOTE_POSES: readonly ShizukuEmotePose[] = [
  {
    id: 'joy',
    image: SHIZUKU_EMOTE_SPRITES.joy,
    reactionIds: ['spark', 'wave', 'shizuku_joy'],
    label: 'Shizuku vui vẻ',
    animation: 'joyHop',
    durationMs: 1100,
  },
  {
    id: 'sleepy',
    image: assetUrl('/sprites/shizuku-emotes/sleepy.webp'),
    reactionIds: ['shizuku_sleep'],
    label: 'Shizuku buồn ngủ',
    animation: 'dozeOff',
    durationMs: 1300,
  },
  {
    id: 'surprised',
    image: SHIZUKU_EMOTE_SPRITES.surprised,
    reactionIds: ['idea', 'shizuku_wonder'],
    label: 'Shizuku ngạc nhiên',
    animation: 'inspectBoard',
    durationMs: 1000,
  },
  {
    id: 'hmph',
    image: SHIZUKU_EMOTE_SPRITES.hmph,
    reactionIds: ['angry', 'shizuku_angry'],
    label: 'Shizuku phụng phịu khoanh tay',
    animation: 'angry',
    durationMs: 1200,
  },
  {
    id: 'touchGlasses',
    image: SHIZUKU_EMOTE_SPRITES.touchGlasses,
    reactionIds: ['question', 'shizuku_glasses'],
    label: 'Shizuku chỉnh kính',
    animation: 'inspectBoard',
    durationMs: 1000,
  },
  {
    id: 'shy',
    image: SHIZUKU_EMOTE_SPRITES.shy,
    reactionIds: ['heart', 'shizuku_shy'],
    label: 'Shizuku ngại ngùng',
    animation: 'joyHop',
    durationMs: 1100,
  },
  {
    id: 'sit',
    image: SHIZUKU_EMOTE_SPRITES.sit,
    reactionIds: ['shizuku_sit'],
    label: 'Shizuku ngồi',
    animation: 'dozeOff',
    durationMs: 1300,
  },
  {
    id: 'kick',
    image: SHIZUKU_EMOTE_SPRITES.kick,
    reactionIds: ['shizuku_kick'],
    label: 'Shizuku đá giận dỗi',
    animation: 'angry',
    durationMs: 1200,
  },
  {
    id: 'vacuum',
    image: SHIZUKU_EMOTE_SPRITES.vacuum,
    reactionIds: ['shizuku_vacuum'],
    label: 'Shizuku cầm máy hút bụi',
    animation: 'joyHop',
    durationMs: 1100,
  },
];

export function getShizukuEmoteForReaction(reactionId: string): ShizukuEmotePose | undefined {
  return SHIZUKU_EMOTE_POSES.find((pose) => pose.reactionIds.includes(reactionId));
}
