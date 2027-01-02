import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  Copy,
  CornerDownRight,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Lock,
  Merge,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  getAssetUrl,
  type StudioFilterCategoryDef,
  type StudioFilterDef,
} from '../../services/proStudioAssets';
import type { CurvesControlPoint, LiveFilterInstance } from '../../studio/filterEngine';
import {
  canClipLayer,
  canMergeLayerDown,
  type ProBlendMode,
  type ProLayerMeta,
} from '../../utils/proStudioLogic';

export const STUDIO_BLEND_MODES: Array<{ value: ProBlendMode; label: string }> = [
  { value: 'source-over', label: 'Normal (Mặc định)' },
  { value: 'multiply', label: 'Multiply (Nhân tối)' },
  { value: 'screen', label: 'Screen (Làm sáng)' },
  { value: 'overlay', label: 'Overlay (Tương phản)' },
  { value: 'darken', label: 'Darken (Tối hơn)' },
  { value: 'lighten', label: 'Lighten (Sáng hơn)' },
  { value: 'color-dodge', label: 'Color Dodge (Lóe sáng)' },
  { value: 'color-burn', label: 'Color Burn (Cháy tối)' },
  { value: 'soft-light', label: 'Soft Light (Ánh mềm)' },
  { value: 'hard-light', label: 'Hard Light (Ánh gắt)' },
  { value: 'difference', label: 'Difference (Chênh lệch)' },
  { value: 'exclusion', label: 'Exclusion (Loại trừ)' },
  { value: 'hue', label: 'Hue (Sắc độ)' },
  { value: 'saturation', label: 'Saturation (Bão hòa)' },
  { value: 'color', label: 'Color (Màu sắc)' },
  { value: 'luminosity', label: 'Luminosity (Độ sáng)' },
];

interface StudioLayersPanelProps {
  layers: ProLayerMeta[];
  activeLayerId: string;
  thumbnails: Record<string, string>;
  layerFilters: Record<string, LiveFilterInstance[]>;
  filterCategories: StudioFilterCategoryDef[];
  filterCatalog: StudioFilterDef[];
  darkTheme?: boolean;
  initialTab?: 'layers' | 'filters';
  onSelectLayer: (id: string) => void;
  onAddLayer: () => void;
  onDuplicateLayer: () => void;
  onDeleteLayer: (id: string) => void;
  onReorderLayer: (id: string, dir: 'up' | 'down') => void;
  onMergeDown: () => void;
  onClearLayer: () => void;
  onUpdateLayerMeta: (
    id: string,
    patch: Partial<
      Pick<ProLayerMeta, 'name' | 'visible' | 'locked' | 'alphaLock' | 'clipped' | 'isReference' | 'opacity' | 'blendMode'>
    >,
    recordHistory?: boolean
  ) => void;
  onImportImage: () => void;
  onAddFilter: (layerId: string, filter: LiveFilterInstance) => void;
  onUpdateFilter: (layerId: string, uid: string, patch: Partial<LiveFilterInstance>, record?: boolean) => void;
  onRemoveFilter: (layerId: string, uid: string) => void;
  onBakeFilters: (layerId: string) => void;
}

export const StudioLayersPanel: React.FC<StudioLayersPanelProps> = ({
  layers,
  activeLayerId,
  thumbnails,
  layerFilters,
  filterCategories,
  filterCatalog,
  darkTheme = false,
  initialTab = 'layers',
  onSelectLayer,
  onAddLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onReorderLayer,
  onMergeDown,
  onClearLayer,
  onUpdateLayerMeta,
  onImportImage,
  onAddFilter,
  onUpdateFilter,
  onRemoveFilter,
  onBakeFilters,
}) => {
  const [tab, setTab] = useState<'layers' | 'filters'>(initialTab);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingVal, setRenamingVal] = useState('');
  const [showFilterPicker, setShowFilterPicker] = useState(false);
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [filterQuery, setFilterQuery] = useState('');
  const [draggingCurvePt, setDraggingCurvePt] = useState<{ uid: string; idx: number } | null>(null);
  const curveSvgRef = useRef<SVGSVGElement | null>(null);

  const activeLayer = useMemo(
    () => layers.find((l) => l.id === activeLayerId) ?? null,
    [layers, activeLayerId]
  );

  const activeFilters = layerFilters[activeLayerId] ?? [];

  const filteredCatalog = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return filterCatalog.filter((f) => {
      if (f.category === 'fill') return false;
      if (q) {
        return f.nameVi.toLowerCase().includes(q) || f.nameEn.toLowerCase().includes(q) || f.id.includes(q);
      }
      return filterCat === 'ALL' || f.category === filterCat;
    });
  }, [filterCatalog, filterCat, filterQuery]);

  const handleQuickAddFilter = (def: StudioFilterDef) => {
    if (!activeLayerId) return;
    const params: Record<string, number | boolean> = {};
    for (const p of def.params) {
      params[p.key] = p.defaultValue;
    }
    const inst: LiveFilterInstance = {
      uid: `fx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      filterId: def.id,
      nameVi: def.nameVi,
      enabled: true,
      opacity: 1,
      params,
      curves:
        def.id === 'curves'
          ? {
              rgb: [
                { x: 0, y: 0 },
                { x: 0.35, y: 0.32 },
                { x: 0.7, y: 0.76 },
                { x: 1, y: 1 },
              ],
            }
          : undefined,
    };
    onAddFilter(activeLayerId, inst);
    setShowFilterPicker(false);
    setTab('filters');
  };

  const muted = darkTheme ? 'text-slate-400' : 'text-slate-500';
  const border = darkTheme ? 'border-slate-700/80' : 'border-slate-200';

  return (
    <div className="flex flex-col h-full text-xs">
      {/* Header Tabs: Layers | fx Filters */}
      <div className={`px-2 py-1.5 border-b ${border} flex items-center justify-between gap-1`}>
        <div className={`flex items-center p-0.5 rounded-lg ${darkTheme ? 'bg-slate-800' : 'bg-slate-100'}`}>
          <button
            type="button"
            onClick={() => setTab('layers')}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 ${
              tab === 'layers'
                ? darkTheme
                  ? 'bg-slate-700 text-white shadow-xs'
                  : 'bg-white text-slate-900 shadow-xs'
                : muted
            }`}
          >
            <Layers className="h-3 w-3" />
            Layers ({layers.length})
          </button>
          <button
            type="button"
            data-testid="studio-filters-tab-btn"
            onClick={() => setTab('filters')}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 ${
              tab === 'filters'
                ? darkTheme
                  ? 'bg-slate-700 text-white shadow-xs'
                  : 'bg-white text-slate-900 shadow-xs'
                : muted
            }`}
          >
            <Sparkles className="h-3 w-3 text-[#2563EB]" />
            fx Bộ lọc {activeFilters.length > 0 ? `(${activeFilters.length})` : ''}
          </button>
        </div>
      </div>

      {tab === 'layers' && (
        <>
          {/* Active Layer Controls: Blend Mode + Opacity + Quick Flags */}
          {activeLayer && (
            <div className={`p-2 space-y-1.5 border-b ${border}`}>
              <div className="flex items-center gap-1.5">
                <select
                  value={activeLayer.blendMode}
                  onChange={(e) =>
                    onUpdateLayerMeta(activeLayer.id, { blendMode: e.target.value as ProBlendMode }, true)
                  }
                  className={`flex-1 h-7 px-1.5 rounded-md border text-[11px] font-medium ${
                    darkTheme
                      ? 'bg-slate-900 border-slate-700 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-800'
                  }`}
                >
                  {STUDIO_BLEND_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1 w-24 shrink-0">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(activeLayer.opacity * 100)}
                    onChange={(e) =>
                      onUpdateLayerMeta(activeLayer.id, { opacity: Number(e.target.value) / 100 }, false)
                    }
                    className="w-16 h-1.5 accent-[#2563EB] cursor-pointer"
                  />
                  <span className="font-mono-tech text-[10px] w-7 text-right tabular-nums">
                    {Math.round(activeLayer.opacity * 100)}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayerMeta(activeLayer.id, { alphaLock: !activeLayer.alphaLock }, true)
                  }
                  title="Khóa Alpha (chỉ vẽ đè lên nét sẵn có)"
                  className={`h-6 rounded text-[10px] font-semibold border transition-colors ${
                    activeLayer.alphaLock
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : darkTheme
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  Alpha
                </button>
                <button
                  type="button"
                  disabled={!canClipLayer(layers, activeLayer.id)}
                  onClick={() =>
                    onUpdateLayerMeta(activeLayer.id, { clipped: !activeLayer.clipped }, true)
                  }
                  title="Clipping Mask vào layer ngay dưới"
                  className={`h-6 rounded text-[10px] font-semibold border flex items-center justify-center gap-0.5 disabled:opacity-40 transition-colors ${
                    activeLayer.clipped
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : darkTheme
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <CornerDownRight className="h-3 w-3" />
                  Clip
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayerMeta(activeLayer.id, { isReference: !activeLayer.isReference }, true)
                  }
                  title="Đặt làm Reference Layer cho Enclose & Fill"
                  className={`h-6 rounded text-[10px] font-semibold border flex items-center justify-center gap-0.5 transition-colors ${
                    activeLayer.isReference
                      ? 'bg-amber-500 text-white border-amber-500'
                      : darkTheme
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <Bookmark className="h-2.5 w-2.5" />
                  Ref
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayerMeta(activeLayer.id, { locked: !activeLayer.locked }, true)
                  }
                  title="Khóa chống vẽ nhầm"
                  className={`h-6 rounded text-[10px] font-semibold border flex items-center justify-center gap-0.5 transition-colors ${
                    activeLayer.locked
                      ? 'bg-rose-500 text-white border-rose-500'
                      : darkTheme
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {activeLayer.locked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
                  Khóa
                </button>
              </div>
            </div>
          )}

          {/* Stack order header */}
          <div className={`px-2 py-1 border-b ${border} flex items-center justify-between text-[9.5px] font-mono-tech uppercase tracking-wider ${muted}`}>
            <span>Trên cùng ↓ che lớp dưới</span>
            <span>{layers.length} lớp</span>
          </div>

          {/* Layer Stack (Top-most first) */}
          <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
            {[...layers].reverse().map((layer, revIdx) => {
              const stackNumber = layers.length - revIdx;
              const isActive = layer.id === activeLayerId;
              const fxCount = (layerFilters[layer.id] ?? []).filter((f) => f.enabled).length;
              return (
                <div
                  key={layer.id}
                  data-testid={`studio-layer-row-${layer.id}`}
                  data-layer-active={isActive ? 'true' : 'false'}
                  data-layer-visible={layer.visible ? 'true' : 'false'}
                  onClick={() => onSelectLayer(layer.id)}
                  className={`group flex items-center gap-1.5 px-1.5 py-1.5 rounded-lg border cursor-pointer transition-all ${
                    isActive
                      ? darkTheme
                        ? 'bg-[#2563EB]/25 border-[#3B82F6] border-l-[3px] border-l-[#3B82F6]'
                        : 'bg-[#DBEAFE]/80 border-[#3B82F6] border-l-[3px] border-l-[#2563EB]'
                      : darkTheme
                      ? 'bg-slate-800/45 border-slate-700/60 hover:bg-slate-800'
                      : 'bg-white border-slate-200/80 hover:bg-slate-50'
                  } ${!layer.visible ? 'opacity-55' : ''}`}
                >
                  <button
                    type="button"
                    aria-label={layer.visible ? `Ẩn ${layer.name}` : `Hiện ${layer.name}`}
                    title={layer.visible ? 'Đang hiện — bấm để ẩn lớp' : 'Đang ẩn — bấm để hiện lớp'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateLayerMeta(layer.id, { visible: !layer.visible }, true);
                    }}
                    className={`h-6 w-6 rounded flex items-center justify-center shrink-0 ${
                      layer.visible ? 'text-[#2563EB]' : 'text-slate-400'
                    }`}
                  >
                    {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>

                  {layer.clipped && <CornerDownRight className="h-3 w-3 text-[#2563EB] shrink-0 -ml-1" />}

                  {/* Larger Thumbnail */}
                  <div
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg,#e2e8f0 25%,transparent 25%,transparent 75%,#e2e8f0 75%),linear-gradient(45deg,#e2e8f0 25%,#fff 25%,#fff 75%,#e2e8f0 75%)',
                      backgroundSize: '8px 8px',
                      backgroundPosition: '0 0, 4px 4px',
                    }}
                    className={`h-10 w-14 rounded border overflow-hidden shrink-0 ${
                      isActive ? 'border-[#2563EB]/70' : 'border-slate-300/80'
                    }`}
                  >
                    {thumbnails[layer.id] && (
                      <img
                        src={thumbnails[layer.id]}
                        alt=""
                        draggable={false}
                        className="h-full w-full object-contain"
                      />
                    )}
                  </div>

                  {/* Name & badges */}
                  <div className="flex-1 min-w-0">
                    {renamingId === layer.id ? (
                      <input
                        autoFocus
                        value={renamingVal}
                        onChange={(e) => setRenamingVal(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            onUpdateLayerMeta(layer.id, { name: renamingVal.trim() || layer.name }, true);
                            setRenamingId(null);
                          } else if (e.key === 'Escape') {
                            setRenamingId(null);
                          }
                        }}
                        onBlur={() => {
                          onUpdateLayerMeta(layer.id, { name: renamingVal.trim() || layer.name }, true);
                          setRenamingId(null);
                        }}
                        className="w-full h-5 px-1 rounded border border-[#2563EB] bg-white text-slate-900 text-[11px]"
                      />
                    ) : (
                      <div
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(layer.id);
                          setRenamingVal(layer.name);
                        }}
                        title="Đúp chuột để đổi tên lớp"
                        className={`text-[11px] font-semibold truncate flex items-center gap-1 ${
                          !layer.visible ? 'line-through text-slate-500' : ''
                        }`}
                      >
                        <span className="font-mono-tech text-[9.5px] text-slate-400 shrink-0">
                          #{stackNumber}
                        </span>
                        <span className="truncate">{layer.name}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1 text-[9.5px] text-slate-400 mt-0.5">
                      {isActive && (
                        <span className="px-1 rounded bg-[#2563EB] text-white font-bold tracking-wide">
                          ĐANG VẼ
                        </span>
                      )}
                      {!layer.visible && (
                        <span className="px-1 rounded bg-slate-200 text-slate-600 font-bold">
                          Đang ẩn
                        </span>
                      )}
                      {layer.locked && (
                        <span className="px-1 rounded bg-rose-500/15 text-rose-600 font-bold">
                          Khóa
                        </span>
                      )}
                      <span>{Math.round(layer.opacity * 100)}%</span>
                      {layer.blendMode !== 'source-over' && (
                        <span className="text-[#2563EB] font-semibold">{layer.blendMode}</span>
                      )}
                      {layer.isReference && (
                        <span className="px-1 rounded bg-amber-500/20 text-amber-600 font-bold">REF</span>
                      )}
                      {fxCount > 0 && (
                        <span className="px-1 rounded bg-indigo-500/20 text-indigo-500 font-bold">
                          fx×{fxCount}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick reorder */}
                  <div className="flex flex-col opacity-60 group-hover:opacity-100 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderLayer(layer.id, 'up');
                      }}
                      title="Đưa layer lên trên"
                      className="h-3.5 w-4 flex items-center justify-center hover:text-[#2563EB]"
                    >
                      <ArrowUp className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderLayer(layer.id, 'down');
                      }}
                      title="Đưa layer xuống dưới"
                      className="h-3.5 w-4 flex items-center justify-center hover:text-[#2563EB]"
                    >
                      <ArrowDown className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Layer Action Bar */}
          <div className={`px-2 py-1.5 border-t ${border} flex items-center justify-between gap-1`}>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={onAddLayer}
                title="Thêm Layer mới (Shift+N)"
                className="h-7 px-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center gap-1 text-[10.5px] font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                Mới
              </button>
              <button
                type="button"
                onClick={onDuplicateLayer}
                title="Nhân đôi layer"
                className={`h-7 w-7 rounded-md flex items-center justify-center ${
                  darkTheme ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200 text-slate-600'
                }`}
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!canMergeLayerDown(layers, activeLayerId)}
                onClick={onMergeDown}
                title="Gộp xuống dưới (Ctrl+E)"
                className={`h-7 w-7 rounded-md flex items-center justify-center disabled:opacity-35 ${
                  darkTheme ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200 text-slate-600'
                }`}
              >
                <Merge className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onImportImage}
                title="Nhập ảnh từ máy vào Layer mới"
                className={`h-7 w-7 rounded-md flex items-center justify-center ${
                  darkTheme ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200 text-slate-600'
                }`}
              >
                <ImagePlus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={onClearLayer}
                title="Xóa trắng nội dung layer hiện tại"
                className={`h-7 px-1.5 rounded-md text-[10px] font-semibold ${
                  darkTheme ? 'hover:bg-slate-700 text-slate-400' : 'hover:bg-slate-200 text-slate-500'
                }`}
              >
                Sạch
              </button>
              <button
                type="button"
                disabled={layers.length <= 1 || Boolean(activeLayer?.locked)}
                onClick={() => onDeleteLayer(activeLayerId)}
                title="Xóa Layer"
                className="h-7 w-7 rounded-md flex items-center justify-center text-rose-500 hover:bg-rose-500/15 disabled:opacity-35"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {tab === 'filters' && (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Add Filter button + Bake button */}
          <div className={`p-2 border-b ${border} flex items-center gap-1.5`}>
            <button
              type="button"
              data-testid="studio-add-filter-btn"
              onClick={() => setShowFilterPicker((v) => !v)}
              className="flex-1 h-7 px-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold flex items-center justify-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              {showFilterPicker ? 'Đóng kho 58 bộ lọc' : 'Thêm Bộ lọc (58 fx)'}
            </button>
            {activeFilters.length > 0 && (
              <button
                type="button"
                onClick={() => onBakeFilters(activeLayerId)}
                title="Gộp cố định các bộ lọc vào pixel layer"
                className={`h-7 px-2 rounded-md border text-[10.5px] font-semibold flex items-center gap-1 ${
                  darkTheme
                    ? 'bg-slate-800 border-slate-700 text-emerald-400'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                <Check className="h-3 w-3" />
                Áp dụng
              </button>
            )}
          </div>

          {/* 58-Filter Gallery Picker */}
          {showFilterPicker ? (
            <div className="flex-1 overflow-y-auto p-2 space-y-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Tìm bộ lọc (Curves, Halftone, Bloom...)"
                  className={`w-full h-7 pl-7 pr-2 rounded-md border text-[11px] ${
                    darkTheme
                      ? 'bg-slate-900 border-slate-700 text-slate-100'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                />
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setFilterCat('ALL')}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                    filterCat === 'ALL'
                      ? 'bg-[#2563EB] text-white'
                      : darkTheme
                      ? 'bg-slate-800 text-slate-300'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Tất cả
                </button>
                {filterCategories
                  .filter((c) => c.id !== 'fill')
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setFilterCat(c.id)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        filterCat === c.id
                          ? 'bg-[#2563EB] text-white'
                          : darkTheme
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {c.nameVi}
                    </button>
                  ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {filteredCatalog.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleQuickAddFilter(f)}
                    className={`rounded-lg border p-1.5 text-left transition-all hover:border-[#2563EB] ${
                      darkTheme
                        ? 'bg-slate-800/70 border-slate-700'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    {f.preview && (
                      <img
                        src={getAssetUrl(f.preview)}
                        alt={f.nameVi}
                        loading="lazy"
                        draggable={false}
                        className="h-12 w-full object-cover rounded mb-1"
                      />
                    )}
                    <div className="text-[10.5px] font-semibold truncate">{f.nameVi}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-2 space-y-2">
              {activeFilters.length === 0 ? (
                <div className={`text-center py-6 space-y-1.5 ${muted}`}>
                  <Sparkles className="h-6 w-6 mx-auto text-[#2563EB]/60" />
                  <p className="text-[11px] font-medium">Chưa có bộ lọc trên layer này</p>
                  <p className="text-[10px]">Nhấn &quot;Thêm Bộ lọc&quot; để dùng 58 hiệu ứng sống động (Curves, Halftone, Screentone, Bloom, Dehaze...).</p>
                </div>
              ) : (
                activeFilters.map((inst) => {
                  const def = filterCatalog.find((f) => f.id === inst.filterId);
                  return (
                    <div
                      key={inst.uid}
                      className={`rounded-lg border p-2 space-y-1.5 ${
                        darkTheme
                          ? 'bg-slate-800/60 border-slate-700'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <label className="flex items-center gap-1.5 font-semibold text-[11px] cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={inst.enabled}
                            onChange={(e) =>
                              onUpdateFilter(activeLayerId, inst.uid, { enabled: e.target.checked }, true)
                            }
                            className="accent-[#2563EB]"
                          />
                          <span className="truncate">{inst.nameVi}</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => onRemoveFilter(activeLayerId, inst.uid)}
                          className="text-rose-500 hover:bg-rose-500/15 h-5 w-5 rounded flex items-center justify-center"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>

                      {/* Opacity slider */}
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className={muted}>Cường độ</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(inst.opacity * 100)}
                          onChange={(e) =>
                            onUpdateFilter(activeLayerId, inst.uid, { opacity: Number(e.target.value) / 100 })
                          }
                          className="flex-1 h-1 accent-[#2563EB]"
                        />
                        <span className="font-mono-tech w-7 text-right">{Math.round(inst.opacity * 100)}%</span>
                      </div>

                      {/* Interactive Curves Spline Editor */}
                      {inst.filterId === 'curves' && inst.curves?.rgb && (
                        <div className="pt-1">
                          <svg
                            ref={curveSvgRef}
                            viewBox="0 0 150 100"
                            onPointerMove={(e) => {
                              if (!draggingCurvePt || draggingCurvePt.uid !== inst.uid) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                              const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
                              const nextPts: CurvesControlPoint[] = inst.curves!.rgb.map((pt, i) =>
                                i === draggingCurvePt.idx
                                  ? {
                                      x: i === 0 ? 0 : i === inst.curves!.rgb.length - 1 ? 1 : nx,
                                      y: ny,
                                    }
                                  : pt
                              );
                              onUpdateFilter(activeLayerId, inst.uid, {
                                curves: { ...inst.curves!, rgb: nextPts },
                              });
                            }}
                            onPointerUp={() => setDraggingCurvePt(null)}
                            className={`w-full h-24 rounded border touch-none ${
                              darkTheme ? 'bg-slate-950 border-slate-700' : 'bg-white border-slate-300'
                            }`}
                          >
                            <line x1={0} y1={100} x2={150} y2={0} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth={1} />
                            <polyline
                              fill="none"
                              stroke="#2563EB"
                              strokeWidth={2}
                              points={inst.curves.rgb
                                .map((pt) => `${(pt.x * 150).toFixed(1)},${((1 - pt.y) * 100).toFixed(1)}`)
                                .join(' ')}
                            />
                            {inst.curves.rgb.map((pt, idx) => (
                              <circle
                                key={idx}
                                cx={pt.x * 150}
                                cy={(1 - pt.y) * 100}
                                r={5}
                                fill="#ffffff"
                                stroke="#2563EB"
                                strokeWidth={2}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  (e.currentTarget as Element).setPointerCapture(e.pointerId);
                                  setDraggingCurvePt({ uid: inst.uid, idx });
                                }}
                                className="cursor-grab"
                              />
                            ))}
                          </svg>
                        </div>
                      )}

                      {/* Numeric parameters from Studio filter catalog */}
                      {(def?.params ?? []).slice(0, 5).map((param) => {
                        if (param.type !== 'number') return null;
                        const val = Number(inst.params[param.key] ?? param.defaultValue ?? 0);
                        return (
                          <div key={param.key} className="space-y-0.5">
                            <div className="flex justify-between text-[10px]">
                              <span className={muted}>{param.nameVi}</span>
                              <span className="font-mono-tech tabular-nums">
                                {Math.round(val * 10) / 10}
                                {param.unit}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={param.min}
                              max={param.max}
                              step={param.step || 1}
                              value={val}
                              onChange={(e) =>
                                onUpdateFilter(activeLayerId, inst.uid, {
                                  params: { ...inst.params, [param.key]: Number(e.target.value) },
                                })
                              }
                              className="w-full h-1 accent-[#2563EB]"
                            />
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
