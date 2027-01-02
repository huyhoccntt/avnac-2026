import React from 'react';
import { Eye, LayoutTemplate, Sparkles, X, Zap } from 'lucide-react';

interface DesignConfirmModalProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const DesignConfirmModal: React.FC<DesignConfirmModalProps> = ({
  open,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      data-testid="anva-design-confirm-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Xác nhận vào chế độ Anva Design"
      className="fixed inset-0 z-[9550] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md bg-white/95 backdrop-blur-sm border border-slate-200 shadow-2xl overflow-hidden">
        <div className="h-1 w-full bg-[#111827] flex">
          <div className="w-16 bg-[#FACC15]" />
          <div className="w-20 bg-[#2563EB]" />
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 bg-[#EFF6FF] border border-[#93C5FD] text-[#2563EB] flex items-center justify-center shrink-0">
                <LayoutTemplate className="h-5 w-5" />
              </div>
              <div>
                <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#2563EB]">
                  ANVA DESIGN
                </div>
                <h2 className="font-display text-base font-bold text-[#111827] leading-snug">
                  Vào chế độ Anva Design?
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Đóng"
              className="h-7 w-7 flex items-center justify-center border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-[#111827] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Bạn sẽ chuyển sang không gian thiết kế đồ họa, chỉnh sửa ảnh & slide thuyết trình kiểu
            Canva (lấy cảm hứng từ <span className="font-semibold text-[#111827]">Canvix</span>).
          </p>

          <div className="space-y-2 bg-slate-50 border border-slate-200 p-3 text-[11.5px] text-slate-700">
            <div className="flex items-center gap-2">
              <Zap className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
              <span>Tạm dừng nền Anva World để giảm lag, tối ưu hiệu năng tối đa.</span>
            </div>
            <div className="flex items-center gap-2">
              <Eye className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
              <span>
                Vẫn online trong phòng với trạng thái{' '}
                <strong className="text-[#1D4ED8]">&ldquo;Đang thiết kế bằng Anva Design&rdquo;</strong>{' '}
                để mọi người xem trực tiếp.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
              <span>Hỗ trợ xuất PNG/JPG/PDF, trình chiếu slide & đưa thẳng lên bảng chung.</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              data-testid="anva-design-confirm-cancel"
              onClick={onCancel}
              className="h-9 px-3.5 border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Để sau
            </button>
            <button
              type="button"
              data-testid="anva-design-confirm-ok"
              onClick={onConfirm}
              className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
              Vào Anva Design
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
