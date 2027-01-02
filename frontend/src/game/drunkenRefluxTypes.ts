import { WORLD_CENTER_X, WORLD_CENTER_Y } from '../types/board.ts';
import { assetUrl } from '../utils/assetUrl.ts';

/**
 * Coordinates of the 2.5D Pandemonium Bar Portal on the 5000x5000 map.
 * Placed clearly visible west of Dusk NPC with zero overlap with INFO_CENTER_OBSTACLES.
 */
export const PANDEMONIUM_PORTAL_X = WORLD_CENTER_X - 740; // 1760
export const PANDEMONIUM_PORTAL_Y = WORLD_CENTER_Y + 40; // 2540

/**
 * Femme Soule sprite set (all wrapped with assetUrl for GitHub Pages compatibility).
 */
export const FEMME_SOULE_REFLUX_SPRITES = {
  toast: assetUrl('/src/assets/images/femme_soule_toast_default_1798380667586.jpg'),
  sip: assetUrl('/src/assets/images/femme_soule_sip_clean_1798201396365.jpg'),
  coin: assetUrl('/src/assets/images/femme_soule_coin_chibi_1798201350982.jpg'),
  drunk: assetUrl('/src/assets/images/femme_soule_drunk_chibi_1798201345306.jpg'),
  angry: assetUrl('/src/assets/images/angry_humanoids_sheet_a_1798403669186.jpg#crop=0.63,0.02,0.37,0.96'),
} as const;

export type RefluxMode = 'solo' | '2v2' | '3v3';
export type RefluxTeam = 'A' | 'B';
export type RefluxEntryIntent = 'solo' | 'lobby' | 'spectate';

export type RefluxPhase =
  | 'lobby'
  | 'offer'
  | 'shuffle'
  | 'pick'
  | 'resolve'
  | 'shop'
  | 'gameover';

export type DeceptionCardId =
  | 'check'
  | 'double_fist'
  | 'cool_off'
  | 'demons_blessing'
  | 'bell_of_confusion'
  | 'breakthrough'
  | 'doping'
  | 'heaven_or_hell'
  | 'pukey_kiss'
  | 'resetting_shot';

export type DrinkId =
  | 'hell_water'
  | 'peach_fizz'
  | 'demon_beer'
  | 'crimson_wine'
  | 'blood_tequila'
  | 'lucifabsinthe'
  | 'hellspirytus'
  | 'soul_inferno';

export type DrinkTier = 'safe' | 'mild' | 'strong' | 'lethal';

export interface DrinkDef {
  id: DrinkId;
  nameVi: string;
  nameEn: string;
  abv: number;
  tier: DrinkTier;
  color: string;
  icon: string;
  grantsCard: DeceptionCardId;
}

export const DRINK_CATALOG: Record<DrinkId, DrinkDef> = {
  hell_water: {
    id: 'hell_water',
    nameVi: 'Nước Suối Địa Ngục',
    nameEn: 'Hell Water',
    abv: 0,
    tier: 'safe',
    color: '#38BDF8',
    icon: '💧',
    grantsCard: 'cool_off',
  },
  peach_fizz: {
    id: 'peach_fizz',
    nameVi: 'Rượu Đào Fizz',
    nameEn: 'Peach Fizz',
    abv: 2,
    tier: 'safe',
    color: '#FB7185',
    icon: '🍑',
    grantsCard: 'check',
  },
  demon_beer: {
    id: 'demon_beer',
    nameVi: 'Bia Ác Quỷ',
    nameEn: 'Demon Beer',
    abv: 4,
    tier: 'mild',
    color: '#F59E0B',
    icon: '🍺',
    grantsCard: 'double_fist',
  },
  crimson_wine: {
    id: 'crimson_wine',
    nameVi: 'Vang Đỏ Đêm',
    nameEn: 'Crimson Wine',
    abv: 5,
    tier: 'mild',
    color: '#E11D48',
    icon: '🍷',
    grantsCard: 'doping',
  },
  blood_tequila: {
    id: 'blood_tequila',
    nameVi: 'Tequila Huyết',
    nameEn: 'Blood Tequila',
    abv: 7,
    tier: 'strong',
    color: '#DC2626',
    icon: '🥃',
    grantsCard: 'demons_blessing',
  },
  lucifabsinthe: {
    id: 'lucifabsinthe',
    nameVi: 'Lucifabsinthe',
    nameEn: 'Lucifabsinthe',
    abv: 9,
    tier: 'strong',
    color: '#10B981',
    icon: '🧪',
    grantsCard: 'heaven_or_hell',
  },
  hellspirytus: {
    id: 'hellspirytus',
    nameVi: 'Hellspirytus',
    nameEn: 'Hellspirytus',
    abv: 12,
    tier: 'lethal',
    color: '#A855F7',
    icon: '🔥',
    grantsCard: 'bell_of_confusion',
  },
  soul_inferno: {
    id: 'soul_inferno',
    nameVi: 'Hỏa Ngục Linh Hồn',
    nameEn: 'Soul Inferno',
    abv: 15,
    tier: 'lethal',
    color: '#F43F5E',
    icon: '💀',
    grantsCard: 'pukey_kiss',
  },
};

export const ALL_DRINK_IDS: DrinkId[] = Object.keys(DRINK_CATALOG) as DrinkId[];

export interface DeceptionCardDef {
  id: DeceptionCardId;
  nameVi: string;
  nameEn: string;
  descVi: string;
  descEn: string;
  requiredIntoxication: number;
  needsGlassTarget: boolean;
  accentColor: string;
  icon: string;
}

export const DECEPTION_CARD_CATALOG: Record<DeceptionCardId, DeceptionCardDef> = {
  check: {
    id: 'check',
    nameVi: 'Soi Ly',
    nameEn: 'Check',
    descVi: 'Lén soi 1 ly rượu ẩn (chỉ đồng đội bạn thấy).',
    descEn: 'Peek inside 1 hidden shot glass (revealed to your team).',
    requiredIntoxication: 0,
    needsGlassTarget: true,
    accentColor: '#38BDF8',
    icon: '🔍',
  },
  resetting_shot: {
    id: 'resetting_shot',
    nameVi: 'Ly Đổi Bài',
    nameEn: 'Resetting Shot',
    descVi: 'Đổi toàn bộ lá bài khác trên tay sang bài mới ngẫu nhiên.',
    descEn: 'Replace all other cards in your hand with fresh random cards.',
    requiredIntoxication: 1,
    needsGlassTarget: false,
    accentColor: '#14B8A6',
    icon: '🔄',
  },
  double_fist: {
    id: 'double_fist',
    nameVi: 'Hai Tay Hai Ly',
    nameEn: 'Double-Fist',
    descVi: 'Tự chọn uống 2 ly lượt này (nhận cả 2 lá bài & EXP).',
    descEn: 'Drink 2 glasses this turn (gain both cards & XP).',
    requiredIntoxication: 2,
    needsGlassTarget: false,
    accentColor: '#F59E0B',
    icon: '🍻',
  },
  demons_blessing: {
    id: 'demons_blessing',
    nameVi: 'Phước Lành Quỷ',
    nameEn: "Demon's Blessing",
    descVi: 'Nhân đôi nồng độ cồn của 1 ly (tối đa 99 ABV).',
    descEn: 'Multiply 1 glass ABV by 2x (capped at 99 ABV).',
    requiredIntoxication: 3,
    needsGlassTarget: true,
    accentColor: '#F97316',
    icon: '✨',
  },
  doping: {
    id: 'doping',
    nameVi: 'Gan Ác Quỷ',
    nameEn: 'Doping',
    descVi: 'Giảm một nửa độ say bạn nhận trong lượt này.',
    descEn: "Demon's Liver: halve intoxication you take this turn.",
    requiredIntoxication: 3,
    needsGlassTarget: false,
    accentColor: '#22C55E',
    icon: '🛡️',
  },
  cool_off: {
    id: 'cool_off',
    nameVi: 'Giải Rượu Cấp Tốc',
    nameEn: 'Cool Off',
    descVi: 'Giảm 6 độ say hiện tại nhưng giảm vĩnh viễn 2 giới hạn.',
    descEn: 'Lower current intoxication by 6, permanently reduce max by 2.',
    requiredIntoxication: 4,
    needsGlassTarget: false,
    accentColor: '#06B6D4',
    icon: '🧊',
  },
  breakthrough: {
    id: 'breakthrough',
    nameVi: 'Đập Ly Phá Luật',
    nameEn: 'Breakthrough',
    descVi: 'Đập vỡ 1 ly: bạn khỏi uống lượt này, đối thủ vẫn phải uống!',
    descEn: 'Smash 1 glass: skip drinking this turn; opponent still drinks!',
    requiredIntoxication: 4,
    needsGlassTarget: true,
    accentColor: '#EAB308',
    icon: '💥',
  },
  heaven_or_hell: {
    id: 'heaven_or_hell',
    nameVi: 'Thiên Đường / Địa Ngục',
    nameEn: 'Heaven or Hell',
    descVi: 'Tung xu 50/50 biến 1 ly thành Nước (0) hoặc Hỏa Ngục (15).',
    descEn: '50/50 flip turns a glass into Hell Water (0) or Soul Inferno (15).',
    requiredIntoxication: 4,
    needsGlassTarget: true,
    accentColor: '#A855F7',
    icon: '🪙',
  },
  bell_of_confusion: {
    id: 'bell_of_confusion',
    nameVi: 'Chuông Hỗn Loạn',
    nameEn: 'Bell of Confusion',
    descVi: 'Ép mục tiêu đối phương phải uống 2 ly trong lượt này.',
    descEn: 'Force your target opponent to drink 2 glasses this turn.',
    requiredIntoxication: 5,
    needsGlassTarget: false,
    accentColor: '#EC4899',
    icon: '🔔',
  },
  pukey_kiss: {
    id: 'pukey_kiss',
    nameVi: 'Nụ Hôn Trào Ngược',
    nameEn: 'Pukey Kiss',
    descVi: 'Chuyển toàn bộ độ say của bạn lượt này sang thẳng đối thủ!',
    descEn: 'Transfer all intoxication you would take this turn onto target!',
    requiredIntoxication: 8,
    needsGlassTarget: false,
    accentColor: '#EF4444',
    icon: '💋',
  },
};

export const ALL_DECEPTION_CARD_IDS: DeceptionCardId[] = Object.keys(
  DECEPTION_CARD_CATALOG
) as DeceptionCardId[];

export interface DeceptionCardInstance {
  instanceId: string;
  cardId: DeceptionCardId;
}

export interface ShotGlassState {
  index: 0 | 1 | 2;
  drinkId: DrinkId;
  abv: number;
  smashed: boolean;
  multiplied: boolean;
  revealedToTeams: RefluxTeam[];
  pickedByPlayerId: string | null;
  suggestedByNames: string[];
}

export interface RefluxSeat {
  seatKey: string;
  team: RefluxTeam;
  slotIndex: number;
  playerId: string | null;
  name: string;
  avatarId: string;
  isBot: boolean;
  isBoss?: boolean;
  ready: boolean;
  intoxication: number;
  maxIntoxication: number;
  candles: number;
  coins: number;
  hand: DeceptionCardInstance[];
  knockedOut: boolean;
  xpEarned: number;
  overkills: number;
  drinksTaken: number;
}

export interface RefluxSpectator {
  id: string;
  name: string;
  avatarId: string;
  joinedAt: number;
}

export interface RefluxCheerBurst {
  id: string;
  senderName: string;
  text: string;
  emoji: string;
  createdAt: number;
}

export interface RefluxChatEntry {
  id: string;
  senderId: string;
  senderName: string;
  avatarId: string;
  isSpectator: boolean;
  text: string;
  createdAt: number;
}

export interface RefluxTurnModifiers {
  doubleFist: boolean;
  bellOfConfusion: boolean;
  doping: boolean;
  pukeyKiss: boolean;
  breakthroughUsed: boolean;
  pickedGlassIndices: number[];
}

export interface RefluxGlassOutcome {
  glassIndex: 0 | 1 | 2;
  drinkId: DrinkId;
  abv: number;
  drankBySeatKey: string | null;
  drankByName: string | null;
  smashed: boolean;
  multiplied: boolean;
}

export interface RefluxResolutionSummary {
  headlineVi: string;
  headlineEn: string;
  activeSeatKey: string;
  activeName: string;
  activeDelta: number;
  activeRawAbv: number;
  activeKo: boolean;
  activeOverkill: boolean;
  targetSeatKey: string;
  targetName: string;
  targetDelta: number;
  targetRawAbv: number;
  targetKo: boolean;
  targetOverkill: boolean;
  isDraw: boolean;
  pukeyKissTriggered: boolean;
  dopingTriggered: boolean;
  breakthroughTriggered: boolean;
  glasses: RefluxGlassOutcome[];
  cardsGranted: Array<{ seatKey: string; cardId: DeceptionCardId }>;
}

export type RefluxShopItemKind = 'max_intox' | 'candle' | 'rare_cards' | 'sober_start';

export interface RefluxShopItem {
  id: string;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
  cost: number;
  kind: RefluxShopItemKind;
  purchased: boolean;
}

export interface RefluxLogEntry {
  id: string;
  textVi: string;
  textEn: string;
  tone: 'info' | 'card' | 'drink' | 'ko' | 'system';
  at: number;
}

export interface RefluxMatchState {
  matchId: string;
  roomId: string;
  hostId: string;
  hostName: string;
  mode: RefluxMode;
  phase: RefluxPhase;
  round: number;
  turnNumber: number;
  maxIntoxSetting: number;
  allowSpectatorXRay: boolean;
  seats: RefluxSeat[];
  activeSeatKey: string;
  targetSeatKey: string;
  glasses: ShotGlassState[];
  offeredDrinkIds: DrinkId[];
  rerollsUsedThisTurn: number;
  turnModifiers: RefluxTurnModifiers;
  lastResolution: RefluxResolutionSummary | null;
  shopItems: RefluxShopItem[];
  winnerTeam: RefluxTeam | null;
  winnerReason: string | null;
  spectators: RefluxSpectator[];
  logs: RefluxLogEntry[];
  updatedAt: number;
  soloProfileLevel: number;
}

export interface RefluxLiveSummary {
  matchId: string;
  hostId: string;
  hostName: string;
  mode: RefluxMode;
  phase: RefluxPhase;
  playerCount: number;
  maxPlayers: number;
  spectatorCount: number;
  round: number;
  ended?: boolean;
  updatedAt: number;
}

export interface RefluxUserIdentity {
  id: string;
  name: string;
  avatarId: string;
}

export type RefluxClientAction =
  | { type: 'join_seat'; seatKey: string }
  | { type: 'leave_seat' }
  | { type: 'set_mode'; mode: RefluxMode }
  | { type: 'toggle_bot'; seatKey: string }
  | { type: 'set_settings'; maxIntoxSetting?: number; allowSpectatorXRay?: boolean }
  | { type: 'start_match' }
  | { type: 'reroll' }
  | { type: 'lock_in' }
  | { type: 'select_target'; targetSeatKey: string }
  | { type: 'suggest_glass'; glassIndex: 0 | 1 | 2 }
  | { type: 'play_card'; cardInstanceId: string; targetGlassIndex?: 0 | 1 | 2 }
  | { type: 'pick_glass'; glassIndex: 0 | 1 | 2 }
  | { type: 'advance' }
  | { type: 'buy_shop'; itemId: string }
  | { type: 'continue_shop' }
  | { type: 'rematch' }
  | { type: 'return_lobby' }
  | { type: 'spectate_join' }
  | { type: 'spectate_leave' };

export const REFLUX_MAX_HAND_SIZE = 5;
export const REFLUX_SOLO_HIGH_HAND_SIZE = 6;
export const REFLUX_MAX_GLASS_ABV = 99;
export const REFLUX_OVERKILL_MARGIN = 10;
export const REFLUX_REROLL_COST = 2;

export const REFLUX_BOT_ROSTER: Array<{ avatarId: string; name: string }> = [
  { avatarId: 'dusk', name: 'Dusk AI' },
  { avatarId: 'nian', name: 'Nian AI' },
  { avatarId: 'miku', name: 'Miku AI' },
  { avatarId: 'hoshino', name: 'Hoshino AI' },
  { avatarId: 'usagi', name: 'Usagi AI' },
  { avatarId: 'shizuku', name: 'Shizuku AI' },
  { avatarId: 'duolingo_owl', name: 'DuolinGà AI' },
  { avatarId: 'mochi', name: 'Mochi AI' },
  { avatarId: 'sora', name: 'Sora AI' },
  { avatarId: 'yuzu', name: 'Yuzu AI' },
];
