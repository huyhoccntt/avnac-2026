import { assetUrl } from '../utils/assetUrl';
import { IdleAnimationKind } from '../types/board';

export type CharacterGroup = 'Nhân vật chính' | 'Sinh vật nhỏ';

export interface ChibiLegRig {
  hipY: number;
  leftX: number;
  splitX: number;
  rightX: number;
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
  ownerName: string;
  paletteLabel: string;
  description: string;
  image: string;
  poseSprites?: Partial<Record<IdleAnimationKind, string>>;
  /** Optional multi-frame walking/running sprite cycle for characters with dedicated motion artwork */
  walkSprites?: string[];
  /** Frame step interval (ms) when cycling walkSprites */
  walkFrameIntervalMs?: number;
  /** Mirrors the walk sprite horizontally on alternating steps for symmetric 2-frame left/right footstep cycles */
  walkAlternateMirror?: boolean;
  /** Optional custom CSS walk motion class overriding default chibi walk bounce */
  walkMotionClass?: string;
  /** Highlights newly added roster characters with a corner "Mới" / "New" tag */
  isNew?: boolean;
  /** True when created by the user via Custom Chibi Creator */
  isCustom?: boolean;
  signatureIdles: IdleAnimationKind[];
  accentColor: string;
  secondaryColor: string;
  recommendedRole: 'teacher' | 'student';
  /** Natural horizontal facing direction of the raw artwork sprite */
  defaultFacing: 'left' | 'right';
  /** Optional hip-pivoted walking leg rig (enabled for main humanoid characters) */
  legRig?: ChibiLegRig;
  /** Calibrated silhouette & contact shadow parameters hugging this sprite's foot/belly contour */
  shadowConfig: ChibiShadowConfig;
}

export const HERO_STUDIO_IMAGE = assetUrl('/src/assets/images/hero_endfield_studio_1798134076250.jpg');

const NIAN_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  handsOnHips: assetUrl('/src/assets/images/chibi_nian_hips_flat_1798140983818.jpg'),
  smugNod: assetUrl('/src/assets/images/chibi_nian_hips_flat_1798140983818.jpg'),
  scratchHead: assetUrl('/src/assets/images/chibi_nian_scratch_flat_1798140985453.jpg'),
  shyFidget: assetUrl('/src/assets/images/chibi_nian_scratch_flat_1798140985453.jpg'),
  stretchYawn: assetUrl('/src/assets/images/chibi_nian_stretch_flat_1798140987330.jpg'),
  humMusic: assetUrl('/src/assets/images/chibi_nian_stretch_flat_1798140987330.jpg'),
};

const DUSK_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  handsOnHips: assetUrl('/src/assets/images/chibi_dusk_hips_flat_1798140989076.jpg'),
  inspectBoard: assetUrl('/src/assets/images/chibi_dusk_hips_flat_1798140989076.jpg'),
  smugNod: assetUrl('/src/assets/images/chibi_dusk_hips_flat_1798140989076.jpg'),
  scratchHead: assetUrl('/src/assets/images/chibi_dusk_scratch_flat_1798140989591.jpg'),
  shyFidget: assetUrl('/src/assets/images/chibi_dusk_scratch_flat_1798140989591.jpg'),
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
  shyFidget: assetUrl('/src/assets/images/min_2d_pout_flat_1798380110706.jpg'),
  dozeOff: assetUrl('/src/assets/images/min_2d_pout_flat_1798380110706.jpg'),
};

const USAGI_POSE_SPRITES: Partial<Record<IdleAnimationKind, string>> = {
  usagiYaha: assetUrl('/src/assets/images/usagi_happy_hop_1798379321984.jpg'),
  humMusic: assetUrl('/src/assets/images/usagi_happy_hop_1798379321984.jpg'),
  stretchYawn: assetUrl('/src/assets/images/usagi_happy_hop_1798379321984.jpg'),
  handsOnHips: assetUrl('/src/assets/images/usagi_smug_hips_1798380668104.jpg'),
  smugNod: assetUrl('/src/assets/images/usagi_smug_hips_1798380668104.jpg'),
  scratchHead: assetUrl('/src/assets/images/usagi_confused_tilt_1798379322632.jpg'),
  inspectBoard: assetUrl('/src/assets/images/usagi_confused_tilt_1798379322632.jpg'),
  shyFidget: assetUrl('/src/assets/images/usagi_shy_blush_1798380668275.jpg'),
  usagiSquish: assetUrl('/src/assets/images/usagi_sleepy_blob_1798379324068.jpg'),
  dozeOff: assetUrl('/src/assets/images/usagi_sleepy_blob_1798379324068.jpg'),
  daydream: assetUrl('/src/assets/images/usagi_sleepy_blob_1798379324068.jpg'),
};

// Crisp raised-foot waddle stride paired with alternating left/right step mirror for clear, smooth footsteps
const USAGI_WALK_SPRITES: string[] = [
  assetUrl('/src/assets/images/usagi_walk_step_right_1798381628657.jpg'),
];

export const CHIBI_ROSTER: ChibiCharacter[] = [
  {
    id: 'nian',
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
    name: 'Femme Soule',
    title: 'Chibi Tửu Quán',
    group: 'Nhân vật chính',
    ownerName: 'Femme Soule',
    paletteLabel: 'Hồng phấn · Đen Gothic',
    description: 'Nhân vật game uống rượu với dáng mời rượu mặc định, bộ hoạt ảnh nhấp rượu, tung xu đầu lâu, ngà ngà say và bước đi lảo đảo riêng biệt.',
    image: assetUrl('/src/assets/images/femme_soule_toast_default_1798380667586.jpg'),
    poseSprites: FEMME_SOULE_POSE_SPRITES,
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
    name: 'Min',
    title: 'Chibi Lolita',
    group: 'Nhân vật chính',
    ownerName: 'Min',
    paletteLabel: 'Hồng pastel · Vàng kem',
    description: 'Nhân vật chibi 2D phong cách Lolita hồng phấn ngọt ngào, hay chống nạnh nháy mắt, vẫy chào rạng rỡ, gãi đầu ngơ ngác và mếu máo nũng nịu.',
    image: assetUrl('/src/assets/images/min_2d_hips_flat_1798380112572.jpg'),
    isNew: true,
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
    id: 'nian_bean',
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
    name: 'Usagi',
    title: 'Thỏ Béo Fatsagi',
    group: 'Sinh vật nhỏ',
    ownerName: 'Usagi',
    paletteLabel: 'Vàng kem · Má hồng',
    description: 'Chú thỏ tròn mũm mĩm lấy cảm hứng từ Fatsagi, hay hô Yaha phấn khích, nghiêng đầu ngơ ngác, tan chảy như bánh mochi và chạy lạch bạch cực hài.',
    image: assetUrl('/src/assets/images/usagi_base_chibi_1798379322906.jpg'),
    isNew: true,
    poseSprites: USAGI_POSE_SPRITES,
    walkSprites: USAGI_WALK_SPRITES,
    walkFrameIntervalMs: 195,
    walkAlternateMirror: true,
    walkMotionClass: 'animate-usagi-waddle',
    signatureIdles: ['usagiYaha', 'usagiSquish', 'handsOnHips', 'scratchHead', 'shyFidget', 'dozeOff'],
    accentColor: '#F59E0B',
    secondaryColor: '#FDA4AF',
    recommendedRole: 'student',
    defaultFacing: 'left',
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
    id: 'hoshino',
    name: 'Hoshino',
    title: 'Huy(Đẹp Gái) · Blue Archive',
    group: 'Nhân vật chính',
    ownerName: 'Hoshino',
    paletteLabel: 'Hồng phấn · Xanh đêm',
    description: 'Takanashi Hoshino phong cách Chibi siêu đáng yêu — chuyên hướng dẫn và tấu hài ở Trạm Dừng Chân.',
    image: assetUrl('/npcs/npc-huy-hoshino.jpg'),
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
    ownerName: 'Mochi',
    paletteLabel: 'Hồng dâu · Kem sữa',
    description: 'Cô bé tai mèo tóc hồng pastel mặc áo len kem cực ngọt ngào, thích nhảy nhót vui vẻ và thả tim khắp bảng vẽ.',
    image: assetUrl('/characters/chibi-mochi.jpg'),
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
    ownerName: 'Sora',
    paletteLabel: 'Xanh bầu trời · Trắng mây',
    description: 'Nhân vật chibi tóc xanh trời kẹp tóc đám mây, diện áo hoodie thủy thủ dịu mắt, hay thả hồn mơ màng và gật gù lắng nghe.',
    image: assetUrl('/characters/chibi-sora.jpg'),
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
    ownerName: 'Yuzu',
    paletteLabel: 'Tím oải hương · Vàng mật ong',
    description: 'Tiểu phù thủy tóc vàng hai bím đội mũ trăng sao rực rỡ, năng lượng tích cực, thích chống nạnh tự tin và tạo phép màu lên bản vẽ.',
    image: assetUrl('/characters/chibi-yuzu.jpg'),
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
    ownerName: 'Kuro',
    paletteLabel: 'Trắng tuyết · Xanh đêm & Đỏ',
    description: 'Tiểu hồ ly tóc trắng tai cáo bông xù với chiếc nơ đỏ nổi bật, lanh lợi, hay nghiêng đầu tò mò và vẫy đuôi đầy tinh nghịch.',
    image: assetUrl('/characters/chibi-kuro.jpg'),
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
    ownerName: 'Mochi',
    paletteLabel: 'Vàng kem · Caramel & Cherry',
    description: 'Bé mèo bánh flan ú na ú nần phủ sốt caramel và trái cherry đỏ mọng trên đầu, đi lạch bạch siêu cưng và hay lăn ra ngủ gật.',
    image: assetUrl('/characters/chibi-pudding.jpg'),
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

const CUSTOM_CHIBIS_STORAGE_KEY = 'anva_custom_chibis_v1';

export function loadCustomChibis(): ChibiCharacter[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_CHIBIS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ChibiCharacter =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.image === 'string')
    );
  } catch {
    return [];
  }
}

export function saveCustomChibi(input: {
  name: string;
  title?: string;
  image: string;
  accentColor?: string;
  defaultFacing?: 'left' | 'right';
}): ChibiCharacter {
  const created: ChibiCharacter = {
    id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim() || 'Chibi Riêng',
    title: input.title?.trim() || 'Nhân vật tự tạo',
    group: 'Nhân vật chính',
    ownerName: input.name.trim() || 'Custom',
    paletteLabel: 'Tự thiết kế',
    description: 'Nhân vật Chibi do bạn tự tạo và lưu ngay trên trình duyệt.',
    image: input.image,
    isNew: true,
    isCustom: true,
    signatureIdles: ['daydream', 'handsOnHips', 'scratchHead', 'smugNod', 'humMusic'],
    accentColor: input.accentColor || '#2563EB',
    secondaryColor: '#EC4899',
    recommendedRole: 'student',
    defaultFacing: input.defaultFacing ?? 'left',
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
  };
  const next = [created, ...loadCustomChibis()].slice(0, 12);
  try {
    window.localStorage.setItem(CUSTOM_CHIBIS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return created;
}

export function deleteCustomChibi(id: string): ChibiCharacter[] {
  const next = loadCustomChibis().filter((c) => c.id !== id);
  try {
    window.localStorage.setItem(CUSTOM_CHIBIS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getAllChibis(): ChibiCharacter[] {
  return [...CHIBI_ROSTER, ...loadCustomChibis()];
}

export function getChibiById(id: string): ChibiCharacter {
  return getAllChibis().find((c) => c.id === id) ?? CHIBI_ROSTER[0];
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
  color: string;
  linkedIdle: IdleAnimationKind;
  animationClass: string;
}

export const REACTION_OPTIONS: ReactionOption[] = [
  {
    id: 'heart',
    label: 'Thích quá',
    shortLabel: 'Thích',
    color: '#E11D48',
    linkedIdle: 'shyFidget',
    animationClass: 'animate-reaction-heart',
  },
  {
    id: 'idea',
    label: 'Hiểu rồi!',
    shortLabel: 'Hiểu rồi',
    color: '#2563EB',
    linkedIdle: 'smugNod',
    animationClass: 'animate-reaction-idea',
  },
  {
    id: 'question',
    label: 'Cho hỏi chút',
    shortLabel: 'Hỏi bài',
    color: '#0F172A',
    linkedIdle: 'scratchHead',
    animationClass: 'animate-reaction-question',
  },
  {
    id: 'spark',
    label: 'Quá đỉnh',
    shortLabel: 'Tuyệt vời',
    color: '#D97706',
    linkedIdle: 'handsOnHips',
    animationClass: 'animate-reaction-spark',
  },
  {
    id: 'wave',
    label: 'Chào cả lớp',
    shortLabel: 'Xin chào',
    color: '#0284C7',
    linkedIdle: 'stretchYawn',
    animationClass: 'animate-reaction-wave',
  },
];

export function getReactionOptionById(reactionId: string): ReactionOption {
  return REACTION_OPTIONS.find((r) => r.id === reactionId) ?? REACTION_OPTIONS[0];
}
