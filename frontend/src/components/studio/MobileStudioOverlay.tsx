import React, { useState } from 'react';
import {
  Blend,
  Brush,
  Check,
  Circle,
  Eraser,
  FlipHorizontal2,
  Hand,
  Lasso,
  Layers,
  Lock,
  Minus,
  Monitor,
  Move,
  PaintBucket,
  PenTool,
  Pipette,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Share2,
  Sliders,
  Sparkles,
  Square,
  Undo2,
  Unlock,
  Wand2,
  Waves,
  X,
} from 'lucide-react';
import type { StudioBrushPreset } from '../../services/proStudioAssets';
import type { BrushOverrideSettings } from '../../studio/brushEngines';
import type { ProRulerKind, ProRulerState, StabilizerMode } from '../../utils/ibisStudioTools';
import {
  PRO_STUDIO_MAX_SIZE,
  PRO_STUDIO_MIN_SIZE,
  type ProToolId,
} from '../../utils/proStudioLogic';

export type MobileSheetTab = 'none' | 'tools' | 'brushes' | 'brushSettings' | 'color' | 'layers' | 'filters';

interface MobileStudioOverlayProps {
  activeTool: ProToolId;
  activePreset: StudioBrushPreset;
  brushOverrides: BrushOverrideSettings;
  fgColor: string;
  transparentPaintMode: boolean;
  canUndo: boolean;
  canRedo: boolean;
  layerCount: number;
  activeLayerName?: string;
  activeLayerHidden?: boolean;
  activeLayerLocked?: boolean;
  saveStatus?: 'saved' | 'saving' | 'unsaved';
  roomId?: string;
  isDrawingStroke: boolean;
  stabilizer: number;
  stabilizerMode: StabilizerMode;
  ruler: ProRulerState;
  stylusOnly: boolean;
  fillUseReference: boolean;
  fillExpandPx: number;
  fillGapClosePx: number;
  fillTolerance: number;
  darkTheme: boolean;
  editingArtwork: boolean;
  eyedropLoupe: { clientX: number; clientY: number; hex: string } | null;
  onUndo: () => void;
  onRedo: () => void;
  onSelectTool: (tool: ProToolId) => void;
  onChangeBrushOverrides: (patch: Partial<BrushOverrideSettings>) => void;
  onChangeStabilizer: (value: number) => void;
  onChangeStabilizerMode: (mode: StabilizerMode) => void;
  onToggleForceFade: () => void;
  onChangeRulerKind: (kind: ProRulerKind) => void;
  onToggleRulerLock: () => void;
  onToggleStylusOnly: () => void;
  onChangeFillUseReference: (val: boolean) => void;
  onChangeFillExpandPx: (val: number) => void;
  onChangeFillGapClosePx: (val: number) => void;
  onChangeFillTolerance: (val: number) => void;
  onFlipHorizontal: () => void;
  onResetView: () => void;
  onSwitchToPc: () => void;
  onSaveProjectNow?: () => void;
  onSaveToBoard: () => void;
  onExit: () => void;
  renderBrushesPanel: () => React.ReactNode;
  renderBrushSettingsPanel: () => React.ReactNode;
  renderColorPanel: () => React.ReactNode;
  renderLayersPanel: (tab: 'layers' | 'filters') => React.ReactNode;
}

const MOBILE_TOOLS: Array<{ id: ProToolId; label: string; icon: React.ReactNode }> = [
  { id: 'brush', label: 'Cọ vẽ', icon: <Brush className="h-4 w-4" /> },
  { id: 'ink', label: 'Bút G', icon: <PenTool className="h-4 w-4" /> },
  { id: 'eraser', label: 'Tẩy', icon: <Eraser className="h-4 w-4" /> },
  { id: 'smudge', label: 'Hòa màu', icon: <Blend className="h-4 w-4" /> },
  { id: 'liquify', label: 'Liquify', icon: <Waves className="h-4 w-4" /> },
  { id: 'fill', label: 'Thùng sơn', icon: <PaintBucket className="h-4 w-4" /> },
  { id: 'lassoFill', label: 'Tô Lasso', icon: <Sparkles className="h-4 w-4" /> },
  { id: 'encloseFill', label: 'Khoanh tô', icon: <Wand2 className="h-4 w-4" /> },
  { id: 'selectLasso', label: 'Chọn Lasso', icon: <Lasso className="h-4 w-4" /> },
  { id: 'selectRect', label: 'Chọn ô', icon: <Square className="h-4 w-4" /> },
  { id: 'transform', label: 'Biến đổi', icon: <Move className="h-4 w-4" /> },
  { id: 'eyedropper', label: 'Hút màu', icon: <Pipette className="h-4 w-4" /> },
  { id: 'shapeLine', label: 'Đường thẳng', icon: <Minus className="h-4 w-4 -rotate-45" /> },
  { id: 'shapeEllipse', label: 'Hình elip', icon: <Circle className="h-4 w-4" /> },
  { id: 'hand', label: 'Kéo khung', icon: <Hand className="h-4 w-4" /> },
];

export const MobileStudioOverlay: React.FC<MobileStudioOverlayProps> = ({
  activeTool,
  activePreset,
  brushOverrides,
  fgColor,
  transparentPaintMode,
  canUndo,
  canRedo,
  layerCount,
  activeLayerName = 'Layer',
  activeLayerHidden = false,
  activeLayerLocked = false,
  saveStatus = 'saved',
  roomId = 'ANVA-PUBLIC',
  isDrawingStroke,
  stabilizer,
  stabilizerMode,
  ruler,
  stylusOnly,
  fillUseReference,
  fillExpandPx,
  fillGapClosePx,
  fillTolerance,
  darkTheme,
  editingArtwork,
  eyedropLoupe,
  onUndo,
  onRedo,
  onSelectTool,
  onChangeBrushOverrides,
  onChangeStabilizer,
  onChangeStabilizerMode,
  onToggleForceFade,
  onChangeRulerKind,
  onToggleRulerLock,
  onToggleStylusOnly,
  onChangeFillUseReference,
  onChangeFillExpandPx,
  onChangeFillGapClosePx,
  onChangeFillTolerance,
  onFlipHorizontal,
  onResetView,
  onSwitchToPc,
  onSaveProjectNow,
  onSaveToBoard,
  onExit,
  renderBrushesPanel,
  renderBrushSettingsPanel,
  renderColorPanel,
  renderLayersPanel,
}) => {
  const [sheet, setSheet] = useState<MobileSheetTab>('none');
  const [showStabPopover, setShowStabPopover] = useState(false);
  const [showRulerPopover, setShowRulerPopover] = useState(false);

  const surface = darkTheme
    ? 'bg-[#1e2128]/95 border-slate-700 text-slate-100'
    : 'bg-white/95 border-slate-200 text-[#111827]';

  const forceFadeActive = brushOverrides.taperMode !== 'Off';
  const chromeFadeClass = isDrawingStroke
    ? 'opacity-0 pointer-events-none'
    : 'opacity-100 pointer-events-auto';

  const isEraser = activeTool === 'eraser' || transparentPaintMode;
  const activeToolMeta = MOBILE_TOOLS.find((t) => t.id === activeTool);
  const isSpecialTool =
    activeTool !== 'brush' && activeTool !== 'ink' && activeTool !== 'eraser' && Boolean(activeToolMeta);

  const toggleSheet = (next: MobileSheetTab) => {
    setShowStabPopover(false);
    setShowRulerPopover(false);
    setSheet((curr) => (curr === next ? 'none' : next));
  };

  return (
    <>
      {/* 1. COMPACT TOP BAR */}
      <div
        data-testid="anva-mobile-studio-topbar"
        data-studio-ui="true"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerMove={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        className={`fixed top-0 inset-x-0 z-40 h-11 px-2 border-b backdrop-blur-sm flex items-center justify-between gap-1 transition-opacity duration-150 ${surface} ${chromeFadeClass}`}
      >
        <div className="flex items-center gap-1 min-w-0">
          <span className="hidden xs:inline-flex items-center px-1.5 py-0.5 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider bg-[#EFF6FF] border border-[#93C5FD] text-[#1D4ED8] shrink-0">
            Mobile Studio
          </span>
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Hoàn tác (2 ngón chạm)"
            className="h-8 w-8 flex items-center justify-center border border-transparent hover:border-slate-300 disabled:opacity-30 shrink-0 cursor-pointer"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Làm lại (3 ngón chạm)"
            className="h-8 w-8 flex items-center justify-center border border-transparent hover:border-slate-300 disabled:opacity-30 shrink-0 cursor-pointer"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Force Fade (taperMode) */}
          <button
            type="button"
            data-testid="mobile-force-fade-btn"
            onClick={onToggleForceFade}
            title="Force Fade: Vút nhọn đầu & cuối nét khi vẽ bằng tay"
            className={`h-8 px-1.5 border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              forceFadeActive
                ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                : darkTheme
                ? 'bg-slate-800 border-slate-700 text-slate-300'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Vút nét</span>
          </button>

          {/* Stabilizer & Pull-String Popover */}
          <div className="relative">
            <button
              type="button"
              data-testid="mobile-stabilizer-btn"
              onClick={() => {
                setShowRulerPopover(false);
                setShowStabPopover((v) => !v);
              }}
              title="Ổn định nét / Dây kéo & Chống chạm nhầm"
              className={`h-8 px-1.5 border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                stabilizerMode === 'string' || stylusOnly || showStabPopover
                  ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
                  : darkTheme
                  ? 'bg-slate-800 border-slate-700 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span className="font-mono-tech text-[10px] tabular-nums">
                {Math.round(stabilizer * 100)}
              </span>
            </button>

            {showStabPopover && (
              <div
                className={`absolute right-0 top-10 w-64 p-3 border shadow-xl space-y-2.5 z-50 ${surface}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Ổn định nét (Stabilizer)</span>
                  <span className="font-mono-tech text-[11px] font-semibold text-[#2563EB] tabular-nums">
                    {Math.round(stabilizer * 100)}%
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => onChangeStabilizerMode('smooth')}
                    className={`h-7 border font-semibold cursor-pointer ${
                      stabilizerMode === 'smooth'
                        ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    Mượt (EMA)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeStabilizerMode('string')}
                    className={`h-7 border font-semibold cursor-pointer ${
                      stabilizerMode === 'string'
                        ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    Dây kéo
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(stabilizer * 100)}
                  onChange={(e) => onChangeStabilizer(Number(e.target.value) / 100)}
                  className="w-full h-1.5 accent-[#2563EB]"
                />
                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-[11px]">
                  <span>Chỉ bút cảm ứng (Palm Rejection)</span>
                  <button
                    type="button"
                    data-testid="mobile-stylus-only-toggle"
                    onClick={onToggleStylusOnly}
                    className={`h-6 px-2 border font-semibold cursor-pointer ${
                      stylusOnly
                        ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                        : 'border-slate-300 text-slate-600'
                    }`}
                  >
                    {stylusOnly ? 'BẬT' : 'TẮT'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Magnetic Ruler Popover */}
          <div className="relative">
            <button
              type="button"
              data-testid="mobile-ruler-btn"
              onClick={() => {
                setShowStabPopover(false);
                setShowRulerPopover((v) => !v);
              }}
              title="Thước nam châm"
              className={`h-8 w-8 border flex items-center justify-center cursor-pointer ${
                ruler.kind !== 'none' || showRulerPopover
                  ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                  : darkTheme
                  ? 'bg-slate-800 border-slate-700 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
            </button>

            {showRulerPopover && (
              <div
                className={`absolute right-0 top-10 w-52 p-2.5 border shadow-xl space-y-1.5 z-50 ${surface}`}
              >
                <div className="text-[11px] font-bold mb-1">Thước nam châm</div>
                {(
                  [
                    { id: 'none', label: 'Tắt thước' },
                    { id: 'straight', label: 'Thước thẳng' },
                    { id: 'circle', label: 'Thước tròn / Elip' },
                    { id: 'radial', label: 'Tia tụ điểm (Speedline)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onChangeRulerKind(item.id);
                      setShowRulerPopover(false);
                    }}
                    className={`w-full h-7 px-2 text-left text-[11px] font-semibold border cursor-pointer ${
                      ruler.kind === item.id
                        ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                        : darkTheme
                        ? 'border-slate-700 hover:bg-slate-800'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                {ruler.kind !== 'none' && (
                  <button
                    type="button"
                    onClick={onToggleRulerLock}
                    className="w-full h-7 px-2 text-[11px] font-semibold border border-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {ruler.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    {ruler.locked ? 'Mở khóa vị trí thước' : 'Khóa vị trí thước'}
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="mobile-switch-to-pc-btn"
            onClick={onSwitchToPc}
            title="Chuyển sang Anva Studio (PC)"
            className={`h-8 w-8 border flex items-center justify-center cursor-pointer ${
              darkTheme ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
          </button>

          {onSaveProjectNow && (
            <button
              type="button"
              data-testid="mobile-save-draft-btn"
              onClick={onSaveProjectNow}
              title={
                saveStatus === 'saved'
                  ? 'Dự án đã lưu nháp (giữ nguyên các lớp)'
                  : saveStatus === 'saving'
                  ? 'Đang lưu nháp...'
                  : 'Chưa lưu — bấm để lưu nháp dự án'
              }
              className={`relative h-8 w-8 border flex items-center justify-center cursor-pointer ${
                darkTheme ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              <span
                className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${
                  saveStatus === 'saved'
                    ? 'bg-emerald-500'
                    : saveStatus === 'saving'
                    ? 'bg-[#2563EB] animate-pulse'
                    : 'bg-amber-500'
                }`}
              />
            </button>
          )}

          <button
            type="button"
            data-testid="mobile-publish-board-btn"
            onClick={onSaveToBoard}
            title={editingArtwork ? `Cập nhật tranh lên bảng ${roomId}` : `Đưa tranh lên bảng ${roomId}`}
            className="h-8 px-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{editingArtwork ? 'Cập nhật' : 'Lên bảng'}</span>
          </button>

          <button
            type="button"
            onClick={onExit}
            title="Thoát Anva Mobile Studio"
            className="h-8 w-8 flex items-center justify-center text-rose-500 hover:bg-rose-500/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 1B. ACTIVE LAYER & TOOL READOUT CHIP */}
      {!isDrawingStroke && activeTool !== 'fill' && (
        <button
          type="button"
          data-studio-ui="true"
          data-testid="mobile-active-status-chip"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => toggleSheet('layers')}
          className={`fixed top-12 left-1/2 -translate-x-1/2 z-30 h-6 px-2.5 border shadow-sm backdrop-blur-sm flex items-center gap-1.5 text-[10px] font-semibold cursor-pointer ${
            activeLayerHidden || activeLayerLocked
              ? 'bg-amber-50/95 border-amber-400 text-amber-800'
              : surface
          }`}
        >
          <span className="truncate max-w-[110px]">
            {isSpecialTool ? activeToolMeta!.label : activePreset.nameVi}
          </span>
          <span className="font-mono-tech text-[#2563EB] tabular-nums">
            {Math.round(brushOverrides.size)}px · {Math.round(brushOverrides.opacity * 100)}%
          </span>
          <span className="text-slate-300">|</span>
          <span className="truncate max-w-[90px]">
            Lớp: {activeLayerName}
            {activeLayerHidden ? ' (Ẩn)' : activeLayerLocked ? ' (Khóa)' : ''}
          </span>
        </button>
      )}

      {/* 2. CONTEXTUAL FILL OPTIONS STRIP */}
      {activeTool === 'fill' && !isDrawingStroke && (
        <div
          data-studio-ui="true"
          onPointerDown={(e) => e.stopPropagation()}
          className={`fixed top-12 left-1/2 -translate-x-1/2 z-30 max-w-[96vw] px-2.5 py-1.5 border shadow-md backdrop-blur-sm flex items-center gap-2 text-[10.5px] overflow-x-auto [scrollbar-width:none] ${surface}`}
        >
          <button
            type="button"
            onClick={() => onChangeFillUseReference(!fillUseReference)}
            className={`h-6 px-2 border font-semibold whitespace-nowrap cursor-pointer ${
              fillUseReference
                ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                : 'border-slate-300 text-slate-600'
            }`}
          >
            Layer tham chiếu
          </button>
          <label className="flex items-center gap-1 whitespace-nowrap">
            <span>Mở rộng</span>
            <select
              value={fillExpandPx}
              onChange={(e) => onChangeFillExpandPx(Number(e.target.value))}
              className="h-6 px-1 border border-slate-300 bg-white text-[#111827] font-mono-tech text-[10px]"
            >
              {[0, 1, 2, 3, 4].map((v) => (
                <option key={v} value={v}>
                  {v}px
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 whitespace-nowrap">
            <span>Bịt khe</span>
            <select
              value={fillGapClosePx}
              onChange={(e) => onChangeFillGapClosePx(Number(e.target.value))}
              className="h-6 px-1 border border-slate-300 bg-white text-[#111827] font-mono-tech text-[10px]"
            >
              {[0, 1, 2, 3, 4].map((v) => (
                <option key={v} value={v}>
                  {v}px
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 whitespace-nowrap">
            <span>Dung sai</span>
            <input
              type="range"
              min={4}
              max={120}
              value={fillTolerance}
              onChange={(e) => onChangeFillTolerance(Number(e.target.value))}
              className="w-16 accent-[#2563EB]"
            />
          </label>
        </div>
      )}

      {/* 3. LEFT-EDGE VERTICAL THUMB SLIDERS (SIZE & OPACITY) */}
      <div
        data-studio-ui="true"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerMove={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        className={`fixed left-2 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-2.5 p-1.5 border shadow-lg backdrop-blur-sm transition-opacity duration-150 ${surface} ${chromeFadeClass}`}
      >
        <div className="flex flex-col items-center gap-1">
          <span className="font-mono-tech text-[9.5px] font-bold text-[#2563EB] tabular-nums">
            {Math.round(brushOverrides.size)}
          </span>
          <div className="h-24 w-6 flex items-center justify-center">
            <input
              type="range"
              aria-label="Cỡ cọ"
              min={PRO_STUDIO_MIN_SIZE}
              max={PRO_STUDIO_MAX_SIZE}
              value={Math.round(brushOverrides.size)}
              onChange={(e) => onChangeBrushOverrides({ size: Number(e.target.value) })}
              style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
              className="h-24 w-1.5 accent-[#2563EB] cursor-pointer"
            />
          </div>
          <span className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
            Cỡ
          </span>
        </div>

        <div className="w-5 h-px bg-slate-200 dark:bg-slate-700" />

        <div className="flex flex-col items-center gap-1">
          <span className="font-mono-tech text-[9.5px] font-bold text-[#111827] dark:text-slate-200 tabular-nums">
            {Math.round(brushOverrides.opacity * 100)}%
          </span>
          <div className="h-20 w-6 flex items-center justify-center">
            <input
              type="range"
              aria-label="Độ mờ"
              min={5}
              max={100}
              value={Math.round(brushOverrides.opacity * 100)}
              onChange={(e) => onChangeBrushOverrides({ opacity: Number(e.target.value) / 100 })}
              style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
              className="h-20 w-1.5 accent-[#111827] cursor-pointer"
            />
          </div>
          <span className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-500">
            Mờ
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelectTool('eyedropper')}
          title="Hút màu (hoặc giữ 1 ngón trên canvas)"
          className={`h-7 w-7 border flex items-center justify-center cursor-pointer ${
            activeTool === 'eyedropper'
              ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
              : 'border-slate-200 hover:border-[#93C5FD]'
          }`}
        >
          <Pipette className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 4. SLIDE-UP BOTTOM SHEET DRAWER */}
      {sheet !== 'none' && (
        <div
          data-studio-ui="true"
          data-testid={`mobile-sheet-${sheet}`}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className={`fixed inset-x-0 bottom-14 z-40 max-h-[60vh] flex flex-col border-t shadow-2xl backdrop-blur-md ${surface}`}
        >
          <div className="h-9 px-3 border-b border-slate-200/80 dark:border-slate-700 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              {sheet === 'tools' && 'Công cụ Anva Mobile Studio'}
              {(sheet === 'brushes' || sheet === 'brushSettings') && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSheet('brushes')}
                    className={`px-2 py-0.5 border text-[11px] font-semibold cursor-pointer ${
                      sheet === 'brushes' ? 'bg-[#2563EB] border-[#1D4ED8] text-white' : 'border-slate-200'
                    }`}
                  >
                    Kho cọ ({activePreset.nameVi})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheet('brushSettings')}
                    className={`px-2 py-0.5 border text-[11px] font-semibold cursor-pointer ${
                      sheet === 'brushSettings' ? 'bg-[#2563EB] border-[#1D4ED8] text-white' : 'border-slate-200'
                    }`}
                  >
                    Tùy chỉnh
                  </button>
                </div>
              )}
              {sheet === 'color' && 'Bảng màu'}
              {(sheet === 'layers' || sheet === 'filters') && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSheet('layers')}
                    className={`px-2 py-0.5 border text-[11px] font-semibold cursor-pointer ${
                      sheet === 'layers' ? 'bg-[#2563EB] border-[#1D4ED8] text-white' : 'border-slate-200'
                    }`}
                  >
                    Layer ({layerCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheet('filters')}
                    className={`px-2 py-0.5 border text-[11px] font-semibold cursor-pointer ${
                      sheet === 'filters' ? 'bg-[#2563EB] border-[#1D4ED8] text-white' : 'border-slate-200'
                    }`}
                  >
                    Bộ lọc fx
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSheet('none')}
              className="h-7 w-7 flex items-center justify-center border border-transparent hover:border-slate-300 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
            {sheet === 'tools' && (
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {MOBILE_TOOLS.map((t) => {
                  const active = activeTool === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onSelectTool(t.id);
                        setSheet('none');
                      }}
                      className={`h-14 border flex flex-col items-center justify-center gap-1 text-[10.5px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                          : darkTheme
                          ? 'bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      {t.icon}
                      <span className="truncate max-w-full px-1">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {sheet === 'brushes' && renderBrushesPanel()}
            {sheet === 'brushSettings' && renderBrushSettingsPanel()}
            {sheet === 'color' && renderColorPanel()}
            {sheet === 'layers' && renderLayersPanel('layers')}
            {sheet === 'filters' && renderLayersPanel('filters')}
          </div>
        </div>
      )}

      {/* 5. BOTTOM SINGLE-ROW TOOLBAR (ibisPaint X workflow) */}
      <div
        data-testid="anva-mobile-studio-bottombar"
        data-studio-ui="true"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerMove={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        className={`fixed bottom-0 inset-x-0 z-40 h-14 px-2 pb-[env(safe-area-inset-bottom)] border-t backdrop-blur-sm flex items-center justify-around gap-1 transition-opacity duration-150 ${surface} ${chromeFadeClass}`}
      >
        {/* 1-tap Brush <-> Eraser toggle */}
        <button
          type="button"
          data-testid="mobile-brush-eraser-toggle"
          onClick={() => onSelectTool(isEraser ? 'brush' : 'eraser')}
          className={`h-10 min-w-[54px] px-2 border flex flex-col items-center justify-center text-[9.5px] font-semibold cursor-pointer ${
            isEraser
              ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
              : 'bg-[#2563EB] border-[#1D4ED8] text-white'
          }`}
        >
          {isEraser ? <Eraser className="h-4 w-4" /> : <Brush className="h-4 w-4" />}
          <span>{isEraser ? 'Tẩy' : 'Cọ'}</span>
        </button>

        {/* Tools Sheet (reflects active special tool icon & label) */}
        <button
          type="button"
          onClick={() => toggleSheet('tools')}
          className={`h-10 min-w-[54px] px-2 border flex flex-col items-center justify-center text-[9.5px] font-semibold cursor-pointer ${
            sheet === 'tools' || isSpecialTool
              ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
              : 'border-transparent'
          }`}
        >
          {isSpecialTool ? activeToolMeta!.icon : <Wand2 className="h-4 w-4" />}
          <span className="truncate max-w-[60px]">
            {isSpecialTool ? activeToolMeta!.label : 'Công cụ'}
          </span>
        </button>

        {/* Brushes Sheet */}
        <button
          type="button"
          onClick={() => toggleSheet('brushes')}
          className={`h-10 min-w-[50px] px-2 border flex flex-col items-center justify-center text-[9.5px] font-semibold cursor-pointer ${
            sheet === 'brushes' || sheet === 'brushSettings'
              ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
              : 'border-transparent'
          }`}
        >
          <PenTool className="h-4 w-4" />
          <span>Kho cọ</span>
        </button>

        {/* Color Swatch */}
        <button
          type="button"
          onClick={() => toggleSheet('color')}
          className={`h-10 min-w-[50px] px-2 border flex flex-col items-center justify-center text-[9.5px] font-semibold cursor-pointer ${
            sheet === 'color' ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]' : 'border-transparent'
          }`}
        >
          <span
            className="h-4 w-4 rounded-full border border-slate-400 shadow-xs"
            style={{ backgroundColor: fgColor }}
          />
          <span>Màu</span>
        </button>

        {/* Layers Button with Count Badge */}
        <button
          type="button"
          data-testid="mobile-layers-btn"
          onClick={() => toggleSheet('layers')}
          className={`relative h-10 min-w-[50px] px-2 border flex flex-col items-center justify-center text-[9.5px] font-semibold cursor-pointer ${
            sheet === 'layers' || sheet === 'filters'
              ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
              : 'border-transparent'
          }`}
        >
          <Layers className="h-4 w-4" />
          <span>Layer</span>
          <span className="absolute top-0.5 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#111827] text-white font-mono-tech text-[9px] font-bold flex items-center justify-center tabular-nums">
            {layerCount}
          </span>
        </button>

        {/* Quick Flip / Reset View */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onFlipHorizontal}
            title="Lật ngang"
            className="h-9 w-9 flex items-center justify-center border border-transparent hover:border-slate-300 cursor-pointer"
          >
            <FlipHorizontal2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onResetView}
            title="Căn vừa màn hình & đặt lại góc xoay"
            className="h-9 w-9 flex items-center justify-center border border-transparent hover:border-slate-300 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 6. LONG-PRESS EYEDROPPER MAGNIFIER LOUPE */}
      {eyedropLoupe && (
        <div
          data-testid="mobile-eyedropper-loupe"
          style={{
            left: `${eyedropLoupe.clientX}px`,
            top: `${Math.max(48, eyedropLoupe.clientY - 72)}px`,
            transform: 'translate(-50%, -50%)',
          }}
          className="pointer-events-none fixed z-[140] flex flex-col items-center gap-1"
        >
          <div
            className="h-14 w-14 rounded-full border-2 border-white shadow-xl ring-2 ring-[#2563EB]"
            style={{ backgroundColor: eyedropLoupe.hex }}
          />
          <span className="px-1.5 py-0.5 bg-white/95 border border-slate-300 font-mono-tech text-[10px] font-bold text-[#111827] shadow-sm">
            {eyedropLoupe.hex}
          </span>
        </div>
      )}
    </>
  );
};
