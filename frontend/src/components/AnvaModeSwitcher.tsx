import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, LayoutTemplate, PenTool } from 'lucide-react';
import { AnvaLogo } from './AnvaLogo';

export type AnvaWorkspaceMode = 'world' | 'design' | 'studio';

interface AnvaModeSwitcherProps {
  activeMode: AnvaWorkspaceMode;
  onSelectMode: (mode: AnvaWorkspaceMode) => void;
  darkTheme?: boolean;
}

const MODE_OPTIONS: Array<{
  id: AnvaWorkspaceMode;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'world',
    label: 'Anva World',
    desc: 'Thế giới cộng đồng & bảng chung',
    icon: <Globe className="h-4 w-4" />,
  },
  {
    id: 'design',
    label: 'Anva Design',
    desc: 'Thiết kế đồ họa, ảnh & slide',
    icon: <LayoutTemplate className="h-4 w-4" />,
  },
  {
    id: 'studio',
    label: 'Anva Studio',
    desc: 'Vẽ tranh chuyên nghiệp & layer',
    icon: <PenTool className="h-4 w-4" />,
  },
];

export const AnvaModeSwitcher: React.FC<AnvaModeSwitcherProps> = ({
  activeMode,
  onSelectMode,
  darkTheme = false,
}) => {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const currentMeta =
    MODE_OPTIONS.find((m) => m.id === activeMode) ?? MODE_OPTIONS[0];

  const updatePos = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === 'undefined') return;
    const width = 248;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const top = Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 220));
    setMenuPos({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const handleMove = () => updatePos();
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('resize', handleMove);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', handleMove);
    };
  }, [open, updatePos]);

  const titleColor = darkTheme ? 'text-white' : 'text-[#111827]';
  const menuSurface = darkTheme
    ? 'bg-slate-900/95 border-slate-700 text-slate-100'
    : 'bg-white/95 border-slate-200 text-[#111827]';

  return (
    <div className="flex items-center gap-2 min-w-0 select-none shrink-0">
      <AnvaLogo size="sm" />

      <span
        className="hidden sm:inline font-mono-tech text-xs font-bold tracking-tighter text-slate-400 select-none"
        aria-hidden="true"
      >
        //
      </span>

      <button
        ref={triggerRef}
        type="button"
        data-testid="header-app-title"
        data-mode={activeMode}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Bấm để chuyển chế độ Anva World / Anva Design / Anva Studio"
        onClick={() => {
          if (!open) {
            updatePos();
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
        className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-sm font-display text-xs sm:text-sm font-bold truncate transition-colors cursor-pointer ${titleColor} ${
          darkTheme ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
        }`}
      >
        <span className="truncate max-[360px]:hidden">{currentMeta.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && menuPos && (
        <div
          ref={menuRef}
          role="menu"
          data-testid="anva-mode-switcher-menu"
          aria-label="Chuyển chế độ Anva"
          style={{ top: menuPos.top, left: menuPos.left, width: 248 }}
          className={`fixed z-[9995] p-1.5 border backdrop-blur-sm shadow-xl space-y-1 ${menuSurface}`}
        >
          <div className="px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Chuyển chế độ
          </div>
          {MODE_OPTIONS.map((opt) => {
            const isActive = opt.id === activeMode;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                data-testid={`mode-switch-${opt.id}`}
                onClick={() => {
                  setOpen(false);
                  if (!isActive) {
                    onSelectMode(opt.id);
                  }
                }}
                className={`w-full px-2.5 py-2 border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isActive
                    ? darkTheme
                      ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                      : 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
                    : darkTheme
                    ? 'border-transparent text-slate-200 hover:bg-slate-800 hover:border-slate-700'
                    : 'border-transparent text-[#111827] hover:bg-slate-50 hover:border-slate-200'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  <span
                    className={`mt-0.5 shrink-0 ${
                      isActive ? 'text-[#2563EB]' : 'text-slate-500'
                    }`}
                  >
                    {opt.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-xs font-bold leading-tight truncate">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[10.5px] leading-snug mt-0.5 ${
                        isActive
                          ? darkTheme
                            ? 'text-blue-200'
                            : 'text-[#1D4ED8]/80'
                          : 'text-slate-500'
                      }`}
                    >
                      {opt.desc}
                    </div>
                  </div>
                </div>
                {isActive && <Check className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
