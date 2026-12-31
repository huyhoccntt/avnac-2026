import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Brush,
  Droplets,
  Eraser,
  PenTool,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  getAssetUrl,
  type StudioBrushGroupDef,
  type StudioBrushPreset,
} from '../../services/proStudioAssets';
import type { BrushOverrideSettings } from '../../studio/brushEngines';
import type { ColorMixSpace } from '../../studio/colorMath';
import {
  PRESSURE_CURVE_PRESETS,
  PressureResponseCurve,
  type PressureCurvePoint,
  type TiltCalibrationState,
} from '../../studio/pressureDynamics';

interface BrushLibraryPanelProps {
  groups: StudioBrushGroupDef[];
  brushes: StudioBrushPreset[];
  activeBrushId: number;
  darkTheme?: boolean;
  initialFamily?: 'drawing' | 'sculpt' | 'eraser';
  onSelectBrush: (preset: StudioBrushPreset) => void;
}

export const BrushLibraryPanel: React.FC<BrushLibraryPanelProps> = ({
  groups,
  brushes,
  activeBrushId,
  darkTheme = false,
  initialFamily = 'drawing',
  onSelectBrush,
}) => {
  const [family, setFamily] = useState<'drawing' | 'sculpt' | 'eraser'>(initialFamily);
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');
  const [query, setQuery] = useState('');

  const familyGroups = useMemo(
    () => groups.filter((g) => g.family === family),
    [groups, family]
  );

  const effectiveGroup = useMemo(() => {
    if (selectedGroup === 'ALL') return familyGroups[0]?.id ?? 'ALL';
    if (familyGroups.some((g) => g.id === selectedGroup)) return selectedGroup;
    return familyGroups[0]?.id ?? 'ALL';
  }, [familyGroups, selectedGroup]);

  const filteredBrushes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return brushes.filter(
        (b) =>
          b.nameVi.toLowerCase().includes(q) ||
          b.nameEn.toLowerCase().includes(q) ||
          b.group.toLowerCase().includes(q)
      );
    }
    return brushes.filter((b) => b.family === family && (effectiveGroup === 'ALL' || b.group === effectiveGroup));
  }, [brushes, effectiveGroup, family, query]);

  const muted = darkTheme ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="flex flex-col h-full text-xs">
      {/* Family Selector + Search */}
      <div className={`p-2 space-y-1.5 border-b ${darkTheme ? 'border-slate-700/80' : 'border-slate-200'}`}>
        <div className={`grid grid-cols-3 gap-1 p-0.5 rounded-lg ${darkTheme ? 'bg-slate-800' : 'bg-slate-100'}`}>
          {(
            [
              { id: 'drawing', label: 'Cọ vẽ', icon: <Brush className="h-3 w-3" /> },
              { id: 'sculpt', label: 'Trộn / Sửa', icon: <Droplets className="h-3 w-3" /> },
              { id: 'eraser', label: 'Tẩy', icon: <Eraser className="h-3 w-3" /> },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFamily(f.id);
                setSelectedGroup('ALL');
              }}
              className={`py-1 px-1.5 rounded-md text-[10.5px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                family === f.id
                  ? darkTheme
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : muted
              }`}
            >
              {f.icon}
              <span>{f.label}</span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder={`Tìm trong ${brushes.length} cọ...`}
            className={`w-full h-7 pl-7 pr-2 rounded-md border text-[11px] ${
              darkTheme
                ? 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500'
                : 'bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400'
            }`}
          />
        </div>

        {/* Category Pills (Paint Tool Set) */}
        {!query.trim() && (
          <div className="flex flex-wrap gap-1 pt-0.5 max-h-20 overflow-y-auto">
            {familyGroups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGroup(g.id)}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold transition-colors ${
                  effectiveGroup === g.id
                    ? 'bg-[#2563EB]/15 text-[#2563EB] ring-1 ring-[#2563EB]/40'
                    : darkTheme
                    ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {g.nameVi}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Brush Cards with Real Stroke Preview WebPs */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {filteredBrushes.map((b) => {
          const isSelected = b.id === activeBrushId;
          const previewPath = darkTheme ? b.previewDark || b.previewLight : b.previewLight || b.previewDark;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectBrush(b)}
              className={`w-full text-left rounded-lg border px-2 py-1.5 transition-all ${
                isSelected
                  ? darkTheme
                    ? 'bg-[#2563EB]/25 border-[#3B82F6] ring-1 ring-[#3B82F6]/40'
                    : 'bg-[#DBEAFE]/75 border-[#3B82F6] shadow-xs'
                  : darkTheme
                  ? 'bg-slate-800/45 border-slate-700/60 hover:bg-slate-800'
                  : 'bg-slate-50/80 border-slate-200/80 hover:bg-slate-100/90'
              }`}
            >
              {previewPath && (
                <div className="h-7 w-full flex items-center overflow-hidden">
                  <img
                    src={getAssetUrl(previewPath)}
                    alt={b.nameVi}
                    loading="lazy"
                    draggable={false}
                    className="h-full w-full object-contain object-left opacity-95"
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-1 mt-0.5">
                <span className="text-[11px] font-semibold truncate">{b.nameVi}</span>
                <span
                  className={`text-[9px] font-mono-tech uppercase px-1 py-0.2 rounded shrink-0 ${
                    b.execution === 'Watercolor'
                      ? 'bg-cyan-500/15 text-cyan-600'
                      : b.execution === 'Smudge'
                      ? 'bg-purple-500/15 text-purple-600'
                      : b.execution === 'Liquify'
                      ? 'bg-amber-500/15 text-amber-600'
                      : b.group === 'Oil'
                      ? 'bg-orange-500/15 text-orange-600'
                      : darkTheme
                      ? 'bg-slate-700 text-slate-300'
                      : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {b.execution === 'Watercolor'
                    ? 'Nước'
                    : b.group === 'Oil'
                    ? 'Dầu'
                    : b.execution === 'Smudge'
                    ? 'Trộn'
                    : b.execution === 'Liquify'
                    ? 'Biến dạng'
                    : b.execution === 'Erase'
                    ? 'Tẩy'
                    : b.tipSlugs.length > 0
                    ? 'Đầu cọ'
                    : 'Chuẩn'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ---------- Brush Settings + Interactive Pressure & Tilt Curve Studio ----------

interface BrushSettingsPanelProps {
  preset: StudioBrushPreset | null;
  overrides: BrushOverrideSettings;
  stabilizer: number;
  pressurePoints: PressureCurvePoint[];
  simulateMousePressure: boolean;
  darkTheme?: boolean;
  onChangeOverrides: (patch: Partial<BrushOverrideSettings>) => void;
  onChangeStabilizer: (val: number) => void;
  onChangePressurePoints: (pts: PressureCurvePoint[]) => void;
  onToggleSimulateMousePressure: (v: boolean) => void;
  onResetBrushDefaults: () => void;
}

export const BrushSettingsPanel: React.FC<BrushSettingsPanelProps> = ({
  preset,
  overrides,
  stabilizer,
  pressurePoints,
  simulateMousePressure,
  darkTheme = false,
  onChangeOverrides,
  onChangeStabilizer,
  onChangePressurePoints,
  onToggleSimulateMousePressure,
  onResetBrushDefaults,
}) => {
  const [subTab, setSubTab] = useState<'tool' | 'pressure'>('tool');
  const [draggingPtIdx, setDraggingPtIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const testPadRef = useRef<HTMLCanvasElement | null>(null);
  const testLastRef = useRef<{ x: number; y: number } | null>(null);

  const curveObj = useMemo(() => new PressureResponseCurve(pressurePoints), [pressurePoints]);
  const curveSvgPath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 40; i += 1) {
      const x = i / 40;
      const y = curveObj.map(x);
      pts.push(`${(x * 160).toFixed(1)},${((1 - y) * 110).toFixed(1)}`);
    }
    return `M ${pts.join(' L ')}`;
  }, [curveObj]);

  const isWatercolor = preset?.execution === 'Watercolor';
  const isOilOrWet =
    preset?.group === 'Oil' ||
    preset?.group === 'WetPaint' ||
    preset?.execution === 'Smudge';
  const muted = darkTheme ? 'text-slate-400' : 'text-slate-500';

  const updateCurvePointFromPointer = (clientX: number, clientY: number, idx: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    const nextCurve = new PressureResponseCurve(pressurePoints);
    if (nextCurve.setPoint(idx, [nx, ny])) {
      onChangePressurePoints(nextCurve.getPoints());
    }
  };

  const renderSlider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    display: string,
    onChange: (v: number) => void
  ) => (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className={darkTheme ? 'text-slate-200' : 'text-slate-700'}>{label}</span>
        <span className="font-mono-tech text-[10.5px] tabular-nums text-[#2563EB] font-semibold">
          {display}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
      />
    </div>
  );

  return (
    <div className="p-2.5 space-y-2.5 text-xs">
      {/* Sub-tabs: Tool Controls vs Pressure & Tilt Dynamics */}
      <div className="flex items-center justify-between gap-1">
        <div className={`flex items-center p-0.5 rounded-lg ${darkTheme ? 'bg-slate-800' : 'bg-slate-100'}`}>
          <button
            type="button"
            onClick={() => setSubTab('tool')}
            className={`px-2 py-1 rounded-md text-[10.5px] font-semibold flex items-center gap-1 ${
              subTab === 'tool'
                ? darkTheme
                  ? 'bg-slate-700 text-white'
                  : 'bg-white text-slate-900 shadow-xs'
                : muted
            }`}
          >
            <Sliders className="h-3 w-3" />
            Cọ & Đầu bút
          </button>
          <button
            type="button"
            data-testid="studio-pressure-tab-btn"
            onClick={() => setSubTab('pressure')}
            className={`px-2 py-1 rounded-md text-[10.5px] font-semibold flex items-center gap-1 ${
              subTab === 'pressure'
                ? darkTheme
                  ? 'bg-slate-700 text-white'
                  : 'bg-white text-slate-900 shadow-xs'
                : muted
            }`}
          >
            <Activity className="h-3 w-3" />
            Lực nhấn & Nghiêng
          </button>
        </div>
        <button
          type="button"
          onClick={onResetBrushDefaults}
          title="Đặt lại thông số mặc định của cọ này"
          className={`h-6 w-6 rounded flex items-center justify-center ${
            darkTheme ? 'hover:bg-slate-700 text-slate-400' : 'hover:bg-slate-200 text-slate-500'
          }`}
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>

      {subTab === 'tool' && (
        <div className="space-y-2">
          {renderSlider(
            'Cỡ cọ (Brush size)',
            overrides.size,
            1,
            240,
            1,
            `${Math.round(overrides.size)} px`,
            (v) => onChangeOverrides({ size: v })
          )}
          {renderSlider(
            'Cường độ (Strength)',
            Math.round(overrides.strength * 100),
            1,
            100,
            1,
            `${Math.round(overrides.strength * 100)} %`,
            (v) => onChangeOverrides({ strength: v / 100 })
          )}
          {renderSlider(
            'Độ mờ nét (Opacity)',
            Math.round(overrides.opacity * 100),
            2,
            100,
            1,
            `${Math.round(overrides.opacity * 100)} %`,
            (v) => onChangeOverrides({ opacity: v / 100 })
          )}

          {/* Contextual Paint / Oil / Watercolor Physical Media Sliders */}
          {isOilOrWet && (
            <div className={`pt-1.5 border-t space-y-2 ${darkTheme ? 'border-slate-700/80' : 'border-slate-200'}`}>
              {renderSlider(
                'Lượng sơn (Paint load)',
                Math.round(overrides.paintLoad * 100),
                0,
                100,
                1,
                `${Math.round(overrides.paintLoad * 100)} %`,
                (v) => onChangeOverrides({ paintLoad: v / 100 })
              )}
              {renderSlider(
                'Hút & Trộn màu (Color pickup)',
                Math.round(overrides.colorPickup * 100),
                0,
                100,
                1,
                `${Math.round(overrides.colorPickup * 100)} %`,
                (v) => onChangeOverrides({ colorPickup: v / 100 })
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px]">Pha màu</span>
                <select
                  value={overrides.mixSpace}
                  onChange={(e) => onChangeOverrides({ mixSpace: e.target.value as ColorMixSpace })}
                  className={`h-6 px-1.5 rounded border text-[10.5px] font-medium ${
                    darkTheme
                      ? 'bg-slate-900 border-slate-700 text-slate-200'
                      : 'bg-white border-slate-300 text-slate-800'
                  }`}
                >
                  <option value="Paint">Quang phổ Sơn (Kubelka-Munk)</option>
                  <option value="Oklab">Oklab (Cảm nhận)</option>
                  <option value="LinearRgb">Ánh sáng tuyến tính</option>
                  <option value="Classic">Cổ điển (sRGB)</option>
                </select>
              </div>
            </div>
          )}

          {isWatercolor && (
            <div className={`pt-1.5 border-t space-y-2 ${darkTheme ? 'border-slate-700/80' : 'border-slate-200'}`}>
              {renderSlider(
                'Lượng nước (Water load)',
                Math.round(overrides.waterLoad * 100),
                5,
                100,
                1,
                `${Math.round(overrides.waterLoad * 100)} %`,
                (v) => onChangeOverrides({ waterLoad: v / 100 })
              )}
              {renderSlider(
                'Viền đọng màu (Wet edge)',
                Math.round(overrides.wetEdge * 100),
                0,
                100,
                1,
                `${Math.round(overrides.wetEdge * 100)} %`,
                (v) => onChangeOverrides({ wetEdge: v / 100 })
              )}
            </div>
          )}

          {renderSlider(
            'Ổn định nét (Smoothing)',
            Math.round(stabilizer * 100),
            0,
            85,
            1,
            `${Math.round(stabilizer * 100)} %`,
            (v) => onChangeStabilizer(v / 100)
          )}

          {/* Tip & Grain Section */}
          <div className={`pt-1.5 border-t space-y-2 ${darkTheme ? 'border-slate-700/80' : 'border-slate-200'}`}>
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <PenTool className="h-3 w-3" />
              Đầu cọ & Vân giấy
            </div>
            {renderSlider(
              'Độ cứng (Hardness)',
              Math.round(overrides.hardness * 100),
              5,
              100,
              1,
              `${Math.round(overrides.hardness * 100)} %`,
              (v) => onChangeOverrides({ hardness: v / 100 })
            )}
            {renderSlider(
              'Giãn cách (Spacing)',
              Math.round(overrides.spacing * 100),
              2,
              80,
              1,
              `${Math.round(overrides.spacing * 100)} %`,
              (v) => onChangeOverrides({ spacing: v / 100 })
            )}
            {renderSlider(
              'Bám vân giấy (Grain depth)',
              Math.round(overrides.grainDepth * 100),
              0,
              100,
              1,
              `${Math.round(overrides.grainDepth * 100)} %`,
              (v) => onChangeOverrides({ grainDepth: v / 100 })
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px]">Vuốt nhọn (Taper)</span>
              <select
                value={overrides.taperMode ?? preset?.taper.mode ?? 'Auto'}
                onChange={(e) =>
                  onChangeOverrides({
                    taperMode: e.target.value as 'Off' | 'Auto' | 'Fixed' | 'Proportional',
                  })
                }
                className={`h-6 px-1.5 rounded border text-[10.5px] font-medium ${
                  darkTheme
                    ? 'bg-slate-900 border-slate-700 text-slate-200'
                    : 'bg-white border-slate-300 text-slate-800'
                }`}
              >
                <option value="Auto">Tự động (Auto)</option>
                <option value="Off">Tắt (Off)</option>
                <option value="Fixed">Cố định (Fixed)</option>
                <option value="Proportional">Theo tỉ lệ</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {subTab === 'pressure' && (
        <div className="space-y-2.5">
          {/* Pressure & Mouse Velocity toggles */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="font-semibold">Bật lực nhấn bút cảm ứng (Stylus)</span>
              <input
                type="checkbox"
                checked={overrides.pressureEnabled}
                onChange={(e) => onChangeOverrides({ pressureEnabled: e.target.checked })}
                className="accent-[#2563EB] h-3.5 w-3.5"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className={muted}>Mô phỏng lực nhấn theo tốc độ chuột</span>
              <input
                type="checkbox"
                checked={simulateMousePressure}
                onChange={(e) => onToggleSimulateMousePressure(e.target.checked)}
                className="accent-[#2563EB] h-3.5 w-3.5"
              />
            </label>
          </div>

          {/* Pressure Curve Presets */}
          <div className="flex flex-wrap gap-1">
            {PRESSURE_CURVE_PRESETS.map((cp) => (
              <button
                key={cp.id}
                type="button"
                onClick={() => onChangePressurePoints(cp.points.map(([x, y]) => [x, y]))}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                  darkTheme
                    ? 'bg-slate-800 border-slate-700 hover:border-[#3B82F6] text-slate-200'
                    : 'bg-slate-50 border-slate-200 hover:border-[#2563EB] text-slate-700'
                }`}
              >
                {cp.nameVi}
              </button>
            ))}
          </div>

          {/* Interactive Quadratic B-Spline Pressure Curve Graph */}
          <div className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="font-semibold">Đường cong lực nhấn (kéo điểm)</span>
              <span className={muted}>Click đúp thêm/bớt điểm</span>
            </div>
            <svg
              ref={svgRef}
              viewBox="0 0 160 110"
              onDoubleClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
                const ny = Math.max(0.05, Math.min(0.95, 1 - (e.clientY - rect.top) / rect.height));
                const next = new PressureResponseCurve(pressurePoints);
                if (next.insertPoint([nx, ny]) !== null) {
                  onChangePressurePoints(next.getPoints());
                }
              }}
              onPointerMove={(e) => {
                if (draggingPtIdx === null) return;
                updateCurvePointFromPointer(e.clientX, e.clientY, draggingPtIdx);
              }}
              onPointerUp={() => setDraggingPtIdx(null)}
              className={`w-full h-28 rounded-lg border touch-none cursor-crosshair ${
                darkTheme ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-300'
              }`}
            >
              {/* Grid lines */}
              {[0.25, 0.5, 0.75].map((f) => (
                <React.Fragment key={f}>
                  <line
                    x1={f * 160}
                    y1={0}
                    x2={f * 160}
                    y2={110}
                    stroke={darkTheme ? '#334155' : '#e2e8f0'}
                    strokeWidth="1"
                  />
                  <line
                    x1={0}
                    y1={f * 110}
                    x2={160}
                    y2={f * 110}
                    stroke={darkTheme ? '#334155' : '#e2e8f0'}
                    strokeWidth="1"
                  />
                </React.Fragment>
              ))}
              {/* Linear diagonal guide */}
              <line
                x1={0}
                y1={110}
                x2={160}
                y2={0}
                stroke={darkTheme ? '#475569' : '#cbd5e1'}
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              {/* Active curve */}
              <path d={curveSvgPath} fill="none" stroke="#2563EB" strokeWidth="2.4" />
              {/* Control points */}
              {pressurePoints.map(([px, py], idx) => (
                <circle
                  key={idx}
                  cx={px * 160}
                  cy={(1 - py) * 110}
                  r={idx === pressurePoints.length - 1 ? 4 : 5.5}
                  fill={idx === draggingPtIdx ? '#1D4ED8' : '#FFFFFF'}
                  stroke="#2563EB"
                  strokeWidth="2"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (idx < pressurePoints.length - 1) {
                      (e.currentTarget as Element).setPointerCapture(e.pointerId);
                      setDraggingPtIdx(idx);
                    }
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    const next = new PressureResponseCurve(pressurePoints);
                    if (next.removePoint(idx)) {
                      onChangePressurePoints(next.getPoints());
                    }
                  }}
                  className="cursor-grab active:cursor-grabbing"
                />
              ))}
            </svg>
          </div>

          {/* Tilt Calibration (ported from tilt.rs) */}
          <div className={`pt-1.5 border-t space-y-1.5 ${darkTheme ? 'border-slate-700/80' : 'border-slate-200'}`}>
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-[#2563EB]" />
                Độ nghiêng bút (Tilt Shading)
              </span>
              <input
                type="checkbox"
                checked={overrides.tiltCalibration.enabled}
                onChange={(e) =>
                  onChangeOverrides({
                    tiltCalibration: {
                      ...overrides.tiltCalibration,
                      enabled: e.target.checked,
                    },
                  })
                }
                className="accent-[#2563EB] h-3.5 w-3.5"
              />
            </div>
            {renderSlider(
              'Độ nhạy nghiêng (Tilt)',
              Math.round(overrides.tiltCalibration.sensitivity * 100),
              30,
              200,
              5,
              `${Math.round(overrides.tiltCalibration.sensitivity * 100)} %`,
              (v) =>
                onChangeOverrides({
                  tiltCalibration: {
                    ...overrides.tiltCalibration,
                    sensitivity: v / 100,
                  } as TiltCalibrationState,
                })
            )}
            <div className="flex items-center gap-2 text-[10px]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrides.tiltCalibration.reverseX}
                  onChange={(e) =>
                    onChangeOverrides({
                      tiltCalibration: { ...overrides.tiltCalibration, reverseX: e.target.checked },
                    })
                  }
                />
                Đảo X
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrides.tiltCalibration.reverseY}
                  onChange={(e) =>
                    onChangeOverrides({
                      tiltCalibration: { ...overrides.tiltCalibration, reverseY: e.target.checked },
                    })
                  }
                />
                Đảo Y
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrides.tiltCalibration.swapAxes}
                  onChange={(e) =>
                    onChangeOverrides({
                      tiltCalibration: { ...overrides.tiltCalibration, swapAxes: e.target.checked },
                    })
                  }
                />
                Hoán trục
              </label>
            </div>
          </div>

          {/* Live Pressure Test Pad */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className={muted}>Vùng thử nét lực nhấn</span>
              <button
                type="button"
                onClick={() => {
                  const c = testPadRef.current;
                  c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                }}
                className="text-[#2563EB] hover:underline font-semibold"
              >
                Xóa thử
              </button>
            </div>
            <canvas
              ref={testPadRef}
              width={230}
              height={62}
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                testLastRef.current = {
                  x: ((e.clientX - rect.left) / rect.width) * 230,
                  y: ((e.clientY - rect.top) / rect.height) * 62,
                };
              }}
              onPointerMove={(e) => {
                if (!testLastRef.current || e.buttons !== 1) return;
                const c = testPadRef.current;
                const ctx = c?.getContext('2d');
                if (!c || !ctx) return;
                const rect = c.getBoundingClientRect();
                const nx = ((e.clientX - rect.left) / rect.width) * 230;
                const ny = ((e.clientY - rect.top) / rect.height) * 62;
                const pRaw = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.65;
                const pMapped = overrides.pressureEnabled ? curveObj.map(pRaw) : 0.75;
                ctx.strokeStyle = darkTheme ? '#e2e8f0' : '#0f172a';
                ctx.lineCap = 'round';
                ctx.lineWidth = Math.max(1.2, pMapped * 14);
                ctx.beginPath();
                ctx.moveTo(testLastRef.current.x, testLastRef.current.y);
                ctx.lineTo(nx, ny);
                ctx.stroke();
                testLastRef.current = { x: nx, y: ny };
              }}
              onPointerUp={() => {
                testLastRef.current = null;
              }}
              className={`w-full h-16 rounded-lg border cursor-crosshair touch-none ${
                darkTheme ? 'bg-slate-950 border-slate-700' : 'bg-white border-slate-300'
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
