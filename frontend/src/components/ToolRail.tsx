import React, { useRef } from 'react';
import {
  ArrowUpRight,
  Circle,
  Diamond,
  Eraser,
  Footprints,
  Hand,
  Hexagon,
  Highlighter,
  ImagePlus,
  Minus,
  MousePointer2,
  PenTool,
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
};

interface ToolRailProps {
  tool: ToolMode;
  onSelectTool: (t: ToolMode) => void;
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

  const currentFontOption = resolveBoardTextFont(activeTextFont);
  const currentShapeIcon = SHAPE_ICONS[activeShapeKind] ?? <Square className="h-4 w-4" />;
  const currentConnectorIcon =
    activeConnectorKind === 'line' ? (
      <Minus className="h-4 w-4 -rotate-45" />
    ) : (
      <ArrowUpRight className="h-4 w-4" />
    );

  const tools: Array<{ id: ToolMode; label: string; icon: React.ReactNode; testId?: string }> = [
    { id: 'hand', label: t('Giữ & Kéo di chuyển bảng', 'Hand & Pan'), icon: <Hand className="h-4 w-4" /> },
    { id: 'select', label: t('Chọn & Di chuyển vật thể', 'Select & Move'), icon: <MousePointer2 className="h-4 w-4" /> },
    { id: 'walk', label: t('Đi bộ Chibi (Click bảng)', 'Walk Chibi (Click board)'), icon: <Footprints className="h-4 w-4" /> },
    { id: 'pen', label: t('Bút vẽ', 'Pen'), icon: <PenTool className="h-4 w-4" /> },
    { id: 'highlighter', label: t('Bút dạ quang nổi bật', 'Highlighter'), icon: <Highlighter className="h-4 w-4" /> },
    { id: 'eraser', label: t('Tẩy nét vẽ của bạn', 'Eraser (Your strokes)'), icon: <Eraser className="h-4 w-4" /> },
    {
      id: 'text',
      label: t(`Thêm chữ (${currentFontOption.label})`, `Add Text (${currentFontOption.label})`),
      icon: <Type className="h-4 w-4" />,
      testId: 'tool-text-btn',
    },
    {
      id: 'barrier',
      label: t('Kết giới (Tạo vùng cấm can thiệp)', 'Barrier Zone (Protected Area)'),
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

  return (
    <aside
      aria-label={t('Thanh công cụ bảng trắng', 'Whiteboard toolbar')}
      className="fixed left-3 top-16 z-30 flex items-start select-none"
    >
      <div className="flex flex-col bg-white border border-slate-200 shadow-lg p-1.5 gap-1">
        {tools.map((item) => {
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={item.testId ?? `tool-${item.id}-btn`}
              onClick={() => onSelectTool(item.id)}
              aria-label={item.label}
              aria-pressed={active}
              title={item.label}
              className={`h-9 w-9 flex items-center justify-center transition-colors relative ${
                active
                  ? item.id === 'walk'
                    ? 'bg-[#FACC15] text-[#111827]'
                    : item.id === 'barrier'
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-[#111827] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827]'
              }`}
            >
              {item.icon}
            </button>
          );
        })}

        <div className="my-1 h-px bg-slate-200" />

        {/* Toggle Top-Center Settings & Layer Bar */}
        <button
          type="button"
          data-testid="pen-sliders-btn"
          onClick={onToggleSettingsBar}
          aria-label={t('Mở thanh cài đặt màu, bút & layer ở trên cùng', 'Toggle top-center Color, Pen & Layer bar')}
          aria-pressed={showSettingsBar}
          title={t('Cài đặt Màu, Bút & Layer (Thanh trên)', 'Color, Pen & Layer Settings (Top Bar)')}
          className={`h-9 w-9 flex items-center justify-center transition-colors relative ${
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
          className="h-9 w-9 flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-[#111827] transition-colors"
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

        <div className="my-1 h-px bg-slate-200" />

        <button
          type="button"
          onClick={onRequestClearBoard}
          aria-label={t('Xóa các phần tử do bạn vẽ', 'Clear Your Drawings')}
          title={t('Xóa phần tử của bạn trên bảng', 'Clear your elements on the board')}
          className="h-9 w-9 flex items-center justify-center text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
};
