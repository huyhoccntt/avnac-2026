import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Circle,
  GripVertical,
  Move,
  Palette,
  Pipette,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  getOklchHarmonies,
  hexToOklch,
  maxOklchChromaInSrgb,
  oklchToHex,
  oklchToRgb255,
  STUDIO_COLOR_PALETTES,
  type HarmonyMode,
} from '../../studio/colorMath';
import { hexToHsv, hexToRgba, hsvToHex, rgbaToHex } from '../../utils/proStudioLogic';

interface StudioColorPanelProps {
  fgColor: string;
  bgColor: string;
  recentColors: string[];
  transparentMode: boolean;
  darkTheme?: boolean;
  isFloating?: boolean;
  onChangeFg: (hex: string) => void;
  onSwapColors: () => void;
  onToggleTransparentMode: () => void;
  onPickEyedropper: () => void;
  onUndockOrFloat?: () => void;
}

type ColorTab = 'wheel' | 'palettes' | 'harmony';
type WheelShape = 'oklch-disk' | 'hsv-square' | 'sliders';

const WHEEL_SIZE = 188;
const OUTER_R = 88;
const INNER_R = 69;
const DISC_R = 62;

export const StudioColorPanel: React.FC<StudioColorPanelProps> = ({
  fgColor,
  bgColor,
  recentColors,
  transparentMode,
  darkTheme = false,
  isFloating = false,
  onChangeFg,
  onSwapColors,
  onToggleTransparentMode,
  onPickEyedropper,
  onUndockOrFloat,
}) => {
  const [tab, setTab] = useState<ColorTab>('wheel');
  const [shape, setShape] = useState<WheelShape>('oklch-disk');
  const [harmonyMode, setHarmonyMode] = useState<HarmonyMode>('complementary');
  const [selectedPaletteId, setSelectedPaletteId] = useState(STUDIO_COLOR_PALETTES[0].id);
  const [customSwatches, setCustomSwatches] = useState<string[]>([]);
  const [hexDraft, setHexDraft] = useState(fgColor);

  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const svSquareRef = useRef<HTMLDivElement | null>(null);
  const wheelDragRef = useRef<'none' | 'ring' | 'disc'>('none');

  const oklch = useMemo(() => hexToOklch(fgColor), [fgColor]);
  const hsv = useMemo(() => hexToHsv(fgColor), [fgColor]);
  const [r, g, b] = useMemo(() => hexToRgba(fgColor), [fgColor]);

  useEffect(() => {
    setHexDraft(fgColor);
  }, [fgColor]);

  // Render crisp OKLCH Perceptual Color Wheel (Hue ring + inner perceptual L/C disc!)
  useEffect(() => {
    if (tab !== 'wheel' || shape !== 'oklch-disk') return;
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE);
    const d = img.data;
    const cx = WHEEL_SIZE * 0.5;
    const cy = WHEEL_SIZE * 0.5;
    const activeH = oklch.h;

    for (let y = 0; y < WHEEL_SIZE; y += 1) {
      const dy = y - cy;
      for (let x = 0; x < WHEEL_SIZE; x += 1) {
        const dx = x - cx;
        const dist = Math.hypot(dx, dy);
        const o = (y * WHEEL_SIZE + x) * 4;

        if (dist >= INNER_R && dist <= OUTER_R) {
          // Outer OKLCH Hue Ring (perceptually balanced chroma)
          let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (deg < 0) deg += 360;
          const maxC = maxOklchChromaInSrgb(0.68, deg);
          const [rr, gg, bb] = oklchToRgb255(0.68, maxC * 0.95, deg);
          const edgeAlpha =
            dist > OUTER_R - 1.2
              ? Math.max(0, (OUTER_R - dist) / 1.2)
              : dist < INNER_R + 1.2
              ? Math.max(0, (dist - INNER_R) / 1.2)
              : 1;
          d[o] = rr;
          d[o + 1] = gg;
          d[o + 2] = bb;
          d[o + 3] = Math.round(edgeAlpha * 255);
        } else if (dist <= DISC_R) {
          // Inner perceptual Lightness (vertical) × Chroma (horizontal) disc for active Hue
          const normX = Math.max(0, Math.min(1, (dx + DISC_R) / (DISC_R * 2)));
          const normY = Math.max(0, Math.min(1, 1 - (dy + DISC_R) / (DISC_R * 2)));
          const maxC = maxOklchChromaInSrgb(normY, activeH);
          const [rr, gg, bb] = oklchToRgb255(normY, normX * maxC, activeH);
          const edgeAlpha = dist > DISC_R - 1.2 ? Math.max(0, (DISC_R - dist) / 1.2) : 1;
          d[o] = rr;
          d[o + 1] = gg;
          d[o + 2] = bb;
          d[o + 3] = Math.round(edgeAlpha * 255);
        } else {
          d[o + 3] = 0;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [tab, shape, oklch.h]);

  const pickFromWheelClient = (clientX: number, clientY: number, forceMode?: 'ring' | 'disc') => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * WHEEL_SIZE;
    const y = ((clientY - rect.top) / rect.height) * WHEEL_SIZE;
    const cx = WHEEL_SIZE * 0.5;
    const cy = WHEEL_SIZE * 0.5;
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.hypot(dx, dy);

    const mode = forceMode ?? (dist >= INNER_R - 4 ? 'ring' : 'disc');
    if (mode === 'ring') {
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      const maxC = maxOklchChromaInSrgb(oklch.l, deg);
      onChangeFg(oklchToHex(oklch.l, Math.min(Math.max(0.05, oklch.c), maxC), deg));
    } else {
      let lx = dx;
      let ly = dy;
      if (dist > DISC_R) {
        lx = (dx / dist) * DISC_R;
        ly = (dy / dist) * DISC_R;
      }
      const normX = Math.max(0, Math.min(1, (lx + DISC_R) / (DISC_R * 2)));
      const normY = Math.max(0, Math.min(1, 1 - (ly + DISC_R) / (DISC_R * 2)));
      const maxC = maxOklchChromaInSrgb(normY, oklch.h);
      onChangeFg(oklchToHex(normY, normX * maxC, oklch.h));
    }
  };

  const hueRad = (oklch.h * Math.PI) / 180;
  const ringMid = (OUTER_R + INNER_R) * 0.5;
  const ringCursorX = WHEEL_SIZE * 0.5 + Math.cos(hueRad) * ringMid;
  const ringCursorY = WHEEL_SIZE * 0.5 + Math.sin(hueRad) * ringMid;

  const currentMaxC = Math.max(0.001, maxOklchChromaInSrgb(oklch.l, oklch.h));
  const discFracX = Math.max(0, Math.min(1, oklch.c / currentMaxC));
  const discFracY = Math.max(0, Math.min(1, 1 - oklch.l));
  let discCursorDx = (discFracX * 2 - 1) * DISC_R;
  let discCursorDy = (discFracY * 2 - 1) * DISC_R;
  const discCursorDist = Math.hypot(discCursorDx, discCursorDy);
  if (discCursorDist > DISC_R - 2) {
    discCursorDx = (discCursorDx / discCursorDist) * (DISC_R - 2);
    discCursorDy = (discCursorDy / discCursorDist) * (DISC_R - 2);
  }
  const discCursorX = WHEEL_SIZE * 0.5 + discCursorDx;
  const discCursorY = WHEEL_SIZE * 0.5 + discCursorDy;

  const harmonies = useMemo(() => getOklchHarmonies(fgColor, harmonyMode), [fgColor, harmonyMode]);
  const activePalette = useMemo(
    () => STUDIO_COLOR_PALETTES.find((p) => p.id === selectedPaletteId) ?? STUDIO_COLOR_PALETTES[0],
    [selectedPaletteId]
  );

  const mutedText = darkTheme ? 'text-slate-400' : 'text-slate-500';
  const subtleBorder = darkTheme ? 'border-slate-700/80' : 'border-slate-200/90';
  const pillBg = darkTheme ? 'bg-slate-800/90' : 'bg-slate-100';

  return (
    <div className="p-2.5 space-y-2.5 text-xs">
      {/* Top Tabs + Float / Undock button */}
      <div className="flex items-center justify-between gap-1">
        <div className={`flex items-center p-0.5 rounded-lg ${pillBg}`}>
          {(
            [
              { id: 'wheel', label: 'Màu', icon: <Circle className="h-3 w-3" /> },
              { id: 'palettes', label: 'Bảng màu', icon: <Palette className="h-3 w-3" /> },
              { id: 'harmony', label: 'Phối', icon: <Sparkles className="h-3 w-3" /> },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                tab === item.id
                  ? darkTheme
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : mutedText
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onPickEyedropper}
            title="Hút màu trên tranh (I)"
            className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors ${
              darkTheme ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200/80 text-slate-600'
            }`}
          >
            <Pipette className="h-3.5 w-3.5" />
          </button>
          {onUndockOrFloat && !isFloating && (
            <button
              type="button"
              data-testid="studio-color-float-btn"
              onClick={onUndockOrFloat}
              title="Tách bảng màu nổi để kéo di chuyển tự do"
              className={`h-7 px-1.5 rounded-md flex items-center gap-0.5 text-[10px] font-semibold transition-colors ${
                darkTheme
                  ? 'bg-slate-800 hover:bg-slate-700 text-sky-300'
                  : 'bg-blue-50 hover:bg-blue-100 text-[#2563EB]'
              }`}
            >
              <Move className="h-3 w-3" />
              <GripVertical className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {tab === 'wheel' && (
        <>
          {/* OKLCH telemetry + mode switchers */}
          <div className="flex items-center justify-between text-[10px]">
            <div className="flex items-center gap-1.5 font-mono-tech tabular-nums">
              <span className="font-bold text-[#2563EB]">OKLCH</span>
              <span className={mutedText}>{Math.round(oklch.l * 100)}%</span>
              <span className={mutedText}>{oklch.c.toFixed(3)}</span>
              <span className={mutedText}>{Math.round(oklch.h)}°</span>
            </div>
            <div className={`flex items-center gap-0.5 p-0.5 rounded-md ${pillBg}`}>
              <button
                type="button"
                onClick={() => setShape('oklch-disk')}
                title="Vòng màu OKLCH"
                className={`h-5 w-5 rounded flex items-center justify-center ${
                  shape === 'oklch-disk'
                    ? darkTheme
                      ? 'bg-slate-600 text-white'
                      : 'bg-white text-slate-900 shadow-xs'
                    : mutedText
                }`}
              >
                <Circle className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setShape('hsv-square')}
                title="Ô vuông HSV cổ điển"
                className={`h-5 w-5 rounded flex items-center justify-center ${
                  shape === 'hsv-square'
                    ? darkTheme
                      ? 'bg-slate-600 text-white'
                      : 'bg-white text-slate-900 shadow-xs'
                    : mutedText
                }`}
              >
                <Square className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setShape('sliders')}
                title="Thanh trượt chi tiết"
                className={`h-5 w-5 rounded flex items-center justify-center ${
                  shape === 'sliders'
                    ? darkTheme
                      ? 'bg-slate-600 text-white'
                      : 'bg-white text-slate-900 shadow-xs'
                    : mutedText
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
              </button>
            </div>
          </div>

          {shape === 'oklch-disk' && (
            <div className="relative mx-auto" style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}>
              <canvas
                ref={wheelCanvasRef}
                width={WHEEL_SIZE}
                height={WHEEL_SIZE}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const rect = e.currentTarget.getBoundingClientRect();
                  const dist = Math.hypot(
                    ((e.clientX - rect.left) / rect.width) * WHEEL_SIZE - WHEEL_SIZE * 0.5,
                    ((e.clientY - rect.top) / rect.height) * WHEEL_SIZE - WHEEL_SIZE * 0.5
                  );
                  const mode = dist >= INNER_R - 4 ? 'ring' : 'disc';
                  wheelDragRef.current = mode;
                  pickFromWheelClient(e.clientX, e.clientY, mode);
                }}
                onPointerMove={(e) => {
                  if (wheelDragRef.current === 'none') return;
                  pickFromWheelClient(e.clientX, e.clientY, wheelDragRef.current);
                }}
                onPointerUp={(e) => {
                  wheelDragRef.current = 'none';
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                }}
                className="w-full h-full cursor-crosshair touch-none"
              />
              {/* Hue ring indicator */}
              <div
                style={{ left: `${ringCursorX}px`, top: `${ringCursorY}px` }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.65)]"
              />
              {/* Inner L/C disc indicator */}
              <div
                style={{
                  left: `${discCursorX}px`,
                  top: `${discCursorY}px`,
                  backgroundColor: fgColor,
                }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-4 w-4 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.7)]"
              />
            </div>
          )}

          {shape === 'hsv-square' && (
            <div className="space-y-2">
              <div
                ref={svSquareRef}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const rect = e.currentTarget.getBoundingClientRect();
                  const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
                  onChangeFg(hsvToHex(hsv.h, s, v));
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
                  onChangeFg(hsvToHex(hsv.h, s, v));
                }}
                style={{
                  backgroundColor: hsvToHex(hsv.h, 1, 1),
                  backgroundImage:
                    'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
                }}
                className="relative h-36 w-full rounded-lg border border-slate-300/80 cursor-crosshair touch-none"
              >
                <div
                  style={{
                    left: `${hsv.s * 100}%`,
                    top: `${(1 - hsv.v) * 100}%`,
                    backgroundColor: fgColor,
                  }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.65)]"
                />
              </div>
              <input
                type="range"
                min={0}
                max={359}
                value={hsv.h}
                onChange={(e) => onChangeFg(hsvToHex(Number(e.target.value), hsv.s, hsv.v))}
                style={{
                  background:
                    'linear-gradient(to right,#ff0000,#ffff00,#00ff00,#00ffff,#0000ff,#ff00ff,#ff0000)',
                }}
                className="w-full h-3 rounded-full appearance-none cursor-pointer"
              />
            </div>
          )}

          {shape === 'sliders' && (
            <div className="space-y-2 py-1">
              {[
                { label: 'L (Độ sáng)', val: Math.round(oklch.l * 100), min: 0, max: 100, unit: '%', onCh: (v: number) => onChangeFg(oklchToHex(v / 100, oklch.c, oklch.h)) },
                { label: 'C (Sắc độ)', val: Math.round(oklch.c * 1000), min: 0, max: 350, unit: '', onCh: (v: number) => onChangeFg(oklchToHex(oklch.l, v / 1000, oklch.h)) },
                { label: 'H (Tông màu)', val: Math.round(oklch.h), min: 0, max: 359, unit: '°', onCh: (v: number) => onChangeFg(oklchToHex(oklch.l, oklch.c, v)) },
                { label: 'R', val: r, min: 0, max: 255, unit: '', onCh: (v: number) => onChangeFg(rgbaToHex(v, g, b)) },
                { label: 'G', val: g, min: 0, max: 255, unit: '', onCh: (v: number) => onChangeFg(rgbaToHex(r, v, b)) },
                { label: 'B', val: b, min: 0, max: 255, unit: '', onCh: (v: number) => onChangeFg(rgbaToHex(r, g, v)) },
              ].map((row) => (
                <div key={row.label} className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className={mutedText}>{row.label}</span>
                    <span className="font-mono-tech tabular-nums">
                      {row.val}
                      {row.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={row.min}
                    max={row.max}
                    value={row.val}
                    onChange={(e) => row.onCh(Number(e.target.value))}
                    className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Dual Primary / Secondary / Swap / Transparent / Hex Row */}
          <div className={`pt-2 border-t ${subtleBorder} flex items-center justify-between gap-2`}>
            <div className="flex items-center gap-1.5">
              <div className="relative h-9 w-11 shrink-0">
                <button
                  type="button"
                  onClick={onSwapColors}
                  title="Màu phụ (nhấn để đảo X)"
                  style={{ backgroundColor: bgColor }}
                  className="absolute right-0 bottom-0 h-6 w-6 rounded-full border-2 border-white shadow-sm ring-1 ring-slate-300"
                />
                <div
                  title={`Màu chính ${fgColor}`}
                  style={{ backgroundColor: fgColor }}
                  className="absolute left-0 top-0 h-7 w-7 rounded-full border-2 border-white shadow-md ring-1 ring-slate-400"
                />
              </div>
              <button
                type="button"
                onClick={onSwapColors}
                title="Đảo màu chính/phụ (X)"
                className={`h-6 w-6 rounded-md flex items-center justify-center ${
                  darkTheme ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200/80 text-slate-600'
                }`}
              >
                <ArrowLeftRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={onToggleTransparentMode}
                title="Chế độ tô trong suốt (biến cọ hiện tại thành tẩy giữ nguyên đầu cọ!)"
                style={{
                  backgroundImage:
                    'linear-gradient(45deg,#cbd5e1 25%,transparent 25%,transparent 75%,#cbd5e1 75%),linear-gradient(45deg,#cbd5e1 25%,#fff 25%,#fff 75%,#cbd5e1 75%)',
                  backgroundSize: '8px 8px',
                  backgroundPosition: '0 0, 4px 4px',
                }}
                className={`h-6 w-6 rounded-full border-2 transition-all ${
                  transparentMode
                    ? 'border-[#2563EB] ring-2 ring-[#2563EB]/40 scale-105'
                    : 'border-slate-300 opacity-85 hover:opacity-100'
                }`}
              />
            </div>

            <input
              type="text"
              value={hexDraft}
              onChange={(e) => {
                const v = e.target.value.toUpperCase();
                setHexDraft(v);
                if (/^#[0-9A-F]{6}$/.test(v)) onChangeFg(v);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              maxLength={7}
              className={`w-20 h-7 px-1.5 rounded-md border font-mono-tech text-[11px] uppercase text-center ${
                darkTheme
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-slate-50 border-slate-300 text-slate-800'
              }`}
            />
          </div>

          {/* Recent Colors Strip */}
          <div className="flex items-center gap-1 pt-0.5">
            {recentColors.slice(0, 8).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChangeFg(c)}
                title={c}
                style={{ backgroundColor: c }}
                className={`h-5 flex-1 rounded-sm border transition-transform hover:scale-105 ${
                  fgColor === c ? 'border-[#2563EB] ring-1 ring-[#2563EB]' : 'border-slate-300/70'
                }`}
              />
            ))}
          </div>
        </>
      )}

      {tab === 'palettes' && (
        <div className="space-y-2">
          <div className="flex items-center gap-1">
            <select
              value={selectedPaletteId}
              onChange={(e) => setSelectedPaletteId(e.target.value)}
              className={`flex-1 h-7 px-2 rounded-md border text-[11px] font-medium ${
                darkTheme
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-slate-300 text-slate-800'
              }`}
            >
              {STUDIO_COLOR_PALETTES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameVi}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                setCustomSwatches((prev) =>
                  prev.includes(fgColor) ? prev : [fgColor, ...prev].slice(0, 15)
                )
              }
              title="Lưu màu hiện tại vào bảng cá nhân"
              className="h-7 px-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center gap-1 text-[10px] font-semibold"
            >
              <Plus className="h-3 w-3" />
              Lưu
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {activePalette.colors.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChangeFg(c)}
                title={c}
                style={{ backgroundColor: c }}
                className={`h-7 rounded-md border transition-transform hover:scale-105 ${
                  fgColor === c ? 'border-[#2563EB] ring-2 ring-[#2563EB]/50' : 'border-slate-300/70'
                }`}
              />
            ))}
          </div>

          {customSwatches.length > 0 && (
            <div className={`pt-2 border-t ${subtleBorder} space-y-1`}>
              <span className={`text-[10px] font-semibold ${mutedText}`}>Màu đã lưu của bạn</span>
              <div className="grid grid-cols-5 gap-1.5">
                {customSwatches.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onChangeFg(c)}
                    style={{ backgroundColor: c }}
                    className="h-6 rounded-md border border-slate-300/80"
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'harmony' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['complementary', 'Bổ túc'],
                ['analogous', 'Tương đồng'],
                ['triadic', 'Tam giác'],
                ['split', 'Bổ túc tách'],
                ['tetradic', 'Tứ giác'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setHarmonyMode(m)}
                className={`py-1 px-1.5 rounded-md text-[10px] font-semibold border transition-colors ${
                  harmonyMode === m
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : darkTheme
                    ? 'bg-slate-800 border-slate-700 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5 h-16">
            {harmonies.map((hex, i) => (
              <button
                key={`${hex}-${i}`}
                type="button"
                onClick={() => onChangeFg(hex)}
                style={{ backgroundColor: hex }}
                className="flex-1 rounded-lg border border-black/15 flex flex-col justify-end p-1 shadow-xs hover:scale-[1.03] transition-transform"
              >
                <span className="px-1 py-0.5 rounded bg-black/55 text-white font-mono-tech text-[9px] self-center">
                  {hex}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
