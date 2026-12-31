import { IdleAnimationKind } from '../types/board';

export interface IdleVariantMeta {
  id: IdleAnimationKind;
  label: string;
  shortLabel: string;
  durationMs: number;
  cssClass: string;
}

/**
 * 10 anime-game-inspired grounded idle animation states (inspired by Arknights & Blue Archive dorm chibis).
 * Feet remain planted on the board with expressive posture shifts, pose swaps, and comic emotes instead of rubbery bouncing.
 */
export const IDLE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'calmBreathe',
    label: 'Đứng lắc lư nhẹ',
    shortLabel: 'Lắc lư nhẹ',
    durationMs: 4200,
    cssClass: 'animate-anime-breathe',
  },
  {
    id: 'handsOnHips',
    label: 'Chống nạnh tự tin',
    shortLabel: 'Chống nạnh',
    durationMs: 4200,
    cssClass: 'animate-anime-hips',
  },
  {
    id: 'scratchHead',
    label: 'Gãi đầu suy nghĩ',
    shortLabel: 'Gãi đầu',
    durationMs: 3900,
    cssClass: 'animate-anime-scratch',
  },
  {
    id: 'stretchYawn',
    label: 'Vươn vai thư giãn',
    shortLabel: 'Vươn vai',
    durationMs: 4100,
    cssClass: 'animate-anime-stretch',
  },
  {
    id: 'daydream',
    label: 'Thả hồn mơ màng',
    shortLabel: 'Mơ màng',
    durationMs: 4600,
    cssClass: 'animate-anime-daydream',
  },
  {
    id: 'humMusic',
    label: 'Ngâm nga vui vẻ',
    shortLabel: 'Ngâm nga',
    durationMs: 3800,
    cssClass: 'animate-anime-hum',
  },
  {
    id: 'inspectBoard',
    label: 'Chăm chú xem bài',
    shortLabel: 'Xem bài',
    durationMs: 3700,
    cssClass: 'animate-anime-inspect',
  },
  {
    id: 'shyFidget',
    label: 'Ngại ngùng lắc nhẹ',
    shortLabel: 'Ngại ngùng',
    durationMs: 3600,
    cssClass: 'animate-anime-shy',
  },
  {
    id: 'dozeOff',
    label: 'Gà gật buồn ngủ',
    shortLabel: 'Gà gật',
    durationMs: 4800,
    cssClass: 'animate-anime-doze',
  },
  {
    id: 'smugNod',
    label: 'Gật gù đắc ý',
    shortLabel: 'Gật gù',
    durationMs: 3500,
    cssClass: 'animate-anime-nod',
  },
  {
    id: 'angry',
    label: 'Tức giận bốc khói',
    shortLabel: 'Tức giận',
    durationMs: 3600,
    cssClass: 'animate-anime-angry',
  },
];

export const FEMME_SOUL_DRINK_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'sipDrink',
    label: 'Nhấp rượu thư giãn',
    shortLabel: 'Nhấp rượu',
    durationMs: 3800,
    cssClass: 'animate-anime-sip',
  },
  {
    id: 'tipsySway',
    label: 'Ngà ngà say lắc lư',
    shortLabel: 'Ngà ngà',
    durationMs: 3600,
    cssClass: 'animate-anime-tipsy',
  },
  {
    id: 'drunkStagger',
    label: 'Say xỉn lảo đảo',
    shortLabel: 'Say xỉn',
    durationMs: 3200,
    cssClass: 'animate-anime-drunk',
  },
  {
    id: 'skullCoin',
    label: 'Tung xu đầu lâu',
    shortLabel: 'Tung xu',
    durationMs: 3400,
    cssClass: 'animate-anime-coin',
  },
];

export const MIN_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'waveHello',
    label: 'Vẫy chào ngọt ngào',
    shortLabel: 'Vẫy chào',
    durationMs: 3600,
    cssClass: 'animate-anime-wave-hello',
  },
  {
    id: 'joyHop',
    label: 'Nhún nhảy vui vẻ',
    shortLabel: 'Nhún nhảy',
    durationMs: 3400,
    cssClass: 'animate-anime-joy-hop',
  },
  {
    id: 'sadPout',
    label: 'Mếu máo nũng nịu',
    shortLabel: 'Mếu máo',
    durationMs: 4000,
    cssClass: 'animate-anime-sad-pout',
  },
];

export const USAGI_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'usagiYaha',
    label: 'Yaha! Phấn khích',
    shortLabel: 'Yaha!',
    durationMs: 3200,
    cssClass: 'animate-anime-usagi-yaha',
  },
  {
    id: 'usagiSquish',
    label: 'Tan chảy bánh mochi',
    shortLabel: 'Tan chảy',
    durationMs: 4400,
    cssClass: 'animate-anime-usagi-squish',
  },
];

export const TOMATO_BOY_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  { id: 'tomatoSleep', label: 'Cà chua ngủ gật', shortLabel: 'Ngủ gật', durationMs: 4600, cssClass: 'animate-tomato-sleep' },
  { id: 'tomatoThumbsUp', label: 'Cà chua đồng ý', shortLabel: 'Đồng ý', durationMs: 3000, cssClass: 'animate-tomato-thumbs-up' },
  { id: 'tomatoCry', label: 'Cà chua khóc nhè', shortLabel: 'Khóc nhè', durationMs: 3400, cssClass: 'animate-tomato-cry' },
  { id: 'tomatoSassy', label: 'Cà chua cà khịa', shortLabel: 'Cà khịa', durationMs: 2600, cssClass: 'animate-tomato-sassy' },
  { id: 'tomatoFlex', label: 'Cà chua khoe cơ', shortLabel: 'Khoe cơ', durationMs: 3600, cssClass: 'animate-tomato-flex' },
  { id: 'tomatoDrool', label: 'Cà chua thèm ăn', shortLabel: 'Thèm ăn', durationMs: 3200, cssClass: 'animate-tomato-drool' },
];


export const OWL_CAT_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'owlPaperBag',
    label: 'Đội túi giấy tinh nghịch',
    shortLabel: 'Túi giấy',
    durationMs: 3800,
    cssClass: 'animate-anime-owl-bag',
  },
  {
    id: 'owlFoodBowl',
    label: 'Gõ bát đòi ăn',
    shortLabel: 'Đòi ăn',
    durationMs: 3600,
    cssClass: 'animate-anime-owl-bowl',
  },
  {
    id: 'owlBellyUp',
    label: 'Ngửa bụng ăn vạ',
    shortLabel: 'Ngửa bụng',
    durationMs: 4200,
    cssClass: 'animate-anime-owl-belly',
  },
  {
    id: 'owlLoveHeart',
    label: 'Thả tim dễ thương',
    shortLabel: 'Thả tim',
    durationMs: 3600,
    cssClass: 'animate-anime-owl-love',
  },
  {
    id: 'owlCryFlood',
    label: 'Khóc ngập lụt không ngừng',
    shortLabel: 'Khóc lụt',
    durationMs: 9000,
    cssClass: 'animate-anime-owl-cry',
  },
];

export const V1_LARVA_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'v1Robot',
    label: 'Hóa dạng Robot chiến đấu',
    shortLabel: 'Dạng Robot',
    durationMs: 3800,
    cssClass: 'animate-anime-v1-robot',
  },
  {
    id: 'v1Cry',
    label: 'Khóc lóc nức nở',
    shortLabel: 'Khóc lóc',
    durationMs: 4200,
    cssClass: 'animate-anime-v1-cry',
  },
  {
    id: 'larvaGasp',
    label: 'Giật mình lố lăng',
    shortLabel: 'Giật mình',
    durationMs: 3400,
    cssClass: 'animate-anime-larva-gasp',
  },
];

const LEGACY_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'owlFlop',
    label: 'Lăn đùng',
    shortLabel: 'Lăn đùng',
    durationMs: 4200,
    cssClass: 'animate-anime-owl-flop',
  },
  {
    id: 'owlStare',
    label: 'Trừng mắt cú mèo',
    shortLabel: 'Trừng mắt',
    durationMs: 3800,
    cssClass: 'animate-anime-owl-stare',
  },
  {
    id: 'larvaWiggle',
    label: 'Hóa dạng Robot',
    shortLabel: 'Dạng Robot',
    durationMs: 3200,
    cssClass: 'animate-anime-v1-robot',
  },
];

export const HERSTAM_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'herstamBow',
    label: 'Nơ hồng lè lưỡi',
    shortLabel: 'Lè lưỡi',
    durationMs: 3600,
    cssClass: 'animate-anime-herstam-bow',
  },
  {
    id: 'herstamSaiyan',
    label: 'Hóa Siêu Saiyan gào thét',
    shortLabel: 'Siêu Saiyan',
    durationMs: 3400,
    cssClass: 'animate-anime-herstam-saiyan',
  },
  {
    id: 'herstamFairy',
    label: 'Tiên nữ đũa phép',
    shortLabel: 'Tiên nữ',
    durationMs: 3800,
    cssClass: 'animate-anime-herstam-fairy',
  },
  {
    id: 'herstamNerd',
    label: 'Mọt sách "Thật ra thì..."',
    shortLabel: 'Mọt sách',
    durationMs: 3800,
    cssClass: 'animate-anime-herstam-nerd',
  },
  {
    id: 'herstamSip',
    label: 'Hút ống hút sảng khoái',
    shortLabel: 'Hút trà',
    durationMs: 3600,
    cssClass: 'animate-anime-herstam-sip',
  },
];

export const RUKIA_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'rukiaSeductive',
    label: 'Quyến rũ · Đồ ngủ hồng',
    shortLabel: 'Quyến rũ',
    durationMs: 4800,
    cssClass: 'animate-anime-rukia-seductive',
  },
  {
    id: 'rukiaIceDance',
    label: 'Sơ Vũ · Nguyệt Bạch',
    shortLabel: 'Băng tuyết',
    durationMs: 4000,
    cssClass: 'animate-anime-rukia-ice',
  },
  {
    id: 'rukiaChappy',
    label: 'Vẽ thỏ Chappy',
    shortLabel: 'Vẽ thỏ',
    durationMs: 3800,
    cssClass: 'animate-anime-rukia-chappy',
  },
];

export const TIEU_DAT_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'tieuDatIris',
    label: 'Hương Hoa Diên Vĩ',
    shortLabel: 'Diên Vĩ',
    durationMs: 4200,
    cssClass: 'animate-anime-tieudat-iris',
  },
  {
    id: 'tieuDatSmirk',
    label: 'Ánh nhìn chiều chuộng',
    shortLabel: 'Mỉm cười',
    durationMs: 3800,
    cssClass: 'animate-anime-tieudat-smirk',
  },
  {
    id: 'tieuDatJacket',
    label: 'Chỉnh cổ áo lịch lãm',
    shortLabel: 'Lịch lãm',
    durationMs: 3600,
    cssClass: 'animate-anime-tieudat-jacket',
  },
];

export const MAIN_NU_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'mainNuTwirl',
    label: 'Xoay váy dịu dàng',
    shortLabel: 'Xoay váy',
    durationMs: 4000,
    cssClass: 'animate-anime-mainnu-twirl',
  },
  {
    id: 'mainNuBloom',
    label: 'Nụ cười tỏa nắng',
    shortLabel: 'Tỏa nắng',
    durationMs: 3800,
    cssClass: 'animate-anime-mainnu-bloom',
  },
  {
    id: 'mainNuHeart',
    label: 'Nhịp tim ngọt ngào',
    shortLabel: 'Nhịp tim',
    durationMs: 3800,
    cssClass: 'animate-anime-mainnu-heart',
  },
];

export const MIKU_SIGNATURE_VARIANTS: IdleVariantMeta[] = [
  {
    id: 'mikuHeart',
    label: 'Thả tim · Thỏ hồng',
    shortLabel: 'Thả tim',
    durationMs: 4000,
    cssClass: 'animate-anime-miku-heart',
  },
  {
    id: 'mikuDonut',
    label: 'Ăn Donut tinh nghịch',
    shortLabel: 'Ăn Donut',
    durationMs: 3800,
    cssClass: 'animate-anime-miku-donut',
  },
  {
    id: 'mikuExcited',
    label: 'Nhảy phấn khích ><',
    shortLabel: 'Phấn khích',
    durationMs: 3600,
    cssClass: 'animate-anime-miku-excited',
  },
  {
    id: 'mikuTease',
    label: 'Cười tinh nghịch :p',
    shortLabel: 'Tinh nghịch',
    durationMs: 3600,
    cssClass: 'animate-anime-miku-tease',
  },
];

const ALL_IDLE_VARIANTS: IdleVariantMeta[] = [
  ...IDLE_VARIANTS,
  ...FEMME_SOUL_DRINK_VARIANTS,
  ...MIN_SIGNATURE_VARIANTS,
  ...USAGI_SIGNATURE_VARIANTS,
  ...TOMATO_BOY_SIGNATURE_VARIANTS,
  ...OWL_CAT_SIGNATURE_VARIANTS,
  ...V1_LARVA_SIGNATURE_VARIANTS,
  ...HERSTAM_SIGNATURE_VARIANTS,
  ...RUKIA_SIGNATURE_VARIANTS,
  ...TIEU_DAT_SIGNATURE_VARIANTS,
  ...MAIN_NU_SIGNATURE_VARIANTS,
  ...MIKU_SIGNATURE_VARIANTS,
  ...LEGACY_SIGNATURE_VARIANTS,
];

export function getIdleMeta(kind: IdleAnimationKind | undefined): IdleVariantMeta {
  return ALL_IDLE_VARIANTS.find((v) => v.id === kind) ?? IDLE_VARIANTS[0];
}

export interface PersonalityAngryProfile {
  cssClass: string;
  moodLabelVi: string;
  moodLabelEn: string;
  isHumanoidFace: boolean;
  accentGlow: string;
}

/**
 * Personality-tailored universal "Tức giận" (Angry) animation resolver.
 * Each character expresses anger according to their personality instead of a generic shake.
 */
export function getAngryAnimationForCharacter(avatarId?: string): PersonalityAngryProfile {
  switch (avatarId) {
    case 'hoshino':
      return {
        cssClass: 'animate-angry-hoshino-pout',
        moodLabelVi: 'Hoshino giận dỗi (Nạp VIP đi!)',
        moodLabelEn: 'Hoshino Tactical Pout!',
        isHumanoidFace: true,
        accentGlow: 'rgba(236, 72, 153, 0.5)',
      };
    case 'mochi':
      return {
        cssClass: 'animate-angry-mochi-hiss',
        moodLabelVi: 'Mochi xù tai mèo!',
        moodLabelEn: 'Mochi Neko Puff!',
        isHumanoidFace: true,
        accentGlow: 'rgba(244, 114, 182, 0.5)',
      };
    case 'sora':
      return {
        cssClass: 'animate-angry-sora-storm',
        moodLabelVi: 'Sora nổi mây sấm!',
        moodLabelEn: 'Sora Thundercloud!',
        isHumanoidFace: true,
        accentGlow: 'rgba(56, 189, 248, 0.5)',
      };
    case 'yuzu':
      return {
        cssClass: 'animate-angry-yuzu-hex',
        moodLabelVi: 'Yuzu tung phép sét!',
        moodLabelEn: 'Yuzu Starburst Hex!',
        isHumanoidFace: true,
        accentGlow: 'rgba(168, 85, 247, 0.55)',
      };
    case 'kuro':
      return {
        cssClass: 'animate-angry-kuro-fox',
        moodLabelVi: 'Kuro xù đuôi cáo!',
        moodLabelEn: 'Kuro Kitsune Glare!',
        isHumanoidFace: true,
        accentGlow: 'rgba(59, 130, 246, 0.5)',
      };
    case 'pudding':
      return {
        cssClass: 'animate-angry-pudding-wobble',
        moodLabelVi: 'Pudding rung bần bật!',
        moodLabelEn: 'Pudding Caramel Shake!',
        isHumanoidFace: false,
        accentGlow: 'rgba(245, 158, 11, 0.55)',
      };
    case 'v1_ultra_kill':
      return {
        cssClass: 'animate-angry-v1-gunfire',
        moodLabelVi: 'Hóa Robot xả súng!',
        moodLabelEn: 'Robot Gunfire!',
        isHumanoidFace: false,
        accentGlow: 'rgba(239, 68, 68, 0.55)',
      };
    case 'owl_black_cat':
      return {
        cssClass: 'animate-angry-cat-puff',
        moodLabelVi: 'Xù lông khè dữ!',
        moodLabelEn: 'Puffed-Up Hiss!',
        isHumanoidFace: false,
        accentGlow: 'rgba(220, 38, 38, 0.4)',
      };
    case 'nian':
      return {
        cssClass: 'animate-angry-nian-stomp',
        moodLabelVi: 'Dậm chân nổi lửa!',
        moodLabelEn: 'Fiery Stomp!',
        isHumanoidFace: true,
        accentGlow: 'rgba(234, 88, 12, 0.45)',
      };
    case 'dusk':
      return {
        cssClass: 'animate-angry-dusk-glare',
        moodLabelVi: 'Lườm lạnh khó chịu',
        moodLabelEn: 'Cold Ink Glare',
        isHumanoidFace: true,
        accentGlow: 'rgba(20, 184, 166, 0.45)',
      };
    case 'femme_soul':
      return {
        cssClass: 'animate-angry-femme-scowl',
        moodLabelVi: 'Lạnh lùng sát khí',
        moodLabelEn: 'Gothic Scowl',
        isHumanoidFace: true,
        accentGlow: 'rgba(219, 39, 119, 0.5)',
      };
    case 'min':
      return {
        cssClass: 'animate-angry-min-pout',
        moodLabelVi: 'Phồng má giận dỗi!',
        moodLabelEn: 'Puffed-Cheek Pout!',
        isHumanoidFace: true,
        accentGlow: 'rgba(244, 114, 182, 0.45)',
      };
    case 'usagi':
      return {
        cssClass: 'animate-angry-usagi-feral',
        moodLabelVi: 'URA! Nhảy điên cuồng!',
        moodLabelEn: 'URA! Wild Hop!',
        isHumanoidFace: false,
        accentGlow: 'rgba(245, 158, 11, 0.45)',
      };
    case 'usagi_lady':
      return {
        cssClass: 'animate-angry-usagi-lady-duo',
        moodLabelVi: 'Cả hai cùng hậm hực!',
        moodLabelEn: 'Grumpy Duo!',
        isHumanoidFace: false,
        accentGlow: 'rgba(236, 72, 153, 0.45)',
      };
    case 'tomato_boy':
      return {
        cssClass: 'animate-tomato-angry',
        moodLabelVi: 'Cà chua phồng má nổi cáu!',
        moodLabelEn: 'Puffed-Up Tomato!',
        isHumanoidFace: false,
        accentGlow: 'rgba(239, 41, 41, 0.4)',
      };
    case 'nian_bean':
      return {
        cssClass: 'animate-angry-bean-chomp',
        moodLabelVi: 'Nhảy húc đầu gầm gừ!',
        moodLabelEn: 'Fierce Bean Chomp!',
        isHumanoidFace: false,
        accentGlow: 'rgba(232, 93, 74, 0.45)',
      };
    case 'mini_nian_bean':
      return {
        cssClass: 'animate-angry-mini-puff',
        moodLabelVi: 'Phồng người tức tối!',
        moodLabelEn: 'Squeaky Puff!',
        isHumanoidFace: false,
        accentGlow: 'rgba(232, 93, 74, 0.4)',
      };
    case 'dusk_bean':
      return {
        cssClass: 'animate-angry-dusk-sulk',
        moodLabelVi: 'Hậm hực bẹp dúm',
        moodLabelEn: 'Grumpy Ink Sulk',
        isHumanoidFace: false,
        accentGlow: 'rgba(20, 184, 166, 0.4)',
      };
    case 'mini_dusk_bean':
      return {
        cssClass: 'animate-angry-mini-sulk',
        moodLabelVi: 'Quẫy đuôi hờn dỗi',
        moodLabelEn: 'Grumpy Tail Slap',
        isHumanoidFace: false,
        accentGlow: 'rgba(20, 184, 166, 0.35)',
      };
    case 'herstam':
      return {
        cssClass: 'animate-angry-herstam-rage',
        moodLabelVi: 'Nhăn mặt cáu kỉnh cực mạnh!',
        moodLabelEn: 'Furious Hamster Scowl!',
        isHumanoidFace: false,
        accentGlow: 'rgba(245, 158, 11, 0.5)',
      };
    case 'rukia':
      return {
        cssClass: 'animate-angry-rukia-frost',
        moodLabelVi: 'Lạnh lùng sát khí Băng Tuyết!',
        moodLabelEn: 'Shinigami Frost Glare!',
        isHumanoidFace: true,
        accentGlow: 'rgba(124, 58, 237, 0.48)',
      };
    case 'tieu_dat':
      return {
        cssClass: 'animate-angry-tieudat-cold',
        moodLabelVi: 'Ánh mắt lạnh sắc bén',
        moodLabelEn: 'Sharp Protective Glare',
        isHumanoidFace: true,
        accentGlow: 'rgba(79, 70, 229, 0.5)',
      };
    case 'main_nu':
      return {
        cssClass: 'animate-angry-mainnu-pout',
        moodLabelVi: 'Giận dỗi phồng má nhẹ',
        moodLabelEn: 'Sweet Hurt Pout',
        isHumanoidFace: true,
        accentGlow: 'rgba(236, 72, 153, 0.45)',
      };
    case 'miku':
      return {
        cssClass: 'animate-angry-miku-pout',
        moodLabelVi: 'Phồng má dựng tai thỏ!',
        moodLabelEn: 'Bunny Ear Pout!',
        isHumanoidFace: true,
        accentGlow: 'rgba(236, 72, 153, 0.5)',
      };
    default:
      return {
        cssClass: 'animate-anime-angry',
        moodLabelVi: 'Tức giận!',
        moodLabelEn: 'Angry!',
        isHumanoidFace: false,
        accentGlow: 'rgba(220, 38, 38, 0.4)',
      };
  }
}

/**
 * Universal rule: every character (current and future) MUST include the "angry" (Tức giận) pose.
 */
function ensureUniversalAngryVariant(list: IdleVariantMeta[]): IdleVariantMeta[] {
  if (list.some((v) => v.id === 'angry')) return list;
  const angryMeta = IDLE_VARIANTS.find((v) => v.id === 'angry');
  if (!angryMeta) return list;
  return [...list, angryMeta];
}

/**
 * Returns the tailored idle menu for a given character.
 * Femme Soule, Min, Usagi, Owl Black Cat, and V1 Ultra Kill feature their signature pose suites up front,
 * and EVERY character automatically includes the universal "angry" ("Tức giận") animation.
 */
export function getIdleVariantsForCharacter(avatarId?: string): IdleVariantMeta[] {
  const pickCompanions = (ids: IdleAnimationKind[]) =>
    ids
      .map((id) => IDLE_VARIANTS.find((v) => v.id === id))
      .filter((v): v is IdleVariantMeta => Boolean(v));

  if (avatarId === 'femme_soul') {
    return ensureUniversalAngryVariant([
      ...FEMME_SOUL_DRINK_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'handsOnHips', 'humMusic', 'daydream', 'dozeOff']),
    ]);
  }
  if (avatarId === 'min') {
    return ensureUniversalAngryVariant([
      ...MIN_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'handsOnHips', 'scratchHead', 'humMusic', 'daydream', 'dozeOff']),
    ]);
  }
  if (avatarId === 'usagi') {
    return ensureUniversalAngryVariant([
      ...USAGI_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'scratchHead', 'humMusic', 'handsOnHips', 'dozeOff', 'daydream', 'shyFidget']),
    ]);
  }
  if (avatarId === 'tomato_boy') {
    return ensureUniversalAngryVariant([
      ...TOMATO_BOY_SIGNATURE_VARIANTS,
      ...pickCompanions(['calmBreathe']),
    ]);
  }
  if (avatarId === 'owl_black_cat') {
    // Removed owlFlop (lăn đùng), inspectBoard (xem bài), shyFidget (ngại ngùng), smugNod (gật gù)
    // Replaced with the user's LINE sticker poses: Paper Bag, Food Bowl, Belly-Up, Love Heart, Infinite Cry Flood + Puffed Angry & Lazy Sleep
    return ensureUniversalAngryVariant([
      ...OWL_CAT_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'dozeOff']),
    ]);
  }
  if (avatarId === 'v1_ultra_kill') {
    // Replaced larvaWiggle -> v1Robot (combat robot), replaced daydream -> v1Cry (crying),
    // angry -> shooting robot, handsOnHips -> standing upright, scratchHead -> standing 1-hand scratch, dozeOff -> belly-down sleep
    return ensureUniversalAngryVariant([
      ...V1_LARVA_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'handsOnHips', 'scratchHead', 'humMusic', 'smugNod', 'dozeOff']),
    ]);
  }
  if (avatarId === 'herstam') {
    return ensureUniversalAngryVariant([
      ...HERSTAM_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'shyFidget', 'smugNod', 'scratchHead', 'dozeOff']),
    ]);
  }
  if (avatarId === 'rukia') {
    return ensureUniversalAngryVariant([
      ...RUKIA_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'handsOnHips', 'scratchHead', 'inspectBoard', 'dozeOff']),
    ]);
  }
  if (avatarId === 'tieu_dat') {
    return ensureUniversalAngryVariant([
      ...TIEU_DAT_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'handsOnHips', 'humMusic', 'smugNod', 'daydream']),
    ]);
  }
  if (avatarId === 'main_nu') {
    return ensureUniversalAngryVariant([
      ...MAIN_NU_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'shyFidget', 'humMusic', 'daydream', 'dozeOff']),
    ]);
  }
  if (avatarId === 'miku') {
    return ensureUniversalAngryVariant([
      ...MIKU_SIGNATURE_VARIANTS,
      ...pickCompanions(['angry', 'calmBreathe', 'handsOnHips', 'scratchHead', 'humMusic', 'daydream', 'dozeOff']),
    ]);
  }
  return ensureUniversalAngryVariant(IDLE_VARIANTS);
}

/**
 * Cycles sequentially through the active character's idle animations.
 */
export function cycleNextIdleVariant(
  current: IdleAnimationKind,
  avatarId?: string
): IdleAnimationKind {
  const pool = getIdleVariantsForCharacter(avatarId);
  const idx = pool.findIndex((v) => v.id === current);
  const nextIdx = (idx + 1) % pool.length;
  return pool[nextIdx].id;
}

/**
 * Anime dorm autonomous idle state machine:
 * - Never repeats the exact same idle state consecutively.
 * - Prefers each character's signature personality poses (75% cadence) while occasionally showcasing the rest of the 10-state repertoire.
 * - Rests cleanly in calmBreathe periodically so characters feel natural and grounded, not hyperactive.
 */
export function pickAutonomousIdleVariant(
  current: IdleAnimationKind,
  stepCount: number,
  seedHash = 1,
  preferredPool?: IdleAnimationKind[]
): IdleAnimationKind {
  // Every 3rd transition, return briefly to calm grounded breathing (classic anime dorm pacing)
  if (current !== 'calmBreathe' && stepCount % 3 === 2) {
    return 'calmBreathe';
  }

  const usePreferred =
    preferredPool && preferredPool.length > 1 && (stepCount + seedHash) % 4 !== 3;

  const sourceList: IdleAnimationKind[] = usePreferred
    ? preferredPool
    : IDLE_VARIANTS.map((v) => v.id);

  const candidates = sourceList.filter((id) => id !== current);
  if (candidates.length === 0) {
    return cycleNextIdleVariant(current);
  }
  const mixed = Math.abs((stepCount * 7 + seedHash * 13 + 3) % candidates.length);
  return candidates[mixed];
}

export function hashUserSeed(userId: string): number {
  let h = 0;
  for (let i = 0; i < userId.length; i++) {
    h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return h || 1;
}

/**
 * Quiet ambient idle weights when the user hasn't manually triggered a pose or reaction:
 * - 50% Đứng lắc lư nhẹ (calmBreathe)
 * - 30% Gãi đầu (scratchHead)
 * - 20% Chống nạnh (handsOnHips)
 */
export const AMBIENT_IDLE_WEIGHTS: ReadonlyArray<{
  id: IdleAnimationKind;
  weight: number;
}> = [
  { id: 'calmBreathe', weight: 0.5 },
  { id: 'scratchHead', weight: 0.3 },
  { id: 'handsOnHips', weight: 0.2 },
];

export function pickWeightedAmbientIdle(roll01: number): IdleAnimationKind {
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(roll01) ? roll01 : 0));
  if (clamped < 0.5) return 'calmBreathe';
  if (clamped < 0.8) return 'scratchHead';
  return 'handsOnHips';
}
