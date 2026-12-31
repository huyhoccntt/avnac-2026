import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Diamond,
  Eraser,
  Footprints,
  Hand,
  Hexagon,
  Highlighter,
  ImagePlus,
  Layers,
  Lock,
  Minus,
  MousePointer2,
  PenTool,
  Shapes,
  SlidersHorizontal,
  Square,
  Star,
  Trash2,
  Triangle,
  Type,
} from 'lucide-react';
import { resolveBoardTextFont } from '../data/boardFonts';
import { useLanguage } from '../i18n/LanguageContext';
import { ConnectorKind, GeometricShapeKind, TextFontId, ToolMode } from '../types/board';
import { isGradientColor } from '../utils/colorStyles';

/**
 * Custom Barrier ("Kết giới") icon: a square whose 4 corners are separated slightly outward in 4 directions.
 */
export const BarrierIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="square"
    strokeLinejoin="miter"
    className={className}
    aria-hidden="true"
  >
    <path d="M2.5 8V3.5H7" />
    <path d="M17 3.5H21.5V8" />
    <path d="M21.5 16V20.5H17" />
    <path d="M7 20.5H2.5V16" />
    <rect x="7.5" y="7.5" width="9" height="9" strokeDasharray="2.2 2" strokeWidth="1.5" />
  </svg>
);

const SHAPE_ICONS: Record<GeometricShapeKind, React.ReactNode> = {
  rect: <Square className="h-4 w-4" />,
  circle: <Circle className="h-4 w-4" />,
  triangle: <Triangle className="h-4 w-4" />,
  diamond: <Diamond className="h-4 w-4" />,
  star: <Star className="h-4 w-4" />,
  hexagon: <Hexagon className="h-4 w-4" />,
  custom: <Shapes className="h-4 w-4" />,
};

interface ToolRailProps {
  tool: ToolMode;
  onSelectTool: (t: ToolMode) => void;
  onOpenProStudio: () => void;
  onLockedBarrierClick?: () => void;
  activeShapeKind: GeometricShapeKind;
  activeConnectorKind: ConnectorKind;
  activeTextFont: TextFontId;
  color: string;
  showSettingsBar: boolean;
  onToggleSettingsBar: () => void;
  onImportLocalImage: (file: File) => void;
  onRequestClearBoard: () => void;
}

export const ToolRail: React.FC<ToolRailProps> = ({
  tool,
  onSelectTool,
  onOpenProStudio,
  onLockedBarrierClick,
  activeShapeKind,
  activeConnectorKind,
  activeTextFont,
  color,
  showSettingsBar,
  onToggleSettingsBar,
  onImportLocalImage,
  onRequestClearBoard,
}) => {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const penMenuWrapperRef = useRef<HTMLDivElement | null>(null);
  const [showPenModeMenu, setShowPenModeMenu] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  useEffect(() => {
    if (!showPenModeMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (penMenuWrapperRef.current && !penMenuWrapperRef.current.contains(e.target as Node)) {
        setShowPenModeMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowPenModeMenu(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showPenModeMenu]);

  const currentFontOption = resolveBoardTextFont(activeTextFont);
  const currentShapeIcon = SHAPE_ICONS[activeShapeKind] ?? <Square className="h-4 w-4" />;
  const currentConnectorIcon =
    activeConnectorKind === 'line' ? (
      <Minus className="h-4 w-4 -rotate-45" />
    ) : (
      <ArrowUpRight className="h-4 w-4" />
    );

  const isNormalDrawActive = tool === 'pen' || tool === 'highlighter' || tool === 'eraser';
  const activeNormalDrawIcon =
    tool === 'highlighter' ? (
      <Highlighter className="h-4 w-4" />
    ) : tool === 'eraser' ? (
      <Eraser className="h-4 w-4" />
    ) : (
      <PenTool className="h-4 w-4" />
    );

  const tools: Array<{
    id: ToolMode;
    label: string;
    shortcut?: string;
    icon: React.ReactNode;
    testId?: string;
  }> = [
    { id: 'hand', label: t('Giữ & Kéo di chuyển bảng', 'Hand & Pan'), icon: <Hand className="h-4 w-4" /> },
    { id: 'select', label: t('Chọn & Di chuyển vật thể (V)', 'Select & Move (V)'), shortcut: 'V', icon: <MousePointer2 className="h-4 w-4" /> },
    { id: 'walk', label: t('Đi bộ Chibi (Click bảng)', 'Walk Chibi (Click board)'), icon: <Footprints className="h-4 w-4" /> },
    { id: 'pen', label: t('Bút vẽ — Thường (Bút, Marker, Tẩy) / Pro (B)', 'Draw — Normal (Pen, Marker, Eraser) / Pro (B)'), shortcut: 'B', icon: activeNormalDrawIcon },
    {
      id: 'text',
      label: t(`Thêm chữ (${currentFontOption.label}) (T)`, `Add Text (${currentFontOption.label}) (T)`),
      shortcut: 'T',
      icon: <Type className="h-4 w-4" />,
      testId: 'tool-text-btn',
    },
    {
      id: 'barrier',
      label: t('Kết giới (Tạm khóa)', 'Barrier Zone (Temporarily locked)'),
      icon: <BarrierIcon className="h-4 w-4" />,
      testId: 'tool-barrier-btn',
    },
    {
      id: 'rect',
      label: t('Hình dạng (Tùy chỉnh ở thanh trên)', 'Shapes (Customize in top bar)'),
      icon: currentShapeIcon,
      testId: 'tool-shape-btn',
    },
    {
      id: 'arrow',
      label: t('Đường kẻ / Mũi tên Vector', 'Line / Vector Arrow'),
      icon: currentConnectorIcon,
      testId: 'tool-connector-btn',
    },
  ];

  const mobileCoreToolIds = new Set<ToolMode>(['select', 'walk', 'pen']);

  return (
    <aside
      aria-label={t('Thanh công cụ bảng trắng', 'Whiteboard toolbar')}
      className="fixed left-2 sm:left-3 top-16 max-md:top-16 z-30 flex items-start select-none"
    >
      <div className="flex flex-col bg-white/95 backdrop-blur-xs border border-slate-200 shadow-lg p-1 sm:p-1.5 gap-1">
        {tools.map((item) => {
          const active = item.id === 'pen' ? isNormalDrawActive : tool === item.id;
          const hiddenOnCollapsedMobile =
            !mobileExpanded && !mobileCoreToolIds.has(item.id) && !active;
          const mobileVisibilityClass = hiddenOnCollapsedMobile ? 'hidden md:flex' : 'flex';
          if (item.id === 'pen') {
            return (
              <div key={item.id} ref={penMenuWrapperRef} className="relative">
                <button
                  type="button"
                  data-testid="tool-pen-btn"
                  onClick={() => setShowPenModeMenu((prev) => !prev)}
                  aria-label={t('Bút vẽ — Chọn chế độ Bình thường (Bút, Marker, Tẩy) hoặc Chuyên nghiệp (B)', 'Pen — Normal (Pen, Marker, Eraser) or Pro Studio (B)')}
                  aria-haspopup="menu"
                  aria-expanded={showPenModeMenu}
                  aria-pressed={active}
                  title={t('Bút vẽ: Bình thường (Bút · Marker · Tẩy) / Chuyên nghiệp (B)', 'Draw: Normal (Pen · Marker · Eraser) / Pro Studio (B)')}
                  className={`h-9 w-9 flex items-center justify-center transition-colors relative ${
                    active || showPenModeMenu
                      ? 'bg-[#111827] text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827]'
                  }`}
                >
                  {item.icon}
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0.5 right-0.5 font-mono-tech text-[8px] font-bold leading-none ${
                      active || showPenModeMenu ? 'text-white/80' : 'text-slate-400'
                    }`}
                  >
                    B
                  </span>
                </button>

                {showPenModeMenu && (
                  <div
                    role="menu"
                    data-testid="pen-mode-menu"
                    aria-label={t('Chọn chế độ vẽ', 'Select drawing mode')}
                    className="absolute left-full top-0 ml-2 w-64 bg-white border border-slate-200 shadow-xl p-1.5 z-50 space-y-1"
                  >
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {t('Chế độ bút vẽ', 'Drawing Mode')}
                    </div>

                    <button
                      type="button"
                      role="menuitem"
                      data-testid="pen-mode-normal-btn"
                      onClick={() => {
                        onSelectTool(isNormalDrawActive ? tool : 'pen');
                        setShowPenModeMenu(false);
                      }}
                      className={`w-full px-2.5 py-2 text-left flex items-start justify-between gap-2 transition-colors ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <PenTool className="h-4 w-4 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold leading-tight">
                            {t('Bình thường', 'Normal')}
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 leading-snug ${
                              active ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {t('Bút thường, Marker & Tẩy ngay trên bảng chung', 'Pen, Marker & Eraser on shared board')}
                          </div>
                        </div>
                      </div>
                      {active && <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#38BDF8]" />}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      data-testid="pen-mode-pro-btn"
                      onClick={() => {
                        setShowPenModeMenu(false);
                        onOpenProStudio();
                      }}
                      className="w-full px-2.5 py-2 text-left flex items-start gap-2 bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] text-[#1E3A8A] transition-colors"
                    >
                      <Layers className="h-4 w-4 mt-0.5 shrink-0 text-[#2563EB]" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight text-[#1D4ED8]">
                          {t('Chuyên nghiệp', 'Pro Studio')}
                        </div>
                        <div className="text-[11px] mt-0.5 leading-snug text-slate-600">
                          {t(
                            'Bộ cọ chuyên nghiệp, tẩy pixel 1px, bảng màu & layer',
                            'Pro brushes, 1px pixel eraser, color picker & layers'
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            );
          }

          if (item.id === 'barrier') {
            return (
              <button
                key={item.id}
                type="button"
                data-testid={item.testId ?? 'tool-barrier-btn'}
                data-locked="true"
                onClick={() => {
                  setShowPenModeMenu(false);
                  onLockedBarrierClick?.();
                }}
                aria-label={item.label}
                aria-pressed={false}
                title={item.label}
                className={`h-9 w-9 ${mobileVisibilityClass} items-center justify-center transition-colors relative text-slate-400 bg-slate-50/70 hover:bg-slate-100 hover:text-slate-600`}
              >
                <span className="opacity-60">{item.icon}</span>
                <span
                  aria-hidden="true"
                  data-testid="tool-barrier-lock-icon"
                  className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-amber-500 text-white border border-white flex items-center justify-center shadow-xs"
                >
                  <Lock className="h-2.5 w-2.5 stroke-[2.5]" />
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              data-testid={item.testId ?? `tool-${item.id}-btn`}
              onClick={() => {
                setShowPenModeMenu(false);
                onSelectTool(item.id);
              }}
              aria-label={item.label}
              aria-pressed={active}
              title={item.label}
              className={`h-9 w-9 ${mobileVisibilityClass} items-center justify-center transition-colors relative ${
                active
                  ? item.id === 'walk'
                    ? 'bg-[#FACC15] text-[#111827]'
                    : 'bg-[#111827] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827]'
              }`}
            >
              {item.icon}
              {item.shortcut && (
                <span
                  aria-hidden="true"
                  className={`absolute bottom-0.5 right-0.5 font-mono-tech text-[8px] font-bold leading-none ${
                    active ? 'text-white/80' : 'text-slate-400'
                  }`}
                >
                  {item.shortcut}
                </span>
              )}
            </button>
          );
        })}

        <div className={`my-1 h-px bg-slate-200 ${mobileExpanded ? 'block' : 'hidden md:block'}`} />

        {/* Toggle Top-Center Settings & Layer Bar */}
        <button
          type="button"
          data-testid="pen-sliders-btn"
          onClick={onToggleSettingsBar}
          aria-label={t('Mở thanh cài đặt màu, bút & layer ở trên cùng', 'Toggle top-center Color, Pen & Layer bar')}
          aria-pressed={showSettingsBar}
          title={t('Cài đặt Màu, Bút & Layer (Thanh trên)', 'Color, Pen & Layer Settings (Top Bar)')}
          className={`h-9 w-9 ${mobileExpanded || showSettingsBar ? 'flex' : 'hidden md:flex'} items-center justify-center transition-colors relative ${
            showSettingsBar
              ? 'bg-[#2563EB] text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827]'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span
            className="absolute bottom-1 right-1 h-2 w-2 border border-white"
            style={{ background: isGradientColor(color) ? color : color }}
          />
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label={t('Nhập hình ảnh từ máy tính', 'Import Image')}
          title={t('Nhập hình ảnh từ máy tính', 'Import Image')}
          className={`h-9 w-9 ${mobileExpanded ? 'flex' : 'hidden md:flex'} items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-[#111827] transition-colors`}
        >
          <ImagePlus className="h-4 w-4" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onImportLocalImage(file);
              e.target.value = '';
            }
          }}
        />

        <div className={`my-1 h-px bg-slate-200 ${mobileExpanded ? 'block' : 'hidden md:block'}`} />

        <button
          type="button"
          onClick={onRequestClearBoard}
          aria-label={t('Xóa các phần tử do bạn vẽ', 'Clear Your Drawings')}
          title={t('Xóa phần tử của bạn trên bảng', 'Clear your elements on the board')}
          className={`h-9 w-9 ${mobileExpanded ? 'flex' : 'hidden md:flex'} items-center justify-center text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors`}
        >
          <Trash2 className="h-4 w-4" />
        </button>

        {/* Mobile Expand / Collapse Rail Button */}
        <button
          type="button"
          data-testid="mobile-toolrail-expand-btn"
          onClick={() => setMobileExpanded((prev) => !prev)}
          aria-expanded={mobileExpanded}
          aria-label={
            mobileExpanded
              ? t('Thu gọn công cụ', 'Collapse tools')
              : t('Mở rộng thêm công cụ', 'Expand more tools')
          }
          title={
            mobileExpanded
              ? t('Thu gọn công cụ', 'Collapse tools')
              : t('Mở rộng công cụ', 'More tools')
          }
          className={`md:hidden h-8 w-9 flex items-center justify-center border-t border-slate-200 mt-0.5 pt-0.5 transition-colors ${
            mobileExpanded
              ? 'bg-slate-100 text-[#111827]'
              : 'text-[#2563EB] hover:bg-blue-50'
          }`}
        >
          {mobileExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  );
};
