import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bandage,
  Blend,
  Brush,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Contrast,
  Crop,
  Download,
  Droplets,
  Eraser,
  Eye,
  EyeOff,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  GripVertical,
  Hand,
  HelpCircle,
  ImagePlus,
  Lasso,
  Layers,
  Lock,
  LogOut,
  Maximize2,
  Menu,
  MessageCircle,
  Minimize2,
  Minus,
  Monitor,
  Moon,
  MoreVertical,
  Move,
  PaintBucket,
  Palette,
  PenTool,
  Pipette,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Send,
  Share2,
  Sliders,
  Smartphone,
  Sparkles,
  SplitSquareHorizontal,
  Square,
  Stamp,
  Sun,
  SunMedium,
  Undo2,
  Unlock,
  Users,
  Wand2,
  Waves,
  X,
  ZoomIn,
} from 'lucide-react';
import { getChibiById } from '../data/chibiRoster';
import { cleanLassoPolygon } from '../utils/customShapes';
import {
  loadProStudioAssets,
  preloadBrushPresetAssets,
  type StudioAssetBundle,
  type StudioBrushPreset,
} from '../services/proStudioAssets';
import {
  clearProStudioDraft,
  getProArtworkDraftKey,
  loadProStudioDraft,
  parseStudioProjectFile,
  saveProStudioDraft,
  serializeStudioProjectFile,
} from '../services/proStudioDrafts';
import { getApiBaseUrl } from '../services/accountAuth';
import type { BrushOverrideSettings, StudioStrokePoint } from '../studio/brushEngines';
import type { ColorMixSpace } from '../studio/colorMath';
import {
  computeCanvasHistogram,
  type HistogramData,
  type LiveFilterInstance,
} from '../studio/filterEngine';
import { getPaperOverlayTileCanvas } from '../studio/paperTextures';
import {
  computeStudioPressure,
  DEFAULT_TILT_CALIBRATION,
  PRESSURE_CURVE_PRESETS,
  PressureResponseCurve,
  type PressureCurvePoint,
} from '../studio/pressureDynamics';
import type {
  BoardImageItem,
  ProLiveChatMessage,
  ProLiveCursorPacket,
  ProLiveToolStatus,
  ProLiveViewer,
} from '../types/board';
import {
  adjustBrushSizeStep,
  adjustSizeByWheel,
  canMergeLayerDown,
  clampCanvasDimension,
  clampProZoom,
  computeProZoomAroundCursor,
  PRO_CANVAS_RESOLUTION_PRESETS,
  PRO_STUDIO_CANVAS_HEIGHT,
  PRO_STUDIO_CANVAS_WIDTH,
  PRO_STUDIO_MAX_CANVAS_DIM,
  PRO_STUDIO_MAX_LAYERS,
  PRO_STUDIO_MAX_SIZE,
  PRO_STUDIO_MIN_CANVAS_DIM,
  PRO_STUDIO_MIN_SIZE,
  ProLayerMeta,
  ProSymmetryMode,
  ProToolId,
  ProWorkspaceMode,
  resolveProStudioShortcut,
  selectAdjacentLayerId,
  smoothStrokePoint,
} from '../utils/proStudioLogic';
import { resolveProtectedMediaToBitmap } from '../utils/protectedImageCodec';
import { isShortcutTargetEditable } from '../utils/stage3ToolsLogic';
import { AnvaModeSwitcher, type AnvaWorkspaceMode } from './AnvaModeSwitcher';
import {
  encodePreviewDataUrlAsync,
  EngineStateSummary,
  ProLayerTransformState,
  ProPoint,
  ProSelectionState,
  ProStudioCanvasEngine,
} from './ProStudioCanvasEngine';
import { BrushLibraryPanel, BrushSettingsPanel } from './studio/BrushStudioPanel';
import { DraggableFloatingWindow, type FloatingPos } from './studio/DraggableFloatingWindow';
import {
  HistogramAndWaveformPanel,
  NavigatorAndProofPanel,
} from './studio/NavigatorAndHistogramPanel';
import { StudioColorPanel } from './studio/StudioColorPanel';
import { StudioLayersPanel } from './studio/StudioLayersPanel';
import { MobileStudioOverlay } from './studio/MobileStudioOverlay';
import { StudioModePickerModal } from './studio/StudioModePickerModal';
import { StudioRulerOverlay } from './studio/StudioRulerOverlay';
import {
  applyPullStringStabilizer,
  computeTwoFingerTransform,
  createDefaultRuler,
  snapPointToRuler,
  type ProRulerKind,
  type ProRulerState,
  type StabilizerMode,
  type StudioUiMode,
} from '../utils/ibisStudioTools';
import { computeLevelProgress } from '../utils/levelSystem';
import {
  buildGradientTextInlineStyle,
  getNotriNameFontFamily,
  isHexColorDark,
} from '../utils/notriLogic';

interface ProStudioWorkspaceProps {
  open: boolean;
  onExit: () => void;
  onSwitchMode?: (mode: AnvaWorkspaceMode) => void;
  roomId?: string;
  isPrivateRoom?: boolean;
  editingArtwork?: BoardImageItem | null;
  onDetachEditingArtwork?: () => void;
  onInsertArtworkToBoard: (
    dataUrl: string,
    fileName: string,
    options?: { targetImageId?: string; isUpdate?: boolean }
  ) => void;
  onPreviewSnapshot?: (dataUrl: string, canvasWidth: number, canvasHeight: number) => void;
  onCursorUpdate?: (packet: ProLiveCursorPacket) => void;
  liveViewers?: ProLiveViewer[];
  liveMessages?: ProLiveChatMessage[];
  selfId?: string;
  selfXp?: number;
  isLoggedIn?: boolean;
  spamCooldownSeconds?: number;
  onSendLiveChat?: (text: string) => void;
}

type FloatingPanelKey = 'color' | 'brushes' | 'brushSettings' | 'layers' | 'filters' | 'navigator';

const FALLBACK_GPEN: StudioBrushPreset = {
  id: 1,
  slug: 'GPen',
  group: 'Pen',
  family: 'drawing',
  nameVi: 'Bút G',
  nameEn: 'G-Pen',
  previewLight: null,
  previewDark: null,
  execution: 'Dry',
  tipSlugs: [],
  diameter: 14,
  opacity: 1,
  hardness: 0.96,
  flow: 1,
  spacing: 0.1,
  aspect: 1,
  angleRad: 0,
  mappings: [
    {
      sensor: 'Pressure',
      target: 'Diameter',
      combine: 'Multiply',
      inputMin: 0,
      inputMax: 1,
      outputScale: 0.92,
      outputBias: 0.08,
    },
  ],
  stabilization: 0.18,
  taper: { mode: 'Auto', startWidths: 5, endWidths: 5, startShare: 0.3, endShare: 0.3, pointiness: 0.5 },
  shape: {
    count: 1,
    countJitter: 0,
    sizeJitter: 0,
    rotationJitter: 0,
    followDirection: 0,
    followTilt: 0,
    flipX: 0,
    flipY: 0,
    watercolorTip: 'Round',
  },
  path: { spacingJitter: 0, jitterAlong: 0, jitterAcross: 0, scatterRadial: false },
  grain: { depth: 0, textureSlug: null, paperId: null, placement: 'CanvasFixed', mode: 'Multiply', scale: 1, contrast: 0, invert: false },
  colorDynamics: { hueJitter: 0, satJitter: 0, lightJitter: 0, secondaryJitter: 0 },
  rendering: { blendMode: 'Normal', accumulation: 'Uniform', wetEdge: 0, burntEdge: 0, edgeWidth: 0, antiAliasing: true },
  wetMix: { paintLoad: 1, charge: 1, depletion: 0, dilution: 0, pull: 0, blur: 0, mixSpace: 'Paint' },
};

function overridesFromPreset(
  preset: StudioBrushPreset,
  prev?: BrushOverrideSettings
): BrushOverrideSettings {
  return {
    size: Math.max(1, Math.min(240, Math.round(preset.diameter))),
    strength: Math.max(0.05, Math.min(1, preset.flow)),
    opacity: Math.max(0.05, Math.min(1, preset.opacity)),
    hardness: Math.max(0.05, Math.min(1, preset.hardness)),
    spacing: Math.max(0.02, Math.min(0.8, preset.spacing)),
    paintLoad: Math.max(0, Math.min(1, preset.wetMix.paintLoad)),
    colorPickup: Math.max(0, Math.min(1, preset.wetMix.pull || (preset.group === 'Oil' ? 0.38 : 0))),
    waterLoad: Math.max(0.1, Math.min(1, preset.wetMix.dilution || (preset.execution === 'Watercolor' ? 0.55 : 0.35))),
    wetEdge: Math.max(0, Math.min(1, preset.rendering.wetEdge || (preset.execution === 'Watercolor' ? 0.55 : 0))),
    grainDepth: Math.max(0, Math.min(1, preset.grain.depth || (preset.contact?.dry ? 0.65 : 0))),
    mixSpace: (preset.wetMix.mixSpace as ColorMixSpace) || prev?.mixSpace || 'Paint',
    taperMode: preset.taper.mode,
    pressureEnabled: prev?.pressureEnabled ?? true,
    tiltCalibration: prev?.tiltCalibration ?? DEFAULT_TILT_CALIBRATION,
    retouchRange: prev?.retouchRange ?? 'midtones',
  };
}

function isDirectPaintTool(tool: ProToolId): boolean {
  return (
    tool === 'ink' ||
    tool === 'brush' ||
    tool === 'watercolor' ||
    tool === 'oil' ||
    tool === 'gouache' ||
    tool === 'glaze' ||
    tool === 'paletteKnife' ||
    tool === 'pencil' ||
    tool === 'charcoal' ||
    tool === 'pastel' ||
    tool === 'chalk' ||
    tool === 'marker' ||
    tool === 'spray' ||
    tool === 'eraser' ||
    tool === 'smudge' ||
    tool === 'liquify' ||
    tool === 'clone' ||
    tool === 'heal' ||
    tool === 'spotHeal' ||
    tool === 'dodge' ||
    tool === 'burn'
  );
}

const DEFAULT_FLOATING_POSITIONS: Record<FloatingPanelKey, FloatingPos> = {
  color: { x: 82, y: 66 },
  brushes: { x: 82, y: 66 },
  brushSettings: { x: 374, y: 66 },
  layers: { x: 760, y: 66 },
  filters: { x: 740, y: 66 },
  navigator: { x: 760, y: 380 },
};

const SHORTCUT_GUIDE: Array<{ group: string; rows: Array<[string, string]> }> = [
  {
    group: 'Zoom, Xoay & Cỡ cọ (Chuẩn CSP)',
    rows: [
      ['Cuộn chuột', 'Phóng to / Thu nhỏ tại con trỏ'],
      ['= / -  hoặc  + / -', 'Phóng to / Thu nhỏ khung vẽ'],
      ['Z  hoặc  Ctrl + Space + Kéo', 'Zoom & kéo ngang Zoom mượt'],
      ['0 / 1  (hoặc Ctrl+0/1)', 'Vừa khung màn hình / 100%'],
      ['Shift + Space + Kéo', 'Xoay khung vẽ tự do (chuẩn CSP)'],
      ['Shift + [ / ]  hoặc  R', 'Xoay ±15° / Đặt lại góc 0°'],
      ['Q / W  hoặc  [ / ]', 'Thu nhỏ / Phóng to cỡ cọ'],
      ['Shift + Cuộn / Alt + Chuột phải kéo', 'Đổi cỡ cọ mượt trực tiếp'],
    ],
  },
  {
    group: 'Công cụ & Vẽ (Chuẩn CSP)',
    rows: [
      ['B / P / J', 'Cọ vẽ / Bút nét / Hòa màu (Smudge)'],
      ['C', 'Màu trong suốt (Biến cọ thành Tẩy)'],
      ['E', 'Tẩy (Cuộn chuột chỉnh tới 1px)'],
      ['L / F / G', 'Lasso Fill / Thùng sơn / Gradient'],
      ['M / V / Shift + C', 'Chọn vùng / Biến đổi / Cắt khung'],
      ['I / Giữ Alt', 'Hút màu (Eyedropper)'],
      ['H / Giữ Space', 'Kéo khung nhìn (Hand)'],
      ['/ (gạch chéo)', 'Đổi nhanh công cụ trước đó'],
    ],
  },
  {
    group: 'Vùng chọn, Màu sắc & Layer',
    rows: [
      ['Ctrl + D / Ctrl + A', 'Bỏ vùng chọn / Chọn toàn bộ'],
      ['Ctrl + Shift + I', 'Đảo ngược vùng chọn'],
      ['Alt + Delete / Backspace', 'Đổ màu FG nhanh vào vùng chọn/layer'],
      ['X / D', 'Đổi màu FG-BG / Đen-Trắng'],
      ['Ctrl + Z / Ctrl + Y', 'Hoàn tác / Làm lại'],
      ['Shift + N / Ctrl + E', 'Tạo Layer mới / Gộp xuống dưới'],
      ['Alt + [ / ]  ·  Shift + H', 'Chọn Layer dưới-trên · Lật ngang'],
      ['Tab / ? / Ctrl + Shift + E', 'Chế độ Zen / Phím tắt / Xuất PNG'],
    ],
  },
  {
    group: 'Cảm ứng (Anva Mobile Studio)',
    rows: [
      ['Chụm / Xoay 2 ngón', 'Phóng to, xoay & kéo canvas mượt'],
      ['Chạm nhanh 2 ngón', 'Hoàn tác (Undo)'],
      ['Chạm nhanh 3 ngón', 'Làm lại (Redo)'],
      ['Giữ 1 ngón (~0.4s)', 'Hút màu kèm kính lúp'],
    ],
  },
];

const TOOL_DISPLAY_LABELS: Partial<Record<ProToolId, { label: string; shortcut?: string }>> = {
  selectRect: { label: 'Chọn chữ nhật', shortcut: 'M' },
  selectEllipse: { label: 'Chọn elip', shortcut: 'M' },
  selectLasso: { label: 'Chọn Lasso', shortcut: 'M' },
  transform: { label: 'Biến đổi Layer', shortcut: 'V' },
  crop: { label: 'Cắt khung', shortcut: 'Shift+C' },
  lassoFill: { label: 'Tô vùng tự do', shortcut: 'L' },
  encloseFill: { label: 'Khoanh & Tô kín' },
  fill: { label: 'Thùng sơn', shortcut: 'F' },
  gradient: { label: 'Chuyển sắc', shortcut: 'G' },
  shapeLine: { label: 'Đường thẳng' },
  shapeRect: { label: 'Hình chữ nhật' },
  shapeEllipse: { label: 'Hình tròn / Elip' },
  eyedropper: { label: 'Hút màu', shortcut: 'I' },
  hand: { label: 'Kéo khung nhìn', shortcut: 'Space' },
  zoom: { label: 'Phóng to / Thu nhỏ', shortcut: 'Z' },
  clone: { label: 'Nhân bản vùng ảnh', shortcut: 'Alt+Click' },
  heal: { label: 'Cọ vá ảnh', shortcut: 'Alt+Click' },
  spotHeal: { label: 'Xóa khuyết điểm' },
  dodge: { label: 'Làm sáng cục bộ' },
  burn: { label: 'Làm tối cục bộ' },
};

export const ProStudioWorkspace: React.FC<ProStudioWorkspaceProps> = ({
  open,
  onExit,
  onSwitchMode,
  roomId = 'ANVA-PUBLIC',
  isPrivateRoom = false,
  editingArtwork = null,
  onDetachEditingArtwork,
  onInsertArtworkToBoard,
  onPreviewSnapshot,
  onCursorUpdate,
  liveViewers = [],
  liveMessages = [],
  selfId = '',
  selfXp = 0,
  isLoggedIn = false,
  spamCooldownSeconds = 0,
  onSendLiveChat,
}) => {
  const editingArtworkRef = useRef<BoardImageItem | null>(editingArtwork);
  editingArtworkRef.current = editingArtwork;

  const engineRef = useRef<ProStudioCanvasEngine | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const viewportRectRef = useRef<DOMRect | null>(null);
  const brushCursorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const loadedDraftKeyRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositeRafRef = useRef<number | null>(null);
  const wheelBadgeTimerRef = useRef<number | null>(null);
  const isEncodingPreviewRef = useRef(false);
  const lastCursorEmitRef = useRef(0);
  const lastCursorSentRef = useRef<{ xNorm: number; yNorm: number; isDrawing: boolean; visible: boolean } | null>(null);
  const liveViewersCountRef = useRef(liveViewers.length);
  liveViewersCountRef.current = liveViewers.length;

  // ---------- Workspace Mode (Phác thảo / Lên màu / Ảnh) + Theme ----------
  const [studioUiMode, setStudioUiMode] = useState<StudioUiMode | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<ProWorkspaceMode>('sketch');
  const [darkTheme, setDarkTheme] = useState(false);
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);

  // ---------- ibisPaint X Features State (Pull-String, Rulers, Palm Rejection, Ref Fill) ----------
  const [stabilizerMode, setStabilizerMode] = useState<StabilizerMode>('smooth');
  const [ruler, setRuler] = useState<ProRulerState>(() =>
    createDefaultRuler('none', PRO_STUDIO_CANVAS_WIDTH, PRO_STUDIO_CANVAS_HEIGHT)
  );
  const [stylusOnly, setStylusOnly] = useState(false);
  const [fillUseReference, setFillUseReference] = useState(true);
  const [fillExpandPx, setFillExpandPx] = useState(1);
  const [fillGapClosePx, setFillGapClosePx] = useState(1);
  const [isDrawingStroke, setIsDrawingStroke] = useState(false);
  const [eyedropLoupe, setEyedropLoupe] = useState<{
    clientX: number;
    clientY: number;
    hex: string;
  } | null>(null);

  const activePointersRef = useRef<
    Map<
      number,
      { x: number; y: number; startX: number; startY: number; startAt: number; pointerType: string }
    >
  >(new Map());
  const gestureRef = useRef<{
    maxPointers: number;
    startAt: number;
    moved: boolean;
    prevPoints: [
      { id: number; x: number; y: number },
      { id: number; x: number; y: number },
    ] | null;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const strokeOriginRef = useRef<{ x: number; y: number } | null>(null);
  const touchStrokeStartAtRef = useRef<number>(0);

  // ---------- Bundled Pro Studio Assets State (auto-loaded on open!) ----------
  const [assetBundle, setAssetBundle] = useState<StudioAssetBundle | null>(null);
  const [assetProgress, setAssetProgress] = useState<{ pct: number; label: string } | null>(null);

  // ---------- Engine Summary ----------
  const [summary, setSummary] = useState<EngineStateSummary>({
    width: PRO_STUDIO_CANVAS_WIDTH,
    height: PRO_STUDIO_CANVAS_HEIGHT,
    layers: [],
    activeLayerId: '',
    canUndo: false,
    canRedo: false,
    thumbnails: {},
    layerFilters: {},
  });
  const canvasWidth = summary.width || PRO_STUDIO_CANVAS_WIDTH;
  const canvasHeight = summary.height || PRO_STUDIO_CANVAS_HEIGHT;

  // ---------- Active Tool, Studio Brush Preset & Overrides ----------
  const [activeTool, setActiveTool] = useState<ProToolId>('ink');
  const [prevTool, setPrevTool] = useState<ProToolId>('brush');
  const [activeBrushId, setActiveBrushId] = useState<number>(1); // Default: Bút G (G-Pen)
  const [lastDrawingBrushId, setLastDrawingBrushId] = useState<number>(1);
  const [lastSmudgeBrushId, setLastSmudgeBrushId] = useState<number>(10);
  const [lastEraserBrushId, setLastEraserBrushId] = useState<number>(3);
  const [lastLiquifyBrushId, setLastLiquifyBrushId] = useState<number>(12);
  const [brushOverrides, setBrushOverrides] = useState<BrushOverrideSettings>(() =>
    overridesFromPreset(FALLBACK_GPEN)
  );
  const [stabilizer, setStabilizer] = useState(0.18);
  const [pressurePoints, setPressurePoints] = useState<PressureCurvePoint[]>(() =>
    PRESSURE_CURVE_PRESETS[0].points.map(([x, y]) => [x, y])
  );
  const [simulateMousePressure, setSimulateMousePressure] = useState(true);
  const [transparentPaintMode, setTransparentPaintMode] = useState(false);

  // Additional tool parameters
  const [fillOpacity, setFillOpacity] = useState(1);
  const [fillTolerance, setFillTolerance] = useState(38);
  const [gradientStyle, setGradientStyle] = useState<'linear' | 'radial'>('linear');
  const [gradientToTransparent, setGradientToTransparent] = useState(false);
  const [shapeFilled, setShapeFilled] = useState(false);
  const [symmetryMode, setSymmetryMode] = useState<ProSymmetryMode>('none');
  const [paperId, setPaperId] = useState<string>('none');
  const [proofGrayscale, setProofGrayscale] = useState(false);

  // ---------- Color State ----------
  const [fgColor, setFgColor] = useState('#111827');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [recentColors, setRecentColors] = useState<string[]>([
    '#111827',
    '#2563EB',
    '#EF4444',
    '#F97316',
    '#22C55E',
    '#8B5CF6',
    '#FACC15',
    '#EC4899',
  ]);
  const fgColorRef = useRef(fgColor);
  fgColorRef.current = fgColor;
  const bgColorRef = useRef(bgColor);
  bgColorRef.current = bgColor;

  // ---------- Movable / Floating Panels State (INCLUDING movable Color Panel & Sketch Left Rail!) ----------
  const [openFloating, setOpenFloating] = useState<Record<FloatingPanelKey, boolean>>({
    color: false,
    brushes: false,
    brushSettings: false,
    layers: false,
    filters: false,
    navigator: false,
  });
  const [colorDetachedInDock, setColorDetachedInDock] = useState(false);
  const [floatingPos, setFloatingPos] = useState<Record<FloatingPanelKey, FloatingPos>>(
    DEFAULT_FLOATING_POSITIONS
  );
  const [floatingZ, setFloatingZ] = useState<Record<FloatingPanelKey, number>>({
    color: 40,
    brushes: 41,
    brushSettings: 42,
    layers: 43,
    filters: 44,
    navigator: 45,
  });
  const zCounterRef = useRef(50);

  // Draggable Left Sketch Vertical Bar position (matching uploaded image's 6-dot drag handle!)
  const [sketchRailPos, setSketchRailPos] = useState<FloatingPos>({ x: 14, y: 120 });
  const sketchRailDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // ---------- Viewport Transform, Selection, Transform, Crop, Histogram, Navigator ----------
  const [zoom, setZoom] = useState(0.8);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showNewFileModal, setShowNewFileModal] = useState(false);
  const [showPublishConfirmModal, setShowPublishConfirmModal] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [newFileWidth, setNewFileWidth] = useState(PRO_STUDIO_CANVAS_WIDTH);
  const [newFileHeight, setNewFileHeight] = useState(PRO_STUDIO_CANVAS_HEIGHT);
  const [newFileTransparent, setNewFileTransparent] = useState(false);
  const [studioToast, setStudioToast] = useState<string | null>(null);
  const [wheelSizeBadge, setWheelSizeBadge] = useState<string | null>(null);
  const [isExiting, setIsExiting] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [altHeld, setAltHeld] = useState(false);

  // Selection / Transform / Crop / Clone / Navigator / Histogram live states
  const [selectionState, setSelectionState] = useState<ProSelectionState | null>(null);
  const [transformState, setTransformState] = useState<ProLayerTransformState | null>(null);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [cloneSource, setCloneSource] = useState<{ x: number; y: number } | null>(null);
  const [navPreviewUrl, setNavPreviewUrl] = useState('');
  const [histogramData, setHistogramData] = useState<HistogramData | null>(null);

  // Live overlays during drag
  const [dragPreview, setDragPreview] = useState<
    | { kind: 'line' | 'rect' | 'ellipse' | 'gradient' | 'selectRect' | 'selectEllipse' | 'crop'; from: ProPoint; to: ProPoint }
    | { kind: 'lasso'; points: ProPoint[] }
    | null
  >(null);

  // Live Viewers & Ephemeral Chat
  const [showViewerPopover, setShowViewerPopover] = useState(false);
  const [showLiveChatBubbles, setShowLiveChatBubbles] = useState(true);
  const [liveChatHidden, setLiveChatHidden] = useState(false);
  const [liveChatDraft, setLiveChatDraft] = useState('');

  // Pointer runtime ref
  const pointerRef = useRef<{
    mode:
      | 'none'
      | 'draw'
      | 'line'
      | 'lassoFill'
      | 'encloseFill'
      | 'selectLasso'
      | 'selectRect'
      | 'selectEllipse'
      | 'gradient'
      | 'shape'
      | 'transform'
      | 'crop'
      | 'pan'
      | 'scrubZoom'
      | 'scrubBrush'
      | 'scrubRotate'
      | 'eyedrop';
    pointerId: number | null;
    lastPoint: StudioStrokePoint | null;
    lastTimeMs: number;
    lastPressure: number;
    startPoint: ProPoint | null;
    lassoPoints: ProPoint[];
    panStartClientX: number;
    panStartClientY: number;
    panOriginX: number;
    panOriginY: number;
    scrubOriginZoom: number;
    scrubOriginSize: number;
    scrubOriginRotDeg: number;
    scrubStartAngleRad: number;
    scrubAnchorX: number;
    scrubAnchorY: number;
    scrubMoved: boolean;
    transformOriginDx: number;
    transformOriginDy: number;
    mutated: boolean;
  }>({
    mode: 'none',
    pointerId: null,
    lastPoint: null,
    lastTimeMs: 0,
    lastPressure: 0.72,
    startPoint: null,
    lassoPoints: [],
    panStartClientX: 0,
    panStartClientY: 0,
    panOriginX: 0,
    panOriginY: 0,
    scrubOriginZoom: 1,
    scrubOriginSize: 14,
    scrubOriginRotDeg: 0,
    scrubStartAngleRad: 0,
    scrubAnchorX: 0,
    scrubAnchorY: 0,
    scrubMoved: false,
    transformOriginDx: 0,
    transformOriginDy: 0,
    mutated: false,
  });

  const pressureCurve = useMemo(() => new PressureResponseCurve(pressurePoints), [pressurePoints]);

  const activePreset: StudioBrushPreset = useMemo(() => {
    const found = assetBundle?.brushesById.get(activeBrushId);
    if (found) {
      if (transparentPaintMode && found.execution !== 'Erase') {
        return { ...found, execution: 'Erase' };
      }
      return found;
    }
    return transparentPaintMode ? { ...FALLBACK_GPEN, execution: 'Erase' } : FALLBACK_GPEN;
  }, [activeBrushId, assetBundle, transparentPaintMode]);

  const effectiveTool: ProToolId = spaceHeld ? 'hand' : altHeld && activeTool !== 'clone' && activeTool !== 'heal' ? 'eyedropper' : activeTool;

  const activeLayer: ProLayerMeta | null = useMemo(
    () => summary.layers.find((l) => l.id === summary.activeLayerId) ?? null,
    [summary.layers, summary.activeLayerId]
  );

  // ---------- Toast & Helpers ----------
  const notifyStudio = useCallback((msg: string) => {
    setStudioToast(msg);
    window.setTimeout(() => {
      setStudioToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const flashWheelSizeBadge = useCallback((label: string) => {
    setWheelSizeBadge(label);
    if (wheelBadgeTimerRef.current !== null) window.clearTimeout(wheelBadgeTimerRef.current);
    wheelBadgeTimerRef.current = window.setTimeout(() => {
      wheelBadgeTimerRef.current = null;
      setWheelSizeBadge(null);
    }, 900);
  }, []);

  const recordRecentColor = useCallback((hex: string) => {
    const clean = hex.trim().toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(clean)) return;
    setRecentColors((prev) => [clean, ...prev.filter((c) => c !== clean)].slice(0, 8));
  }, []);

  const applyFgHex = useCallback((hex: string) => {
    const clean = hex.trim().toUpperCase();
    const valid = /^#[0-9A-F]{6}$/.test(clean) ? clean : '#111827';
    setFgColor(valid);
    setTransparentPaintMode(false);
  }, []);

  // Floating Window helpers
  const bringFloatingToFront = useCallback((id: string) => {
    zCounterRef.current += 1;
    setFloatingZ((prev) => ({ ...prev, [id]: zCounterRef.current }));
  }, []);

  const moveFloatingWindow = useCallback((id: string, next: FloatingPos) => {
    setFloatingPos((prev) => ({ ...prev, [id]: next }));
  }, []);

  const toggleFloatingPanel = useCallback(
    (key: FloatingPanelKey) => {
      setOpenFloating((prev) => {
        const nextOpen = !prev[key];
        if (nextOpen) {
          zCounterRef.current += 1;
          setFloatingZ((z) => ({ ...z, [key]: zCounterRef.current }));
          // Smart initial placement on right for layers/filters/navigator
          const vw = window.innerWidth;
          if ((key === 'layers' || key === 'filters' || key === 'navigator') && floatingPos[key].x > vw - 260) {
            setFloatingPos((pos) => ({ ...pos, [key]: { x: Math.max(16, vw - 310), y: 66 } }));
          }
        }
        return { ...prev, [key]: nextOpen };
      });
    },
    [floatingPos]
  );

  // ---------- Canvas Compositing, Navigator, Histogram, Autosave, Live Stream ----------

  const navScratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const navBlobUrlRef = useRef<string | null>(null);
  const navEncodeSeqRef = useRef(0);

  const refreshAnalysisPanels = useCallback(() => {
    const canvas = displayCanvasRef.current;
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) return;

    const needHistogram = workspaceMode === 'photo';
    const needNavigator = workspaceMode === 'paint' || openFloating.navigator;
    if (!needHistogram && !needNavigator) return;

    // Downscale once into a small 260px offscreen canvas so BOTH histogram & navigator
    // avoid scanning/encoding the full 1280x800 display canvas on the main thread!
    const maxEdge = 260;
    const scale = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
    const sw = Math.max(48, Math.round(canvas.width * scale));
    const sh = Math.max(48, Math.round(canvas.height * scale));
    let scratch = navScratchCanvasRef.current;
    if (!scratch) {
      scratch = document.createElement('canvas');
      navScratchCanvasRef.current = scratch;
    }
    if (scratch.width !== sw || scratch.height !== sh) {
      scratch.width = sw;
      scratch.height = sh;
    }
    const sCtx = scratch.getContext('2d', { willReadFrequently: needHistogram });
    if (!sCtx) return;
    sCtx.clearRect(0, 0, sw, sh);
    sCtx.drawImage(canvas, 0, 0, sw, sh);

    if (needHistogram) {
      setHistogramData(computeCanvasHistogram(scratch));
    }

    if (needNavigator) {
      const seq = ++navEncodeSeqRef.current;
      if (typeof scratch.toBlob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        try {
          scratch.toBlob(
            (blob) => {
              if (!blob || seq !== navEncodeSeqRef.current) return;
              const nextUrl = URL.createObjectURL(blob);
              if (navBlobUrlRef.current) {
                try {
                  URL.revokeObjectURL(navBlobUrlRef.current);
                } catch {
                  // ignore
                }
              }
              navBlobUrlRef.current = nextUrl;
              setNavPreviewUrl(nextUrl);
            },
            'image/webp',
            0.62
          );
          return;
        } catch {
          // fallback below
        }
      }
      try {
        setNavPreviewUrl(scratch.toDataURL('image/webp', 0.55));
      } catch {
        // ignore
      }
    }
  }, [openFloating.navigator, workspaceMode]);

  const compositeNow = useCallback(() => {
    if (compositeRafRef.current !== null) {
      window.cancelAnimationFrame(compositeRafRef.current);
      compositeRafRef.current = null;
    }
    if (engineRef.current && displayCanvasRef.current) {
      engineRef.current.compositeTo(displayCanvasRef.current, { proofGrayscale });
    }
  }, [proofGrayscale]);

  const scheduleCompositeRaf = useCallback(() => {
    if (compositeRafRef.current !== null) return;
    compositeRafRef.current = window.requestAnimationFrame(() => {
      compositeRafRef.current = null;
      if (engineRef.current && displayCanvasRef.current) {
        engineRef.current.compositeTo(displayCanvasRef.current, { proofGrayscale });
      }
    });
  }, [proofGrayscale]);

  const persistDraftNow = useCallback(
    async (overrideDraftKey?: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      setSaveStatus('saving');
      const payload = await engine.serializeDraftAsync(fgColorRef.current, bgColorRef.current, {
        paperId,
        projectName: editingArtworkRef.current?.name || 'Anva Studio Project',
      });
      const activeKey =
        overrideDraftKey ||
        (editingArtworkRef.current ? getProArtworkDraftKey(editingArtworkRef.current.id) : 'default');
      const res = await saveProStudioDraft(payload, activeKey);
      if (res.ok) {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        setLastSavedAt(`${hh}:${mm}`);
        setSaveStatus('saved');
      } else {
        setSaveStatus('unsaved');
      }
    },
    [paperId]
  );

  const scheduleDraftAutosave = useCallback(() => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      if (pointerRef.current.mode !== 'none') {
        scheduleDraftAutosave();
        return;
      }
      void persistDraftNow();
    }, 2200);
  }, [persistDraftNow]);

  const emitLivePreviewNow = useCallback(() => {
    if (!onPreviewSnapshot || !displayCanvasRef.current) return;
    if (isEncodingPreviewRef.current) return;
    const src = displayCanvasRef.current;
    const srcW = Math.max(1, engineRef.current?.width ?? src.width ?? PRO_STUDIO_CANVAS_WIDTH);
    const srcH = Math.max(1, engineRef.current?.height ?? src.height ?? PRO_STUDIO_CANVAS_HEIGHT);
    let off = previewCanvasRef.current;
    if (!off) {
      off = document.createElement('canvas');
      previewCanvasRef.current = off;
    }
    isEncodingPreviewRef.current = true;
    void encodePreviewDataUrlAsync(src, off, srcW, srcH, 560, 0.66)
      .then((url) => {
        if (url) onPreviewSnapshot(url, srcW, srcH);
      })
      .catch(() => {})
      .finally(() => {
        isEncodingPreviewRef.current = false;
      });
  }, [onPreviewSnapshot]);

  const schedulePreviewBroadcast = useCallback(
    (isMidStroke = false) => {
      if (!onPreviewSnapshot) return;
      if (isMidStroke && liveViewersCountRef.current === 0) return;
      const delayMs = isMidStroke ? 750 : liveViewersCountRef.current > 0 ? 120 : 450;
      if (!isMidStroke && previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      if (previewTimerRef.current !== null) return;
      previewTimerRef.current = window.setTimeout(() => {
        previewTimerRef.current = null;
        emitLivePreviewNow();
      }, delayMs);
    },
    [emitLivePreviewNow, onPreviewSnapshot]
  );

  // Histogram / navigator encode the canvas, so wait until the pen has been idle.
  const analysisTimerRef = useRef<number | null>(null);
  const refreshAnalysisRef = useRef(refreshAnalysisPanels);
  refreshAnalysisRef.current = refreshAnalysisPanels;
  const scheduleAnalysisRefresh = useCallback(() => {
    if (analysisTimerRef.current !== null) window.clearTimeout(analysisTimerRef.current);
    const run = () => {
      if (pointerRef.current.mode !== 'none') {
        analysisTimerRef.current = window.setTimeout(run, 350);
        return;
      }
      analysisTimerRef.current = null;
      refreshAnalysisRef.current();
    };
    analysisTimerRef.current = window.setTimeout(run, 350);
  }, []);

  useEffect(
    () => () => {
      if (analysisTimerRef.current !== null) window.clearTimeout(analysisTimerRef.current);
      if (navBlobUrlRef.current && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(navBlobUrlRef.current);
        } catch {
          // ignore
        }
        navBlobUrlRef.current = null;
      }
    },
    []
  );

  const syncFromEngine = useCallback(
    (nextSummary: EngineStateSummary, shouldSave = false) => {
      setSummary(nextSummary);
      compositeNow();
      scheduleAnalysisRefresh();
      if (shouldSave) {
        setSaveStatus('unsaved');
        scheduleDraftAutosave();
        schedulePreviewBroadcast(false);
      }
    },
    [compositeNow, scheduleAnalysisRefresh, scheduleDraftAutosave, schedulePreviewBroadcast]
  );

  const fitCanvasToViewport = useCallback((overrideW?: number, overrideH?: number) => {
    const el = viewportRef.current;
    const vw = el ? el.clientWidth : window.innerWidth - 120;
    const vh = el ? el.clientHeight : window.innerHeight - 120;
    const w = overrideW ?? engineRef.current?.width ?? PRO_STUDIO_CANVAS_WIDTH;
    const h = overrideH ?? engineRef.current?.height ?? PRO_STUDIO_CANVAS_HEIGHT;
    const fit = Math.min(
      Math.max(240, vw - 64) / Math.max(1, w),
      Math.max(200, vh - 56) / Math.max(1, h),
      1
    );
    setZoom(clampProZoom(fit));
    setPan({ x: 0, y: 0 });
    setRotationDeg(0);
  }, []);

  // Re-composite when proofGrayscale changes
  useEffect(() => {
    if (!open) return;
    compositeNow();
  }, [compositeNow, open, proofGrayscale]);

  // Refresh histogram / navigator when switching workspace
  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      fitCanvasToViewport();
      refreshAnalysisPanels();
    });
    return () => window.cancelAnimationFrame(id);
  }, [fitCanvasToViewport, open, refreshAnalysisPanels, workspaceMode]);

  // ---------- AUTO-LOAD PRO STUDIO ASSETS IMMEDIATELY WHEN OPENING PRO STUDIO ----------
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void loadProStudioAssets((pct, label) => {
      if (!cancelled) setAssetProgress({ pct, label });
    }).then((bundle) => {
      if (cancelled) return;
      setAssetBundle(bundle);
      if (bundle.loaded) {
        const gpen = bundle.brushesById.get(activeBrushId) ?? bundle.brushes[0];
        if (gpen) {
          void preloadBrushPresetAssets(gpen);
        }
        window.setTimeout(() => {
          if (!cancelled) setAssetProgress(null);
        }, 700);
      } else {
        setAssetProgress(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Preload tips & textures whenever active brush changes
  useEffect(() => {
    if (!open || !assetBundle?.loaded) return;
    const p = assetBundle.brushesById.get(activeBrushId);
    if (p) void preloadBrushPresetAssets(p);
  }, [activeBrushId, assetBundle, open]);

  // ---------- Select Brush Preset from Library ----------
  const handleSelectStudioBrush = useCallback(
    (preset: StudioBrushPreset) => {
      setActiveBrushId(preset.id);
      setTransparentPaintMode(false);
      setBrushOverrides((prev) => overridesFromPreset(preset, prev));
      setStabilizer(Math.max(0.05, Math.min(0.65, preset.stabilization || 0.14)));
      void preloadBrushPresetAssets(preset);

      if (preset.execution === 'Erase') {
        setLastEraserBrushId(preset.id);
        setActiveTool('eraser');
      } else if (preset.execution === 'Smudge') {
        setLastSmudgeBrushId(preset.id);
        setActiveTool('smudge');
      } else if (preset.execution === 'Liquify') {
        setLastLiquifyBrushId(preset.id);
        setActiveTool('liquify');
      } else if (preset.execution === 'Clone') {
        setActiveTool('clone');
      } else if (preset.execution === 'Heal') {
        setActiveTool('heal');
      } else if (preset.execution === 'SpotHeal') {
        setActiveTool('spotHeal');
      } else {
        setLastDrawingBrushId(preset.id);
        setActiveTool(
          preset.execution === 'Watercolor'
            ? 'watercolor'
            : preset.group === 'Oil'
            ? 'oil'
            : 'brush'
        );
      }
      notifyStudio(`Đã chọn: ${preset.nameVi}`);
    },
    [notifyStudio]
  );

  const selectTool = useCallback(
    (next: ProToolId) => {
      if (transformState && next !== 'transform') {
        if (engineRef.current) syncFromEngine(engineRef.current.commitLayerTransform(), true);
        setTransformState(null);
      }
      if (cropRect && next !== 'crop') {
        setCropRect(null);
      }

      setActiveTool((curr) => {
        if (curr !== next) setPrevTool(curr);
        return next;
      });

      const byId = assetBundle?.brushesById;
      if (next === 'eraser') {
        const b = byId?.get(lastEraserBrushId);
        if (b) {
          setActiveBrushId(b.id);
          setBrushOverrides((prev) => overridesFromPreset(b, prev));
        }
      } else if (next === 'smudge') {
        const b = byId?.get(lastSmudgeBrushId);
        if (b) {
          setActiveBrushId(b.id);
          setBrushOverrides((prev) => overridesFromPreset(b, prev));
        }
      } else if (next === 'liquify') {
        const b = byId?.get(lastLiquifyBrushId);
        if (b) {
          setActiveBrushId(b.id);
          setBrushOverrides((prev) => overridesFromPreset(b, prev));
        }
      } else if (next === 'clone' || next === 'heal' || next === 'spotHeal') {
        const targetId = next === 'clone' ? 40 : next === 'heal' ? 41 : 42;
        const b = byId?.get(targetId);
        if (b) {
          setActiveBrushId(b.id);
          setBrushOverrides((prev) => overridesFromPreset(b, prev));
        }
      } else if (next === 'ink') {
        const b = byId?.get(1);
        if (b) {
          setActiveBrushId(b.id);
          setLastDrawingBrushId(b.id);
          setBrushOverrides((prev) => overridesFromPreset(b, prev));
        }
      } else if (next === 'brush') {
        const b = byId?.get(lastDrawingBrushId);
        if (b) {
          setActiveBrushId(b.id);
          setBrushOverrides((prev) => overridesFromPreset(b, prev));
        }
      } else if (next === 'transform') {
        if (engineRef.current) {
          const t = engineRef.current.beginLayerTransform();
          setTransformState(t);
        }
      } else if (next === 'crop') {
        setCropRect({
          x: Math.round(canvasWidth * 0.08),
          y: Math.round(canvasHeight * 0.08),
          w: Math.round(canvasWidth * 0.84),
          h: Math.round(canvasHeight * 0.84),
        });
      }
    },
    [
      assetBundle,
      canvasHeight,
      canvasWidth,
      cropRect,
      lastDrawingBrushId,
      lastEraserBrushId,
      lastLiquifyBrushId,
      lastSmudgeBrushId,
      syncFromEngine,
      transformState,
    ]
  );

  // Keep latest helper refs so hydrate effect ONLY runs on [open, editingArtwork?.id]
  // (prevents switching Sketch/Paint/Photo or toggling Proof/Navigator from wiping Undo stack!)
  const hydrateHelpersRef = useRef({
    compositeNow,
    emitLivePreviewNow,
    fitCanvasToViewport,
    refreshAnalysisPanels,
    syncFromEngine,
  });
  hydrateHelpersRef.current = {
    compositeNow,
    emitLivePreviewNow,
    fitCanvasToViewport,
    refreshAnalysisPanels,
    syncFromEngine,
  };

  // ---------- Hydrate Engine & Draft on Open ----------
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStudioUiMode(null);
    setZenMode(false);
    setShowHelpModal(false);
    setShowNewFileModal(false);
    setShowPublishConfirmModal(false);
    setIsExiting(false);
    setIsDrawingStroke(false);
    setEyedropLoupe(null);
    setSpaceHeld(false);
    setAltHeld(false);
    setSelectionState(null);
    setTransformState(null);
    setCropRect(null);
    activePointersRef.current.clear();
    gestureRef.current = null;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    if (!engineRef.current) {
      engineRef.current = new ProStudioCanvasEngine();
    }
    engineRef.current.setOnThumbnailsUpdated((thumbs) => {
      if (!cancelled) {
        setSummary((prev) => ({ ...prev, thumbnails: thumbs }));
      }
    });

    void (async () => {
      const targetArtwork = editingArtworkRef.current;
      const draftKey = targetArtwork ? getProArtworkDraftKey(targetArtwork.id) : 'default';

      // Preserve in-memory Undo/Redo history when reopening Studio for the exact same draft in the same tab session!
      if (
        loadedDraftKeyRef.current === draftKey &&
        engineRef.current &&
        engineRef.current.getSummary().layers.length > 0
      ) {
        const existingSummary = engineRef.current.getSummary();
        hydrateHelpersRef.current.syncFromEngine(existingSummary, false);
        requestAnimationFrame(() => {
          if (!cancelled) {
            hydrateHelpersRef.current.compositeNow();
            hydrateHelpersRef.current.fitCanvasToViewport(existingSummary.width, existingSummary.height);
            hydrateHelpersRef.current.refreshAnalysisPanels();
            hydrateHelpersRef.current.emitLivePreviewNow();
          }
        });
        return;
      }

      const draft = await loadProStudioDraft(draftKey);
      if (cancelled || !engineRef.current) return;

      let loadedW = PRO_STUDIO_CANVAS_WIDTH;
      let loadedH = PRO_STUDIO_CANVAS_HEIGHT;

      if (draft) {
        const next = await engineRef.current.hydrateFromDraft(draft);
        if (cancelled) return;
        loadedW = next.width;
        loadedH = next.height;
        setFgColor(draft.fgColor || '#111827');
        setBgColor(draft.bgColor || '#FFFFFF');
        if (draft.paperId) setPaperId(draft.paperId);
        loadedDraftKeyRef.current = draftKey;
        setSaveStatus('saved');
        hydrateHelpersRef.current.syncFromEngine(next, false);
      } else if (targetArtwork) {
        const decoded = await resolveProtectedMediaToBitmap(targetArtwork.src, getApiBaseUrl());
        if (cancelled || !engineRef.current) {
          decoded?.bitmap.close();
          return;
        }
        if (decoded) {
          try {
            const next = engineRef.current.loadFromDrawableMedia(
              decoded,
              targetArtwork.name || 'Tranh Anva Studio'
            );
            loadedW = next.width;
            loadedH = next.height;
            loadedDraftKeyRef.current = draftKey;
            setSaveStatus('saved');
            hydrateHelpersRef.current.syncFromEngine(next, false);
          } finally {
            decoded.bitmap.close();
          }
        } else {
          const next = engineRef.current.resetToNewCanvas();
          loadedW = next.width;
          loadedH = next.height;
          loadedDraftKeyRef.current = draftKey;
          setSaveStatus('saved');
          hydrateHelpersRef.current.syncFromEngine(next, false);
        }
      } else {
        const next = engineRef.current.resetToNewCanvas();
        loadedW = next.width;
        loadedH = next.height;
        loadedDraftKeyRef.current = draftKey;
        setSaveStatus('saved');
        hydrateHelpersRef.current.syncFromEngine(next, false);
      }

      requestAnimationFrame(() => {
        if (!cancelled) {
          hydrateHelpersRef.current.compositeNow();
          hydrateHelpersRef.current.fitCanvasToViewport(loadedW, loadedH);
          hydrateHelpersRef.current.refreshAnalysisPanels();
          hydrateHelpersRef.current.emitLivePreviewNow();
        }
      });
    })();

    return () => {
      cancelled = true;
      engineRef.current?.setOnThumbnailsUpdated(null);
      if (compositeRafRef.current !== null) window.cancelAnimationFrame(compositeRafRef.current);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
      if (wheelBadgeTimerRef.current !== null) window.clearTimeout(wheelBadgeTimerRef.current);
    };
  }, [open, editingArtwork?.id]);

  // Dispose offscreen thumbnail blob URLs when Pro Studio unmounts
  useEffect(() => () => engineRef.current?.dispose(), []);

  // Keep viewport rect updated without per-move layout thrashing
  useEffect(() => {
    if (!open) return;
    const vp = viewportRef.current;
    if (!vp) return;
    const refreshRect = () => {
      viewportRectRef.current = vp.getBoundingClientRect();
    };
    refreshRect();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refreshRect) : null;
    ro?.observe(vp);
    window.addEventListener('resize', refreshRect);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', refreshRect);
    };
  }, [open, workspaceMode, zenMode, studioUiMode]);

  // Refit canvas & restore keyboard focus whenever user picks or switches between PC / Mobile Studio layout
  useEffect(() => {
    if (!open || !studioUiMode) return;
    const raf = window.requestAnimationFrame(() => {
      viewportRectRef.current = viewportRef.current?.getBoundingClientRect() ?? null;
      hydrateHelpersRef.current.fitCanvasToViewport(canvasWidth, canvasHeight);
      viewportRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, studioUiMode, canvasWidth, canvasHeight]);

  // ---------- Core Actions ----------
  const handleUndo = useCallback(() => {
    if (!engineRef.current) return;
    const before = engineRef.current.getSummary();
    if (!before.canUndo) {
      flashWheelSizeBadge('Hết lịch sử hoàn tác trong Anva Studio');
      return;
    }
    const after = engineRef.current.undo();
    syncFromEngine(after, true);
    const remaining = after.undoCount ?? 0;
    flashWheelSizeBadge(`Hoàn tác Studio${remaining > 0 ? ` (còn ${remaining} bước)` : ''}`);
  }, [flashWheelSizeBadge, syncFromEngine]);

  const handleRedo = useCallback(() => {
    if (!engineRef.current) return;
    const before = engineRef.current.getSummary();
    if (!before.canRedo) {
      flashWheelSizeBadge('Hết lịch sử làm lại trong Anva Studio');
      return;
    }
    const after = engineRef.current.redo();
    syncFromEngine(after, true);
    flashWheelSizeBadge('Làm lại Studio');
  }, [flashWheelSizeBadge, syncFromEngine]);

  const handleSaveProjectNow = useCallback(async () => {
    await persistDraftNow();
    flashWheelSizeBadge('Đã lưu nháp dự án có lớp');
    notifyStudio('Đã lưu bản nháp Anva Studio (giữ nguyên các lớp).');
  }, [flashWheelSizeBadge, notifyStudio, persistDraftNow]);

  const handleExportStudioProjectFile = useCallback(async () => {
    if (!engineRef.current) return;
    const payload = await engineRef.current.serializeDraftAsync(fgColorRef.current, bgColorRef.current, {
      paperId,
      projectName: editingArtworkRef.current?.name || 'Anva Studio Project',
    });
    const record = {
      ...payload,
      id: editingArtworkRef.current ? getProArtworkDraftKey(editingArtworkRef.current.id) : 'default',
      savedAt: new Date().toISOString(),
    };
    const json = serializeStudioProjectFile(record);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `anva-studio-project-${Date.now()}.anvastudio.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    await persistDraftNow();
    notifyStudio('Đã xuất file dự án giữ nguyên các lớp (.anvastudio.json).');
  }, [notifyStudio, paperId, persistDraftNow]);

  const handleImportStudioProjectFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !engineRef.current) return;
      const reader = new FileReader();
      reader.onload = () => {
        void (async () => {
          const parsed = parseStudioProjectFile(String(reader.result || ''));
          if (!parsed || !engineRef.current) {
            notifyStudio('File dự án .anvastudio.json không hợp lệ.');
            return;
          }
          onDetachEditingArtwork?.();
          const next = await engineRef.current.hydrateFromDraft(parsed);
          setFgColor(parsed.fgColor || '#111827');
          setBgColor(parsed.bgColor || '#FFFFFF');
          setPaperId(parsed.paperId || 'none');
          loadedDraftKeyRef.current = 'default';
          setSelectionState(null);
          setTransformState(null);
          setCropRect(null);
          syncFromEngine(next, false);
          await saveProStudioDraft(parsed, 'default');
          setSaveStatus('saved');
          requestAnimationFrame(() => {
            compositeNow();
            fitCanvasToViewport(next.width, next.height);
            emitLivePreviewNow();
          });
          notifyStudio(`Đã mở dự án "${parsed.projectName || file.name}" (${next.layers.length} lớp).`);
        })();
      };
      reader.readAsText(file);
    },
    [compositeNow, emitLivePreviewNow, fitCanvasToViewport, notifyStudio, onDetachEditingArtwork, syncFromEngine]
  );

  const handleAddLayer = useCallback(() => {
    if (!engineRef.current) return;
    if (summary.layers.length >= PRO_STUDIO_MAX_LAYERS) {
      notifyStudio(`Tối đa ${PRO_STUDIO_MAX_LAYERS} layers.`);
      return;
    }
    syncFromEngine(engineRef.current.addLayer(), true);
  }, [notifyStudio, summary.layers.length, syncFromEngine]);

  const handleDuplicateLayer = useCallback(() => {
    if (!engineRef.current || !summary.activeLayerId) return;
    syncFromEngine(engineRef.current.duplicateLayer(summary.activeLayerId), true);
    notifyStudio('Đã nhân đôi layer.');
  }, [notifyStudio, summary.activeLayerId, syncFromEngine]);

  const handleDeleteLayer = useCallback(
    (id: string) => {
      if (!engineRef.current) return;
      if (summary.layers.length <= 1) return;
      syncFromEngine(engineRef.current.deleteLayer(id), true);
    },
    [summary.layers.length, syncFromEngine]
  );

  const handleMergeDown = useCallback(() => {
    if (!engineRef.current || !canMergeLayerDown(summary.layers, summary.activeLayerId)) {
      notifyStudio('Không thể gộp layer xuống dưới.');
      return;
    }
    syncFromEngine(engineRef.current.mergeDown(summary.activeLayerId), true);
    notifyStudio('Đã gộp layer xuống dưới.');
  }, [notifyStudio, summary.activeLayerId, summary.layers, syncFromEngine]);

  const handleExportImage = useCallback(
    (fmt: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png') => {
      if (!engineRef.current) return;
      const ext = fmt === 'image/jpeg' ? 'jpg' : fmt === 'image/webp' ? 'webp' : 'png';
      const dataUrl = engineRef.current.exportFlattenedPngDataUrl(fmt, 0.94);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `anva-pro-studio-${Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      notifyStudio(`Đã xuất ảnh ${ext.toUpperCase()}.`);
    },
    [notifyStudio]
  );

  const handleImportImageFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !engineRef.current) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          if (!engineRef.current) return;
          syncFromEngine(engineRef.current.importImageAsLayer(img, file.name.replace(/\.[^.]+$/, '')), true);
          notifyStudio(`Đã nhập ảnh "${file.name}" vào layer mới.`);
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    },
    [notifyStudio, syncFromEngine]
  );

  const handleInsertToBoard = useCallback(async () => {
    if (!engineRef.current) return;
    const currentEditing = editingArtworkRef.current;
    const targetImageId =
      currentEditing?.id || `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const payload = await engineRef.current.serializeDraftAsync(fgColorRef.current, bgColorRef.current);
    await saveProStudioDraft(payload, getProArtworkDraftKey(targetImageId));
    if (!currentEditing) {
      await saveProStudioDraft(payload, 'default');
    }
    const dataUrl = engineRef.current.exportFlattenedPngDataUrl('image/png');
    const fileName = currentEditing?.name || `anva-pro-studio-${Date.now()}.png`;
    onInsertArtworkToBoard(dataUrl, fileName, {
      targetImageId,
      isUpdate: Boolean(currentEditing),
    });
  }, [onInsertArtworkToBoard]);

  const handleExitStudio = useCallback(async () => {
    if (isExiting) return;
    setIsExiting(true);
    try {
      await persistDraftNow();
    } finally {
      setIsExiting(false);
      onExit();
    }
  }, [isExiting, onExit, persistDraftNow]);

  const handleSwitchStudioMode = useCallback(
    async (mode: AnvaWorkspaceMode) => {
      if (mode === 'studio') return;
      await persistDraftNow();
      if (onSwitchMode) onSwitchMode(mode);
      else if (mode === 'world') onExit();
    },
    [onExit, onSwitchMode, persistDraftNow]
  );

  const handleCreateNewFile = useCallback(async () => {
    if (!engineRef.current) return;
    const w = clampCanvasDimension(newFileWidth, PRO_STUDIO_CANVAS_WIDTH);
    const h = clampCanvasDimension(newFileHeight, PRO_STUDIO_CANVAS_HEIGHT);
    onDetachEditingArtwork?.();
    await clearProStudioDraft('default');
    const next = engineRef.current.resetToNewCanvas({
      width: w,
      height: h,
      transparentBg: newFileTransparent,
    });
    setSelectionState(null);
    setTransformState(null);
    setCropRect(null);
    loadedDraftKeyRef.current = 'default';
    setSaveStatus('unsaved');
    syncFromEngine(next, true);
    setShowNewFileModal(false);
    requestAnimationFrame(() => {
      compositeNow();
      fitCanvasToViewport(w, h);
      emitLivePreviewNow();
    });
    notifyStudio(`Đã tạo khung vẽ mới ${w} × ${h}px.`);
  }, [
    compositeNow,
    emitLivePreviewNow,
    fitCanvasToViewport,
    newFileHeight,
    newFileTransparent,
    newFileWidth,
    notifyStudio,
    onDetachEditingArtwork,
    syncFromEngine,
  ]);

  // ---------- Live Cursor Sync for Spectators ----------
  const buildCurrentToolStatus = useCallback((): ProLiveToolStatus => {
    return {
      toolId: effectiveTool,
      toolLabel: isDirectPaintTool(effectiveTool) ? activePreset.nameVi : effectiveTool,
      brushSize: Math.round(brushOverrides.size),
      opacity: brushOverrides.opacity,
      color: fgColor,
      isEraser: effectiveTool === 'eraser' || activePreset.execution === 'Erase',
      canvasWidth,
      canvasHeight,
    };
  }, [activePreset, brushOverrides.opacity, brushOverrides.size, canvasHeight, canvasWidth, effectiveTool, fgColor]);

  const emitProCursor = useCallback(
    (pt: { x: number; y: number } | null, visible: boolean, isDrawing: boolean, force = false) => {
      if (!onCursorUpdate || !open) return;
      if (!force && liveViewersCountRef.current === 0) return;
      const now = Date.now();
      if (!force && now - lastCursorEmitRef.current < 55) return;
      const xNorm = pt ? Math.max(0, Math.min(1, pt.x / Math.max(1, canvasWidth))) : 0.5;
      const yNorm = pt ? Math.max(0, Math.min(1, pt.y / Math.max(1, canvasHeight))) : 0.5;
      const prev = lastCursorSentRef.current;
      if (
        !force &&
        prev &&
        prev.visible === visible &&
        prev.isDrawing === isDrawing &&
        Math.abs(prev.xNorm - xNorm) < 0.002 &&
        Math.abs(prev.yNorm - yNorm) < 0.002
      ) {
        return;
      }
      lastCursorEmitRef.current = now;
      lastCursorSentRef.current = { xNorm, yNorm, isDrawing, visible };
      const status = buildCurrentToolStatus();
      onCursorUpdate({
        xNorm,
        yNorm,
        sizeNorm: Math.max(0.002, Math.min(0.35, status.brushSize / Math.max(1, canvasWidth))),
        color: status.color,
        isEraser: status.isEraser,
        isDrawing,
        visible,
        toolStatus: status,
      });
    },
    [buildCurrentToolStatus, canvasHeight, canvasWidth, onCursorUpdate, open]
  );

  useEffect(() => {
    if (!open) return;
    emitProCursor(pointerRef.current.lastPoint, false, false, true);
  }, [open, effectiveTool, brushOverrides.size, brushOverrides.opacity, fgColor, canvasWidth, canvasHeight, emitProCursor]);

  // ---------- Keyboard Shortcuts ----------
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showHelpModal) {
          setShowHelpModal(false);
          return;
        }
        if (showNewFileModal) {
          setShowNewFileModal(false);
          return;
        }
        if (showPublishConfirmModal) {
          setShowPublishConfirmModal(false);
          return;
        }
        if (showWorkspaceMenu) {
          setShowWorkspaceMenu(false);
          return;
        }
        if (showFileMenu) {
          setShowFileMenu(false);
          return;
        }
        if (transformState && engineRef.current) {
          syncFromEngine(engineRef.current.cancelLayerTransform(), false);
          setTransformState(null);
          return;
        }
        if (cropRect) {
          setCropRect(null);
          return;
        }
        if (selectionState && engineRef.current) {
          engineRef.current.clearSelection();
          setSelectionState(null);
          return;
        }
      }

      if (isShortcutTargetEditable(e.target as HTMLElement | null)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveProjectNow();
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpaceHeld(true);
        return;
      }
      if (e.key === 'Alt' && !e.repeat) {
        setAltHeld(true);
      }

      if (
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectionState &&
        engineRef.current
      ) {
        e.preventDefault();
        syncFromEngine(engineRef.current.clearSelectedRegion(), true);
        return;
      }

      const action = resolveProStudioShortcut(e, false);
      if (!action) return;
      e.preventDefault();

      switch (action.type) {
        case 'tool':
          selectTool(action.tool);
          break;
        case 'previousTool':
          selectTool(prevTool);
          break;
        case 'toggleTransparentColor':
          setTransparentPaintMode((prev) => {
            const next = !prev;
            flashWheelSizeBadge(next ? 'Màu trong suốt (Cọ thành Tẩy)' : 'Màu vẽ bình thường');
            return next;
          });
          break;
        case 'deselect':
          if (engineRef.current && selectionState) {
            engineRef.current.clearSelection();
            setSelectionState(null);
            flashWheelSizeBadge('Đã bỏ vùng chọn');
          }
          break;
        case 'selectAll':
          if (engineRef.current) {
            const fullSel: ProSelectionState = {
              kind: 'rect',
              bounds: { x: 0, y: 0, w: canvasWidth, h: canvasHeight },
              inverted: false,
            };
            engineRef.current.setSelection(fullSel);
            setSelectionState(fullSel);
            flashWheelSizeBadge('Đã chọn toàn bộ khung vẽ');
          }
          break;
        case 'invertSelection':
          if (engineRef.current) {
            engineRef.current.invertSelection();
            setSelectionState(engineRef.current.getSelection());
            flashWheelSizeBadge('Đã đảo ngược vùng chọn');
          }
          break;
        case 'fillWithFg':
          if (engineRef.current) {
            if (activeLayer?.locked || !activeLayer?.visible) {
              notifyStudio('Layer hiện tại đang khóa hoặc bị ẩn.');
            } else {
              recordRecentColor(fgColorRef.current);
              syncFromEngine(engineRef.current.fillSelectedRegion(fgColorRef.current, fillOpacity), true);
              flashWheelSizeBadge('Đã đổ màu nhanh (Alt+Delete)');
            }
          }
          break;
        case 'flipHorizontal':
          setFlipped((v) => !v);
          break;
        case 'sizeDecrease':
          setBrushOverrides((prev) => {
            const next = adjustBrushSizeStep(prev.size, 'decrease');
            flashWheelSizeBadge(`${effectiveTool === 'eraser' ? 'Tẩy' : activePreset.nameVi}: ${next}px`);
            return { ...prev, size: next };
          });
          break;
        case 'sizeIncrease':
          setBrushOverrides((prev) => {
            const next = adjustBrushSizeStep(prev.size, 'increase');
            flashWheelSizeBadge(`${effectiveTool === 'eraser' ? 'Tẩy' : activePreset.nameVi}: ${next}px`);
            return { ...prev, size: next };
          });
          break;
        case 'swapColors': {
          const nextFg = bgColorRef.current;
          const nextBg = fgColorRef.current;
          setBgColor(nextBg);
          applyFgHex(nextFg);
          break;
        }
        case 'resetColors':
          setBgColor('#FFFFFF');
          applyFgHex('#111827');
          break;
        case 'undo':
          handleUndo();
          break;
        case 'redo':
          handleRedo();
          break;
        case 'selectLayerAbove': {
          const nextId = selectAdjacentLayerId(summary.layers, summary.activeLayerId, 'above');
          if (nextId && engineRef.current) syncFromEngine(engineRef.current.setActiveLayerId(nextId), false);
          break;
        }
        case 'selectLayerBelow': {
          const nextId = selectAdjacentLayerId(summary.layers, summary.activeLayerId, 'below');
          if (nextId && engineRef.current) syncFromEngine(engineRef.current.setActiveLayerId(nextId), false);
          break;
        }
        case 'mergeDown':
          handleMergeDown();
          break;
        case 'addLayer':
          handleAddLayer();
          break;
        case 'exportPng':
          handleExportImage('image/png');
          break;
        case 'toggleZen':
          setZenMode((v) => !v);
          break;
        case 'zoomIn':
          setZoom((z) => {
            const next = clampProZoom(z * 1.2);
            flashWheelSizeBadge(`Zoom: ${Math.round(next * 100)}%`);
            return next;
          });
          break;
        case 'zoomOut':
          setZoom((z) => {
            const next = clampProZoom(z / 1.2);
            flashWheelSizeBadge(`Zoom: ${Math.round(next * 100)}%`);
            return next;
          });
          break;
        case 'fitCanvas':
          fitCanvasToViewport();
          flashWheelSizeBadge('Vừa khung màn hình');
          break;
        case 'actualPixels':
          setZoom(1);
          setPan({ x: 0, y: 0 });
          setRotationDeg(0);
          flashWheelSizeBadge('Zoom: 100%');
          break;
        case 'rotateCW':
          setRotationDeg((r) => {
            const next = (r + 15) % 360;
            flashWheelSizeBadge(`Xoay: ${next}°`);
            return next;
          });
          break;
        case 'rotateCCW':
          setRotationDeg((r) => {
            const next = (r - 15 + 360) % 360;
            flashWheelSizeBadge(`Xoay: ${next}°`);
            return next;
          });
          break;
        case 'resetRotation':
          setRotationDeg(0);
          flashWheelSizeBadge('Xoay: 0°');
          break;
        case 'toggleHelp':
          setShowHelpModal((v) => !v);
          break;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
      if (e.key === 'Alt') setAltHeld(false);
    };
    const onBlur = () => {
      setSpaceHeld(false);
      setAltHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    activeLayer?.locked,
    activeLayer?.visible,
    activePreset.nameVi,
    applyFgHex,
    canvasHeight,
    canvasWidth,
    cropRect,
    effectiveTool,
    fillOpacity,
    fitCanvasToViewport,
    flashWheelSizeBadge,
    handleAddLayer,
    handleExportImage,
    handleMergeDown,
    handleRedo,
    handleSaveProjectNow,
    handleUndo,
    showPublishConfirmModal,
    notifyStudio,
    open,
    prevTool,
    recordRecentColor,
    selectTool,
    selectionState,
    showFileMenu,
    showHelpModal,
    showNewFileModal,
    showWorkspaceMenu,
    summary.activeLayerId,
    summary.layers,
    syncFromEngine,
    transformState,
  ]);

  // ---------- Exact Inverse Viewport Coordinate Mapping ----------
  const clientToCanvasPoint = useCallback(
    (e: { clientX: number; clientY: number; pressure?: number; tiltX?: number; tiltY?: number; twist?: number; pointerType?: string }): ProPoint | null => {
      const vp = viewportRef.current;
      if (!vp) return null;
      const rect = viewportRectRef.current ?? vp.getBoundingClientRect();
      viewportRectRef.current = rect;
      const dx = (e.clientX - (rect.left + rect.width / 2) - pan.x) / zoom;
      const dy = (e.clientY - (rect.top + rect.height / 2) - pan.y) / zoom;
      const rad = (-rotationDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      let rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      if (flipped) rx = -rx;
      return {
        x: rx + canvasWidth / 2,
        y: ry + canvasHeight / 2,
        pressure: e.pressure && e.pressure > 0 ? e.pressure : 0.72,
        tiltX: e.tiltX ?? 0,
        tiltY: e.tiltY ?? 0,
        twist: e.twist ?? 0,
        isPen: e.pointerType === 'pen',
      };
    },
    [canvasHeight, canvasWidth, flipped, pan.x, pan.y, rotationDeg, zoom]
  );

  // ---------- Viewport Pointer Handlers (All Tools + Multi-Touch Gestures + Rulers + Pull-String!) ----------
  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!engineRef.current || !displayCanvasRef.current) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('[data-studio-ui="true"], button, input, select, textarea, label')) {
      return;
    }
    if (viewportRef.current) viewportRectRef.current = viewportRef.current.getBoundingClientRect();
    setShowWorkspaceMenu(false);
    setShowFileMenu(false);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    // Track touch pointers for multi-touch gestures (pinch-zoom + rotate + pan, 2-tap Undo, 3-tap Redo, long-press Eyedropper)
    if (e.pointerType === 'touch') {
      activePointersRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        startAt: performance.now(),
        pointerType: 'touch',
      });

      const activeCount = activePointersRef.current.size;
      if (activeCount >= 2) {
        clearLongPressTimer();
        setEyedropLoupe(null);
        // Cancel accidental touch stroke if a 2nd finger arrived swiftly
        if (
          pointerRef.current.mode === 'draw' &&
          performance.now() - touchStrokeStartAtRef.current < 220
        ) {
          const hadMutation = pointerRef.current.mutated;
          engineRef.current.endStudioStroke();
          if (hadMutation) {
            syncFromEngine(engineRef.current.undo(), true);
          }
          pointerRef.current = {
            ...pointerRef.current,
            mode: 'none',
            pointerId: null,
            mutated: false,
          };
          setIsDrawingStroke(false);
        }
        const entries = Array.from(activePointersRef.current.entries());
        const prevGesture = gestureRef.current;
        gestureRef.current = {
          maxPointers: Math.max(prevGesture?.maxPointers ?? 0, activeCount),
          startAt: prevGesture?.startAt ?? performance.now(),
          moved: prevGesture?.moved ?? false,
          prevPoints: [
            { id: entries[0][0], x: entries[0][1].x, y: entries[0][1].y },
            { id: entries[1][0], x: entries[1][1].x, y: entries[1][1].y },
          ],
        };
        return;
      }

      // Single finger touch: check Palm Rejection ("Stylus Only")
      if (stylusOnly) {
        return;
      }

      // Start 400ms long-press timer for Quick Eyedropper with floating color magnifier loupe
      const lpClientX = e.clientX;
      const lpClientY = e.clientY;
      const lpPointerId = e.pointerId;
      clearLongPressTimer();
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        if (activePointersRef.current.size !== 1 || !engineRef.current || !displayCanvasRef.current) return;
        const pInfo = activePointersRef.current.get(lpPointerId);
        if (!pInfo || Math.hypot(pInfo.x - lpClientX, pInfo.y - lpClientY) > 10) return;

        // Undo the tiny touch dot if painting just started without moving
        if (pointerRef.current.mode === 'draw') {
          const hadMutation = pointerRef.current.mutated;
          engineRef.current.endStudioStroke();
          if (hadMutation) {
            syncFromEngine(engineRef.current.undo(), true);
          }
          setIsDrawingStroke(false);
        }
        const samplePt = clientToCanvasPoint({ clientX: pInfo.x, clientY: pInfo.y });
        if (!samplePt) return;
        const sampled = engineRef.current.sampleCompositedColor(displayCanvasRef.current, samplePt.x, samplePt.y);
        const hex = sampled || fgColorRef.current;
        if (sampled) {
          applyFgHex(sampled);
          recordRecentColor(sampled);
        }
        setEyedropLoupe({ clientX: pInfo.x, clientY: pInfo.y, hex });
        pointerRef.current = {
          ...pointerRef.current,
          mode: 'eyedrop',
          pointerId: lpPointerId,
          mutated: false,
        };
      }, 400);
    }

    // Photoshop / CSP Scrubby Brush Resize: Alt + Right-Click Drag OR Ctrl + Alt + Left-Drag horizontally!
    if (
      (e.button === 2 && e.altKey) ||
      (e.button === 0 && e.altKey && (e.ctrlKey || e.metaKey))
    ) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = {
        ...pointerRef.current,
        mode: 'scrubBrush',
        pointerId: e.pointerId,
        panStartClientX: e.clientX,
        panStartClientY: e.clientY,
        scrubOriginSize: brushOverrides.size,
        scrubMoved: false,
        mutated: false,
      };
      flashWheelSizeBadge(`${effectiveTool === 'eraser' ? 'Tẩy' : activePreset.nameVi}: ${Math.round(brushOverrides.size)}px`);
      return;
    }

    // Photoshop / CSP Scrubby Canvas Zoom: Ctrl + Space + Drag OR Zoom tool (Z) click/drag!
    if (
      (e.button === 0 && spaceHeld && (e.ctrlKey || e.metaKey)) ||
      (e.button === 0 && effectiveTool === 'zoom')
    ) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const rect = viewportRectRef.current ?? viewportRef.current?.getBoundingClientRect();
      const anchorX = rect ? e.clientX - (rect.left + rect.width / 2) : 0;
      const anchorY = rect ? e.clientY - (rect.top + rect.height / 2) : 0;
      pointerRef.current = {
        ...pointerRef.current,
        mode: 'scrubZoom',
        pointerId: e.pointerId,
        panStartClientX: e.clientX,
        panStartClientY: e.clientY,
        panOriginX: pan.x,
        panOriginY: pan.y,
        scrubOriginZoom: zoom,
        scrubAnchorX: anchorX,
        scrubAnchorY: anchorY,
        scrubMoved: false,
        mutated: false,
      };
      return;
    }

    // Clip Studio Paint Smooth Free Canvas Rotation: Shift + Space + Left-Drag!
    if (e.button === 0 && spaceHeld && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const rect = viewportRectRef.current ?? viewportRef.current?.getBoundingClientRect();
      const centerX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const centerY = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const startAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX);
      pointerRef.current = {
        ...pointerRef.current,
        mode: 'scrubRotate',
        pointerId: e.pointerId,
        panStartClientX: e.clientX,
        panStartClientY: e.clientY,
        scrubOriginRotDeg: rotationDeg,
        scrubStartAngleRad: startAngle,
        scrubMoved: false,
        mutated: false,
      };
      flashWheelSizeBadge(`Xoay: ${Math.round(rotationDeg)}°`);
      return;
    }

    if (e.button === 1 || effectiveTool === 'hand') {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = {
        ...pointerRef.current,
        mode: 'pan',
        pointerId: e.pointerId,
        panStartClientX: e.clientX,
        panStartClientY: e.clientY,
        panOriginX: pan.x,
        panOriginY: pan.y,
        mutated: false,
      };
      return;
    }

    if (e.button !== 0) return;
    const pt = clientToCanvasPoint(e);
    if (!pt) return;

    if (effectiveTool === 'eyedropper') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const sampled = engineRef.current.sampleCompositedColor(displayCanvasRef.current, pt.x, pt.y);
      if (sampled) {
        applyFgHex(sampled);
        recordRecentColor(sampled);
      }
      pointerRef.current = { ...pointerRef.current, mode: 'eyedrop', pointerId: e.pointerId, mutated: false };
      return;
    }

    // Clone / Heal Alt+Click sets source anchor
    if ((effectiveTool === 'clone' || effectiveTool === 'heal') && e.altKey) {
      setCloneSource({ x: pt.x, y: pt.y });
      notifyStudio(`Đã đặt điểm lấy mẫu tại (${Math.round(pt.x)}, ${Math.round(pt.y)}).`);
      return;
    }

    if (effectiveTool === 'transform') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const curr = transformState ?? engineRef.current.beginLayerTransform();
      if (curr) {
        setTransformState(curr);
        pointerRef.current = {
          ...pointerRef.current,
          mode: 'transform',
          pointerId: e.pointerId,
          startPoint: pt,
          transformOriginDx: curr.dx,
          transformOriginDy: curr.dy,
          mutated: false,
        };
      }
      return;
    }

    if (effectiveTool === 'crop') {
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = { ...pointerRef.current, mode: 'crop', pointerId: e.pointerId, startPoint: pt, mutated: false };
      setDragPreview({ kind: 'crop', from: pt, to: pt });
      return;
    }

    if (effectiveTool === 'selectRect' || effectiveTool === 'selectEllipse') {
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = {
        ...pointerRef.current,
        mode: effectiveTool,
        pointerId: e.pointerId,
        startPoint: pt,
        mutated: false,
      };
      setDragPreview({ kind: effectiveTool, from: pt, to: pt });
      return;
    }

    if (effectiveTool === 'selectLasso' || effectiveTool === 'lassoFill' || effectiveTool === 'encloseFill') {
      if (effectiveTool !== 'selectLasso' && (activeLayer?.locked || !activeLayer?.visible)) {
        notifyStudio('Layer hiện tại đang khóa hoặc bị ẩn.');
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      const clampedStart: ProPoint = {
        ...pt,
        x: Math.max(0, Math.min(canvasWidth, pt.x)),
        y: Math.max(0, Math.min(canvasHeight, pt.y)),
      };
      pointerRef.current = {
        ...pointerRef.current,
        mode: effectiveTool,
        pointerId: e.pointerId,
        lassoPoints: [clampedStart],
        mutated: false,
      };
      setDragPreview({ kind: 'lasso', points: [clampedStart] });
      return;
    }

    if (effectiveTool === 'fill') {
      if (activeLayer?.locked || !activeLayer?.visible) {
        notifyStudio('Layer hiện tại đang khóa hoặc bị ẩn.');
        return;
      }
      recordRecentColor(fgColor);
      const res = engineRef.current.floodFillActiveLayer(
        pt.x,
        pt.y,
        fgColor,
        fillOpacity,
        fillTolerance,
        {
          useReferenceLayers: fillUseReference,
          expandPx: fillExpandPx,
          gapClosePx: fillGapClosePx,
        }
      );
      if (res.filled) syncFromEngine(res.summary, true);
      return;
    }

    if (effectiveTool === 'gradient') {
      if (activeLayer?.locked || !activeLayer?.visible) {
        notifyStudio('Layer hiện tại đang khóa hoặc bị ẩn.');
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = { ...pointerRef.current, mode: 'gradient', pointerId: e.pointerId, startPoint: pt, mutated: false };
      setDragPreview({ kind: 'gradient', from: pt, to: pt });
      return;
    }

    if (effectiveTool === 'shapeLine' || effectiveTool === 'shapeRect' || effectiveTool === 'shapeEllipse') {
      if (activeLayer?.locked || !activeLayer?.visible) {
        notifyStudio('Layer hiện tại đang khóa hoặc bị ẩn.');
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerRef.current = { ...pointerRef.current, mode: 'shape', pointerId: e.pointerId, startPoint: pt, mutated: false };
      setDragPreview({
        kind: effectiveTool === 'shapeLine' ? 'line' : effectiveTool === 'shapeRect' ? 'rect' : 'ellipse',
        from: pt,
        to: pt,
      });
      return;
    }

    // All 7 Studio Brush / Smudge / Liquify / Retouch / Eraser Engines!
    if (isDirectPaintTool(effectiveTool)) {
      if (activeLayer?.locked || !activeLayer?.visible) {
        notifyStudio('Layer hiện tại đang khóa hoặc bị ẩn.');
        return;
      }
      if ((effectiveTool === 'clone' || effectiveTool === 'heal') && !cloneSource) {
        notifyStudio('Giữ Alt + Nhấp chuột trên ảnh để chọn điểm lấy mẫu trước.');
        return;
      }
      if (e.pointerType !== 'touch') {
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        touchStrokeStartAtRef.current = performance.now();
      }
      if (effectiveTool !== 'eraser' && !transparentPaintMode) {
        recordRecentColor(fgColor);
      }

      const now = performance.now();
      strokeOriginRef.current = { x: pt.x, y: pt.y };
      const snappedStart =
        ruler.kind !== 'none'
          ? snapPointToRuler(pt, ruler, strokeOriginRef.current)
          : pt;
      const mappedPressure = computeStudioPressure(
        e.pressure,
        e.pointerType,
        120,
        e.pointerType === 'pen' ? (e.pressure > 0 ? e.pressure : 0.35) : 0.28,
        pressureCurve,
        {
          pressureEnabled: brushOverrides.pressureEnabled,
          simulateMousePressure,
          pressureSmoothing: Math.min(0.35, stabilizer * 0.4),
          isInitialContact: true,
        }
      );
      const startStrokePt: StudioStrokePoint = {
        ...pt,
        x: snappedStart.x,
        y: snappedStart.y,
        pressure: mappedPressure,
        speedPxPerSec: 120,
        isPen: e.pointerType === 'pen',
      };

      if (e.shiftKey) {
        pointerRef.current = {
          ...pointerRef.current,
          mode: 'line',
          pointerId: e.pointerId,
          startPoint: { ...pt, x: snappedStart.x, y: snappedStart.y },
          lastPoint: startStrokePt,
          mutated: false,
        };
        setDragPreview({ kind: 'line', from: { ...pt, x: snappedStart.x, y: snappedStart.y }, to: { ...pt, x: snappedStart.x, y: snappedStart.y } });
        return;
      }

      const dodgeBurnMode =
        effectiveTool === 'dodge' ? 'dodge' : effectiveTool === 'burn' ? 'burn' : undefined;
      const started = engineRef.current.beginStudioStroke(activePreset, brushOverrides, {
        dodgeBurn: dodgeBurnMode,
      });
      let drew = false;
      if (started) {
        drew = engineRef.current.continueStudioStroke(startStrokePt, startStrokePt, fgColor, bgColor, {
          canvasPaperId: paperId,
          symmetry: symmetryMode,
          cloneSource,
          dodgeBurn: dodgeBurnMode,
        });
        if (drew) compositeNow();
      }
      setIsDrawingStroke(true);
      pointerRef.current = {
        ...pointerRef.current,
        mode: 'draw',
        pointerId: e.pointerId,
        lastPoint: startStrokePt,
        lastTimeMs: now,
        lastPressure: mappedPressure,
        mutated: drew,
      };
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // Handle multi-touch simultaneous pinch-zoom + rotate + pan
    if (e.pointerType === 'touch' && activePointersRef.current.has(e.pointerId)) {
      const existing = activePointersRef.current.get(e.pointerId)!;
      existing.x = e.clientX;
      existing.y = e.clientY;
      if (Math.hypot(e.clientX - existing.startX, e.clientY - existing.startY) > 8) {
        clearLongPressTimer();
      }
      if (activePointersRef.current.size >= 2 && gestureRef.current?.prevPoints) {
        const [prevA, prevB] = gestureRef.current.prevPoints;
        const currA = activePointersRef.current.get(prevA.id);
        const currB = activePointersRef.current.get(prevB.id);
        if (currA && currB) {
          const moveDelta =
            Math.hypot(currA.x - prevA.x, currA.y - prevA.y) +
            Math.hypot(currB.x - prevB.x, currB.y - prevB.y);
          if (moveDelta > 8 || Math.hypot(currA.x - currA.startX, currA.y - currA.startY) > 10) {
            gestureRef.current.moved = true;
          }
          const rect = viewportRectRef.current ?? viewportRef.current?.getBoundingClientRect();
          const vpCenter = rect
            ? { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 }
            : { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
          const transformed = computeTwoFingerTransform(
            { x: prevA.x, y: prevA.y },
            { x: prevB.x, y: prevB.y },
            { x: currA.x, y: currA.y },
            { x: currB.x, y: currB.y },
            zoom,
            pan,
            rotationDeg,
            vpCenter
          );
          setZoom(transformed.zoom);
          setPan(transformed.pan);
          setRotationDeg(transformed.rotationDeg);
          gestureRef.current.prevPoints = [
            { id: prevA.id, x: currA.x, y: currA.y },
            { id: prevB.id, x: currB.x, y: currB.y },
          ];
        }
        return;
      }
    }

    const vp = viewportRef.current;
    const cursorEl = brushCursorRef.current;
    if (vp && cursorEl) {
      const rect = viewportRectRef.current ?? vp.getBoundingClientRect();
      viewportRectRef.current = rect;
      const isScrubBrush = pointerRef.current.mode === 'scrubBrush';
      const showCursor =
        isScrubBrush ||
        (isDirectPaintTool(effectiveTool) &&
          pointerRef.current.mode !== 'pan' &&
          pointerRef.current.mode !== 'scrubZoom' &&
          pointerRef.current.mode !== 'scrubRotate');
      if (showCursor) {
        const cx = isScrubBrush ? pointerRef.current.panStartClientX : e.clientX;
        const cy = isScrubBrush ? pointerRef.current.panStartClientY : e.clientY;
        cursorEl.style.opacity = '1';
        cursorEl.style.transform = `translate3d(${cx - rect.left}px, ${cy - rect.top}px, 0) translate(-50%, -50%)`;
      } else {
        cursorEl.style.opacity = '0';
      }
    }

    const st = pointerRef.current;
    const rawPt = clientToCanvasPoint(e);
    if (rawPt && liveViewersCountRef.current > 0) {
      const inside = rawPt.x >= 0 && rawPt.x <= canvasWidth && rawPt.y >= 0 && rawPt.y <= canvasHeight;
      emitProCursor(rawPt, inside, st.mode === 'draw' || st.mode === 'line' || st.mode === 'lassoFill');
    }

    if (st.mode === 'none' || st.pointerId !== e.pointerId) return;

    if (st.mode === 'pan') {
      setPan({
        x: st.panOriginX + (e.clientX - st.panStartClientX),
        y: st.panOriginY + (e.clientY - st.panStartClientY),
      });
      return;
    }

    if (st.mode === 'scrubBrush') {
      const dx = e.clientX - st.panStartClientX;
      if (Math.abs(dx) > 2) st.scrubMoved = true;
      // Exponential-feeling responsive brush scaling: fine control on small brushes, swift on large!
      const scaleStep = st.scrubOriginSize <= 20 ? 0.25 : 0.42;
      const nextSize = Math.max(
        PRO_STUDIO_MIN_SIZE,
        Math.min(PRO_STUDIO_MAX_SIZE, Math.round(st.scrubOriginSize + dx * scaleStep))
      );
      setBrushOverrides((prev) => (prev.size === nextSize ? prev : { ...prev, size: nextSize }));
      flashWheelSizeBadge(`${effectiveTool === 'eraser' ? 'Tẩy' : activePreset.nameVi}: ${nextSize}px`);
      return;
    }

    if (st.mode === 'scrubZoom') {
      const dx = e.clientX - st.panStartClientX;
      if (Math.abs(dx) > 4) st.scrubMoved = true;
      const factor = Math.pow(2, dx / 180);
      const next = computeProZoomAroundCursor(
        st.scrubOriginZoom,
        st.scrubOriginZoom * factor,
        { x: st.panOriginX, y: st.panOriginY },
        { x: st.scrubAnchorX, y: st.scrubAnchorY }
      );
      setZoom(next.zoom);
      setPan(next.pan);
      flashWheelSizeBadge(`Zoom: ${Math.round(next.zoom * 100)}%`);
      return;
    }

    if (st.mode === 'scrubRotate') {
      const rect = viewportRectRef.current ?? viewportRef.current?.getBoundingClientRect();
      const centerX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const centerY = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      if (Math.hypot(e.clientX - centerX, e.clientY - centerY) < 16) return;
      const currAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX);
      const deltaDeg = ((currAngle - st.scrubStartAngleRad) * 180) / Math.PI;
      if (Math.abs(deltaDeg) > 0.5) st.scrubMoved = true;
      const rawDeg = (((st.scrubOriginRotDeg + deltaDeg) % 360) + 360) % 360;
      const nearestCardinal = Math.round(rawDeg / 90) * 90;
      const snappedDeg =
        Math.abs(rawDeg - nearestCardinal) <= 2 ? nearestCardinal % 360 : Math.round(rawDeg);
      setRotationDeg(snappedDeg);
      flashWheelSizeBadge(`Xoay: ${snappedDeg}°`);
      return;
    }

    if (!rawPt || !engineRef.current || !displayCanvasRef.current) return;

    if (st.mode === 'eyedrop') {
      const sampled = engineRef.current.sampleCompositedColor(displayCanvasRef.current, rawPt.x, rawPt.y);
      if (sampled) applyFgHex(sampled);
      if (e.pointerType === 'touch') {
        setEyedropLoupe({
          clientX: e.clientX,
          clientY: e.clientY,
          hex: sampled || fgColorRef.current,
        });
      }
      return;
    }

    if (st.mode === 'transform' && st.startPoint) {
      const next = engineRef.current.updateLayerTransform({
        dx: st.transformOriginDx + (rawPt.x - st.startPoint.x),
        dy: st.transformOriginDy + (rawPt.y - st.startPoint.y),
      });
      if (next) setTransformState(next);
      scheduleCompositeRaf();
      return;
    }

    if (
      (st.mode === 'crop' ||
        st.mode === 'selectRect' ||
        st.mode === 'selectEllipse' ||
        st.mode === 'gradient' ||
        st.mode === 'line' ||
        st.mode === 'shape') &&
      st.startPoint
    ) {
      const previewKind =
        st.mode === 'shape'
          ? effectiveTool === 'shapeLine'
            ? 'line'
            : effectiveTool === 'shapeRect'
            ? 'rect'
            : 'ellipse'
          : st.mode;
      setDragPreview({ kind: previewKind, from: st.startPoint, to: rawPt });
      return;
    }

    if (st.mode === 'lassoFill' || st.mode === 'encloseFill' || st.mode === 'selectLasso') {
      const coalesced =
        typeof e.nativeEvent.getCoalescedEvents === 'function'
          ? e.nativeEvent.getCoalescedEvents()
          : [e.nativeEvent];
      const events = coalesced.length > 0 ? coalesced : [e.nativeEvent];
      const minStep = Math.max(0.75, Math.min(2.2, 1.5 / Math.max(0.25, zoom)));
      let added = false;

      for (const ev of events) {
        if ((ev.pointerType || e.pointerType) === 'pen' && ev.pressure === 0 && st.lassoPoints.length > 2) {
          continue;
        }
        const pt = clientToCanvasPoint(ev);
        if (!pt) continue;
        const clamped: ProPoint = {
          ...pt,
          x: Math.max(0, Math.min(canvasWidth, pt.x)),
          y: Math.max(0, Math.min(canvasHeight, pt.y)),
        };
        const prev = st.lassoPoints[st.lassoPoints.length - 1];
        if (!prev || Math.hypot(clamped.x - prev.x, clamped.y - prev.y) >= minStep) {
          st.lassoPoints.push(clamped);
          added = true;
        }
      }
      if (added) {
        setDragPreview({ kind: 'lasso', points: [...st.lassoPoints] });
      }
      return;
    }

    if (st.mode === 'draw' && st.lastPoint) {
      const coalesced =
        typeof e.nativeEvent.getCoalescedEvents === 'function'
          ? e.nativeEvent.getCoalescedEvents()
          : [e.nativeEvent];
      const events = coalesced.length > 0 ? coalesced : [e.nativeEvent];
      const batchNow = performance.now();
      const batchDtSec = Math.max(0.004, (batchNow - st.lastTimeMs) / 1000);
      const stepDtSec = batchDtSec / Math.max(1, events.length);
      let anyDrawn = false;

      for (const ev of events) {
        const pt = clientToCanvasPoint(ev);
        if (!pt) continue;
        const snappedRaw =
          ruler.kind !== 'none'
            ? snapPointToRuler(pt, ruler, strokeOriginRef.current)
            : pt;
        const dist = Math.hypot(snappedRaw.x - st.lastPoint.x, snappedRaw.y - st.lastPoint.y);
        const speed = dist / stepDtSec;
        let targetPos: { x: number; y: number };
        if (stabilizerMode === 'string' && stabilizer > 0.02) {
          const stringRadius = stabilizer * 42;
          const res = applyPullStringStabilizer(st.lastPoint, snappedRaw, stringRadius);
          if (!res.moved) continue;
          targetPos = res;
        } else {
          targetPos = smoothStrokePoint(st.lastPoint, snappedRaw, stabilizer);
        }
        const finalPos =
          ruler.kind !== 'none'
            ? snapPointToRuler(targetPos, ruler, strokeOriginRef.current)
            : targetPos;
        const mappedP = computeStudioPressure(
          ev.pressure,
          ev.pointerType || e.pointerType,
          speed,
          st.lastPressure,
          pressureCurve,
          {
            pressureEnabled: brushOverrides.pressureEnabled,
            simulateMousePressure,
            pressureSmoothing: Math.min(0.42, stabilizer * 0.45),
          }
        );
        const nextPt: StudioStrokePoint = {
          x: finalPos.x,
          y: finalPos.y,
          pressure: mappedP,
          tiltX: pt.tiltX,
          tiltY: pt.tiltY,
          twist: pt.twist,
          speedPxPerSec: speed,
          isPen: (ev.pointerType || e.pointerType) === 'pen',
        };
        const drew = engineRef.current.continueStudioStroke(st.lastPoint, nextPt, fgColor, bgColor, {
          canvasPaperId: paperId,
          symmetry: symmetryMode,
          cloneSource,
          dodgeBurn: effectiveTool === 'dodge' ? 'dodge' : effectiveTool === 'burn' ? 'burn' : undefined,
        });
        if (drew) anyDrawn = true;
        st.lastPoint = nextPt;
        st.lastPressure = mappedP;
      }
      st.lastTimeMs = batchNow;

      if (anyDrawn) {
        st.mutated = true;
        scheduleCompositeRaf();
        schedulePreviewBroadcast(true);
      }
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    setEyedropLoupe(null);
    setIsDrawingStroke(false);

    if (e.pointerType === 'touch') {
      activePointersRef.current.delete(e.pointerId);
      if (gestureRef.current && activePointersRef.current.size === 0) {
        const g = gestureRef.current;
        gestureRef.current = null;
        if (!g.moved && performance.now() - g.startAt < 320) {
          if (g.maxPointers === 2) {
            handleUndo();
            flashWheelSizeBadge('Hoàn tác (2 ngón)');
          } else if (g.maxPointers >= 3) {
            handleRedo();
            flashWheelSizeBadge('Làm lại (3 ngón)');
          }
        }
        return;
      }
      if (gestureRef.current) {
        return;
      }
    }

    const st = pointerRef.current;
    if (st.mode === 'none' || st.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const endPt = clientToCanvasPoint(e);
    const mode = st.mode;
    const startPoint = st.startPoint;
    const lassoPts = st.lassoPoints;
    const mutated = st.mutated;
    const scrubMoved = st.scrubMoved;
    const scrubOriginZoom = st.scrubOriginZoom;
    const scrubPanOrigin = { x: st.panOriginX, y: st.panOriginY };
    const scrubAnchor = { x: st.scrubAnchorX, y: st.scrubAnchorY };

    pointerRef.current = {
      ...pointerRef.current,
      mode: 'none',
      pointerId: null,
      startPoint: null,
      lassoPoints: [],
      scrubMoved: false,
      mutated: false,
    };
    setDragPreview(null);

    if (mode === 'scrubZoom' && !scrubMoved) {
      // Single click with Zoom tool (Z): zoom in (or Alt+Click zoom out) anchored on clicked point!
      const next = computeProZoomAroundCursor(
        scrubOriginZoom,
        e.altKey ? scrubOriginZoom / 1.25 : scrubOriginZoom * 1.25,
        scrubPanOrigin,
        scrubAnchor
      );
      setZoom(next.zoom);
      setPan(next.pan);
      flashWheelSizeBadge(`Zoom: ${Math.round(next.zoom * 100)}%`);
      return;
    }
    if (mode === 'scrubBrush' || mode === 'scrubZoom' || mode === 'scrubRotate') return;

    if (!engineRef.current) return;

    if (mode === 'draw' && mutated) {
      syncFromEngine(engineRef.current.endStudioStroke(), true);
    } else if (mode === 'line' && startPoint && endPt) {
      engineRef.current.beginStudioStroke(activePreset, brushOverrides);
      engineRef.current.continueStudioStroke(startPoint, endPt, fgColor, bgColor, {
        canvasPaperId: paperId,
        symmetry: symmetryMode,
        cloneSource,
      });
      syncFromEngine(engineRef.current.endStudioStroke(), true);
    } else if (mode === 'lassoFill' && lassoPts.length >= 3) {
      const cleaned = cleanLassoPolygon(lassoPts, canvasWidth, canvasHeight);
      if (cleaned.length >= 3) {
        const res = engineRef.current.fillPolygonActiveLayer(
          cleaned.map((p) => ({ x: p.x, y: p.y, pressure: 1 })),
          fgColor,
          fillOpacity,
          symmetryMode === 'vertical'
        );
        if (res.filled) syncFromEngine(res.summary, true);
      }
    } else if (mode === 'encloseFill' && lassoPts.length >= 3) {
      const cleaned = cleanLassoPolygon(lassoPts, canvasWidth, canvasHeight);
      if (cleaned.length >= 3) {
        const res = engineRef.current.encloseAndFillActiveLayer(
          cleaned.map((p) => ({ x: p.x, y: p.y, pressure: 1 })),
          fgColor,
          fillOpacity,
          fillTolerance
        );
        if (res.filled) {
          syncFromEngine(res.summary, true);
        } else {
          notifyStudio('Không tìm thấy vùng khép kín trong đường bao (hãy đặt lớp nét làm Reference hoặc vẽ kín).');
        }
      }
    } else if (mode === 'selectLasso' && lassoPts.length >= 3) {
      const cleaned = cleanLassoPolygon(lassoPts, canvasWidth, canvasHeight);
      if (cleaned.length >= 3) {
        let minX = canvasWidth, minY = canvasHeight, maxX = 0, maxY = 0;
        for (const p of cleaned) {
          minX = Math.min(minX, p.x);
          minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x);
          maxY = Math.max(maxY, p.y);
        }
        const nextSel: ProSelectionState = {
          kind: 'lasso',
          bounds: { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) },
          polygon: cleaned,
        };
        engineRef.current.setSelection(nextSel);
        setSelectionState(nextSel);
      }
    } else if ((mode === 'selectRect' || mode === 'selectEllipse') && startPoint && endPt) {
      const rx = Math.min(startPoint.x, endPt.x);
      const ry = Math.min(startPoint.y, endPt.y);
      const rw = Math.abs(endPt.x - startPoint.x);
      const rh = Math.abs(endPt.y - startPoint.y);
      if (rw >= 4 && rh >= 4) {
        const nextSel: ProSelectionState = {
          kind: mode === 'selectRect' ? 'rect' : 'ellipse',
          bounds: { x: rx, y: ry, w: rw, h: rh },
        };
        engineRef.current.setSelection(nextSel);
        setSelectionState(nextSel);
      } else {
        engineRef.current.clearSelection();
        setSelectionState(null);
      }
    } else if (mode === 'crop' && startPoint && endPt) {
      const rx = Math.max(0, Math.min(startPoint.x, endPt.x));
      const ry = Math.max(0, Math.min(startPoint.y, endPt.y));
      const rw = Math.min(canvasWidth - rx, Math.abs(endPt.x - startPoint.x));
      const rh = Math.min(canvasHeight - ry, Math.abs(endPt.y - startPoint.y));
      if (rw >= 64 && rh >= 64) {
        setCropRect({ x: Math.round(rx), y: Math.round(ry), w: Math.round(rw), h: Math.round(rh) });
      }
    } else if (mode === 'gradient' && startPoint && endPt) {
      syncFromEngine(
        engineRef.current.applyGradientActiveLayer(
          startPoint,
          endPt,
          fgColor,
          bgColor,
          fillOpacity,
          gradientStyle,
          gradientToTransparent
        ),
        true
      );
    } else if (mode === 'shape' && startPoint && endPt) {
      const kind =
        effectiveTool === 'shapeLine' ? 'line' : effectiveTool === 'shapeRect' ? 'rect' : 'ellipse';
      syncFromEngine(
        engineRef.current.drawGeometricShapeActiveLayer(
          kind,
          startPoint,
          endPt,
          fgColor,
          brushOverrides.size,
          brushOverrides.opacity,
          shapeFilled
        ),
        true
      );
    }
  };

  const handleViewportWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('[data-studio-ui="true"]')) return;
    e.preventDefault();

    // Shift+Wheel OR Alt+Wheel (any paint tool), OR plain wheel on Eraser -> smooth brush size!
    if (
      (e.shiftKey || e.altKey) && isDirectPaintTool(effectiveTool)
        ? true
        : effectiveTool === 'eraser' && !e.ctrlKey && !e.metaKey
    ) {
      const next = adjustSizeByWheel(brushOverrides.size, e.deltaY);
      setBrushOverrides((prev) => ({ ...prev, size: next }));
      flashWheelSizeBadge(`${effectiveTool === 'eraser' ? 'Tẩy' : activePreset.nameVi}: ${next}px`);
      return;
    }

    // Cursor-anchored smooth canvas zoom (zooms directly into the pixel under the cursor!)
    const vp = viewportRef.current;
    const rect = viewportRectRef.current ?? vp?.getBoundingClientRect() ?? null;
    const cursorOffset = rect
      ? {
          x: e.clientX - (rect.left + rect.width / 2),
          y: e.clientY - (rect.top + rect.height / 2),
        }
      : { x: 0, y: 0 };
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    const next = computeProZoomAroundCursor(zoom, zoom * factor, pan, cursorOffset);
    setZoom(next.zoom);
    setPan(next.pan);
    flashWheelSizeBadge(`Zoom: ${Math.round(next.zoom * 100)}%`);
  };

  // Visual paper overlay style (live 39 paper heightfield tile!)
  const paperOverlayDataUrl = useMemo(() => {
    const tile = getPaperOverlayTileCanvas(paperId);
    if (!tile) return null;
    try {
      return tile.toDataURL('image/png');
    } catch {
      return null;
    }
  }, [paperId]);

  if (!open) return null;

  const isMobileUi = studioUiMode === 'mobile';
  const isSketch = !isMobileUi && workspaceMode === 'sketch';
  const isPaint = !isMobileUi && workspaceMode === 'paint';
  const isPhoto = !isMobileUi && workspaceMode === 'photo';
  const panelBg = darkTheme
    ? 'bg-[#1e2128] border-slate-700/90 text-slate-100'
    : 'bg-[#F8FAFC] border-slate-300/90 text-slate-900';
  const pillSurface = darkTheme
    ? 'bg-[#1f242d]/92 border-slate-700/90 text-slate-100 shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
    : 'bg-white/92 border-slate-300/85 text-slate-800 shadow-[0_8px_26px_rgba(15,23,42,0.12)]';

  const cursorDiamPx = Math.max(4, Math.round(brushOverrides.size * zoom));

  // ---------- Reusable Centered Workspace Switcher Pill (Phác thảo | Lên màu | Ảnh | ⋮) ----------
  const renderWorkspaceSwitcher = () => (
    <div
      data-testid="studio-workspace-switcher"
      role="tablist"
      aria-label="Chuyển không gian làm việc"
      className={`relative flex items-center gap-0.5 p-1 rounded-xl border backdrop-blur-md ${pillSurface}`}
    >
      {(
        [
          { id: 'sketch', label: 'Phác thảo', sub: 'Sketch' },
          { id: 'paint', label: 'Lên màu', sub: 'Paint' },
          { id: 'photo', label: 'Ảnh', sub: 'Photo' },
        ] as const
      ).map((ws) => {
        const active = workspaceMode === ws.id;
        return (
          <button
            key={ws.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`studio-workspace-tab-${ws.id}`}
            onClick={() => {
              setWorkspaceMode(ws.id);
              setShowWorkspaceMenu(false);
            }}
            className={`h-7 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              active
                ? 'bg-[#2563EB] text-white shadow-sm'
                : darkTheme
                ? 'text-slate-300 hover:bg-slate-700/80'
                : 'text-slate-600 hover:bg-slate-200/75 hover:text-slate-900'
            }`}
          >
            {ws.label}
          </button>
        );
      })}
      <button
        type="button"
        data-testid="studio-workspace-more-btn"
        onClick={() => setShowWorkspaceMenu((v) => !v)}
        title="Tùy chọn không gian làm việc & giao diện"
        className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors ${
          darkTheme ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200/80 text-slate-600'
        }`}
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>

      {showWorkspaceMenu && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute top-10 right-0 z-50 w-56 rounded-xl border p-1.5 shadow-2xl space-y-0.5 text-xs ${
            darkTheme
              ? 'bg-[#1e2128] border-slate-700 text-slate-100'
              : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setDarkTheme((v) => !v);
              setShowWorkspaceMenu(false);
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between ${
              darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <span className="flex items-center gap-2">
              {darkTheme ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-indigo-500" />}
              Giao diện {darkTheme ? 'Sáng' : 'Tối'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (isPaint) {
                setColorDetachedInDock(true);
              }
              setOpenFloating((prev) => ({ ...prev, color: true }));
              bringFloatingToFront('color');
              setShowWorkspaceMenu(false);
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
              darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <Palette className="h-3.5 w-3.5 text-[#2563EB]" />
            Mở bảng màu di chuyển được
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenFloating((prev) => ({ ...prev, brushSettings: true }));
              bringFloatingToFront('brushSettings');
              setShowWorkspaceMenu(false);
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
              darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <Activity className="h-3.5 w-3.5 text-[#2563EB]" />
            Đường cong Lực nhấn & Nghiêng
          </button>
          <button
            type="button"
            onClick={() => {
              setFloatingPos(DEFAULT_FLOATING_POSITIONS);
              setSketchRailPos({ x: 14, y: 120 });
              setColorDetachedInDock(false);
              setShowWorkspaceMenu(false);
              notifyStudio('Đã đặt lại vị trí toàn bộ bảng nổi.');
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
              darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
            Đặt lại bố cục bảng nổi
          </button>
          <button
            type="button"
            onClick={() => {
              setZenMode((v) => !v);
              setShowWorkspaceMenu(false);
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
              darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <Maximize2 className="h-3.5 w-3.5 text-slate-400" />
            Chế độ tập trung Zen (Tab)
          </button>
          <button
            type="button"
            onClick={() => {
              setShowHelpModal(true);
              setShowWorkspaceMenu(false);
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
              darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
            Bảng phím tắt (?)
          </button>
        </div>
      )}
    </div>
  );

  // ---------- Reusable File Menu Dropdown (Separated Project vs Flat Export vs Publish) ----------
  const renderFileMenuDropdown = () =>
    showFileMenu && (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className={`absolute top-11 left-2 z-50 w-64 rounded-xl border p-1.5 shadow-2xl space-y-0.5 text-xs ${
          darkTheme
            ? 'bg-[#1e2128] border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        <div className="px-2 py-0.5 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
          Dự án (Giữ nguyên Layer & Bộ lọc)
        </div>
        <button
          type="button"
          onClick={() => {
            setShowNewFileModal(true);
            setShowFileMenu(false);
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
            darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <FilePlus2 className="h-3.5 w-3.5 text-[#2563EB]" />
          Tạo khung vẽ mới...
        </button>
        <button
          type="button"
          data-testid="studio-menu-save-draft-btn"
          onClick={() => {
            void handleSaveProjectNow();
            setShowFileMenu(false);
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 ${
            darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <span className="flex items-center gap-2">
            <Save className="h-3.5 w-3.5 text-emerald-600" />
            Lưu nháp ngay
          </span>
          <kbd className="font-mono-tech text-[9.5px] text-slate-400">Ctrl+S</kbd>
        </button>
        <button
          type="button"
          data-testid="studio-menu-export-project-btn"
          onClick={() => {
            void handleExportStudioProjectFile();
            setShowFileMenu(false);
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
            darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <Download className="h-3.5 w-3.5 text-[#2563EB]" />
          Lưu file dự án (.anvastudio.json)
        </button>
        <button
          type="button"
          data-testid="studio-menu-open-project-btn"
          onClick={() => {
            projectFileInputRef.current?.click();
            setShowFileMenu(false);
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
            darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <FolderOpen className="h-3.5 w-3.5 text-[#2563EB]" />
          Mở file dự án (.anvastudio.json)...
        </button>
        <button
          type="button"
          onClick={() => {
            fileInputRef.current?.click();
            setShowFileMenu(false);
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
            darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <ImagePlus className="h-3.5 w-3.5 text-[#2563EB]" />
          Nhập ảnh vào layer mới...
        </button>

        <div className={`my-1 border-t ${darkTheme ? 'border-slate-700' : 'border-slate-200'}`} />
        <div className="px-2 py-0.5 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
          Xuất ảnh phẳng (Gộp thành 1 lớp)
        </div>
        <button
          type="button"
          onClick={() => {
            handleExportImage('image/png');
            setShowFileMenu(false);
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
            darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <Download className="h-3.5 w-3.5" />
          Xuất PNG phẳng (chất lượng gốc)
        </button>
        <button
          type="button"
          onClick={() => {
            handleExportImage('image/jpeg');
            setShowFileMenu(false);
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
            darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <Download className="h-3.5 w-3.5" />
          Xuất JPG phẳng (ảnh nén)
        </button>
        <button
          type="button"
          onClick={() => {
            handleExportImage('image/webp');
            setShowFileMenu(false);
          }}
          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
            darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <Download className="h-3.5 w-3.5" />
          Xuất WebP phẳng
        </button>

        <div className={`my-1 border-t ${darkTheme ? 'border-slate-700' : 'border-slate-200'}`} />
        <button
          type="button"
          onClick={() => {
            setShowFileMenu(false);
            setShowPublishConfirmModal(true);
          }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 bg-[#2563EB]/10 text-[#2563EB] font-semibold hover:bg-[#2563EB]/20"
        >
          <Share2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {editingArtwork ? `Cập nhật trên ${roomId}` : `Đưa lên bảng ${roomId}...`}
          </span>
        </button>
        <button
          type="button"
          data-testid="pro-studio-switch-normal-btn"
          onClick={() => {
            setShowFileMenu(false);
            void handleExitStudio();
          }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-rose-500 hover:bg-rose-500/10 font-semibold"
        >
          <LogOut className="h-3.5 w-3.5" />
          Quay về bảng Bình thường
        </button>
      </div>
    );

  // ---------- Reusable Left Vertical Tool Icon Strip for Paint & Photo Workspaces ----------
  const paintTools: Array<{ id: ProToolId; label: string; icon: React.ReactNode }> = [
    { id: 'selectRect', label: 'Chọn chữ nhật (M)', icon: <Square className="h-4 w-4" /> },
    { id: 'selectLasso', label: 'Chọn tự do Lasso (M)', icon: <Lasso className="h-4 w-4" /> },
    { id: 'transform', label: 'Biến đổi Layer — Transform (V)', icon: <Move className="h-4 w-4" /> },
    { id: 'crop', label: 'Cắt khung — Crop (Shift+C)', icon: <Crop className="h-4 w-4" /> },
    { id: 'brush', label: 'Cọ vẽ (B)', icon: <Brush className="h-4 w-4" /> },
    { id: 'ink', label: 'Bút nét G-Pen (P)', icon: <PenTool className="h-4 w-4" /> },
    { id: 'smudge', label: 'Hòa màu / Trộn màu (J)', icon: <Blend className="h-4 w-4" /> },
    { id: 'liquify', label: 'Biến dạng Liquify', icon: <Waves className="h-4 w-4" /> },
    { id: 'eraser', label: 'Tẩy (E)', icon: <Eraser className="h-4 w-4" /> },
    { id: 'lassoFill', label: 'Tô vùng tự do — Lasso Fill (L)', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'encloseFill', label: 'Khoanh & Tô kín theo Layer tham chiếu', icon: <Wand2 className="h-4 w-4" /> },
    { id: 'fill', label: 'Thùng sơn (F)', icon: <PaintBucket className="h-4 w-4" /> },
    { id: 'gradient', label: 'Tô chuyển sắc — Gradient (G)', icon: <Contrast className="h-4 w-4" /> },
    { id: 'shapeLine', label: 'Đường thẳng', icon: <Minus className="h-4 w-4 -rotate-45" /> },
    { id: 'shapeEllipse', label: 'Hình tròn / Elip', icon: <Circle className="h-4 w-4" /> },
    { id: 'eyedropper', label: 'Hút màu (I / Giữ Alt)', icon: <Pipette className="h-4 w-4" /> },
    { id: 'hand', label: 'Kéo khung nhìn (H / Giữ Space)', icon: <Hand className="h-4 w-4" /> },
    { id: 'zoom', label: 'Phóng to / Thu nhỏ (Z)', icon: <ZoomIn className="h-4 w-4" /> },
  ];

  const photoTools: Array<{ id: ProToolId; label: string; icon: React.ReactNode }> = [
    { id: 'transform', label: 'Di chuyển / Biến đổi (V)', icon: <Move className="h-4 w-4" /> },
    { id: 'crop', label: 'Cắt ảnh — Crop (Shift+C)', icon: <Crop className="h-4 w-4" /> },
    { id: 'selectRect', label: 'Chọn khung chữ nhật (M)', icon: <Square className="h-4 w-4" /> },
    { id: 'selectEllipse', label: 'Chọn khung Elip (M)', icon: <Circle className="h-4 w-4" /> },
    { id: 'selectLasso', label: 'Chọn Lasso tự do (M)', icon: <Lasso className="h-4 w-4" /> },
    { id: 'spotHeal', label: 'Xóa khuyết điểm tự động (Spot Heal)', icon: <Bandage className="h-4 w-4" /> },
    { id: 'heal', label: 'Cọ vá ảnh — Healing (Alt+Click)', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'clone', label: 'Nhân bản vùng ảnh — Clone (Alt+Click)', icon: <Stamp className="h-4 w-4" /> },
    { id: 'dodge', label: 'Làm sáng cục bộ (Dodge)', icon: <SunMedium className="h-4 w-4" /> },
    { id: 'burn', label: 'Làm tối cục bộ (Burn)', icon: <Moon className="h-4 w-4" /> },
    { id: 'brush', label: 'Cọ tô ảnh (B)', icon: <Brush className="h-4 w-4" /> },
    { id: 'smudge', label: 'Làm mờ / Làm sắc cục bộ (J)', icon: <Droplets className="h-4 w-4" /> },
    { id: 'liquify', label: 'Chỉnh dáng Liquify', icon: <Waves className="h-4 w-4" /> },
    { id: 'eraser', label: 'Tẩy (E)', icon: <Eraser className="h-4 w-4" /> },
    { id: 'eyedropper', label: 'Hút màu (I / Giữ Alt)', icon: <Pipette className="h-4 w-4" /> },
    { id: 'hand', label: 'Kéo khung nhìn (H / Giữ Space)', icon: <Hand className="h-4 w-4" /> },
    { id: 'zoom', label: 'Phóng to / Thu nhỏ (Z)', icon: <ZoomIn className="h-4 w-4" /> },
  ];

  // Shared Brush Studio / Layers Props
  const layersPanelNode = (initialTab: 'layers' | 'filters' = 'layers') => (
    <StudioLayersPanel
      layers={summary.layers}
      activeLayerId={summary.activeLayerId}
      thumbnails={summary.thumbnails}
      layerFilters={summary.layerFilters}
      filterCategories={assetBundle?.filterCategories ?? []}
      filterCatalog={assetBundle?.filters ?? []}
      darkTheme={darkTheme}
      initialTab={initialTab}
      onSelectLayer={(id) => {
        if (engineRef.current) syncFromEngine(engineRef.current.setActiveLayerId(id), false);
      }}
      onAddLayer={handleAddLayer}
      onDuplicateLayer={handleDuplicateLayer}
      onDeleteLayer={handleDeleteLayer}
      onReorderLayer={(id, dir) => {
        if (engineRef.current) syncFromEngine(engineRef.current.reorderLayer(id, dir), true);
      }}
      onMergeDown={handleMergeDown}
      onClearLayer={() => {
        if (engineRef.current) syncFromEngine(engineRef.current.clearLayer(summary.activeLayerId), true);
      }}
      onUpdateLayerMeta={(id, patch, rec) => {
        if (engineRef.current) syncFromEngine(engineRef.current.updateLayerMeta(id, patch, rec), Boolean(rec));
      }}
      onImportImage={() => fileInputRef.current?.click()}
      onAddFilter={(layerId, flt) => {
        if (engineRef.current) syncFromEngine(engineRef.current.addLayerFilter(layerId, flt), true);
      }}
      onUpdateFilter={(layerId, uid, patch, rec) => {
        if (engineRef.current) syncFromEngine(engineRef.current.updateLayerFilter(layerId, uid, patch, rec), Boolean(rec));
      }}
      onRemoveFilter={(layerId, uid) => {
        if (engineRef.current) syncFromEngine(engineRef.current.removeLayerFilter(layerId, uid), true);
      }}
      onBakeFilters={(layerId) => {
        if (engineRef.current) {
          syncFromEngine(engineRef.current.bakeLayerFilters(layerId), true);
          notifyStudio('Đã áp dụng cố định bộ lọc vào layer.');
        }
      }}
    />
  );

  const colorPanelNode = (isFloating: boolean) => (
    <StudioColorPanel
      fgColor={fgColor}
      bgColor={bgColor}
      recentColors={recentColors}
      transparentMode={transparentPaintMode}
      darkTheme={darkTheme}
      isFloating={isFloating}
      onChangeFg={(hex) => {
        applyFgHex(hex);
        recordRecentColor(hex);
      }}
      onSwapColors={() => {
        const nextFg = bgColorRef.current;
        const nextBg = fgColorRef.current;
        setBgColor(nextBg);
        applyFgHex(nextFg);
      }}
      onToggleTransparentMode={() => setTransparentPaintMode((v) => !v)}
      onPickEyedropper={() => selectTool('eyedropper')}
      onUndockOrFloat={
        !isFloating
          ? () => {
              setColorDetachedInDock(true);
              setOpenFloating((prev) => ({ ...prev, color: true }));
              bringFloatingToFront('color');
            }
          : undefined
      }
    />
  );

  return (
    <div
      data-testid="pro-studio-workspace"
      data-workspace-mode={workspaceMode}
      data-overlay-mode="fullscreen"
      role="dialog"
      aria-modal="true"
      aria-label={isMobileUi ? 'Anva Mobile Studio' : 'Anva Studio'}
      className={`fixed inset-0 z-[9400] flex flex-col w-screen h-screen select-none overflow-hidden ${
        darkTheme
          ? 'bg-[#14171d] text-slate-100'
          : 'bg-[#D6DAE0] text-[#111827]'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleImportImageFile}
        className="hidden"
      />
      <input
        ref={projectFileInputRef}
        type="file"
        accept="application/json,.json,.anvastudio.json"
        onChange={handleImportStudioProjectFile}
        className="hidden"
      />

      <div
        data-testid="pro-studio-floating-box"
        className="relative flex-1 min-h-0 flex flex-col overflow-hidden"
      >
          {/* ================================================================
              TOP HEADER BAR FOR PAINT & PHOTO WORKSPACES
              (Sketch workspace uses floating minimalist pills directly over canvas!)
             ================================================================ */}
          {!isMobileUi && !zenMode && !isSketch && (
            <header
              className={`relative min-h-11 shrink-0 px-2.5 py-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b ${
                darkTheme
                  ? 'bg-[#1b1f27] border-slate-700/90'
                  : 'bg-[#F3F4F6] border-slate-300/80'
              }`}
            >
              {/* Left: Unified Brand Mode Switcher + File Menu + Quick Actions */}
              <div className="flex items-center gap-1 min-w-0 justify-self-start">
                <AnvaModeSwitcher
                  activeMode="studio"
                  darkTheme={darkTheme}
                  onSelectMode={(mode) => void handleSwitchStudioMode(mode)}
                />
                <button
                  type="button"
                  onClick={() => setShowFileMenu((v) => !v)}
                  title="Tệp & Dự án"
                  aria-label="Menu Tệp & Dự án"
                  className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-200/80'
                  }`}
                >
                  <Menu className="h-3.5 w-3.5 text-slate-500" />
                </button>
                {renderFileMenuDropdown()}

                <div className={`h-4 w-px shrink-0 ${darkTheme ? 'bg-slate-700' : 'bg-slate-300'}`} />

                <button
                  type="button"
                  disabled={!summary.canUndo}
                  onClick={handleUndo}
                  title={`Hoàn tác trong Anva Studio (Ctrl+Z)${summary.undoCount ? ` · Còn ${summary.undoCount} bước` : ' · Trống'}`}
                  aria-label="Hoàn tác trong Anva Studio"
                  className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 disabled:opacity-30 ${
                    darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-200/80'
                  }`}
                >
                  <Undo2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={!summary.canRedo}
                  onClick={handleRedo}
                  title={`Làm lại trong Anva Studio (Ctrl+Y)${summary.redoCount ? ` · Còn ${summary.redoCount} bước` : ' · Trống'}`}
                  aria-label="Làm lại trong Anva Studio"
                  className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 disabled:opacity-30 ${
                    darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-200/80'
                  }`}
                >
                  <Redo2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  data-testid="studio-save-status-badge"
                  onClick={() => void handleSaveProjectNow()}
                  title="Bấm để lưu nháp dự án có lớp ngay (Ctrl+S)"
                  className={`hidden md:inline-flex items-center gap-1 h-6 px-2 rounded-md border text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                    saveStatus === 'saved'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : saveStatus === 'saving'
                      ? 'bg-blue-50 border-blue-200 text-[#2563EB]'
                      : 'bg-amber-50 border-amber-300 text-amber-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      saveStatus === 'saved'
                        ? 'bg-emerald-500'
                        : saveStatus === 'saving'
                        ? 'bg-[#2563EB] animate-pulse'
                        : 'bg-amber-500'
                    }`}
                  />
                  {saveStatus === 'saved'
                    ? lastSavedAt
                      ? `Đã lưu ${lastSavedAt}`
                      : 'Đã lưu nháp'
                    : saveStatus === 'saving'
                    ? 'Đang lưu...'
                    : 'Chưa lưu'}
                </button>
                <span className="hidden xl:inline text-[11px] font-mono-tech text-slate-500 pl-1 truncate">
                  {canvasWidth} × {canvasHeight}
                </span>
              </div>

              {/* CENTER: WORKSPACE SWITCHER (Phác thảo | Lên màu | Ảnh | ⋮) */}
              <div className="justify-self-center z-30">
                {renderWorkspaceSwitcher()}
              </div>

              {/* Right: Switch Mobile + Save to Board + Theme + Exit */}
              <div className="flex items-center gap-1 shrink-0 justify-self-end">
                <button
                  type="button"
                  data-testid="pc-switch-to-mobile-btn"
                  onClick={() => setStudioUiMode('mobile')}
                  title="Chuyển sang Anva Mobile Studio (Điện thoại / iPad)"
                  className={`h-7 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 ${
                    darkTheme
                      ? 'border-slate-700 hover:bg-slate-800 text-slate-200'
                      : 'border-slate-200 hover:bg-slate-200/70 text-slate-700'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span className="hidden xl:inline">Mobile</span>
                </button>
                <button
                  type="button"
                  data-testid="studio-publish-board-btn"
                  onClick={() => setShowPublishConfirmModal(true)}
                  title={
                    editingArtwork
                      ? `Cập nhật tranh trên bảng ${roomId}`
                      : `Đưa tranh lên bảng ${roomId} (${isPrivateRoom ? 'Phòng riêng' : 'Công khai'})`
                  }
                  className="h-7 px-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1 shadow-xs whitespace-nowrap cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">
                    {editingArtwork ? 'Cập nhật bảng' : 'Đưa lên bảng'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDarkTheme((v) => !v)}
                  title="Đổi giao diện Sáng / Tối"
                  className={`h-7 w-7 rounded-lg flex items-center justify-center ${
                    darkTheme ? 'hover:bg-slate-800 text-amber-400' : 'hover:bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {darkTheme ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleExitStudio()}
                  title="Thoát Chế độ Chuyên Nghiệp và quay lại bảng trắng"
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/15"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>
          )}

          {/* ================================================================
              CONTEXTUAL OPERATION STRIP FOR PAINT & PHOTO WORKSPACES
             ================================================================ */}
          {!isMobileUi && !zenMode && !isSketch && (
            <div
              className={`h-9 shrink-0 px-2.5 border-b flex items-center justify-between gap-2 text-xs overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                darkTheme
                  ? 'bg-[#222630] border-slate-700/80 text-slate-200'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2 shrink-0">
                {isPaint && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowNewFileModal(true)}
                      title="Tệp mới"
                      className={`h-6 px-2 rounded flex items-center gap-1 text-[11px] font-medium ${
                        darkTheme ? 'hover:bg-slate-700' : 'hover:bg-slate-100'
                      }`}
                    >
                      <FilePlus2 className="h-3.5 w-3.5 text-[#2563EB]" />
                      Mới
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Nhập ảnh"
                      className={`h-6 px-2 rounded flex items-center gap-1 text-[11px] font-medium ${
                        darkTheme ? 'hover:bg-slate-700' : 'hover:bg-slate-100'
                      }`}
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-[#2563EB]" />
                      Nhập ảnh
                    </button>
                    <div className="h-4 w-px bg-slate-300/70" />
                    <label className="flex items-center gap-1 text-[11px]">
                      <SplitSquareHorizontal className="h-3.5 w-3.5 text-[#2563EB]" />
                      <select
                        value={symmetryMode}
                        onChange={(e) => setSymmetryMode(e.target.value as ProSymmetryMode)}
                        className={`h-6 px-1.5 rounded border text-[11px] font-medium ${
                          darkTheme ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <option value="none">Đối xứng: Tắt</option>
                        <option value="vertical">Đối xứng dọc</option>
                        <option value="horizontal">Đối xứng ngang</option>
                        <option value="quadrant">Tứ giác (4 góc)</option>
                        <option value="radial">Mandala (6 cánh)</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenFloating((p) => ({ ...p, brushSettings: true }));
                        bringFloatingToFront('brushSettings');
                      }}
                      className={`h-6 px-2 rounded border text-[11px] font-semibold flex items-center gap-1 ${
                        darkTheme
                          ? 'bg-slate-800 border-slate-700 text-sky-300'
                          : 'bg-blue-50 border-blue-200 text-[#2563EB]'
                      }`}
                    >
                      <Activity className="h-3 w-3" />
                      Lực nhấn
                    </button>
                    <button
                      type="button"
                      data-testid="pc-force-fade-btn"
                      onClick={() =>
                        setBrushOverrides((prev) => ({
                          ...prev,
                          taperMode: prev.taperMode === 'Off' ? 'Auto' : 'Off',
                        }))
                      }
                      title="Force Fade: Vút nhọn đầu & cuối nét"
                      className={`h-6 px-2 rounded border text-[11px] font-semibold flex items-center gap-1 ${
                        brushOverrides.taperMode !== 'Off'
                          ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                          : darkTheme
                          ? 'bg-slate-800 border-slate-700 text-slate-300'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      Vút nét
                    </button>
                    <select
                      data-testid="pc-stabilizer-mode-select"
                      value={stabilizerMode}
                      onChange={(e) => setStabilizerMode(e.target.value as StabilizerMode)}
                      title="Chế độ ổn định nét"
                      className={`h-6 px-1.5 rounded border text-[11px] font-medium ${
                        darkTheme ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <option value="smooth">Ổn định: Mượt</option>
                      <option value="string">Ổn định: Dây kéo</option>
                    </select>
                    <div className="flex items-center gap-1">
                      <Ruler className="h-3.5 w-3.5 text-[#2563EB]" />
                      <select
                        data-testid="pc-ruler-kind-select"
                        value={ruler.kind}
                        onChange={(e) => {
                          const k = e.target.value as ProRulerKind;
                          setRuler((prev) =>
                            k === 'none'
                              ? { ...prev, kind: 'none' }
                              : createDefaultRuler(k, canvasWidth, canvasHeight)
                          );
                        }}
                        title="Thước nam châm"
                        className={`h-6 px-1.5 rounded border text-[11px] font-medium ${
                          darkTheme ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <option value="none">Thước: Tắt</option>
                        <option value="straight">Thước thẳng</option>
                        <option value="circle">Thước tròn / Elip</option>
                        <option value="radial">Tia tụ điểm</option>
                      </select>
                      {ruler.kind !== 'none' && (
                        <button
                          type="button"
                          onClick={() => setRuler((prev) => ({ ...prev, locked: !prev.locked }))}
                          title={ruler.locked ? 'Mở khóa thước' : 'Khóa thước'}
                          className="h-6 w-6 rounded border border-slate-300 flex items-center justify-center"
                        >
                          {ruler.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  </>
                )}

                {isPhoto && (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-6 px-2 rounded bg-[#2563EB] text-white text-[11px] font-semibold flex items-center gap-1"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      Mở ảnh
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFloatingPanel('color')}
                      className={`h-6 px-2 rounded border text-[11px] font-semibold flex items-center gap-1 ${
                        darkTheme ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-slate-400"
                        style={{ backgroundColor: fgColor }}
                      />
                      Bảng màu nổi
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFloatingPanel('brushes')}
                      className={`h-6 px-2 rounded border text-[11px] font-semibold flex items-center gap-1 ${
                        darkTheme ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <Brush className="h-3 w-3 text-[#2563EB]" />
                      Cọ ({activePreset.nameVi})
                    </button>
                    {(effectiveTool === 'dodge' || effectiveTool === 'burn') && (
                      <select
                        value={brushOverrides.retouchRange ?? 'midtones'}
                        onChange={(e) =>
                          setBrushOverrides((prev) => ({
                            ...prev,
                            retouchRange: e.target.value as 'shadows' | 'midtones' | 'highlights',
                          }))
                        }
                        className={`h-6 px-1.5 rounded border text-[11px] ${
                          darkTheme ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <option value="shadows">Vùng tối (Shadows)</option>
                        <option value="midtones">Trung tính (Midtones)</option>
                        <option value="highlights">Vùng sáng (Highlights)</option>
                      </select>
                    )}
                    {/* Quick 1-click Photo Filters */}
                    <div className="flex items-center gap-1">
                      {[
                        { id: 'curves', label: 'Đường cong' },
                        { id: 'exposure', label: 'Phơi sáng' },
                        { id: 'hue_saturation', label: 'Màu/Bão hòa' },
                        { id: 'dehaze', label: 'Khử sương mù' },
                        { id: 'vignette', label: 'Tối góc' },
                      ].map((qf) => (
                        <button
                          key={qf.id}
                          type="button"
                          onClick={() => {
                            if (!engineRef.current || !summary.activeLayerId) return;
                            const def = assetBundle?.filters.find((f) => f.id === qf.id);
                            const params: Record<string, number | boolean> = {};
                            for (const p of def?.params ?? []) params[p.key] = p.defaultValue;
                            syncFromEngine(
                              engineRef.current.addLayerFilter(summary.activeLayerId, {
                                uid: `fx_${Date.now().toString(36)}`,
                                filterId: qf.id,
                                nameVi: def?.nameVi ?? qf.label,
                                enabled: true,
                                opacity: 1,
                                params,
                                curves:
                                  qf.id === 'curves'
                                    ? {
                                        rgb: [
                                          { x: 0, y: 0 },
                                          { x: 0.35, y: 0.32 },
                                          { x: 0.7, y: 0.76 },
                                          { x: 1, y: 1 },
                                        ],
                                      }
                                    : undefined,
                              }),
                              true
                            );
                            notifyStudio(`Đã thêm bộ lọc ${qf.label}.`);
                          }}
                          className={`h-6 px-2 rounded text-[10.5px] font-semibold border transition-colors ${
                            darkTheme
                              ? 'bg-slate-800 border-slate-700 hover:border-[#3B82F6]'
                              : 'bg-slate-50 border-slate-200 hover:border-[#2563EB]'
                          }`}
                        >
                          + {qf.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {/* Contextual Selection / Transform / Crop / Fill / Gradient Bars */}
                {selectionState && (
                  <div className="flex items-center gap-1 pl-2 border-l border-slate-300">
                    <span className="text-[10.5px] font-bold text-[#2563EB]">Vùng chọn:</span>
                    <button
                      type="button"
                      onClick={() => {
                        engineRef.current?.invertSelection();
                        setSelectionState(engineRef.current?.getSelection() ?? null);
                      }}
                      className="h-6 px-1.5 rounded bg-slate-200/70 hover:bg-slate-200 text-slate-800 text-[10.5px] font-semibold"
                    >
                      Đảo ngược
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (engineRef.current) syncFromEngine(engineRef.current.fillSelectedRegion(fgColor, fillOpacity), true);
                      }}
                      className="h-6 px-1.5 rounded bg-[#2563EB] text-white text-[10.5px] font-semibold"
                    >
                      Tô màu
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (engineRef.current) syncFromEngine(engineRef.current.clearSelectedRegion(), true);
                      }}
                      className="h-6 px-1.5 rounded bg-rose-500/15 text-rose-600 text-[10.5px] font-semibold"
                    >
                      Xóa vùng
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        engineRef.current?.clearSelection();
                        setSelectionState(null);
                      }}
                      className="h-6 px-1.5 rounded border border-slate-300 text-[10.5px]"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                )}

                {effectiveTool === 'fill' && (
                  <div className="flex items-center gap-1.5 pl-2 border-l border-slate-300 text-[11px]">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fillUseReference}
                        onChange={(e) => setFillUseReference(e.target.checked)}
                      />
                      Layer tham chiếu
                    </label>
                    <label className="flex items-center gap-1">
                      Mở rộng
                      <select
                        value={fillExpandPx}
                        onChange={(e) => setFillExpandPx(Number(e.target.value))}
                        className="h-6 px-1 rounded border border-slate-300 bg-white text-slate-800 font-mono-tech text-[10px]"
                      >
                        {[0, 1, 2, 3, 4].map((v) => (
                          <option key={v} value={v}>
                            {v}px
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-1">
                      Bịt khe
                      <select
                        value={fillGapClosePx}
                        onChange={(e) => setFillGapClosePx(Number(e.target.value))}
                        className="h-6 px-1 rounded border border-slate-300 bg-white text-slate-800 font-mono-tech text-[10px]"
                      >
                        {[0, 1, 2, 3, 4].map((v) => (
                          <option key={v} value={v}>
                            {v}px
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {effectiveTool === 'gradient' && (
                  <div className="flex items-center gap-1.5 pl-2 border-l border-slate-300 text-[11px]">
                    <select
                      value={gradientStyle}
                      onChange={(e) => setGradientStyle(e.target.value as 'linear' | 'radial')}
                      className="h-6 px-1.5 rounded border border-slate-300 bg-white text-slate-800"
                    >
                      <option value="linear">Tuyến tính</option>
                      <option value="radial">Tỏa tròn</option>
                    </select>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={gradientToTransparent}
                        onChange={(e) => setGradientToTransparent(e.target.checked)}
                      />
                      Tới trong suốt
                    </label>
                  </div>
                )}

                {(effectiveTool === 'shapeRect' || effectiveTool === 'shapeEllipse') && (
                  <label className="flex items-center gap-1 pl-2 border-l border-slate-300 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shapeFilled}
                      onChange={(e) => setShapeFilled(e.target.checked)}
                    />
                    Tô đặc hình khối
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono-tech text-slate-500">
                <span className="font-sans font-semibold text-slate-700 dark:text-slate-200">
                  {isDirectPaintTool(effectiveTool)
                    ? `${activePreset.nameVi}${transparentPaintMode ? ' (Tẩy)' : ''}`
                    : TOOL_DISPLAY_LABELS[effectiveTool]?.label ?? effectiveTool}
                </span>
                <span>·</span>
                <span>{Math.round(brushOverrides.size)}px</span>
                <span>·</span>
                <span>{Math.round(brushOverrides.opacity * 100)}%</span>
                {activeLayer && (
                  <>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => toggleFloatingPanel('layers')}
                      className={`font-sans font-semibold cursor-pointer ${
                        !activeLayer.visible || activeLayer.locked ? 'text-amber-600' : 'text-[#2563EB]'
                      }`}
                    >
                      Lớp: {activeLayer.name}
                      {!activeLayer.visible ? ' (Ẩn)' : activeLayer.locked ? ' (Khóa)' : ''}
                    </button>
                  </>
                )}
                <span>·</span>
                <span>{Math.round(zoom * 100)}%</span>
              </div>
            </div>
          )}

          {/* ================================================================
              MAIN WORKSPACE BODY (Left Tool Strip + Left Dock + Center Canvas + Right Dock)
             ================================================================ */}
          <div className="relative flex-1 min-h-0 flex overflow-hidden">
            {/* LEFT NARROW TOOL ICON STRIP (Paint & Photo Workspaces) */}
            {!isMobileUi && !zenMode && !isSketch && (
              <aside
                className={`w-11 shrink-0 py-1.5 px-1 border-r flex flex-col items-center gap-1 overflow-y-auto ${panelBg}`}
              >
                {(isPhoto ? photoTools : paintTools).map((t) => {
                  const active = activeTool === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectTool(t.id)}
                      title={t.label}
                      className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-all ${
                        active
                          ? 'bg-[#2563EB] text-white shadow-sm'
                          : darkTheme
                          ? 'text-slate-300 hover:bg-slate-700/80'
                          : 'text-slate-600 hover:bg-slate-200/80'
                      }`}
                    >
                      {t.icon}
                    </button>
                  );
                })}
              </aside>
            )}

            {/* LEFT DOCK COLUMN FOR PAINT WORKSPACE (Tool Set + Brush Settings + Movable Color Wheel!) */}
            {!isMobileUi && !zenMode && isPaint && (
              <aside
                className={`w-[264px] shrink-0 border-r flex flex-col overflow-hidden ${panelBg}`}
              >
                {/* 1. Tool Set / Brush Library (167 brushes with previews!) */}
                <div className="flex-[1.15] min-h-0 border-b border-slate-300/70 overflow-hidden">
                  <BrushLibraryPanel
                    groups={assetBundle?.brushGroups ?? []}
                    brushes={assetBundle?.brushes ?? [FALLBACK_GPEN]}
                    activeBrushId={activeBrushId}
                    darkTheme={darkTheme}
                    onSelectBrush={handleSelectStudioBrush}
                  />
                </div>

                {/* 2. Tool / Brush Settings + Pressure & Tilt */}
                <div className="flex-1 min-h-0 border-b border-slate-300/70 overflow-y-auto">
                  <BrushSettingsPanel
                    preset={activePreset}
                    overrides={brushOverrides}
                    stabilizer={stabilizer}
                    pressurePoints={pressurePoints}
                    simulateMousePressure={simulateMousePressure}
                    darkTheme={darkTheme}
                    onChangeOverrides={(patch) => setBrushOverrides((prev) => ({ ...prev, ...patch }))}
                    onChangeStabilizer={setStabilizer}
                    onChangePressurePoints={setPressurePoints}
                    onToggleSimulateMousePressure={setSimulateMousePressure}
                    onResetBrushDefaults={() => setBrushOverrides((prev) => overridesFromPreset(activePreset, prev))}
                  />
                </div>

                {/* 3. OKLCH Color Wheel (can be popped out & dragged freely anywhere!) */}
                {!colorDetachedInDock ? (
                  <div className="shrink-0 max-h-[305px] overflow-y-auto">
                    {colorPanelNode(false)}
                  </div>
                ) : (
                  <div className="p-2 flex items-center justify-between text-[11px] bg-[#2563EB]/10">
                    <span className="font-semibold text-[#2563EB]">Bảng màu đang nổi tự do</span>
                    <button
                      type="button"
                      onClick={() => {
                        setColorDetachedInDock(false);
                        setOpenFloating((p) => ({ ...p, color: false }));
                      }}
                      className="px-2 py-0.5 rounded bg-[#2563EB] text-white text-[10px] font-semibold"
                    >
                      Gắn lại
                    </button>
                  </div>
                )}
              </aside>
            )}

            {/* ================================================================
                CENTER INTERACTIVE CANVAS VIEWPORT (Shared across Sketch, Paint, Photo!)
               ================================================================ */}
            <div
              ref={viewportRef}
              tabIndex={-1}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={handleViewportPointerDown}
              onPointerMove={handleViewportPointerMove}
              onPointerUp={handleViewportPointerUp}
              onPointerCancel={handleViewportPointerUp}
              onPointerLeave={() => {
                if (brushCursorRef.current) brushCursorRef.current.style.opacity = '0';
                emitProCursor(null, false, false, false);
              }}
              onWheel={handleViewportWheel}
              className={`relative flex-1 min-w-0 min-h-0 overflow-hidden touch-none ${
                isSketch
                  ? darkTheme
                    ? 'bg-[#17191f]'
                    : 'bg-[#E5E7EB]'
                  : darkTheme
                  ? 'bg-[#12151b]'
                  : 'bg-[#BFC4CC]'
              } ${
                effectiveTool === 'hand'
                  ? 'cursor-grab active:cursor-grabbing'
                  : effectiveTool === 'eyedropper'
                  ? 'cursor-crosshair'
                  : isDirectPaintTool(effectiveTool)
                  ? 'cursor-none'
                  : 'cursor-crosshair'
              }`}
            >
              {/* Asset Loading Indicator Pill (auto-dismisses once 167 brushes & textures finish!) */}
              {assetProgress && (
                <div
                  data-testid="studio-asset-loader-pill"
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute top-14 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full border backdrop-blur-md flex items-center gap-2 text-[11px] font-semibold ${pillSurface}`}
                >
                  <span className="h-2 w-2 rounded-full bg-[#2563EB] animate-ping" />
                  <span>{assetProgress.label}</span>
                  <span className="font-mono-tech text-[#2563EB]">{assetProgress.pct}%</span>
                </div>
              )}

              {/* ============================================================
                  SKETCH WORKSPACE FLOATING PILLS (EXACTLY LIKE USER SCREENSHOT!)
                 ============================================================ */}
              {!zenMode && isSketch && (
                <>
                  {/* Top 3-Zone Floating Header Row (Never overlaps even on narrow tablets!) */}
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerMove={(e) => e.stopPropagation()}
                    onPointerUp={(e) => e.stopPropagation()}
                    onWheel={(e) => e.stopPropagation()}
                    className="pointer-events-none absolute top-3 inset-x-3 z-30 grid grid-cols-[1fr_auto_1fr] items-start gap-2"
                  >
                    {/* Top-Left Floating Pill: Unified Mode Switcher + Menu + fx + Selection + Transform */}
                    <div
                      className={`pointer-events-auto justify-self-start relative flex items-center gap-0.5 px-1.5 py-1 rounded-xl border backdrop-blur-md ${pillSurface}`}
                    >
                      <AnvaModeSwitcher
                        activeMode="studio"
                        darkTheme={darkTheme}
                        onSelectMode={(mode) => void handleSwitchStudioMode(mode)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowFileMenu((v) => !v)}
                        title="Menu Tệp & Dự án"
                        aria-label="Menu Tệp & Dự án"
                        className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 cursor-pointer ${
                          darkTheme ? 'hover:bg-slate-700' : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Menu className="h-3.5 w-3.5" />
                      </button>
                      {renderFileMenuDropdown()}
                      <button
                        type="button"
                        onClick={() => toggleFloatingPanel('filters')}
                        title="Hiệu ứng & Bộ lọc (fx)"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center font-serif italic font-bold text-sm ${
                          openFloating.filters
                            ? 'bg-[#2563EB] text-white'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        fx
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTool(activeTool === 'selectLasso' ? 'selectRect' : 'selectLasso')}
                        title="Vùng chọn (Lasso / Khung)"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          activeTool === 'selectLasso' || activeTool === 'selectRect'
                            ? 'bg-[#2563EB] text-white'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Lasso className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTool(activeTool === 'transform' ? 'brush' : 'transform')}
                        title="Biến đổi Layer (Transform)"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          activeTool === 'transform'
                            ? 'bg-[#2563EB] text-white'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Move className="h-4 w-4" />
                      </button>
                    </div>

                    {/* TOP-CENTER FLOATING PILL: WORKSPACE SWITCHER (Phác thảo | Lên màu | Ảnh | ⋮) */}
                    <div className="pointer-events-auto justify-self-center">
                      {renderWorkspaceSwitcher()}
                    </div>

                    {/* Top-Right Floating Pill: Brush, Smudge, Eraser, Layers, Color Swatch, Zen, Save, Exit */}
                    <div
                      className={`pointer-events-auto justify-self-end flex items-center gap-0.5 p-1 rounded-xl border backdrop-blur-md ${pillSurface}`}
                    >
                      <button
                        type="button"
                        data-testid="sketch-brush-btn"
                        onClick={() => {
                          if (isDirectPaintTool(activeTool) && activeTool !== 'smudge' && activeTool !== 'eraser') {
                            toggleFloatingPanel('brushes');
                          } else {
                            selectTool('brush');
                          }
                        }}
                        title={`Cọ vẽ (${activePreset.nameVi}) — nhấn lần nữa để mở kho 167 cọ`}
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          isDirectPaintTool(activeTool) && activeTool !== 'smudge' && activeTool !== 'eraser'
                            ? 'bg-[#2563EB] text-white shadow-xs'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Brush className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeTool === 'smudge') toggleFloatingPanel('brushes');
                          else selectTool('smudge');
                        }}
                        title="Hòa màu / Trộn màu (J)"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          activeTool === 'smudge'
                            ? 'bg-[#2563EB] text-white shadow-xs'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Blend className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeTool === 'eraser') toggleFloatingPanel('brushes');
                          else selectTool('eraser');
                        }}
                        title="Tẩy (E)"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          activeTool === 'eraser'
                            ? 'bg-[#2563EB] text-white shadow-xs'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Eraser className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        data-testid="sketch-layers-btn"
                        onClick={() => toggleFloatingPanel('layers')}
                        title="Quản lý Layers"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          openFloating.layers
                            ? 'bg-[#2563EB] text-white'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Layers className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        data-testid="sketch-color-btn"
                        onClick={() => toggleFloatingPanel('color')}
                        title="Bảng màu OKLCH (có thể kéo di chuyển tự do)"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          openFloating.color
                            ? 'ring-2 ring-[#2563EB]'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <span
                          className="h-5 w-5 rounded-full border-2 border-white shadow-sm ring-1 ring-slate-400"
                          style={{ backgroundColor: fgColor }}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFloatingPanel('brushSettings')}
                        title="Cài đặt cọ & Đường cong lực nhấn"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          openFloating.brushSettings
                            ? 'bg-[#2563EB] text-white'
                            : darkTheme
                            ? 'hover:bg-slate-700'
                            : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Sliders className="h-4 w-4" />
                      </button>
                      <div className="h-5 w-px bg-slate-300/70 mx-0.5 hidden sm:block" />
                      <button
                        type="button"
                        data-testid="sketch-save-draft-btn"
                        onClick={() => void handleSaveProjectNow()}
                        title={
                          saveStatus === 'saved'
                            ? `Dự án đã lưu nháp${lastSavedAt ? ` (${lastSavedAt})` : ''} — bấm Ctrl+S để lưu lại`
                            : 'Chưa lưu — bấm để lưu nháp dự án có lớp (Ctrl+S)'
                        }
                        className={`h-8 px-2 rounded-lg text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                          saveStatus === 'saved'
                            ? 'text-emerald-700 hover:bg-emerald-500/10'
                            : 'text-amber-700 hover:bg-amber-500/10'
                        }`}
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span className="hidden xl:inline">
                          {saveStatus === 'saved' ? 'Đã lưu' : 'Lưu nháp'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid="sketch-publish-board-btn"
                        onClick={() => setShowPublishConfirmModal(true)}
                        title={
                          editingArtwork
                            ? `Cập nhật tranh trên bảng ${roomId}`
                            : `Đưa tranh lên bảng ${roomId} (${isPrivateRoom ? 'Phòng riêng' : 'Công khai'})`
                        }
                        className="h-8 px-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span className="hidden lg:inline">
                          {editingArtwork ? 'Cập nhật bảng' : 'Đưa lên bảng'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudioUiMode('mobile')}
                        title="Chuyển sang Anva Mobile Studio (Điện thoại / iPad)"
                        className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                          darkTheme ? 'hover:bg-slate-700' : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Smartphone className="h-4 w-4 text-[#2563EB]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setZenMode(true)}
                        title="Chế độ Zen (Tab)"
                        className={`hidden sm:flex h-8 w-8 rounded-lg items-center justify-center ${
                          darkTheme ? 'hover:bg-slate-700' : 'hover:bg-slate-200/80'
                        }`}
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExitStudio()}
                        title="Thoát Anva Studio"
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/15"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* LEFT FLOATING DRAGGABLE VERTICAL BAR (Size slider + Quick Eyedropper + Opacity slider + Undo + Redo + 6-dot handle!) */}
                  <div
                    data-testid="sketch-left-rail"
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerMove={(e) => e.stopPropagation()}
                    onPointerUp={(e) => e.stopPropagation()}
                    onWheel={(e) => e.stopPropagation()}
                    style={{ left: `${sketchRailPos.x}px`, top: `${sketchRailPos.y}px` }}
                    className={`absolute z-30 w-11 py-2.5 px-1.5 rounded-2xl border backdrop-blur-md flex flex-col items-center gap-2.5 cursor-default ${pillSurface}`}
                  >
                    {/* Vertical Brush Size Slider */}
                    <div className="flex flex-col items-center gap-1" title={`Cỡ cọ: ${Math.round(brushOverrides.size)}px`}>
                      <span className="font-mono-tech text-[9px] font-bold text-[#2563EB] tabular-nums">
                        {Math.round(brushOverrides.size)}
                      </span>
                      <div className="relative h-28 w-5 flex items-center justify-center">
                        <div className="absolute inset-y-0 w-2 rounded-full bg-gradient-to-b from-slate-400/70 to-slate-300/40 pointer-events-none" />
                        <input
                          type="range"
                          aria-label="Cỡ cọ"
                          min={1}
                          max={200}
                          value={Math.round(brushOverrides.size)}
                          onChange={(e) =>
                            setBrushOverrides((prev) => ({ ...prev, size: Number(e.target.value) }))
                          }
                          style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                          className="h-28 w-5 accent-[#2563EB] cursor-pointer relative z-10"
                        />
                      </div>
                    </div>

                    {/* Quick Square Eyedropper Button (matching uploaded screenshot!) */}
                    <button
                      type="button"
                      onClick={() => selectTool(activeTool === 'eyedropper' ? 'brush' : 'eyedropper')}
                      title="Hút màu nhanh (I)"
                      className={`h-7 w-7 rounded-lg border flex items-center justify-center transition-colors ${
                        activeTool === 'eyedropper'
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : darkTheme
                          ? 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
                          : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Pipette className="h-3.5 w-3.5" />
                    </button>

                    {/* Vertical Opacity Slider */}
                    <div
                      className="flex flex-col items-center gap-1"
                      title={`Độ mờ nét: ${Math.round(brushOverrides.opacity * 100)}%`}
                    >
                      <div className="relative h-28 w-5 flex items-center justify-center">
                        <div
                          style={{
                            backgroundImage:
                              'linear-gradient(45deg,#94a3b8 25%,transparent 25%,transparent 75%,#94a3b8 75%),linear-gradient(45deg,#94a3b8 25%,transparent 25%,transparent 75%,#94a3b8 75%)',
                            backgroundSize: '6px 6px',
                            backgroundPosition: '0 0, 3px 3px',
                          }}
                          className="absolute inset-y-0 w-2 rounded-full opacity-55 pointer-events-none"
                        />
                        <input
                          type="range"
                          aria-label="Độ mờ cọ"
                          min={2}
                          max={100}
                          value={Math.round(brushOverrides.opacity * 100)}
                          onChange={(e) =>
                            setBrushOverrides((prev) => ({
                              ...prev,
                              opacity: Number(e.target.value) / 100,
                            }))
                          }
                          style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                          className="h-28 w-5 accent-[#2563EB] cursor-pointer relative z-10"
                        />
                      </div>
                      <span className="font-mono-tech text-[9px] font-semibold text-slate-500 tabular-nums">
                        {Math.round(brushOverrides.opacity * 100)}%
                      </span>
                    </div>

                    {/* Undo / Redo */}
                    <button
                      type="button"
                      disabled={!summary.canUndo}
                      onClick={handleUndo}
                      title={`Hoàn tác trong Anva Studio (Ctrl+Z)${summary.undoCount ? ` · Còn ${summary.undoCount} bước` : ' · Trống'}`}
                      aria-label="Hoàn tác trong Anva Studio"
                      className="h-7 w-7 rounded-lg flex items-center justify-center hover:bg-slate-200/70 disabled:opacity-30"
                    >
                      <Undo2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={!summary.canRedo}
                      onClick={handleRedo}
                      title={`Làm lại trong Anva Studio (Ctrl+Y)${summary.redoCount ? ` · Còn ${summary.redoCount} bước` : ' · Trống'}`}
                      aria-label="Làm lại trong Anva Studio"
                      className="h-7 w-7 rounded-lg flex items-center justify-center hover:bg-slate-200/70 disabled:opacity-30"
                    >
                      <Redo2 className="h-4 w-4" />
                    </button>

                    {/* 6-Dot Drag Handle to reposition this rail anywhere! */}
                    <div
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        sketchRailDragRef.current = {
                          pointerId: e.pointerId,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: sketchRailPos.x,
                          origY: sketchRailPos.y,
                        };
                      }}
                      onPointerMove={(e) => {
                        const d = sketchRailDragRef.current;
                        if (!d || d.pointerId !== e.pointerId) return;
                        setSketchRailPos({
                          x: Math.max(8, Math.min(window.innerWidth - 64, d.origX + (e.clientX - d.startX))),
                          y: Math.max(54, Math.min(window.innerHeight - 240, d.origY + (e.clientY - d.startY))),
                        });
                      }}
                      onPointerUp={() => {
                        sketchRailDragRef.current = null;
                      }}
                      title="Kéo để di chuyển thanh cỡ bút & độ mờ"
                      className="w-full py-1 flex items-center justify-center cursor-grab active:cursor-grabbing text-slate-400 hover:text-[#2563EB]"
                    >
                      <GripVertical className="h-4 w-4 rotate-90" />
                    </div>
                  </div>
                </>
              )}

              {/* Compact Bottom-Right Zoom Controls, Active Brush Pill & Shortcut Help Button */}
              {!isMobileUi && !zenMode && (
                <div
                  data-studio-ui="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerMove={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  className="absolute bottom-3 right-3 z-30 flex items-center gap-1.5"
                >
                  {/* Always-accessible Zoom & Brush-Size Shortcut Strip */}
                  <div
                    data-testid="studio-zoom-bar"
                    className={`h-8 px-1.5 rounded-xl border backdrop-blur-md flex items-center gap-1 text-[11px] font-semibold ${pillSurface}`}
                  >
                    <button
                      type="button"
                      data-testid="studio-zoom-out-btn"
                      onClick={() => {
                        setZoom((z) => {
                          const next = clampProZoom(z / 1.2);
                          flashWheelSizeBadge(`Zoom: ${Math.round(next * 100)}%`);
                          return next;
                        });
                      }}
                      title="Thu nhỏ (-)"
                      className="h-6 w-6 rounded-lg flex items-center justify-center hover:bg-slate-200/75 dark:hover:bg-slate-700"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="studio-zoom-reset-btn"
                      onClick={() => {
                        setZoom(1);
                        setPan({ x: 0, y: 0 });
                        setRotationDeg(0);
                        flashWheelSizeBadge('Zoom: 100%');
                      }}
                      title="Đặt lại 100% (phím 1)"
                      className="h-6 px-1.5 rounded-lg font-mono-tech text-[10.5px] tabular-nums hover:bg-slate-200/75 dark:hover:bg-slate-700"
                    >
                      {Math.round(zoom * 100)}%
                    </button>
                    <button
                      type="button"
                      data-testid="studio-zoom-in-btn"
                      onClick={() => {
                        setZoom((z) => {
                          const next = clampProZoom(z * 1.2);
                          flashWheelSizeBadge(`Zoom: ${Math.round(next * 100)}%`);
                          return next;
                        });
                      }}
                      title="Phóng to (+ hoặc =)"
                      className="h-6 w-6 rounded-lg flex items-center justify-center hover:bg-slate-200/75 dark:hover:bg-slate-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="studio-zoom-fit-btn"
                      onClick={() => {
                        fitCanvasToViewport();
                        flashWheelSizeBadge('Vừa khung màn hình');
                      }}
                      title="Vừa khung màn hình (phím 0)"
                      className="h-6 px-1.5 rounded-lg text-[10.5px] text-slate-600 dark:text-slate-300 hover:bg-slate-200/75 dark:hover:bg-slate-700"
                    >
                      Vừa
                    </button>
                    <div className="h-4 w-px bg-slate-300/80 dark:bg-slate-700 mx-0.5" />
                    <button
                      type="button"
                      data-testid="studio-shortcuts-help-btn"
                      onClick={() => setShowHelpModal(true)}
                      title="Xem bảng phím tắt (phím ?) — Q/W hoặc Shift+Cuộn: Đổi cỡ cọ"
                      className="h-6 px-1.5 rounded-lg flex items-center gap-1 text-[10.5px] text-[#2563EB] hover:bg-blue-500/10 whitespace-nowrap"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Phím tắt</span>
                    </button>
                  </div>

                  {/* Active Tool + Size + Opacity + Layer HUD Pill in Sketch Mode */}
                  {isSketch && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="sketch-active-brush-pill"
                        onClick={() => toggleFloatingPanel('brushes')}
                        title="Thư viện 167 cọ · Q/W hoặc [/]: Đổi cỡ · C: Màu trong suốt (Tẩy) · Ctrl+S: Lưu nháp"
                        className={`h-8 px-3 rounded-xl border backdrop-blur-md flex items-center gap-2 text-[11px] font-semibold cursor-pointer ${pillSurface}`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white ring-1 ring-slate-400 shrink-0"
                          style={
                            transparentPaintMode
                              ? {
                                  backgroundImage:
                                    'linear-gradient(45deg,#94a3b8 25%,transparent 25%,transparent 75%,#94a3b8 75%),linear-gradient(45deg,#94a3b8 25%,transparent 25%,transparent 75%,#94a3b8 75%)',
                                  backgroundSize: '6px 6px',
                                  backgroundPosition: '0 0, 3px 3px',
                                  backgroundColor: '#ffffff',
                                }
                              : { backgroundColor: fgColor }
                          }
                        />
                        <span className="truncate max-w-[145px]">
                          {isDirectPaintTool(effectiveTool)
                            ? `${activePreset.nameVi}${transparentPaintMode ? ' (Tẩy)' : ''}`
                            : TOOL_DISPLAY_LABELS[effectiveTool]?.label ?? effectiveTool}
                        </span>
                        <span className="font-mono-tech text-[10px] text-[#2563EB] tabular-nums">
                          {Math.round(brushOverrides.size)}px · {Math.round(brushOverrides.opacity * 100)}%
                        </span>
                      </button>

                      {activeLayer && (
                        <button
                          type="button"
                          data-testid="sketch-active-layer-pill"
                          onClick={() => toggleFloatingPanel('layers')}
                          title="Lớp đang vẽ — bấm để mở bảng Layers"
                          className={`hidden sm:flex h-8 px-2.5 rounded-xl border backdrop-blur-md items-center gap-1.5 text-[11px] font-semibold cursor-pointer ${
                            !activeLayer.visible || activeLayer.locked
                              ? 'bg-amber-50/95 border-amber-400 text-amber-800 shadow-sm'
                              : pillSurface
                          }`}
                        >
                          <Layers className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                          <span className="truncate max-w-[115px]">
                            {activeLayer.name}
                          </span>
                          {!activeLayer.visible && (
                            <span className="px-1 rounded bg-slate-200 text-slate-600 text-[9px] font-bold">
                              ẨN
                            </span>
                          )}
                          {activeLayer.locked && (
                            <span className="px-1 rounded bg-rose-500/15 text-rose-600 text-[9px] font-bold">
                              KHÓA
                            </span>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Zen mode restore pill */}
              {!isMobileUi && zenMode && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerMove={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  onClick={() => setZenMode(false)}
                  className={`absolute top-3 right-3 z-40 h-8 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${pillSurface}`}
                >
                  <Minimize2 className="h-3.5 w-3.5 text-[#2563EB]" />
                  Thoát Zen (Tab)
                </button>
              )}

              {/* ============================================================
                  TRANSFORM & CROP FLOATING CONFIRMATION BARS
                 ============================================================ */}
              {transformState && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerMove={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-40 px-3 py-2 rounded-xl border backdrop-blur-md flex flex-wrap items-center gap-2 text-xs cursor-default ${pillSurface}`}
                >
                  <span className="font-bold text-[#2563EB]">Biến đổi Layer</span>
                  <label className="flex items-center gap-1">
                    <span className="text-[10.5px]">Tỉ lệ</span>
                    <input
                      type="range"
                      min={20}
                      max={250}
                      value={Math.round(transformState.scaleX * 100)}
                      onChange={(e) => {
                        const s = Number(e.target.value) / 100;
                        const next = engineRef.current?.updateLayerTransform({ scaleX: s, scaleY: s });
                        if (next) setTransformState(next);
                        compositeNow();
                      }}
                      className="w-20 h-1.5 accent-[#2563EB]"
                    />
                    <span className="font-mono-tech text-[10px] w-8">{Math.round(transformState.scaleX * 100)}%</span>
                  </label>
                  <label className="flex items-center gap-1">
                    <span className="text-[10.5px]">Xoay</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={Math.round(transformState.rotationDeg)}
                      onChange={(e) => {
                        const next = engineRef.current?.updateLayerTransform({ rotationDeg: Number(e.target.value) });
                        if (next) setTransformState(next);
                        compositeNow();
                      }}
                      className="w-20 h-1.5 accent-[#2563EB]"
                    />
                    <span className="font-mono-tech text-[10px] w-7">{Math.round(transformState.rotationDeg)}°</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = engineRef.current?.updateLayerTransform({ flipX: !transformState.flipX });
                      if (next) setTransformState(next);
                      compositeNow();
                    }}
                    title="Lật ngang"
                    className="h-7 w-7 rounded-lg border border-slate-300 flex items-center justify-center"
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = engineRef.current?.updateLayerTransform({ flipY: !transformState.flipY });
                      if (next) setTransformState(next);
                      compositeNow();
                    }}
                    title="Lật dọc"
                    className="h-7 w-7 rounded-lg border border-slate-300 flex items-center justify-center"
                  >
                    <FlipVertical2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (engineRef.current) syncFromEngine(engineRef.current.commitLayerTransform(), true);
                      setTransformState(null);
                      setActiveTool('brush');
                    }}
                    className="h-7 px-2.5 rounded-lg bg-[#2563EB] text-white font-semibold"
                  >
                    Áp dụng
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (engineRef.current) syncFromEngine(engineRef.current.cancelLayerTransform(), false);
                      setTransformState(null);
                      setActiveTool('brush');
                    }}
                    className="h-7 px-2 rounded-lg border border-slate-300"
                  >
                    Hủy
                  </button>
                </div>
              )}

              {cropRect && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerMove={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-40 px-3 py-2 rounded-xl border backdrop-blur-md flex items-center gap-2 text-xs cursor-default ${pillSurface}`}
                >
                  <span className="font-bold text-[#2563EB]">
                    Cắt khung: {cropRect.w} × {cropRect.h}px
                  </span>
                  {[
                    { label: '1:1', ratio: 1 },
                    { label: '4:3', ratio: 4 / 3 },
                    { label: '16:9', ratio: 16 / 9 },
                    { label: '3:4', ratio: 3 / 4 },
                  ].map((ar) => (
                    <button
                      key={ar.label}
                      type="button"
                      onClick={() => {
                        const targetW = Math.min(canvasWidth, Math.round(canvasHeight * ar.ratio * 0.88));
                        const targetH = Math.min(canvasHeight, Math.round(targetW / ar.ratio));
                        setCropRect({
                          x: Math.round((canvasWidth - targetW) * 0.5),
                          y: Math.round((canvasHeight - targetH) * 0.5),
                          w: targetW,
                          h: targetH,
                        });
                      }}
                      className="h-6 px-1.5 rounded border border-slate-300 text-[10.5px] font-semibold"
                    >
                      {ar.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      if (engineRef.current) {
                        const next = engineRef.current.cropCanvas(cropRect);
                        setCropRect(null);
                        setActiveTool('brush');
                        syncFromEngine(next, true);
                        requestAnimationFrame(() => fitCanvasToViewport(next.width, next.height));
                        notifyStudio(`Đã cắt ảnh còn ${next.width} × ${next.height}px.`);
                      }
                    }}
                    className="h-7 px-2.5 rounded-lg bg-[#2563EB] text-white font-semibold"
                  >
                    Cắt ngay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCropRect(null);
                      setActiveTool('brush');
                    }}
                    className="h-7 px-2 rounded-lg border border-slate-300"
                  >
                    Hủy
                  </button>
                </div>
              )}

              {/* ============================================================
                  TRANSFORMED CANVAS STAGE + PAPER TEXTURE + SYMMETRY + SELECTION OVERLAYS
                 ============================================================ */}
              <div
                style={{
                  width: `${canvasWidth}px`,
                  height: `${canvasHeight}px`,
                  transform: `translate(-50%, -50%) translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom}) rotate(${rotationDeg}deg) scaleX(${flipped ? -1 : 1})`,
                  backgroundImage:
                    'linear-gradient(45deg,#cbd5e1 25%,transparent 25%,transparent 75%,#cbd5e1 75%),linear-gradient(45deg,#cbd5e1 25%,#f8fafc 25%,#f8fafc 75%,#cbd5e1 75%)',
                  backgroundSize: '18px 18px',
                  backgroundPosition: '0 0, 9px 9px',
                }}
                className="absolute top-1/2 left-1/2 shadow-[0_18px_56px_rgba(15,23,42,0.34)] ring-1 ring-black/15"
              >
                <canvas
                  ref={displayCanvasRef}
                  width={canvasWidth}
                  height={canvasHeight}
                  className="block w-full h-full"
                />

                {/* Authentic 39-Paper Heightfield Overlay */}
                {paperOverlayDataUrl && (
                  <div
                    style={{
                      backgroundImage: `url(${paperOverlayDataUrl})`,
                      backgroundRepeat: 'repeat',
                      mixBlendMode: 'multiply',
                    }}
                    className="pointer-events-none absolute inset-0 opacity-65"
                  />
                )}

                {/* Symmetry Axis Guides */}
                {symmetryMode !== 'none' && (
                  <svg
                    viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
                    className="pointer-events-none absolute inset-0 w-full h-full"
                  >
                    {(symmetryMode === 'vertical' || symmetryMode === 'quadrant') && (
                      <line
                        x1={canvasWidth / 2}
                        y1={0}
                        x2={canvasWidth / 2}
                        y2={canvasHeight}
                        stroke="#2563EB"
                        strokeWidth={Math.max(1.5, 2 / zoom)}
                        strokeDasharray={`${8 / zoom} ${6 / zoom}`}
                        opacity={0.7}
                      />
                    )}
                    {(symmetryMode === 'horizontal' || symmetryMode === 'quadrant') && (
                      <line
                        x1={0}
                        y1={canvasHeight / 2}
                        x2={canvasWidth}
                        y2={canvasHeight / 2}
                        stroke="#2563EB"
                        strokeWidth={Math.max(1.5, 2 / zoom)}
                        strokeDasharray={`${8 / zoom} ${6 / zoom}`}
                        opacity={0.7}
                      />
                    )}
                    {symmetryMode === 'radial' &&
                      [0, 30, 60, 90, 120, 150].map((deg) => {
                        const r = Math.hypot(canvasWidth, canvasHeight);
                        const rad = (deg * Math.PI) / 180;
                        return (
                          <line
                            key={deg}
                            x1={canvasWidth / 2 - Math.cos(rad) * r}
                            y1={canvasHeight / 2 - Math.sin(rad) * r}
                            x2={canvasWidth / 2 + Math.cos(rad) * r}
                            y2={canvasHeight / 2 + Math.sin(rad) * r}
                            stroke="#8B5CF6"
                            strokeWidth={Math.max(1, 1.4 / zoom)}
                            strokeDasharray={`${6 / zoom} ${6 / zoom}`}
                            opacity={0.55}
                          />
                        );
                      })}
                  </svg>
                )}

                {/* Interactive Magnetic Ruler Overlay (Straight / Circle-Ellipse / Radial) */}
                {ruler.kind !== 'none' && (
                  <StudioRulerOverlay
                    ruler={ruler}
                    canvasWidth={canvasWidth}
                    canvasHeight={canvasHeight}
                    zoom={zoom}
                    onChangeRuler={setRuler}
                    clientToCanvasPoint={clientToCanvasPoint}
                  />
                )}

                {/* Active Selection Marching Ants, Clone Crosshair, Crop Box, and Live Drag Preview */}
                {(selectionState || dragPreview || cropRect || cloneSource) && (
                  <svg
                    viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
                    className="pointer-events-none absolute inset-0 w-full h-full"
                  >
                    {selectionState && selectionState.kind === 'rect' && (
                      <g>
                        <rect
                          x={selectionState.bounds.x}
                          y={selectionState.bounds.y}
                          width={selectionState.bounds.w}
                          height={selectionState.bounds.h}
                          fill="rgba(37,99,235,0.04)"
                          stroke="rgba(255,255,255,0.88)"
                          strokeWidth={1.15}
                          vectorEffect="non-scaling-stroke"
                        />
                        <rect
                          x={selectionState.bounds.x}
                          y={selectionState.bounds.y}
                          width={selectionState.bounds.w}
                          height={selectionState.bounds.h}
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth={1}
                          strokeDasharray="4 3"
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    )}
                    {selectionState && selectionState.kind === 'ellipse' && (
                      <g>
                        <ellipse
                          cx={selectionState.bounds.x + selectionState.bounds.w / 2}
                          cy={selectionState.bounds.y + selectionState.bounds.h / 2}
                          rx={selectionState.bounds.w / 2}
                          ry={selectionState.bounds.h / 2}
                          fill="rgba(37,99,235,0.04)"
                          stroke="rgba(255,255,255,0.88)"
                          strokeWidth={1.15}
                          vectorEffect="non-scaling-stroke"
                        />
                        <ellipse
                          cx={selectionState.bounds.x + selectionState.bounds.w / 2}
                          cy={selectionState.bounds.y + selectionState.bounds.h / 2}
                          rx={selectionState.bounds.w / 2}
                          ry={selectionState.bounds.h / 2}
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth={1}
                          strokeDasharray="4 3"
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    )}
                    {selectionState && selectionState.kind === 'lasso' && selectionState.polygon && (
                      <g data-testid="pro-lasso-selection-outline">
                        <polygon
                          points={selectionState.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="rgba(37,99,235,0.045)"
                          stroke="rgba(255,255,255,0.9)"
                          strokeWidth={1.15}
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                        <polygon
                          points={selectionState.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth={1}
                          strokeLinejoin="round"
                          strokeDasharray="4 3"
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    )}
                    {cropRect && (
                      <rect
                        x={cropRect.x}
                        y={cropRect.y}
                        width={cropRect.w}
                        height={cropRect.h}
                        fill="rgba(37,99,235,0.08)"
                        stroke="#2563EB"
                        strokeWidth={1.5}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {cloneSource && (effectiveTool === 'clone' || effectiveTool === 'heal') && (
                      <g stroke="#ef4444" strokeWidth={Math.max(1.5, 2 / zoom)}>
                        <circle cx={cloneSource.x} cy={cloneSource.y} r={10 / zoom} fill="none" />
                        <line x1={cloneSource.x - 14 / zoom} y1={cloneSource.y} x2={cloneSource.x + 14 / zoom} y2={cloneSource.y} />
                        <line x1={cloneSource.x} y1={cloneSource.y - 14 / zoom} x2={cloneSource.x} y2={cloneSource.y + 14 / zoom} />
                      </g>
                    )}
                    {dragPreview && dragPreview.kind === 'lasso' && dragPreview.points.length >= 2 && (
                      <g data-testid="pro-lasso-live-preview">
                        <polygon
                          points={dragPreview.points.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="rgba(37,99,235,0.06)"
                          stroke="none"
                        />
                        <polyline
                          points={dragPreview.points.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke="rgba(255,255,255,0.85)"
                          strokeWidth={1.25}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                        <polyline
                          points={dragPreview.points.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth={1}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                        {dragPreview.points.length >= 3 && (
                          <line
                            x1={dragPreview.points[dragPreview.points.length - 1].x}
                            y1={dragPreview.points[dragPreview.points.length - 1].y}
                            x2={dragPreview.points[0].x}
                            y2={dragPreview.points[0].y}
                            stroke="rgba(37,99,235,0.45)"
                            strokeWidth={0.85}
                            strokeDasharray="3 3"
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                      </g>
                    )}
                    {dragPreview && (dragPreview.kind === 'line' || dragPreview.kind === 'gradient') && (
                      <line
                        x1={dragPreview.from.x}
                        y1={dragPreview.from.y}
                        x2={dragPreview.to.x}
                        y2={dragPreview.to.y}
                        stroke="#2563EB"
                        strokeWidth={Math.max(1.5, 2 / zoom)}
                        strokeDasharray={`${5 / zoom} ${4 / zoom}`}
                      />
                    )}
                    {dragPreview &&
                      (dragPreview.kind === 'rect' ||
                        dragPreview.kind === 'selectRect' ||
                        dragPreview.kind === 'crop') && (
                        <rect
                          x={Math.min(dragPreview.from.x, dragPreview.to.x)}
                          y={Math.min(dragPreview.from.y, dragPreview.to.y)}
                          width={Math.abs(dragPreview.to.x - dragPreview.from.x)}
                          height={Math.abs(dragPreview.to.y - dragPreview.from.y)}
                          fill="rgba(37,99,235,0.1)"
                          stroke="#2563EB"
                          strokeWidth={Math.max(1.5, 2 / zoom)}
                        />
                      )}
                    {dragPreview && (dragPreview.kind === 'ellipse' || dragPreview.kind === 'selectEllipse') && (
                      <ellipse
                        cx={(dragPreview.from.x + dragPreview.to.x) / 2}
                        cy={(dragPreview.from.y + dragPreview.to.y) / 2}
                        rx={Math.abs(dragPreview.to.x - dragPreview.from.x) / 2}
                        ry={Math.abs(dragPreview.to.y - dragPreview.from.y) / 2}
                        fill="rgba(37,99,235,0.1)"
                        stroke="#2563EB"
                        strokeWidth={Math.max(1.5, 2 / zoom)}
                      />
                    )}
                  </svg>
                )}
              </div>

              {/* Direct-DOM Zero-Re-Render Brush Cursor */}
              <div
                ref={brushCursorRef}
                style={{
                  width: `${cursorDiamPx}px`,
                  height: `${cursorDiamPx}px`,
                  opacity: 0,
                  willChange: 'transform',
                }}
                className="pointer-events-none absolute top-0 left-0 z-20 rounded-full border border-slate-900/80 ring-1 ring-white/90"
              />

              {/* Wheel Size & Toast Badges */}
              {wheelSizeBadge && (
                <div className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-full bg-slate-900/90 text-white font-mono-tech text-xs font-semibold shadow-lg">
                  {wheelSizeBadge}
                </div>
              )}
              {studioToast && (
                <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-xl bg-slate-900/92 text-white text-xs font-medium shadow-xl">
                  {studioToast}
                </div>
              )}

              {/* ============================================================
                  DRAGGABLE FLOATING WINDOWS (Color Wheel, Brush Library, Brush Settings, Layers, Filters)
                  Can be dragged smoothly ANYWHERE over the studio!
                 ============================================================ */}
              {!isMobileUi && openFloating.color && (
                <DraggableFloatingWindow
                  id="color"
                  title="Bảng màu OKLCH & Bảng sắc"
                  icon={<Palette className="h-3.5 w-3.5" />}
                  position={floatingPos.color}
                  zIndex={floatingZ.color}
                  width={266}
                  darkTheme={darkTheme}
                  onMove={moveFloatingWindow}
                  onFocus={bringFloatingToFront}
                  onDock={
                    isPaint && colorDetachedInDock
                      ? () => {
                          setColorDetachedInDock(false);
                          setOpenFloating((p) => ({ ...p, color: false }));
                        }
                      : undefined
                  }
                  onClose={() => {
                    setOpenFloating((p) => ({ ...p, color: false }));
                    if (isPaint) setColorDetachedInDock(false);
                  }}
                >
                  {colorPanelNode(true)}
                </DraggableFloatingWindow>
              )}

              {!isMobileUi && openFloating.brushes && (
                <DraggableFloatingWindow
                  id="brushes"
                  title={`Thư viện Cọ (${assetBundle?.brushes.length ?? 167} cọ)`}
                  icon={<Brush className="h-3.5 w-3.5" />}
                  position={floatingPos.brushes}
                  zIndex={floatingZ.brushes}
                  width={278}
                  maxHeight="min(520px, calc(100% - 88px))"
                  darkTheme={darkTheme}
                  onMove={moveFloatingWindow}
                  onFocus={bringFloatingToFront}
                  onClose={() => setOpenFloating((p) => ({ ...p, brushes: false }))}
                >
                  <div className="h-[460px]">
                    <BrushLibraryPanel
                      groups={assetBundle?.brushGroups ?? []}
                      brushes={assetBundle?.brushes ?? [FALLBACK_GPEN]}
                      activeBrushId={activeBrushId}
                      darkTheme={darkTheme}
                      initialFamily={
                        activeTool === 'eraser'
                          ? 'eraser'
                          : activeTool === 'smudge' || activeTool === 'liquify'
                          ? 'sculpt'
                          : 'drawing'
                      }
                      onSelectBrush={handleSelectStudioBrush}
                    />
                  </div>
                </DraggableFloatingWindow>
              )}

              {!isMobileUi && openFloating.brushSettings && (
                <DraggableFloatingWindow
                  id="brushSettings"
                  title={`Cài đặt Cọ & Lực nhấn — ${activePreset.nameVi}`}
                  icon={<Sliders className="h-3.5 w-3.5" />}
                  position={floatingPos.brushSettings}
                  zIndex={floatingZ.brushSettings}
                  width={284}
                  darkTheme={darkTheme}
                  onMove={moveFloatingWindow}
                  onFocus={bringFloatingToFront}
                  onClose={() => setOpenFloating((p) => ({ ...p, brushSettings: false }))}
                >
                  <BrushSettingsPanel
                    preset={activePreset}
                    overrides={brushOverrides}
                    stabilizer={stabilizer}
                    pressurePoints={pressurePoints}
                    simulateMousePressure={simulateMousePressure}
                    darkTheme={darkTheme}
                    onChangeOverrides={(patch) => setBrushOverrides((prev) => ({ ...prev, ...patch }))}
                    onChangeStabilizer={setStabilizer}
                    onChangePressurePoints={setPressurePoints}
                    onToggleSimulateMousePressure={setSimulateMousePressure}
                    onResetBrushDefaults={() => setBrushOverrides((prev) => overridesFromPreset(activePreset, prev))}
                  />
                </DraggableFloatingWindow>
              )}

              {!isMobileUi && openFloating.layers && (
                <DraggableFloatingWindow
                  id="layers"
                  title="Layers & Bộ lọc"
                  icon={<Layers className="h-3.5 w-3.5" />}
                  position={floatingPos.layers}
                  zIndex={floatingZ.layers}
                  width={278}
                  maxHeight="min(520px, calc(100% - 88px))"
                  darkTheme={darkTheme}
                  onMove={moveFloatingWindow}
                  onFocus={bringFloatingToFront}
                  onClose={() => setOpenFloating((p) => ({ ...p, layers: false }))}
                >
                  <div className="h-[460px]">{layersPanelNode('layers')}</div>
                </DraggableFloatingWindow>
              )}

              {!isMobileUi && openFloating.filters && (
                <DraggableFloatingWindow
                  id="filters"
                  title="Hiệu ứng & 58 Bộ lọc (fx)"
                  icon={<Sparkles className="h-3.5 w-3.5" />}
                  position={floatingPos.filters}
                  zIndex={floatingZ.filters}
                  width={288}
                  maxHeight="min(540px, calc(100% - 88px))"
                  darkTheme={darkTheme}
                  onMove={moveFloatingWindow}
                  onFocus={bringFloatingToFront}
                  onClose={() => setOpenFloating((p) => ({ ...p, filters: false }))}
                >
                  <div className="h-[470px]">{layersPanelNode('filters')}</div>
                </DraggableFloatingWindow>
              )}

              {/* ============================================================
                  ANVA WORLD LIVE VIEWERS & EPHEMERAL LIVE CHAT BUBBLES (100% PRESERVED!)
                 ============================================================ */}
              {!isMobileUi && !zenMode && (liveViewers.length > 0 || Boolean(onSendLiveChat)) && (
                <div
                  data-studio-ui="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerMove={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  className={`absolute ${isSketch ? 'top-14' : 'top-3'} right-3 z-20 flex flex-col items-end gap-1.5`}
                >
                  <div className="flex items-center gap-1.5">
                    {isLoggedIn && (
                      <span
                        data-testid="pro-studio-artist-level"
                        className={`h-8 px-2 rounded-xl border shadow-sm inline-flex items-center font-mono-tech text-[11px] font-bold tabular-nums ${pillSurface}`}
                      >
                        LV.{computeLevelProgress(selfXp).level}
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid="pro-studio-viewers-toggle"
                      onClick={() => setShowViewerPopover((v) => !v)}
                      className={`h-8 px-2.5 rounded-xl border shadow-sm flex items-center gap-2 text-xs transition-colors ${pillSurface}`}
                    >
                      <Users className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                      <span className="font-mono-tech font-semibold tabular-nums">{liveViewers.length}</span>
                      <span className="text-slate-500 whitespace-nowrap">đang xem</span>
                      {liveViewers.length > 0 && (
                        <div className="flex items-center -space-x-1.5 pl-0.5">
                          {liveViewers.slice(0, 4).map((v) => {
                            const chibi = getChibiById(v.avatarId);
                            return (
                              <img
                                key={v.userId}
                                src={chibi.image}
                                alt={v.name}
                                title={v.username ? `${v.name} (@${v.username})` : v.name}
                                draggable={false}
                                className="h-5 w-5 rounded-full bg-slate-50 border border-white ring-1 ring-slate-200 object-contain"
                              />
                            );
                          })}
                        </div>
                      )}
                    </button>
                  </div>

                  {showViewerPopover && (
                    <div
                      className={`w-56 rounded-xl border shadow-lg p-2 space-y-1.5 ${
                        darkTheme ? 'bg-[#1e2128] border-slate-700' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-slate-200/70 pb-1">
                        <span className="text-[11px] font-semibold">
                          Người đang xem live ({liveViewers.length})
                        </span>
                        <button type="button" onClick={() => setShowViewerPopover(false)}>
                          <X className="h-3 w-3 text-slate-400" />
                        </button>
                      </div>
                      {liveViewers.length === 0 ? (
                        <p className="text-[11px] text-slate-500 py-1">Chưa có ai đang xem phiên vẽ này.</p>
                      ) : (
                        <div className="max-h-36 overflow-y-auto space-y-1">
                          {liveViewers.map((v) => {
                            const chibi = getChibiById(v.avatarId);
                            return (
                              <div key={v.userId} className="flex items-center gap-2 px-1.5 py-1 rounded bg-slate-500/10">
                                <img src={chibi.image} alt={v.name} draggable={false} className="h-5 w-5 object-contain shrink-0" />
                                <span className="text-xs font-medium truncate">
                                  {v.name}
                                  {v.username ? (
                                    <span className="text-[10px] text-slate-400 font-normal"> @{v.username}</span>
                                  ) : null}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {!isMobileUi && !zenMode && (liveViewers.length > 0 || liveMessages.length > 0 || Boolean(onSendLiveChat)) && (
                liveChatHidden ? (
                  <button
                    type="button"
                    data-testid="pro-studio-show-chat-btn"
                    data-studio-ui="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setLiveChatHidden(false)}
                    className={`absolute ${isSketch ? 'left-16' : 'left-3'} bottom-3 z-20 h-8 px-2.5 rounded-xl border shadow-md flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${pillSurface}`}
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-[#2563EB]" />
                    <span>Hiện chat</span>
                    {liveMessages.length > 0 && (
                      <span className="font-mono-tech text-[10px] text-slate-500 tabular-nums">
                        ({liveMessages.length})
                      </span>
                    )}
                  </button>
                ) : (
                <div
                  data-testid="pro-studio-live-chat"
                  data-studio-ui="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerMove={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  className={`absolute ${isSketch ? 'left-16' : 'left-3'} bottom-3 z-20 w-[min(280px,calc(100%-24px))] pointer-events-none flex flex-col items-start gap-1.5`}
                >
                  {showLiveChatBubbles && liveMessages.length > 0 && (
                    <div
                      data-testid="pro-studio-live-chat-list"
                      className="pointer-events-auto w-full max-h-40 overflow-y-auto flex flex-col items-start gap-1.5 pr-1"
                    >
                      {liveMessages.slice(-8).map((msg) => {
                        if (msg.isSystem) {
                          return (
                            <div
                              key={msg.id}
                              data-testid="pro-studio-live-chat-system"
                              className="max-w-full rounded-xl border border-slate-200 bg-white/90 px-2.5 py-1 shadow-xs backdrop-blur-sm text-[11px] text-slate-600 flex items-center gap-1.5"
                            >
                              <Eye className="h-3 w-3 text-[#2563EB] shrink-0" />
                              <span className="truncate font-medium">{msg.text}</span>
                            </div>
                          );
                        }
                        const isSelf = msg.userId === selfId;
                        const chibi = getChibiById(msg.avatarId);
                        const customBg = msg.isNotri ? msg.notriStyle?.chatBubbleBgColor ?? null : null;
                        const customDark = customBg ? isHexColorDark(customBg) : false;
                        return (
                          <div
                            key={msg.id}
                            data-testid="pro-studio-live-chat-item"
                            style={
                              customBg
                                ? {
                                    backgroundColor: customBg,
                                    borderColor: customDark ? 'rgba(255,255,255,0.22)' : '#CBD5E1',
                                    color: customDark ? '#FFFFFF' : '#111827',
                                  }
                                : undefined
                            }
                            className={`max-w-full rounded-xl rounded-bl-xs border px-2.5 py-1.5 shadow-sm backdrop-blur-sm ${
                              customBg
                                ? ''
                                : isSelf
                                ? 'bg-[#EFF6FF]/95 border-[#93C5FD] text-[#111827]'
                                : 'bg-white/95 border-slate-200 text-[#111827]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <img src={chibi.image} alt="" draggable={false} className="h-4 w-4 object-contain shrink-0" />
                              <span
                                className={`text-[11px] font-bold truncate ${
                                  msg.isNotri && msg.notriStyle
                                    ? 'anva-gradient-text-flow'
                                    : isSelf
                                    ? 'text-[#1D4ED8]'
                                    : customDark
                                    ? 'text-slate-100'
                                    : 'text-slate-800'
                                }`}
                                style={
                                  msg.isNotri && msg.notriStyle
                                    ? {
                                        ...buildGradientTextInlineStyle(
                                          msg.notriStyle.nameGradientFrom,
                                          msg.notriStyle.nameGradientTo
                                        ),
                                        fontFamily: getNotriNameFontFamily(msg.notriStyle.nameFontFamily),
                                      }
                                    : undefined
                                }
                              >
                                {msg.userName}
                                {isSelf ? ' · Artist' : ''}
                              </span>
                            </div>
                            <p
                              className={`text-xs leading-snug break-words whitespace-pre-wrap ${
                                customDark ? 'text-white' : 'text-slate-800'
                              }`}
                            >
                              {msg.text}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {onSendLiveChat && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const cleaned = liveChatDraft.trim();
                        if (!cleaned || spamCooldownSeconds > 0) return;
                        onSendLiveChat(cleaned);
                        setLiveChatDraft('');
                        setShowLiveChatBubbles(true);
                      }}
                      className={`pointer-events-auto w-full flex items-center gap-1 rounded-xl border shadow-md px-1.5 py-1 ${pillSurface}`}
                    >
                      <button
                        type="button"
                        onClick={() => setShowLiveChatBubbles((v) => !v)}
                        title="Thu gọn / mở danh sách tin nhắn"
                        className="h-7 px-1.5 flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-[#2563EB]" />
                        {showLiveChatBubbles ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        data-testid="pro-studio-hide-chat-btn"
                        onClick={() => setLiveChatHidden(true)}
                        aria-label="Ẩn khung chat live"
                        title="Ẩn chat live"
                        className="h-7 w-7 flex items-center justify-center text-slate-500 hover:text-[#111827] shrink-0 cursor-pointer"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="text"
                        data-testid="pro-studio-live-chat-input"
                        value={liveChatDraft}
                        onChange={(e) => setLiveChatDraft(e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                        maxLength={240}
                        disabled={spamCooldownSeconds > 0}
                        placeholder={spamCooldownSeconds > 0 ? `Chờ ${spamCooldownSeconds}s...` : 'Trả lời người xem live...'}
                        className="flex-1 min-w-0 bg-transparent text-xs outline-none px-1"
                      />
                      <button
                        type="submit"
                        disabled={!liveChatDraft.trim() || spamCooldownSeconds > 0}
                        className="h-7 w-7 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center disabled:opacity-40"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  )}
                </div>
                )
              )}
            </div>

            {/* ================================================================
                RIGHT DOCK COLUMN FOR PAINT & PHOTO WORKSPACES
               ================================================================ */}
            {!isMobileUi && !zenMode && !isSketch && (
              <aside
                className={`w-[274px] shrink-0 border-l flex flex-col overflow-hidden ${panelBg}`}
              >
                {/* Top Right Panel: Navigator & Proof (Paint) OR Live Histogram & Waveform (Photo) */}
                <div className="shrink-0 border-b border-slate-300/70">
                  {isPhoto ? (
                    <HistogramAndWaveformPanel histogram={histogramData} darkTheme={darkTheme} />
                  ) : (
                    <NavigatorAndProofPanel
                      previewDataUrl={navPreviewUrl}
                      zoom={zoom}
                      rotationDeg={rotationDeg}
                      flipped={flipped}
                      proofGrayscale={proofGrayscale}
                      papers={assetBundle?.papers ?? [{ id: 'none', family: 'smooth', nameVi: 'Giấy trơn', nameEn: 'Smooth' }]}
                      selectedPaperId={paperId}
                      darkTheme={darkTheme}
                      onZoomIn={() => setZoom((z) => clampProZoom(z * 1.2))}
                      onZoomOut={() => setZoom((z) => clampProZoom(z / 1.2))}
                      onRotateCCW={() => setRotationDeg((r) => (r - 15 + 360) % 360)}
                      onRotateCW={() => setRotationDeg((r) => (r + 15) % 360)}
                      onFlipH={() => setFlipped((v) => !v)}
                      onFit={() => fitCanvasToViewport()}
                      onToggleProofGrayscale={() => setProofGrayscale((v) => !v)}
                      onChangePaperId={setPaperId}
                    />
                  )}
                </div>

                {/* Bottom Right Panel: Layers & 58 Live Filters Stack */}
                <div className="flex-1 min-h-0 overflow-hidden">
                  {layersPanelNode(isPhoto ? 'filters' : 'layers')}
                </div>
              </aside>
            )}
          </div>

          {/* ================================================================
              MODALS: NEW CANVAS RESOLUTION & KEYBOARD SHORTCUTS GUIDE
             ================================================================ */}
          {showNewFileModal && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div
                className={`w-full max-w-md rounded-2xl border p-4 shadow-2xl space-y-3 ${
                  darkTheme ? 'bg-[#1e2128] border-slate-700' : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">Tạo khung vẽ Pro mới</h3>
                  <button type="button" onClick={() => setShowNewFileModal(false)}>
                    <X className="h-4 w-4 text-slate-400" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {PRO_CANVAS_RESOLUTION_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setNewFileWidth(p.width);
                        setNewFileHeight(p.height);
                      }}
                      className={`p-2 rounded-lg border text-left transition-colors ${
                        newFileWidth === p.width && newFileHeight === p.height
                          ? 'border-[#2563EB] bg-[#2563EB]/10'
                          : darkTheme
                          ? 'border-slate-700 bg-slate-800/70'
                          : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="text-[11px] font-bold">{p.label}</div>
                      <div className="font-mono-tech text-[10px] text-slate-500">
                        {p.width}×{p.height} ({p.ratioLabel})
                      </div>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-500">Chiều rộng (px)</span>
                    <input
                      type="number"
                      min={PRO_STUDIO_MIN_CANVAS_DIM}
                      max={PRO_STUDIO_MAX_CANVAS_DIM}
                      value={newFileWidth}
                      onChange={(e) => setNewFileWidth(Number(e.target.value))}
                      className={`w-full h-8 px-2 rounded-lg border ${
                        darkTheme ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-300'
                      }`}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-500">Chiều cao (px)</span>
                    <input
                      type="number"
                      min={PRO_STUDIO_MIN_CANVAS_DIM}
                      max={PRO_STUDIO_MAX_CANVAS_DIM}
                      value={newFileHeight}
                      onChange={(e) => setNewFileHeight(Number(e.target.value))}
                      className={`w-full h-8 px-2 rounded-lg border ${
                        darkTheme ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-300'
                      }`}
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newFileTransparent}
                    onChange={(e) => setNewFileTransparent(e.target.checked)}
                    className="accent-[#2563EB]"
                  />
                  Tạo nền trong suốt (PNG Transparent)
                </label>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowNewFileModal(false)}
                    className="h-8 px-3 rounded-lg border border-slate-300 text-xs font-semibold"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateNewFile()}
                    className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold"
                  >
                    Tạo mới
                  </button>
                </div>
              </div>
            </div>
          )}

          {showHelpModal && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div
                className={`w-full max-w-4xl rounded-2xl border p-4 shadow-2xl space-y-3 ${
                  darkTheme ? 'bg-[#1e2128] border-slate-700' : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">Phím tắt Anva Studio</h3>
                  <button type="button" onClick={() => setShowHelpModal(false)}>
                    <X className="h-4 w-4 text-slate-400" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  {SHORTCUT_GUIDE.map((g) => (
                    <div key={g.group} className="space-y-1.5">
                      <div className="font-bold text-[#2563EB] text-[11px] uppercase">{g.group}</div>
                      {g.rows.map(([k, desc]) => (
                        <div key={k} className="flex items-center justify-between gap-2 py-0.5">
                          <span className="text-slate-500">{desc}</span>
                          <kbd
                            className={`px-1.5 py-0.5 rounded border font-mono-tech text-[10px] font-semibold ${
                              darkTheme ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-300'
                            }`}
                          >
                            {k}
                          </kbd>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          {/* ================================================================
              ANVA MOBILE STUDIO OVERLAY (ibisPaint X-style Touch / iPad UI)
             ================================================================ */}
          {isMobileUi && (
            <MobileStudioOverlay
              activeTool={activeTool}
              activePreset={activePreset}
              brushOverrides={brushOverrides}
              fgColor={fgColor}
              transparentPaintMode={transparentPaintMode}
              canUndo={summary.canUndo}
              canRedo={summary.canRedo}
              layerCount={summary.layers.length}
              activeLayerName={activeLayer?.name ?? 'Layer'}
              activeLayerHidden={Boolean(activeLayer && !activeLayer.visible)}
              activeLayerLocked={Boolean(activeLayer?.locked)}
              saveStatus={saveStatus}
              roomId={roomId}
              isDrawingStroke={isDrawingStroke}
              stabilizer={stabilizer}
              stabilizerMode={stabilizerMode}
              ruler={ruler}
              stylusOnly={stylusOnly}
              fillUseReference={fillUseReference}
              fillExpandPx={fillExpandPx}
              fillGapClosePx={fillGapClosePx}
              fillTolerance={fillTolerance}
              darkTheme={darkTheme}
              editingArtwork={Boolean(editingArtwork)}
              eyedropLoupe={eyedropLoupe}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onSelectTool={selectTool}
              onChangeBrushOverrides={(patch) => setBrushOverrides((prev) => ({ ...prev, ...patch }))}
              onChangeStabilizer={setStabilizer}
              onChangeStabilizerMode={setStabilizerMode}
              onToggleForceFade={() =>
                setBrushOverrides((prev) => ({
                  ...prev,
                  taperMode: prev.taperMode === 'Off' ? 'Auto' : 'Off',
                }))
              }
              onChangeRulerKind={(k) =>
                setRuler((prev) =>
                  k === 'none'
                    ? { ...prev, kind: 'none' }
                    : createDefaultRuler(k, canvasWidth, canvasHeight)
                )
              }
              onToggleRulerLock={() => setRuler((prev) => ({ ...prev, locked: !prev.locked }))}
              onToggleStylusOnly={() => setStylusOnly((v) => !v)}
              onChangeFillUseReference={setFillUseReference}
              onChangeFillExpandPx={setFillExpandPx}
              onChangeFillGapClosePx={setFillGapClosePx}
              onChangeFillTolerance={setFillTolerance}
              onFlipHorizontal={() => setFlipped((v) => !v)}
              onResetView={() => {
                setRotationDeg(0);
                fitCanvasToViewport();
              }}
              onSwitchToPc={() => setStudioUiMode('pc')}
              onSaveProjectNow={() => void handleSaveProjectNow()}
              onSaveToBoard={() => setShowPublishConfirmModal(true)}
              onExit={() => void handleExitStudio()}
              renderBrushesPanel={() => (
                <div className="h-[340px]">
                  <BrushLibraryPanel
                    groups={assetBundle?.brushGroups ?? []}
                    brushes={assetBundle?.brushes ?? [FALLBACK_GPEN]}
                    activeBrushId={activeBrushId}
                    darkTheme={darkTheme}
                    onSelectBrush={handleSelectStudioBrush}
                  />
                </div>
              )}
              renderBrushSettingsPanel={() => (
                <BrushSettingsPanel
                  preset={activePreset}
                  overrides={brushOverrides}
                  stabilizer={stabilizer}
                  pressurePoints={pressurePoints}
                  simulateMousePressure={simulateMousePressure}
                  darkTheme={darkTheme}
                  onChangeOverrides={(patch) => setBrushOverrides((prev) => ({ ...prev, ...patch }))}
                  onChangeStabilizer={setStabilizer}
                  onChangePressurePoints={setPressurePoints}
                  onToggleSimulateMousePressure={setSimulateMousePressure}
                  onResetBrushDefaults={() => setBrushOverrides((prev) => overridesFromPreset(activePreset, prev))}
                />
              )}
              renderColorPanel={() => colorPanelNode(true)}
              renderLayersPanel={(tab) => <div className="h-[360px]">{layersPanelNode(tab)}</div>}
            />
          )}

          {/* ================================================================
              PUBLISH TO BOARD CONFIRMATION MODAL (Shows target room scope!)
             ================================================================ */}
          {showPublishConfirmModal && (
            <div
              data-testid="studio-publish-confirm-modal"
              data-studio-ui="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.target === e.currentTarget) setShowPublishConfirmModal(false);
              }}
              className="absolute inset-0 z-[130] bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Xác nhận đưa tranh lên bảng"
                className={`w-full max-w-md border shadow-2xl overflow-hidden ${
                  darkTheme ? 'bg-[#1e2128] border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-[#111827]'
                }`}
              >
                <div className="h-1 w-full bg-[#111827] flex">
                  <div className="w-16 bg-[#FACC15]" />
                  <div className="w-20 bg-[#2563EB]" />
                </div>
                <div className="p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#2563EB]">
                        CHIA SẺ TRANH // ANVA STUDIO
                      </div>
                      <h3 className="font-display text-base font-bold mt-1">
                        {editingArtwork ? 'Cập nhật tranh trên bảng?' : 'Đưa tranh lên bảng chung?'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPublishConfirmModal(false)}
                      className="h-7 w-7 border border-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <X className="h-4 w-4 text-slate-400" />
                    </button>
                  </div>

                  <div
                    className={`p-3 border text-xs space-y-1 ${
                      isPrivateRoom
                        ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1E3A8A]'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    <div className="font-mono-tech text-[11px] font-bold">
                      Phòng đích: {roomId}
                    </div>
                    <div className="text-[11px]">
                      {isPrivateRoom
                        ? 'Phòng riêng — chỉ các thành viên trong phòng này xem được tranh.'
                        : 'Phòng công khai — mọi người trong phòng đều sẽ nhìn thấy tranh này.'}
                    </div>
                  </div>

                  <p className="text-[11.5px] text-slate-500 leading-relaxed">
                    Thao tác này sẽ xuất ảnh phẳng đặt lên bảng. Dự án có lớp của bạn vẫn được giữ
                    nguyên trong bản nháp <strong>Anva Studio</strong> (hoặc tải thành file{' '}
                    <code>.anvastudio.json</code>).
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        void handleExportStudioProjectFile();
                        setShowPublishConfirmModal(false);
                      }}
                      className="h-8 px-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      Chỉ lưu file dự án
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowPublishConfirmModal(false)}
                        className="h-8 px-3 border border-slate-300 text-xs font-semibold cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        data-testid="studio-publish-confirm-ok"
                        onClick={() => {
                          setShowPublishConfirmModal(false);
                          void handleInsertToBoard();
                        }}
                        className="h-8 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        {editingArtwork ? 'Cập nhật trên bảng' : 'Xác nhận đưa lên bảng'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              PRE-DRAW MODE PICKER (Anva Studio PC vs Anva Mobile Studio)
             ================================================================ */}
          {studioUiMode === null && (
            <StudioModePickerModal
              darkTheme={darkTheme}
              onSelectMode={(mode) => setStudioUiMode(mode)}
              onCancel={() => void handleExitStudio()}
            />
          )}
      </div>
    </div>
  );
};
