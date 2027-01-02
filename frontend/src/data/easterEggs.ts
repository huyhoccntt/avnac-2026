/**
 * Anva World Secret Easter Egg catalog ("Kẻ săn bí mật").
 *
 * Shared by server (code redemption validation) and client (profile badges,
 * chat announcements, Chibi unlock FX). Keep this file free of runtime
 * dependencies so Node's strip-only TypeScript mode can import it directly.
 */

export type EasterEggRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface EasterEggDefinition {
  id: string;
  icon: string;
  nameVi: string;
  nameEn: string;
  hintVi: string;
  hintEn: string;
  rarity: EasterEggRarity;
  /** Suggested XP reward pre-filled in the admin code form. */
  defaultXp: number;
}

export const EASTER_EGG_RARITY_META: Record<
  EasterEggRarity,
  { labelVi: string; labelEn: string; color: string; soft: string }
> = {
  common: { labelVi: 'Thường', labelEn: 'Common', color: '#64748B', soft: '#F1F5F9' },
  rare: { labelVi: 'Hiếm', labelEn: 'Rare', color: '#2563EB', soft: '#EFF6FF' },
  epic: { labelVi: 'Sử thi', labelEn: 'Epic', color: '#7C3AED', soft: '#F5F3FF' },
  legendary: { labelVi: 'Huyền thoại', labelEn: 'Legendary', color: '#D97706', soft: '#FEFCE8' },
};

export const EASTER_EGGS: readonly EasterEggDefinition[] = [
  { id: 'golden_egg', icon: '🥚', nameVi: 'Quả trứng vàng', nameEn: 'Golden Egg', hintVi: 'Bí mật đầu tiên của Anva World.', hintEn: 'The very first Anva secret.', rarity: 'common', defaultXp: 10 },
  { id: 'paint_drop', icon: '🎨', nameVi: 'Giọt màu đầu tiên', nameEn: 'First Paint Drop', hintVi: 'Dành cho những Artist chăm chỉ.', hintEn: 'For hard-working Artists.', rarity: 'common', defaultXp: 10 },
  { id: 'music_note', icon: '🎵', nameVi: 'Nốt nhạc lạc', nameEn: 'Lost Music Note', hintVi: 'Lạc ra từ playlist của phòng.', hintEn: 'Escaped from a room playlist.', rarity: 'common', defaultXp: 10 },
  { id: 'sakura', icon: '🌸', nameVi: 'Cánh hoa anh đào', nameEn: 'Sakura Petal', hintVi: 'Rơi nhẹ vào mùa xuân.', hintEn: 'Falls softly in spring.', rarity: 'rare', defaultXp: 25 },
  { id: 'lucky_cat', icon: '🐈‍⬛', nameVi: 'Mèo đen may mắn', nameEn: 'Lucky Black Cat', hintVi: 'Đi ngang qua là gặp may.', hintEn: 'Crossing paths brings luck.', rarity: 'rare', defaultXp: 25 },
  { id: 'shooting_star', icon: '🌠', nameVi: 'Sao băng 11:11', nameEn: '11:11 Shooting Star', hintVi: 'Hãy ước một điều gì đó.', hintEn: 'Make a wish.', rarity: 'rare', defaultXp: 25 },
  { id: 'lantern', icon: '🏮', nameVi: 'Lồng đèn Tết', nameEn: 'Lunar Lantern', hintVi: 'Sáng lên mỗi dịp Tết đến.', hintEn: 'Glows every Lunar New Year.', rarity: 'rare', defaultXp: 25 },
  { id: 'moon_rabbit', icon: '🐇', nameVi: 'Thỏ cung trăng', nameEn: 'Moon Rabbit', hintVi: 'Chỉ xuất hiện dưới trăng rằm.', hintEn: 'Appears under the full moon.', rarity: 'epic', defaultXp: 50 },
  { id: 'midnight_ghost', icon: '👻', nameVi: 'Bóng ma 3 giờ sáng', nameEn: '3 AM Ghost', hintVi: 'Ai còn thức giờ này?', hintEn: 'Who is still awake?', rarity: 'epic', defaultXp: 50 },
  { id: 'rift_shard', icon: '💠', nameVi: 'Mảnh vỡ Khe nứt', nameEn: 'Rift Shard', hintVi: 'Rơi ra từ Khe nứt không gian.', hintEn: 'Fell out of the Spatial Rift.', rarity: 'epic', defaultXp: 50 },
  { id: 'anva_crown', icon: '👑', nameVi: 'Vương miện Anva', nameEn: 'Anva Crown', hintVi: 'Dành cho người thắng sự kiện.', hintEn: 'For event champions.', rarity: 'legendary', defaultXp: 100 },
  { id: 'anva_dragon', icon: '🐉', nameVi: 'Rồng Anva', nameEn: 'Anva Dragon', hintVi: 'Truyền thuyết của Anva World.', hintEn: 'The legend of Anva World.', rarity: 'legendary', defaultXp: 100 },
];

export const EASTER_EGG_TOTAL = EASTER_EGGS.length;

const EGG_BY_ID = new Map(EASTER_EGGS.map((egg) => [egg.id, egg]));

export function getEasterEgg(id: unknown): EasterEggDefinition | null {
  return typeof id === 'string' ? EGG_BY_ID.get(id) ?? null : null;
}

/** Code format shared by admin creation + redemption: 4–32 chars, A–Z 0–9 _ - */
export const EASTER_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{3,31}$/;

export function normalizeEasterCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return EASTER_CODE_PATTERN.test(code) ? code : null;
}

/** Matches `/code XXX`, `/ma XXX`, `/mã XXX` chat commands. */
export const EASTER_CHAT_COMMAND = /^\/(?:code|ma|mã)(?:\s+(.*))?$/i;

export function parseEasterChatCommand(text: unknown): { isCommand: boolean; code: string | null } {
  if (typeof text !== 'string') return { isCommand: false, code: null };
  const match = EASTER_CHAT_COMMAND.exec(text.trim());
  if (!match) return { isCommand: false, code: null };
  const arg = (match[1] ?? '').trim();
  if (!arg || /\s/.test(arg)) return { isCommand: true, code: null };
  return { isCommand: true, code: normalizeEasterCode(arg) };
}
