import type { RefluxEndingId, RefluxMode } from './drunkenRefluxTypes.ts';

export type RefluxAchievementId =
  | 'first_reflux'
  | 'trickster'
  | 'pukey_kiss_master'
  | 'overkill_lord'
  | 'abv_99'
  | 'soul_candle_revive'
  | 'bunny_finder'
  | 'sin_collector'
  | 'team_champion'
  | 'true_ending';

export interface RefluxAchievementDef {
  id: RefluxAchievementId;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
  icon: string;
}

export const REFLUX_ACHIEVEMENT_CATALOG: Record<RefluxAchievementId, RefluxAchievementDef> = {
  first_reflux: {
    id: 'first_reflux',
    titleVi: 'Pukey · Trào Ngược Đầu Tiên',
    titleEn: 'Pukey',
    descVi: 'Đẩy Femme Soule hoặc đối thủ vượt ngưỡng say lần đầu tiên.',
    descEn: "Win a duel by pushing Femme Soule's drunkenness to the cap.",
    icon: '🥂',
  },
  trickster: {
    id: 'trickster',
    titleVi: 'Drunken Deception · Bậc Thầy Bịp Bợm',
    titleEn: 'Drunken Deception',
    descVi: 'Tung tổng cộng 10 lá Bài Gian Lận trên quầy rượu.',
    descEn: 'Play 10 Drunken Deception cards across your showdowns.',
    icon: '🃏',
  },
  pukey_kiss_master: {
    id: 'pukey_kiss_master',
    titleVi: 'W-Wait... a Kiss?! · Nụ Hôn Độc Chiêu',
    titleEn: 'Pukey Kiss',
    descVi: 'Tung lá Pukey Kiss chuyển độ say sang đối thủ thành công.',
    descEn: 'Play the Pukey Kiss card during a showdown.',
    icon: '💋',
  },
  overkill_lord: {
    id: 'overkill_lord',
    titleVi: 'Overkill · Quá Ngưỡng Trào Hồn',
    titleEn: 'Overkill',
    descVi: 'Ép đối thủ vượt ngưỡng +10 ABV tổng cộng 3 lần.',
    descEn: 'Score 3 total Overkills (+10 beyond max intoxication).',
    icon: '🔥',
  },
  abv_99: {
    id: 'abv_99',
    titleVi: '99 · Ly Rượu 99 ABV',
    titleEn: '99',
    descVi: 'Nâng nồng độ 1 ly rượu chạm mốc tối đa 99 ABV.',
    descEn: 'Push a single shot glass all the way to 99 ABV.',
    icon: '☠️',
  },
  soul_candle_revive: {
    id: 'soul_candle_revive',
    titleVi: 'COCYTUS · Tro Tàn Tái Sinh',
    titleEn: 'COCYTUS',
    descVi: 'Gục ngã khi còn Nến Linh Hồn và hồi sinh quay lại quầy bar.',
    descEn: 'Lose a showdown with a lit Candle left and return to the bar.',
    icon: '🕯️',
  },
  bunny_finder: {
    id: 'bunny_finder',
    titleVi: 'Black Bunny · Thỏ Đen Trong Quán',
    titleEn: 'Black Bunny',
    descVi: 'Tìm thấy Thỏ Đen ẩn mình khi khám phá quán Pandemonium.',
    descEn: 'Find the hidden black rabbit while exploring Pandemonium Bar.',
    icon: '🐇',
  },
  sin_collector: {
    id: 'sin_collector',
    titleVi: 'Seven Sins · Kẻ Nuốt Thất Tội',
    titleEn: 'Seven Deadly Sins',
    descVi: 'Nuốt ít nhất 3 Linh Hồn Thất Đại Tội trong 1 hành trình Solo.',
    descEn: 'Swallow 3+ Sin Souls in a single Solo run.',
    icon: '👁️',
  },
  team_champion: {
    id: 'team_champion',
    titleVi: 'Pandemonium Squad · Vô Địch Đồng Đội',
    titleEn: 'Pandemonium Champion',
    descVi: 'Giành chiến thắng một trận đấu đội 2v2 hoặc 3v3.',
    descEn: 'Win a 2v2 or 3v3 team showdown.',
    icon: '🏆',
  },
  true_ending: {
    id: 'true_ending',
    titleVi: 'GODDESS REGAINED · Mảnh Nữ Thần',
    titleEn: 'GODDESS REGAINED',
    descVi: 'Mở khóa True Ending (Màn 4+ cùng Silver Key, Golden Key & Pukey Kiss).',
    descEn: 'Unlock the True Ending (Round 4+ with both keys & Pukey Kiss).',
    icon: '👑',
  },
};

export const ALL_REFLUX_ACHIEVEMENT_IDS: RefluxAchievementId[] = Object.keys(
  REFLUX_ACHIEVEMENT_CATALOG
) as RefluxAchievementId[];

export interface RefluxPlayerProfile {
  xp: number;
  level: number;
  totalDrinks: number;
  totalCardsPlayed: number;
  totalOverkills: number;
  bestSoloRound: number;
  wins2v2: number;
  wins3v3: number;
  bunniesFound: number;
  spectatorChips: number;
  spectatorBetsWon: number;
  unlockedAchievements: RefluxAchievementId[];
  unlockedEndings: RefluxEndingId[];
}

export interface RefluxProgressUpdate {
  xpDelta?: number;
  drinksDelta?: number;
  cardsPlayedDelta?: number;
  overkillsDelta?: number;
  soloRoundCleared?: number;
  wonMode?: RefluxMode;
  wonPukeyKiss?: boolean;
  hitAbv99?: boolean;
  revivedWithCandle?: boolean;
  foundBunny?: boolean;
  sinSoulsCount?: number;
  unlockedEnding?: RefluxEndingId | null;
  spectatorChipsDelta?: number;
  spectatorBetWon?: boolean;
}

export const REFLUX_PROFILE_STORAGE_KEY = 'ancav_reflux_profile_v2';
export const LEGACY_SOLO_LEVEL_KEY = 'ancav_reflux_solo_level_v1';
export const REFLUX_BGM_VOLUME_KEY = 'ancav_reflux_bgm_vol_v1';
export const REFLUX_MAX_PROFILE_LEVEL = 20;

export function xpForNextLevel(level: number): number {
  const safe = Math.max(1, Math.floor(level));
  return 20 + safe * 15;
}

export function createDefaultRefluxProfile(initialLevel = 1): RefluxPlayerProfile {
  const level = Math.max(1, Math.min(REFLUX_MAX_PROFILE_LEVEL, Math.floor(initialLevel)));
  return {
    xp: 0,
    level,
    totalDrinks: 0,
    totalCardsPlayed: 0,
    totalOverkills: 0,
    bestSoloRound: 0,
    wins2v2: 0,
    wins3v3: 0,
    bunniesFound: 0,
    spectatorChips: 100,
    spectatorBetsWon: 0,
    unlockedAchievements: [],
    unlockedEndings: [],
  };
}

export function applyProfileXp(
  profile: RefluxPlayerProfile,
  deltaXp: number
): { profile: RefluxPlayerProfile; leveledUp: boolean } {
  const gain = Math.max(0, Math.floor(deltaXp));
  if (gain <= 0) return { profile, leveledUp: false };

  let level = Math.max(1, Math.min(REFLUX_MAX_PROFILE_LEVEL, profile.level));
  let xp = Math.max(0, profile.xp) + gain;
  const startLevel = level;

  while (level < REFLUX_MAX_PROFILE_LEVEL) {
    const needed = xpForNextLevel(level);
    if (xp >= needed) {
      xp -= needed;
      level += 1;
    } else {
      break;
    }
  }

  return {
    profile: { ...profile, level, xp },
    leveledUp: level > startLevel,
  };
}

export function evaluateProfileProgress(
  profile: RefluxPlayerProfile,
  update: RefluxProgressUpdate
): {
  profile: RefluxPlayerProfile;
  leveledUp: boolean;
  newlyUnlocked: RefluxAchievementId[];
} {
  const xpResult = applyProfileXp(profile, update.xpDelta ?? 0);
  const next: RefluxPlayerProfile = {
    ...xpResult.profile,
    totalDrinks: profile.totalDrinks + Math.max(0, Math.floor(update.drinksDelta ?? 0)),
    totalCardsPlayed:
      profile.totalCardsPlayed + Math.max(0, Math.floor(update.cardsPlayedDelta ?? 0)),
    totalOverkills: profile.totalOverkills + Math.max(0, Math.floor(update.overkillsDelta ?? 0)),
    bestSoloRound: Math.max(
      profile.bestSoloRound,
      Math.max(0, Math.floor(update.soloRoundCleared ?? 0))
    ),
    wins2v2: profile.wins2v2 + (update.wonMode === '2v2' ? 1 : 0),
    wins3v3: profile.wins3v3 + (update.wonMode === '3v3' ? 1 : 0),
    bunniesFound: profile.bunniesFound + (update.foundBunny ? 1 : 0),
    spectatorChips: Math.max(
      0,
      profile.spectatorChips + Math.round(update.spectatorChipsDelta ?? 0)
    ),
    spectatorBetsWon: profile.spectatorBetsWon + (update.spectatorBetWon ? 1 : 0),
    unlockedAchievements: [...profile.unlockedAchievements],
    unlockedEndings: [...profile.unlockedEndings],
  };

  if (update.unlockedEnding && !next.unlockedEndings.includes(update.unlockedEnding)) {
    next.unlockedEndings.push(update.unlockedEnding);
  }

  const newlyUnlocked: RefluxAchievementId[] = [];
  const unlock = (id: RefluxAchievementId) => {
    if (!next.unlockedAchievements.includes(id)) {
      next.unlockedAchievements.push(id);
      newlyUnlocked.push(id);
    }
  };

  if (
    (update.soloRoundCleared ?? 0) >= 1 ||
    update.wonMode === '2v2' ||
    update.wonMode === '3v3' ||
    next.bestSoloRound >= 1
  ) {
    unlock('first_reflux');
  }
  if (next.totalCardsPlayed >= 10) unlock('trickster');
  if (update.wonPukeyKiss) unlock('pukey_kiss_master');
  if (next.totalOverkills >= 3) unlock('overkill_lord');
  if (update.hitAbv99) unlock('abv_99');
  if (update.revivedWithCandle) unlock('soul_candle_revive');
  if (update.foundBunny || next.bunniesFound >= 1) unlock('bunny_finder');
  if ((update.sinSoulsCount ?? 0) >= 3) unlock('sin_collector');
  if (update.wonMode === '2v2' || update.wonMode === '3v3' || next.wins2v2 > 0 || next.wins3v3 > 0) {
    unlock('team_champion');
  }
  if (update.unlockedEnding === 'true' || next.unlockedEndings.includes('true')) {
    unlock('true_ending');
  }

  return {
    profile: next,
    leveledUp: xpResult.leveledUp,
    newlyUnlocked,
  };
}

export function loadRefluxProfile(): RefluxPlayerProfile {
  if (typeof window === 'undefined') return createDefaultRefluxProfile(1);
  try {
    const raw = window.localStorage.getItem(REFLUX_PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RefluxPlayerProfile>;
      const base = createDefaultRefluxProfile(typeof parsed.level === 'number' ? parsed.level : 1);
      return {
        ...base,
        xp: typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, parsed.xp) : 0,
        totalDrinks:
          typeof parsed.totalDrinks === 'number' && Number.isFinite(parsed.totalDrinks)
            ? Math.max(0, Math.floor(parsed.totalDrinks))
            : 0,
        totalCardsPlayed:
          typeof parsed.totalCardsPlayed === 'number' && Number.isFinite(parsed.totalCardsPlayed)
            ? Math.max(0, Math.floor(parsed.totalCardsPlayed))
            : 0,
        totalOverkills:
          typeof parsed.totalOverkills === 'number' && Number.isFinite(parsed.totalOverkills)
            ? Math.max(0, Math.floor(parsed.totalOverkills))
            : 0,
        bestSoloRound:
          typeof parsed.bestSoloRound === 'number' && Number.isFinite(parsed.bestSoloRound)
            ? Math.max(0, Math.floor(parsed.bestSoloRound))
            : 0,
        wins2v2:
          typeof parsed.wins2v2 === 'number' && Number.isFinite(parsed.wins2v2)
            ? Math.max(0, Math.floor(parsed.wins2v2))
            : 0,
        wins3v3:
          typeof parsed.wins3v3 === 'number' && Number.isFinite(parsed.wins3v3)
            ? Math.max(0, Math.floor(parsed.wins3v3))
            : 0,
        bunniesFound:
          typeof parsed.bunniesFound === 'number' && Number.isFinite(parsed.bunniesFound)
            ? Math.max(0, Math.floor(parsed.bunniesFound))
            : 0,
        spectatorChips:
          typeof parsed.spectatorChips === 'number' && Number.isFinite(parsed.spectatorChips)
            ? Math.max(0, Math.floor(parsed.spectatorChips))
            : 100,
        spectatorBetsWon:
          typeof parsed.spectatorBetsWon === 'number' && Number.isFinite(parsed.spectatorBetsWon)
            ? Math.max(0, Math.floor(parsed.spectatorBetsWon))
            : 0,
        unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
          ? parsed.unlockedAchievements.filter((id): id is RefluxAchievementId =>
              ALL_REFLUX_ACHIEVEMENT_IDS.includes(id as RefluxAchievementId)
            )
          : [],
        unlockedEndings: Array.isArray(parsed.unlockedEndings)
          ? parsed.unlockedEndings.filter((id): id is RefluxEndingId =>
              ['bad', 'normal', 'overkill', 'true'].includes(String(id))
            )
          : [],
      };
    }

    const legacyRaw = Number(window.localStorage.getItem(LEGACY_SOLO_LEVEL_KEY) || '1');
    const legacyLvl = Number.isFinite(legacyRaw) && legacyRaw >= 1 ? Math.floor(legacyRaw) : 1;
    return createDefaultRefluxProfile(legacyLvl);
  } catch {
    return createDefaultRefluxProfile(1);
  }
}

export function saveRefluxProfile(profile: RefluxPlayerProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REFLUX_PROFILE_STORAGE_KEY, JSON.stringify(profile));
    window.localStorage.setItem(
      LEGACY_SOLO_LEVEL_KEY,
      String(Math.max(1, Math.floor(profile.level)))
    );
  } catch {
    // ignore
  }
}

export function loadRefluxBgmVolume(): number {
  if (typeof window === 'undefined') return 45;
  try {
    const raw = window.localStorage.getItem(REFLUX_BGM_VOLUME_KEY);
    if (raw === null) return 45;
    const n = Number(raw);
    if (!Number.isFinite(n)) return 45;
    return Math.max(0, Math.min(100, Math.round(n)));
  } catch {
    return 45;
  }
}

export function saveRefluxBgmVolume(vol: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      REFLUX_BGM_VOLUME_KEY,
      String(Math.max(0, Math.min(100, Math.round(vol))))
    );
  } catch {
    // ignore
  }
}
