export interface ColorSwatch {
  hex: string;
  nameVi: string;
  nameEn: string;
}

export interface GradientPreset {
  id: string;
  nameVi: string;
  nameEn: string;
  angle: number;
  color1: string;
  color2: string;
  css: string;
}

export const SOLID_COLOR_SWATCHES: ColorSwatch[] = [
  { hex: '#111827', nameVi: 'Đen công nghiệp', nameEn: 'Industrial Black' },
  { hex: '#2563EB', nameVi: 'Xanh Endfield', nameEn: 'Endfield Blue' },
  { hex: '#0EA5E9', nameVi: 'Xanh trời', nameEn: 'Sky Blue' },
  { hex: '#059669', nameVi: 'Xanh lục', nameEn: 'Emerald' },
  { hex: '#EAB308', nameVi: 'Vàng điểm nhấn', nameEn: 'Accent Gold' },
  { hex: '#F97316', nameVi: 'Cam rực rỡ', nameEn: 'Vivid Orange' },
  { hex: '#DC2626', nameVi: 'Đỏ chấm bài', nameEn: 'Crimson Red' },
  { hex: '#EC4899', nameVi: 'Hồng san hô', nameEn: 'Coral Pink' },
  { hex: '#7C3AED', nameVi: 'Tím hiện đại', nameEn: 'Electric Violet' },
  { hex: '#475569', nameVi: 'Xám thép', nameEn: 'Steel Gray' },
  { hex: '#CBD5E1', nameVi: 'Bạc nhạt', nameEn: 'Light Silver' },
  { hex: '#FFFFFF', nameVi: 'Trắng tinh', nameEn: 'Pure White' },
];

export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: 'endfield-blue',
    nameVi: 'Xanh Endfield',
    nameEn: 'Endfield Tech',
    angle: 135,
    color1: '#2563EB',
    color2: '#06B6D4',
    css: 'linear-gradient(135deg, #2563EB, #06B6D4)',
  },
  {
    id: 'sunset-coral',
    nameVi: 'Hoàng hôn',
    nameEn: 'Sunset Coral',
    angle: 135,
    color1: '#F97316',
    color2: '#EC4899',
    css: 'linear-gradient(135deg, #F97316, #EC4899)',
  },
  {
    id: 'gold-amber',
    nameVi: 'Vàng hổ phách',
    nameEn: 'Amber Gold',
    angle: 135,
    color1: '#FACC15',
    color2: '#F97316',
    css: 'linear-gradient(135deg, #FACC15, #F97316)',
  },
  {
    id: 'mint-emerald',
    nameVi: 'Bạc hà tươi',
    nameEn: 'Mint Emerald',
    angle: 135,
    color1: '#10B981',
    color2: '#06B6D4',
    css: 'linear-gradient(135deg, #10B981, #06B6D4)',
  },
  {
    id: 'twilight-indigo',
    nameVi: 'Chạng vạng',
    nameEn: 'Twilight Indigo',
    angle: 135,
    color1: '#1E293B',
    color2: '#2563EB',
    css: 'linear-gradient(135deg, #1E293B, #2563EB)',
  },
  {
    id: 'berry-rose',
    nameVi: 'Hồng dâu',
    nameEn: 'Berry Rose',
    angle: 135,
    color1: '#EC4899',
    color2: '#8B5CF6',
    css: 'linear-gradient(135deg, #EC4899, #8B5CF6)',
  },
  {
    id: 'crimson-flame',
    nameVi: 'Lửa đỏ',
    nameEn: 'Crimson Flame',
    angle: 135,
    color1: '#DC2626',
    color2: '#F59E0B',
    css: 'linear-gradient(135deg, #DC2626, #F59E0B)',
  },
  {
    id: 'frost-slate',
    nameVi: 'Sương bạc',
    nameEn: 'Frost Slate',
    angle: 135,
    color1: '#E2E8F0',
    color2: '#94A3B8',
    css: 'linear-gradient(135deg, #E2E8F0, #94A3B8)',
  },
];

export function isGradientColor(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.trim().toLowerCase().startsWith('linear-gradient(');
}

export function buildLinearGradient(angle: number, color1: string, color2: string): string {
  const safeAngle = Math.round(((angle % 360) + 360) % 360);
  return `linear-gradient(${safeAngle}deg, ${color1}, ${color2})`;
}

export function parseLinearGradient(css: string): {
  angle: number;
  color1: string;
  color2: string;
} {
  const angleMatch = css.match(/(-?\d+(?:\.\d+)?)deg/i);
  const hexMatches = css.match(/#[0-9a-fA-F]{3,8}/g);
  return {
    angle: angleMatch ? Number(angleMatch[1]) : 135,
    color1: hexMatches?.[0] ?? '#2563EB',
    color2: hexMatches?.[1] ?? '#06B6D4',
  };
}

export function extractPrimaryHex(value: string | undefined | null, fallback = '#2563EB'): string {
  if (!value) return fallback;
  if (value.startsWith('#')) return value;
  const hexMatch = value.match(/#[0-9a-fA-F]{3,8}/);
  return hexMatch ? hexMatch[0] : fallback;
}

/** Converts CSS linear-gradient angle (0deg = bottom->top, 90deg = left->right) into SVG linearGradient x1/y1/x2/y2 percentages */
export function gradientAngleToSvgCoords(angleDeg: number): {
  x1: string;
  y1: string;
  x2: string;
  y2: string;
} {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  return {
    x1: `${Math.round((0.5 - dx * 0.5) * 100)}%`,
    y1: `${Math.round((0.5 - dy * 0.5) * 100)}%`,
    x2: `${Math.round((0.5 + dx * 0.5) * 100)}%`,
    y2: `${Math.round((0.5 + dy * 0.5) * 100)}%`,
  };
}
