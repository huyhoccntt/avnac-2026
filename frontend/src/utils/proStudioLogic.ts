export type ProBrushId =
  | 'ink'
  | 'brush'
  | 'watercolor'
  | 'oil'
  | 'gouache'
  | 'glaze'
  | 'paletteKnife'
  | 'pencil'
  | 'charcoal'
  | 'pastel'
  | 'chalk'
  | 'marker'
  | 'spray'
  | 'eraser';

export type ProWorkspaceMode = 'sketch' | 'paint' | 'photo';

export type ProSymmetryMode = 'none' | 'vertical' | 'horizontal' | 'quadrant' | 'radial';

export type ProToolId =
  | ProBrushId
  | 'lassoFill'
  | 'encloseFill'
  | 'fill'
  | 'gradient'
  | 'eyedropper'
  | 'hand'
  | 'smudge'
  | 'liquify'
  | 'selectRect'
  | 'selectEllipse'
  | 'selectLasso'
  | 'selectWand'
  | 'transform'
  | 'crop'
  | 'clone'
  | 'heal'
  | 'spotHeal'
  | 'dodge'
  | 'burn'
  | 'shapeLine'
  | 'shapeRect'
  | 'shapeEllipse'
  | 'zoom';

export type ProBlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'soft-light'
  | 'hard-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

export type ProPaperTexture = string;

export interface ProLayerMeta {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  alphaLock: boolean;
  clipped?: boolean;
  isReference?: boolean;
  opacity: number; // 0..1
  blendMode: ProBlendMode;
}

export interface ProBrushPreset {
  id: ProBrushId;
  category: 'ink' | 'paint' | 'dry' | 'eraser';
  labelVi: string;
  labelEn: string;
  descVi: string;
  shortcut?: string;
  defaultSize: number;
  defaultOpacity: number;
  defaultHardness: number; // 0..1
  spacingRatio: number; // spacing relative to brush diameter
  hardness: number; // 0..1
  scatter: number; // 0..1
  minPressureWidth: number; // 0..1
  minPressureOpacity: number; // 0..1
}

export const PRO_BRUSH_PRESETS: Record<ProBrushId, ProBrushPreset> = {
  ink: {
    id: 'ink',
    category: 'ink',
    labelVi: 'Bút nét (G-Pen)',
    labelEn: 'Ink G-Pen',
    descVi: 'Nét mực sắc, vuốt nhọn theo lực nhấn',
    shortcut: 'P',
    defaultSize: 6,
    defaultOpacity: 1,
    defaultHardness: 0.96,
    spacingRatio: 0.1,
    hardness: 0.96,
    scatter: 0,
    minPressureWidth: 0.22,
    minPressureOpacity: 0.88,
  },
  brush: {
    id: 'brush',
    category: 'paint',
    labelVi: 'Cọ mềm (Airbrush)',
    labelEn: 'Soft Brush',
    descVi: 'Tán màu êm, chuyển sắc mịn',
    shortcut: 'B',
    defaultSize: 28,
    defaultOpacity: 0.72,
    defaultHardness: 0.2,
    spacingRatio: 0.15,
    hardness: 0.2,
    scatter: 0,
    minPressureWidth: 0.4,
    minPressureOpacity: 0.35,
  },
  watercolor: {
    id: 'watercolor',
    category: 'paint',
    labelVi: 'Màu nước (Watercolor)',
    labelEn: 'Watercolor',
    descVi: 'Loang màu trong suốt, viền sắc tố tự nhiên',
    defaultSize: 34,
    defaultOpacity: 0.45,
    defaultHardness: 0.35,
    spacingRatio: 0.18,
    hardness: 0.35,
    scatter: 0.08,
    minPressureWidth: 0.5,
    minPressureOpacity: 0.28,
  },
  oil: {
    id: 'oil',
    category: 'paint',
    labelVi: 'Sơn dầu (Loaded Oil)',
    labelEn: 'Loaded Oil',
    descVi: 'Sợi lông cọ dày, quét sơn giàu chất liệu theo hướng kéo',
    defaultSize: 26,
    defaultOpacity: 0.88,
    defaultHardness: 0.8,
    spacingRatio: 0.08,
    hardness: 0.8,
    scatter: 0.12,
    minPressureWidth: 0.65,
    minPressureOpacity: 0.6,
  },
  gouache: {
    id: 'gouache',
    category: 'paint',
    labelVi: 'Gouache dẹt (Flat)',
    labelEn: 'Flat Gouache',
    descVi: 'Đầu cọ dẹt đậm sắc, phủ mượt như màu bột gouache',
    defaultSize: 28,
    defaultOpacity: 0.92,
    defaultHardness: 0.86,
    spacingRatio: 0.07,
    hardness: 0.86,
    scatter: 0.04,
    minPressureWidth: 0.58,
    minPressureOpacity: 0.72,
  },
  glaze: {
    id: 'glaze',
    category: 'paint',
    labelVi: 'Cọ phủ bóng (Glaze)',
    labelEn: 'Luminous Glaze',
    descVi: 'Lớp màu trong mỏng chồng nhiều tầng ánh sáng êm dịu',
    defaultSize: 38,
    defaultOpacity: 0.34,
    defaultHardness: 0.28,
    spacingRatio: 0.14,
    hardness: 0.28,
    scatter: 0,
    minPressureWidth: 0.55,
    minPressureOpacity: 0.25,
  },
  paletteKnife: {
    id: 'paletteKnife',
    category: 'paint',
    labelVi: 'Bay trộn màu (Knife)',
    labelEn: 'Palette Knife',
    descVi: 'Trộn và miết màu trực tiếp trên lớp vẽ hiện có',
    defaultSize: 30,
    defaultOpacity: 0.78,
    defaultHardness: 0.88,
    spacingRatio: 0.09,
    hardness: 0.88,
    scatter: 0.05,
    minPressureWidth: 0.62,
    minPressureOpacity: 0.55,
  },
  pencil: {
    id: 'pencil',
    category: 'dry',
    labelVi: 'Bút chì hạt',
    labelEn: 'Grain Pencil',
    descVi: 'Chất liệu chì khô bám vân giấy',
    defaultSize: 6,
    defaultOpacity: 0.68,
    defaultHardness: 0.55,
    spacingRatio: 0.2,
    hardness: 0.55,
    scatter: 0.32,
    minPressureWidth: 0.48,
    minPressureOpacity: 0.3,
  },
  charcoal: {
    id: 'charcoal',
    category: 'dry',
    labelVi: 'Than chì (Charcoal)',
    labelEn: 'Charcoal',
    descVi: 'Nét thô rậm, tạo khối bóng ấn tượng',
    defaultSize: 22,
    defaultOpacity: 0.74,
    defaultHardness: 0.45,
    spacingRatio: 0.16,
    hardness: 0.45,
    scatter: 0.45,
    minPressureWidth: 0.55,
    minPressureOpacity: 0.32,
  },
  pastel: {
    id: 'pastel',
    category: 'dry',
    labelVi: 'Phấn tiên (Pastel)',
    labelEn: 'Soft Pastel',
    descVi: 'Bột phấn mịn tán mềm trên mặt giấy mỹ thuật',
    defaultSize: 26,
    defaultOpacity: 0.76,
    defaultHardness: 0.38,
    spacingRatio: 0.14,
    hardness: 0.38,
    scatter: 0.36,
    minPressureWidth: 0.56,
    minPressureOpacity: 0.36,
  },
  chalk: {
    id: 'chalk',
    category: 'dry',
    labelVi: 'Phấn khô (Chalk)',
    labelEn: 'Dry Chalk',
    descVi: 'Vân phấn sắc hạt cao, lý tưởng cho phác thảo nổi khối',
    defaultSize: 20,
    defaultOpacity: 0.82,
    defaultHardness: 0.62,
    spacingRatio: 0.18,
    hardness: 0.62,
    scatter: 0.52,
    minPressureWidth: 0.52,
    minPressureOpacity: 0.42,
  },
  marker: {
    id: 'marker',
    category: 'ink',
    labelVi: 'Cọ phẳng (Marker)',
    labelEn: 'Chisel Marker',
    descVi: 'Đầu vát nghiêng, chồng lớp màu đều',
    defaultSize: 24,
    defaultOpacity: 0.55,
    defaultHardness: 0.9,
    spacingRatio: 0.05,
    hardness: 0.9,
    scatter: 0,
    minPressureWidth: 0.75,
    minPressureOpacity: 0.7,
  },
  spray: {
    id: 'spray',
    category: 'dry',
    labelVi: 'Phun hạt (Spray)',
    labelEn: 'Speckle Spray',
    descVi: 'Phun tia hạt mịn tản đều tạo hiệu ứng khí quyển',
    defaultSize: 44,
    defaultOpacity: 0.65,
    defaultHardness: 0.3,
    spacingRatio: 0.24,
    hardness: 0.3,
    scatter: 0.85,
    minPressureWidth: 0.7,
    minPressureOpacity: 0.35,
  },
  eraser: {
    id: 'eraser',
    category: 'eraser',
    labelVi: 'Tẩy từng pixel',
    labelEn: 'Pixel Eraser',
    descVi: 'Tẩy chính xác từng pixel (tối thiểu 1px), cuộn chuột đổi cỡ',
    shortcut: 'E',
    defaultSize: 16,
    defaultOpacity: 1,
    defaultHardness: 0.95,
    spacingRatio: 0.12,
    hardness: 0.95,
    scatter: 0,
    minPressureWidth: 0.7,
    minPressureOpacity: 0.9,
  },
};

export interface ProCanvasResolutionPreset {
  id: string;
  label: string;
  ratioLabel: string;
  width: number;
  height: number;
}

export const PRO_CANVAS_RESOLUTION_PRESETS: readonly ProCanvasResolutionPreset[] = [
  { id: 'default-16-10', label: 'Tiêu chuẩn Pro', ratioLabel: '16:10', width: 1280, height: 800 },
  { id: 'fhd-16-9', label: 'Full HD', ratioLabel: '16:9', width: 1920, height: 1080 },
  { id: 'square-1-1', label: 'Vuông minh họa', ratioLabel: '1:1', width: 1080, height: 1080 },
  { id: 'classic-4-3', label: 'Khổ ngang', ratioLabel: '4:3', width: 1600, height: 1200 },
  { id: 'portrait-3-4', label: 'Chân dung dọc', ratioLabel: '3:4', width: 1200, height: 1600 },
  { id: 'hd-2k', label: 'Nét cao 2K', ratioLabel: '1:1', width: 2048, height: 2048 },
];

export const PRO_STUDIO_MIN_CANVAS_DIM = 256;
export const PRO_STUDIO_MAX_CANVAS_DIM = 4096;

export function clampCanvasDimension(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(PRO_STUDIO_MIN_CANVAS_DIM, Math.min(PRO_STUDIO_MAX_CANVAS_DIM, Math.round(value)));
}

export function createInitialBrushParams(
  field: 'defaultSize' | 'defaultOpacity' | 'defaultHardness'
): Record<ProBrushId, number> {
  const result = {} as Record<ProBrushId, number>;
  for (const key of Object.keys(PRO_BRUSH_PRESETS) as ProBrushId[]) {
    result[key] = PRO_BRUSH_PRESETS[key][field];
  }
  return result;
}

export const PRO_STUDIO_CANVAS_WIDTH = 1280;
export const PRO_STUDIO_CANVAS_HEIGHT = 800;
export const PRO_STUDIO_MIN_SIZE = 1;
export const PRO_STUDIO_MAX_SIZE = 200;
export const PRO_STUDIO_MIN_ZOOM = 0.2;
export const PRO_STUDIO_MAX_ZOOM = 8;
export const PRO_STUDIO_MAX_HISTORY = 30;
export const PRO_STUDIO_MAX_LAYERS = 16;

export type ProShortcutAction =
  | { type: 'tool'; tool: ProToolId }
  | { type: 'previousTool' }
  | { type: 'flipHorizontal' }
  | { type: 'sizeDecrease' }
  | { type: 'sizeIncrease' }
  | { type: 'swapColors' }
  | { type: 'resetColors' }
  | { type: 'toggleTransparentColor' }
  | { type: 'deselect' }
  | { type: 'invertSelection' }
  | { type: 'selectAll' }
  | { type: 'fillWithFg' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'selectLayerAbove' }
  | { type: 'selectLayerBelow' }
  | { type: 'mergeDown' }
  | { type: 'addLayer' }
  | { type: 'exportPng' }
  | { type: 'toggleZen' }
  | { type: 'zoomIn' }
  | { type: 'zoomOut' }
  | { type: 'fitCanvas' }
  | { type: 'actualPixels' }
  | { type: 'rotateCW' }
  | { type: 'rotateCCW' }
  | { type: 'resetRotation' }
  | { type: 'toggleHelp' };

export interface ProShortcutEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

/**
 * Web-safe Pro Studio keyboard shortcut resolver.
 * Explicitly skips browser-reserved keys (F5, F11, F12, Ctrl/Cmd+N) and editable targets.
 */
export function resolveProStudioShortcut(
  e: ProShortcutEventLike,
  isTargetEditable: boolean
): ProShortcutAction | null {
  if (isTargetEditable) return null;

  const key = e.key || '';
  const lower = key.toLowerCase();
  const mod = Boolean(e.ctrlKey || e.metaKey);
  const shift = Boolean(e.shiftKey);
  const alt = Boolean(e.altKey);

  // Never hijack browser-reserved keys on Web
  if (key === 'F5' || key === 'F11' || key === 'F12') return null;
  if (mod && lower === 'n') return null;

  // Modifier chords (Ctrl/Cmd)
  if (mod && !alt) {
    if (lower === 'z') {
      return shift ? { type: 'redo' } : { type: 'undo' };
    }
    if (lower === 'y' && !shift) {
      return { type: 'redo' };
    }
    if (lower === 'e') {
      return shift ? { type: 'exportPng' } : { type: 'mergeDown' };
    }
    if (lower === 'd' && !shift) {
      return { type: 'deselect' };
    }
    if (lower === 'a' && !shift) {
      return { type: 'selectAll' };
    }
    if (lower === 'i' && shift) {
      return { type: 'invertSelection' };
    }
    if (key === '=' || key === '+') {
      return { type: 'zoomIn' };
    }
    if (key === '-' || key === '_') {
      return { type: 'zoomOut' };
    }
    if (key === '0') {
      return { type: 'fitCanvas' };
    }
    if (key === '1') {
      return { type: 'actualPixels' };
    }
    return null;
  }

  // Alt chords (Layer navigation: Alt+] / Alt+[, Quick Fill FG: Alt+Delete / Alt+Backspace)
  if (alt && !mod && !shift) {
    if (key === ']' || e.code === 'BracketRight') return { type: 'selectLayerAbove' };
    if (key === '[' || e.code === 'BracketLeft') return { type: 'selectLayerBelow' };
    if (key === 'Delete' || key === 'Backspace') return { type: 'fillWithFg' };
    return null;
  }

  // Shift chords (Flip horizontal: Shift+H, Web-safe Add Layer: Shift+N, Crop: Shift+C, Rotate: Shift+[/], Help: ?)
  if (shift && !mod && !alt) {
    if (lower === 'h') return { type: 'flipHorizontal' };
    if (lower === 'n') return { type: 'addLayer' };
    if (lower === 'c') return { type: 'tool', tool: 'crop' };
    if (key === '{' || e.code === 'BracketLeft') return { type: 'rotateCCW' };
    if (key === '}' || e.code === 'BracketRight') return { type: 'rotateCW' };
    if (key === '+' || e.code === 'Equal') return { type: 'zoomIn' };
    if (key === '?') return { type: 'toggleHelp' };
    return null;
  }

  // Single-key shortcuts (Clip Studio Paint aligned + Vietnamese-IME-safe e.code checks for [/]/Q/W/+/-)
  if (!mod && !alt && !shift) {
    if (key === 'Tab') return { type: 'toggleZen' };
    if (lower === 'b') return { type: 'tool', tool: 'brush' };
    if (lower === 'p') return { type: 'tool', tool: 'ink' };
    if (lower === 'e') return { type: 'tool', tool: 'eraser' };
    if (lower === 'l') return { type: 'tool', tool: 'lassoFill' };
    if (lower === 'f') return { type: 'tool', tool: 'fill' };
    if (lower === 'g') return { type: 'tool', tool: 'gradient' };
    if (lower === 'j' || lower === 's') return { type: 'tool', tool: 'smudge' };
    if (lower === 'm') return { type: 'tool', tool: 'selectRect' };
    if (lower === 'v') return { type: 'tool', tool: 'transform' };
    if (lower === 'c') return { type: 'toggleTransparentColor' };
    if (lower === 'i') return { type: 'tool', tool: 'eyedropper' };
    if (lower === 'h') return { type: 'tool', tool: 'hand' };
    if (lower === 'z') return { type: 'tool', tool: 'zoom' };
    if (lower === 'x') return { type: 'swapColors' };
    if (lower === 'd') return { type: 'resetColors' };
    if (lower === 'r') return { type: 'resetRotation' };
    if (key === '[' || e.code === 'BracketLeft' || lower === 'q' || key === ',') {
      return { type: 'sizeDecrease' };
    }
    if (key === ']' || e.code === 'BracketRight' || lower === 'w' || key === '.') {
      return { type: 'sizeIncrease' };
    }
    if (key === '=' || key === '+' || e.code === 'NumpadAdd') return { type: 'zoomIn' };
    if (key === '-' || e.code === 'NumpadSubtract') return { type: 'zoomOut' };
    if (key === '0' || e.code === 'Numpad0') return { type: 'fitCanvas' };
    if (key === '1' || e.code === 'Numpad1') return { type: 'actualPixels' };
    if (key === '/') return { type: 'previousTool' };
  }

  return null;
}

export function adjustBrushSizeStep(currentSize: number, direction: 'increase' | 'decrease'): number {
  const step =
    currentSize <= 10
      ? 1
      : currentSize < 40
      ? 3
      : currentSize < 100
      ? 6
      : 12;
  const next = direction === 'increase' ? currentSize + step : currentSize - step;
  return Math.max(PRO_STUDIO_MIN_SIZE, Math.min(PRO_STUDIO_MAX_SIZE, Math.round(next)));
}

/**
 * Scroll-wheel brush / pixel-eraser size adjuster with exact 1px granularity near minimum size.
 * deltaY < 0 (scroll up) increases size; deltaY > 0 (scroll down) decreases down to 1px.
 */
export function adjustSizeByWheel(
  currentSize: number,
  deltaY: number,
  minSize = PRO_STUDIO_MIN_SIZE,
  maxSize = PRO_STUDIO_MAX_SIZE
): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return Math.max(minSize, Math.min(maxSize, Math.round(currentSize)));
  }
  const dir = deltaY < 0 ? 1 : -1;
  // Use 1px step when <= 10 (or stepping down from 11) so user can dial exact 1px, 2px, 3px...
  const step =
    currentSize <= 10 || (dir < 0 && currentSize === 11)
      ? 1
      : currentSize <= 30
      ? 2
      : currentSize <= 80
      ? 5
      : 10;
  return Math.max(minSize, Math.min(maxSize, Math.round(currentSize + dir * step)));
}

export function smoothStrokePoint(
  prev: { x: number; y: number },
  raw: { x: number; y: number },
  stabilizer: number // 0..0.85
): { x: number; y: number } {
  const s = Math.max(0, Math.min(0.85, stabilizer));
  if (s <= 0.01) return raw;
  const alpha = 1 - s;
  return {
    x: prev.x + (raw.x - prev.x) * alpha,
    y: prev.y + (raw.y - prev.y) * alpha,
  };
}

export function clampProZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(PRO_STUDIO_MIN_ZOOM, Math.min(PRO_STUDIO_MAX_ZOOM, Number(zoom.toFixed(3))));
}

/**
 * Computes the next (zoom, pan) that keeps the exact canvas pixel under the cursor stationary
 * while zooming in or out (cursor-anchored zoom).
 */
export function computeProZoomAroundCursor(
  currentZoom: number,
  nextZoomRaw: number,
  currentPan: { x: number; y: number },
  cursorOffsetFromViewportCenter: { x: number; y: number }
): { zoom: number; pan: { x: number; y: number } } {
  const nextZoom = clampProZoom(nextZoomRaw);
  const safeCurr = Math.max(PRO_STUDIO_MIN_ZOOM, currentZoom);
  const ratio = nextZoom / safeCurr;
  return {
    zoom: nextZoom,
    pan: {
      x: cursorOffsetFromViewportCenter.x - (cursorOffsetFromViewportCenter.x - currentPan.x) * ratio,
      y: cursorOffsetFromViewportCenter.y - (cursorOffsetFromViewportCenter.y - currentPan.y) * ratio,
    },
  };
}

// ---------- Color Conversions (Hex / RGBA / HSV) ----------

export function hexToRgba(hex: string, alpha = 255): [number, number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  let r = 17;
  let g = 24;
  let b = 39;
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  } else if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  }
  const a = Math.max(0, Math.min(255, Math.round(alpha)));
  return [r, g, b, a];
}

export function rgbaToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(1, s));
  const vv = Math.max(0, Math.min(1, v));
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return rgbaToHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const [r255, g255, b255] = hexToRgba(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h: Math.round(h), s, v: max };
}

// ---------- Fast Iterative Scanline Flood Fill (Pure, Stack-Safe) ----------

export function scanlineFloodFill(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fillRgba: [number, number, number, number],
  tolerance = 24
): boolean {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return false;

  const startIdx = (sy * width + sx) * 4;
  const tr = data[startIdx];
  const tg = data[startIdx + 1];
  const tb = data[startIdx + 2];
  const ta = data[startIdx + 3];

  const [fr, fg, fb, fa] = fillRgba;
  if (tr === fr && tg === fg && tb === fb && ta === fa) return false;

  const tol = Math.max(0, Math.min(255, Math.round(tolerance)));
  const visited = new Uint8Array(width * height);

  const matchesTarget = (pixelIndex: number): boolean => {
    if (visited[pixelIndex]) return false;
    const off = pixelIndex * 4;
    return (
      Math.abs(data[off] - tr) <= tol &&
      Math.abs(data[off + 1] - tg) <= tol &&
      Math.abs(data[off + 2] - tb) <= tol &&
      Math.abs(data[off + 3] - ta) <= tol
    );
  };

  const stack: number[] = [sx, sy];
  let modified = false;

  while (stack.length > 0) {
    const y = stack.pop()!;
    let x = stack.pop()!;

    const rowBase = y * width;
    if (!matchesTarget(rowBase + x)) continue;

    while (x > 0 && matchesTarget(rowBase + x - 1)) {
      x -= 1;
    }

    let spanAbove = false;
    let spanBelow = false;

    while (x < width && matchesTarget(rowBase + x)) {
      const pIdx = rowBase + x;
      visited[pIdx] = 1;
      const off = pIdx * 4;
      data[off] = fr;
      data[off + 1] = fg;
      data[off + 2] = fb;
      data[off + 3] = fa;
      modified = true;

      if (y > 0) {
        const upMatches = matchesTarget(pIdx - width);
        if (!spanAbove && upMatches) {
          stack.push(x, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upMatches) {
          spanAbove = false;
        }
      }

      if (y < height - 1) {
        const downMatches = matchesTarget(pIdx + width);
        if (!spanBelow && downMatches) {
          stack.push(x, y + 1);
          spanBelow = true;
        } else if (spanBelow && !downMatches) {
          spanBelow = false;
        }
      }

      x += 1;
    }
  }

  return modified;
}

// ---------- Layer Ordering & Clipping Helpers ----------
// Convention: layers[0] is bottom layer, layers[layers.length - 1] is top layer.

export function selectAdjacentLayerId(
  layers: readonly ProLayerMeta[],
  activeId: string,
  direction: 'above' | 'below'
): string | null {
  const idx = layers.findIndex((l) => l.id === activeId);
  if (idx < 0) return layers[layers.length - 1]?.id ?? null;
  const nextIdx = direction === 'above' ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= layers.length) return activeId;
  return layers[nextIdx].id;
}

export function moveLayerOrder(
  layers: readonly ProLayerMeta[],
  layerId: string,
  direction: 'up' | 'down'
): ProLayerMeta[] {
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) return [...layers];
  const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= layers.length) return [...layers];
  const next = [...layers];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  // Bottom-most layer cannot remain clipped
  if (next[0]?.clipped) {
    next[0] = { ...next[0], clipped: false };
  }
  return next;
}

export function canMergeLayerDown(layers: readonly ProLayerMeta[], activeId: string): boolean {
  const idx = layers.findIndex((l) => l.id === activeId);
  if (idx <= 0) return false;
  const current = layers[idx];
  const below = layers[idx - 1];
  return Boolean(current && below && !current.locked && !below.locked);
}

export function canClipLayer(layers: readonly ProLayerMeta[], layerId: string): boolean {
  const idx = layers.findIndex((l) => l.id === layerId);
  return idx > 0;
}
