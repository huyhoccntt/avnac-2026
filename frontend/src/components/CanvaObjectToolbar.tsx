import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Crop,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpRight,
  ArrowUpToLine,
  Bold,
  Check,
  ChevronDown,
  Circle,
  Copy,
  Diamond,
  Eraser,
  Hexagon,
  Heart,
  Highlighter,
  Italic,
  Layers,
  Minus,
  PenTool,
  Shapes,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  Triangle,
  Users,
  X,
} from 'lucide-react';
import { ANVA_CONFIG } from '../config/anvaConfig';
import {
  BOARD_TEXT_FONTS,
  FONT_CATEGORY_META,
  FontCategory,
  getDynamicAnvaFonts,
  resolveBoardTextFont,
} from '../data/boardFonts';
import {
  ensureAnvaFontLoaded,
  isAnvaCustomFontId,
  isAnvaFontCatalogLoaded,
  loadAnvaFontCatalog,
  subscribeAnvaFonts,
} from '../services/anvaFonts';
import { useLanguage } from '../i18n/LanguageContext';
import {
  BarrierZoneItem,
  BoardImageMask,
  BoardImageMaskShape,
  BoardImageItem,
  CharacterLayerMode,
  ConnectorKind,
  CustomShapePresetId,
  GeometricShapeKind,
  LayerAction,
  MarkerBlendMode,
  ObjectLayerBand,
  ShapeFillMode,
  ShapeItem,
  ShapeStrokeStyle,
  StrokeItem,
  TextShapeStyle,
  TextFontId,
  TextItem,
  ToolMode,
} from '../types/board';
import { isGradientColor } from '../utils/colorStyles';
import { CUSTOM_SHAPE_PRESETS } from '../utils/customShapes';
import { StylusConfig, StylusPressureChannel } from '../utils/stylusEngine';
import { ColorPickerPopover } from './ColorPickerPopover';

const LivePressureMeter: React.FC<{
  channel?: StylusPressureChannel;
  enabled: boolean;
}> = React.memo(({ channel, enabled }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const apply = (p: number) => {
      const wrap = wrapRef.current;
      const fill = fillRef.current;
      if (!wrap || !fill) return;
      if (!enabled || p <= 0.02) {
        wrap.style.display = 'none';
      } else {
        wrap.style.display = 'block';
        fill.style.transform = `scaleX(${Math.max(0.04, p)})`;
      }
    };
    if (!channel || !enabled) {
      apply(0);
      return;
    }
    return channel.subscribe(apply);
  }, [channel, enabled]);

  return (
    <div
      ref={wrapRef}
      style={{ display: 'none' }}
      className="h-1 w-full bg-slate-200 overflow-hidden"
    >
      <div
        ref={fillRef}
        className="h-full bg-[#2563EB] origin-left"
        style={{ transform: 'scaleX(0.04)' }}
      />
    </div>
  );
});
LivePressureMeter.displayName = 'LivePressureMeter';

export type SelectedBoardObject =
  | { kind: 'text'; item: TextItem }
  | { kind: 'image'; item: BoardImageItem }
  | { kind: 'shape'; item: ShapeItem }
  | { kind: 'barrier'; item: BarrierZoneItem }
  | { kind: 'stroke'; item: StrokeItem; groupIds: string[] };

export interface ShapeToolDefaults {
  fillMode: ShapeFillMode;
  fillColor: string;
  strokeWidth: number;
  strokeStyle: ShapeStrokeStyle;
}

export interface TextToolDefaults {
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  align: 'left' | 'center' | 'right';
  background: TextItem['background'];
  backgroundColor?: string;
  borderEnabled: boolean;
  borderColor: string;
  borderWidth: number;
  shadowEnabled: boolean;
}

interface CanvaObjectToolbarProps {
  selected: SelectedBoardObject | null;
  tool: ToolMode;
  onSelectTool: (t: ToolMode) => void;
  markerBlendMode: MarkerBlendMode;
  onChangeMarkerBlendMode: (mode: MarkerBlendMode) => void;
  activeCustomShapePreset: CustomShapePresetId;
  onSelectCustomShapePreset: (preset: CustomShapePresetId) => void;
  showSettingsBar: boolean;
  activeShapeKind: GeometricShapeKind;
  onSelectShapeKind: (kind: GeometricShapeKind) => void;
  activeConnectorKind: ConnectorKind;
  onSelectConnectorKind: (kind: ConnectorKind) => void;
  activeTextFont: TextFontId;
  onSelectTextFont: (font: TextFontId) => void;
  textDefaults: TextToolDefaults;
  onChangeTextDefaults: (patch: Partial<TextToolDefaults>) => void;
  shapeDefaults: ShapeToolDefaults;
  onChangeShapeDefaults: (patch: Partial<ShapeToolDefaults>) => void;
  color: string;
  onChangeColor: (c: string) => void;
  penOpacity: number;
  onChangePenOpacity: (op: number) => void;
  strokeWidth: number;
  onChangeStrokeWidth: (w: number) => void;
  eraserSize: number;
  onChangeEraserSize: (size: number) => void;
  stylusConfig: StylusConfig;
  onChangeStylusConfig: (next: StylusConfig) => void;
  livePressureChannel?: StylusPressureChannel;
  activeLayerBand: ObjectLayerBand;
  onChangeActiveLayerBand: (band: ObjectLayerBand) => void;
  characterLayerMode: CharacterLayerMode;
  onChangeCharacterLayerMode: (mode: CharacterLayerMode) => void;
  onUpdateText: (item: TextItem) => void;
  onDuplicateText: (item: TextItem) => void;
  onConvertTextToShape?: (item: TextItem) => void;
  onDeleteText: (id: string) => void;
  onUpdateImage: (item: BoardImageItem) => void;
  onDeleteImage: (id: string) => void;
  canContinueProArtwork?: boolean;
  onContinueProArtwork?: (item: BoardImageItem) => void;
  onUpdateShape: (item: ShapeItem) => void;
  onDeleteShape: (id: string) => void;
  onUpdateBarrier: (item: BarrierZoneItem) => void;
  onDeleteBarrier: (id: string) => void;
  onDeleteStrokeGroup?: (ids: string[]) => void;
  onChangeLayer: (kind: 'text' | 'image' | 'shape', id: string, action: LayerAction) => void;
  onClose: () => void;
}

const SHAPE_OPTIONS: Array<{
  id: GeometricShapeKind;
  vi: string;
  en: string;
  icon: React.ReactNode;
}> = [
  { id: 'rect', vi: 'Chữ nhật', en: 'Rectangle', icon: <Square className="h-3.5 w-3.5" /> },
  { id: 'circle', vi: 'Hình tròn', en: 'Circle', icon: <Circle className="h-3.5 w-3.5" /> },
  { id: 'triangle', vi: 'Tam giác', en: 'Triangle', icon: <Triangle className="h-3.5 w-3.5" /> },
  { id: 'diamond', vi: 'Hình thoi', en: 'Diamond', icon: <Diamond className="h-3.5 w-3.5" /> },
  { id: 'star', vi: 'Ngôi sao', en: 'Star', icon: <Star className="h-3.5 w-3.5" /> },
  { id: 'hexagon', vi: 'Lục giác', en: 'Hexagon', icon: <Hexagon className="h-3.5 w-3.5" /> },
  { id: 'custom', vi: 'Hình tùy chỉnh (Custom)', en: 'Custom Shape', icon: <Shapes className="h-3.5 w-3.5" /> },
];

const CUSTOM_PRESET_LIST: Array<{ id: CustomShapePresetId; vi: string; en: string }> = [
  { id: 'freeform', vi: 'Tự vẽ', en: 'Draw' },
  { id: 'heart', vi: 'Tim', en: 'Heart' },
  { id: 'cloud', vi: 'Mây', en: 'Cloud' },
  { id: 'speech', vi: 'Thoại', en: 'Speech' },
  { id: 'bolt', vi: 'Sét', en: 'Bolt' },
  { id: 'pentagon', vi: 'Ngũ giác', en: 'Pentagon' },
];

const IMAGE_MASK_OPTIONS: Array<{ id: BoardImageMaskShape; label: string; icon: React.ReactNode }> = [
  { id: 'none', label: 'Gốc', icon: <X className="h-3.5 w-3.5" /> },
  { id: 'square', label: 'Vuông', icon: <Square className="h-3.5 w-3.5" /> },
  { id: 'rounded', label: 'Bo góc', icon: <Square className="h-3.5 w-3.5 rounded-sm" /> },
  { id: 'circle', label: 'Tròn', icon: <Circle className="h-3.5 w-3.5" /> },
  { id: 'triangle', label: 'Tam giác', icon: <Triangle className="h-3.5 w-3.5" /> },
  { id: 'diamond', label: 'Thoi', icon: <Diamond className="h-3.5 w-3.5" /> },
  { id: 'heart', label: 'Tim', icon: <Heart className="h-3.5 w-3.5" /> },
  { id: 'star', label: 'Sao', icon: <Star className="h-3.5 w-3.5" /> },
  { id: 'hexagon', label: 'Lục giác', icon: <Hexagon className="h-3.5 w-3.5" /> },
  { id: 'cloud', label: 'Mây', icon: <Cloud className="h-3.5 w-3.5" /> },
];

const BORDER_THICKNESS_STEPS = [0, 1, 2, 3, 4, 6, 8, 12];

export const CanvaObjectToolbar: React.FC<CanvaObjectToolbarProps> = ({
  selected,
  tool,
  onSelectTool,
  markerBlendMode,
  onChangeMarkerBlendMode,
  activeCustomShapePreset,
  onSelectCustomShapePreset,
  showSettingsBar,
  activeShapeKind,
  onSelectShapeKind,
  activeConnectorKind,
  onSelectConnectorKind,
  activeTextFont,
  onSelectTextFont,
  textDefaults,
  onChangeTextDefaults,
  shapeDefaults,
  onChangeShapeDefaults,
  color,
  onChangeColor,
  penOpacity,
  onChangePenOpacity,
  strokeWidth,
  onChangeStrokeWidth,
  eraserSize,
  onChangeEraserSize,
  stylusConfig,
  onChangeStylusConfig,
  livePressureChannel,
  activeLayerBand,
  onChangeActiveLayerBand,
  characterLayerMode,
  onChangeCharacterLayerMode,
  onUpdateText,
  onDuplicateText,
  onConvertTextToShape,
  onDeleteText,
  onUpdateImage,
  onDeleteImage,
  canContinueProArtwork = false,
  onContinueProArtwork,
  onUpdateShape,
  onDeleteShape,
  onUpdateBarrier,
  onDeleteBarrier,
  onDeleteStrokeGroup,
  onChangeLayer,
  onClose,
}) => {
  const { t, isEn } = useLanguage();
  const [openMenu, setOpenMenu] = useState<'none' | 'font' | 'layers' | 'stylus' | 'mask'>('none');
  const [fontCategoryTab, setFontCategoryTab] = useState<FontCategory>('app');
  const [fontSearchQuery, setFontSearchQuery] = useState('');
  const [visibleFontLimit, setVisibleFontLimit] = useState(50);
  const [, setAnvaFontsVersion] = useState(0);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void loadAnvaFontCatalog();
    return subscribeAnvaFonts(() => setAnvaFontsVersion((v) => v + 1));
  }, []);

  useEffect(() => {
    if (openMenu === 'none') return;
    const handleOutside = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [openMenu]);

  const hasToolBarMode =
    tool === 'text' ||
    tool === 'rect' ||
    tool === 'arrow' ||
    tool === 'pen' ||
    tool === 'highlighter' ||
    tool === 'eraser' ||
    tool === 'barrier';

  if (!selected && !hasToolBarMode && !showSettingsBar) {
    return null;
  }

  // Resolve active mode
  const mode:
    | 'selected-text'
    | 'selected-image'
    | 'selected-shape'
    | 'selected-connector'
    | 'selected-barrier'
    | 'selected-stroke'
    | 'tool-text'
    | 'tool-shape'
    | 'tool-connector'
    | 'tool-pen'
    | 'tool-eraser'
    | 'tool-barrier'
    | 'tool-settings' = selected
    ? selected.kind === 'text'
      ? 'selected-text'
      : selected.kind === 'image'
      ? 'selected-image'
      : selected.kind === 'barrier'
      ? 'selected-barrier'
      : selected.kind === 'stroke'
      ? 'selected-stroke'
      : selected.item.kind === 'arrow' || selected.item.kind === 'line'
      ? 'selected-connector'
      : 'selected-shape'
    : tool === 'text'
    ? 'tool-text'
    : tool === 'rect'
    ? 'tool-shape'
    : tool === 'arrow'
    ? 'tool-connector'
    : tool === 'eraser'
    ? 'tool-eraser'
    : tool === 'pen' || tool === 'highlighter'
    ? 'tool-pen'
    : tool === 'barrier'
    ? 'tool-barrier'
    : 'tool-settings';

  const badgeLabel =
    mode === 'selected-text' || mode === 'tool-text'
      ? 'TEXT'
      : mode === 'selected-image'
      ? 'IMG'
      : mode === 'selected-shape' || mode === 'tool-shape'
      ? 'SHAPE'
      : mode === 'selected-connector' || mode === 'tool-connector'
      ? 'LINE'
      : mode === 'selected-barrier' || mode === 'tool-barrier'
      ? t('KẾT GIỚI', 'BARRIER')
      : mode === 'selected-stroke'
      ? selected?.kind === 'stroke' && selected.groupIds.length > 1
        ? t(`NHÓM · ${selected.groupIds.length}`, `GROUP · ${selected.groupIds.length}`)
        : t('NÉT VẼ', 'STROKE')
      : mode === 'tool-eraser'
      ? t('TẨY', 'ERASER')
      : tool === 'highlighter'
      ? 'MARK'
      : mode === 'tool-pen'
      ? 'PEN'
      : 'LAYER';

  const activeTextItem = selected?.kind === 'text' ? selected.item : null;
  const activeTextShape = selected?.kind === 'shape' && selected.item.textStyle ? selected.item : null;
  const activeTextStyle: TextShapeStyle | TextItem | null = activeTextItem ?? activeTextShape?.textStyle ?? null;

  const updateActiveText = (patch: Partial<TextShapeStyle>) => {
    if (activeTextItem) {
      onUpdateText({ ...activeTextItem, ...patch });
    } else if (activeTextShape?.textStyle) {
      onUpdateShape({
        ...activeTextShape,
        color: patch.color ?? activeTextShape.color,
        textStyle: { ...activeTextShape.textStyle, ...patch },
      });
    }
  };

  // Active font (for selected text or an editable text-shape layer)
  const currentFontId = activeTextStyle?.fontFamily ?? activeTextFont;
  const currentFontOption = resolveBoardTextFont(currentFontId);

  const handleSelectFont = (fontId: TextFontId) => {
    if (isAnvaCustomFontId(fontId)) {
      void ensureAnvaFontLoaded(fontId);
    }
    onSelectTextFont(fontId);
    if (activeTextStyle) updateActiveText({ fontFamily: fontId });
    setOpenMenu('none');
  };

  // Active layer band for selected object or creation default
  const currentLayerBand: ObjectLayerBand =
    selected && selected.kind !== 'barrier' && selected.kind !== 'stroke'
      ? selected.item.layerBand ?? 'below-characters'
      : activeLayerBand;

  const handleSetLayerBand = (band: ObjectLayerBand) => {
    onChangeActiveLayerBand(band);
    if (!selected || selected.kind === 'barrier' || selected.kind === 'stroke') return;
    if (selected.kind === 'text') {
      onUpdateText({ ...selected.item, layerBand: band });
    } else if (selected.kind === 'image') {
      onUpdateImage({ ...selected.item, layerBand: band });
    } else if (selected.kind === 'shape') {
      onUpdateShape({ ...selected.item, layerBand: band });
    }
  };

  const handleDeleteSelected = () => {
    if (!selected) return;
    if (selected.kind === 'text') onDeleteText(selected.item.id);
    else if (selected.kind === 'image') onDeleteImage(selected.item.id);
    else if (selected.kind === 'shape') onDeleteShape(selected.item.id);
    else if (selected.kind === 'barrier') onDeleteBarrier(selected.item.id);
    else if (selected.kind === 'stroke') onDeleteStrokeGroup?.(selected.groupIds);
    onClose();
  };

  // Reusable Categorized Font Dropdown JSX
  const renderFontDropdown = () => {
    const anvaFonts = getDynamicAnvaFonts();
    const query = fontSearchQuery.trim().toLowerCase();
    const basePool = query
      ? [...BOARD_TEXT_FONTS, ...anvaFonts].filter(
          (f) => f.label.toLowerCase().includes(query) || f.id.toLowerCase().includes(query)
        )
      : fontCategoryTab === 'anva'
      ? anvaFonts
      : BOARD_TEXT_FONTS.filter((f) => f.category === fontCategoryTab);
    const displayedFonts = basePool.slice(0, visibleFontLimit);
    const hasMoreFonts = basePool.length > displayedFonts.length;

    return (
      <div className="relative shrink-0">
        <button
          type="button"
          data-testid="canva-font-trigger"
          onClick={() => {
            if (openMenu !== 'font') {
              setFontCategoryTab(currentFontOption.category);
              setFontSearchQuery('');
              setVisibleFontLimit(50);
              void loadAnvaFontCatalog(anvaFonts.length === 0);
              setOpenMenu('font');
            } else {
              setOpenMenu('none');
            }
          }}
          aria-expanded={openMenu === 'font'}
          aria-label={t('Chọn phông chữ', 'Choose font')}
          className={`h-7 px-2 flex items-center gap-1.5 border text-xs font-semibold transition-colors max-w-[165px] ${
            openMenu === 'font'
              ? 'bg-[#111827] text-white border-[#111827]'
              : 'bg-slate-50 text-[#111827] border-slate-200 hover:bg-slate-100'
          }`}
        >
          <span className="truncate" style={{ fontFamily: currentFontOption.cssFamily }}>
            {currentFontOption.label}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
        </button>

        {openMenu === 'font' && (
          <div
            role="dialog"
            data-testid="canva-font-popover"
            aria-label={t('Danh mục phông chữ', 'Font catalog')}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-full left-0 mt-1.5 z-50 w-[340px] bg-white border border-slate-200 shadow-2xl p-3 text-[#111827]"
          >
            {/* 4 Category Tabs: Mặc định App / Font Canva / Font Google / Font Anva */}
            <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 mb-2">
              {FONT_CATEGORY_META.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`font-cat-${cat.id}`}
                  onClick={() => {
                    setFontCategoryTab(cat.id);
                    setVisibleFontLimit(50);
                    if (cat.id === 'anva') {
                      void loadAnvaFontCatalog(anvaFonts.length === 0).then((entries) => {
                        for (const entry of entries.slice(0, 16)) {
                          void ensureAnvaFontLoaded(entry.id);
                        }
                      });
                    }
                  }}
                  className={`py-1 px-1 text-[10px] font-bold transition-colors truncate cursor-pointer ${
                    fontCategoryTab === cat.id && !query
                      ? 'bg-[#111827] text-white'
                      : 'text-slate-600 hover:text-[#111827]'
                  }`}
                >
                  {isEn ? cat.en : cat.vi}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <input
              type="text"
              data-testid="canva-font-search"
              value={fontSearchQuery}
              onChange={(e) => {
                setFontSearchQuery(e.target.value);
                setVisibleFontLimit(50);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder={
                isEn
                  ? `Search ${anvaFonts.length + BOARD_TEXT_FONTS.length} fonts...`
                  : `Tìm trong ${anvaFonts.length + BOARD_TEXT_FONTS.length} font (VD: Bebas, SVN)...`
              }
              className="w-full h-7 px-2 mb-2 border border-slate-200 bg-slate-50 text-xs text-[#111827] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
            />

            <div className="max-h-64 overflow-y-auto flex flex-col gap-1 pr-0.5">
              {displayedFonts.length === 0 ? (
                <div className="py-5 text-center text-[11px] text-slate-500">
                  {fontCategoryTab === 'anva' && !query && anvaFonts.length === 0
                    ? isAnvaFontCatalogLoaded()
                      ? isEn
                        ? 'No fonts found in data/Font Anva on the server.'
                        : 'Chưa tìm thấy file font trong thư mục data/Font Anva trên server.'
                      : isEn
                      ? 'Loading Anva Fonts...'
                      : 'Đang tải danh sách Font Anva...'
                    : isEn
                    ? 'No matching font found.'
                    : 'Không tìm thấy font phù hợp.'}
                </div>
              ) : (
                displayedFonts.map((font) => {
                  const isActive = currentFontOption.id === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      data-testid={`font-option-${font.id}`}
                      onMouseEnter={() => {
                        if (isAnvaCustomFontId(font.id)) {
                          void ensureAnvaFontLoaded(font.id);
                        }
                      }}
                      onClick={() => handleSelectFont(font.id)}
                      aria-pressed={isActive}
                      className={`w-full px-2.5 py-2 border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        isActive
                          ? 'bg-[#111827] text-white border-[#111827]'
                          : 'bg-slate-50/70 text-[#111827] border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className="text-[13px] font-bold truncate"
                          style={{ fontFamily: font.cssFamily }}
                        >
                          {font.label}
                        </div>
                        <div
                          className={`text-[10px] truncate mt-0.5 ${
                            isActive ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {isEn ? font.descriptionEn : font.description}
                        </div>
                      </div>
                      {isActive && <Check className="h-3.5 w-3.5 text-[#FACC15] shrink-0" />}
                    </button>
                  );
                })
              )}
              {hasMoreFonts && (
                <button
                  type="button"
                  onClick={() => setVisibleFontLimit((v) => v + 50)}
                  className="w-full py-1.5 mt-1 border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#2563EB] cursor-pointer"
                >
                  {isEn
                    ? `Load more (${basePool.length - displayedFonts.length} left)`
                    : `Xem thêm (+50 / còn ${basePool.length - displayedFonts.length} font)`}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // Reusable Layer Panel (Layer tổng + Layer nhân vật)
  const renderLayerDropdown = () => {
    const canReorderSelected =
      selected !== null &&
      (selected.kind === 'text' || selected.kind === 'image' || selected.kind === 'shape');

    return (
      <div className="relative shrink-0">
        <button
          type="button"
          data-testid="canva-layer-trigger"
          onClick={() => setOpenMenu((m) => (m === 'layers' ? 'none' : 'layers'))}
          aria-expanded={openMenu === 'layers'}
          aria-label={t('Quản lý Layer tổng và Layer nhân vật', 'Global & Character Layers')}
          title={t('Layer tổng & Layer nhân vật', 'Global & Character Layers')}
          className={`h-7 px-2 flex items-center gap-1 border text-[11px] font-semibold transition-colors ${
            openMenu === 'layers'
              ? 'bg-[#111827] text-white border-[#111827]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <Layers className="h-3.5 w-3.5 text-[#2563EB]" />
          <span>Layer</span>
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>

        {openMenu === 'layers' && (
          <div
            role="dialog"
            data-testid="canva-layer-popover"
            aria-label={t('Bảng điều khiển Layer', 'Layer Controls')}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-full right-0 mt-1.5 z-50 w-72 bg-white border border-slate-200 shadow-2xl p-3 text-[#111827] space-y-3"
          >
            {/* Section 1: Layer tổng (Global Board Layer) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-display text-[11.5px] font-bold flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>{t('Layer tổng (Bảng)', 'Global Layer (Board)')}</span>
                </span>
                {!canReorderSelected && (
                  <span className="text-[9.5px] text-slate-400">
                    {t('Mặc định mới', 'New default')}
                  </span>
                )}
              </div>

              {/* Order buttons for selected object */}
              <div className="grid grid-cols-4 gap-1 mb-2">
                {(
                  [
                    {
                      action: 'front' as LayerAction,
                      testId: 'canva-layer-front',
                      label: t('Lên đầu', 'To Front'),
                      icon: <ArrowUpToLine className="h-3.5 w-3.5" />,
                    },
                    {
                      action: 'forward' as LayerAction,
                      testId: 'canva-layer-forward',
                      label: t('Lên 1 lớp', 'Forward'),
                      icon: <ArrowUp className="h-3.5 w-3.5" />,
                    },
                    {
                      action: 'backward' as LayerAction,
                      testId: 'canva-layer-backward',
                      label: t('Xuống 1 lớp', 'Backward'),
                      icon: <ArrowDown className="h-3.5 w-3.5" />,
                    },
                    {
                      action: 'back' as LayerAction,
                      testId: 'canva-layer-back',
                      label: t('Xuống cuối', 'To Back'),
                      icon: <ArrowDownToLine className="h-3.5 w-3.5" />,
                    },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.action}
                    type="button"
                    data-testid={btn.testId}
                    disabled={!canReorderSelected}
                    onClick={() => {
                      if (canReorderSelected && selected) {
                        onChangeLayer(selected.kind, selected.item.id, btn.action);
                      }
                    }}
                    title={btn.label}
                    aria-label={btn.label}
                    className="h-7 flex items-center justify-center border border-slate-200 bg-slate-50 text-slate-700 hover:bg-[#111827] hover:text-white disabled:opacity-35 disabled:hover:bg-slate-50 disabled:hover:text-slate-700 transition-colors"
                  >
                    {btn.icon}
                  </button>
                ))}
              </div>

              {/* Global Band: Below Characters vs Above Characters */}
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  data-testid="layer-band-below"
                  onClick={() => handleSetLayerBand('below-characters')}
                  aria-pressed={currentLayerBand === 'below-characters'}
                  className={`py-1.5 px-2 text-[10.5px] font-semibold border transition-colors ${
                    currentLayerBand === 'below-characters'
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t('Dưới nhân vật', 'Below Chibis')}
                </button>
                <button
                  type="button"
                  data-testid="layer-band-above"
                  onClick={() => handleSetLayerBand('above-characters')}
                  aria-pressed={currentLayerBand === 'above-characters'}
                  className={`py-1.5 px-2 text-[10.5px] font-semibold border transition-colors ${
                    currentLayerBand === 'above-characters'
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t('Trên nhân vật', 'Above Chibis')}
                </button>
              </div>
            </div>

            <div className="h-px bg-slate-200" />

            {/* Section 2: Layer nhân vật (Character Layer) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-display text-[11.5px] font-bold flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-[#EAB308]" />
                  <span>{t('Layer nhân vật', 'Character Layer')}</span>
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {(
                  [
                    {
                      id: 'normal' as CharacterLayerMode,
                      vi: 'Chuẩn 2.5D (Giữa bảng & lớp phủ)',
                      en: 'Standard 2.5D (Between Board & Overlays)',
                    },
                    {
                      id: 'above-all' as CharacterLayerMode,
                      vi: 'Luôn hiển thị trên mọi vật thể',
                      en: 'Always Above All Board Objects',
                    },
                    {
                      id: 'hidden-behind' as CharacterLayerMode,
                      vi: 'Đặt nhân vật sau vật thể bảng',
                      en: 'Place Characters Behind Board Objects',
                    },
                  ] as const
                ).map((opt) => {
                  const active = characterLayerMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`char-layer-${opt.id}`}
                      onClick={() => onChangeCharacterLayerMode(opt.id)}
                      aria-pressed={active}
                      className={`w-full px-2.5 py-1.5 text-left text-[11px] font-semibold border transition-colors flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#111827] text-white border-[#111827]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate">{isEn ? opt.en : opt.vi}</span>
                      {active && <Check className="h-3.5 w-3.5 text-[#FACC15] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Unified Normal Drawing Sub-Tool Switcher (Pen + Marker + Eraser grouped inside Normal Draw Mode)
  const renderNormalDrawSubToolSwitcher = () => (
    <div
      data-testid="normal-draw-subtool-switcher"
      className="flex items-center gap-0.5 bg-slate-50 border border-slate-200 p-0.5 shrink-0"
    >
      <button
        type="button"
        data-testid="normal-draw-pen-btn"
        onClick={() => onSelectTool('pen')}
        aria-pressed={tool === 'pen'}
        title={t('Bút vẽ thường (B)', 'Normal Pen (B)')}
        className={`h-6 px-2 flex items-center gap-1 text-[11px] font-semibold transition-colors ${
          tool === 'pen'
            ? 'bg-[#111827] text-white'
            : 'text-slate-600 hover:bg-slate-200 hover:text-[#111827]'
        }`}
      >
        <PenTool className="h-3.5 w-3.5 shrink-0" />
        <span>{t('Bút', 'Pen')}</span>
      </button>
      <button
        type="button"
        data-testid="normal-draw-highlighter-btn"
        onClick={() => onSelectTool('highlighter')}
        aria-pressed={tool === 'highlighter'}
        title={t('Bút Marker dạ quang', 'Marker / Highlighter')}
        className={`h-6 px-2 flex items-center gap-1 text-[11px] font-semibold transition-colors ${
          tool === 'highlighter'
            ? 'bg-[#2563EB] text-white'
            : 'text-slate-600 hover:bg-slate-200 hover:text-[#111827]'
        }`}
      >
        <Highlighter className="h-3.5 w-3.5 shrink-0" />
        <span>Marker</span>
      </button>
      <button
        type="button"
        data-testid="normal-draw-eraser-btn"
        onClick={() => onSelectTool('eraser')}
        aria-pressed={tool === 'eraser'}
        title={t('Tẩy nét vẽ (E)', 'Pixel Eraser (E)')}
        className={`h-6 px-2 flex items-center gap-1 text-[11px] font-semibold transition-colors ${
          tool === 'eraser'
            ? 'bg-[#111827] text-white'
            : 'text-slate-600 hover:bg-slate-200 hover:text-[#111827]'
        }`}
      >
        <Eraser className="h-3.5 w-3.5 shrink-0" />
        <span>{t('Tẩy', 'Eraser')}</span>
      </button>
    </div>
  );

  // Shape/Connector shared stroke thickness & dash style controls
  const renderStrokeStyleControls = (
    currentThickness: number,
    onThicknessChange: (w: number) => void,
    currentStyle: ShapeStrokeStyle,
    onStyleChange: (st: ShapeStrokeStyle) => void
  ) => (
    <div className="flex items-center gap-1 shrink-0">
      <select
        aria-label={t('Độ dày viền', 'Border thickness')}
        data-testid="canva-border-width-select"
        value={currentThickness}
        onChange={(e) => onThicknessChange(Number(e.target.value))}
        title={t('Độ dày viền (px)', 'Border thickness (px)')}
        className="h-7 bg-slate-50 border border-slate-200 font-numeric text-[11px] font-bold text-[#111827] px-1.5 focus:border-[#2563EB] focus:outline-none"
      >
        {BORDER_THICKNESS_STEPS.map((w) => (
          <option key={w} value={w}>
            {w === 0 ? t('0px (Ẩn)', '0px (None)') : `${w}px`}
          </option>
        ))}
      </select>
      <select
        aria-label={t('Kiểu nét viền', 'Border dash style')}
        data-testid="canva-border-style-select"
        value={currentStyle}
        onChange={(e) => onStyleChange(e.target.value as ShapeStrokeStyle)}
        title={t('Kiểu nét viền', 'Border style')}
        className="h-7 bg-slate-50 border border-slate-200 text-[11px] font-semibold text-[#111827] px-1.5 focus:border-[#2563EB] focus:outline-none"
      >
        <option value="solid">{t('Liền', 'Solid')}</option>
        <option value="dashed">{t('Đứt nét', 'Dashed')}</option>
        <option value="dotted">{t('Chấm', 'Dotted')}</option>
      </select>
    </div>
  );

  // Determine values for PowerPoint Shape Controls (selected shape or shape creation tool)
  const activeShapeItem = selected?.kind === 'shape' ? selected.item : null;
  const shapeFillMode: ShapeFillMode = activeShapeItem
    ? activeShapeItem.fillMode ?? (activeShapeItem.kind === 'sticky' ? 'solid' : 'solid')
    : shapeDefaults.fillMode;
  const shapeFillColor: string = activeShapeItem
    ? activeShapeItem.fillColor ?? (activeShapeItem.kind === 'sticky' ? activeShapeItem.color : `${activeShapeItem.color}`)
    : shapeDefaults.fillColor;
  const shapeStrokeColor: string = activeShapeItem ? activeShapeItem.color : color;
  const shapeStrokeWidth: number = activeShapeItem
    ? activeShapeItem.strokeWidth ?? 2.5
    : shapeDefaults.strokeWidth;
  const shapeStrokeStyle: ShapeStrokeStyle = activeShapeItem
    ? activeShapeItem.strokeStyle ?? 'solid'
    : shapeDefaults.strokeStyle;

  const updateShapeFill = (nextColor: string | null) => {
    if (nextColor === null) {
      if (activeShapeItem) {
        onUpdateShape({ ...activeShapeItem, fillMode: 'none' });
      } else {
        onChangeShapeDefaults({ fillMode: 'none' });
      }
      return;
    }
    const nextMode: ShapeFillMode = isGradientColor(nextColor) ? 'gradient' : 'solid';
    if (activeShapeItem) {
      onUpdateShape({ ...activeShapeItem, fillMode: nextMode, fillColor: nextColor });
    } else {
      onChangeShapeDefaults({ fillMode: nextMode, fillColor: nextColor });
    }
  };

  const updateShapeStrokeColor = (nextColor: string | null) => {
    if (nextColor === null) {
      if (activeShapeItem) {
        onUpdateShape({ ...activeShapeItem, strokeWidth: 0 });
      } else {
        onChangeShapeDefaults({ strokeWidth: 0 });
      }
      return;
    }
    if (activeShapeItem) {
      onUpdateShape({
        ...activeShapeItem,
        color: nextColor,
        strokeWidth: (activeShapeItem.strokeWidth ?? 2.5) === 0 ? 2 : activeShapeItem.strokeWidth ?? 2.5,
      });
    } else {
      onChangeColor(nextColor);
      if (shapeDefaults.strokeWidth === 0) {
        onChangeShapeDefaults({ strokeWidth: 2 });
      }
    }
  };

  // Text state for a selected text object, editable text shape, or creation defaults
  const currentTextSize = activeTextStyle ? activeTextStyle.fontSize : textDefaults.fontSize;
  const currentTextBold = activeTextStyle
    ? activeTextStyle.fontWeight === 'bold'
    : textDefaults.fontWeight === 'bold';
  const currentTextItalic = activeTextStyle
    ? activeTextStyle.fontStyle === 'italic'
    : textDefaults.fontStyle === 'italic';
  const currentTextAlign = activeTextStyle ? activeTextStyle.align : textDefaults.align;
  const currentTextColor = activeTextStyle ? activeTextStyle.color : color;
  const currentTextBg = activeTextStyle ? activeTextStyle.background : textDefaults.background;
  const currentTextBgColor = activeTextStyle
    ? activeTextStyle.backgroundColor
    : textDefaults.backgroundColor;
  const currentTextBorderEnabled = activeTextStyle
    ? Boolean(activeTextStyle.borderEnabled)
    : Boolean(textDefaults.borderEnabled);
  const currentTextBorderColor =
    (activeTextStyle ? activeTextStyle.borderColor : textDefaults.borderColor) || '#2563EB';
  const currentTextBorderWidth =
    (activeTextStyle ? activeTextStyle.borderWidth : textDefaults.borderWidth) || 2;
  const currentTextShadow = activeTextStyle
    ? Boolean(activeTextStyle.shadowEnabled)
    : Boolean(textDefaults.shadowEnabled);
  const applyTextAppearancePatch = (patch: Partial<TextToolDefaults>) => {
    if (activeTextStyle) {
      updateActiveText(patch);
    } else {
      onChangeTextDefaults(patch);
    }
  };
  const currentImageMask: BoardImageMask =
    selected?.kind === 'image'
      ? selected.item.mask ?? { shape: 'none', feather: 0, radialFade: 0 }
      : { shape: 'none', feather: 0, radialFade: 0 };

  return (
    <div className="fixed top-15 inset-x-3 z-35 flex justify-center pointer-events-none">
      <div
        ref={toolbarRef}
        data-testid="canva-object-toolbar"
        data-toolbar-mode={mode}
        role="toolbar"
        aria-label={t('Thanh tùy chỉnh công cụ và vật thể', 'Canvas options toolbar')}
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto max-w-full bg-white/98 backdrop-blur-sm border border-slate-200 shadow-xl px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-1.5 select-none"
      >
      <span className="font-mono-tech text-[10px] font-bold tracking-[0.16em] px-1.5 py-0.5 bg-[#111827] text-white uppercase shrink-0">
        {badgeLabel}
      </span>

      {/* ═══════════════════ TEXT TOOL & SELECTED TEXT ═══════════════════ */}
      {(mode === 'selected-text' || mode === 'tool-text' || Boolean(activeTextShape)) && (
        <>
          {renderFontDropdown()}

          {/* Font Size */}
          <div className="flex items-center border border-slate-200 bg-slate-50 h-7 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = Math.max(12, currentTextSize - 2);
                if (activeTextStyle) updateActiveText({ fontSize: next });
                else onChangeTextDefaults({ fontSize: next });
              }}
              aria-label={t('Giảm cỡ chữ', 'Decrease font size')}
              className="h-full px-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
            >
              −
            </button>
            <span className="font-numeric text-[11px] font-bold text-[#111827] w-7 text-center">
              {currentTextSize}
            </span>
            <button
              type="button"
              onClick={() => {
                const next = Math.min(96, currentTextSize + 2);
                if (activeTextStyle) updateActiveText({ fontSize: next });
                else onChangeTextDefaults({ fontSize: next });
              }}
              aria-label={t('Tăng cỡ chữ', 'Increase font size')}
              className="h-full px-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
            >
              +
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const nextWeight = currentTextBold ? 'normal' : 'bold';
              if (activeTextStyle) updateActiveText({ fontWeight: nextWeight });
              else onChangeTextDefaults({ fontWeight: nextWeight });
            }}
            aria-label={t('Chữ đậm', 'Bold')}
            title={t('Chữ đậm', 'Bold')}
            className={`h-7 w-7 flex items-center justify-center border transition-colors shrink-0 ${
              currentTextBold
                ? 'bg-[#111827] text-white border-[#111827]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              const nextStyle = currentTextItalic ? 'normal' : 'italic';
              if (activeTextStyle) updateActiveText({ fontStyle: nextStyle });
              else onChangeTextDefaults({ fontStyle: nextStyle });
            }}
            aria-label={t('Chữ nghiêng', 'Italic')}
            title={t('Chữ nghiêng', 'Italic')}
            className={`h-7 w-7 flex items-center justify-center border transition-colors shrink-0 ${
              currentTextItalic
                ? 'bg-[#111827] text-white border-[#111827]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              const nextAlign =
                currentTextAlign === 'left'
                  ? 'center'
                  : currentTextAlign === 'center'
                  ? 'right'
                  : 'left';
              if (activeTextStyle) updateActiveText({ align: nextAlign });
              else onChangeTextDefaults({ align: nextAlign });
            }}
            aria-label={t('Căn lề chữ', 'Text alignment')}
            title={t('Căn lề', 'Align')}
            className="h-7 w-7 flex items-center justify-center border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 shrink-0"
          >
            {currentTextAlign === 'left' ? (
              <AlignLeft className="h-3.5 w-3.5" />
            ) : currentTextAlign === 'center' ? (
              <AlignCenter className="h-3.5 w-3.5" />
            ) : (
              <AlignRight className="h-3.5 w-3.5" />
            )}
          </button>

          {/* Text Color (Solid / Gradient / Custom / Pick) */}
          <ColorPickerPopover
            value={currentTextColor}
            onChange={(next) => {
              if (activeTextStyle) updateActiveText({ color: next });
              else onChangeColor(next);
            }}
            label={t('Màu chữ', 'Text Color')}
            allowGradient
            testId="canva-text-color"
          />

          {/* Text Appearance Controls: Text Fill, Text Outline (Solid/Gradient + Width), Text Shadow & Optional Background — available both when adding text and when editing */}
          <ColorPickerPopover
            value={currentTextBorderColor}
            isNoFill={!currentTextBorderEnabled}
            allowNoFill
            allowGradient
            onSelectNoFill={() => applyTextAppearancePatch({ borderEnabled: false })}
            onChange={(next) =>
              applyTextAppearancePatch({
                borderEnabled: true,
                borderColor: next,
                borderWidth: currentTextBorderWidth || 2,
              })
            }
            label={t('Viền chữ', 'Outline')}
            testId="canva-text-border"
          />

          {currentTextBorderEnabled && (
            <button
              type="button"
              data-testid="canva-text-outline-width"
              onClick={() => {
                const steps = [1, 2, 3, 5];
                const idx = steps.indexOf(currentTextBorderWidth);
                const nextWidth = steps[(idx + 1) % steps.length] ?? 2;
                applyTextAppearancePatch({ borderEnabled: true, borderWidth: nextWidth });
              }}
              title={t('Độ dày viền chữ', 'Text outline width')}
              aria-label={t('Độ dày viền chữ', 'Text outline width')}
              className="h-7 px-2 text-[10.5px] font-mono-tech font-bold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 shrink-0 tabular-nums"
            >
              {currentTextBorderWidth}px
            </button>
          )}

          <button
            type="button"
            data-testid="canva-text-shadow"
            onClick={() => applyTextAppearancePatch({ shadowEnabled: !currentTextShadow })}
            aria-pressed={currentTextShadow}
            title={t('Đổ bóng chữ', 'Text Shadow')}
            className={`h-7 px-2 flex items-center gap-1 text-[11px] font-semibold border transition-colors shrink-0 ${
              currentTextShadow
                ? 'bg-[#111827] text-white border-[#111827]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t('Bóng', 'Shadow')}</span>
          </button>

          <ColorPickerPopover
            value={
              currentTextBg === 'custom'
                ? currentTextBgColor || '#FFFFFF'
                : currentTextBg === 'white'
                ? '#FFFFFF'
                : currentTextBg === 'yellow'
                ? '#FEF08A'
                : currentTextBg === 'blue'
                ? '#EFF6FF'
                : currentTextBg === 'dark'
                ? '#111827'
                : '#FFFFFF'
            }
            isNoFill={currentTextBg === 'none'}
            allowNoFill
            allowGradient
            onSelectNoFill={() =>
              applyTextAppearancePatch({ background: 'none', backgroundColor: undefined })
            }
            onChange={(next) =>
              applyTextAppearancePatch({
                background: 'custom',
                backgroundColor: next,
              })
            }
            label={t('Nền', 'Fill')}
            testId="canva-text-bg"
          />

          {activeTextItem && onConvertTextToShape && activeTextItem.text.trim() && (
            <button
              type="button"
              data-testid="canva-text-convert-shape"
              onClick={() => onConvertTextToShape(activeTextItem)}
              aria-label={t('Chuyển chữ thành lớp hình', 'Convert text to shape layer')}
              title={t('Chuyển chữ thành lớp hình', 'Convert text to shape layer')}
              className="h-7 w-7 flex items-center justify-center border border-[#2563EB] bg-white text-[#2563EB] hover:bg-blue-50 transition-colors shrink-0"
            >
              <Shapes className="h-3.5 w-3.5" />
            </button>
          )}

          {mode === 'tool-text' && (
            <span className="text-[11px] text-slate-500 px-1 hidden md:inline">
              {t('Nhấp lên bảng để thêm chữ', 'Click board to add text')}
            </span>
          )}
        </>
      )}

      {/* ═══════════════════ POWERPOINT-STYLE SHAPE TOOL & SELECTED SHAPE ═══════════════════ */}
      {(mode === 'selected-shape' || mode === 'tool-shape') && !activeTextShape && (
        <>
          {/* Shape Kind Switcher */}
          <div className="flex items-center gap-0.5 bg-slate-50 border border-slate-200 p-0.5 shrink-0">
            {SHAPE_OPTIONS.map((opt) => {
              const active = activeShapeItem
                ? activeShapeItem.kind === opt.id
                : activeShapeKind === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`shape-kind-${opt.id}`}
                  onClick={() => {
                    onSelectShapeKind(opt.id);
                    if (activeShapeItem) {
                      if (opt.id === 'custom') {
                        const fallbackPreset =
                          activeCustomShapePreset === 'freeform'
                            ? 'pentagon'
                            : activeCustomShapePreset;
                        onUpdateShape({
                          ...activeShapeItem,
                          kind: 'custom',
                          customPoints:
                            activeShapeItem.customPoints && activeShapeItem.customPoints.length >= 3
                              ? activeShapeItem.customPoints
                              : CUSTOM_SHAPE_PRESETS[fallbackPreset].points.map((p) => ({ ...p })),
                        });
                      } else {
                        onUpdateShape({ ...activeShapeItem, kind: opt.id });
                      }
                    }
                  }}
                  title={isEn ? opt.en : opt.vi}
                  aria-label={isEn ? opt.en : opt.vi}
                  aria-pressed={active}
                  className={`h-6 w-6 flex items-center justify-center transition-colors ${
                    active
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:bg-slate-200 hover:text-[#111827]'
                  }`}
                >
                  {opt.icon}
                </button>
              );
            })}
          </div>

          {/* Custom Shape Presets & Freeform Mode */}
          {(activeShapeItem ? activeShapeItem.kind === 'custom' : activeShapeKind === 'custom') && (
            <div
              data-testid="custom-shape-presets"
              className="flex items-center gap-0.5 bg-blue-50/70 border border-blue-200 p-0.5 shrink-0"
            >
              {CUSTOM_PRESET_LIST.map((preset) => {
                if (activeShapeItem && preset.id === 'freeform') return null;
                const isActive = !activeShapeItem && activeCustomShapePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`custom-shape-preset-${preset.id}`}
                    onClick={() => {
                      onSelectCustomShapePreset(preset.id);
                      if (activeShapeItem && preset.id !== 'freeform') {
                        onUpdateShape({
                          ...activeShapeItem,
                          kind: 'custom',
                          customPoints: CUSTOM_SHAPE_PRESETS[preset.id].points.map((p) => ({
                            ...p,
                          })),
                        });
                      }
                    }}
                    aria-pressed={isActive}
                    title={
                      preset.id === 'freeform'
                        ? t('Kéo vẽ đường viền tự do để tạo Custom Shape', 'Drag freehand to draw a custom closed shape')
                        : isEn
                        ? preset.en
                        : preset.vi
                    }
                    className={`h-6 px-1.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-700 hover:bg-blue-100 hover:text-[#1D4ED8]'
                    }`}
                  >
                    {isEn ? preset.en : preset.vi}
                  </button>
                );
              })}
            </div>
          )}

          {/* PowerPoint Shape Fill: No Fill / Solid / Gradient / Pick */}
          <ColorPickerPopover
            value={shapeFillColor}
            isNoFill={shapeFillMode === 'none'}
            allowNoFill
            allowGradient
            onSelectNoFill={() => updateShapeFill(null)}
            onChange={(next) => updateShapeFill(next)}
            label={t('Tô nền', 'Fill')}
            testId="canva-shape-fill"
          />

          {/* PowerPoint Shape Border: Color / No Border / Gradient / Pick */}
          <ColorPickerPopover
            value={shapeStrokeColor}
            isNoFill={shapeStrokeWidth === 0}
            allowNoFill
            allowGradient
            onSelectNoFill={() => updateShapeStrokeColor(null)}
            onChange={(next) => updateShapeStrokeColor(next)}
            label={t('Viền', 'Outline')}
            testId="canva-shape-stroke"
          />

          {/* PowerPoint Border Thickness & Dash Style */}
          {renderStrokeStyleControls(
            Math.round(shapeStrokeWidth),
            (w) => {
              if (activeShapeItem) onUpdateShape({ ...activeShapeItem, strokeWidth: w });
              else onChangeShapeDefaults({ strokeWidth: w });
            },
            shapeStrokeStyle,
            (st) => {
              if (activeShapeItem) onUpdateShape({ ...activeShapeItem, strokeStyle: st });
              else onChangeShapeDefaults({ strokeStyle: st });
            }
          )}

          {activeShapeItem && (
            <>
              <button
                type="button"
                data-testid="canva-shadow-btn"
                onClick={() =>
                  onUpdateShape({
                    ...activeShapeItem,
                    shadowEnabled: !activeShapeItem.shadowEnabled,
                  })
                }
                aria-pressed={Boolean(activeShapeItem.shadowEnabled)}
                title={t('Đổ bóng', 'Shadow')}
                className={`h-7 px-2 flex items-center gap-1 text-[11px] font-semibold border transition-colors shrink-0 ${
                  activeShapeItem.shadowEnabled
                    ? 'bg-[#111827] text-white border-[#111827]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{t('Bóng', 'Shadow')}</span>
              </button>

              {activeShapeItem.kind === 'rect' && (
                <button
                  type="button"
                  onClick={() => {
                    const steps = [0, 8, 16, 28];
                    const cur = activeShapeItem.borderRadius ?? 0;
                    const next = steps[(steps.indexOf(cur) + 1) % steps.length] ?? 8;
                    onUpdateShape({ ...activeShapeItem, borderRadius: next });
                  }}
                  title={t('Bo góc', 'Corner radius')}
                  className="h-7 px-2 text-[10.5px] font-mono-tech font-bold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  R:{activeShapeItem.borderRadius ?? 0}
                </button>
              )}
            </>
          )}
        </>
      )}

      {/* ═══════════════════ CONNECTOR (ARROW / LINE) ═══════════════════ */}
      {(mode === 'selected-connector' || mode === 'tool-connector') && (
        <>
          <div className="flex items-center gap-0.5 bg-slate-50 border border-slate-200 p-0.5 shrink-0">
            {(
              [
                {
                  id: 'arrow' as ConnectorKind,
                  label: t('Mũi tên', 'Arrow'),
                  icon: <ArrowUpRight className="h-3.5 w-3.5" />,
                },
                {
                  id: 'line' as ConnectorKind,
                  label: t('Đường thẳng', 'Line'),
                  icon: <Minus className="h-3.5 w-3.5 -rotate-45" />,
                },
              ] as const
            ).map((opt) => {
              const active = activeShapeItem
                ? activeShapeItem.kind === opt.id
                : activeConnectorKind === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSelectConnectorKind(opt.id);
                    if (activeShapeItem) onUpdateShape({ ...activeShapeItem, kind: opt.id });
                  }}
                  className={`h-6 px-2 flex items-center gap-1 text-[11px] font-semibold transition-colors ${
                    active ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <ColorPickerPopover
            value={activeShapeItem ? activeShapeItem.color : color}
            onChange={(next) => {
              if (activeShapeItem) onUpdateShape({ ...activeShapeItem, color: next });
              else onChangeColor(next);
            }}
            label={t('Màu nét', 'Stroke')}
            allowGradient
            testId="canva-connector-color"
          />

          {renderStrokeStyleControls(
            Math.round(activeShapeItem ? activeShapeItem.strokeWidth ?? 3.5 : shapeDefaults.strokeWidth || 3),
            (w) => {
              const safeW = Math.max(1, w);
              if (activeShapeItem) onUpdateShape({ ...activeShapeItem, strokeWidth: safeW });
              else onChangeShapeDefaults({ strokeWidth: safeW });
            },
            activeShapeItem ? activeShapeItem.strokeStyle ?? 'solid' : shapeDefaults.strokeStyle,
            (st) => {
              if (activeShapeItem) onUpdateShape({ ...activeShapeItem, strokeStyle: st });
              else onChangeShapeDefaults({ strokeStyle: st });
            }
          )}
        </>
      )}

      {/* ═══════════════════ PEN / HIGHLIGHTER / GENERAL SETTINGS ═══════════════════ */}
      {(mode === 'tool-pen' || mode === 'tool-settings') && (
        <>
          {mode === 'tool-pen' && renderNormalDrawSubToolSwitcher()}

          {mode === 'tool-pen' && tool === 'highlighter' && (
            <div
              data-testid="marker-blend-mode-switcher"
              className="flex items-center gap-0.5 bg-slate-50 border border-slate-200 p-0.5 shrink-0"
              title={t(
                'Chế độ Marker: Chồng lớp (đậm hơn khi đè nét) hoặc Đều nhau (phẳng đều không đậm chồng)',
                'Marker mode: Layered (darkens on overlap) or Uniform (flat even opacity)'
              )}
            >
              <button
                type="button"
                data-testid="marker-mode-layered-btn"
                onClick={() => onChangeMarkerBlendMode('layered')}
                aria-pressed={markerBlendMode === 'layered'}
                className={`h-6 px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                  markerBlendMode === 'layered'
                    ? 'bg-[#111827] text-white'
                    : 'text-slate-600 hover:bg-slate-200 hover:text-[#111827]'
                }`}
              >
                {t('Chồng lớp', 'Layered')}
              </button>
              <button
                type="button"
                data-testid="marker-mode-uniform-btn"
                onClick={() => onChangeMarkerBlendMode('uniform')}
                aria-pressed={markerBlendMode === 'uniform'}
                className={`h-6 px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                  markerBlendMode === 'uniform'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 hover:bg-slate-200 hover:text-[#111827]'
                }`}
              >
                {t('Đều nhau', 'Uniform')}
              </button>
            </div>
          )}

          <ColorPickerPopover
            value={color}
            onChange={onChangeColor}
            label={t('Màu bút', 'Ink Color')}
            allowGradient
            testId="canva-pen-color"
          />

          <div
            className="flex items-center gap-1.5 px-2 h-7 bg-slate-50 border border-slate-200 shrink-0"
            title={t('Nét bút (px)', 'Stroke width (px)')}
          >
            <span className="text-[10.5px] font-semibold text-slate-500">{t('Nét', 'Size')}</span>
            <input
              type="range"
              aria-label={t('Nét bút', 'Stroke width')}
              min={2}
              max={24}
              value={strokeWidth}
              onChange={(e) => onChangeStrokeWidth(Number(e.target.value))}
              className="w-16 h-1 accent-[#2563EB] cursor-pointer"
            />
            <span className="font-numeric text-[10.5px] font-bold text-[#111827] w-7 text-right">
              {strokeWidth}px
            </span>
          </div>

          <div
            className="flex items-center gap-1.5 px-2 h-7 bg-slate-50 border border-slate-200 shrink-0"
            title={t('Độ mờ (Opacity)', 'Opacity')}
          >
            <span className="font-mono-tech text-[10px] font-semibold text-slate-500">OP</span>
            <input
              type="range"
              data-testid="pen-opacity-slider"
              aria-label={t('Độ mờ nét bút', 'Pen opacity')}
              min={10}
              max={100}
              step={5}
              value={Math.round(penOpacity * 100)}
              onChange={(e) => onChangePenOpacity(Number(e.target.value) / 100)}
              className="w-16 h-1 accent-[#2563EB] cursor-pointer"
            />
            <span className="font-numeric text-[10.5px] font-bold text-[#111827] w-8 text-right">
              {Math.round(penOpacity * 100)}%
            </span>
          </div>

          {/* Stylus Advanced Settings Popover */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'stylus' ? 'none' : 'stylus'))}
              aria-expanded={openMenu === 'stylus'}
              className={`h-7 px-2 flex items-center gap-1 border text-[11px] font-semibold transition-colors ${
                openMenu === 'stylus'
                  ? 'bg-[#111827] text-white border-[#111827]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{t('Bút cảm ứng', 'Stylus')}</span>
            </button>

            {openMenu === 'stylus' && (
              <div
                role="dialog"
                aria-label={t('Cài đặt bút cảm ứng', 'Stylus Settings')}
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute top-full right-0 mt-1.5 z-50 w-64 bg-white border border-slate-200 shadow-2xl p-3 text-[#111827] space-y-2.5"
              >
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-700">{t('Độ nhạy lực nhấn', 'Pressure')}</span>
                    <span className="font-numeric font-bold">
                      {Math.round(stylusConfig.pressureSensitivity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.6}
                    step={0.1}
                    value={stylusConfig.pressureSensitivity}
                    onChange={(e) =>
                      onChangeStylusConfig({
                        ...stylusConfig,
                        pressureSensitivity: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full accent-[#2563EB]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-700">{t('Làm mượt nét', 'Smoothing')}</span>
                    <span className="font-numeric font-bold">
                      {Math.round(stylusConfig.smoothing * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.8}
                    step={0.05}
                    value={stylusConfig.smoothing}
                    onChange={(e) =>
                      onChangeStylusConfig({
                        ...stylusConfig,
                        smoothing: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full accent-[#2563EB]"
                  />
                </div>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={stylusConfig.stylusModeEnabled}
                  onClick={() =>
                    onChangeStylusConfig({
                      ...stylusConfig,
                      stylusModeEnabled: !stylusConfig.stylusModeEnabled,
                    })
                  }
                  className="w-full flex items-center justify-between gap-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-2.5 py-1.5 text-left"
                >
                  <span className="text-[11px] font-semibold">{t('Chế độ bút cảm ứng', 'Stylus Mode')}</span>
                  <span
                    className={`h-4 w-4 flex items-center justify-center border ${
                      stylusConfig.stylusModeEnabled
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-white border-slate-300 text-transparent'
                    }`}
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                </button>
                <LivePressureMeter
                  channel={livePressureChannel}
                  enabled={stylusConfig.stylusModeEnabled}
                />
              </div>
            )}
          </div>
        </>
      )}

      {/* ═══════════════════ SELECTED IMAGE ═══════════════════ */}
      {mode === 'selected-image' && selected?.kind === 'image' && (
        <>
          {canContinueProArtwork && onContinueProArtwork && (
            <button
              type="button"
              data-testid="canva-img-continue-pro"
              onClick={() => onContinueProArtwork(selected.item)}
              title={t('Mở lại Anva Studio để vẽ tiếp tranh này', 'Reopen in Anva Studio to continue drawing')}
              className="h-7 px-2.5 flex items-center gap-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white border border-[#1D4ED8] text-[11px] font-semibold transition-colors shrink-0"
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>{t('Vẽ tiếp Studio', 'Continue Studio')}</span>
            </button>
          )}
          <div className="relative shrink-0">
            <button
              type="button"
              data-testid="canva-img-mask-trigger"
              onClick={() => setOpenMenu((current) => current === 'mask' ? 'none' : 'mask')}
              aria-label={t('Mặt nạ ảnh', 'Image mask')}
              aria-expanded={openMenu === 'mask'}
              title={t('Mặt nạ ảnh', 'Image mask')}
              className={`h-7 w-7 flex items-center justify-center border transition-colors ${
                currentImageMask.shape !== 'none' || openMenu === 'mask'
                  ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB]'
              }`}
            >
              <Crop className="h-3.5 w-3.5" />
            </button>
            {openMenu === 'mask' && (
              <div
                data-testid="canva-img-mask-popover"
                className="absolute top-full right-0 mt-1.5 w-56 border border-[#2563EB] bg-white shadow-xl p-2.5 z-50"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="mb-2 font-mono-tech text-[9px] font-bold tracking-[0.14em] text-slate-500 uppercase">
                  {t('MẶT NẠ', 'MASK')}
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {IMAGE_MASK_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      data-testid={`canva-img-mask-${option.id}`}
                      onClick={() => onUpdateImage({
                        ...selected.item,
                        mask: { ...currentImageMask, shape: option.id },
                      })}
                      aria-label={option.label}
                      aria-pressed={currentImageMask.shape === option.id}
                      title={option.label}
                      className={`h-8 w-8 flex items-center justify-center border transition-colors ${
                        currentImageMask.shape === option.id
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-slate-200 text-slate-600 hover:border-[#2563EB] hover:bg-blue-50'
                      }`}
                    >
                      {option.icon}
                    </button>
                  ))}
                </div>
                <label className="mt-3 block text-[10px] font-semibold text-slate-700">
                  <span className="flex items-center justify-between">
                    <span>{t('Mềm mép', 'Feather')}</span>
                    <span className="font-mono-tech tabular-nums">{currentImageMask.feather}px</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    step={1}
                    value={currentImageMask.feather}
                    aria-label={t('Làm mềm mép mặt nạ', 'Mask edge feather')}
                    onChange={(e) => onUpdateImage({
                      ...selected.item,
                      mask: { ...currentImageMask, feather: Number(e.target.value) },
                    })}
                    className="mt-1 w-full accent-[#2563EB]"
                  />
                </label>
                <label className="mt-2 block text-[10px] font-semibold text-slate-700">
                  <span className="flex items-center justify-between">
                    <span>{t('Mờ từ tâm', 'Radial fade')}</span>
                    <span className="font-mono-tech tabular-nums">{currentImageMask.radialFade}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={currentImageMask.radialFade}
                    aria-label={t('Mờ từ tâm ra ngoài', 'Radial fade strength')}
                    onChange={(e) => onUpdateImage({
                      ...selected.item,
                      mask: { ...currentImageMask, radialFade: Number(e.target.value) },
                    })}
                    className="mt-1 w-full accent-[#2563EB]"
                  />
                </label>
              </div>
            )}
          </div>
          <ColorPickerPopover
            value={selected.item.borderColor || '#2563EB'}
            isNoFill={!selected.item.borderEnabled}
            allowNoFill
            allowGradient={false}
            onSelectNoFill={() => onUpdateImage({ ...selected.item, borderEnabled: false })}
            onChange={(next) =>
              onUpdateImage({
                ...selected.item,
                borderEnabled: true,
                borderColor: next,
                borderWidth: selected.item.borderWidth || 2,
              })
            }
            label={t('Viền', 'Border')}
            testId="canva-img-border"
          />
          <button
            type="button"
            onClick={() =>
              onUpdateImage({ ...selected.item, shadowEnabled: !selected.item.shadowEnabled })
            }
            aria-pressed={Boolean(selected.item.shadowEnabled)}
            className={`h-7 px-2 flex items-center gap-1 text-[11px] font-semibold border transition-colors shrink-0 ${
              selected.item.shadowEnabled
                ? 'bg-[#111827] text-white border-[#111827]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t('Bóng', 'Shadow')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const steps = [0, 8, 16, 28];
              const cur = selected.item.borderRadius ?? 0;
              const next = steps[(steps.indexOf(cur) + 1) % steps.length] ?? 8;
              onUpdateImage({ ...selected.item, borderRadius: next });
            }}
            className="h-7 px-2 text-[10.5px] font-mono-tech font-bold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 shrink-0"
          >
            R:{selected.item.borderRadius ?? 0}
          </button>
        </>
      )}

      {/* ═══════════════════ ERASER TOOL (PRESETS + SIZE SLIDER) ═══════════════════ */}
      {mode === 'tool-eraser' && (
        <>
          {renderNormalDrawSubToolSwitcher()}
          <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 px-1 shrink-0">
            <Eraser className="h-3.5 w-3.5 text-[#2563EB]" />
            <span>{t('Cỡ tẩy', 'Eraser size')}</span>
          </span>
          <div className="flex items-center gap-0.5 bg-slate-50 border border-slate-200 p-0.5 shrink-0">
            {ANVA_CONFIG.roomTools.eraserPresets.map((preset, idx) => {
              const label = idx === 0 ? 'S' : idx === 1 ? 'M' : 'L';
              const active = eraserSize === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  data-testid={`eraser-preset-${label.toLowerCase()}`}
                  onClick={() => onChangeEraserSize(preset)}
                  aria-pressed={active}
                  title={`${label} (${preset}px)`}
                  className={`h-6 px-2 text-[11px] font-mono-tech font-bold transition-colors ${
                    active
                      ? 'bg-[#111827] text-white'
                      : 'text-slate-600 hover:bg-slate-200 hover:text-[#111827]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 px-2 h-7 bg-slate-50 border border-slate-200 shrink-0">
            <input
              type="range"
              data-testid="eraser-size-slider"
              aria-label={t('Kích thước đầu tẩy', 'Eraser brush size')}
              min={ANVA_CONFIG.roomTools.eraserMinSize}
              max={ANVA_CONFIG.roomTools.eraserMaxSize}
              step={1}
              value={eraserSize}
              onChange={(e) => onChangeEraserSize(Number(e.target.value))}
              className="w-20 h-1 accent-[#2563EB] cursor-pointer"
            />
            <span
              data-testid="eraser-size-readout"
              className="font-numeric text-[10.5px] font-bold text-[#111827] w-8 text-right tabular-nums"
            >
              {eraserSize}px
            </span>
          </div>
          <span className="text-[11px] text-slate-500 px-1 hidden md:inline">
            {t(
              'Tẩy từng pixel · Cuộn chuột đổi cỡ (tối thiểu 1px)',
              'Pixel-by-pixel eraser · Scroll wheel to resize (min 1px)'
            )}
          </span>
        </>
      )}

      {/* ═══════════════════ SELECTED STROKE / AUTO-GROUPED STROKES ═══════════════════ */}
      {mode === 'selected-stroke' && selected?.kind === 'stroke' && (
        <span className="text-[11px] font-semibold text-slate-700 px-1.5">
          {selected.groupIds.length > 1
            ? t(
                `Đã chọn nhóm ${selected.groupIds.length} nét vẽ liên tiếp — Kéo để di chuyển hoặc nhấn Delete để xóa`,
                `Selected ${selected.groupIds.length} grouped strokes — Drag to move or press Delete`
              )
            : t('Đã chọn nét vẽ — Kéo để di chuyển hoặc nhấn Delete để xóa', 'Stroke selected — Drag to move or press Delete')}
        </span>
      )}

      {/* ═══════════════════ BARRIER ("KẾT GIỚI") TOOL & SELECTED BARRIER ═══════════════════ */}
      {(mode === 'selected-barrier' || mode === 'tool-barrier') && (
        <>
          <span className="flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] px-1">
            <Shield className="h-3.5 w-3.5" />
            <span>
              {mode === 'selected-barrier'
                ? t('Kết giới bảo vệ (Ẩn mặc định)', 'Protected Barrier (Hidden by default)')
                : t(
                    'Kéo để tạo kết giới (Tối đa 1 vùng/người)',
                    'Drag to create barrier (Max 1 per user)'
                  )}
            </span>
          </span>
          <ColorPickerPopover
            value={
              selected?.kind === 'barrier' ? selected.item.color || '#2563EB' : color
            }
            onChange={(next) => {
              if (selected?.kind === 'barrier') {
                onUpdateBarrier({ ...selected.item, color: next });
              } else {
                onChangeColor(next);
              }
            }}
            label={t('Màu kết giới', 'Barrier Color')}
            allowGradient={false}
            testId="canva-barrier-color"
          />
        </>
      )}

      {/* SHARED OPACITY SLIDER FOR SELECTED OBJECTS */}
      {selected && selected.kind !== 'stroke' && (
        <div
          className="flex items-center gap-1.5 px-1.5 h-7 bg-slate-50 border border-slate-200 shrink-0"
          title={t('Độ mờ (Opacity)', 'Opacity')}
        >
          <span className="font-mono-tech text-[10px] font-semibold text-slate-500">OP</span>
          <input
            type="range"
            data-testid="canva-opacity-slider"
            aria-label={t('Độ mờ vật thể', 'Object opacity')}
            min={10}
            max={100}
            step={5}
            value={Math.round((selected.item.opacity ?? 1) * 100)}
            onChange={(e) => {
              const op = Number(e.target.value) / 100;
              if (selected.kind === 'text') onUpdateText({ ...selected.item, opacity: op });
              else if (selected.kind === 'image') onUpdateImage({ ...selected.item, opacity: op });
              else if (selected.kind === 'shape') onUpdateShape({ ...selected.item, opacity: op });
              else if (selected.kind === 'barrier')
                onUpdateBarrier({ ...selected.item, opacity: op });
            }}
            className="w-14 h-1 accent-[#2563EB] cursor-pointer"
          />
          <span className="font-numeric text-[10.5px] font-bold text-[#111827] w-8 text-right">
            {Math.round((selected.item.opacity ?? 1) * 100)}%
          </span>
        </div>
      )}

      <div className="h-5 w-px bg-slate-200 shrink-0" />

      {/* GLOBAL LAYER + CHARACTER LAYER DROPDOWN */}
      {renderLayerDropdown()}

      {/* DUPLICATE / DELETE / CLOSE */}
      {selected && (
        <>
          {selected.kind === 'text' && (
            <button
              type="button"
              onClick={() => onDuplicateText(selected.item)}
              title={t('Nhân bản khung chữ', 'Duplicate text')}
              aria-label={t('Nhân bản khung chữ', 'Duplicate text')}
              className="h-7 w-7 flex items-center justify-center text-slate-700 hover:bg-slate-100 shrink-0"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            data-testid="canva-delete-btn"
            onClick={handleDeleteSelected}
            title={t('Xóa vật thể', 'Delete object')}
            aria-label={t('Xóa vật thể', 'Delete object')}
            className="h-7 w-7 flex items-center justify-center text-red-600 hover:bg-red-50 shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </>
      )}

      {(selected || showSettingsBar) && (
        <button
          type="button"
          onClick={onClose}
          title={t('Đóng thanh tùy chỉnh', 'Close toolbar')}
          aria-label={t('Đóng thanh tùy chỉnh', 'Close toolbar')}
          className="h-7 w-7 flex items-center justify-center text-slate-400 hover:text-slate-700 shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      </div>
    </div>
  );
};
