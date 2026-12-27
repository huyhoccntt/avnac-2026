export type TrendingSticker = {
  id: string
  name: string
  src: string
  trend: 'Frutiger Aero' | 'Digi-Cute Y2K' | 'Tactile Craft' | 'Neon-Noir' | 'Playful Classics'
  width: number
  height: number
}

export const TRENDING_STICKERS: readonly TrendingSticker[] = [
  {
    id: 'frutiger-aero-orb',
    name: 'Frutiger Aero Glass Orb',
    src: '/stickers/frutiger-aero-orb.jpg',
    trend: 'Frutiger Aero',
    width: 640,
    height: 640,
  },
  {
    id: 'digi-cute-star',
    name: 'Digi-Cute Holo Star',
    src: '/stickers/digi-cute-star.jpg',
    trend: 'Digi-Cute Y2K',
    width: 640,
    height: 640,
  },
  {
    id: 'tactile-craft-botanical',
    name: 'Tactile Craft Botanical',
    src: '/stickers/tactile-craft-botanical.jpg',
    trend: 'Tactile Craft',
    width: 640,
    height: 640,
  },
  {
    id: 'neon-noir-bolt',
    name: 'Neon-Noir Cyber Bolt',
    src: '/stickers/neon-noir-bolt.jpg',
    trend: 'Neon-Noir',
    width: 640,
    height: 640,
  },
  {
    id: 'sunflower-badge',
    name: 'Sunflower Badge',
    src: '/stickers/sunflower-badge.webp',
    trend: 'Tactile Craft',
    width: 480,
    height: 480,
  },
  {
    id: 'shooting-star-badge',
    name: 'Shooting Star Badge',
    src: '/stickers/shooting-star-badge.webp',
    trend: 'Digi-Cute Y2K',
    width: 480,
    height: 480,
  },
  {
    id: 'donut',
    name: 'Glazed Donut',
    src: '/stickers/donut.webp',
    trend: 'Playful Classics',
    width: 480,
    height: 480,
  },
  {
    id: 'lollipop',
    name: 'Swirl Lollipop',
    src: '/stickers/lollipop.webp',
    trend: 'Playful Classics',
    width: 480,
    height: 480,
  },
  {
    id: 'pineapple',
    name: 'Retro Pineapple',
    src: '/stickers/pineapple.webp',
    trend: 'Playful Classics',
    width: 480,
    height: 480,
  },
  {
    id: 'leaf',
    name: 'Botanical Leaf',
    src: '/stickers/leaf.webp',
    trend: 'Tactile Craft',
    width: 480,
    height: 480,
  },
] as const
