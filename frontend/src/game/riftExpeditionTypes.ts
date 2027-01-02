import { assetUrl } from '../utils/assetUrl';
export type Direction = 'N' | 'E' | 'S' | 'W';

export type EquipmentSlot = 'permit' | 'survey' | 'tactical';
export type EquipmentStatus = 'ok' | 'broken' | 'missing';

export type Faction = 'exploration' | 'saboteur';
export type PublicRole = 'supervisor' | 'security' | 'operator' | 'surveyor' | 'intern';

export type GoalVariant = 'exit' | 'void' | 'sealed';
export type GoalMode = 'standard' | 'hardcore';

export type PathTemplateId =
  | 'P01' | 'P02' | 'P03' | 'P04' | 'P05' | 'P06' | 'P07'
  | 'D01' | 'D02' | 'D03' | 'D04' | 'D05' | 'D06' | 'D07' | 'D08' | 'D09';

export type ActionCardKind =
  | 'permit_suspended'
  | 'survey_offline'
  | 'tactical_offline'
  | 'reissue_permit'
  | 'repair_survey'
  | 'repair_tactical'
  | 'flex_permit_survey'
  | 'flex_permit_tactical'
  | 'flex_survey_tactical'
  | 'demolition'
  | 'field_scan';

export interface PathCardTemplate {
  id: PathTemplateId;
  name: string;
  nameVi: string;
  ports: Direction[];
  connected: boolean;
  count: number;
  image: string;
}

export type ExpeditionCard =
  | {
      uid: string;
      category: 'path';
      templateId: PathTemplateId;
      ports: Direction[];
      connected: boolean;
    }
  | {
      uid: string;
      category: 'action';
      kind: ActionCardKind;
    };

export interface BoardTile {
  x: number;
  y: number;
  kind: 'start' | 'path' | 'goal';
  templateId: string;
  ports: Direction[];
  connected: boolean;
  rotated180: boolean;
  goalVariant?: GoalVariant;
  revealed?: boolean;
  playedByName?: string;
}

export interface ExpeditionPlayer {
  id: string;
  name: string;
  isHuman: boolean;
  publicRole: PublicRole;
  faction: Faction;
  equipment: Record<EquipmentSlot, EquipmentStatus>;
  skillUsed: boolean;
  hand: ExpeditionCard[];
  missedDraws: number;
  knownGoals: Record<string, GoalVariant>; // coordKey -> GoalVariant
}

export interface ExpeditionLogEntry {
  id: number;
  turn: number;
  actorName: string;
  tone: 'info' | 'blue' | 'yellow' | 'red' | 'emerald';
  message: string;
}

export interface ExpeditionGameState {
  phase: 'playing' | 'ended';
  playerCount: number;
  mode: 'vs_bot' | 'hotseat';
  goalMode: GoalMode;
  initialHandSize: number;
  turnNumber: number;
  activePlayerIndex: number;
  skillUsedThisTurn: boolean;
  players: ExpeditionPlayer[];
  board: Record<string, BoardTile>;
  drawDeck: ExpeditionCard[];
  discardPile: ExpeditionCard[];
  leftoverFaction: Faction;
  winner: Faction | null;
  winReason: 'exit_reached' | 'void_breached' | 'stranded_no_cards' | null;
  triggerCoord: string | null;
  log: ExpeditionLogEntry[];
}

export interface AssetChecklistItem {
  id: string;
  group: 'roles' | 'paths' | 'goals' | 'actions' | 'status' | 'backs';
  label: string;
  countNote: string;
  src: string | null;
  status: 'ready' | 'pending';
  note?: string;
}

export const RIFT_ROLE_META: Record<
  PublicRole,
  {
    nameEn: string;
    nameVi: string;
    shortVi: string;
    skillTitleVi: string;
    skillDescVi: string;
    hasActiveSkill: boolean;
    image: string;
  }
> = {
  supervisor: {
    nameEn: 'Supervisor',
    nameVi: 'Giám sát viên',
    shortVi: 'Giám sát',
    skillTitleVi: 'Cấp lại Giấy phép',
    skillDescVi: '1 lần/ván: khôi phục Giấy phép xây dựng cho 1 người bất kỳ (gồm bản thân).',
    hasActiveSkill: true,
    image: assetUrl('/assets/rift-expedition/roles/supervisor.webp'),
  },
  security: {
    nameEn: 'Security Officer',
    nameVi: 'Nhân viên An ninh',
    shortVi: 'An ninh',
    skillTitleVi: 'Bảo trì Thiết bị',
    skillDescVi: '1 lần/ván: khôi phục 1 Thiết bị Quan trắc hoặc Chiến thuật cho 1 người bất kỳ.',
    hasActiveSkill: true,
    image: assetUrl('/assets/rift-expedition/roles/security.webp'),
  },
  operator: {
    nameEn: 'Operator',
    nameVi: 'Nhân viên vận hành',
    shortVi: 'Vận hành',
    skillTitleVi: 'Phá dỡ khẩn cấp',
    skillDescVi: '1 lần/ván: phá hủy 1 lá đường đi đã đặt trên bản đồ (không phá trạm/cổng).',
    hasActiveSkill: true,
    image: assetUrl('/assets/rift-expedition/roles/operator.webp'),
  },
  surveyor: {
    nameEn: 'Surveyor',
    nameVi: 'Quan trắc viên',
    shortVi: 'Quan trắc',
    skillTitleVi: 'Tình báo cổng đầu ván',
    skillDescVi: 'Bị động: biết trước 1 trong 3 cổng mục tiêu. Khởi đầu thiếu Thiết bị Chiến thuật (cần sửa mới xây được).',
    hasActiveSkill: false,
    image: assetUrl('/assets/rift-expedition/roles/surveyor.webp'),
  },
  intern: {
    nameEn: 'Internship',
    nameVi: 'Thực tập sinh',
    shortVi: 'Thực tập',
    skillTitleVi: 'Không có kỹ năng',
    skillDescVi: 'Đầy đủ 3 thiết bị chuẩn, không có kỹ năng đặc biệt. Tăng số lượng khi bàn đông người.',
    hasActiveSkill: false,
    image: assetUrl('/assets/rift-expedition/roles/intern.webp'),
  },
};

export const RIFT_FACTION_META: Record<
  Faction,
  {
    nameEn: string;
    nameVi: string;
    goalVi: string;
    image: string;
  }
> = {
  exploration: {
    nameEn: 'Exploration Team',
    nameVi: 'Đội Thám Hiểm',
    goalVi: 'Nối đường thông từ Trạm Xuất Phát tới Cổng Thoát (G01 Exit Gate).',
    image: assetUrl('/assets/rift-expedition/roles/faction_exploration.webp'),
  },
  saboteur: {
    nameEn: 'Saboteur Team',
    nameVi: 'Kẻ Phá Hoại',
    goalVi: 'Dẫn đội vào Cổng Hư Vô (G02) hoặc làm đội kẹt bài (thiếu 2 lá trên tay).',
    image: assetUrl('/assets/rift-expedition/roles/faction_saboteur.webp'),
  },
};

export const RIFT_EQUIPMENT_META: Record<
  EquipmentSlot,
  {
    nameVi: string;
    shortVi: string;
    okImage: string;
    brokenImage: string;
  }
> = {
  permit: {
    nameVi: 'Giấy phép xây dựng',
    shortVi: 'Giấy phép',
    okImage: assetUrl('/assets/rift-expedition/actions/status_permit.webp'),
    brokenImage: assetUrl('/assets/rift-expedition/actions/permit_suspended.webp'),
  },
  survey: {
    nameVi: 'Thiết bị quan trắc',
    shortVi: 'Quan trắc',
    okImage: assetUrl('/assets/rift-expedition/actions/status_survey.webp'),
    brokenImage: assetUrl('/assets/rift-expedition/actions/survey_offline.webp'),
  },
  tactical: {
    nameVi: 'Thiết bị chiến thuật',
    shortVi: 'Chiến thuật',
    okImage: assetUrl('/assets/rift-expedition/actions/status_tactical.webp'),
    brokenImage: assetUrl('/assets/rift-expedition/actions/tactical_offline.webp'),
  },
};

export const RIFT_ACTION_META: Record<
  ActionCardKind,
  {
    nameEn: string;
    nameVi: string;
    shortDescVi: string;
    kind: 'break' | 'repair' | 'demolition' | 'scan';
    slots?: EquipmentSlot[];
    count: number;
    image: string | null;
  }
> = {
  permit_suspended: {
    nameEn: 'Permit Suspended',
    nameVi: 'Đình chỉ giấy phép',
    shortDescVi: 'Khóa Giấy phép xây dựng của 1 người chơi.',
    kind: 'break',
    slots: ['permit'],
    count: 3,
    image: assetUrl('/assets/rift-expedition/actions/permit_suspended.webp'),
  },
  survey_offline: {
    nameEn: 'Survey Offline',
    nameVi: 'Hỏng TB quan trắc',
    shortDescVi: 'Làm hỏng Thiết bị quan trắc của 1 người chơi.',
    kind: 'break',
    slots: ['survey'],
    count: 3,
    image: assetUrl('/assets/rift-expedition/actions/survey_offline.webp'),
  },
  tactical_offline: {
    nameEn: 'Tactical Offline',
    nameVi: 'Hỏng TB chiến thuật',
    shortDescVi: 'Làm hỏng Thiết bị chiến thuật của 1 người chơi.',
    kind: 'break',
    slots: ['tactical'],
    count: 3,
    image: assetUrl('/assets/rift-expedition/actions/tactical_offline.webp'),
  },
  reissue_permit: {
    nameEn: 'Reissue Permit',
    nameVi: 'Cấp lại giấy phép',
    shortDescVi: 'Phục hồi Giấy phép xây dựng cho 1 người chơi.',
    kind: 'repair',
    slots: ['permit'],
    count: 2,
    image: assetUrl('/assets/rift-expedition/actions/reissue_permit.webp'),
  },
  repair_survey: {
    nameEn: 'Repair Survey',
    nameVi: 'Sửa TB quan trắc',
    shortDescVi: 'Phục hồi Thiết bị quan trắc cho 1 người chơi.',
    kind: 'repair',
    slots: ['survey'],
    count: 2,
    image: assetUrl('/assets/rift-expedition/actions/repair_survey.webp'),
  },
  repair_tactical: {
    nameEn: 'Repair Tactical',
    nameVi: 'Sửa TB chiến thuật',
    shortDescVi: 'Phục hồi Thiết bị chiến thuật cho 1 người chơi.',
    kind: 'repair',
    slots: ['tactical'],
    count: 2,
    image: assetUrl('/assets/rift-expedition/actions/repair_tactical.webp'),
  },
  flex_permit_survey: {
    nameEn: 'Flex: Permit / Survey',
    nameVi: 'Sửa đôi: GP / Quan trắc',
    shortDescVi: 'Phục hồi Giấy phép HOẶC TB quan trắc.',
    kind: 'repair',
    slots: ['permit', 'survey'],
    count: 1,
    image: assetUrl('/assets/rift-expedition/actions/flex_permit_survey.webp'),
  },
  flex_permit_tactical: {
    nameEn: 'Flex: Permit / Tactical',
    nameVi: 'Sửa đôi: GP / Chiến thuật',
    shortDescVi: 'Phục hồi Giấy phép HOẶC TB chiến thuật.',
    kind: 'repair',
    slots: ['permit', 'tactical'],
    count: 1,
    image: assetUrl('/assets/rift-expedition/actions/flex_permit_tactical.webp'),
  },
  flex_survey_tactical: {
    nameEn: 'Flex: Survey / Tactical',
    nameVi: 'Sửa đôi: QT / Chiến thuật',
    shortDescVi: 'Phục hồi TB quan trắc HOẶC TB chiến thuật.',
    kind: 'repair',
    slots: ['survey', 'tactical'],
    count: 1,
    image: assetUrl('/assets/rift-expedition/actions/flex_survey_tactical.webp'),
  },
  demolition: {
    nameEn: 'Demolition',
    nameVi: 'Phá dỡ',
    shortDescVi: 'Phá hủy 1 lá đường đi đã đặt trên bàn.',
    kind: 'demolition',
    count: 3,
    image: assetUrl('/assets/rift-expedition/actions/demolition.webp'),
  },
  field_scan: {
    nameEn: 'Field Scan',
    nameVi: 'Quét địa hình',
    shortDescVi: 'Bí mật xem trước 1 trong 3 cổng mục tiêu.',
    kind: 'scan',
    count: 6,
    image: assetUrl('/assets/rift-expedition/actions/field_scan.webp'),
  },
};

export const RIFT_PATH_TEMPLATES: PathCardTemplate[] = [
  { id: 'P01', name: 'Horizontal', nameVi: 'Đường ngang', ports: ['E', 'W'], connected: true, count: 4, image: assetUrl('/assets/rift-expedition/paths/P01.webp') },
  { id: 'P02', name: 'Vertical', nameVi: 'Đường dọc', ports: ['N', 'S'], connected: true, count: 3, image: assetUrl('/assets/rift-expedition/paths/P02.webp') },
  { id: 'P03', name: 'Bend NW', nameVi: 'Góc cong Bắc–Tây', ports: ['N', 'W'], connected: true, count: 4, image: assetUrl('/assets/rift-expedition/paths/P03.webp') },
  { id: 'P04', name: 'Bend SW', nameVi: 'Góc cong Nam–Tây', ports: ['S', 'W'], connected: true, count: 5, image: assetUrl('/assets/rift-expedition/paths/P04.webp') },
  { id: 'P05', name: 'T NEW', nameVi: 'Ngã ba Bắc–Đông–Tây', ports: ['N', 'E', 'W'], connected: true, count: 5, image: assetUrl('/assets/rift-expedition/paths/P05.webp') },
  { id: 'P06', name: 'T NSW', nameVi: 'Ngã ba Bắc–Nam–Tây', ports: ['N', 'S', 'W'], connected: true, count: 5, image: assetUrl('/assets/rift-expedition/paths/P06.webp') },
  { id: 'P07', name: 'Four-Way', nameVi: 'Ngã tư', ports: ['N', 'E', 'S', 'W'], connected: true, count: 5, image: assetUrl('/assets/rift-expedition/paths/P07.webp') },
  { id: 'D01', name: 'Dead End N', nameVi: 'Đường cụt Bắc', ports: ['N'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D01.webp') },
  { id: 'D02', name: 'Dead End W', nameVi: 'Đường cụt Tây', ports: ['W'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D02.webp') },
  { id: 'D03', name: 'Blocked NS', nameVi: 'Chặn rào Bắc–Nam', ports: ['N', 'S'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D03.webp') },
  { id: 'D04', name: 'Blocked EW', nameVi: 'Chặn rào Đông–Tây', ports: ['E', 'W'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D04.webp') },
  { id: 'D05', name: 'Blocked NW', nameVi: 'Chặn rào Bắc–Tây', ports: ['N', 'W'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D05.webp') },
  { id: 'D06', name: 'Blocked SW', nameVi: 'Chặn rào Nam–Tây', ports: ['S', 'W'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D06.webp') },
  { id: 'D07', name: 'Blocked NEW', nameVi: 'Chặn rào B–Đ–T', ports: ['N', 'E', 'W'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D07.webp') },
  { id: 'D08', name: 'Blocked NSW', nameVi: 'Chặn rào B–N–T', ports: ['N', 'S', 'W'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D08.webp') },
  { id: 'D09', name: 'Blocked NESW', nameVi: 'Chặn rào 4 hướng', ports: ['N', 'E', 'S', 'W'], connected: false, count: 1, image: assetUrl('/assets/rift-expedition/paths/D09.webp') },
];

export const RIFT_FIXED_PATH_IMAGES = {
  start: assetUrl('/assets/rift-expedition/paths/S01.webp'),
  exit: assetUrl('/assets/rift-expedition/paths/G01.webp'),
  void: assetUrl('/assets/rift-expedition/paths/G02.webp'),
  sealed: assetUrl('/assets/rift-expedition/paths/G03.webp'),
  goalBack: assetUrl('/assets/rift-expedition/paths/goal_back.webp'),
  deckBack: assetUrl('/assets/rift-expedition/paths/deck_back.webp'),
  factionBack: assetUrl('/assets/rift-expedition/roles/faction_back.webp'),
} as const;

export const RIFT_EXPEDITION_ASSET_CHECKLIST: AssetChecklistItem[] = [
  // Roles & Factions (8/8 Ready)
  { id: 'role_supervisor', group: 'roles', label: '01 Supervisor (Giám sát viên)', countNote: '1 thẻ', src: RIFT_ROLE_META.supervisor.image, status: 'ready' },
  { id: 'role_security', group: 'roles', label: '02 Security Officer (An ninh)', countNote: '1 thẻ', src: RIFT_ROLE_META.security.image, status: 'ready' },
  { id: 'role_operator', group: 'roles', label: '03 Operator (Vận hành)', countNote: '1 thẻ', src: RIFT_ROLE_META.operator.image, status: 'ready' },
  { id: 'role_surveyor', group: 'roles', label: '04 Surveyor (Quan trắc viên)', countNote: '1 thẻ', src: RIFT_ROLE_META.surveyor.image, status: 'ready' },
  { id: 'role_intern', group: 'roles', label: '05 Intern (Thực tập sinh)', countNote: '1–6 thẻ', src: RIFT_ROLE_META.intern.image, status: 'ready' },
  { id: 'faction_exp', group: 'roles', label: '06 Exploration Team (Phe Thám hiểm)', countNote: '7 thẻ', src: RIFT_FACTION_META.exploration.image, status: 'ready' },
  { id: 'faction_sab', group: 'roles', label: '07 Saboteur Team (Phe Phá hoại)', countNote: '4 thẻ', src: RIFT_FACTION_META.saboteur.image, status: 'ready' },
  { id: 'faction_back', group: 'backs', label: '08 Secret Faction Back (Mặt lưng phe)', countNote: 'dùng chung', src: RIFT_FIXED_PATH_IMAGES.factionBack, status: 'ready' },

  // Goal & Start (5/5 Ready)
  { id: 's01', group: 'goals', label: 'S01 Start Hub (Trạm xuất phát)', countNote: '1 lá', src: RIFT_FIXED_PATH_IMAGES.start, status: 'ready' },
  { id: 'g01', group: 'goals', label: 'G01 Exit Gate (Lối thoát)', countNote: '1 lá', src: RIFT_FIXED_PATH_IMAGES.exit, status: 'ready' },
  { id: 'g02', group: 'goals', label: 'G02 Void Gate (Cổng hư vô)', countNote: '1–2 lá', src: RIFT_FIXED_PATH_IMAGES.void, status: 'ready' },
  { id: 'g03', group: 'goals', label: 'G03 Sealed Gate (Cổng niêm phong)', countNote: '0–1 lá', src: RIFT_FIXED_PATH_IMAGES.sealed, status: 'ready' },
  { id: 'goal_back', group: 'backs', label: 'Mặt lưng 3 Cổng mục tiêu', countNote: 'dùng chung', src: RIFT_FIXED_PATH_IMAGES.goalBack, status: 'ready' },

  // Path cards (16/16 templates ready = 40 cards)
  ...RIFT_PATH_TEMPLATES.map((tpl): AssetChecklistItem => ({
    id: tpl.id,
    group: 'paths',
    label: `${tpl.id} ${tpl.name} (${tpl.nameVi})`,
    countNote: `${tpl.count} lá`,
    src: tpl.image,
    status: 'ready',
  })),

  // Status cards (3/3 Ready — remastered HD)
  { id: 'st_permit', group: 'status', label: 'BUILD PERMIT (Giấy phép chuẩn)', countNote: 'mẫu trạng thái', src: RIFT_EQUIPMENT_META.permit.okImage, status: 'ready' },
  { id: 'st_survey', group: 'status', label: 'SURVEY DEVICE (TB quan trắc)', countNote: 'mẫu trạng thái', src: RIFT_EQUIPMENT_META.survey.okImage, status: 'ready' },
  { id: 'st_tactical', group: 'status', label: 'TACTICAL DEVICE (TB chiến thuật)', countNote: 'mẫu trạng thái', src: RIFT_EQUIPMENT_META.tactical.okImage, status: 'ready' },

  // Action cards (11/11 Ready — remastered HD + generated Flex Repair)
  { id: 'act_break_permit', group: 'actions', label: 'Permit Suspended (Đình chỉ GP)', countNote: '3 lá', src: RIFT_ACTION_META.permit_suspended.image, status: 'ready' },
  { id: 'act_break_survey', group: 'actions', label: 'Survey Offline (Hỏng QT)', countNote: '3 lá', src: RIFT_ACTION_META.survey_offline.image, status: 'ready' },
  { id: 'act_break_tactical', group: 'actions', label: 'Tactical Offline (Hỏng TC)', countNote: '3 lá', src: RIFT_ACTION_META.tactical_offline.image, status: 'ready' },
  { id: 'act_rep_permit', group: 'actions', label: 'Reissue Permit (Cấp lại GP)', countNote: '2 lá', src: RIFT_ACTION_META.reissue_permit.image, status: 'ready' },
  { id: 'act_rep_survey', group: 'actions', label: 'Repair Survey (Sửa QT)', countNote: '2 lá', src: RIFT_ACTION_META.repair_survey.image, status: 'ready' },
  { id: 'act_rep_tactical', group: 'actions', label: 'Repair Tactical (Sửa TC)', countNote: '2 lá', src: RIFT_ACTION_META.repair_tactical.image, status: 'ready' },
  { id: 'act_flex_st', group: 'actions', label: 'Flex Repair: Survey / Tactical', countNote: '1 lá', src: RIFT_ACTION_META.flex_survey_tactical.image, status: 'ready' },
  { id: 'act_demo', group: 'actions', label: 'Demolition (Phá dỡ)', countNote: '3 lá', src: RIFT_ACTION_META.demolition.image, status: 'ready' },
  { id: 'act_scan', group: 'actions', label: 'Field Scan (Quét địa hình)', countNote: '6 lá', src: RIFT_ACTION_META.field_scan.image, status: 'ready' },
  { id: 'act_flex_ps', group: 'actions', label: 'Flex Repair: Permit / Survey', countNote: '1 lá', src: RIFT_ACTION_META.flex_permit_survey.image, status: 'ready' },
  { id: 'act_flex_pt', group: 'actions', label: 'Flex Repair: Permit / Tactical', countNote: '1 lá', src: RIFT_ACTION_META.flex_permit_tactical.image, status: 'ready' },

  // Shared Draw Deck Back (Ready)
  { id: 'deck_back', group: 'backs', label: 'Mặt lưng bộ bài rút (Path + Action)', countNote: '67 lá', src: RIFT_FIXED_PATH_IMAGES.deckBack, status: 'ready' },
];
