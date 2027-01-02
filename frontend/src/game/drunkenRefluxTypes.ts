import { WORLD_WIDTH } from '../types/board.ts';
import { assetUrl } from '../utils/assetUrl.ts';

/**
 * Coordinates of the 2.5D Pandemonium Bar Portal on the 5000x5000 map.
 * Placed in the top-right corner, safely inside the 260px boundary margin.
 */
export const PANDEMONIUM_PORTAL_X = WORLD_WIDTH - 320; // 4680
export const PANDEMONIUM_PORTAL_Y = 340;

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

export type RefluxBarRuleId =
  | 'straight'
  | 'hangover'
  | 'double_proof'
  | 'blind_offer'
  | 'soul_tax'
  | 'blood_moon';

export interface RefluxBarRuleDef {
  id: RefluxBarRuleId;
  nameVi: string;
  nameEn: string;
  descVi: string;
  descEn: string;
  icon: string;
  accentColor: string;
}

export const BAR_RULE_CATALOG: Record<RefluxBarRuleId, RefluxBarRuleDef> = {
  straight: {
    id: 'straight',
    nameVi: 'Luật Chuẩn Tửu Quán',
    nameEn: 'House Straight',
    descVi: 'Không có biến thể. Đấu sòng phẳng bằng kỹ năng chọn ly và bài gian lận.',
    descEn: 'Standard rules. Pure shot selection and deception card play.',
    icon: '🍷',
    accentColor: '#A78BFA',
  },
  hangover: {
    id: 'hangover',
    nameVi: 'Ám Ảnh Đổi Rượu',
    nameEn: 'Hangover',
    descVi: 'Mỗi lần đổi rượu cộng thêm +2 ABV ngẫu nhiên vào 1 ly khi chốt bàn.',
    descEn: 'Each reroll adds +2 bonus ABV onto a random glass on lock-in.',
    icon: '🤕',
    accentColor: '#F59E0B',
  },
  double_proof: {
    id: 'double_proof',
    nameVi: 'Nồng Độ Kép',
    nameEn: 'Double Proof',
    descVi: 'Rượu từ 7 ABV trở lên tăng thêm +3 ABV nhưng thưởng +1 xu khi uống.',
    descEn: 'Drinks with 7+ base ABV gain +3 ABV and award +1 bonus coin.',
    icon: '🔥',
    accentColor: '#F97316',
  },
  blind_offer: {
    id: 'blind_offer',
    nameVi: 'Ly Bịt Mắt',
    nameEn: 'Blind Offer',
    descVi: '1 trong 3 ly được dọn lên bị che giấu cho tới lúc mở kết quả hoặc soi ly.',
    descEn: '1 of the 3 offered drinks stays masked until resolved or peeked.',
    icon: '🕶️',
    accentColor: '#38BDF8',
  },
  soul_tax: {
    id: 'soul_tax',
    nameVi: 'Thuế Linh Hồn',
    nameEn: 'Soul Tax',
    descVi: 'Overkill thưởng +8 xu (thay vì +4), và uống Nước Suối (0 ABV) tặng 1 lá Soi Ly + 1 xu.',
    descEn: 'Overkill grants +8 bonus coins, and drinking 0-ABV Water grants Check + 1 coin.',
    icon: '⚖️',
    accentColor: '#EAB308',
  },
  blood_moon: {
    id: 'blood_moon',
    nameVi: 'Trăng Máu Địa Ngục',
    nameEn: 'Blood Moon',
    descVi: 'Tất cả ly rượu tăng +2 ABV; toàn bộ Bài Gian Lận giảm -1 độ say yêu cầu.',
    descEn: 'All glasses start +2 ABV; all Deception Cards require -1 less intoxication.',
    icon: '🩸',
    accentColor: '#F43F5E',
  },
};

export const CHAOS_BAR_RULE_IDS: RefluxBarRuleId[] = [
  'hangover',
  'double_proof',
  'blind_offer',
  'soul_tax',
  'blood_moon',
];

export type SinSoulId =
  | 'greed'
  | 'wrath'
  | 'pride'
  | 'sloth'
  | 'envy'
  | 'lust'
  | 'gluttony';

export interface SinSoulDef {
  id: SinSoulId;
  nameVi: string;
  nameEn: string;
  descVi: string;
  descEn: string;
  icon: string;
  cost: number;
  accentColor: string;
}

export const SIN_SOUL_CATALOG: Record<SinSoulId, SinSoulDef> = {
  greed: {
    id: 'greed',
    nameVi: 'Tham Lam (Greed)',
    nameEn: 'Greed Soul',
    descVi: '+2 xu thưởng sau mỗi lượt bạn sống sót.',
    descEn: 'Earn +2 bonus coins after every turn you survive.',
    icon: '💰',
    cost: 4,
    accentColor: '#FBBF24',
  },
  wrath: {
    id: 'wrath',
    nameVi: 'Phẫn Nộ (Wrath)',
    nameEn: 'Wrath Soul',
    descVi: '+2 ABV cộng thêm cho đối thủ mỗi khi đối thủ uống rượu (>0 ABV).',
    descEn: '+2 extra ABV dealt to opponent whenever they drink (>0 ABV).',
    icon: '💢',
    cost: 5,
    accentColor: '#EF4444',
  },
  pride: {
    id: 'pride',
    nameVi: 'Kiêu Ngạo (Pride)',
    nameEn: 'Pride Soul',
    descVi: 'Tăng ngay +4 Max Say và thưởng thêm +2 xu khi Overkill.',
    descEn: 'Gain +4 Max Intoxication immediately and +2 extra coins on Overkill.',
    icon: '👑',
    cost: 4,
    accentColor: '#A855F7',
  },
  sloth: {
    id: 'sloth',
    nameVi: 'Lười Biếng (Sloth)',
    nameEn: 'Sloth Soul',
    descVi: 'Giảm -1 ABV nhận vào khi bạn uống ly từ 5 ABV trở lên.',
    descEn: 'Reduce intoxication taken by 1 whenever you drink a 5+ ABV shot.',
    icon: '💤',
    cost: 4,
    accentColor: '#38BDF8',
  },
  envy: {
    id: 'envy',
    nameVi: 'Đố Kỵ (Envy)',
    nameEn: 'Envy Soul',
    descVi: 'Thêm 1 lần đổi rượu miễn phí mỗi lượt (tổng 2 lần miễn phí).',
    descEn: 'Gain +1 free drink reroll every turn (2 free rerolls total).',
    icon: '👁️',
    cost: 4,
    accentColor: '#10B981',
  },
  lust: {
    id: 'lust',
    nameVi: 'Dục Vọng (Lust)',
    nameEn: 'Lust Soul',
    descVi: 'Giảm -2 độ say yêu cầu của Nụ Hôn Trào Ngược & tặng ngay 1 lá.',
    descEn: 'Pukey Kiss requires -2 less intoxication and grants 1 copy now.',
    icon: '💋',
    cost: 5,
    accentColor: '#EC4899',
  },
  gluttony: {
    id: 'gluttony',
    nameVi: 'Phàm Ăn (Gluttony)',
    nameEn: 'Gluttony Soul',
    descVi: 'Mỗi khi sang lượt mới trong ván, tự giải -2 độ say.',
    descEn: 'Sober up by -2 intoxication at the start of every new turn.',
    icon: '🍖',
    cost: 5,
    accentColor: '#F97316',
  },
};

export const ALL_SIN_SOUL_IDS: SinSoulId[] = Object.keys(SIN_SOUL_CATALOG) as SinSoulId[];

export type RefluxKeyId = 'silver' | 'golden';
export type RefluxEndingId = 'bad' | 'normal' | 'overkill' | 'true';

export interface RefluxEndingDef {
  id: RefluxEndingId;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
  icon: string;
  accentColor: string;
}

export const REFLUX_ENDING_CATALOG: Record<RefluxEndingId, RefluxEndingDef> = {
  bad: {
    id: 'bad',
    titleVi: 'Kết Cục Say Mèm (Bad Ending)',
    titleEn: 'Blackout (Bad Ending)',
    descVi: 'Bạn đã gục ngã dưới quầy rượu của Femme Soule. Nhưng lượng cồn đã hóa thành kinh nghiệm cho lần quay lại!',
    descEn: 'You collapsed at Femme Soule’s counter. Your earned intoxication stays as permanent XP!',
    icon: '💀',
    accentColor: '#94A3B8',
  },
  normal: {
    id: 'normal',
    titleVi: 'Bậc Thầy Quán Rượu (Normal Ending)',
    titleEn: 'Tavern Survivor (Normal Ending)',
    descVi: 'Bạn vượt qua 4 màn rượu khốc liệt và giữ vững ý thức trước nữ quỷ Tửu Quán Pandemonium.',
    descEn: 'You survived 4 brutal rounds and stood tall before the Demoness of Pandemonium.',
    icon: '🥂',
    accentColor: '#38BDF8',
  },
  overkill: {
    id: 'overkill',
    titleVi: 'Cơn Thịnh Nộ Trào Ngược (Overkill Ending)',
    titleEn: 'Soul Spill (Overkill Ending)',
    descVi: 'Bạn ép Femme Soule trào linh hồn nhiều lần khiến cả quán Pandemonium chấn động!',
    descEn: 'Multiple brutal Overkills left Femme Soule spilling her soul across the tavern!',
    icon: '🔥',
    accentColor: '#F59E0B',
  },
  true: {
    id: 'true',
    titleVi: 'Nụ Hôn Chân Lý (True Ending)',
    titleEn: 'True Reflux Kiss (True Ending)',
    descVi: 'Nắm giữ đủ Chìa Bạc, Chìa Vàng và tung Nụ Hôn Trào Ngược ở Màn 4+, bạn đã giải phóng bí mật thật sự của Em Femi!',
    descEn: 'Armed with both Silver & Golden Keys and Pukey Kiss past Round 4, you unlocked Femme Soule’s true secret!',
    icon: '💋',
    accentColor: '#F43F5E',
  },
};

export interface RefluxSpectatorBet {
  spectatorId: string;
  spectatorName: string;
  team: RefluxTeam;
  amount: number;
  placedAt: number;
}

export interface RefluxBunnyLore {
  noteVi: string;
  noteEn: string;
}

export const BLACK_BUNNY_LORE_NOTES: RefluxBunnyLore[] = [
  {
    noteVi: 'Ghi chú Thỏ Đen: Vượt Màn 2 nhận Chìa Bạc, vượt Màn 3 nhận Chìa Vàng. Cánh cửa thật nằm sau Màn 4!',
    noteEn: 'Black Bunny Note: Clear Round 2 for the Silver Key, Round 3 for the Golden Key. The true door awaits after Round 4!',
  },
  {
    noteVi: 'Ghi chú Thỏ Đen: Dùng Nụ Hôn Trào Ngược ít nhất 1 lần cùng đủ 2 Chìa Khóa sẽ mở khóa True Ending!',
    noteEn: 'Black Bunny Note: Use Pukey Kiss at least once with both keys collected to unlock the True Ending!',
  },
  {
    noteVi: 'Ghi chú Thỏ Đen: Nuốt 3 Linh Hồn Thất Đại Tội trở lên giúp bạn sở hữu combo bất khả chiến bại trước Em Femi.',
    noteEn: 'Black Bunny Note: Swallowing 3+ Seven Deadly Sins Souls builds unstoppable synergies against Femme Soule.',
  },
  {
    noteVi: 'Ghi chú Thỏ Đen: Mỗi lần em Femi nhíu mày ở Luật Trăng Máu, toàn bộ Bài Gian Lận được giảm 1 độ say yêu cầu.',
    noteEn: 'Black Bunny Note: Under the Blood Moon rule, every Deception Card costs 1 less intoxication to play.',
  },
];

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
  activeBarRule: RefluxBarRuleId;
  chaosRulesEnabled: boolean;
  blindOfferIndex: 0 | 1 | 2 | null;
  sinSouls: SinSoulId[];
  sinSoulOffers: SinSoulId[];
  keysCollected: RefluxKeyId[];
  bunnyFoundThisRound: boolean;
  bunnySpot: 0 | 1 | 2;
  bunnyLoreNote: RefluxBunnyLore | null;
  bunniesFoundCount: number;
  pukeyKissUsedCount: number;
  endingId: RefluxEndingId | null;
  spectatorBets: Record<string, RefluxSpectatorBet>;
  revivesUsedThisMatch: number;
  maxGlassAbvHit: number;
  cardsPlayedCount: number;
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
  | {
      type: 'set_settings';
      maxIntoxSetting?: number;
      allowSpectatorXRay?: boolean;
      chaosRulesEnabled?: boolean;
    }
  | { type: 'start_match' }
  | { type: 'reroll' }
  | { type: 'lock_in' }
  | { type: 'select_target'; targetSeatKey: string }
  | { type: 'suggest_glass'; glassIndex: 0 | 1 | 2 }
  | { type: 'play_card'; cardInstanceId: string; targetGlassIndex?: 0 | 1 | 2 }
  | { type: 'pick_glass'; glassIndex: 0 | 1 | 2 }
  | { type: 'advance' }
  | { type: 'buy_shop'; itemId: string }
  | { type: 'buy_sin_soul'; soulId: SinSoulId }
  | { type: 'find_bunny' }
  | { type: 'claim_ending' }
  | { type: 'continue_shop' }
  | { type: 'place_bet'; team: RefluxTeam; amount: number }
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
