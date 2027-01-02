import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import {
  BOARD_TEXT_FONTS,
  FONT_CATEGORY_META,
  getDynamicAnvaFonts,
  type BoardTextFontOption,
  type FontCategory,
} from '../../data/boardFonts';
import {
  ensureAnvaFontLoaded,
  isAnvaCustomFontId,
  isAnvaFontCatalogLoaded,
  loadAnvaFontCatalog,
  subscribeAnvaFonts,
} from '../../services/anvaFonts';
import { resolveCanvasFontFamily } from '../../utils/anvaDesignLogic';

interface DesignFontPickerProps {
  value: string;
  onChange: (cssFamily: string) => void;
  darkTheme?: boolean;
}

const EXTRA_DESIGN_FONTS: BoardTextFontOption[] = [
  {
    id: 'space-grotesk' as BoardTextFontOption['id'],
    label: 'Space Grotesk',
    description: 'Tiêu đề hình học hiện đại cho template',
    descriptionEn: 'Geometric display sans for templates',
    category: 'google',
    isWebStyle: false,
    cssFamily: '"Space Grotesk", sans-serif',
    className: '',
  },
  {
    id: 'inter' as BoardTextFontOption['id'],
    label: 'Inter',
    description: 'Sans gọn gàng dễ đọc cho nội dung dài',
    descriptionEn: 'Clean neutral sans for body text',
    category: 'google',
    isWebStyle: false,
    cssFamily: '"Inter", sans-serif',
    className: '',
  },
];

function normalizeFamilyKey(raw: string): string {
  return raw.replace(/['"\s]+/g, ' ').trim().toLowerCase();
}

function findMatchingOption(
  cssFamily: string,
  allOptions: readonly BoardTextFontOption[]
): BoardTextFontOption | undefined {
  const target = normalizeFamilyKey(cssFamily);
  if (!target) return allOptions[0];

  const resolvedTarget = normalizeFamilyKey(resolveCanvasFontFamily(cssFamily));
  const anvaMatch = cssFamily.match(/AnvaFont_[a-z0-9_]+/i)?.[0]?.toLowerCase();

  return allOptions.find((opt) => {
    const optKey = normalizeFamilyKey(opt.cssFamily);
    if (optKey === target) return true;
    const optResolved = normalizeFamilyKey(resolveCanvasFontFamily(opt.cssFamily));
    if (optResolved === target || optResolved === resolvedTarget) return true;
    if (anvaMatch) {
      const optAnva = opt.cssFamily.match(/AnvaFont_[a-z0-9_]+/i)?.[0]?.toLowerCase();
      if (optAnva === anvaMatch) return true;
    }
    return false;
  });
}

export const DesignFontPicker: React.FC<DesignFontPickerProps> = ({
  value,
  onChange,
  darkTheme = false,
}) => {
  const [open, setOpen] = useState(false);
  const [categoryTab, setCategoryTab] = useState<FontCategory>('app');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);
  const [, setFontsVersion] = useState(0);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeAnvaFonts(() => setFontsVersion((v) => v + 1));
  }, []);

  const staticFonts = useMemo(() => [...BOARD_TEXT_FONTS, ...EXTRA_DESIGN_FONTS], []);
  const anvaFonts = getDynamicAnvaFonts();
  const allFonts = useMemo(() => [...staticFonts, ...anvaFonts], [staticFonts, anvaFonts]);
  const activeOption = useMemo(
    () => findMatchingOption(value, allFonts),
    [value, allFonts]
  );

  const query = searchQuery.trim().toLowerCase();
  const filteredPool = useMemo(() => {
    if (query) {
      return allFonts.filter(
        (f) => f.label.toLowerCase().includes(query) || f.id.toLowerCase().includes(query)
      );
    }
    if (categoryTab === 'anva') return anvaFonts;
    return staticFonts.filter((f) => f.category === categoryTab);
  }, [query, categoryTab, allFonts, anvaFonts, staticFonts]);

  const displayedFonts = useMemo(
    () => filteredPool.slice(0, visibleLimit),
    [filteredPool, visibleLimit]
  );
  const hasMore = filteredPool.length > displayedFonts.length;

  const updatePosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === 'undefined') return;
    const popWidth = Math.min(340, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popWidth - 8));
    const maxTop = Math.max(8, window.innerHeight - 400);
    const top = Math.min(rect.bottom + 6, maxTop);
    setPopoverPos({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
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
    const handleResize = () => updatePosition();

    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleResize, true);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize, true);
    };
  }, [open, updatePosition]);

  // Preload first 24 visible Font Anva entries for instant live glyph preview
  useEffect(() => {
    if (!open) return;
    const toPreload = displayedFonts
      .filter((f) => isAnvaCustomFontId(f.id))
      .slice(0, 24);
    for (const font of toPreload) {
      void ensureAnvaFontLoaded(font.id);
    }
  }, [open, displayedFonts]);

  // Lazy-load Font Anva glyphs as the user scrolls through the list
  useEffect(() => {
    if (!open || typeof IntersectionObserver === 'undefined') return;
    const root = listRef.current;
    if (!root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).dataset.anvaFontId;
          if (id && isAnvaCustomFontId(id)) {
            void ensureAnvaFontLoaded(id);
          }
          observer.unobserve(entry.target);
        }
      },
      { root, rootMargin: '120px 0px', threshold: 0.01 }
    );

    const nodes = root.querySelectorAll<HTMLElement>('[data-anva-font-id]');
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [open, displayedFonts]);

  const activeLabel =
    activeOption?.label ||
    value.split(',')[0]?.replace(/['"]/g, '').trim() ||
    'HarmonyOS Sans';

  const triggerSurface = darkTheme
    ? open
      ? 'bg-[#2563EB] text-white border-[#3B82F6]'
      : 'bg-slate-800 text-slate-100 border-slate-700 hover:bg-slate-700'
    : open
    ? 'bg-[#111827] text-white border-[#111827]'
    : 'bg-white text-[#111827] border-slate-300 hover:bg-slate-50';

  const popoverSurface = darkTheme
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-[#111827]';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="design-font-trigger"
        aria-expanded={open}
        aria-label="Chọn phông chữ"
        onClick={() => {
          if (!open) {
            setCategoryTab(activeOption?.category ?? 'app');
            setSearchQuery('');
            setVisibleLimit(50);
            updatePosition();
            if (getDynamicAnvaFonts().length === 0) {
              void loadAnvaFontCatalog(true);
            }
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
        className={`h-7 px-2 flex items-center justify-between gap-1.5 border text-xs font-semibold transition-colors max-w-[180px] min-w-[132px] shrink-0 cursor-pointer ${triggerSurface}`}
      >
        <span
          className="truncate"
          style={{ fontFamily: activeOption?.cssFamily || value }}
        >
          {activeLabel}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>

      {open && popoverPos && (
        <div
          ref={popoverRef}
          role="dialog"
          data-testid="design-font-popover"
          aria-label="Danh mục phông chữ"
          onPointerDown={(e) => e.stopPropagation()}
          style={{ top: popoverPos.top, left: popoverPos.left, width: 'min(340px, calc(100vw - 16px))' }}
          className={`fixed z-[9990] border shadow-2xl p-3 ${popoverSurface}`}
        >
          {/* 4 Category Tabs: Mặc định App / Font Canva / Font Google / Font Anva */}
          <div
            className={`grid grid-cols-4 gap-1 p-1 mb-2 ${
              darkTheme ? 'bg-slate-800' : 'bg-slate-100'
            }`}
          >
            {FONT_CATEGORY_META.map((cat) => {
              const isSelectedTab = categoryTab === cat.id && !query;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`design-font-cat-${cat.id}`}
                  onClick={() => {
                    setCategoryTab(cat.id);
                    setSearchQuery('');
                    setVisibleLimit(50);
                    if (cat.id === 'anva') {
                      void loadAnvaFontCatalog(getDynamicAnvaFonts().length === 0).then(
                        (entries) => {
                          for (const entry of entries.slice(0, 24)) {
                            void ensureAnvaFontLoaded(entry.id);
                          }
                        }
                      );
                    }
                  }}
                  className={`py-1 px-1 text-[10px] font-bold transition-colors truncate cursor-pointer ${
                    isSelectedTab
                      ? darkTheme
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#111827] text-white'
                      : darkTheme
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-[#111827]'
                  }`}
                >
                  {cat.vi}
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <input
            type="text"
            data-testid="design-font-search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(50);
            }}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder={`Tìm trong ${allFonts.length} font (VD: Bebas, SVN)...`}
            className={`w-full h-7 px-2 mb-2 border text-xs focus:outline-none focus:border-[#2563EB] ${
              darkTheme
                ? 'border-slate-700 bg-slate-800 text-slate-100 placeholder:text-slate-400'
                : 'border-slate-200 bg-slate-50 text-[#111827] placeholder:text-slate-400'
            }`}
          />

          <div ref={listRef} className="max-h-72 overflow-y-auto flex flex-col gap-1 pr-0.5">
            {displayedFonts.length === 0 ? (
              <div className="py-5 text-center text-[11px] text-slate-500">
                {categoryTab === 'anva' && !query && anvaFonts.length === 0
                  ? isAnvaFontCatalogLoaded()
                    ? 'Chưa tìm thấy file font trong thư mục data/Font Anva trên server.'
                    : 'Đang tải danh sách Font Anva...'
                  : 'Không tìm thấy font phù hợp.'}
              </div>
            ) : (
              displayedFonts.map((font) => {
                const isActive = activeOption?.id === font.id;
                const isAnvaFont = isAnvaCustomFontId(font.id);
                return (
                  <button
                    key={font.id}
                    type="button"
                    data-testid={`design-font-option-${font.id}`}
                    data-anva-font-id={isAnvaFont ? font.id : undefined}
                    onMouseEnter={() => {
                      if (isAnvaFont) {
                        void ensureAnvaFontLoaded(font.id);
                      }
                    }}
                    onClick={() => {
                      if (isAnvaFont) {
                        void ensureAnvaFontLoaded(font.id);
                      }
                      onChange(font.cssFamily);
                      setOpen(false);
                    }}
                    aria-pressed={isActive}
                    className={`w-full px-2.5 py-2 border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      isActive
                        ? darkTheme
                          ? 'bg-[#2563EB] text-white border-[#3B82F6]'
                          : 'bg-[#111827] text-white border-[#111827]'
                        : darkTheme
                        ? 'bg-slate-800/70 text-slate-100 border-slate-700 hover:bg-slate-800'
                        : 'bg-slate-50/70 text-[#111827] border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className="text-[13.5px] font-bold truncate"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {font.label}
                      </div>
                      <div
                        className={`text-[10px] truncate mt-0.5 ${
                          isActive
                            ? darkTheme
                              ? 'text-blue-100'
                              : 'text-slate-300'
                            : 'text-slate-500'
                        }`}
                      >
                        {font.description}
                      </div>
                    </div>
                    {isActive && <Check className="h-3.5 w-3.5 text-[#FACC15] shrink-0" />}
                  </button>
                );
              })
            )}

            {hasMore && (
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 50)}
                className={`w-full py-1.5 mt-1 border text-[11px] font-semibold text-[#2563EB] cursor-pointer ${
                  darkTheme
                    ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                Xem thêm (+50 / còn {filteredPool.length - displayedFonts.length} font)
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
