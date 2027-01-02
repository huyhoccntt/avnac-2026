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
    nameVi: 'Nước Lọc (Water)',
    nameEn: 'Water',
    abv: 0,
    tier: 'safe',
    color: '#7DD3FC',
    icon: '💧',
    grantsCard: 'cool_off',
  },
  peach_fizz: {
    id: 'peach_fizz',
    nameVi: 'Belphemead',
    nameEn: 'Belphemead',
    abv: 2,
    tier: 'safe',
    color: '#FBBF24',
    icon: '🍯',
    grantsCard: 'check',
  },
  demon_beer: {
    id: 'demon_beer',
    nameVi: 'Mammotreau',
    nameEn: 'Mammotreau',
    abv: 4,
    tier: 'mild',
    color: '#FB923C',
    icon: '🍺',
    grantsCard: 'double_fist',
  },
  crimson_wine: {
    id: 'crimson_wine',
    nameVi: 'Beelzebourbon',
    nameEn: 'Beelzebourbon',
    abv: 5,
    tier: 'mild',
    color: '#D97706',
    icon: '🥃',
    grantsCard: 'doping',
  },
  blood_tequila: {
    id: 'blood_tequila',
    nameVi: 'Hellquila',
    nameEn: 'Hellquila',
    abv: 7,
    tier: 'strong',
    color: '#EF4444',
    icon: '🌶️',
    grantsCard: 'demons_blessing',
  },
  lucifabsinthe: {
    id: 'lucifabsinthe',
    nameVi: 'Lucifabsinthe',
    nameEn: 'Lucifabsinthe',
    abv: 9,
    tier: 'strong',
    color: '#34D399',
    icon: '🧪',
    grantsCard: 'heaven_or_hell',
  },
  hellspirytus: {
    id: 'hellspirytus',
    nameVi: 'Hellspirytus',
    nameEn: 'Hellspirytus',
    abv: 12,
    tier: 'lethal',
    color: '#C084FC',
    icon: '🔥',
    grantsCard: 'bell_of_confusion',
  },
  soul_inferno: {
    id: 'soul_inferno',
    nameVi: 'Asmoretto',
    nameEn: 'Asmoretto',
    abv: 15,
    tier: 'lethal',
    color: '#F43F5E',
    icon: '💋',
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
    nameVi: 'Soi Ly · Check',
    nameEn: 'Check',
    descVi: 'Thắp lửa soi 1 ly rượu ẩn trên quầy (chỉ phe bạn thấy).',
    descEn: 'Light a fire to check the contents of 1 hidden glass (revealed to your team).',
    requiredIntoxication: 0,
    needsGlassTarget: true,
    accentColor: '#38BDF8',
    icon: '🔍',
  },
  resetting_shot: {
    id: 'resetting_shot',
    nameVi: 'Ly Đổi Bài · Resetting Shot',
    nameEn: 'Resetting Shot',
    descVi: 'Thay toàn bộ các lá bài khác trên tay sang bài gian lận ngẫu nhiên.',
    descEn: 'Replace all other cards in your hand with fresh random Drunken Deception cards.',
    requiredIntoxication: 1,
    needsGlassTarget: false,
    accentColor: '#2DD4BF',
    icon: '🔄',
  },
  double_fist: {
    id: 'double_fist',
    nameVi: 'Hai Tay Hai Ly · Double-Fist',
    nameEn: 'Double-Fist',
    descVi: 'Cạn liền 2 ly trong lượt này để rút cả 2 lá bài & EXP (đi thẳng vào chọn ly).',
    descEn: 'Drink 2 glasses this turn (gain both cards & XP; proceeds to Pick a Shot).',
    requiredIntoxication: 2,
    needsGlassTarget: false,
    accentColor: '#F59E0B',
    icon: '🍻',
  },
  demons_blessing: {
    id: 'demons_blessing',
    nameVi: 'Phước Lành Quỷ · Demon\'s Blessing',
    nameEn: "Demon's Blessing",
    descVi: 'Nhân đôi nồng độ ABV của 1 ly trên quầy (tối đa 99 ABV).',
    descEn: "Double 1 shot glass's ABV (capped at 99 ABV).",
    requiredIntoxication: 3,
    needsGlassTarget: true,
    accentColor: '#F97316',
    icon: '✨',
  },
  doping: {
    id: 'doping',
    nameVi: 'Gan Ác Quỷ · Doping',
    nameEn: 'Doping',
    descVi: "Kích hoạt Demon's Liver: giảm một nửa độ say nhận trong lượt này.",
    descEn: "Grants Demon's Liver: halve intoxication taken this turn.",
    requiredIntoxication: 3,
    needsGlassTarget: false,
    accentColor: '#22C55E',
    icon: '🛡️',
  },
  cool_off: {
    id: 'cool_off',
    nameVi: 'Giải Rượu · Cool Off',
    nameEn: 'Cool Off',
    descVi: 'Hạ -6 độ say hiện tại nhưng giảm vĩnh viễn -2 giới hạn chịu đựng.',
    descEn: 'Lower current intoxication by 6, permanently reduce max limit by 2.',
    requiredIntoxication: 4,
    needsGlassTarget: false,
    accentColor: '#06B6D4',
    icon: '🧊',
  },
  breakthrough: {
    id: 'breakthrough',
    nameVi: 'Đập Ly · Breakthrough',
    nameEn: 'Breakthrough',
    descVi: 'Đập vỡ 1 ly: bạn bỏ qua không uống, đối thủ vẫn phải cạn ly còn lại!',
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
    descVi: 'Tung xu 50/50 biến 1 ly thành Water (0) hoặc Asmoretto (15 ABV).',
    descEn: 'Flip a coin (50/50) to turn 1 glass into Water (0) or Asmoretto (15 ABV).',
    requiredIntoxication: 4,
    needsGlassTarget: true,
    accentColor: '#C084FC',
    icon: '🪙',
  },
  bell_of_confusion: {
    id: 'bell_of_confusion',
    nameVi: 'Chuông Hỗn Loạn · Bell of Confusion',
    nameEn: 'Bell of Confusion',
    descVi: 'Rung chuông mê hoặc ép đối thủ phải uống liền 2 ly còn lại.',
    descEn: 'Ring the bell to force your opponent to drink 2 remaining glasses this turn.',
    requiredIntoxication: 5,
    needsGlassTarget: false,
    accentColor: '#EC4899',
    icon: '🔔',
  },
  pukey_kiss: {
    id: 'pukey_kiss',
    nameVi: 'Nụ Hôn Trào Ngược · Pukey Kiss',
    nameEn: 'Pukey Kiss',
    descVi: 'Chuyển thẳng toàn bộ độ say của bạn lượt này sang cho Femme / đối thủ!',
    descEn: 'Transfer all intoxication you would take this turn straight onto your opponent!',
    requiredIntoxication: 8,
    needsGlassTarget: false,
    accentColor: '#F43F5E',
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
    nameVi: 'Straight · Luật Chuẩn',
    nameEn: 'Straight',
    descVi: 'Không có mưu kế. Đấu sòng phẳng bằng cách đọc chai rượu và đánh bài gian lận.',
    descEn: 'Standard rules. Win through shot math and Drunken Deception cards.',
    icon: '🍷',
    accentColor: '#D4A373',
  },
  hangover: {
    id: 'hangover',
    nameVi: 'Hangover · Ám Ảnh Đổi Rượu',
    nameEn: 'Hangover',
    descVi: 'Mỗi lần Change (đổi rượu) cộng thêm +2 ABV ngẫu nhiên vào 1 ly khi chốt bàn.',
    descEn: 'Each reroll adds +2 bonus ABV onto a hidden shot glass on Lock In.',
    icon: '🤕',
    accentColor: '#F59E0B',
  },
  double_proof: {
    id: 'double_proof',
    nameVi: 'Double · Gấp Bội Nồng Độ',
    nameEn: 'Double',
    descVi: 'Rượu từ 7 ABV trở lên tăng thêm +3 ABV nhưng thưởng +1 xu khi uống.',
    descEn: 'Drinks with 7+ base ABV gain +3 ABV and award +1 bonus coin.',
    icon: '🔥',
    accentColor: '#F97316',
  },
  blind_offer: {
    id: 'blind_offer',
    nameVi: 'Blind Pour · Rót Bịt Mắt',
    nameEn: 'Blind Pour',
    descVi: '1 trong 3 chai rượu trên quầy bị che giấu tới khi mở kết quả hoặc soi ly.',
    descEn: '1 of the 3 offered bottles stays shrouded until resolved or peeked.',
    icon: '🕶️',
    accentColor: '#38BDF8',
  },
  soul_tax: {
    id: 'soul_tax',
    nameVi: 'Soul Tax · Thuế Linh Hồn',
    nameEn: 'Soul Tax',
    descVi: 'Overkill thưởng +8 xu (thay vì +4), và uống Water (0 ABV) tặng 1 lá Check + 1 xu.',
    descEn: 'Overkill grants +8 bonus coins, and drinking Water (0 ABV) grants Check + 1 coin.',
    icon: '⚖️',
    accentColor: '#EAB308',
  },
  blood_moon: {
    id: 'blood_moon',
    nameVi: 'Last Call · Trăng Máu',
    nameEn: 'Last Call',
    descVi: 'Tất cả ly rượu tăng +2 ABV; toàn bộ Bài Gian Lận giảm -1 độ say yêu cầu.',
    descEn: 'All glasses start +2 ABV; all Drunken Deception cards require -1 less intoxication.',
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
    nameVi: 'Greedy Soul · Linh Hồn Tham Lam',
    nameEn: 'Greedy Soul',
    descVi: '+2 xu thưởng sau mỗi lượt bạn sống sót.',
    descEn: 'Earn +2 bonus coins after every turn you survive.',
    icon: '💰',
    cost: 4,
    accentColor: '#FBBF24',
  },
  wrath: {
    id: 'wrath',
    nameVi: 'Wrathful Soul · Linh Hồn Phẫn Nộ',
    nameEn: 'Wrathful Soul',
    descVi: '+2 ABV cộng thêm cho đối thủ mỗi khi đối thủ uống rượu (>0 ABV).',
    descEn: '+2 extra ABV dealt to opponent whenever they drink (>0 ABV).',
    icon: '💢',
    cost: 5,
    accentColor: '#EF4444',
  },
  pride: {
    id: 'pride',
    nameVi: 'Prideful Soul · Linh Hồn Kiêu Ngạo',
    nameEn: 'Prideful Soul',
    descVi: 'Tăng ngay +4 Max Say và thưởng thêm +2 xu khi Overkill.',
    descEn: 'Gain +4 Max Intoxication immediately and +2 extra coins on Overkill.',
    icon: '👑',
    cost: 4,
    accentColor: '#C084FC',
  },
  sloth: {
    id: 'sloth',
    nameVi: 'Slothful Soul · Linh Hồn Lười Biếng',
    nameEn: 'Slothful Soul',
    descVi: 'Giảm -1 ABV nhận vào khi bạn uống ly từ 5 ABV trở lên.',
    descEn: 'Reduce intoxication taken by 1 whenever you drink a 5+ ABV shot.',
    icon: '💤',
    cost: 4,
    accentColor: '#38BDF8',
  },
  envy: {
    id: 'envy',
    nameVi: 'Envious Soul · Linh Hồn Đố Kỵ',
    nameEn: 'Envious Soul',
    descVi: 'Thêm 1 lần Change (đổi rượu) miễn phí mỗi lượt (tổng 2 lần miễn phí).',
    descEn: 'Gain +1 free Change reroll every turn (2 free rerolls total).',
    icon: '👁️',
    cost: 4,
    accentColor: '#34D399',
  },
  lust: {
    id: 'lust',
    nameVi: 'Lustful Soul · Linh Hồn Dục Vọng',
    nameEn: 'Lustful Soul',
    descVi: 'Giảm -2 độ say yêu cầu của Pukey Kiss & tặng ngay 1 lá.',
    descEn: 'Pukey Kiss requires -2 less intoxication and grants 1 copy now.',
    icon: '💋',
    cost: 5,
    accentColor: '#F43F5E',
  },
  gluttony: {
    id: 'gluttony',
    nameVi: 'Gluttonous Soul · Linh Hồn Phàm Ăn',
    nameEn: 'Gluttonous Soul',
    descVi: 'Mỗi khi sang lượt mới trong ván, tự giải -2 độ say.',
    descEn: 'Sober up by -2 intoxication at the start of every new turn.',
    icon: '🍖',
    cost: 5,
    accentColor: '#FB923C',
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
    titleVi: 'COCYTUS · Ngọn Nến Tắt',
    titleEn: 'COCYTUS (Bad Ending)',
    descVi: 'Tất cả nến linh hồn đã tắt lịm và bạn gục ngã dưới quầy rượu của Femme Soule. Nhưng độ say đã hóa thành LEVEL vĩnh viễn cho lần trở lại!',
    descEn: 'Every candle went out at Femme Soule’s bar. Your earned intoxication stays as permanent player LEVEL!',
    icon: '💀',
    accentColor: '#94A3B8',
  },
  normal: {
    id: 'normal',
    titleVi: 'RIVEDER LE STELLE · Rời Khỏi Địa Ngục',
    titleEn: 'RIVEDER LE STELLE (Normal Ending)',
    descVi: 'Bạn đứng vững qua 4 màn rượu khốc liệt và bước qua cánh cửa nhìn lại bầu trời sao khỏi Pandemonium.',
    descEn: 'You stood tall past 4 showdowns and stepped out of Pandemonium to see the stars once more.',
    icon: '✨',
    accentColor: '#38BDF8',
  },
  overkill: {
    id: 'overkill',
    titleVi: 'LUSSURIA · Cơn Say Trào Linh Hồn',
    titleEn: 'LUSSURIA (Overkill Ending)',
    descVi: 'Những cú Overkill tàn khốc khiến Femme Soule trào cả linh hồn và cánh cửa phòng bí mật sau quầy bar bật mở!',
    descEn: 'Brutal Overkills pushed Femme Soule beyond her limit, opening the private door behind the bar!',
    icon: '🔥',
    accentColor: '#F59E0B',
  },
  true: {
    id: 'true',
    titleVi: 'GODDESS REGAINED · Mảnh Nữ Thần',
    titleEn: 'GODDESS REGAINED (True Ending)',
    descVi: 'Mang đủ Silver Key, Golden Key và tung Pukey Kiss ở Màn 4+, bạn đã giành lại Mảnh Nữ Thần và phá giải lời nguyền của Femme Soule!',
    descEn: 'With both Silver & Golden Keys and Pukey Kiss past Round 4, you claimed the Goddess Fragment and unlocked the true secret!',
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
    noteVi: 'Ghi chú Black Bunny: Vượt Màn 2 soi gương nhận Silver Key, vượt Màn 3 nhận Golden Key. Cánh cửa thật mở sau Màn 4!',
    noteEn: 'Black Bunny Note: Clear Round 2 for the Silver Key, Round 3 for the Golden Key. The true door opens after Round 4!',
  },
  {
    noteVi: 'Ghi chú Black Bunny: Uống Asmoretto để rút Pukey Kiss — dùng ít nhất 1 lần cùng đủ 2 chìa khóa sẽ mở GODDESS REGAINED!',
    noteEn: 'Black Bunny Note: Drink Asmoretto to draw Pukey Kiss — play it once with both keys to unlock GODDESS REGAINED!',
  },
  {
    noteVi: 'Ghi chú Black Bunny: Đẩy Femme vượt +10 trên mức tối đa là Overkill — thưởng đậm xu và mở lối LUSSURIA.',
    noteEn: 'Black Bunny Note: Pushing Femme 10+ over her limit scores an Overkill — extra coins and the LUSSURIA route.',
  },
  {
    noteVi: "Ghi chú Black Bunny: Khi Femme's Deception đổi sang Last Call, toàn bộ Bài Gian Lận được giảm 1 độ say yêu cầu.",
    noteEn: "Black Bunny Note: Under Femme's Deception: Last Call, every Drunken Deception card needs 1 less intoxication.",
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
