const BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/'

export type PlayableChibi = {
  id: string
  name: string
  title: string
  accentColor: string
  src: string
  isCustom?: boolean
}

export const CUSTOM_CHIBIS_STORAGE_KEY = 'avnac-custom-chibis'

export const PLAYABLE_CHIBIS: PlayableChibi[] = [
  {
    id: 'dusk-bean',
    name: 'Dusk Bean',
    title: 'Rồng Đêm Mắt Đỏ',
    accentColor: '#0ea5e9',
    src: `${BASE_URL}npcs/player-bean.jpg`,
  },
  {
    id: 'min-bean',
    name: 'Min Bean',
    title: 'Rồng Trắng Tinh Nghịch',
    accentColor: '#f97316',
    src: `${BASE_URL}npcs/npc-aria.jpg`,
  },
  {
    id: 'nian-bean',
    name: 'Nian Bean',
    title: 'Rồng Đỏ Năng Động',
    accentColor: '#ef4444',
    src: `${BASE_URL}npcs/npc-mika.jpg`,
  },
  {
    id: 'wuling-bean',
    name: 'Wuling Bean',
    title: 'Rồng Ngọc Thanh Bình',
    accentColor: '#10b981',
    src: `${BASE_URL}npcs/npc-yuna.jpg`,
  },
  {
    id: 'huy-hoshino',
    name: 'Hoshino Chibi',
    title: 'Takanashi Hoshino Style',
    accentColor: '#ec4899',
    src: `${BASE_URL}npcs/npc-huy-hoshino.jpg`,
  },
  {
    id: 'chibi-aria',
    name: 'Aria',
    title: 'Creative Director',
    accentColor: '#06b6d4',
    src: `${BASE_URL}npcs/chibi-aria.jpg`,
  },
  {
    id: 'chibi-kaito',
    name: 'Kaito',
    title: 'Neon Typographer',
    accentColor: '#8b5cf6',
    src: `${BASE_URL}npcs/chibi-kaito.jpg`,
  },
  {
    id: 'chibi-mika',
    name: 'Mika',
    title: 'Craft Illustrator',
    accentColor: '#c85a32',
    src: `${BASE_URL}npcs/chibi-mika.jpg`,
  },
  {
    id: 'chibi-yuna',
    name: 'Yuna',
    title: 'Y2K Stylist',
    accentColor: '#84cc16',
    src: `${BASE_URL}npcs/chibi-yuna.jpg`,
  },
]

export function getCustomChibis(): PlayableChibi[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CHIBIS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is PlayableChibi =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as PlayableChibi).id === 'string' &&
        typeof (item as PlayableChibi).name === 'string' &&
        typeof (item as PlayableChibi).src === 'string',
    )
  } catch {
    return []
  }
}

export function getAllPlayableChibis(): PlayableChibi[] {
  return [...getCustomChibis(), ...PLAYABLE_CHIBIS]
}

export function saveCustomChibi(chibi: PlayableChibi): PlayableChibi[] {
  const existing = getCustomChibis().filter(c => c.id !== chibi.id)
  const next = [{ ...chibi, isCustom: true }, ...existing]
  try {
    localStorage.setItem(CUSTOM_CHIBIS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore storage quota errors */
  }
  return next
}

export function deleteCustomChibi(id: string): PlayableChibi[] {
  const next = getCustomChibis().filter(c => c.id !== id)
  try {
    localStorage.setItem(CUSTOM_CHIBIS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}
