const BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/'

export type PlayableChibi = {
  id: string
  name: string
  title: string
  accentColor: string
  src: string
}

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
    accentColor: '#ec4899',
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
