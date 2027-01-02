import React, { useMemo } from 'react';
import { Check, Monitor, Smartphone, Sparkles, X } from 'lucide-react';
import {
  detectRecommendedStudioUiMode,
  type StudioUiMode,
} from '../../utils/ibisStudioTools';

interface StudioModePickerModalProps {
  darkTheme?: boolean;
  onSelectMode: (mode: StudioUiMode) => void;
  onCancel: () => void;
}

export const StudioModePickerModal: React.FC<StudioModePickerModalProps> = ({
  darkTheme = false,
  onSelectMode,
  onCancel,
}) => {
  const recommended = useMemo<StudioUiMode>(() => {
    if (typeof window === 'undefined') return 'pc';
    const hasCoarse =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    return detectRecommendedStudioUiMode(window.innerWidth, hasCoarse);
  }, []);

  const surface = darkTheme
    ? 'bg-[#1e2128]/95 border-slate-700 text-slate-100'
    : 'bg-white/95 border-slate-200 text-[#111827]';

  const renderCard = (
    mode: StudioUiMode,
    title: string,
    subtitle: string,
    features: string[],
    icon: React.ReactNode
  ) => {
    const isRec = recommended === mode;
    return (
      <button
        type="button"
        data-testid={`studio-mode-picker-${mode}`}
        onClick={() => onSelectMode(mode)}
        className={`group relative text-left p-4 border transition-all cursor-pointer flex flex-col gap-3 ${
          isRec
            ? darkTheme
              ? 'bg-[#1d2840]/90 border-[#3B82F6] hover:border-[#60A5FA]'
              : 'bg-[#EFF6FF]/95 border-[#2563EB] hover:bg-[#DBEAFE]/70 shadow-sm'
            : darkTheme
            ? 'bg-slate-800/70 border-slate-700 hover:border-slate-500'
            : 'bg-slate-50/90 border-slate-200 hover:border-[#93C5FD] hover:bg-white'
        }`}
      >
        {isRec && (
          <span className="inline-flex items-center gap-1 self-start px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-[#FACC15] text-[#111827] border border-[#EAB308]">
            <Sparkles className="h-2.5 w-2.5" />
            Khuyên dùng cho thiết bị này
          </span>
        )}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`h-10 w-10 flex items-center justify-center border shrink-0 ${
                isRec
                  ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                  : darkTheme
                  ? 'bg-slate-700 border-slate-600 text-slate-100'
                  : 'bg-white border-slate-300 text-[#111827]'
              }`}
            >
              {icon}
            </div>
            <div>
              <div className="font-display text-sm font-bold leading-tight">{title}</div>
              <div className={`text-[11px] mt-0.5 ${darkTheme ? 'text-slate-400' : 'text-slate-500'}`}>
                {subtitle}
              </div>
            </div>
          </div>
          <span
            className={`h-5 w-5 flex items-center justify-center border shrink-0 transition-colors ${
              isRec
                ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                : 'border-slate-300 text-transparent group-hover:border-[#2563EB]'
            }`}
          >
            <Check className="h-3 w-3" />
          </span>
        </div>

        <ul className="space-y-1.5 text-[11.5px]">
          {features.map((item) => (
            <li
              key={item}
              className={`flex items-start gap-2 ${darkTheme ? 'text-slate-300' : 'text-slate-600'}`}
            >
              <span className="mt-1.5 h-1 w-1 bg-[#2563EB] shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </button>
    );
  };

  return (
    <div
      data-testid="studio-mode-picker-modal"
      data-studio-ui="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute inset-0 z-[120] bg-slate-950/35 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chọn giao diện Anva Studio"
        className={`w-full max-w-2xl border shadow-2xl p-5 space-y-4 ${surface}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase tracking-widest bg-[#EFF6FF] border border-[#93C5FD] text-[#1D4ED8]">
                ANVA STUDIO
              </span>
            </div>
            <h2 className="font-display text-lg font-bold mt-2 leading-snug">
              Chọn giao diện vẽ phù hợp
            </h2>
            <p className={`text-xs mt-1 ${darkTheme ? 'text-slate-400' : 'text-slate-500'}`}>
              Bạn có thể chuyển đổi qua lại giữa Giao diện PC và Điện thoại bất cứ lúc nào khi đang vẽ.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            title="Quay lại bảng trắng"
            className={`h-8 w-8 flex items-center justify-center border cursor-pointer transition-colors ${
              darkTheme
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                : 'border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-[#111827]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {renderCard(
            'pc',
            'Anva Studio',
            'Giao diện PC / Bảng vẽ',
            [
              'Không gian Phác thảo · Lên màu · Ảnh chuyên sâu',
              '167 cọ vẽ, phím tắt chuẩn bảng vẽ & Force Fade',
              'Thước nam châm, Dây kéo nét & Tô vùng tham chiếu',
            ],
            <Monitor className="h-5 w-5" />
          )}
          {renderCard(
            'mobile',
            'Anva Mobile Studio',
            'Giao diện Điện thoại / iPad',
            [
              'Thanh 1 hàng gọn kiểu ibisPaint X, đổi Cọ ↔ Tẩy 1 chạm',
              'Chạm 2 ngón Undo · 3 ngón Redo · Xoay & Zoom 2 ngón',
              'Thanh cỡ cọ/độ mờ bên trái & tự ẩn UI khi đang kéo nét',
            ],
            <Smartphone className="h-5 w-5" />
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
          <span className={`font-mono-tech text-[10px] ${darkTheme ? 'text-slate-400' : 'text-slate-500'}`}>
            HỖ TRỢ STYLUS · MULTI-TOUCH · LIVE SPECTATE
          </span>
          <button
            type="button"
            onClick={onCancel}
            className={`h-8 px-3 border text-xs font-semibold cursor-pointer transition-colors ${
              darkTheme
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            Quay lại bảng
          </button>
        </div>
      </div>
    </div>
  );
};
