import { assetUrl } from '../utils/assetUrl';
import { IdleAnimationKind } from '../types/board';
import { SHIZUKU_EMOTE_SPRITES } from './shizukuEmotes';
import { USAGI_LADY_EMOTE_SPRITES, USAGI_LADY_WALK_FRAMES } from './usagiLadyEmotes';

export type CharacterGroup = 'Nhân vật chính' | 'Sinh vật nhỏ';
export type CharacterKind = 'humanoid' | 'chibi' | 'creature';

export interface ChibiLegRig {
  hipY: number;
  leftX: number;
  splitX: number;
  rightX: number;
}

export interface ChibiQuadrupedLegRig {
  hipY: number;
  legs: ReadonlyArray<{
    leftX: number;
    rightX: number;
    phase: 'a' | 'b';
  }>;
}

export interface ChibiShadowConfig {
  /** Pixels to pull the shadow UP into the sprite container to meet the character's actual foot/belly line */
  liftPx: number;
  /** Width of the tight contact occlusion ellipse under the character's base (px) */
  contactWidth: number;
  /** Height of the tight contact occlusion ellipse (px) */
  contactHeight: number;
  /** Horizontal offset of the cast silhouette shadow (px) */
  castShiftX: number;
  /** Vertical squash scale for the projected silhouette shadow */
  castScaleY: number;
  /** Skew angle in degrees matching front-left light casting gently back-right */
  castSkewDeg: number;
  /** Opacity of the projected silhouette shadow */
  castOpacity: number;
}

export interface ChibiCharacter {
  id: string;
  name: string;
  title: string;
  group: CharacterGroup;
  /** Visual family, used to tune nameplate spacing and character-specific presentation. */
  kind: CharacterKind;
  ownerName:
    | 'Nian'
    | 'Dusk'
    | 'Hoshino'
    | 'Mochi'
    | 'Sora'
    | 'Yuzu'
    | 'Kuro'
    | 'Femme Soule'
    | 'Min'
    | 'Rukia'
    | 'Tiêu Dật'
    | 'Main Nữ'
    | 'Miku'
    | 'Usagi'
    | 'Usagi Lady'
    | 'Shizuku'
    | 'Tomato Boy'
    | 'Owl Black Cat'
    | 'V1 Ultra Kill'
    | 'Chuột Herstam';
  paletteLabel: string;
  description: string;
  image: string;
  /** Optional portrait used only in the character-selection avatar slot. */
  avatarImage?: string;
  poseSprites?: Partial<Record<IdleAnimationKind, string>>;
  /** Optional multi-frame walking/running sprite cycle for characters with dedicated motion artwork */
  walkSprites?: string[];
  /** Eight-frame horizontal WebP sheet, decoded once and stepped by CSS. */
  walkSpriteSheet?: string;
  /** Walking frame scale relative to idle, used when authored frames have different padding. */
  walkDisplayScale?: number;
  walkFrameCount?: number;
  /** Frame step interval (ms) when cycling walkSprites */
  walkFrameIntervalMs?: number;
  /** Mirrors the walk sprite horizontally on alternating steps for symmetric 2-frame left/right footstep cycles */
  walkAlternateMirror?: boolean;
  /** Optional custom CSS walk motion class overriding default chibi walk bounce */
  walkMotionClass?: string;
  /** Highlights newly added roster characters with a corner "Mới" / "New" tag */
  isNew?: boolean;
  signatureIdles: IdleAnimationKind[];
  accentColor: string;
  secondaryColor: string;
  recommendedRole: 'teacher' | 'student';
  /** Natural horizontal facing direction of the raw artwork sprite */
  defaultFacing: 'left' | 'right';
  /** Optional hip-pivoted 2-leg walking rig (steps legs cleanly without mirroring the sprite) */
  legRig?: ChibiLegRig;
  /** Optional 4-leg quadruped walking rig (e.g., Owl Black Cat walking on all 4 paws) */
  quadrupedLegRig?: ChibiQuadrupedLegRig;
  /** Optional probability (0..1) of crawling like a Larva worm when starting a move (V1 Ultra Kill) */
  wormCrawlChance?: number;
  /** Calibrated silhouette & contact shadow parameters hugging this sprite's foot/belly contour */
  shadowConfig: ChibiShadowConfig;
  /** Character-specific artwork scale inside the shared avatar slot */
  displayScale?: number;
}

export const HERO_STUDIO_IMAGE = assetUrl('/src/assets/images/hero_endfield_studio_1798134076250.jpg');
export const COUPLE_EMBRACE_SPRITE = assetUrl('/src/assets/images/couple_td_mn_embrace_1798401408929.jpg');

const NIAN_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  handsOnHips: assetUrl('/src/assets/images/chibi_nian_hips_flat_1798140983818.jpg'),
  smugNod: assetUrl('/src/assets/images/chibi_nian_hips_flat_1798140983818.jpg'),
  scratchHead: assetUrl('/src/assets/images/chibi_nian_scratch_flat_1798140985453.jpg'),
  shyFidget: assetUrl('/src/assets/images/chibi_nian_scratch_flat_1798140985453.jpg'),
  stretchYawn: assetUrl('/src/assets/images/chibi_nian_stretch_flat_1798140987330.jpg'),
  humMusic: assetUrl('/src/assets/images/chibi_nian_stretch_flat_1798140987330.jpg'),
  angry: assetUrl('/src/assets/images/angry_humanoids_sheet_a_1798403669186.jpg#crop=0.02,0.02,0.34,0.96'),
};

const DUSK_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  handsOnHips: assetUrl('/src/assets/images/chibi_dusk_hips_flat_1798140989076.jpg'),
  inspectBoard: assetUrl('/src/assets/images/chibi_dusk_hips_flat_1798140989076.jpg'),
  smugNod: assetUrl('/src/assets/images/chibi_dusk_hips_flat_1798140989076.jpg'),
  scratchHead: assetUrl('/src/assets/images/chibi_dusk_scratch_flat_1798140989591.jpg'),
  shyFidget: assetUrl('/src/assets/images/chibi_dusk_scratch_flat_1798140989591.jpg'),
  angry: assetUrl('/src/assets/images/angry_humanoids_sheet_a_1798403669186.jpg#crop=0.36,0.02,0.32,0.96'),
};

const FEMME_SOULE_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  sipDrink: assetUrl('/src/assets/images/femme_soule_sip_clean_1798201396365.jpg'),
  tipsySway: assetUrl('/src/assets/images/femme_soule_sip_clean_1798201396365.jpg'),
  humMusic: assetUrl('/src/assets/images/femme_soule_sip_clean_1798201396365.jpg'),
  drunkStagger: assetUrl('/src/assets/images/femme_soule_drunk_chibi_1798201345306.jpg'),
  dozeOff: assetUrl('/src/assets/images/femme_soule_drunk_chibi_1798201345306.jpg'),
  skullCoin: assetUrl('/src/assets/images/femme_soule_coin_chibi_1798201350982.jpg'),
  handsOnHips: assetUrl('/src/assets/images/femme_soule_coin_chibi_1798201350982.jpg'),
  smugNod: assetUrl('/src/assets/images/femme_soule_coin_chibi_1798201350982.jpg'),
  angry: assetUrl('/src/assets/images/angry_humanoids_sheet_a_1798403669186.jpg#crop=0.63,0.02,0.37,0.96'),
};

const MIN_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  waveHello: assetUrl('/src/assets/images/min_2d_wave_flat_1798380110524.jpg'),
  stretchYawn: assetUrl('/src/assets/images/min_2d_wave_flat_1798380110524.jpg'),
  joyHop: assetUrl('/src/assets/images/min_2d_wave_flat_1798380110524.jpg'),
  humMusic: assetUrl('/src/assets/images/min_2d_wave_flat_1798380110524.jpg'),
  handsOnHips: assetUrl('/src/assets/images/min_2d_hips_flat_1798380112572.jpg'),
  smugNod: assetUrl('/src/assets/images/min_2d_hips_flat_1798380112572.jpg'),
  daydream: assetUrl('/src/assets/images/min_2d_base_flat_1798380110374.jpg'),
  inspectBoard: assetUrl('/src/assets/images/min_2d_base_flat_1798380110374.jpg'),
  scratchHead: assetUrl('/src/assets/images/min_2d_scratch_flat_1798380115035.jpg'),
  sadPout: assetUrl('/src/assets/images/min_2d_pout_flat_1798380110706.jpg'),
  angry: assetUrl('/src/assets/images/min_angry_chibi_1798403665837.jpg'),
  shyFidget: assetUrl('/src/assets/images/min_2d_pout_flat_1798380110706.jpg'),
  dozeOff: assetUrl('/src/assets/images/min_2d_pout_flat_1798380110706.jpg'),
};

const USAGI_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  usagiYaha: assetUrl('/src/assets/images/usagi_happy_hop_1798379321984.jpg'),
  humMusic: assetUrl('/src/assets/images/usagi_happy_hop_1798379321984.jpg'),
  stretchYawn: assetUrl('/src/assets/images/usagi_happy_hop_1798379321984.jpg'),
  handsOnHips: assetUrl('/src/assets/images/usagi_smug_hips_1798380668104.jpg'),
  smugNod: assetUrl('/src/assets/images/usagi_smug_hips_1798380668104.jpg'),
  angry: assetUrl('/src/assets/images/usagi_happy_hop_1798379321984.jpg'),
  scratchHead: assetUrl('/src/assets/images/usagi_confused_tilt_1798379322632.jpg'),
  inspectBoard: assetUrl('/src/assets/images/usagi_confused_tilt_1798379322632.jpg'),
  shyFidget: assetUrl('/src/assets/images/usagi_shy_blush_1798380668275.jpg'),
  usagiSquish: assetUrl('/src/assets/images/usagi_sleepy_blob_1798379324068.jpg'),
  dozeOff: assetUrl('/src/assets/images/usagi_sleepy_blob_1798379324068.jpg'),
  daydream: assetUrl('/src/assets/images/usagi_sleepy_blob_1798379324068.jpg'),
};

const TOMATO_BOY_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  calmBreathe: assetUrl('/sprites/tomato_boy_idle.webp'),
  tomatoSleep: assetUrl('/sprites/tomato_boy_sleep.webp'),
  dozeOff: assetUrl('/sprites/tomato_boy_sleep.webp'),
  angry: assetUrl('/sprites/tomato_boy_angry.webp'),
  tomatoAngry: assetUrl('/sprites/tomato_boy_angry.webp'),
  tomatoThumbsUp: assetUrl('/sprites/tomato_boy_thumbs_up.webp'),
  tomatoCry: assetUrl('/sprites/tomato_boy_crying.webp'),
  tomatoSassy: assetUrl('/sprites/tomato_boy_sassy.webp'),
  tomatoFlex: assetUrl('/sprites/tomato_boy_flex.webp'),
  tomatoDrool: assetUrl('/sprites/tomato_boy_drooling.webp'),
};

const TOMATO_BOY_WALK_SPRITES = [
  assetUrl('/sprites/tomato_boy_walk_1.webp'),
  assetUrl('/sprites/tomato_boy_walk_2.webp'),
  assetUrl('/sprites/tomato_boy_walk_3.webp'),
  assetUrl('/sprites/tomato_boy_walk_4.webp'),
];

const OWL_CAT_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  angry: assetUrl('/src/assets/images/owl_cat_angry_puffed_1798399286680.jpg'),
  owlPaperBag: assetUrl('/sprites/app/owl_cat_poses.png#crop=0.0,0.0,0.32,1.0'),
  owlFoodBowl: assetUrl('/sprites/app/owl_cat_poses.png#crop=0.33,0.0,0.33,1.0'),
  owlBellyUp: assetUrl('/sprites/app/owl_cat_poses.png#crop=0.67,0.0,0.33,1.0'),
  owlLoveHeart: assetUrl('/src/assets/images/owl_cat_cry_love_pair_1798403660109.jpg#crop=0.53,0.05,0.46,0.92'),
  owlCryFlood: assetUrl('/src/assets/images/owl_cat_cry_love_pair_1798403660109.jpg#crop=0.01,0.05,0.47,0.92'),
  dozeOff: assetUrl('/sprites/app/owl_cat_doze.png'),
  daydream: assetUrl('/sprites/app/owl_cat_doze.png'),
  humMusic: assetUrl('/src/assets/images/owl_cat_cry_love_pair_1798403660109.jpg#crop=0.53,0.05,0.46,0.92'),
  stretchYawn: assetUrl('/sprites/app/owl_cat_poses.png#crop=0.67,0.0,0.33,1.0'),
  scratchHead: assetUrl('/sprites/app/owl_cat_poses.png#crop=0.0,0.0,0.32,1.0'),
  handsOnHips: assetUrl('/sprites/app/owl_cat_poses.png#crop=0.33,0.0,0.33,1.0'),
};

const V1_FAITHFUL_BASE = assetUrl('/sprites/app/v1_base.png#crop=0.05,0.28,0.72,0.70');

const V1_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  v1Robot: assetUrl('/sprites/app/v1_poses.webp'),
  larvaWiggle: assetUrl('/sprites/app/v1_poses.webp'),
  angry: assetUrl('/sprites/app/v1_poses.webp'),
  handsOnHips: assetUrl('/src/assets/images/v1_larva_walk_flat_1798395971051.jpg'),
  scratchHead: assetUrl('/src/assets/images/v1_stand_scratch_1798399290597.jpg'),
  v1Cry: assetUrl('/src/assets/images/v1_crying_larva_1798399292483.jpg'),
  daydream: assetUrl('/src/assets/images/v1_crying_larva_1798399292483.jpg'),
  dozeOff: V1_FAITHFUL_BASE,
  larvaGasp: assetUrl('/src/assets/images/v1_larva_walk_flat_1798395971051.jpg'),
  humMusic: assetUrl('/src/assets/images/v1_larva_walk_flat_1798395971051.jpg'),
  stretchYawn: assetUrl('/src/assets/images/v1_stand_scratch_1798399290597.jpg'),
  smugNod: V1_FAITHFUL_BASE,
};

// Standing 2-legged V1 sprite used with continuous 2D mesh walking (worm crawl uses base loaf sprite)
const V1_WALK_SPRITES: string[] = [
  assetUrl('/src/assets/images/v1_larva_walk_flat_1798395971051.jpg'),
];

const HERSTAM_FULLSIZE_BASE = assetUrl('/src/assets/images/herstam_fullsize_meme_1798403656302.jpg');

const HERSTAM_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  herstamBow: HERSTAM_FULLSIZE_BASE,
  herstamSaiyan: assetUrl('/sprites/app/herstam_sheet_a.jpg#crop=0.0,0.67,0.33,0.33'),
  herstamFairy: assetUrl('/sprites/app/herstam_sheet_a.jpg#crop=0.67,0.67,0.33,0.33'),
  herstamNerd: assetUrl('/sprites/app/herstam_sheet_b.jpg#crop=0.0,0.80,0.33,0.20'),
  herstamSip: assetUrl('/sprites/app/herstam_sheet_a.jpg#crop=0.33,0.0,0.34,0.33'),
  angry: assetUrl('/sprites/app/herstam_sheet_a.jpg#crop=0.33,0.67,0.34,0.33'),
  shyFidget: assetUrl('/sprites/app/herstam_sheet_a.jpg#crop=0.0,0.0,0.33,0.33'),
  smugNod: assetUrl('/sprites/app/herstam_sheet_b.jpg#crop=0.0,0.20,0.33,0.20'),
  scratchHead: assetUrl('/sprites/app/herstam_sheet_b.jpg#crop=0.67,0.20,0.33,0.20'),
  dozeOff: assetUrl('/sprites/app/herstam_sheet_b.jpg#crop=0.33,0.80,0.34,0.20'),
  humMusic: HERSTAM_FULLSIZE_BASE,
  handsOnHips: assetUrl('/sprites/app/herstam_sheet_a.jpg#crop=0.67,0.67,0.33,0.33'),
};

const RUKIA_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  rukiaSeductive: assetUrl('/src/assets/images/rukia_chibi_seductive_1798401404003.jpg'),
  angry: assetUrl('/src/assets/images/angry_humanoids_sheet_b_1798403669753.jpg#crop=0.02,0.02,0.32,0.96'),
};

const TIEU_DAT_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  angry: assetUrl('/src/assets/images/angry_humanoids_sheet_b_1798403669753.jpg#crop=0.37,0.02,0.26,0.96'),
};

const MAIN_NU_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  angry: assetUrl('/sprites/main_nu_angry.webp?v=1'),
};

const MIKU_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  mikuHeart: assetUrl('/src/assets/images/miku_heart_chibi_1798488235003.jpg'),
  shyFidget: assetUrl('/src/assets/images/miku_heart_chibi_1798488235003.jpg'),
  mikuDonut: assetUrl('/src/assets/images/miku_donut_chibi_1798488237367.jpg'),
  smugNod: assetUrl('/src/assets/images/miku_donut_chibi_1798488237367.jpg'),
  mikuExcited: assetUrl('/src/assets/images/miku_excited_chibi_1798488239008.jpg'),
  humMusic: assetUrl('/src/assets/images/miku_excited_chibi_1798488239008.jpg'),
  stretchYawn: assetUrl('/src/assets/images/miku_excited_chibi_1798488239008.jpg'),
  mikuTease: assetUrl('/src/assets/images/miku_base_chibi_1798488233409.jpg'),
  handsOnHips: assetUrl('/src/assets/images/miku_angry_chibi_1798488242385.jpg'),
  angry: assetUrl('/src/assets/images/miku_angry_chibi_1798488242385.jpg'),
};

const CHIBI_ROSTER_SOURCE: ChibiCharacter[] = [
  {
    id: 'nian',
    kind: 'chibi',
    name: 'Nian',
    title: 'Chibi Năng Động',
    group: 'Nhân vật chính',
    ownerName: 'Nian',
    paletteLabel: 'Trắng ngà · Cam san hô',
    description: 'Nhân vật chính tự tin với dáng chống nạnh, gãi đầu tinh nghịch và vươn vai đầy sức sống.',
    image: assetUrl('/src/assets/images/nian_default_relaxed_1798380667533.jpg'),
    poseSprites: NIAN_POSE_SPRITES,
    signatureIdles: ['handsOnHips', 'scratchHead', 'stretchYawn', 'smugNod', 'humMusic', 'inspectBoard'],
    accentColor: '#E85D4A',
    secondaryColor: '#F5C242',
    recommendedRole: 'teacher',
    defaultFacing: 'left',
    legRig: { hipY: 73, leftX: 37, splitX: 51.5, rightX: 66 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 44,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'dusk',
    kind: 'chibi',
    name: 'Dusk',
    title: 'Chibi Điềm Tĩnh',
    group: 'Nhân vật chính',
    ownerName: 'Dusk',
    paletteLabel: 'Xám than · Xanh ngọc',
    description: 'Nhân vật chính trầm lặng hay thả hồn mơ màng, chống nạnh phụng phịu hoặc gãi đầu ngại ngùng.',
    image: assetUrl('/src/assets/images/chibi_dusk_flat_1798140471937.jpg'),
    poseSprites: DUSK_POSE_SPRITES,
    signatureIdles: ['daydream', 'dozeOff', 'scratchHead', 'handsOnHips', 'shyFidget', 'inspectBoard'],
    accentColor: '#14B8A6',
    secondaryColor: '#E24A3F',
    recommendedRole: 'teacher',
    defaultFacing: 'left',
    legRig: { hipY: 72.5, leftX: 38, splitX: 50.5, rightX: 62 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 44,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'femme_soul',
    kind: 'humanoid',
    name: 'Femme Soule',
    title: 'Chibi Tửu Quán',
    group: 'Nhân vật chính',
    ownerName: 'Femme Soule',
    paletteLabel: 'Hồng phấn · Đen Gothic',
    description: 'Nhân vật game uống rượu với dáng mời rượu mặc định, bộ hoạt ảnh nhấp rượu, tung xu đầu lâu, ngà ngà say và bước đi lảo đảo riêng biệt.',
    image: assetUrl('/src/assets/images/femme_soule_toast_default_1798380667586.jpg'),
    poseSprites: FEMME_SOULE_POSE_SPRITES,
    walkSpriteSheet: assetUrl('/sprites/femme_soul_walk.webp?v=10'),
    walkFrameIntervalMs: 100,
    signatureIdles: ['sipDrink', 'tipsySway', 'drunkStagger', 'skullCoin', 'humMusic', 'daydream'],
    accentColor: '#EC4899',
    secondaryColor: '#111827',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 77, leftX: 38, splitX: 50.5, rightX: 63 },
    shadowConfig: {
      liftPx: 10,
      contactWidth: 48,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.23,
      castSkewDeg: -24,
      castOpacity: 0.15,
    },
  },
  {
    id: 'min',
    kind: 'humanoid',
    name: 'Min',
    title: 'Chibi Lolita',
    group: 'Nhân vật chính',
    ownerName: 'Min',
    paletteLabel: 'Hồng pastel · Vàng kem',
    description: 'Nhân vật chibi 2D phong cách Lolita hồng phấn ngọt ngào, hay chống nạnh nháy mắt, vẫy chào rạng rỡ, gãi đầu ngơ ngác và mếu máo nũng nịu.',
    image: assetUrl('/src/assets/images/min_2d_hips_flat_1798380112572.jpg'),
    poseSprites: MIN_POSE_SPRITES,
    signatureIdles: ['waveHello', 'joyHop', 'handsOnHips', 'scratchHead', 'sadPout', 'humMusic'],
    accentColor: '#F472B6',
    secondaryColor: '#FDE68A',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 77, leftX: 37, splitX: 51.5, rightX: 65 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 46,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'rukia',
    kind: 'humanoid',
    name: 'Rukia',
    title: 'Tử Thần Băng Tuyết',
    group: 'Nhân vật chính',
    ownerName: 'Rukia',
    paletteLabel: 'Đen Tử Thần · Trắng Tuyết · Hồng phấn',
    description: 'Rukia Kuchiki phong cách chibi gọn gàng thanh lịch, sở hữu điệu múa Sơ Vũ Nguyệt Bạch, sở thích vẽ thỏ Chappy và dáng ngồi đồ ngủ hồng Quyến rũ đặc trưng.',
    image: assetUrl('/src/assets/images/rukia_chibi_base_1798401402387.jpg'),
    poseSprites: RUKIA_POSE_SPRITES,
    signatureIdles: ['rukiaSeductive', 'rukiaIceDance', 'rukiaChappy', 'handsOnHips', 'scratchHead', 'dozeOff'],
    accentColor: '#7C3AED',
    secondaryColor: '#F472B6',
    recommendedRole: 'teacher',
    defaultFacing: 'left',
    legRig: { hipY: 85, leftX: 33, splitX: 51, rightX: 67 },
    shadowConfig: {
      liftPx: 7,
      contactWidth: 44,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'tieu_dat',
    kind: 'humanoid',
    name: 'Tiêu Dật',
    title: 'Hoa Diên Vĩ · Light & Night',
    group: 'Nhân vật chính',
    ownerName: 'Tiêu Dật',
    paletteLabel: 'Xanh Diên Vĩ · Bạc · Đen lịch lãm',
    description: 'Tiêu Dật phiên bản Hoa Diên Vĩ lịch lãm, sang trọng với sơ mi xanh tím cài hoa, dây chuyền bạc và thần thái cuốn hút. Đứng cạnh Main Nữ ~1 phút sẽ mở khóa 7 tương tác cặp đôi bí mật.',
    image: assetUrl('/src/assets/images/tieu_dat_iris_chibi_1798401403885.jpg'),
    poseSprites: TIEU_DAT_POSE_SPRITES,
    walkSpriteSheet: assetUrl('/sprites/tieu_dat_walk.webp?v=3'),
    walkFrameIntervalMs: 100,
    displayScale: 1.08,
    signatureIdles: ['tieuDatIris', 'tieuDatSmirk', 'tieuDatJacket', 'handsOnHips', 'humMusic', 'daydream'],
    accentColor: '#4F46E5',
    secondaryColor: '#A5B4FC',
    recommendedRole: 'teacher',
    defaultFacing: 'left',
    legRig: { hipY: 62, leftX: 33, splitX: 49.5, rightX: 60 },
    shadowConfig: {
      liftPx: 7,
      contactWidth: 44,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'main_nu',
    kind: 'humanoid',
    name: 'Main Nữ',
    title: 'Ánh Sáng & Bóng Đêm',
    group: 'Nhân vật chính',
    ownerName: 'Main Nữ',
    paletteLabel: 'Nâu hạt dẻ · Xanh đêm · Ngọc trai',
    description: 'Nữ chính Light & Night xinh đẹp, dịu dàng, trang phục dạ tiệc nữ tính sang trọng kèm kẹp sao vàng. Đứng cạnh Tiêu Dật ~1 phút sẽ kích hoạt 7 hiệu ứng tương tác cặp đôi bí mật.',
    image: assetUrl('/sprites/main_nu_idle.webp?v=5'),
    poseSprites: MAIN_NU_POSE_SPRITES,
    walkSpriteSheet: assetUrl('/sprites/main_nu_walk.webp?v=12'),
    walkFrameIntervalMs: 100,
    signatureIdles: ['mainNuTwirl', 'mainNuBloom', 'mainNuHeart', 'waveHello', 'shyFidget', 'daydream'],
    displayScale: 1,
    accentColor: '#EC4899',
    secondaryColor: '#FDE68A',
    recommendedRole: 'student',
    defaultFacing: 'right',
    legRig: { hipY: 69, leftX: 34, splitX: 50.5, rightX: 65 },
    shadowConfig: {
      liftPx: 7,
      contactWidth: 44,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'miku',
    kind: 'chibi',
    name: 'Miku',
    title: 'Rabbit Hole · Chibi Thỏ',
    group: 'Nhân vật chính',
    ownerName: 'Miku',
    paletteLabel: 'Xanh pastel · Hồng neon · Đen thỏ',
    description:
      'Miku phong cách Rabbit Hole theo nét chibi Nian & Dusk với tai thỏ trắng, tóc hai bím tim hồng, chú thỏ bông mắt X và bộ 6 Emoji sticker riêng biệt.',
    image: assetUrl('/src/assets/images/miku_base_chibi_1798488233409.jpg'),
    poseSprites: MIKU_POSE_SPRITES,
    signatureIdles: ['mikuHeart', 'mikuDonut', 'mikuExcited', 'mikuTease', 'handsOnHips', 'daydream'],
    accentColor: '#EC4899',
    secondaryColor: '#60A5FA',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 73, leftX: 39, splitX: 51.5, rightX: 64 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 46,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'shizuku',
    kind: 'humanoid',
    isNew: true,
    name: 'Shizuku',
    title: 'Shizuku',
    group: 'Nhân vật chính',
    ownerName: 'Shizuku',
    paletteLabel: 'Tóc đen · Kính tím',
    description: 'Shizuku',
    image: assetUrl('/sprites/shizuku_idle.webp'),
    avatarImage: assetUrl('/sprites/shizuku_avatar.webp'),
    walkSpriteSheet: assetUrl('/sprites/shizuku_walk_2x.webp'),
    walkFrameCount: 8,
    walkFrameIntervalMs: 177,
    signatureIdles: ['angry', 'calmBreathe'],
    accentColor: '#8B5CF6',
    secondaryColor: '#0F766E',
    recommendedRole: 'student',
    defaultFacing: 'right',
    displayScale: 1.16,
    shadowConfig: { liftPx: 2, contactWidth: 36, contactHeight: 5, castShiftX: 12, castScaleY: 0.24, castSkewDeg: -26, castOpacity: 0.15 },
  },
  {
    id: 'nian_bean',
    kind: 'chibi',
    name: 'Đậu Nian',
    title: 'Đậu của Nian',
    group: 'Sinh vật nhỏ',
    ownerName: 'Nian',
    paletteLabel: 'Cùng tông Nian',
    description: 'Chú Đậu tròn trắng họa tiết cam san hô giống Nian, thích ưỡn ngực tự tin và gật gù đắc ý.',
    image: assetUrl('/src/assets/images/chibi_nian_bean_flat_1798140473705.jpg'),
    signatureIdles: ['handsOnHips', 'smugNod', 'humMusic', 'inspectBoard', 'scratchHead'],
    accentColor: '#E85D4A',
    secondaryColor: '#F5C242',
    recommendedRole: 'student',
    defaultFacing: 'left',
    shadowConfig: {
      liftPx: 18,
      contactWidth: 52,
      contactHeight: 12,
      castShiftX: 4,
      castScaleY: 0.26,
      castSkewDeg: -20,
      castOpacity: 0.14,
    },
  },
  {
    id: 'mini_nian_bean',
    kind: 'chibi',
    name: 'Bé Đậu Nian',
    title: 'Bé Đậu của Nian',
    group: 'Sinh vật nhỏ',
    ownerName: 'Nian',
    paletteLabel: 'Cùng tông Nian',
    description: 'Bé Đậu nhí màu trắng cam san hô của Nian, hay ngâm nga vui vẻ, vươn vai rồi gà gật.',
    image: assetUrl('/src/assets/images/chibi_mini_bean_flat_1798140476002.jpg'),
    signatureIdles: ['humMusic', 'stretchYawn', 'dozeOff', 'shyFidget', 'smugNod'],
    accentColor: '#E85D4A',
    secondaryColor: '#F5C242',
    recommendedRole: 'student',
    defaultFacing: 'left',
    shadowConfig: {
      liftPx: 20,
      contactWidth: 48,
      contactHeight: 11,
      castShiftX: 3,
      castScaleY: 0.25,
      castSkewDeg: -18,
      castOpacity: 0.14,
    },
  },
  {
    id: 'dusk_bean',
    kind: 'chibi',
    name: 'Đậu Dusk',
    title: 'Đậu của Dusk',
    group: 'Sinh vật nhỏ',
    ownerName: 'Dusk',
    paletteLabel: 'Cùng tông Dusk',
    description: 'Chú Đậu xám than viền xanh ngọc và mắt đỏ cùng tông Dusk, thích mơ màng và chống nạnh dỗi nhẹ.',
    image: assetUrl('/src/assets/images/chibi_dusk_bean_flat_1798140474807.jpg'),
    signatureIdles: ['daydream', 'handsOnHips', 'dozeOff', 'inspectBoard', 'smugNod'],
    accentColor: '#14B8A6',
    secondaryColor: '#E24A3F',
    recommendedRole: 'student',
    defaultFacing: 'left',
    shadowConfig: {
      liftPx: 18,
      contactWidth: 52,
      contactHeight: 12,
      castShiftX: 4,
      castScaleY: 0.26,
      castSkewDeg: -20,
      castOpacity: 0.14,
    },
  },
  {
    id: 'mini_dusk_bean',
    kind: 'chibi',
    name: 'Bé Đậu Dusk',
    title: 'Bé Đậu của Dusk',
    group: 'Sinh vật nhỏ',
    ownerName: 'Dusk',
    paletteLabel: 'Cùng tông Dusk',
    description: 'Bé Đậu nhí xám than gai xanh ngọc cùng tông Đậu Dusk, hay ngáp ngủ gật và gãi đầu ngơ ngác.',
    image: assetUrl('/src/assets/images/mini_dusk_bean_matched_1798380666240.jpg'),
    signatureIdles: ['dozeOff', 'daydream', 'shyFidget', 'scratchHead', 'stretchYawn'],
    accentColor: '#14B8A6',
    secondaryColor: '#E24A3F',
    recommendedRole: 'student',
    defaultFacing: 'left',
    shadowConfig: {
      liftPx: 20,
      contactWidth: 48,
      contactHeight: 11,
      castShiftX: 3,
      castScaleY: 0.25,
      castSkewDeg: -18,
      castOpacity: 0.14,
    },
  },
  {
    id: 'usagi',
    kind: 'creature',
    name: 'Usagi',
    title: 'Thỏ Béo Fatsagi',
    group: 'Sinh vật nhỏ',
    ownerName: 'Usagi',
    paletteLabel: 'Vàng kem · Má hồng',
    description: 'Chú thỏ tròn mũm mĩm lấy cảm hứng từ Fatsagi, hay hô Yaha phấn khích, nghiêng đầu ngơ ngác, tan chảy như bánh mochi và chạy lạch bạch cực hài.',
    image: assetUrl('/src/assets/images/usagi_base_chibi_1798379322906.jpg'),
    poseSprites: USAGI_POSE_SPRITES,
    walkMotionClass: 'animate-usagi-waddle',
    signatureIdles: ['usagiYaha', 'usagiSquish', 'handsOnHips', 'scratchHead', 'shyFidget', 'dozeOff'],
    accentColor: '#F59E0B',
    secondaryColor: '#FDA4AF',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 91, leftX: 24, splitX: 50, rightX: 76 },
    shadowConfig: {
      liftPx: 10,
      contactWidth: 62,
      contactHeight: 14,
      castShiftX: 4,
      castScaleY: 0.25,
      castSkewDeg: -18,
      castOpacity: 0.14,
    },
  },
  {
    id: 'usagi_lady',
    kind: 'creature',
    name: 'Usagi Lady',
    title: 'Thỏ Béo Dắt Chó',
    group: 'Sinh vật nhỏ',
    ownerName: 'Usagi Lady',
    paletteLabel: 'Kem · Họa tiết hồng · Lô cuốn tóc',
    description: 'Usagi diện đồ họa tiết hồng và lô cuốn tóc, thong thả dắt theo chú chó nhỏ trên chiếc dây xanh.',
    image: assetUrl('/sprites/usagi_lady.webp'),
    poseSprites: {
      dozeOff: USAGI_LADY_EMOTE_SPRITES.sleeping,
      angry: USAGI_LADY_EMOTE_SPRITES.angry,
    },
    walkSprites: [...USAGI_LADY_WALK_FRAMES],
    walkDisplayScale: 1,
    walkFrameIntervalMs: 160,
    signatureIdles: ['usagiYaha', 'usagiSquish', 'shyFidget', 'dozeOff', 'angry'],
    accentColor: '#EC4899',
    secondaryColor: '#FDE68A',
    recommendedRole: 'student',
    defaultFacing: 'left',
    displayScale: 1.12,
    shadowConfig: {
      liftPx: 12,
      contactWidth: 72,
      contactHeight: 14,
      castShiftX: 4,
      castScaleY: 0.25,
      castSkewDeg: -18,
      castOpacity: 0.14,
    },
  },
  {
    id: 'tomato_boy',
    kind: 'creature',
    name: 'Tomato Boy',
    title: 'Cà chua ngầu mà hơi ngố',
    group: 'Sinh vật nhỏ',
    ownerName: 'Tomato Boy',
    paletteLabel: 'Đỏ cà chua · Lá xanh',
    description: 'Cậu bé cà chua vẽ tay với nét viền đen hơi nguệch ngoạc, mặt tỉnh bơ và tay chân tí hon. Hài hước, thân thiện và có chút tinh nghịch kiểu chibi.',
    image: assetUrl('/sprites/tomato_boy_idle.webp'),
    poseSprites: TOMATO_BOY_POSE_SPRITES,
    walkSprites: TOMATO_BOY_WALK_SPRITES,
    walkFrameIntervalMs: 130,
    signatureIdles: ['tomatoSleep', 'tomatoThumbsUp', 'tomatoCry', 'tomatoSassy', 'tomatoFlex', 'tomatoDrool'],
    accentColor: '#EF2929',
    secondaryColor: '#4B8D3B',
    recommendedRole: 'student',
    defaultFacing: 'left',
    shadowConfig: {
      liftPx: 10,
      contactWidth: 54,
      contactHeight: 12,
      castShiftX: 4,
      castScaleY: 0.25,
      castSkewDeg: -18,
      castOpacity: 0.14,
    },
  },
  {
    id: 'owl_black_cat',
    kind: 'creature',
    name: 'Owl Black Cat',
    title: 'Mèo Đen Cú Mèo',
    group: 'Sinh vật nhỏ',
    ownerName: 'Owl Black Cat',
    paletteLabel: 'Đen tuyền · Mắt vòng vàng',
    description: 'Chú mèo đen mắt vòng vàng chuẩn bản gốc Owl Black Cat LINE: đội túi giấy, gõ bát đòi ăn, ngửa bụng, thả tim, khóc ngập lụt, xù lông tức giận và bước đi 4 chân.',
    image: assetUrl('/src/assets/images/owl_cat_orig_base_1798399286330.jpg'),
    poseSprites: OWL_CAT_POSE_SPRITES,
    walkMotionClass: 'animate-owl-cat-trot',
    signatureIdles: ['owlPaperBag', 'owlFoodBowl', 'owlBellyUp', 'owlLoveHeart', 'owlCryFlood', 'angry'],
    accentColor: '#FACC15',
    secondaryColor: '#FB7185',
    recommendedRole: 'student',
    defaultFacing: 'left',
    quadrupedLegRig: {
      hipY: 67,
      legs: [
        { leftX: 22, rightX: 36, phase: 'b' },
        { leftX: 36, rightX: 50, phase: 'a' },
        { leftX: 50, rightX: 63, phase: 'b' },
        { leftX: 63, rightX: 78, phase: 'a' },
      ],
    },
    shadowConfig: {
      liftPx: 15,
      contactWidth: 56,
      contactHeight: 12,
      castShiftX: 4,
      castScaleY: 0.25,
      castSkewDeg: -20,
      castOpacity: 0.15,
    },
  },
  {
    id: 'v1_ultra_kill',
    kind: 'creature',
    name: 'V1 Ultra Kill',
    title: 'V1 Chibi Robot',
    group: 'Sinh vật nhỏ',
    ownerName: 'V1 Ultra Kill',
    paletteLabel: 'Xanh dương · Cánh vàng',
    description: 'V1 Ultra Kill mũm mĩm: đi 2 chân (có tỉ lệ bò kiểu sâu Larva), hóa dạng Robot chiến đấu, tức giận xả súng, đứng chống nạnh, gãi đầu, khóc lóc và nằm sấp ngủ.',
    image: V1_FAITHFUL_BASE,
    poseSprites: V1_POSE_SPRITES,
    walkSprites: V1_WALK_SPRITES,
    walkMotionClass: 'animate-v1-larva-scoot',
    wormCrawlChance: 0.32,
    signatureIdles: ['v1Robot', 'v1Cry', 'angry', 'handsOnHips', 'scratchHead', 'dozeOff'],
    accentColor: '#2563EB',
    secondaryColor: '#F59E0B',
    recommendedRole: 'student',
    defaultFacing: 'right',
    legRig: { hipY: 71, leftX: 33, splitX: 59, rightX: 88 },
    shadowConfig: {
      liftPx: 14,
      contactWidth: 56,
      contactHeight: 13,
      castShiftX: 4,
      castScaleY: 0.25,
      castSkewDeg: -20,
      castOpacity: 0.15,
    },
  },
  {
    id: 'herstam',
    kind: 'creature',
    name: 'Chuột Herstam',
    title: 'Hamster Trắng Meme',
    group: 'Sinh vật nhỏ',
    ownerName: 'Chuột Herstam',
    paletteLabel: 'Trắng sữa · Má hồng · Nơ pastel',
    description: 'Chú chuột Hamster trắng mũm mĩm siêu tấu hài: hóa Siêu Saiyan, múa váy tiên đũa phép, đeo kính mọt sách, nơ hồng lè lưỡi, hút trà sữa và chạy lạch bạch hài hước như Usagi.',
    image: HERSTAM_FULLSIZE_BASE,
    poseSprites: HERSTAM_POSE_SPRITES,
    walkMotionClass: 'animate-usagi-waddle',
    signatureIdles: ['herstamBow', 'herstamSaiyan', 'herstamFairy', 'herstamNerd', 'herstamSip', 'angry'],
    accentColor: '#F472B6',
    secondaryColor: '#FACC15',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 85, leftX: 22, splitX: 50, rightX: 74 },
    shadowConfig: {
      liftPx: 10,
      contactWidth: 58,
      contactHeight: 13,
      castShiftX: 4,
      castScaleY: 0.25,
      castSkewDeg: -18,
      castOpacity: 0.14,
    },
  },
  {
    id: 'hoshino',
    name: 'Hoshino',
    title: 'Huy(Đẹp Gái) · Blue Archive',
    group: 'Nhân vật chính',
    kind: 'chibi',
    ownerName: 'Hoshino',
    paletteLabel: 'Hồng phấn · Xanh đêm',
    description: 'Takanashi Hoshino phong cách Chibi siêu đáng yêu — chuyên hướng dẫn và tấu hài ở Trạm Dừng Chân.',
    image: assetUrl('/npcs/npc-huy-hoshino.webp'),
    isNew: true,
    signatureIdles: ['daydream', 'dozeOff', 'handsOnHips', 'scratchHead', 'shyFidget', 'smugNod'],
    accentColor: '#EC4899',
    secondaryColor: '#6366F1',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 73, leftX: 37, splitX: 51.5, rightX: 66 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 44,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'mochi',
    name: 'Mochi',
    title: 'Mèo Hồng Bánh Dẻo',
    group: 'Nhân vật chính',
    kind: 'chibi',
    ownerName: 'Mochi',
    paletteLabel: 'Hồng dâu · Kem sữa',
    description: 'Cô bé tai mèo tóc hồng pastel mặc áo len kem cực ngọt ngào, thích nhảy nhót vui vẻ và thả tim khắp bảng vẽ.',
    image: assetUrl('/characters/chibi-mochi.webp'),
    isNew: true,
    signatureIdles: ['joyHop', 'waveHello', 'shyFidget', 'humMusic', 'handsOnHips', 'daydream'],
    accentColor: '#F472B6',
    secondaryColor: '#FDE68A',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 73, leftX: 38, splitX: 50.5, rightX: 63 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 44,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'sora',
    name: 'Sora',
    title: 'Mây Xanh Mơ Màng',
    group: 'Nhân vật chính',
    kind: 'chibi',
    ownerName: 'Sora',
    paletteLabel: 'Xanh bầu trời · Trắng mây',
    description: 'Nhân vật chibi tóc xanh trời kẹp tóc đám mây, diện áo hoodie thủy thủ dịu mắt, hay thả hồn mơ màng và gật gù lắng nghe.',
    image: assetUrl('/characters/chibi-sora.webp'),
    isNew: true,
    signatureIdles: ['daydream', 'waveHello', 'humMusic', 'scratchHead', 'inspectBoard', 'smugNod'],
    accentColor: '#38BDF8',
    secondaryColor: '#818CF8',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 73, leftX: 38, splitX: 50.5, rightX: 63 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 44,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'yuzu',
    name: 'Yuzu',
    title: 'Phù Thủy Ánh Sao',
    group: 'Nhân vật chính',
    kind: 'chibi',
    ownerName: 'Yuzu',
    paletteLabel: 'Tím oải hương · Vàng mật ong',
    description: 'Tiểu phù thủy tóc vàng hai bím đội mũ trăng sao rực rỡ, năng lượng tích cực, thích chống nạnh tự tin và tạo phép màu lên bản vẽ.',
    image: assetUrl('/characters/chibi-yuzu.webp'),
    isNew: true,
    signatureIdles: ['handsOnHips', 'joyHop', 'smugNod', 'waveHello', 'stretchYawn', 'inspectBoard'],
    accentColor: '#A855F7',
    secondaryColor: '#FACC15',
    recommendedRole: 'teacher',
    defaultFacing: 'left',
    legRig: { hipY: 74, leftX: 38, splitX: 50.5, rightX: 63 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 46,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'kuro',
    name: 'Kuro',
    title: 'Cáo Tuyết Đền Thần',
    group: 'Nhân vật chính',
    kind: 'chibi',
    ownerName: 'Kuro',
    paletteLabel: 'Trắng tuyết · Xanh đêm & Đỏ',
    description: 'Tiểu hồ ly tóc trắng tai cáo bông xù với chiếc nơ đỏ nổi bật, lanh lợi, hay nghiêng đầu tò mò và vẫy đuôi đầy tinh nghịch.',
    image: assetUrl('/characters/chibi-kuro.webp'),
    isNew: true,
    signatureIdles: ['smugNod', 'scratchHead', 'shyFidget', 'handsOnHips', 'waveHello', 'daydream'],
    accentColor: '#3B82F6',
    secondaryColor: '#EF4444',
    recommendedRole: 'student',
    defaultFacing: 'left',
    legRig: { hipY: 74, leftX: 38, splitX: 50.5, rightX: 63 },
    shadowConfig: {
      liftPx: 8,
      contactWidth: 46,
      contactHeight: 11,
      castShiftX: 6,
      castScaleY: 0.24,
      castSkewDeg: -26,
      castOpacity: 0.15,
    },
  },
  {
    id: 'pudding',
    name: 'Pudding',
    title: 'Mèo Bánh Flan Cherry',
    group: 'Sinh vật nhỏ',
    kind: 'creature',
    ownerName: 'Mochi',
    paletteLabel: 'Vàng kem · Caramel & Cherry',
    description: 'Bé mèo bánh flan ú na ú nần phủ sốt caramel và trái cherry đỏ mọng trên đầu, đi lạch bạch siêu cưng và hay lăn ra ngủ gật.',
    image: assetUrl('/characters/chibi-pudding.webp'),
    isNew: true,
    walkMotionClass: 'animate-usagi-waddle',
    signatureIdles: ['joyHop', 'humMusic', 'dozeOff', 'shyFidget', 'daydream', 'stretchYawn'],
    accentColor: '#F59E0B',
    secondaryColor: '#EF4444',
    recommendedRole: 'student',
    defaultFacing: 'left',
    shadowConfig: {
      liftPx: 14,
      contactWidth: 56,
      contactHeight: 13,
      castShiftX: 4,
      castScaleY: 0.25,
      castSkewDeg: -18,
      castOpacity: 0.14,
    },
  },
];

/** Nian and Dusk keep their default positions. Other additions follow newest-first. */
const CHIBI_ROSTER_ORDER = [
  'nian',
  'dusk',
  'hoshino',
  'mochi',
  'sora',
  'yuzu',
  'kuro',
  'pudding',
  'shizuku',
  'usagi_lady',
  'tomato_boy',
  'miku',
  'herstam',
  'v1_ultra_kill',
  'owl_black_cat',
  'main_nu',
  'tieu_dat',
  'rukia',
  'usagi',
  'min',
  'mini_dusk_bean',
  'dusk_bean',
  'mini_nian_bean',
  'nian_bean',
  'femme_soul',
] as const;
const CHIBI_ROSTER_ORDER_INDEX = new Map<string, number>(
  CHIBI_ROSTER_ORDER.map((id, index): [string, number] => [id, index])
);

export const CHIBI_ROSTER: ChibiCharacter[] = [...CHIBI_ROSTER_SOURCE].sort(
  (a, b) =>
    (CHIBI_ROSTER_ORDER_INDEX.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
    (CHIBI_ROSTER_ORDER_INDEX.get(b.id) ?? Number.MAX_SAFE_INTEGER)
);

export function getChibiById(id: string): ChibiCharacter {
  return CHIBI_ROSTER.find((c) => c.id === id) ?? CHIBI_ROSTER[0];
}

const CHARACTER_KIND_DISPLAY_SCALE: Record<CharacterKind, number> = {
  humanoid: 1.5,
  chibi: 1,
  creature: 1,
};

/** Applies a consistent larger presentation scale to human-proportioned characters. */
export function getCharacterDisplayScale(character: Pick<ChibiCharacter, 'kind' | 'displayScale'>): number {
  if (character.kind === 'humanoid') return Math.max(1.5, character.displayScale ?? 1);
  return (character.displayScale ?? 1) * CHARACTER_KIND_DISPLAY_SCALE[character.kind];
}

export function getCharacterSpriteForIdle(
  char: ChibiCharacter,
  idle: IdleAnimationKind,
  isMoving: boolean,
  drunkLevel = 0,
  walkFrameIndex = 0
): string {
  if (isMoving) {
    if (drunkLevel >= 3 && char.poseSprites?.drunkStagger) {
      return char.poseSprites.drunkStagger;
    }
    if (char.walkSprites && char.walkSprites.length > 0) {
      const idx = Math.abs(walkFrameIndex) % char.walkSprites.length;
      return char.walkSprites[idx];
    }
    return char.image;
  }
  return char.poseSprites?.[idle] ?? char.image;
}

export function getAllCharacterSpriteUrls(char: ChibiCharacter): string[] {
  const urls = new Set<string>([char.image]);
  if (char.poseSprites) {
    for (const url of Object.values(char.poseSprites)) {
      if (url) urls.add(url);
    }
  }
  if (char.walkSprites) {
    for (const url of char.walkSprites) {
      if (url) urls.add(url);
    }
  }
  return Array.from(urls);
}

export function shouldFlipSprite(
  facing: 'left' | 'right',
  defaultFacing: 'left' | 'right'
): boolean {
  return facing !== defaultFacing;
}

export interface ReactionOption {
  id: string;
  label: string;
  shortLabel: string;
  shortLabelEn?: string;
  color: string;
  linkedIdle: IdleAnimationKind;
  animationClass: string;
  /** Optional custom transparent sticker artwork for character-exclusive Emoji sets */
  emojiImage?: string;
}

export const REACTION_OPTIONS: ReactionOption[] = [
  {
    id: 'heart',
    label: 'Thích quá',
    shortLabel: 'Thích',
    shortLabelEn: 'Like',
    color: '#E11D48',
    linkedIdle: 'shyFidget',
    animationClass: 'animate-reaction-heart',
  },
  {
    id: 'idea',
    label: 'Hiểu rồi!',
    shortLabel: 'Hiểu rồi',
    shortLabelEn: 'Got it',
    color: '#2563EB',
    linkedIdle: 'smugNod',
    animationClass: 'animate-reaction-idea',
  },
  {
    id: 'question',
    label: 'Cho hỏi chút',
    shortLabel: 'Hỏi bài',
    shortLabelEn: 'Question',
    color: '#0F172A',
    linkedIdle: 'scratchHead',
    animationClass: 'animate-reaction-question',
  },
  {
    id: 'spark',
    label: 'Quá đỉnh',
    shortLabel: 'Tuyệt vời',
    shortLabelEn: 'Awesome',
    color: '#D97706',
    linkedIdle: 'handsOnHips',
    animationClass: 'animate-reaction-spark',
  },
  {
    id: 'wave',
    label: 'Chào cả lớp',
    shortLabel: 'Xin chào',
    shortLabelEn: 'Hello',
    color: '#0284C7',
    linkedIdle: 'stretchYawn',
    animationClass: 'animate-reaction-wave',
  },
  {
    id: 'angry',
    label: 'Tức giận quá!',
    shortLabel: 'Tức giận',
    shortLabelEn: 'Angry',
    color: '#DC2626',
    linkedIdle: 'angry',
    animationClass: 'animate-reaction-angry',
  },
];

export const MIKU_REACTION_OPTIONS: ReactionOption[] = [
  {
    id: 'miku_heart',
    label: 'Thả tim~',
    shortLabel: 'Thả tim',
    shortLabelEn: 'Heart',
    color: '#EC4899',
    linkedIdle: 'mikuHeart',
    animationClass: 'animate-reaction-heart',
    emojiImage: assetUrl('/sprites/miku_emoji_heart.webp'),
  },
  {
    id: 'miku_donut',
    label: 'Ăn Donut~',
    shortLabel: 'Donut',
    shortLabelEn: 'Donut',
    color: '#D97706',
    linkedIdle: 'mikuDonut',
    animationClass: 'animate-reaction-idea',
    emojiImage: assetUrl('/sprites/miku_emoji_donut.webp'),
  },
  {
    id: 'miku_laugh',
    label: 'Haha ><',
    shortLabel: 'Haha ><',
    shortLabelEn: 'Haha ><',
    color: '#E11D48',
    linkedIdle: 'mikuExcited',
    animationClass: 'animate-reaction-spark',
    emojiImage: assetUrl('/sprites/miku_emoji_laugh.webp'),
  },
  {
    id: 'miku_wink',
    label: 'Tinh nghịch :p',
    shortLabel: 'Tinh nghịch',
    shortLabelEn: 'Wink :p',
    color: '#2563EB',
    linkedIdle: 'mikuTease',
    animationClass: 'animate-reaction-wave',
    emojiImage: assetUrl('/sprites/miku_emoji_wink.webp'),
  },
  {
    id: 'miku_plush',
    label: 'Thỏ hồng!',
    shortLabel: 'Thỏ hồng',
    shortLabelEn: 'Plushie',
    color: '#DB2777',
    linkedIdle: 'mikuHeart',
    animationClass: 'animate-reaction-question',
    emojiImage: assetUrl('/sprites/miku_emoji_plush.webp'),
  },
  {
    id: 'miku_angry',
    label: 'Giận dỗi!',
    shortLabel: 'Giận dỗi',
    shortLabelEn: 'Pout!',
    color: '#DC2626',
    linkedIdle: 'angry',
    animationClass: 'animate-reaction-angry',
    emojiImage: assetUrl('/sprites/miku_emoji_angry.webp'),
  },
];

export const TOMATO_BOY_REACTION_OPTIONS: ReactionOption[] = [
  {
    id: 'tomato_idle',
    label: 'Cà chua tỉnh bơ',
    shortLabel: 'Tomato',
    shortLabelEn: 'Tomato',
    color: '#EF2929',
    linkedIdle: 'calmBreathe',
    animationClass: 'animate-anime-breathe',
    emojiImage: assetUrl('/sprites/tomato_boy_idle.webp'),
  },
  {
    id: 'tomato_sleep',
    label: 'Cà chua ngủ gật',
    shortLabel: 'Ngủ gật',
    shortLabelEn: 'Sleepy',
    color: '#7C3AED',
    linkedIdle: 'tomatoSleep',
    animationClass: 'animate-tomato-sleep',
    emojiImage: assetUrl('/sprites/tomato_boy_sleep.webp'),
  },
  {
    id: 'tomato_angry',
    label: 'Cà chua nổi cáu',
    shortLabel: 'Tức giận',
    shortLabelEn: 'Angry',
    color: '#DC2626',
    linkedIdle: 'angry',
    animationClass: 'animate-tomato-angry',
    emojiImage: assetUrl('/sprites/tomato_boy_angry.webp'),
  },
  {
    id: 'tomato_thumbs_up',
    label: 'Cà chua đồng ý',
    shortLabel: 'Đồng ý',
    shortLabelEn: 'Thumbs-up',
    color: '#16A34A',
    linkedIdle: 'tomatoThumbsUp',
    animationClass: 'animate-tomato-thumbs-up',
    emojiImage: assetUrl('/sprites/tomato_boy_thumbs_up.webp'),
  },
  {
    id: 'tomato_crying',
    label: 'Cà chua khóc nhè',
    shortLabel: 'Khóc nhè',
    shortLabelEn: 'Crying',
    color: '#38BDF8',
    linkedIdle: 'tomatoCry',
    animationClass: 'animate-tomato-cry',
    emojiImage: assetUrl('/sprites/tomato_boy_crying.webp'),
  },
  {
    id: 'tomato_sassy',
    label: 'Cà chua cà khịa',
    shortLabel: 'Cà khịa',
    shortLabelEn: 'Sassy',
    color: '#7C2D12',
    linkedIdle: 'tomatoSassy',
    animationClass: 'animate-tomato-sassy',
    emojiImage: assetUrl('/sprites/tomato_boy_sassy.webp'),
  },
  {
    id: 'tomato_flex',
    label: 'Cà chua khoe cơ',
    shortLabel: 'Khoe cơ',
    shortLabelEn: 'Flex',
    color: '#EA580C',
    linkedIdle: 'tomatoFlex',
    animationClass: 'animate-tomato-flex',
    emojiImage: assetUrl('/sprites/tomato_boy_flex.webp'),
  },
  {
    id: 'tomato_drooling',
    label: 'Cà chua thèm ăn',
    shortLabel: 'Thèm ăn',
    shortLabelEn: 'Drooling',
    color: '#DB2777',
    linkedIdle: 'tomatoDrool',
    animationClass: 'animate-tomato-drool',
    emojiImage: assetUrl('/sprites/tomato_boy_drooling.webp'),
  },
];

export const SHIZUKU_REACTION_OPTIONS: ReactionOption[] = [
  {
    id: 'shizuku_joy',
    label: 'Shizuku vui vẻ',
    shortLabel: 'Vui vẻ',
    shortLabelEn: 'Joy',
    color: '#F59E0B',
    linkedIdle: 'calmBreathe',
    animationClass: 'animate-reaction-spark',
    emojiImage: SHIZUKU_EMOTE_SPRITES.joy,
  },
  {
    id: 'shizuku_wonder',
    label: 'Shizuku thắc mắc',
    shortLabel: 'Ngạc nhiên',
    shortLabelEn: 'Wonder',
    color: '#8B5CF6',
    linkedIdle: 'calmBreathe',
    animationClass: 'animate-reaction-idea',
    emojiImage: SHIZUKU_EMOTE_SPRITES.surprised,
  },
  {
    id: 'shizuku_glasses',
    label: 'Shizuku chỉnh kính',
    shortLabel: 'Chỉnh kính',
    shortLabelEn: 'Adjust glasses',
    color: '#0F766E',
    linkedIdle: 'calmBreathe',
    animationClass: 'animate-reaction-idea',
    emojiImage: SHIZUKU_EMOTE_SPRITES.touchGlasses,
  },
  {
    id: 'shizuku_shy',
    label: 'Shizuku ngại ngùng',
    shortLabel: 'Ngại ngùng',
    shortLabelEn: 'Shy',
    color: '#F472B6',
    linkedIdle: 'shyFidget',
    animationClass: 'animate-reaction-heart',
    emojiImage: SHIZUKU_EMOTE_SPRITES.shy,
  },
  {
    id: 'shizuku_sit',
    label: 'Shizuku ngồi',
    shortLabel: 'Ngồi',
    shortLabelEn: 'Sit',
    color: '#2563EB',
    linkedIdle: 'calmBreathe',
    animationClass: 'animate-reaction-wave',
    emojiImage: SHIZUKU_EMOTE_SPRITES.sit,
  },
  {
    id: 'shizuku_angry',
    label: 'Shizuku khoanh tay phụng phịu',
    shortLabel: 'Phụng phịu',
    shortLabelEn: 'Hmph',
    color: '#DC2626',
    linkedIdle: 'angry',
    animationClass: 'animate-reaction-angry',
    emojiImage: SHIZUKU_EMOTE_SPRITES.hmph,
  },
  {
    id: 'shizuku_kick',
    label: 'Shizuku tung cú đá',
    shortLabel: 'Đá giận dỗi',
    shortLabelEn: 'Kick',
    color: '#B91C1C',
    linkedIdle: 'angry',
    animationClass: 'animate-reaction-angry',
    emojiImage: SHIZUKU_EMOTE_SPRITES.kick,
  },
  {
    id: 'shizuku_vacuum',
    label: 'Shizuku và máy hút bụi',
    shortLabel: 'Máy hút bụi',
    shortLabelEn: 'Vacuum',
    color: '#0F766E',
    linkedIdle: 'calmBreathe',
    animationClass: 'animate-reaction-spark',
    emojiImage: SHIZUKU_EMOTE_SPRITES.vacuum,
  },
];

export const USAGI_LADY_REACTION_OPTIONS: ReactionOption[] = [
  {
    id: 'usagi_lady_balloon',
    label: 'Cún bay như bong bóng',
    shortLabel: 'Cún bay',
    shortLabelEn: 'Balloon pup',
    color: '#EC4899',
    linkedIdle: 'usagiYaha',
    animationClass: 'animate-reaction-spark',
    emojiImage: USAGI_LADY_EMOTE_SPRITES.laughingBalloon,
  },
  {
    id: 'usagi_lady_sleep',
    label: 'Ngủ cùng cún',
    shortLabel: 'Ngủ cùng cún',
    shortLabelEn: 'Nap with pup',
    color: '#7C3AED',
    linkedIdle: 'dozeOff',
    animationClass: 'animate-reaction-question',
    emojiImage: USAGI_LADY_EMOTE_SPRITES.sleeping,
  },
  {
    id: 'usagi_lady_angry',
    label: 'Cả hai cùng tức giận',
    shortLabel: 'Tức giận',
    shortLabelEn: 'Both angry',
    color: '#DC2626',
    linkedIdle: 'angry',
    animationClass: 'animate-reaction-angry',
    emojiImage: USAGI_LADY_EMOTE_SPRITES.angry,
  },
  {
    id: 'usagi_lady_rage',
    label: 'Cún nổi giận dữ dội',
    shortLabel: 'Giận dữ',
    shortLabelEn: 'Rage',
    color: '#B91C1C',
    linkedIdle: 'angry',
    animationClass: 'animate-reaction-angry',
    emojiImage: USAGI_LADY_EMOTE_SPRITES.angryRage,
  },
  {
    id: 'usagi_lady_cry',
    label: 'Cùng khóc với cún',
    shortLabel: 'Khóc nhè',
    shortLabelEn: 'Crying',
    color: '#38BDF8',
    linkedIdle: 'dozeOff',
    animationClass: 'animate-reaction-question',
    emojiImage: USAGI_LADY_EMOTE_SPRITES.crying,
  },
  {
    id: 'usagi_lady_shy',
    label: 'Ngại ngùng bên cún',
    shortLabel: 'Ngại ngùng',
    shortLabelEn: 'Shy',
    color: '#F472B6',
    linkedIdle: 'shyFidget',
    animationClass: 'animate-reaction-heart',
    emojiImage: USAGI_LADY_EMOTE_SPRITES.shy,
  },
  {
    id: 'usagi_lady_joy',
    label: 'Vui vẻ cùng cún',
    shortLabel: 'Vui vẻ',
    shortLabelEn: 'Joy',
    color: '#F59E0B',
    linkedIdle: 'usagiYaha',
    animationClass: 'animate-reaction-spark',
    emojiImage: USAGI_LADY_EMOTE_SPRITES.joy,
  },
  {
    id: 'usagi_lady_confident',
    label: 'Tạo dáng tự tin',
    shortLabel: 'Tạo dáng',
    shortLabelEn: 'Pose',
    color: '#DB2777',
    linkedIdle: 'handsOnHips',
    animationClass: 'animate-reaction-heart',
    emojiImage: USAGI_LADY_EMOTE_SPRITES.confident,
  },
];

const ALL_REACTION_OPTIONS: ReactionOption[] = [
  ...REACTION_OPTIONS,
  ...MIKU_REACTION_OPTIONS,
  ...TOMATO_BOY_REACTION_OPTIONS,
  ...SHIZUKU_REACTION_OPTIONS,
  ...USAGI_LADY_REACTION_OPTIONS,
];

export function getReactionsForCharacter(avatarId?: string): ReactionOption[] {
  if (avatarId === 'miku') return MIKU_REACTION_OPTIONS;
  if (avatarId === 'tomato_boy') return TOMATO_BOY_REACTION_OPTIONS;
  if (avatarId === 'shizuku') return SHIZUKU_REACTION_OPTIONS;
  if (avatarId === 'usagi_lady') return USAGI_LADY_REACTION_OPTIONS;
  return REACTION_OPTIONS;
}

export function getReactionOptionById(reactionId: string): ReactionOption {
  return ALL_REACTION_OPTIONS.find((r) => r.id === reactionId) ?? REACTION_OPTIONS[0];
}
