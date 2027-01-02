// Pure data model, templates, layout/snap math & Canvas 2D renderer for Anva Design (inspired by Canvix).
import qrcode from 'qrcode-generator';

export type DesignTextAlign = 'left' | 'center' | 'right';
export type DesignTextEffect = 'none' | 'shadow' | 'lift' | 'outline' | 'hollow' | 'neon' | 'background';
export type DesignShapeKind =
  | 'rect'
  | 'roundedRect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'hexagon'
  | 'line'
  | 'arrow'
  | 'badge';

export interface DesignGradient {
  type: 'linear';
  from: string;
  to: string;
  angle: number; // degrees: 0 = left->right, 90 = top->bottom
}

export interface DesignShadow {
  enabled: boolean;
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
}

export interface DesignImageFilters {
  brightness: number; // 0..200 (%)
  contrast: number; // 0..200 (%)
  saturate: number; // 0..200 (%)
  blur: number; // 0..20 (px)
  grayscale: number; // 0..100 (%)
}

export interface DesignElementBase {
  id: string;
  type: 'text' | 'shape' | 'image' | 'qr';
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number; // degrees
  opacity: number; // 0..1
  locked: boolean;
  visible: boolean;
  shadow: DesignShadow;
}

export interface DesignTextElement extends DesignElementBase {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  uppercase: boolean;
  fill: string;
  fillGradient?: DesignGradient | null;
  align: DesignTextAlign;
  lineHeight: number;
  letterSpacing: number;
  effect: DesignTextEffect;
  effectColor: string;
  effectBackground: string;
}

export interface DesignShapeElement extends DesignElementBase {
  type: 'shape';
  shapeKind: DesignShapeKind;
  fill: string;
  fillGradient?: DesignGradient | null;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
}

export interface DesignImageElement extends DesignElementBase {
  type: 'image';
  src: string;
  fit: 'cover' | 'contain';
  cornerRadius: number;
  filters: DesignImageFilters;
}

export interface DesignQrElement extends DesignElementBase {
  type: 'qr';
  value: string;
  fgColor: string;
  bgColor: string;
  cornerRadius: number;
}

export type DesignElement =
  | DesignTextElement
  | DesignShapeElement
  | DesignImageElement
  | DesignQrElement;

export interface DesignBackground {
  kind: 'solid' | 'gradient' | 'grid' | 'dots' | 'stripes' | 'mesh' | 'image';
  color: string;
  gradient?: DesignGradient;
  patternColor?: string;
  accentColor?: string;
  imageSrc?: string;
  imageOpacity?: number;
}

export interface DesignPage {
  id: string;
  name: string;
  background: DesignBackground;
  elements: DesignElement[];
}

export interface DesignDocument {
  id: string;
  title: string;
  width: number;
  height: number;
  pages: DesignPage[];
  updatedAt: number;
}

export interface DesignSizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
  ratio: string;
}

export const DESIGN_SIZE_PRESETS: DesignSizePreset[] = [
  { id: 'slide-16-9', label: 'Thuyết trình 16:9', width: 1280, height: 720, ratio: '16:9' },
  { id: 'square-post', label: 'Bài đăng Vuông', width: 1080, height: 1080, ratio: '1:1' },
  { id: 'story-9-16', label: 'Story / Poster Dọc', width: 1080, height: 1920, ratio: '9:16' },
  { id: 'poster-a4', label: 'Poster A4', width: 1000, height: 1414, ratio: 'A4' },
  { id: 'banner-wide', label: 'Banner / Bìa', width: 1280, height: 480, ratio: '8:3' },
];

export const DEFAULT_DESIGN_SHADOW: DesignShadow = {
  enabled: false,
  color: 'rgba(15, 23, 42, 0.28)',
  blur: 14,
  offsetX: 0,
  offsetY: 6,
};

export const DEFAULT_IMAGE_FILTERS: DesignImageFilters = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  blur: 0,
  grayscale: 0,
};

export const DESIGN_COLOR_SWATCHES = [
  '#111827',
  '#334155',
  '#64748B',
  '#CBD5E1',
  '#F8FAFC',
  '#FFFFFF',
  '#2563EB',
  '#1D4ED8',
  '#0EA5E9',
  '#06B6D4',
  '#10B981',
  '#FACC15',
  '#F97316',
  '#EF4444',
  '#EC4899',
  '#8B5CF6',
];

export const DESIGN_GRADIENT_PRESETS: Array<{ label: string; gradient: DesignGradient }> = [
  { label: 'Anva Sky', gradient: { type: 'linear', from: '#EFF6FF', to: '#DBEAFE', angle: 135 } },
  { label: 'Cobalt Tech', gradient: { type: 'linear', from: '#2563EB', to: '#0EA5E9', angle: 135 } },
  { label: 'Sunburst', gradient: { type: 'linear', from: '#FACC15', to: '#F97316', angle: 120 } },
  { label: 'Aurora', gradient: { type: 'linear', from: '#6366F1', to: '#EC4899', angle: 135 } },
  { label: 'Midnight', gradient: { type: 'linear', from: '#0F172A', to: '#1E3A8A', angle: 135 } },
  { label: 'Mint Fresh', gradient: { type: 'linear', from: '#10B981', to: '#06B6D4', angle: 135 } },
  { label: 'Peach Cream', gradient: { type: 'linear', from: '#FFEDD5', to: '#FECDD3', angle: 135 } },
  { label: 'Lavender Mist', gradient: { type: 'linear', from: '#EDE9FE', to: '#DBEAFE', angle: 135 } },
  { label: 'Sage Paper', gradient: { type: 'linear', from: '#ECFDF5', to: '#FEF9C3', angle: 135 } },
  { label: 'Coral Sunset', gradient: { type: 'linear', from: '#FB7185', to: '#F59E0B', angle: 120 } },
  { label: 'Ocean Deep', gradient: { type: 'linear', from: '#0C4A6E', to: '#0891B2', angle: 135 } },
  { label: 'Obsidian Gold', gradient: { type: 'linear', from: '#111827', to: '#78350F', angle: 135 } },
];

export const DESIGN_CANVA_BACKGROUNDS: Array<{
  id: string;
  label: string;
  background: DesignBackground;
}> = [
  {
    id: 'anva-grid',
    label: 'Lưới Anva',
    background: { kind: 'grid', color: '#F8FAFC', patternColor: '#CBD5E1' },
  },
  {
    id: 'blueprint',
    label: 'Blueprint',
    background: { kind: 'grid', color: '#0F172A', patternColor: '#1E3A8A' },
  },
  {
    id: 'dots-light',
    label: 'Chấm bi Sáng',
    background: { kind: 'dots', color: '#FFFFFF', patternColor: '#CBD5E1' },
  },
  {
    id: 'dots-cream',
    label: 'Chấm bi Kem',
    background: { kind: 'dots', color: '#FFFBEB', patternColor: '#FCD34D' },
  },
  {
    id: 'stripes-pastel',
    label: 'Sọc Pastel',
    background: { kind: 'stripes', color: '#F8FAFC', patternColor: '#E0E7FF' },
  },
  {
    id: 'stripes-yellow',
    label: 'Sọc Vàng',
    background: { kind: 'stripes', color: '#FEFCE8', patternColor: '#FEF08A' },
  },
  {
    id: 'mesh-pastel',
    label: 'Mesh Pastel',
    background: { kind: 'mesh', color: '#EFF6FF', patternColor: '#BFDBFE', accentColor: '#FBCFE8' },
  },
  {
    id: 'mesh-sunset',
    label: 'Mesh Hoàng Hôn',
    background: { kind: 'mesh', color: '#FFF7ED', patternColor: '#FDBA74', accentColor: '#F9A8D4' },
  },
  {
    id: 'mesh-cyber',
    label: 'Mesh Cyber',
    background: { kind: 'mesh', color: '#0F172A', patternColor: '#2563EB', accentColor: '#7C3AED' },
  },
  {
    id: 'mesh-jade',
    label: 'Mesh Ngọc',
    background: { kind: 'mesh', color: '#064E3B', patternColor: '#10B981', accentColor: '#38BDF8' },
  },
];

let idCounter = 1;
export function createDesignId(prefix = 'el'): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- Element Factories ----------

export function createTextElement(
  overrides?: Partial<DesignTextElement>,
  canvasW = 1280,
  canvasH = 720
): DesignTextElement {
  const width = overrides?.width ?? Math.min(540, Math.round(canvasW * 0.55));
  const height = overrides?.height ?? 84;
  return {
    id: createDesignId('txt'),
    type: 'text',
    name: 'Văn bản',
    x: Math.round((canvasW - width) * 0.5),
    y: Math.round((canvasH - height) * 0.5),
    width,
    height,
    rotation: 0,
    opacity: 1,
    locked: false,
    visible: true,
    shadow: { ...DEFAULT_DESIGN_SHADOW },
    text: 'Nhập nội dung...',
    fontSize: 44,
    fontFamily: '"Space Grotesk", "Inter", sans-serif',
    bold: true,
    italic: false,
    underline: false,
    uppercase: false,
    fill: '#111827',
    fillGradient: null,
    align: 'center',
    lineHeight: 1.2,
    letterSpacing: 0,
    effect: 'none',
    effectColor: '#2563EB',
    effectBackground: '#FACC15',
    ...overrides,
  };
}

export function createShapeElement(
  shapeKind: DesignShapeKind,
  overrides?: Partial<DesignShapeElement>,
  canvasW = 1280,
  canvasH = 720
): DesignShapeElement {
  const isLine = shapeKind === 'line' || shapeKind === 'arrow';
  const isBadge = shapeKind === 'badge';
  const width = overrides?.width ?? (isLine ? 300 : isBadge ? 220 : 180);
  const height = overrides?.height ?? (isLine ? 12 : isBadge ? 56 : 180);
  return {
    id: createDesignId('shp'),
    type: 'shape',
    name: shapeKind === 'badge' ? 'Nhãn nổi bật' : isLine ? 'Đường kẻ' : 'Hình khối',
    x: Math.round((canvasW - width) * 0.5),
    y: Math.round((canvasH - height) * 0.5),
    width,
    height,
    rotation: 0,
    opacity: 1,
    locked: false,
    visible: true,
    shadow: { ...DEFAULT_DESIGN_SHADOW },
    shapeKind,
    fill: isLine ? 'transparent' : shapeKind === 'badge' ? '#2563EB' : '#EFF6FF',
    fillGradient: null,
    stroke: isLine ? '#111827' : '#2563EB',
    strokeWidth: isLine ? 4 : 2,
    cornerRadius: shapeKind === 'roundedRect' ? 18 : shapeKind === 'badge' ? 999 : 0,
    ...overrides,
  };
}

export function createImageElement(
  src: string,
  naturalW: number,
  naturalH: number,
  canvasW = 1280,
  canvasH = 720,
  name = 'Hình ảnh'
): DesignImageElement {
  const maxW = canvasW * 0.55;
  const maxH = canvasH * 0.65;
  const safeW = Math.max(1, naturalW || 400);
  const safeH = Math.max(1, naturalH || 300);
  const scale = Math.min(maxW / safeW, maxH / safeH, 1);
  const width = Math.max(80, Math.round(safeW * scale));
  const height = Math.max(60, Math.round(safeH * scale));
  return {
    id: createDesignId('img'),
    type: 'image',
    name,
    x: Math.round((canvasW - width) * 0.5),
    y: Math.round((canvasH - height) * 0.5),
    width,
    height,
    rotation: 0,
    opacity: 1,
    locked: false,
    visible: true,
    shadow: { ...DEFAULT_DESIGN_SHADOW },
    src,
    fit: 'cover',
    cornerRadius: 8,
    filters: { ...DEFAULT_IMAGE_FILTERS },
  };
}

export function createQrElement(
  value: string,
  canvasW = 1280,
  canvasH = 720
): DesignQrElement {
  const size = 190;
  return {
    id: createDesignId('qr'),
    type: 'qr',
    name: 'Mã QR',
    x: Math.round((canvasW - size) * 0.5),
    y: Math.round((canvasH - size) * 0.5),
    width: size,
    height: size,
    rotation: 0,
    opacity: 1,
    locked: false,
    visible: true,
    shadow: { ...DEFAULT_DESIGN_SHADOW, enabled: true, blur: 16, offsetY: 4 },
    value: value.trim() || 'https://anvaworld.io.vn',
    fgColor: '#111827',
    bgColor: '#FFFFFF',
    cornerRadius: 12,
  };
}

// ---------- Curated Starter Templates ----------

export type DesignTemplateId =
  | 'blank'
  | 'pitch-slide'
  | 'event-poster'
  | 'social-card'
  | 'profile-banner';

export interface DesignTemplateMeta {
  id: DesignTemplateId;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  accentHex: string;
}

export const DESIGN_TEMPLATES: DesignTemplateMeta[] = [
  {
    id: 'pitch-slide',
    name: 'Slide Thuyết Trình',
    subtitle: '1280 × 720 · Phong cách Endfield',
    width: 1280,
    height: 720,
    accentHex: '#2563EB',
  },
  {
    id: 'event-poster',
    name: 'Poster Sự Kiện',
    subtitle: '1000 × 1414 · Tương phản cao',
    width: 1000,
    height: 1414,
    accentHex: '#0EA5E9',
  },
  {
    id: 'social-card',
    name: 'Thẻ Quote / Bài Đăng',
    subtitle: '1080 × 1080 · Vuông cân đối',
    width: 1080,
    height: 1080,
    accentHex: '#FACC15',
  },
  {
    id: 'profile-banner',
    name: 'Banner Cộng Đồng',
    subtitle: '1280 × 480 · Khổ ngang',
    width: 1280,
    height: 480,
    accentHex: '#111827',
  },
  {
    id: 'blank',
    name: 'Trang Trắng Tối Giản',
    subtitle: '1280 × 720 · Tự do sáng tạo',
    width: 1280,
    height: 720,
    accentHex: '#94A3B8',
  },
];

export function createDocumentFromTemplate(templateId: DesignTemplateId): DesignDocument {
  const now = Date.now();

  if (templateId === 'pitch-slide') {
    return {
      id: createDesignId('doc'),
      title: 'Slide Anva Design',
      width: 1280,
      height: 720,
      updatedAt: now,
      pages: [
        {
          id: createDesignId('pg'),
          name: 'Trang 1',
          background: { kind: 'grid', color: '#F8FAFC', patternColor: '#E2E8F0' },
          elements: [
            createShapeElement(
              'rect',
              {
                name: 'Thanh nhấn trên',
                x: 0,
                y: 0,
                width: 1280,
                height: 14,
                fill: '#111827',
                stroke: 'transparent',
                strokeWidth: 0,
              },
              1280,
              720
            ),
            createShapeElement(
              'rect',
              {
                name: 'Điểm nhấn vàng',
                x: 0,
                y: 0,
                width: 240,
                height: 14,
                fill: '#FACC15',
                stroke: 'transparent',
                strokeWidth: 0,
              },
              1280,
              720
            ),
            createShapeElement(
              'badge',
              {
                name: 'Nhãn chuyên mục',
                x: 84,
                y: 96,
                width: 210,
                height: 42,
                fill: '#EFF6FF',
                stroke: '#93C5FD',
                strokeWidth: 2,
                cornerRadius: 6,
              },
              1280,
              720
            ),
            createTextElement(
              {
                name: 'Tagline',
                x: 84,
                y: 100,
                width: 210,
                height: 34,
                text: 'ANVA DESIGN // 2027',
                fontSize: 15,
                fontFamily: '"JetBrains Mono", monospace',
                bold: true,
                fill: '#1D4ED8',
                align: 'center',
              },
              1280,
              720
            ),
            createTextElement(
              {
                name: 'Tiêu đề chính',
                x: 84,
                y: 170,
                width: 780,
                height: 180,
                text: 'Thiết kế nhanh,\nsáng tạo đồng bộ.',
                fontSize: 72,
                fontFamily: '"Space Grotesk", sans-serif',
                bold: true,
                fill: '#111827',
                align: 'left',
                lineHeight: 1.08,
              },
              1280,
              720
            ),
            createTextElement(
              {
                name: 'Mô tả phụ',
                x: 84,
                y: 365,
                width: 680,
                height: 90,
                text: 'Xây dựng slide thuyết trình, poster và ấn phẩm cộng đồng ngay bên trong hệ sinh thái Anva World — xuất nét cao & chia sẻ live.',
                fontSize: 22,
                fontFamily: '"Inter", sans-serif',
                bold: false,
                fill: '#475569',
                align: 'left',
                lineHeight: 1.45,
              },
              1280,
              720
            ),
            createShapeElement(
              'roundedRect',
              {
                name: 'Thẻ KPI 1',
                x: 84,
                y: 505,
                width: 310,
                height: 132,
                fill: '#FFFFFF',
                stroke: '#CBD5E1',
                strokeWidth: 2,
                cornerRadius: 8,
                shadow: { ...DEFAULT_DESIGN_SHADOW, enabled: true, blur: 20, offsetY: 8 },
              },
              1280,
              720
            ),
            createTextElement(
              {
                name: 'Số KPI 1',
                x: 112,
                y: 525,
                width: 254,
                height: 58,
                text: '60 FPS',
                fontSize: 44,
                fontFamily: '"JetBrains Mono", monospace',
                bold: true,
                fill: '#2563EB',
                align: 'left',
              },
              1280,
              720
            ),
            createTextElement(
              {
                name: 'Nhãn KPI 1',
                x: 112,
                y: 586,
                width: 254,
                height: 36,
                text: 'Chế độ cách ly tối ưu hiệu năng',
                fontSize: 16,
                fontFamily: '"Inter", sans-serif',
                bold: false,
                fill: '#64748B',
                align: 'left',
              },
              1280,
              720
            ),
            createShapeElement(
              'roundedRect',
              {
                name: 'Thẻ KPI 2',
                x: 422,
                y: 505,
                width: 310,
                height: 132,
                fill: '#FFFFFF',
                stroke: '#CBD5E1',
                strokeWidth: 2,
                cornerRadius: 8,
                shadow: { ...DEFAULT_DESIGN_SHADOW, enabled: true, blur: 20, offsetY: 8 },
              },
              1280,
              720
            ),
            createTextElement(
              {
                name: 'Số KPI 2',
                x: 450,
                y: 525,
                width: 254,
                height: 58,
                text: 'LIVE',
                fontSize: 44,
                fontFamily: '"JetBrains Mono", monospace',
                bold: true,
                fill: '#111827',
                align: 'left',
              },
              1280,
              720
            ),
            createTextElement(
              {
                name: 'Nhãn KPI 2',
                x: 450,
                y: 586,
                width: 254,
                height: 36,
                text: 'Mọi người xem trực tiếp từ phòng',
                fontSize: 16,
                fontFamily: '"Inter", sans-serif',
                bold: false,
                fill: '#64748B',
                align: 'left',
              },
              1280,
              720
            ),
            createShapeElement(
              'ellipse',
              {
                name: 'Trang trí vòng tròn',
                x: 890,
                y: 120,
                width: 300,
                height: 300,
                fill: 'transparent',
                fillGradient: { type: 'linear', from: '#2563EB', to: '#0EA5E9', angle: 135 },
                stroke: 'transparent',
                strokeWidth: 0,
              },
              1280,
              720
            ),
            createQrElement('https://anvaworld.io.vn', 1280, 720),
          ].map((el) =>
            el.type === 'qr' ? { ...el, x: 945, y: 470, width: 170, height: 170 } : el
          ),
        },
        {
          id: createDesignId('pg'),
          name: 'Trang 2',
          background: { kind: 'solid', color: '#FFFFFF' },
          elements: [
            createTextElement(
              {
                name: 'Tiêu đề trang 2',
                x: 84,
                y: 78,
                width: 1112,
                height: 90,
                text: 'Nội dung trình bày chính',
                fontSize: 52,
                fill: '#111827',
                align: 'left',
              },
              1280,
              720
            ),
            createShapeElement(
              'line',
              {
                name: 'Đường phân cách',
                x: 84,
                y: 170,
                width: 160,
                height: 8,
                stroke: '#2563EB',
                strokeWidth: 6,
              },
              1280,
              720
            ),
            createTextElement(
              {
                name: 'Ghi chú ý chính',
                x: 84,
                y: 220,
                width: 1112,
                height: 220,
                text: '• Kéo thả ảnh, văn bản, hình khối & mã QR tự do.\n• Hỗ trợ căn giữa thông minh, Smart Snap & Layer.\n• Nhấn nút "Trình chiếu" để mở chế độ Slide toàn màn hình.',
                fontSize: 28,
                fontFamily: '"Inter", sans-serif',
                bold: false,
                fill: '#334155',
                align: 'left',
                lineHeight: 1.65,
              },
              1280,
              720
            ),
          ],
        },
      ],
    };
  }

  if (templateId === 'event-poster') {
    return {
      id: createDesignId('doc'),
      title: 'Poster Sự Kiện',
      width: 1000,
      height: 1414,
      updatedAt: now,
      pages: [
        {
          id: createDesignId('pg'),
          name: 'Poster 1',
          background: {
            kind: 'gradient',
            color: '#0F172A',
            gradient: { type: 'linear', from: '#0F172A', to: '#1D4ED8', angle: 145 },
          },
          elements: [
            createShapeElement(
              'rect',
              {
                x: 70,
                y: 70,
                width: 860,
                height: 1274,
                fill: 'transparent',
                stroke: 'rgba(255,255,255,0.28)',
                strokeWidth: 3,
              },
              1000,
              1414
            ),
            createShapeElement(
              'badge',
              {
                x: 110,
                y: 120,
                width: 260,
                height: 52,
                fill: '#FACC15',
                stroke: 'transparent',
                strokeWidth: 0,
                cornerRadius: 6,
              },
              1000,
              1414
            ),
            createTextElement(
              {
                x: 110,
                y: 128,
                width: 260,
                height: 36,
                text: 'SỰ KIỆN ĐẶC BIỆT',
                fontSize: 20,
                bold: true,
                fill: '#111827',
                align: 'center',
              },
              1000,
              1414
            ),
            createTextElement(
              {
                x: 110,
                y: 260,
                width: 780,
                height: 300,
                text: 'ANVA\nCREATIVE\nNIGHT',
                fontSize: 104,
                fontFamily: '"Space Grotesk", sans-serif',
                bold: true,
                fill: '#FFFFFF',
                align: 'left',
                lineHeight: 0.96,
              },
              1000,
              1414
            ),
            createTextElement(
              {
                x: 110,
                y: 640,
                width: 720,
                height: 120,
                text: 'Giao lưu vẽ tranh trực tiếp bằng Anva Studio, thiết kế ấn phẩm cùng Anva Design và thử sức trong Rift Arena.',
                fontSize: 28,
                fontFamily: '"Inter", sans-serif',
                bold: false,
                fill: '#DBEAFE',
                align: 'left',
                lineHeight: 1.45,
              },
              1000,
              1414
            ),
            createTextElement(
              {
                x: 110,
                y: 1140,
                width: 500,
                height: 110,
                text: '20:00 · THỨ BẢY\nPHÒNG ANVA-PUBLIC',
                fontSize: 34,
                fontFamily: '"JetBrains Mono", monospace',
                bold: true,
                fill: '#FACC15',
                align: 'left',
                lineHeight: 1.3,
              },
              1000,
              1414
            ),
            {
              ...createQrElement('https://anvaworld.io.vn', 1000, 1414),
              x: 700,
              y: 1100,
              width: 190,
              height: 190,
            },
          ],
        },
      ],
    };
  }

  if (templateId === 'social-card') {
    return {
      id: createDesignId('doc'),
      title: 'Thẻ Quote Vuông',
      width: 1080,
      height: 1080,
      updatedAt: now,
      pages: [
        {
          id: createDesignId('pg'),
          name: 'Trang 1',
          background: { kind: 'dots', color: '#FFFFFF', patternColor: '#CBD5E1' },
          elements: [
            createShapeElement(
              'roundedRect',
              {
                x: 80,
                y: 80,
                width: 920,
                height: 920,
                fill: '#FFFFFF',
                stroke: '#111827',
                strokeWidth: 4,
                cornerRadius: 20,
                shadow: { ...DEFAULT_DESIGN_SHADOW, enabled: true, blur: 28, offsetY: 12 },
              },
              1080,
              1080
            ),
            createShapeElement(
              'rect',
              {
                x: 140,
                y: 160,
                width: 110,
                height: 14,
                fill: '#2563EB',
                stroke: 'transparent',
                strokeWidth: 0,
              },
              1080,
              1080
            ),
            createTextElement(
              {
                x: 140,
                y: 260,
                width: 800,
                height: 400,
                text: '“Thiết kế tốt là khi ý tưởng rõ ràng và cảm xúc được truyền đi trong từng chi tiết nhỏ.”',
                fontSize: 52,
                bold: true,
                fill: '#111827',
                align: 'left',
                lineHeight: 1.32,
              },
              1080,
              1080
            ),
            createTextElement(
              {
                x: 140,
                y: 820,
                width: 520,
                height: 60,
                text: '@ANVA_DESIGN',
                fontSize: 24,
                fontFamily: '"JetBrains Mono", monospace',
                bold: true,
                fill: '#2563EB',
                align: 'left',
              },
              1080,
              1080
            ),
          ],
        },
      ],
    };
  }

  if (templateId === 'profile-banner') {
    return {
      id: createDesignId('doc'),
      title: 'Banner Cộng Đồng',
      width: 1280,
      height: 480,
      updatedAt: now,
      pages: [
        {
          id: createDesignId('pg'),
          name: 'Banner 1',
          background: {
            kind: 'gradient',
            color: '#2563EB',
            gradient: { type: 'linear', from: '#EFF6FF', to: '#DBEAFE', angle: 120 },
          },
          elements: [
            createShapeElement(
              'rect',
              {
                x: 0,
                y: 464,
                width: 1280,
                height: 16,
                fill: '#111827',
                stroke: 'transparent',
                strokeWidth: 0,
              },
              1280,
              480
            ),
            createShapeElement(
              'rect',
              {
                x: 0,
                y: 464,
                width: 320,
                height: 16,
                fill: '#FACC15',
                stroke: 'transparent',
                strokeWidth: 0,
              },
              1280,
              480
            ),
            createTextElement(
              {
                x: 90,
                y: 125,
                width: 900,
                height: 130,
                text: 'ANVA WORLD COMMUNITY',
                fontSize: 64,
                bold: true,
                fill: '#111827',
                align: 'left',
              },
              1280,
              480
            ),
            createTextElement(
              {
                x: 90,
                y: 255,
                width: 780,
                height: 70,
                text: 'Vẽ tranh · Thiết kế · Kết bạn · Minigame Rift Arena',
                fontSize: 28,
                fontFamily: '"Inter", sans-serif',
                bold: false,
                fill: '#1D4ED8',
                align: 'left',
              },
              1280,
              480
            ),
          ],
        },
      ],
    };
  }

  // blank
  return {
    id: createDesignId('doc'),
    title: 'Thiết kế chưa đặt tên',
    width: 1280,
    height: 720,
    updatedAt: now,
    pages: [
      {
        id: createDesignId('pg'),
        name: 'Trang 1',
        background: { kind: 'solid', color: '#FFFFFF' },
        elements: [],
      },
    ],
  };
}

// ---------- Pure Layout, Smart Snap & Reorder Helpers ----------

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapGuideLine {
  axis: 'x' | 'y';
  pos: number;
}

export function computeSmartSnap(
  moving: RectBox,
  others: readonly RectBox[],
  canvasW: number,
  canvasH: number,
  threshold = 6
): { x: number; y: number; guides: SnapGuideLine[] } {
  const xTargets: number[] = [0, canvasW * 0.5, canvasW];
  const yTargets: number[] = [0, canvasH * 0.5, canvasH];
  for (const r of others) {
    xTargets.push(r.x, r.x + r.width * 0.5, r.x + r.width);
    yTargets.push(r.y, r.y + r.height * 0.5, r.y + r.height);
  }

  const movingXAnchors = [
    { offset: 0, val: moving.x },
    { offset: moving.width * 0.5, val: moving.x + moving.width * 0.5 },
    { offset: moving.width, val: moving.x + moving.width },
  ];
  const movingYAnchors = [
    { offset: 0, val: moving.y },
    { offset: moving.height * 0.5, val: moving.y + moving.height * 0.5 },
    { offset: moving.height, val: moving.y + moving.height },
  ];

  let bestX = moving.x;
  let bestDx = threshold + 0.001;
  let guideX: number | null = null;
  for (const anchor of movingXAnchors) {
    for (const target of xTargets) {
      const diff = target - anchor.val;
      if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDx)) {
        bestDx = diff;
        bestX = target - anchor.offset;
        guideX = target;
      }
    }
  }

  let bestY = moving.y;
  let bestDy = threshold + 0.001;
  let guideY: number | null = null;
  for (const anchor of movingYAnchors) {
    for (const target of yTargets) {
      const diff = target - anchor.val;
      if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDy)) {
        bestDy = diff;
        bestY = target - anchor.offset;
        guideY = target;
      }
    }
  }

  const guides: SnapGuideLine[] = [];
  if (guideX !== null) guides.push({ axis: 'x', pos: guideX });
  if (guideY !== null) guides.push({ axis: 'y', pos: guideY });

  return { x: bestX, y: bestY, guides };
}

export function alignElementToCanvas(
  el: RectBox,
  alignment: 'left' | 'centerH' | 'right' | 'top' | 'centerV' | 'bottom',
  canvasW: number,
  canvasH: number
): { x: number; y: number } {
  switch (alignment) {
    case 'left':
      return { x: 0, y: el.y };
    case 'centerH':
      return { x: (canvasW - el.width) * 0.5, y: el.y };
    case 'right':
      return { x: canvasW - el.width, y: el.y };
    case 'top':
      return { x: el.x, y: 0 };
    case 'centerV':
      return { x: el.x, y: (canvasH - el.height) * 0.5 };
    case 'bottom':
      return { x: el.x, y: canvasH - el.height };
  }
}

export function reorderDesignElement<T extends { id: string }>(
  elements: readonly T[],
  id: string,
  action: 'front' | 'back' | 'forward' | 'backward'
): T[] {
  const idx = elements.findIndex((el) => el.id === id);
  if (idx < 0) return [...elements];
  const next = [...elements];
  const [item] = next.splice(idx, 1);
  if (action === 'front') {
    next.push(item);
  } else if (action === 'back') {
    next.unshift(item);
  } else if (action === 'forward') {
    next.splice(Math.min(next.length, idx + 1), 0, item);
  } else {
    next.splice(Math.max(0, idx - 1), 0, item);
  }
  return next;
}

export function duplicateDesignElement(el: DesignElement, offset = 24): DesignElement {
  return {
    ...el,
    shadow: { ...el.shadow },
    ...(el.type === 'image' ? { filters: { ...el.filters } } : {}),
    id: createDesignId(el.type === 'text' ? 'txt' : el.type === 'shape' ? 'shp' : el.type === 'image' ? 'img' : 'qr'),
    x: el.x + offset,
    y: el.y + offset,
    name: `${el.name} (bản sao)`,
    locked: false,
  };
}

// ---------- High-DPI HTML5 Canvas Renderer ----------

function createLinearGrad(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grad: DesignGradient,
  x0 = 0,
  y0 = 0
): CanvasGradient {
  const rad = ((grad.angle - 90) * Math.PI) / 180;
  const cx = x0 + w * 0.5;
  const cy = y0 + h * 0.5;
  const halfLen = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) * 0.5;
  const g = ctx.createLinearGradient(
    cx - Math.cos(rad) * halfLen,
    cy - Math.sin(rad) * halfLen,
    cx + Math.cos(rad) * halfLen,
    cy + Math.sin(rad) * halfLen
  );
  g.addColorStop(0, grad.from);
  g.addColorStop(1, grad.to);
  return g;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function traceRegularPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  sides: number,
  rotationOffset = -Math.PI * 0.5
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const a = rotationOffset + (i * Math.PI * 2) / sides;
    const px = cx + Math.cos(a) * rx;
    const py = cy + Math.sin(a) * ry;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function traceStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  points = 5
): void {
  ctx.beginPath();
  const innerRatio = 0.44;
  for (let i = 0; i < points * 2; i += 1) {
    const a = -Math.PI * 0.5 + (i * Math.PI) / points;
    const rScale = i % 2 === 0 ? 1 : innerRatio;
    const px = cx + Math.cos(a) * rx * rScale;
    const py = cy + Math.sin(a) * ry * rScale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const safeMaxW = Math.max(20, maxWidth);
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let current = words[0] ?? '';
    for (let i = 1; i < words.length; i += 1) {
      const test = `${current} ${words[i]}`;
      if (ctx.measureText(test).width <= safeMaxW) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

export function resolveCanvasFontFamily(fontFamily: string): string {
  const raw = (fontFamily || '').trim();
  if (!raw) return "'HarmonyOS Sans', sans-serif";
  if (raw === 'var(--font-display)') {
    return "'HarmonyOS Sans', 'HarmonyOS Sans SC', 'Plus Jakarta Sans', sans-serif";
  }
  if (raw === 'var(--font-numeric)') {
    return "'Novecento sans wide', 'Novecento Sans', 'Barlow Semi Condensed', sans-serif";
  }
  if (raw === 'var(--font-mono)') {
    return "'Iosevka', 'Iosevka Web', 'JetBrains Mono', monospace";
  }
  return raw;
}

export function renderDesignPageToCanvas(
  canvas: HTMLCanvasElement,
  page: DesignPage,
  width: number,
  height: number,
  options?: {
    pixelRatio?: number;
    imageCache?: Map<string, HTMLImageElement>;
    showGrid?: boolean;
    gridSize?: number;
    transparentBackground?: boolean;
  }
): void {
  const dpr = Math.max(1, Math.min(3, options?.pixelRatio ?? 1));
  const targetW = Math.round(width * dpr);
  const targetH = Math.round(height * dpr);
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // 1. Background
  const bg = page.background;
  if (!options?.transparentBackground) {
    if (bg.kind === 'gradient' && bg.gradient) {
      ctx.fillStyle = createLinearGrad(ctx, width, height, bg.gradient);
    } else {
      ctx.fillStyle = bg.color || '#FFFFFF';
    }
    ctx.fillRect(0, 0, width, height);

    if (bg.kind === 'grid') {
      const step = 40;
      ctx.strokeStyle = bg.patternColor || '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = step; x < width; x += step) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
      }
      for (let y = step; y < height; y += step) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
      }
      ctx.stroke();
    } else if (bg.kind === 'dots') {
      const step = 28;
      ctx.fillStyle = bg.patternColor || '#CBD5E1';
      for (let y = step; y < height; y += step) {
        for (let x = step; x < width; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (bg.kind === 'stripes') {
      const step = 36;
      ctx.save();
      ctx.strokeStyle = bg.patternColor || '#E0E7FF';
      ctx.lineWidth = 10;
      ctx.beginPath();
      for (let offset = -height; offset < width + height; offset += step) {
        ctx.moveTo(offset, 0);
        ctx.lineTo(offset + height, height);
      }
      ctx.stroke();
      ctx.restore();
    } else if (bg.kind === 'mesh') {
      ctx.save();
      const g1 = ctx.createRadialGradient(
        width * 0.16,
        height * 0.2,
        10,
        width * 0.16,
        height * 0.2,
        Math.max(width, height) * 0.58
      );
      g1.addColorStop(0, bg.patternColor || '#BFDBFE');
      g1.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const g2 = ctx.createRadialGradient(
        width * 0.86,
        height * 0.24,
        10,
        width * 0.86,
        height * 0.24,
        Math.max(width, height) * 0.56
      );
      g2.addColorStop(0, bg.accentColor || '#FBCFE8');
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      const g3 = ctx.createRadialGradient(
        width * 0.5,
        height * 0.92,
        10,
        width * 0.5,
        height * 0.92,
        Math.max(width, height) * 0.52
      );
      g3.addColorStop(0, bg.patternColor || '#BFDBFE');
      g3.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g3;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else if (bg.kind === 'image' && bg.imageSrc) {
      const img = options?.imageCache?.get(bg.imageSrc);
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        ctx.save();
        ctx.globalAlpha =
          typeof bg.imageOpacity === 'number'
            ? Math.max(0.05, Math.min(1, bg.imageOpacity))
            : 1;
        const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        const drawX = (width - drawW) * 0.5;
        const drawY = (height - drawH) * 0.5;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        ctx.restore();
      }
    }
  }

  // 2. Render Elements in z-order
  for (const el of page.elements) {
    if (!el.visible) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, el.opacity));
    const cx = el.x + el.width * 0.5;
    const cy = el.y + el.height * 0.5;
    ctx.translate(cx, cy);
    if (el.rotation) ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.translate(-el.width * 0.5, -el.height * 0.5);

    if (el.shadow?.enabled) {
      ctx.shadowColor = el.shadow.color;
      ctx.shadowBlur = el.shadow.blur;
      ctx.shadowOffsetX = el.shadow.offsetX;
      ctx.shadowOffsetY = el.shadow.offsetY;
    }

    if (el.type === 'shape') {
      const w = el.width;
      const h = el.height;
      const fillStyle = el.fillGradient
        ? createLinearGrad(ctx, w, h, el.fillGradient)
        : el.fill;
      ctx.fillStyle = fillStyle;
      ctx.strokeStyle = el.stroke || 'transparent';
      ctx.lineWidth = el.strokeWidth || 0;

      if (el.shapeKind === 'line') {
        ctx.beginPath();
        ctx.moveTo(0, h * 0.5);
        ctx.lineTo(w, h * 0.5);
        ctx.lineCap = 'round';
        ctx.stroke();
      } else if (el.shapeKind === 'arrow') {
        const head = Math.min(28, Math.max(12, w * 0.14));
        ctx.beginPath();
        ctx.moveTo(0, h * 0.5);
        ctx.lineTo(Math.max(0, w - head * 0.4), h * 0.5);
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(w, h * 0.5);
        ctx.lineTo(w - head, h * 0.5 - head * 0.55);
        ctx.lineTo(w - head, h * 0.5 + head * 0.55);
        ctx.closePath();
        ctx.fillStyle = el.stroke || '#111827';
        ctx.fill();
      } else {
        if (el.shapeKind === 'rect') {
          ctx.beginPath();
          ctx.rect(0, 0, w, h);
        } else if (el.shapeKind === 'roundedRect' || el.shapeKind === 'badge') {
          traceRoundedRect(ctx, 0, 0, w, h, el.cornerRadius || (el.shapeKind === 'badge' ? 999 : 16));
        } else if (el.shapeKind === 'ellipse') {
          ctx.beginPath();
          ctx.ellipse(w * 0.5, h * 0.5, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
        } else if (el.shapeKind === 'triangle') {
          ctx.beginPath();
          ctx.moveTo(w * 0.5, 0);
          ctx.lineTo(w, h);
          ctx.lineTo(0, h);
          ctx.closePath();
        } else if (el.shapeKind === 'diamond') {
          traceRegularPolygon(ctx, w * 0.5, h * 0.5, w * 0.5, h * 0.5, 4);
        } else if (el.shapeKind === 'hexagon') {
          traceRegularPolygon(ctx, w * 0.5, h * 0.5, w * 0.5, h * 0.5, 6);
        } else if (el.shapeKind === 'star') {
          traceStar(ctx, w * 0.5, h * 0.5, w * 0.5, h * 0.5, 5);
        }
        if (el.fill !== 'transparent' || el.fillGradient) ctx.fill();
        if (el.stroke && el.stroke !== 'transparent' && el.strokeWidth > 0) ctx.stroke();
      }
    } else if (el.type === 'text') {
      const displayText = el.uppercase ? el.text.toUpperCase() : el.text;
      const weight = el.bold ? '700' : '400';
      const style = el.italic ? 'italic ' : '';
      ctx.font = `${style}${weight} ${el.fontSize}px ${resolveCanvasFontFamily(el.fontFamily)}`;
      ctx.textBaseline = 'top';
      ctx.textAlign = el.align;

      const lines = wrapTextLines(ctx, displayText, el.width);
      const lineStep = el.fontSize * (el.lineHeight || 1.2);
      const anchorX = el.align === 'center' ? el.width * 0.5 : el.align === 'right' ? el.width : 0;

      if (el.effect === 'background') {
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = el.effectBackground || '#FACC15';
        const padX = 12;
        const padY = 6;
        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i];
          if (!line) continue;
          const tw = ctx.measureText(line).width;
          const bx =
            el.align === 'center'
              ? anchorX - tw * 0.5 - padX
              : el.align === 'right'
              ? anchorX - tw - padX
              : -padX;
          traceRoundedRect(ctx, bx, i * lineStep - padY * 0.5, tw + padX * 2, el.fontSize + padY, 6);
          ctx.fill();
        }
        ctx.restore();
      }

      if (el.effect === 'shadow') {
        ctx.shadowColor = el.effectColor || 'rgba(15,23,42,0.4)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 4;
      } else if (el.effect === 'lift') {
        ctx.shadowColor = 'rgba(15,23,42,0.35)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 6;
      } else if (el.effect === 'neon') {
        ctx.shadowColor = el.effectColor || el.fill;
        ctx.shadowBlur = 22;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }

      const textFill = el.fillGradient
        ? createLinearGrad(ctx, el.width, el.height, el.fillGradient)
        : el.fill;
      ctx.fillStyle = textFill;
      ctx.strokeStyle = el.effectColor || '#FFFFFF';
      ctx.lineWidth = Math.max(2, el.fontSize * 0.08);
      ctx.lineJoin = 'round';

      for (let i = 0; i < lines.length; i += 1) {
        const y = i * lineStep;
        const line = lines[i];
        if (el.effect === 'outline') {
          ctx.strokeText(line, anchorX, y);
          ctx.fillText(line, anchorX, y);
        } else if (el.effect === 'hollow') {
          ctx.strokeStyle = el.fill;
          ctx.strokeText(line, anchorX, y);
        } else {
          ctx.fillText(line, anchorX, y);
        }

        if (el.underline && line) {
          const tw = ctx.measureText(line).width;
          const ux =
            el.align === 'center'
              ? anchorX - tw * 0.5
              : el.align === 'right'
              ? anchorX - tw
              : 0;
          ctx.fillRect(ux, y + el.fontSize * 1.04, tw, Math.max(2, el.fontSize * 0.06));
        }
      }
    } else if (el.type === 'image') {
      const img = options?.imageCache?.get(el.src);
      traceRoundedRect(ctx, 0, 0, el.width, el.height, el.cornerRadius || 0);
      ctx.save();
      ctx.clip();
      const f = el.filters ?? DEFAULT_IMAGE_FILTERS;
      ctx.filter = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) blur(${f.blur}px) grayscale(${f.grayscale}%)`;
      if (img && img.complete && img.naturalWidth > 0) {
        if (el.fit === 'contain') {
          const s = Math.min(el.width / img.naturalWidth, el.height / img.naturalHeight);
          const dw = img.naturalWidth * s;
          const dh = img.naturalHeight * s;
          ctx.drawImage(img, (el.width - dw) * 0.5, (el.height - dh) * 0.5, dw, dh);
        } else {
          const s = Math.max(el.width / img.naturalWidth, el.height / img.naturalHeight);
          const dw = img.naturalWidth * s;
          const dh = img.naturalHeight * s;
          ctx.drawImage(img, (el.width - dw) * 0.5, (el.height - dh) * 0.5, dw, dh);
        }
      } else {
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(0, 0, el.width, el.height);
      }
      ctx.restore();
    } else if (el.type === 'qr') {
      try {
        const qr = qrcode(0, 'M');
        qr.addData(el.value || 'https://anvaworld.io.vn');
        qr.make();
        const count = qr.getModuleCount();
        traceRoundedRect(ctx, 0, 0, el.width, el.height, el.cornerRadius || 10);
        ctx.fillStyle = el.bgColor || '#FFFFFF';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        const pad = Math.min(el.width, el.height) * 0.08;
        const cellW = (el.width - pad * 2) / count;
        const cellH = (el.height - pad * 2) / count;
        ctx.fillStyle = el.fgColor || '#111827';
        for (let r = 0; r < count; r += 1) {
          for (let c = 0; c < count; c += 1) {
            if (qr.isDark(r, c)) {
              ctx.fillRect(pad + c * cellW, pad + r * cellH, Math.ceil(cellW), Math.ceil(cellH));
            }
          }
        }
      } catch {
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(0, 0, el.width, el.height);
      }
    }

    ctx.restore();
  }

  // 3. Optional Editor Guide Grid (never rendered into exported image when showGrid=false)
  if (options?.showGrid) {
    const step = Math.max(16, options.gridSize ?? 40);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < width; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();
  }

  ctx.restore();
}
