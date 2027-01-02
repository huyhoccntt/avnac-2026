import type { TextFontId } from '../types/board.ts';

export type FontCategory = 'app' | 'canva' | 'google' | 'anva';

export interface BoardTextFontOption {
  id: TextFontId;
  label: string;
  description: string;
  descriptionEn: string;
  category: FontCategory;
  isWebStyle: boolean;
  cssFamily: string;
  className: string;
}

/**
 * Categorized font catalog:
 * 1. Mặc định App (App Default) — Anva World signature synchronized fonts
 * 2. Font Canva — Popular Canva display, serif, geometric, and script fonts
 * 3. Font Google — Common Google Fonts for clean notes, editorial & monospace
 */
export const BOARD_TEXT_FONTS: BoardTextFontOption[] = [
  // ── 1. App Default (Mặc định App) ──
  {
    id: 'harmony',
    label: 'HarmonyOS Sans',
    description: 'Tiêu đề & Văn bản chính đồng bộ App',
    descriptionEn: 'Synchronized App display & body font',
    category: 'app',
    isWebStyle: true,
    cssFamily: 'var(--font-display)',
    className: 'font-harmony',
  },
  {
    id: 'novecento',
    label: 'Novecento Sans',
    description: 'Chữ số & Tiêu đề kiến trúc App',
    descriptionEn: 'Geometric numerals & architectural titles',
    category: 'app',
    isWebStyle: true,
    cssFamily: 'var(--font-numeric)',
    className: 'font-novecento',
  },
  {
    id: 'iosevka',
    label: 'Iosevka Mono',
    description: 'Chi tiết kỹ thuật & Mã lệnh App',
    descriptionEn: 'Technical specs & monospace tags',
    category: 'app',
    isWebStyle: true,
    cssFamily: 'var(--font-mono)',
    className: 'font-iosevka',
  },

  // ── 2. Font Canva ──
  {
    id: 'montserrat',
    label: 'Montserrat',
    description: 'Tiêu đề hiện đại phổ biến trên Canva',
    descriptionEn: 'Modern geometric headline favorite',
    category: 'canva',
    isWebStyle: false,
    cssFamily: "'Montserrat', sans-serif",
    className: '',
  },
  {
    id: 'playfair',
    label: 'Playfair Display',
    description: 'Serif sang trọng kiểu tạp chí',
    descriptionEn: 'Editorial high-contrast serif',
    category: 'canva',
    isWebStyle: false,
    cssFamily: "'Playfair Display', Georgia, serif",
    className: '',
  },
  {
    id: 'poppins',
    label: 'Poppins',
    description: 'Tròn trịa, dễ đọc cho slide & poster',
    descriptionEn: 'Friendly geometric sans for slides',
    category: 'canva',
    isWebStyle: false,
    cssFamily: "'Poppins', sans-serif",
    className: '',
  },
  {
    id: 'oswald',
    label: 'Oswald',
    description: 'Nét gọn đứng nổi bật cho tiêu đề lớn',
    descriptionEn: 'Condensed bold display headings',
    category: 'canva',
    isWebStyle: false,
    cssFamily: "'Oswald', sans-serif",
    className: '',
  },
  {
    id: 'raleway',
    label: 'Raleway',
    description: 'Thanh thoát, tối giản cho thiết kế',
    descriptionEn: 'Elegant minimal display sans',
    category: 'canva',
    isWebStyle: false,
    cssFamily: "'Raleway', sans-serif",
    className: '',
  },
  {
    id: 'bebas',
    label: 'Bebas Neue',
    description: 'Chữ in hoa mạnh mẽ cho banner',
    descriptionEn: 'Bold all-caps poster impact',
    category: 'canva',
    isWebStyle: false,
    cssFamily: "'Bebas Neue', sans-serif",
    className: '',
  },
  {
    id: 'quicksand',
    label: 'Quicksand',
    description: 'Bo tròn mềm mại thân thiện',
    descriptionEn: 'Soft rounded playful sans',
    category: 'canva',
    isWebStyle: false,
    cssFamily: "'Quicksand', sans-serif",
    className: '',
  },
  {
    id: 'pacifico',
    label: 'Pacifico',
    description: 'Chữ viết tay nghệ thuật nổi bật',
    descriptionEn: 'Expressive brush script lettering',
    category: 'canva',
    isWebStyle: false,
    cssFamily: "'Pacifico', cursive",
    className: '',
  },

  // ── 3. Font Google ──
  {
    id: 'jakarta',
    label: 'Plus Jakarta Sans',
    description: 'Sans hiện đại rõ nét chuẩn Google',
    descriptionEn: 'Crisp contemporary product sans',
    category: 'google',
    isWebStyle: false,
    cssFamily: "'Plus Jakarta Sans', sans-serif",
    className: '',
  },
  {
    id: 'dm-sans',
    label: 'DM Sans',
    description: 'Chữ thân văn gọn gàng dễ đọc',
    descriptionEn: 'Clean low-contrast UI & body text',
    category: 'google',
    isWebStyle: false,
    cssFamily: "'DM Sans', sans-serif",
    className: '',
  },
  {
    id: 'lora',
    label: 'Lora',
    description: 'Serif học thuật cân đối, dễ đọc',
    descriptionEn: 'Balanced contemporary book serif',
    category: 'google',
    isWebStyle: false,
    cssFamily: "'Lora', Georgia, serif",
    className: '',
  },
  {
    id: 'merriweather',
    label: 'Merriweather',
    description: 'Serif cổ điển rõ nét trên màn hình',
    descriptionEn: 'High-legibility screen serif',
    category: 'google',
    isWebStyle: false,
    cssFamily: "'Merriweather', Georgia, serif",
    className: '',
  },
  {
    id: 'nunito',
    label: 'Nunito',
    description: 'Tròn nhẹ, phù hợp ghi chú học tập',
    descriptionEn: 'Well-balanced rounded sans',
    category: 'google',
    isWebStyle: false,
    cssFamily: "'Nunito', sans-serif",
    className: '',
  },
  {
    id: 'open-sans',
    label: 'Open Sans',
    description: 'Chuẩn Google phổ biến cho mọi tài liệu',
    descriptionEn: 'Universal humanist sans-serif',
    category: 'google',
    isWebStyle: false,
    cssFamily: "'Open Sans', sans-serif",
    className: '',
  },
  {
    id: 'roboto-mono',
    label: 'Roboto Mono',
    description: 'Đơn cách rõ ràng cho số liệu & code',
    descriptionEn: 'Clean monospace for notes & code',
    category: 'google',
    isWebStyle: false,
    cssFamily: "'Roboto Mono', monospace",
    className: '',
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    description: 'Font lập trình sắc nét',
    descriptionEn: 'Developer-grade monospace',
    category: 'google',
    isWebStyle: false,
    cssFamily: "'JetBrains Mono', monospace",
    className: '',
  },
];

export const FONT_CATEGORY_META: Array<{ id: FontCategory; vi: string; en: string }> = [
  { id: 'app', vi: 'Mặc định App', en: 'App Default' },
  { id: 'canva', vi: 'Font Canva', en: 'Canva Fonts' },
  { id: 'google', vi: 'Font Google', en: 'Google Fonts' },
  { id: 'anva', vi: 'Font Anva', en: 'Anva Fonts' },
];

let dynamicAnvaFonts: BoardTextFontOption[] = [];
const dynamicAnvaFontsById = new Map<string, BoardTextFontOption>();

export function registerDynamicAnvaFonts(entries: BoardTextFontOption[]): void {
  dynamicAnvaFonts = entries;
  dynamicAnvaFontsById.clear();
  for (const entry of entries) {
    dynamicAnvaFontsById.set(entry.id, entry);
  }
}

export function getDynamicAnvaFonts(): BoardTextFontOption[] {
  return dynamicAnvaFonts;
}

export function getAllBoardTextFonts(): BoardTextFontOption[] {
  return [...BOARD_TEXT_FONTS, ...dynamicAnvaFonts];
}

function humanizeAnvaFontSlug(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export function resolveBoardTextFont(fontFamily: TextFontId | string | undefined): BoardTextFontOption {
  if (fontFamily === 'display' || fontFamily === 'harmony') {
    return BOARD_TEXT_FONTS[0];
  }
  if (fontFamily === 'novecento') {
    return BOARD_TEXT_FONTS[1];
  }
  if (fontFamily === 'mono' || fontFamily === 'iosevka') {
    return BOARD_TEXT_FONTS[2];
  }
  if (fontFamily === 'sans') {
    return BOARD_TEXT_FONTS.find((f) => f.id === 'dm-sans') ?? BOARD_TEXT_FONTS[0];
  }
  if (fontFamily === 'serif') {
    return BOARD_TEXT_FONTS.find((f) => f.id === 'lora') ?? BOARD_TEXT_FONTS[0];
  }
  if (typeof fontFamily === 'string' && fontFamily.startsWith('anva-font:')) {
    const dyn = dynamicAnvaFontsById.get(fontFamily);
    if (dyn) return dyn;
    const slug = fontFamily.slice('anva-font:'.length);
    const cssFamily = `AnvaFont_${slug.replace(/-/g, '_')}`;
    return {
      id: fontFamily as TextFontId,
      label: humanizeAnvaFontSlug(slug) || 'Anva Font',
      description: 'Bộ sưu tập Font Anva',
      descriptionEn: 'Anva Font Collection',
      category: 'anva',
      isWebStyle: false,
      cssFamily: `'${cssFamily}', sans-serif`,
      className: '',
    };
  }
  const found = BOARD_TEXT_FONTS.find((f) => f.id === fontFamily);
  return found ?? BOARD_TEXT_FONTS[0];
}
