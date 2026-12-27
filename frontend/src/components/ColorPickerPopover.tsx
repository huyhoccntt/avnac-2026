import React, { useEffect, useRef, useState } from 'react';
import { Ban, Pipette } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  buildLinearGradient,
  extractPrimaryHex,
  GRADIENT_PRESETS,
  isGradientColor,
  parseLinearGradient,
  SOLID_COLOR_SWATCHES,
} from '../utils/colorStyles';

interface EyeDropperInstance {
  open: () => Promise<{ sRGBHex: string }>;
}

interface WindowWithEyeDropper extends Window {
  EyeDropper?: new () => EyeDropperInstance;
}

interface ColorPickerPopoverProps {
  value: string;
  onChange: (nextColor: string) => void;
  label: string;
  allowGradient?: boolean;
  allowNoFill?: boolean;
  isNoFill?: boolean;
  onSelectNoFill?: () => void;
  compact?: boolean;
  align?: 'left' | 'right';
  testId?: string;
}

const GRADIENT_ANGLES = [0, 45, 90, 135, 180];

export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  value,
  onChange,
  label,
  allowGradient = true,
  allowNoFill = false,
  isNoFill = false,
  onSelectNoFill,
  compact = false,
  align = 'left',
  testId,
}) => {
  const { t, isEn } = useLanguage();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'solid' | 'gradient'>(() =>
    allowGradient && isGradientColor(value) ? 'gradient' : 'solid'
  );
  const [eyedropperNotice, setEyedropperNotice] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const nativeColorRef = useRef<HTMLInputElement | null>(null);

  const isGrad = isGradientColor(value);
  const parsedGrad = isGrad
    ? parseLinearGradient(value)
    : { angle: 135, color1: extractPrimaryHex(value, '#2563EB'), color2: '#06B6D4' };
  const primaryHex = extractPrimaryHex(value, '#2563EB');

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  const handleOpenToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setTab(allowGradient && isGradientColor(value) ? 'gradient' : 'solid');
        setEyedropperNotice(null);
      }
      return next;
    });
  };

  const handleEyeDropper = async () => {
    setEyedropperNotice(null);
    const ctor = (window as WindowWithEyeDropper).EyeDropper;
    if (ctor) {
      try {
        const dropper = new ctor();
        const result = await dropper.open();
        if (result?.sRGBHex) {
          onChange(result.sRGBHex);
        }
      } catch {
        // User pressed Escape or canceled eyedropper
      }
      return;
    }
    // Graceful fallback when EyeDropper API is unavailable
    nativeColorRef.current?.click();
    setEyedropperNotice(
      t(
        'Trình duyệt không hỗ trợ ống hút trực tiếp — đã mở bảng chọn màu.',
        'Browser EyeDropper unavailable — opened color picker instead.'
      )
    );
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        data-testid={testId}
        onClick={handleOpenToggle}
        aria-label={label}
        aria-expanded={open}
        title={label}
        className={`h-7 flex items-center gap-1.5 border transition-colors ${
          compact ? 'px-1.5' : 'px-2'
        } ${
          open
            ? 'bg-[#111827] text-white border-[#111827]'
            : 'bg-white text-[#111827] border-slate-200 hover:bg-slate-100'
        }`}
      >
        <span
          className="relative h-4 w-4 border border-slate-300 shrink-0 overflow-hidden bg-white"
          style={
            isNoFill
              ? undefined
              : {
                  background: isGrad ? value : primaryHex,
                }
          }
        >
          {isNoFill && (
            <span
              aria-hidden="true"
              className="absolute inset-0 block"
              style={{
                background:
                  'linear-gradient(135deg, transparent 44%, #DC2626 44%, #DC2626 56%, transparent 56%)',
              }}
            />
          )}
        </span>
        {!compact && <span className="text-[11px] font-semibold whitespace-nowrap">{label}</span>}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={label}
          data-testid={testId ? `${testId}-popover` : undefined}
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute top-full mt-1.5 z-50 w-68 bg-white border border-slate-200 shadow-2xl p-3 text-[#111827] ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {/* Header & Solid/Gradient Tabs */}
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="font-display text-[11.5px] font-bold truncate">{label}</span>
            {allowGradient && (
              <div className="flex border border-slate-200 bg-slate-50 p-0.5 text-[10.5px] font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => setTab('solid')}
                  className={`px-2 py-0.5 transition-colors ${
                    tab === 'solid'
                      ? 'bg-[#111827] text-white'
                      : 'text-slate-600 hover:text-[#111827]'
                  }`}
                >
                  {t('Màu đơn', 'Solid')}
                </button>
                <button
                  type="button"
                  data-testid={testId ? `${testId}-gradient-tab` : undefined}
                  onClick={() => setTab('gradient')}
                  className={`px-2 py-0.5 transition-colors ${
                    tab === 'gradient'
                      ? 'bg-[#111827] text-white'
                      : 'text-slate-600 hover:text-[#111827]'
                  }`}
                >
                  Gradient
                </button>
              </div>
            )}
          </div>

          {/* Optional No-Fill Option (PowerPoint Shape Fill) */}
          {allowNoFill && onSelectNoFill && (
            <button
              type="button"
              data-testid={testId ? `${testId}-no-fill` : undefined}
              onClick={() => {
                onSelectNoFill();
              }}
              aria-pressed={isNoFill}
              className={`w-full mb-2.5 h-7 px-2.5 flex items-center justify-between border text-[11px] font-semibold transition-colors ${
                isNoFill
                  ? 'bg-red-50 text-red-700 border-red-300'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Ban className="h-3.5 w-3.5 text-red-600" />
                <span>{t('Không tô nền (No Fill)', 'No Fill (Transparent)')}</span>
              </span>
              {isNoFill && <span className="font-mono-tech text-[9.5px] uppercase">ON</span>}
            </button>
          )}

          {tab === 'solid' ? (
            <div>
              {/* Curated Solid Swatches */}
              <div className="grid grid-cols-6 gap-1.5 mb-3">
                {SOLID_COLOR_SWATCHES.map((swatch) => {
                  const selected =
                    !isNoFill && !isGrad && primaryHex.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => onChange(swatch.hex)}
                      title={isEn ? swatch.nameEn : swatch.nameVi}
                      aria-label={isEn ? swatch.nameEn : swatch.nameVi}
                      className={`h-7 w-full border transition-transform ${
                        selected
                          ? 'border-[#111827] scale-105 ring-2 ring-[#2563EB]'
                          : 'border-slate-300 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
              </div>

              {/* Custom Color + Hex Input + Eyedropper (Pick màu) */}
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5">
                <label
                  title={t('Chọn màu tùy ý', 'Custom Color')}
                  className="h-8 w-8 border border-slate-300 cursor-pointer shrink-0 overflow-hidden"
                  style={{ backgroundColor: primaryHex }}
                >
                  <input
                    ref={nativeColorRef}
                    type="color"
                    value={primaryHex.length === 7 ? primaryHex : '#2563EB'}
                    onChange={(e) => onChange(e.target.value)}
                    aria-label={t('Chọn màu tùy ý', 'Pick custom color')}
                    className="opacity-0 w-full h-full cursor-pointer"
                  />
                </label>
                <input
                  type="text"
                  value={isNoFill ? 'NONE' : primaryHex.toUpperCase()}
                  onChange={(e) => {
                    const next = e.target.value.trim();
                    if (/^#[0-9a-fA-F]{6}$/.test(next)) {
                      onChange(next);
                    }
                  }}
                  aria-label={t('Mã màu Hex', 'Hex color code')}
                  className="flex-1 min-w-0 h-8 px-2 font-mono-tech text-[11px] font-semibold bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:outline-none"
                />
                <button
                  type="button"
                  data-testid={testId ? `${testId}-eyedropper` : undefined}
                  onClick={handleEyeDropper}
                  title={t('Pick màu từ màn hình (Eyedropper)', 'Pick color from screen (Eyedropper)')}
                  aria-label={t('Pick màu', 'Eyedropper')}
                  className="h-8 px-2.5 flex items-center gap-1 bg-slate-100 hover:bg-[#111827] hover:text-white text-slate-700 border border-slate-200 text-[11px] font-semibold transition-colors shrink-0"
                >
                  <Pipette className="h-3.5 w-3.5" />
                  <span>{t('Pick', 'Pick')}</span>
                </button>
              </div>
              {eyedropperNotice && (
                <p className="mt-1.5 text-[10px] text-slate-500 leading-snug">{eyedropperNotice}</p>
              )}
            </div>
          ) : (
            <div>
              {/* Gradient Presets */}
              <div className="grid grid-cols-4 gap-1.5 mb-3">
                {GRADIENT_PRESETS.map((preset) => {
                  const selected = !isNoFill && value === preset.css;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={testId ? `${testId}-grad-${preset.id}` : undefined}
                      onClick={() => onChange(preset.css)}
                      title={isEn ? preset.nameEn : preset.nameVi}
                      aria-label={isEn ? preset.nameEn : preset.nameVi}
                      className={`h-8 w-full border transition-transform ${
                        selected
                          ? 'border-[#111827] scale-105 ring-2 ring-[#2563EB]'
                          : 'border-slate-300 hover:scale-105'
                      }`}
                      style={{ background: preset.css }}
                    />
                  );
                })}
              </div>

              {/* Custom 2-Stop Gradient Builder */}
              <div className="pt-2.5 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold text-slate-600">
                    {t('Tùy chỉnh Gradient', 'Custom Gradient')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <label
                      title={t('Màu bắt đầu', 'Start color')}
                      className="h-6 w-6 border border-slate-300 cursor-pointer overflow-hidden"
                      style={{ backgroundColor: parsedGrad.color1 }}
                    >
                      <input
                        type="color"
                        value={parsedGrad.color1}
                        onChange={(e) =>
                          onChange(buildLinearGradient(parsedGrad.angle, e.target.value, parsedGrad.color2))
                        }
                        aria-label={t('Màu gradient 1', 'Gradient stop 1')}
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                    <span className="text-[10px] text-slate-400">→</span>
                    <label
                      title={t('Màu kết thúc', 'End color')}
                      className="h-6 w-6 border border-slate-300 cursor-pointer overflow-hidden"
                      style={{ backgroundColor: parsedGrad.color2 }}
                    >
                      <input
                        type="color"
                        value={parsedGrad.color2}
                        onChange={(e) =>
                          onChange(buildLinearGradient(parsedGrad.angle, parsedGrad.color1, e.target.value))
                        }
                        aria-label={t('Màu gradient 2', 'Gradient stop 2')}
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                {/* Angle Buttons */}
                <div className="grid grid-cols-5 gap-1">
                  {GRADIENT_ANGLES.map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() =>
                        onChange(buildLinearGradient(deg, parsedGrad.color1, parsedGrad.color2))
                      }
                      className={`h-6 font-mono-tech text-[10px] font-bold border transition-colors ${
                        parsedGrad.angle === deg
                          ? 'bg-[#111827] text-white border-[#111827]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
