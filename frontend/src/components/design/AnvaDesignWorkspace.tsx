import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileJson,
  Grid3X3,
  ImagePlus,
  Italic,
  Layers,
  LayoutTemplate,
  Lock,
  Magnet,
  Maximize2,
  MessageCircle,
  Moon,
  Play,
  Plus,
  Printer,
  QrCode,
  Redo2,
  RotateCw,
  Send,
  Shapes,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Underline,
  Undo2,
  Unlock,
  Upload,
  Users,
  Wallpaper,
  X,
} from 'lucide-react';
import { getDynamicAnvaFonts } from '../../data/boardFonts';
import {
  ensureAnvaFontLoaded,
  loadAnvaFontCatalog,
  subscribeAnvaFonts,
} from '../../services/anvaFonts';
import { getChibiById } from '../../data/chibiRoster';
import type {
  ProLiveChatMessage,
  ProLiveCursorPacket,
  ProLiveViewer,
} from '../../types/board';
import {
  alignElementToCanvas,
  computeSmartSnap,
  createDesignId,
  createDocumentFromTemplate,
  createImageElement,
  createQrElement,
  createShapeElement,
  createTextElement,
  DEFAULT_DESIGN_SHADOW,
  DEFAULT_IMAGE_FILTERS,
  DESIGN_CANVA_BACKGROUNDS,
  DESIGN_COLOR_SWATCHES,
  DESIGN_GRADIENT_PRESETS,
  DESIGN_SIZE_PRESETS,
  DESIGN_TEMPLATES,
  duplicateDesignElement,
  renderDesignPageToCanvas,
  reorderDesignElement,
  type DesignBackground,
  type DesignDocument,
  type DesignElement,
  type DesignImageElement,
  type DesignPage,
  type DesignQrElement,
  type DesignShapeElement,
  type DesignShapeKind,
  type DesignTextElement,
  type DesignTextEffect,
  type SnapGuideLine,
} from '../../utils/anvaDesignLogic';
import { computeLevelProgress } from '../../utils/levelSystem';
import {
  buildGradientTextInlineStyle,
  getNotriNameFontFamily,
  isHexColorDark,
} from '../../utils/notriLogic';
import { isShortcutTargetEditable } from '../../utils/stage3ToolsLogic';
import { AnvaModeSwitcher, type AnvaWorkspaceMode } from '../AnvaModeSwitcher';
import { DesignExportModal } from './DesignExportModal';
import { DesignFontPicker } from './DesignFontPicker';
import {
  alignSelectedGroup,
  createCanvasTextWidthMeasurer,
  runSmartAutoFit,
  type AutoFitMode,
  type GroupAlignMode,
} from '../../utils/anvaDesignAutoFit';

const DRAFT_STORAGE_KEY = 'anva-design-draft-v1';

type LeftPanelId = 'templates' | 'elements' | 'text' | 'uploads' | 'background' | 'layers' | null;
type DragHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'rotate';

interface AnvaDesignWorkspaceProps {
  open: boolean;
  onExit: () => void;
  onSwitchMode?: (mode: AnvaWorkspaceMode) => void;
  onInsertDesignToBoard: (dataUrl: string, fileName: string) => void;
  onPreviewSnapshot?: (dataUrl: string, canvasWidth: number, canvasHeight: number) => void;
  onCursorUpdate?: (packet: ProLiveCursorPacket) => void;
  liveViewers?: ProLiveViewer[];
  liveMessages?: ProLiveChatMessage[];
  selfId?: string;
  selfXp?: number;
  isLoggedIn?: boolean;
  spamCooldownSeconds?: number;
  onSendLiveChat?: (text: string) => void;
}

const SHAPE_LIBRARY: Array<{ kind: DesignShapeKind; label: string }> = [
  { kind: 'rect', label: 'Vuông' },
  { kind: 'roundedRect', label: 'Bo góc' },
  { kind: 'ellipse', label: 'Tròn' },
  { kind: 'triangle', label: 'Tam giác' },
  { kind: 'diamond', label: 'Thoi' },
  { kind: 'hexagon', label: 'Lục giác' },
  { kind: 'star', label: 'Ngôi sao' },
  { kind: 'badge', label: 'Nhãn Pill' },
  { kind: 'line', label: 'Đường kẻ' },
  { kind: 'arrow', label: 'Mũi tên' },
];

const TEXT_EFFECTS: Array<{ id: DesignTextEffect; label: string }> = [
  { id: 'none', label: 'Không' },
  { id: 'shadow', label: 'Bóng đổ' },
  { id: 'lift', label: 'Nổi' },
  { id: 'outline', label: 'Viền chữ' },
  { id: 'hollow', label: 'Rỗng ruột' },
  { id: 'neon', label: 'Neon' },
  { id: 'background', label: 'Hộp nền' },
];

const AUTO_FIT_MODES: Array<{ id: AutoFitMode; label: string; desc: string }> = [
  {
    id: 'smart',
    label: 'Auto Fit chuẩn Typography',
    desc: 'Đồng bộ font, tỷ lệ vàng & căn giữa',
  },
  {
    id: 'optical-lockup',
    label: 'Khớp bề rộng (Poster Lockup)',
    desc: 'Các dòng chữ rộng bằng nhau cạnh-tới-cạnh',
  },
  {
    id: 'uniform',
    label: 'Đồng bộ Font & Cỡ chữ',
    desc: 'Cùng font, cỡ chữ & khoảng cách đều',
  },
  {
    id: 'tidy',
    label: 'Dọn gọn & Chia đều (Tidy Up)',
    desc: 'Tách chồng lấp & căn trục mọi đối tượng',
  },
];

function renderShapePreviewIcon(kind: DesignShapeKind): React.ReactNode {
  switch (kind) {
    case 'rect':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <rect x="8" y="8" width="32" height="32" fill="currentColor" />
        </svg>
      );
    case 'roundedRect':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <rect x="8" y="10" width="32" height="28" rx="8" fill="currentColor" />
        </svg>
      );
    case 'ellipse':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <circle cx="24" cy="24" r="16" fill="currentColor" />
        </svg>
      );
    case 'triangle':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <polygon points="24,8 41,39 7,39" fill="currentColor" />
        </svg>
      );
    case 'diamond':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <polygon points="24,6 42,24 24,42 6,24" fill="currentColor" />
        </svg>
      );
    case 'hexagon':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <polygon points="24,6 39,15 39,33 24,42 9,33 9,15" fill="currentColor" />
        </svg>
      );
    case 'star':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <polygon
            points="24,5 29.7,17.2 43,18.9 33.2,28.1 35.8,41.3 24,34.8 12.2,41.3 14.8,28.1 5,18.9 18.3,17.2"
            fill="currentColor"
          />
        </svg>
      );
    case 'badge':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <rect x="4" y="15" width="40" height="18" rx="9" fill="currentColor" />
        </svg>
      );
    case 'line':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <line
            x1="7"
            y1="24"
            x2="41"
            y2="24"
            stroke="currentColor"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'arrow':
      return (
        <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden="true">
          <line
            x1="7"
            y1="24"
            x2="37"
            y2="24"
            stroke="currentColor"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <polyline
            points="28,14 39,24 28,34"
            fill="none"
            stroke="currentColor"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

function getBackgroundPreviewStyle(bg: DesignBackground): React.CSSProperties {
  const base = bg.color || '#FFFFFF';
  const pattern = bg.patternColor || '#CBD5E1';
  const accent = bg.accentColor || '#FBCFE8';
  if (bg.kind === 'grid') {
    return {
      backgroundColor: base,
      backgroundImage: `linear-gradient(${pattern} 1px, transparent 1px), linear-gradient(90deg, ${pattern} 1px, transparent 1px)`,
      backgroundSize: '12px 12px',
    };
  }
  if (bg.kind === 'dots') {
    return {
      backgroundColor: base,
      backgroundImage: `radial-gradient(${pattern} 1.4px, transparent 1.4px)`,
      backgroundSize: '10px 10px',
    };
  }
  if (bg.kind === 'stripes') {
    return {
      backgroundColor: base,
      backgroundImage: `repeating-linear-gradient(45deg, ${pattern}, ${pattern} 4px, transparent 4px, transparent 12px)`,
    };
  }
  if (bg.kind === 'mesh') {
    return {
      backgroundColor: base,
      backgroundImage: `radial-gradient(circle at 18% 22%, ${pattern} 0%, transparent 62%), radial-gradient(circle at 84% 28%, ${accent} 0%, transparent 60%), radial-gradient(circle at 50% 92%, ${pattern} 0%, transparent 56%)`,
    };
  }
  if (bg.kind === 'gradient' && bg.gradient) {
    return {
      background: `linear-gradient(${bg.gradient.angle}deg, ${bg.gradient.from}, ${bg.gradient.to})`,
    };
  }
  return { backgroundColor: base };
}

function loadSavedDraft(): DesignDocument | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DesignDocument;
    if (
      parsed &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      Array.isArray(parsed.pages) &&
      parsed.pages.length > 0
    ) {
      return parsed;
    }
  } catch {
    // ignore corrupt draft
  }
  return null;
}

export const AnvaDesignWorkspace: React.FC<AnvaDesignWorkspaceProps> = ({
  open,
  onExit,
  onSwitchMode,
  onInsertDesignToBoard,
  onPreviewSnapshot,
  onCursorUpdate,
  liveViewers = [],
  liveMessages = [],
  selfId = '',
  selfXp = 0,
  isLoggedIn = false,
  spamCooldownSeconds = 0,
  onSendLiveChat,
}) => {
  const [doc, setDoc] = useState<DesignDocument>(() =>
    createDocumentFromTemplate('pitch-slide')
  );
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<LeftPanelId>('templates');
  const [darkTheme, setDarkTheme] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [zoom, setZoom] = useState(0.72);
  const [showSizeMenu, setShowSizeMenu] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showAlignMenu, setShowAlignMenu] = useState(false);
  const [alignMenuPos, setAlignMenuPos] = useState<{ top: number; left: number } | null>(null);
  const alignTriggerRef = useRef<HTMLButtonElement | null>(null);
  const alignMenuRef = useRef<HTMLDivElement | null>(null);
  const [showAutoFitMenu, setShowAutoFitMenu] = useState(false);
  const [autoFitMenuPos, setAutoFitMenuPos] = useState<{ top: number; left: number } | null>(null);
  const autoFitTriggerRef = useRef<HTMLButtonElement | null>(null);
  const autoFitMenuRef = useRef<HTMLDivElement | null>(null);
  const [customBgColor, setCustomBgColor] = useState('#F8FAFC');
  const [customGradFrom, setCustomGradFrom] = useState('#2563EB');
  const [customGradTo, setCustomGradTo] = useState('#EC4899');
  const [customGradAngle, setCustomGradAngle] = useState(135);
  const [marquee, setMarquee] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const marqueeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    additive: boolean;
    baseIds: string[];
  } | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuideLine[]>([]);
  const [qrInput, setQrInput] = useState('https://anvaworld.io.vn');
  const [uploads, setUploads] = useState<Array<{ id: string; name: string; src: string; w: number; h: number }>>([]);
  const [customW, setCustomW] = useState(1280);
  const [customH, setCustomH] = useState(720);
  const [imageTick, setImageTick] = useState(0);
  const [, setAnvaFontsVersion] = useState(0);

  const selectionKey = selectedIds.join('|');

  useEffect(() => {
    setShowAlignMenu(false);
    setShowAutoFitMenu(false);
  }, [selectionKey]);

  useEffect(() => {
    if (!showAlignMenu && !showAutoFitMenu) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        alignMenuRef.current?.contains(target) ||
        alignTriggerRef.current?.contains(target) ||
        autoFitMenuRef.current?.contains(target) ||
        autoFitTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setShowAlignMenu(false);
      setShowAutoFitMenu(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAlignMenu(false);
        setShowAutoFitMenu(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [showAlignMenu, showAutoFitMenu]);

  useEffect(() => {
    if (!open) return;
    void loadAnvaFontCatalog(getDynamicAnvaFonts().length === 0);
    return subscribeAnvaFonts(() => {
      setAnvaFontsVersion((v) => v + 1);
      setImageTick((t) => t + 1);
    });
  }, [open]);

  // Undo / Redo history
  const [past, setPast] = useState<DesignDocument[]>([]);
  const [future, setFuture] = useState<DesignDocument[]>([]);
  const clipboardRef = useRef<DesignElement[]>([]);

  // Live spectate chat state
  const [showViewerPopover, setShowViewerPopover] = useState(false);
  const [showLiveChatBubbles, setShowLiveChatBubbles] = useState(true);
  const [liveChatHidden, setLiveChatHidden] = useState(false);
  const [liveChatDraft, setLiveChatDraft] = useState('');

  // Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const presenterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bgImageInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const dragRef = useRef<{
    handle: DragHandle;
    elId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origRot: number;
    centerClientX: number;
    centerClientY: number;
    startAngleRad: number;
    historyPushed: boolean;
    multiOrigins?: Array<{ id: string; origX: number; origY: number }>;
  } | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const lastCursorEmitRef = useRef(0);
  const liveViewersCountRef = useRef(liveViewers.length);
  liveViewersCountRef.current = liveViewers.length;

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const currentPage: DesignPage = doc.pages[Math.min(currentPageIdx, doc.pages.length - 1)] ?? doc.pages[0];
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const selectedEls = useMemo(
    () => (currentPage ? currentPage.elements.filter((e) => selectedIds.includes(e.id)) : []),
    [currentPage, selectedIds]
  );
  const selectedEl = selectedEls.length === 1 ? selectedEls[0] : null;
  const allSelectedText = selectedEls.length >= 2 && selectedEls.every((e) => e.type === 'text');
  const selectionBounds = useMemo(() => {
    if (selectedEls.length < 2) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of selectedEls) {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + el.width);
      maxY = Math.max(maxY, el.y + el.height);
    }
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }, [selectedEls]);

  // Hydrate saved draft when opening
  useEffect(() => {
    if (!open) return;
    const draft = loadSavedDraft();
    if (draft) {
      setDoc(draft);
      setCustomW(draft.width);
      setCustomH(draft.height);
    }
    setCurrentPageIdx(0);
    setSelectedIds([]);
    setEditingTextId(null);
    setPresenting(false);
    setPast([]);
    setFuture([]);
    setShowSizeMenu(false);
    setShowExportModal(false);
    setShowAlignMenu(false);
    setShowAutoFitMenu(false);
  }, [open]);

  // Fit canvas to viewport
  const fitCanvasToViewport = useCallback(
    (w = doc.width, h = doc.height) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const availW = Math.max(200, rect.width - 64);
      const availH = Math.max(200, rect.height - 64);
      const nextZoom = Math.max(0.18, Math.min(1.6, Math.min(availW / w, availH / h)));
      setZoom(Number(nextZoom.toFixed(3)));
    },
    [doc.height, doc.width]
  );

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => fitCanvasToViewport(doc.width, doc.height));
    return () => window.cancelAnimationFrame(raf);
  }, [open, activePanel, doc.width, doc.height, fitCanvasToViewport]);

  // Preload image elements and image backgrounds into imageCacheRef so Canvas draws synchronously
  useEffect(() => {
    if (!open) return;
    const cache = imageCacheRef.current;
    const preloadUrl = (src: string | undefined) => {
      if (!src || cache.has(src)) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => setImageTick((t) => t + 1);
      img.src = src;
      cache.set(src, img);
    };
    for (const page of doc.pages) {
      if (page.background.kind === 'image' && page.background.imageSrc) {
        preloadUrl(page.background.imageSrc);
      }
      for (const el of page.elements) {
        if (el.type === 'image' && el.src) {
          preloadUrl(el.src);
        }
      }
    }
  }, [open, doc.pages]);

  // Autosave draft to localStorage
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(doc));
      } catch {
        // ignore quota errors
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [open, doc]);

  // Helper to commit history snapshot before modifying doc
  const commitDoc = useCallback(
    (updater: (prev: DesignDocument) => DesignDocument, recordHistory = true) => {
      setDoc((prev) => {
        if (recordHistory) {
          setPast((p) => [...p.slice(-29), prev]);
          setFuture([]);
        }
        return { ...updater(prev), updatedAt: Date.now() };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFuture((f) => [doc, ...f.slice(0, 29)]);
      setDoc(last);
      setCurrentPageIdx((idx) => Math.min(idx, last.pages.length - 1));
      return prev.slice(0, -1);
    });
  }, [doc]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const [next, ...rest] = prev;
      setPast((p) => [...p.slice(-29), doc]);
      setDoc(next);
      setCurrentPageIdx((idx) => Math.min(idx, next.pages.length - 1));
      return rest;
    });
  }, [doc]);

  const updateCurrentPage = useCallback(
    (updater: (page: DesignPage) => DesignPage, recordHistory = true) => {
      commitDoc(
        (prev) => ({
          ...prev,
          pages: prev.pages.map((p, idx) => (idx === currentPageIdx ? updater(p) : p)),
        }),
        recordHistory
      );
    },
    [commitDoc, currentPageIdx]
  );

  const updateElement = useCallback(
    (elId: string, updater: (el: DesignElement) => DesignElement, recordHistory = true) => {
      updateCurrentPage(
        (p) => ({
          ...p,
          elements: p.elements.map((e) => (e.id === elId ? updater(e) : e)),
        }),
        recordHistory
      );
    },
    [updateCurrentPage]
  );

  const addElement = useCallback(
    (el: DesignElement) => {
      updateCurrentPage((p) => ({ ...p, elements: [...p.elements, el] }), true);
      setSelectedIds([el.id]);
    },
    [updateCurrentPage]
  );

  const deleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    updateCurrentPage(
      (p) => ({ ...p, elements: p.elements.filter((e) => !idSet.has(e.id) || e.locked) }),
      true
    );
    setSelectedIds([]);
    setEditingTextId(null);
  }, [selectedIds, updateCurrentPage]);

  const duplicateSelected = useCallback(() => {
    if (selectedEls.length === 0) return;
    const copies = selectedEls.map((el) => duplicateDesignElement(el, 24));
    updateCurrentPage((p) => ({ ...p, elements: [...p.elements, ...copies] }), true);
    setSelectedIds(copies.map((c) => c.id));
    notify(copies.length > 1 ? `Đã nhân đôi ${copies.length} đối tượng.` : 'Đã nhân đôi thành phần.');
  }, [selectedEls, updateCurrentPage, notify]);

  const handleRunAutoFit = useCallback(
    (mode: AutoFitMode) => {
      if (selectedEls.length < 2) return;
      const result = runSmartAutoFit(
        selectedEls,
        doc.width,
        doc.height,
        mode,
        createCanvasTextWidthMeasurer()
      );
      if (result.updatedById.size === 0) {
        notify(result.summaryVi);
        return;
      }
      updateCurrentPage(
        (p) => ({
          ...p,
          elements: p.elements.map((el) => result.updatedById.get(el.id) ?? el),
        }),
        true
      );
      setShowAutoFitMenu(false);
      notify(result.summaryVi);
    },
    [selectedEls, doc.width, doc.height, updateCurrentPage, notify]
  );

  const handleGroupAlign = useCallback(
    (mode: GroupAlignMode) => {
      if (selectedEls.length === 0) return;
      const updated = alignSelectedGroup(selectedEls, mode, doc.width, doc.height);
      if (updated.size === 0) return;
      updateCurrentPage(
        (p) => ({
          ...p,
          elements: p.elements.map((el) => updated.get(el.id) ?? el),
        }),
        true
      );
      setShowAlignMenu(false);
    },
    [selectedEls, doc.width, doc.height, updateCurrentPage]
  );

  const handleBackgroundImageSelected = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (!file || !file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
          imageCacheRef.current.set(dataUrl, img);
          updateCurrentPage(
            (p) => ({
              ...p,
              background: {
                kind: 'image',
                color: p.background.color || '#FFFFFF',
                imageSrc: dataUrl,
                imageOpacity: 1,
              },
            }),
            true
          );
          setImageTick((t) => t + 1);
          notify('Đã đặt ảnh làm nền trang.');
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    },
    [updateCurrentPage, notify]
  );

  // Render live canvas & broadcast preview to viewers
  const broadcastLivePreview = useCallback(() => {
    if (!onPreviewSnapshot || !currentPage) return;
    let off = previewOffscreenRef.current;
    if (!off) {
      off = document.createElement('canvas');
      previewOffscreenRef.current = off;
    }
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(doc.width, doc.height));
    renderDesignPageToCanvas(off, currentPage, doc.width, doc.height, {
      pixelRatio: Math.max(0.35, scale),
      imageCache: imageCacheRef.current,
      showGrid: false,
    });
    try {
      const url = off.toDataURL('image/jpeg', 0.72);
      onPreviewSnapshot(url, doc.width, doc.height);
    } catch {
      // ignore tainted canvas errors
    }
  }, [currentPage, doc.height, doc.width, onPreviewSnapshot]);

  useEffect(() => {
    if (!open || !canvasRef.current || !currentPage) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    renderDesignPageToCanvas(canvasRef.current, currentPage, doc.width, doc.height, {
      pixelRatio: dpr,
      imageCache: imageCacheRef.current,
      showGrid,
      gridSize: 40,
    });

    if (onPreviewSnapshot) {
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
      const delay = liveViewersCountRef.current > 0 ? 140 : 500;
      previewTimerRef.current = window.setTimeout(() => {
        previewTimerRef.current = null;
        broadcastLivePreview();
      }, delay);
    }
  }, [open, currentPage, doc.width, doc.height, showGrid, imageTick, onPreviewSnapshot, broadcastLivePreview]);

  // Render presenter canvas when fullscreen slideshow is open
  useEffect(() => {
    if (!presenting || !presenterCanvasRef.current || !currentPage) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    renderDesignPageToCanvas(presenterCanvasRef.current, currentPage, doc.width, doc.height, {
      pixelRatio: dpr,
      imageCache: imageCacheRef.current,
      showGrid: false,
    });
  }, [presenting, currentPage, doc.width, doc.height, imageTick]);

  // Cleanup timer on close
  useEffect(() => {
    return () => {
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (presenting) {
        if (e.key === 'Escape') setPresenting(false);
        else if (e.key === 'ArrowRight' || e.key === ' ') {
          e.preventDefault();
          setCurrentPageIdx((i) => Math.min(doc.pages.length - 1, i + 1));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setCurrentPageIdx((i) => Math.max(0, i - 1));
        }
        return;
      }

      if (isShortcutTargetEditable(e.target as HTMLElement | null)) return;
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedIds(
          currentPage.elements.filter((el) => el.visible && !el.locked).map((el) => el.id)
        );
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
      } else if (mod && e.key.toLowerCase() === 'c' && selectedEls.length > 0) {
        clipboardRef.current = selectedEls;
        notify(
          selectedEls.length > 1
            ? `Đã sao chép ${selectedEls.length} đối tượng.`
            : 'Đã sao chép.'
        );
      } else if (mod && e.key.toLowerCase() === 'v' && clipboardRef.current.length > 0) {
        e.preventDefault();
        const copies = clipboardRef.current.map((item) => duplicateDesignElement(item, 28));
        updateCurrentPage((p) => ({ ...p, elements: [...p.elements, ...copies] }), true);
        setSelectedIds(copies.map((c) => c.id));
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedEls.some((el) => !el.locked)
      ) {
        e.preventDefault();
        deleteSelected();
      } else if (e.key === 'Escape') {
        setSelectedIds([]);
        setEditingTextId(null);
      } else if (
        selectedEls.some((el) => !el.locked) &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        const idSet = new Set(selectedIds);
        updateCurrentPage(
          (p) => ({
            ...p,
            elements: p.elements.map((el) =>
              idSet.has(el.id) && !el.locked ? { ...el, x: el.x + dx, y: el.y + dy } : el
            ),
          }),
          true
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    presenting,
    doc.pages.length,
    currentPage.elements,
    selectedIds,
    selectedEls,
    handleUndo,
    handleRedo,
    duplicateSelected,
    deleteSelected,
    updateCurrentPage,
    notify,
  ]);

  // Live cursor broadcast for Anva Design spectate
  const emitDesignCursor = useCallback(
    (clientX: number | null, clientY: number | null, isDragging: boolean) => {
      if (!onCursorUpdate || liveViewersCountRef.current === 0 || !canvasRef.current) return;
      const now = performance.now();
      if (now - lastCursorEmitRef.current < 48) return;
      lastCursorEmitRef.current = now;
      if (clientX === null || clientY === null) {
        onCursorUpdate({
          userId: selfId,
          xNorm: 0.5,
          yNorm: 0.5,
          sizeNorm: 0.012,
          color: '#2563EB',
          isEraser: false,
          isDrawing: false,
          visible: false,
        });
        return;
      }
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const xNorm = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const yNorm = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      onCursorUpdate({
        userId: selfId,
        xNorm,
        yNorm,
        sizeNorm: 0.012,
        color: '#2563EB',
        isEraser: false,
        isDrawing: isDragging,
        visible: true,
        toolStatus: {
          toolId: 'design',
          toolLabel: `Anva Design · Trang ${currentPageIdx + 1}/${doc.pages.length}`,
          brushSize: 12,
          opacity: 1,
          color: '#2563EB',
          isEraser: false,
          canvasWidth: doc.width,
          canvasHeight: doc.height,
        },
      });
    },
    [onCursorUpdate, selfId, currentPageIdx, doc.pages.length, doc.width, doc.height]
  );

  // Drag / Resize / Rotate Handlers
  const startElementDrag = (
    handle: DragHandle,
    el: DesignElement,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (el.locked) return;
    e.stopPropagation();
    e.preventDefault();
    setEditingTextId(null);
    setShowAlignMenu(false);
    setShowAutoFitMenu(false);

    if (handle === 'move' && e.shiftKey) {
      setSelectedIds((prev) =>
        prev.includes(el.id) ? prev.filter((id) => id !== el.id) : [...prev, el.id]
      );
      return;
    }

    let nextIds = selectedIds;
    if (!selectedIds.includes(el.id) || handle !== 'move') {
      nextIds = [el.id];
      setSelectedIds(nextIds);
    }

    const activeGroup =
      handle === 'move' && nextIds.length >= 2
        ? currentPage.elements.filter((item) => nextIds.includes(item.id) && !item.locked)
        : [];
    let origX = el.x;
    let origY = el.y;
    let origW = el.width;
    let origH = el.height;
    let multiOrigins: Array<{ id: string; origX: number; origY: number }> | undefined;

    if (activeGroup.length >= 2) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      multiOrigins = activeGroup.map((item) => {
        minX = Math.min(minX, item.x);
        minY = Math.min(minY, item.y);
        maxX = Math.max(maxX, item.x + item.width);
        maxY = Math.max(maxY, item.y + item.height);
        return { id: item.id, origX: item.x, origY: item.y };
      });
      origX = minX;
      origY = minY;
      origW = maxX - minX;
      origH = maxY - minY;
    }

    const rect = canvasRef.current?.getBoundingClientRect();
    const centerClientX = rect ? rect.left + (el.x + el.width * 0.5) * zoom : e.clientX;
    const centerClientY = rect ? rect.top + (el.y + el.height * 0.5) * zoom : e.clientY;
    dragRef.current = {
      handle,
      elId: el.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      origW,
      origH,
      origRot: el.rotation || 0,
      centerClientX,
      centerClientY,
      startAngleRad: Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX),
      historyPushed: false,
      multiOrigins,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    emitDesignCursor(e.clientX, e.clientY, Boolean(dragRef.current));

    // Active marquee drag-box selection
    const mq = marqueeRef.current;
    if (mq && mq.pointerId === e.pointerId && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      mq.currX = (e.clientX - rect.left) / zoom;
      mq.currY = (e.clientY - rect.top) / zoom;
      setMarquee({
        startX: mq.startX,
        startY: mq.startY,
        currX: mq.currX,
        currY: mq.currY,
      });
      return;
    }

    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;

    const dx = (e.clientX - d.startClientX) / zoom;
    const dy = (e.clientY - d.startClientY) / zoom;
    const shouldPush = !d.historyPushed && (Math.abs(dx) > 1 || Math.abs(dy) > 1 || d.handle === 'rotate');
    if (shouldPush) d.historyPushed = true;

    if (d.handle === 'rotate') {
      const ang = Math.atan2(e.clientY - d.centerClientY, e.clientX - d.centerClientX);
      let deg = d.origRot + ((ang - d.startAngleRad) * 180) / Math.PI;
      deg = ((deg % 360) + 360) % 360;
      const snapped = Math.round(deg / 15) * 15;
      if (Math.abs(deg - snapped) <= 3) deg = snapped % 360;
      updateElement(d.elId, (el) => ({ ...el, rotation: Math.round(deg) }), shouldPush);
      return;
    }

    if (d.handle === 'move') {
      let nextX = d.origX + dx;
      let nextY = d.origY + dy;
      const movingIds = new Set(d.multiOrigins ? d.multiOrigins.map((m) => m.id) : [d.elId]);
      if (snapEnabled) {
        const others = currentPage.elements.filter((el) => !movingIds.has(el.id) && el.visible);
        const snapped = computeSmartSnap(
          { x: nextX, y: nextY, width: d.origW, height: d.origH },
          others,
          doc.width,
          doc.height,
          Math.max(4, Math.round(7 / Math.max(0.4, zoom)))
        );
        nextX = snapped.x;
        nextY = snapped.y;
        setSnapGuides(snapped.guides);
      } else {
        setSnapGuides([]);
      }
      if (d.multiOrigins && d.multiOrigins.length >= 2) {
        const shiftX = nextX - d.origX;
        const shiftY = nextY - d.origY;
        const originById = new Map(d.multiOrigins.map((m) => [m.id, m]));
        updateCurrentPage(
          (p) => ({
            ...p,
            elements: p.elements.map((el) => {
              const orig = originById.get(el.id);
              return orig ? { ...el, x: orig.origX + shiftX, y: orig.origY + shiftY } : el;
            }),
          }),
          shouldPush
        );
      } else {
        updateElement(d.elId, (el) => ({ ...el, x: nextX, y: nextY }), shouldPush);
      }
      return;
    }

    // Resize handles
    let x = d.origX;
    let y = d.origY;
    let w = d.origW;
    let h = d.origH;
    const minSize = 24;
    if (d.handle.includes('e')) w = Math.max(minSize, d.origW + dx);
    if (d.handle.includes('s')) h = Math.max(minSize, d.origH + dy);
    if (d.handle.includes('w')) {
      const nextW = Math.max(minSize, d.origW - dx);
      x = d.origX + (d.origW - nextW);
      w = nextW;
    }
    if (d.handle.includes('n')) {
      const nextH = Math.max(minSize, d.origH - dy);
      y = d.origY + (d.origH - nextH);
      h = nextH;
    }
    updateElement(d.elId, (el) => ({ ...el, x, y, width: w, height: h }), shouldPush);
  };

  const handleStagePointerUp = () => {
    const mq = marqueeRef.current;
    if (mq) {
      marqueeRef.current = null;
      setMarquee(null);
      const minX = Math.min(mq.startX, mq.currX);
      const minY = Math.min(mq.startY, mq.currY);
      const maxX = Math.max(mq.startX, mq.currX);
      const maxY = Math.max(mq.startY, mq.currY);
      if (maxX - minX > 4 || maxY - minY > 4) {
        const hitIds = currentPage.elements
          .filter(
            (el) =>
              el.visible &&
              !el.locked &&
              el.x < maxX &&
              el.x + el.width > minX &&
              el.y < maxY &&
              el.y + el.height > minY
          )
          .map((el) => el.id);
        setSelectedIds(
          mq.additive ? Array.from(new Set([...mq.baseIds, ...hitIds])) : hitIds
        );
      } else if (!mq.additive) {
        setSelectedIds([]);
      }
    }
    dragRef.current = null;
    setSnapGuides([]);
  };

  // Image Uploads & Drag-Drop
  const handleFilesSelected = useCallback(
    (files: FileList | null) => {
      if (!files) return;
      Array.from(files).forEach((file) => {
        if (!file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          if (!dataUrl) return;
          const img = new Image();
          img.onload = () => {
            imageCacheRef.current.set(dataUrl, img);
            setUploads((prev) => [
              { id: createDesignId('up'), name: file.name, src: dataUrl, w: img.naturalWidth, h: img.naturalHeight },
              ...prev.slice(0, 29),
            ]);
            addElement(createImageElement(dataUrl, img.naturalWidth, img.naturalHeight, doc.width, doc.height, file.name));
            setImageTick((t) => t + 1);
          };
          img.src = dataUrl;
        };
        reader.readAsDataURL(file);
      });
    },
    [addElement, doc.height, doc.width]
  );

  // Export Helpers
  const renderExportDataUrl = useCallback(
    (mime: 'image/png' | 'image/jpeg', scale = 2): string => {
      const out = document.createElement('canvas');
      renderDesignPageToCanvas(out, currentPage, doc.width, doc.height, {
        pixelRatio: scale,
        imageCache: imageCacheRef.current,
        showGrid: false,
      });
      return out.toDataURL(mime, mime === 'image/jpeg' ? 0.94 : undefined);
    },
    [currentPage, doc.height, doc.width]
  );

  const handleLoadJson = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as DesignDocument;
        if (!parsed?.pages?.length) throw new Error('Invalid');
        commitDoc(() => parsed, true);
        setCurrentPageIdx(0);
        setSelectedIds([]);
        notify('Đã mở file dự án Anva Design.');
      } catch {
        notify('File JSON không hợp lệ.');
      }
    };
    reader.readAsText(file);
  };

  const handleInsertToBoard = () => {
    const dataUrl = renderExportDataUrl('image/png', 1.5);
    const safeName = `${doc.title.trim() || 'Anva Design'}.png`;
    onInsertDesignToBoard(dataUrl, safeName);
  };

  const handleResizeDoc = (w: number, h: number) => {
    const nw = Math.max(240, Math.min(3840, Math.round(w)));
    const nh = Math.max(240, Math.min(3840, Math.round(h)));
    commitDoc((prev) => ({ ...prev, width: nw, height: nh }), true);
    setCustomW(nw);
    setCustomH(nh);
    setShowSizeMenu(false);
  };

  if (!open) return null;

  const surface = darkTheme
    ? 'bg-[#1e2128] border-slate-700 text-slate-100'
    : 'bg-white/95 border-slate-200 text-[#111827]';
  const railSurface = darkTheme
    ? 'bg-[#181b22] border-slate-700 text-slate-200'
    : 'bg-white border-slate-200 text-slate-700';
  const stageBg = darkTheme ? 'bg-[#111419]' : 'bg-[#E5E9F0]';
  const pillSurface = darkTheme
    ? 'bg-[#1e2128]/95 border-slate-700 text-slate-100'
    : 'bg-white/95 border-slate-200 text-[#111827]';

  return (
    <div
      data-testid="anva-design-workspace"
      role="dialog"
      aria-modal="true"
      aria-label="Anva Design"
      className={`fixed inset-0 z-[9400] flex flex-col w-screen h-screen select-none overflow-hidden ${stageBg}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept="application/json,.json"
        onChange={(e) => {
          handleLoadJson(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* ============================================================
          TOP HEADER BAR
         ============================================================ */}
      <header className={`h-11 shrink-0 px-2.5 border-b flex items-center justify-between gap-2 z-30 ${surface}`}>
        <div className="flex items-center gap-2 min-w-0">
          <AnvaModeSwitcher
            activeMode="design"
            darkTheme={darkTheme}
            onSelectMode={(mode) => {
              if (mode === 'design') return;
              if (onSwitchMode) onSwitchMode(mode);
              else if (mode === 'world') onExit();
            }}
          />
          <input
            type="text"
            value={doc.title}
            onChange={(e) => commitDoc((p) => ({ ...p, title: e.target.value }), false)}
            aria-label="Tên thiết kế"
            className={`hidden sm:block h-7 w-40 px-2 border text-xs font-semibold outline-none focus:border-[#2563EB] ${
              darkTheme ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-[#111827]'
            }`}
          />
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            title="Hoàn tác (Ctrl+Z)"
            className="h-7 w-7 flex items-center justify-center border border-transparent hover:border-slate-300 disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="Làm lại (Ctrl+Y)"
            className="h-7 w-7 flex items-center justify-center border border-transparent hover:border-slate-300 disabled:opacity-30 cursor-pointer"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Canvas Size / Resize */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowExportModal(false);
                setShowSizeMenu((v) => !v);
              }}
              className={`h-7 px-2 border text-[11px] font-mono-tech font-semibold flex items-center gap-1 cursor-pointer ${
                darkTheme ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <span>{doc.width}×{doc.height}</span>
              <ChevronDown className="h-3 w-3" />
            </button>
            {showSizeMenu && (
              <div className={`absolute top-9 left-1/2 -translate-x-1/2 w-60 border shadow-xl p-2 space-y-1.5 z-50 ${surface}`}>
                <div className="text-[11px] font-bold">Đổi kích thước trang</div>
                {DESIGN_SIZE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleResizeDoc(p.width, p.height)}
                    className={`w-full px-2 py-1.5 border text-left text-[11px] flex items-center justify-between cursor-pointer ${
                      doc.width === p.width && doc.height === p.height
                        ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8] font-semibold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span>{p.label}</span>
                    <span className="font-mono-tech text-[10px]">{p.width}×{p.height}</span>
                  </button>
                ))}
                <div className="pt-1.5 border-t border-slate-200 flex items-center gap-1">
                  <input
                    type="number"
                    value={customW}
                    onChange={(e) => setCustomW(Number(e.target.value))}
                    className="w-20 h-7 px-1.5 border border-slate-300 bg-white text-[#111827] font-mono-tech text-[11px]"
                  />
                  <span className="text-xs">×</span>
                  <input
                    type="number"
                    value={customH}
                    onChange={(e) => setCustomH(Number(e.target.value))}
                    className="w-20 h-7 px-1.5 border border-slate-300 bg-white text-[#111827] font-mono-tech text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => handleResizeDoc(customW, customH)}
                    className="h-7 px-2 bg-[#2563EB] text-white text-[10.5px] font-semibold cursor-pointer"
                  >
                    Áp
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Hiện / Ẩn lưới căn chỉnh"
            className={`hidden md:flex h-7 w-7 border items-center justify-center cursor-pointer ${
              showGrid ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]' : 'border-slate-200'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSnapEnabled((v) => !v)}
            title="Bật / Tắt tự hít (Smart Snap)"
            className={`hidden md:flex h-7 w-7 border items-center justify-center cursor-pointer ${
              snapEnabled ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]' : 'border-slate-200'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="anva-design-present-btn"
            onClick={() => setPresenting(true)}
            title="Trình chiếu Slide toàn màn hình"
            className={`h-7 px-2 border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
              darkTheme ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Play className="h-3 w-3 text-[#2563EB]" />
            <span className="hidden lg:inline">Trình chiếu</span>
          </button>

          <button
            type="button"
            data-testid="anva-design-export-btn"
            onClick={() => {
              setShowSizeMenu(false);
              setShowExportModal(true);
            }}
            className={`h-7 px-2 border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
              darkTheme ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Xuất file</span>
          </button>

          <button
            type="button"
            data-testid="anva-design-insert-board-btn"
            onClick={handleInsertToBoard}
            className="h-7 px-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Đưa lên bảng</span>
          </button>

          <button
            type="button"
            onClick={() => setDarkTheme((v) => !v)}
            title="Đổi giao diện Sáng / Tối"
            className="h-7 w-7 border border-slate-200 flex items-center justify-center cursor-pointer"
          >
            {darkTheme ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-slate-600" />}
          </button>

          <button
            type="button"
            data-testid="anva-design-exit-btn"
            onClick={onExit}
            title="Quay lại Anva World"
            className="h-7 w-7 flex items-center justify-center text-rose-500 hover:bg-rose-500/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* ============================================================
          CONTEXTUAL PROPERTIES BAR
         ============================================================ */}
      <div className={`h-10 shrink-0 px-2.5 border-b flex items-center text-xs overflow-x-auto [scrollbar-width:none] z-20 ${surface}`}>
        <div className="mx-auto flex items-center gap-2 w-max">
          {selectedEls.length >= 2 ? (
            <>
              <span className="px-2 py-0.5 font-mono-tech text-[10.5px] font-bold bg-[#EFF6FF] border border-[#93C5FD] text-[#1D4ED8] shrink-0 tabular-nums">
                {allSelectedText
                  ? `${selectedEls.length} chữ`
                  : `${selectedEls.length} đối tượng`}
              </span>

              {/* Primary Canva-style Auto Fit button + mode dropdown */}
              <div className="inline-flex items-center shrink-0">
                <button
                  type="button"
                  data-testid="design-autofit-btn"
                  onClick={() => handleRunAutoFit(allSelectedText ? 'smart' : 'tidy')}
                  title={
                    allSelectedText
                      ? 'Auto Fit chuẩn Typography (đồng bộ font, tỷ lệ vàng & căn giữa)'
                      : 'Dọn gọn & chia đều khoảng cách'
                  }
                  className="h-7 px-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Auto Fit</span>
                </button>
                <button
                  ref={autoFitTriggerRef}
                  type="button"
                  data-testid="design-autofit-menu-btn"
                  aria-label="Chọn chế độ Auto Fit"
                  onClick={() => {
                    if (!showAutoFitMenu) {
                      const rect = autoFitTriggerRef.current?.getBoundingClientRect();
                      if (rect && typeof window !== 'undefined') {
                        const menuW = 264;
                        const left = Math.max(
                          8,
                          Math.min(rect.left - menuW + rect.width, window.innerWidth - menuW - 8)
                        );
                        const top = Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 260));
                        setAutoFitMenuPos({ top, left });
                      }
                      setShowAutoFitMenu(true);
                    } else {
                      setShowAutoFitMenu(false);
                    }
                  }}
                  className="h-7 w-6 bg-[#2563EB] hover:bg-[#1D4ED8] border border-l-0 border-[#1D4ED8] text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
              {showAutoFitMenu && autoFitMenuPos && (
                <div
                  ref={autoFitMenuRef}
                  data-testid="design-autofit-menu"
                  style={{ top: autoFitMenuPos.top, left: autoFitMenuPos.left }}
                  className={`fixed w-[264px] border shadow-xl p-1.5 z-[9990] space-y-1 ${surface}`}
                >
                  {AUTO_FIT_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`design-autofit-mode-${m.id}`}
                      onClick={() => handleRunAutoFit(m.id)}
                      className={`w-full px-2.5 py-1.5 border text-left cursor-pointer ${
                        darkTheme
                          ? 'border-slate-700 hover:bg-slate-800 hover:border-[#3B82F6]'
                          : 'border-slate-200 hover:bg-[#EFF6FF] hover:border-[#93C5FD]'
                      }`}
                    >
                      <div className="text-[11px] font-bold">{m.label}</div>
                      <div className="text-[10px] text-slate-500">{m.desc}</div>
                    </button>
                  ))}
                </div>
              )}

              {/* Batch Font & Text Alignment when all selected items are text */}
              {allSelectedText && (
                <>
                  <DesignFontPicker
                    value={(selectedEls[0] as DesignTextElement).fontFamily}
                    darkTheme={darkTheme}
                    onChange={(nextFont) => {
                      const idSet = new Set(selectedIds);
                      updateCurrentPage(
                        (p) => ({
                          ...p,
                          elements: p.elements.map((el) =>
                            idSet.has(el.id) && el.type === 'text' && !el.locked
                              ? { ...el, fontFamily: nextFont }
                              : el
                          ),
                        }),
                        true
                      );
                      if (nextFont.includes('AnvaFont_')) {
                        void ensureAnvaFontLoaded(nextFont).then(() => setImageTick((t) => t + 1));
                      }
                    }}
                  />
                  <div className="flex border border-slate-200 shrink-0">
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        title={al === 'left' ? 'Căn trái nhóm' : al === 'center' ? 'Căn giữa nhóm' : 'Căn phải nhóm'}
                        onClick={() => {
                          const groupMode: GroupAlignMode =
                            al === 'left' ? 'left' : al === 'center' ? 'centerH' : 'right';
                          const moved = alignSelectedGroup(selectedEls, groupMode, doc.width, doc.height);
                          updateCurrentPage(
                            (p) => ({
                              ...p,
                              elements: p.elements.map((el) => {
                                const m = moved.get(el.id);
                                if (!m || m.type !== 'text') return el;
                                return { ...m, align: al };
                              }),
                            }),
                            true
                          );
                        }}
                        className="h-7 w-7 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {al === 'left' ? (
                          <AlignLeft className="h-3.5 w-3.5" />
                        ) : al === 'center' ? (
                          <AlignCenter className="h-3.5 w-3.5" />
                        ) : (
                          <AlignRight className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div className="h-5 w-px bg-slate-300/70 mx-0.5 shrink-0" />

              {/* Batch Group Align Menu */}
              <div className="relative shrink-0">
                <button
                  ref={alignTriggerRef}
                  type="button"
                  onClick={() => {
                    if (!showAlignMenu) {
                      const rect = alignTriggerRef.current?.getBoundingClientRect();
                      if (rect && typeof window !== 'undefined') {
                        const menuW = 144;
                        const left = Math.max(8, Math.min(rect.right - menuW, window.innerWidth - menuW - 8));
                        const top = Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 220));
                        setAlignMenuPos({ top, left });
                      }
                      setShowAlignMenu(true);
                    } else {
                      setShowAlignMenu(false);
                    }
                  }}
                  className="h-7 px-2 border border-slate-200 text-[10.5px] font-semibold cursor-pointer"
                >
                  Căn lề
                </button>
                {showAlignMenu && alignMenuPos && (
                  <div
                    ref={alignMenuRef}
                    style={{ top: alignMenuPos.top, left: alignMenuPos.left }}
                    className={`fixed w-36 border shadow-xl p-1 z-[9990] text-[11px] space-y-0.5 ${surface}`}
                  >
                    {(
                      [
                        ['left', 'Sát trái'],
                        ['centerH', 'Giữa ngang'],
                        ['right', 'Sát phải'],
                        ['top', 'Sát trên'],
                        ['centerV', 'Giữa dọc'],
                        ['bottom', 'Sát dưới'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleGroupAlign(id)}
                        className="w-full px-2 py-1 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={duplicateSelected}
                title="Nhân đôi nhóm (Ctrl+D)"
                className="h-7 w-7 border border-slate-200 flex items-center justify-center cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={deleteSelected}
                title="Xóa nhóm (Delete)"
                className="h-7 w-7 border border-rose-200 text-rose-500 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          ) : !selectedEl ? (
            <span className="text-[11px] text-slate-500">
              Chọn đối tượng để chỉnh sửa · Giữ Shift hoặc kéo quét để chọn nhiều & Auto Fit · Đúp chuột vào chữ để sửa
            </span>
          ) : (
            <>
              {/* TEXT CONTROLS */}
              {selectedEl.type === 'text' && (
                <>
                  <DesignFontPicker
                    value={selectedEl.fontFamily}
                    darkTheme={darkTheme}
                    onChange={(nextFont) => {
                      updateElement(selectedEl.id, (el) => ({ ...(el as DesignTextElement), fontFamily: nextFont }));
                      if (nextFont.includes('AnvaFont_')) {
                        void ensureAnvaFontLoaded(nextFont).then(() => setImageTick((t) => t + 1));
                      }
                    }}
                  />
                <input
                  type="number"
                  min={8}
                  max={220}
                  value={Math.round(selectedEl.fontSize)}
                  onChange={(e) =>
                    updateElement(selectedEl.id, (el) => ({
                      ...(el as DesignTextElement),
                      fontSize: Math.max(8, Math.min(220, Number(e.target.value) || 16)),
                    }))
                  }
                  className="h-7 w-14 px-1.5 border border-slate-300 bg-white text-[#111827] font-mono-tech text-[11px]"
                />
                <input
                  type="color"
                  value={selectedEl.fill}
                  onChange={(e) =>
                    updateElement(selectedEl.id, (el) => ({
                      ...(el as DesignTextElement),
                      fill: e.target.value,
                      fillGradient: null,
                    }))
                  }
                  title="Màu chữ"
                  className="h-7 w-7 border border-slate-300 p-0.5 bg-white cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => updateElement(selectedEl.id, (el) => ({ ...(el as DesignTextElement), bold: !(el as DesignTextElement).bold }))}
                  className={`h-7 w-7 border flex items-center justify-center cursor-pointer ${selectedEl.bold ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]' : 'border-slate-200'}`}
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateElement(selectedEl.id, (el) => ({ ...(el as DesignTextElement), italic: !(el as DesignTextElement).italic }))}
                  className={`h-7 w-7 border flex items-center justify-center cursor-pointer ${selectedEl.italic ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]' : 'border-slate-200'}`}
                >
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateElement(selectedEl.id, (el) => ({ ...(el as DesignTextElement), underline: !(el as DesignTextElement).underline }))}
                  className={`h-7 w-7 border flex items-center justify-center cursor-pointer ${selectedEl.underline ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]' : 'border-slate-200'}`}
                >
                  <Underline className="h-3.5 w-3.5" />
                </button>
                <div className="flex border border-slate-200">
                  {(['left', 'center', 'right'] as const).map((al) => (
                    <button
                      key={al}
                      type="button"
                      onClick={() => updateElement(selectedEl.id, (el) => ({ ...(el as DesignTextElement), align: al }))}
                      className={`h-7 w-7 flex items-center justify-center cursor-pointer ${selectedEl.align === al ? 'bg-[#2563EB] text-white' : 'hover:bg-slate-100'}`}
                    >
                      {al === 'left' ? <AlignLeft className="h-3.5 w-3.5" /> : al === 'center' ? <AlignCenter className="h-3.5 w-3.5" /> : <AlignRight className="h-3.5 w-3.5" />}
                    </button>
                  ))}
                </div>
                <select
                  value={selectedEl.effect}
                  onChange={(e) =>
                    updateElement(selectedEl.id, (el) => ({
                      ...(el as DesignTextElement),
                      effect: e.target.value as DesignTextEffect,
                    }))
                  }
                  className="h-7 px-1.5 border border-slate-300 bg-white text-[#111827] text-[11px]"
                >
                  {TEXT_EFFECTS.map((ef) => (
                    <option key={ef.id} value={ef.id}>
                      Hiệu ứng: {ef.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            {/* SHAPE CONTROLS */}
            {selectedEl.type === 'shape' && (
              <>
                <label className="flex items-center gap-1 text-[11px]">
                  <span>Nền</span>
                  <input
                    type="color"
                    value={selectedEl.fill === 'transparent' ? '#FFFFFF' : selectedEl.fill}
                    onChange={(e) =>
                      updateElement(selectedEl.id, (el) => ({
                        ...(el as DesignShapeElement),
                        fill: e.target.value,
                        fillGradient: null,
                      }))
                    }
                    className="h-6 w-6 border border-slate-300 p-0.5 bg-white cursor-pointer"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px]">
                  <span>Viền</span>
                  <input
                    type="color"
                    value={selectedEl.stroke === 'transparent' ? '#111827' : selectedEl.stroke}
                    onChange={(e) =>
                      updateElement(selectedEl.id, (el) => ({
                        ...(el as DesignShapeElement),
                        stroke: e.target.value,
                      }))
                    }
                    className="h-6 w-6 border border-slate-300 p-0.5 bg-white cursor-pointer"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px]">
                  <span>Dày</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={selectedEl.strokeWidth}
                    onChange={(e) =>
                      updateElement(selectedEl.id, (el) => ({
                        ...(el as DesignShapeElement),
                        strokeWidth: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                      }))
                    }
                    className="h-7 w-12 px-1 border border-slate-300 bg-white text-[#111827] font-mono-tech text-[11px]"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px]">
                  <span>Bo</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={selectedEl.cornerRadius}
                    onChange={(e) =>
                      updateElement(selectedEl.id, (el) => ({
                        ...(el as DesignShapeElement),
                        cornerRadius: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                      }))
                    }
                    className="h-7 w-12 px-1 border border-slate-300 bg-white text-[#111827] font-mono-tech text-[11px]"
                  />
                </label>
              </>
            )}

            {/* IMAGE CONTROLS */}
            {selectedEl.type === 'image' && (
              <>
                <label className="flex items-center gap-1 text-[11px]">
                  <span>Sáng</span>
                  <input
                    type="range"
                    min={40}
                    max={180}
                    value={selectedEl.filters.brightness}
                    onChange={(e) =>
                      updateElement(selectedEl.id, (el) => ({
                        ...(el as DesignImageElement),
                        filters: { ...(el as DesignImageElement).filters, brightness: Number(e.target.value) },
                      }), false)
                    }
                    className="w-16 accent-[#2563EB]"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px]">
                  <span>Tương phản</span>
                  <input
                    type="range"
                    min={40}
                    max={180}
                    value={selectedEl.filters.contrast}
                    onChange={(e) =>
                      updateElement(selectedEl.id, (el) => ({
                        ...(el as DesignImageElement),
                        filters: { ...(el as DesignImageElement).filters, contrast: Number(e.target.value) },
                      }), false)
                    }
                    className="w-16 accent-[#2563EB]"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px]">
                  <span>Bão hòa</span>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={selectedEl.filters.saturate}
                    onChange={(e) =>
                      updateElement(selectedEl.id, (el) => ({
                        ...(el as DesignImageElement),
                        filters: { ...(el as DesignImageElement).filters, saturate: Number(e.target.value) },
                      }), false)
                    }
                    className="w-16 accent-[#2563EB]"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateElement(selectedEl.id, (el) => ({
                      ...(el as DesignImageElement),
                      filters: {
                        ...(el as DesignImageElement).filters,
                        grayscale: (el as DesignImageElement).filters.grayscale > 0 ? 0 : 100,
                      },
                    }))
                  }
                  className={`h-7 px-2 border text-[10.5px] font-semibold cursor-pointer ${
                    selectedEl.filters.grayscale > 0 ? 'bg-[#2563EB] text-white border-[#1D4ED8]' : 'border-slate-200'
                  }`}
                >
                  Đen trắng
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateElement(selectedEl.id, (el) => ({
                      ...(el as DesignImageElement),
                      filters: { ...DEFAULT_IMAGE_FILTERS },
                    }))
                  }
                  className="h-7 px-2 border border-slate-200 text-[10.5px] cursor-pointer"
                >
                  Đặt lại lọc
                </button>
              </>
            )}

            {/* QR CONTROLS */}
            {selectedEl.type === 'qr' && (
              <>
                <input
                  type="text"
                  value={selectedEl.value}
                  onChange={(e) =>
                    updateElement(selectedEl.id, (el) => ({
                      ...(el as DesignQrElement),
                      value: e.target.value,
                    }), false)
                  }
                  placeholder="Link hoặc văn bản QR..."
                  className="h-7 w-48 px-2 border border-slate-300 bg-white text-[#111827] text-[11px]"
                />
                <input
                  type="color"
                  value={selectedEl.fgColor}
                  onChange={(e) =>
                    updateElement(selectedEl.id, (el) => ({
                      ...(el as DesignQrElement),
                      fgColor: e.target.value,
                    }))
                  }
                  className="h-6 w-6 border border-slate-300 p-0.5 bg-white cursor-pointer"
                />
              </>
            )}

            <div className="h-5 w-px bg-slate-300/70 mx-0.5 shrink-0" />

            {/* Universal: Opacity, Shadow, Align, Order, Lock, Duplicate, Delete */}
            <label className="flex items-center gap-1 text-[10.5px] shrink-0">
              <span>Mờ</span>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(selectedEl.opacity * 100)}
                onChange={(e) =>
                  updateElement(selectedEl.id, (el) => ({ ...el, opacity: Number(e.target.value) / 100 }), false)
                }
                className="w-14 accent-[#2563EB]"
              />
            </label>
            <button
              type="button"
              onClick={() =>
                updateElement(selectedEl.id, (el) => ({
                  ...el,
                  shadow: { ...(el.shadow ?? DEFAULT_DESIGN_SHADOW), enabled: !el.shadow?.enabled },
                }))
              }
              className={`h-7 px-2 border text-[10.5px] font-semibold cursor-pointer ${
                selectedEl.shadow?.enabled ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]' : 'border-slate-200'
              }`}
            >
              Đổ bóng
            </button>

            <div className="relative shrink-0">
              <button
                ref={alignTriggerRef}
                type="button"
                onClick={() => {
                  if (!showAlignMenu) {
                    const rect = alignTriggerRef.current?.getBoundingClientRect();
                    if (rect && typeof window !== 'undefined') {
                      const menuW = 144;
                      const left = Math.max(8, Math.min(rect.right - menuW, window.innerWidth - menuW - 8));
                      const top = Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 220));
                      setAlignMenuPos({ top, left });
                    }
                    setShowAlignMenu(true);
                  } else {
                    setShowAlignMenu(false);
                  }
                }}
                className="h-7 px-2 border border-slate-200 text-[10.5px] font-semibold cursor-pointer"
              >
                Căn lề
              </button>
              {showAlignMenu && alignMenuPos && (
                <div
                  ref={alignMenuRef}
                  style={{ top: alignMenuPos.top, left: alignMenuPos.left }}
                  className={`fixed w-36 border shadow-xl p-1 z-[9990] text-[11px] space-y-0.5 ${surface}`}
                >
                  {(
                    [
                      ['left', 'Sát trái'],
                      ['centerH', 'Giữa ngang'],
                      ['right', 'Sát phải'],
                      ['top', 'Sát trên'],
                      ['centerV', 'Giữa dọc'],
                      ['bottom', 'Sát dưới'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        const pos = alignElementToCanvas(selectedEl, id, doc.width, doc.height);
                        updateElement(selectedEl.id, (el) => ({ ...el, ...pos }));
                        setShowAlignMenu(false);
                      }}
                      className="w-full px-2 py-1 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                updateCurrentPage((p) => ({
                  ...p,
                  elements: reorderDesignElement(p.elements, selectedEl.id, 'forward'),
                }))
              }
              title="Lên 1 lớp"
              className="h-7 w-7 border border-slate-200 flex items-center justify-center cursor-pointer"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                updateCurrentPage((p) => ({
                  ...p,
                  elements: reorderDesignElement(p.elements, selectedEl.id, 'backward'),
                }))
              }
              title="Xuống 1 lớp"
              className="h-7 w-7 border border-slate-200 flex items-center justify-center cursor-pointer"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateElement(selectedEl.id, (el) => ({ ...el, locked: !el.locked }))}
              title={selectedEl.locked ? 'Mở khóa' : 'Khóa'}
              className={`h-7 w-7 border flex items-center justify-center cursor-pointer ${selectedEl.locked ? 'bg-amber-100 border-amber-400 text-amber-700' : 'border-slate-200'}`}
            >
              {selectedEl.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={duplicateSelected}
              title="Nhân đôi (Ctrl+D)"
              className="h-7 w-7 border border-slate-200 flex items-center justify-center cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={deleteSelected}
              title="Xóa (Delete)"
              className="h-7 w-7 border border-rose-200 text-rose-500 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        </div>
      </div>

      {/* ============================================================
          MAIN BODY: LEFT RAIL + TOOL PANEL + CENTER CANVAS
         ============================================================ */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Icon Rail */}
        <nav className={`w-16 shrink-0 border-r flex flex-col items-center py-2 gap-1 z-20 ${railSurface}`}>
          {(
            [
              { id: 'templates', label: 'Mẫu', icon: <LayoutTemplate className="h-4.5 w-4.5" /> },
              { id: 'elements', label: 'Thành phần', icon: <Shapes className="h-4.5 w-4.5" /> },
              { id: 'text', label: 'Văn bản', icon: <Type className="h-4.5 w-4.5" /> },
              { id: 'uploads', label: 'Tải lên', icon: <Upload className="h-4.5 w-4.5" /> },
              { id: 'background', label: 'Nền', icon: <Wallpaper className="h-4.5 w-4.5" /> },
              { id: 'layers', label: 'Lớp', icon: <Layers className="h-4.5 w-4.5" /> },
            ] as const
          ).map((item) => {
            const active = activePanel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`design-rail-${item.id}`}
                onClick={() => setActivePanel((curr) => (curr === item.id ? null : item.id))}
                className={`w-14 h-13 flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
                    : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Left Side Tool Drawer */}
        {activePanel && (
          <aside className={`w-[260px] shrink-0 border-r flex flex-col overflow-y-auto p-3 gap-3 z-10 ${surface}`}>
            <div className="flex items-center justify-between">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-500">
                {activePanel === 'templates' && 'Mẫu thiết kế'}
                {activePanel === 'elements' && 'Hình khối & QR'}
                {activePanel === 'text' && 'Thêm văn bản'}
                {activePanel === 'uploads' && 'Ảnh tải lên'}
                {activePanel === 'background' && 'Nền trang'}
                {activePanel === 'layers' && `Danh sách lớp (${currentPage.elements.length})`}
              </span>
              <button type="button" onClick={() => setActivePanel(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {activePanel === 'templates' && (
              <div className="space-y-2">
                {DESIGN_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      const next = createDocumentFromTemplate(tpl.id);
                      commitDoc(() => next, true);
                      setCurrentPageIdx(0);
                      setSelectedIds([]);
                      notify(`Đã áp dụng mẫu: ${tpl.name}`);
                    }}
                    className={`w-full p-2.5 border text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                      darkTheme
                        ? 'bg-slate-800/80 border-slate-700 hover:border-[#3B82F6]'
                        : 'bg-slate-50 border-slate-200 hover:border-[#2563EB] hover:bg-[#EFF6FF]/40'
                    }`}
                  >
                    <div
                      className="h-10 w-10 border border-slate-300/70 shrink-0"
                      style={{ backgroundColor: tpl.accentHex }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{tpl.name}</div>
                      <div className="text-[10px] text-slate-500 font-mono-tech">{tpl.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {activePanel === 'elements' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {SHAPE_LIBRARY.map((sh) => (
                    <button
                      key={sh.kind}
                      type="button"
                      title={sh.label}
                      aria-label={sh.label}
                      data-testid={`design-shape-${sh.kind}`}
                      onClick={() => addElement(createShapeElement(sh.kind, undefined, doc.width, doc.height))}
                      className={`h-14 border flex items-center justify-center transition-colors cursor-pointer ${
                        darkTheme
                          ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-[#3B82F6] hover:text-[#60A5FA]'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#2563EB]'
                      }`}
                    >
                      {renderShapePreviewIcon(sh.kind)}
                    </button>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="text-[11px] font-bold flex items-center gap-1.5">
                    <QrCode className="h-3.5 w-3.5 text-[#2563EB]" />
                    QR
                  </div>
                  <input
                    type="text"
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder="https://anvaworld.io.vn"
                    className="w-full h-8 px-2 border border-slate-300 bg-white text-[#111827] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => addElement(createQrElement(qrInput, doc.width, doc.height))}
                    className="w-full h-8 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    Thêm QR
                  </button>
                </div>
              </div>
            )}

            {activePanel === 'text' && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    addElement(createTextElement({ name: 'Tiêu đề', text: 'Tiêu đề chính', fontSize: 64, bold: true, height: 100 }, doc.width, doc.height))
                  }
                  className="w-full p-3 border border-slate-200 bg-slate-50 hover:border-[#2563EB] text-left cursor-pointer text-[#111827]"
                >
                  <div className="text-xl font-bold leading-tight">Thêm tiêu đề</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addElement(createTextElement({ name: 'Tiêu đề phụ', text: 'Tiêu đề phụ nổi bật', fontSize: 36, bold: true, height: 64 }, doc.width, doc.height))
                  }
                  className="w-full p-2.5 border border-slate-200 bg-slate-50 hover:border-[#2563EB] text-left cursor-pointer text-[#111827]"
                >
                  <div className="text-sm font-bold">Thêm tiêu đề phụ</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addElement(createTextElement({ name: 'Nội dung', text: 'Nhập đoạn văn mô tả nội dung tại đây.', fontSize: 22, bold: false, height: 80 }, doc.width, doc.height))
                  }
                  className="w-full p-2.5 border border-slate-200 bg-slate-50 hover:border-[#2563EB] text-left cursor-pointer text-[#111827]"
                >
                  <div className="text-xs">Thêm đoạn văn bản</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addElement(
                      createTextElement(
                        {
                          name: 'Chữ hộp nổi bật',
                          text: 'NỔI BẬT',
                          fontSize: 34,
                          bold: true,
                          fill: '#111827',
                          effect: 'background',
                          effectBackground: '#FACC15',
                          height: 60,
                        },
                        doc.width,
                        doc.height
                      )
                    )
                  }
                  className="w-full p-2.5 border border-[#EAB308] bg-[#FACC15]/25 hover:bg-[#FACC15]/40 text-left cursor-pointer text-[#111827]"
                >
                  <div className="text-xs font-bold">Nhãn chữ nền vàng</div>
                </button>
              </div>
            )}

            {activePanel === 'uploads' && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-10 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" />
                  Tải ảnh từ máy tính
                </button>
                {uploads.length === 0 ? (
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Bạn cũng có thể kéo thả file ảnh trực tiếp vào trang thiết kế ở giữa.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {uploads.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => addElement(createImageElement(u.src, u.w, u.h, doc.width, doc.height, u.name))}
                        className="border border-slate-200 hover:border-[#2563EB] overflow-hidden aspect-square bg-slate-100 cursor-pointer"
                      >
                        <img src={u.src} alt={u.name} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activePanel === 'background' && (
              <div className="space-y-3.5">
                {/* Hidden background image picker */}
                <input
                  ref={bgImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    handleBackgroundImageSelected(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                {/* 1. Custom Background Builder */}
                <div className="space-y-2 pb-2.5 border-b border-slate-200">
                  <div className="text-[11px] font-bold">Tùy chỉnh nền</div>

                  {/* Custom Solid Color */}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={customBgColor}
                      onChange={(e) => {
                        const hex = e.target.value;
                        setCustomBgColor(hex);
                        updateCurrentPage((p) => ({ ...p, background: { kind: 'solid', color: hex } }), false);
                      }}
                      title="Màu nền tùy chỉnh"
                      className="h-7 w-8 border border-slate-300 p-0.5 bg-white cursor-pointer shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateCurrentPage(
                          (p) => ({ ...p, background: { kind: 'solid', color: customBgColor } }),
                          true
                        )
                      }
                      className={`flex-1 h-7 px-2 border text-[11px] font-semibold cursor-pointer truncate ${
                        darkTheme
                          ? 'bg-slate-800 border-slate-700 hover:border-[#3B82F6]'
                          : 'bg-slate-50 border-slate-200 hover:border-[#2563EB]'
                      }`}
                    >
                      Đặt màu đơn ({customBgColor.toUpperCase()})
                    </button>
                  </div>

                  {/* Custom 2-color Gradient */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={customGradFrom}
                        onChange={(e) => setCustomGradFrom(e.target.value)}
                        title="Màu bắt đầu"
                        className="h-7 w-7 border border-slate-300 p-0.5 bg-white cursor-pointer"
                      />
                      <input
                        type="color"
                        value={customGradTo}
                        onChange={(e) => setCustomGradTo(e.target.value)}
                        title="Màu kết thúc"
                        className="h-7 w-7 border border-slate-300 p-0.5 bg-white cursor-pointer"
                      />
                      <input
                        type="number"
                        min={0}
                        max={360}
                        value={customGradAngle}
                        onChange={(e) => setCustomGradAngle(Math.max(0, Math.min(360, Number(e.target.value) || 0)))}
                        title="Góc gradient (độ)"
                        className="h-7 w-14 px-1.5 border border-slate-300 bg-white text-[#111827] font-mono-tech text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateCurrentPage(
                            (p) => ({
                              ...p,
                              background: {
                                kind: 'gradient',
                                color: customGradFrom,
                                gradient: {
                                  type: 'linear',
                                  from: customGradFrom,
                                  to: customGradTo,
                                  angle: customGradAngle,
                                },
                              },
                            }),
                            true
                          )
                        }
                        style={{
                          background: `linear-gradient(${customGradAngle}deg, ${customGradFrom}, ${customGradTo})`,
                        }}
                        className="flex-1 h-7 border border-slate-300 text-[10.5px] font-bold text-white cursor-pointer truncate"
                      >
                        <span className="drop-shadow-xs">Áp Gradient</span>
                      </button>
                    </div>
                  </div>

                  {/* Custom Image Background */}
                  <div className="space-y-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => bgImageInputRef.current?.click()}
                      className="w-full h-8 border border-dashed border-[#2563EB] bg-[#EFF6FF]/60 hover:bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      Tải ảnh làm nền
                    </button>
                    {currentPage.background.kind === 'image' && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-500 shrink-0">Độ rõ</span>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          value={Math.round((currentPage.background.imageOpacity ?? 1) * 100)}
                          onChange={(e) =>
                            updateCurrentPage(
                              (p) => ({
                                ...p,
                                background: {
                                  ...p.background,
                                  imageOpacity: Number(e.target.value) / 100,
                                },
                              }),
                              false
                            )
                          }
                          className="flex-1 accent-[#2563EB]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentPage((p) => ({
                              ...p,
                              background: { kind: 'solid', color: '#FFFFFF' },
                            }))
                          }
                          className="h-6 px-1.5 border border-rose-200 text-rose-500 text-[10px] font-semibold cursor-pointer"
                        >
                          Gỡ
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Canva-style textured & mesh backgrounds */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold">Mẫu nền Canva</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DESIGN_CANVA_BACKGROUNDS.map((preset) => {
                      const darkLabel = isHexColorDark(preset.background.color);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            updateCurrentPage((p) => ({ ...p, background: preset.background }))
                          }
                          style={getBackgroundPreviewStyle(preset.background)}
                          className="h-11 px-1.5 border border-slate-300 text-[10px] font-bold flex items-end justify-start pb-1 cursor-pointer hover:border-[#2563EB]"
                        >
                          <span
                            className={`px-1 leading-tight ${
                              darkLabel
                                ? 'bg-black/35 text-white'
                                : 'bg-white/75 text-[#111827]'
                            }`}
                          >
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Gradient Presets */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold">Gradient</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DESIGN_GRADIENT_PRESETS.map((gp) => {
                      const isDark = isHexColorDark(gp.gradient.from);
                      return (
                        <button
                          key={gp.label}
                          type="button"
                          onClick={() =>
                            updateCurrentPage((p) => ({
                              ...p,
                              background: { kind: 'gradient', color: gp.gradient.from, gradient: gp.gradient },
                            }))
                          }
                          className={`h-9 border border-slate-300 text-[10.5px] font-bold cursor-pointer hover:border-[#2563EB] ${
                            isDark ? 'text-white' : 'text-[#111827]'
                          }`}
                          style={{
                            background: `linear-gradient(${gp.gradient.angle}deg, ${gp.gradient.from}, ${gp.gradient.to})`,
                          }}
                        >
                          <span className={isDark ? 'drop-shadow-xs' : ''}>{gp.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Solid Color Swatches */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold">Màu đơn sắc</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {DESIGN_COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          updateCurrentPage((p) => ({ ...p, background: { kind: 'solid', color: hex } }))
                        }
                        className="h-8 border border-slate-300 cursor-pointer hover:border-[#2563EB]"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activePanel === 'layers' && (
              <div className="space-y-1">
                {currentPage.elements.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Chưa có thành phần nào trên trang này.</p>
                ) : (
                  [...currentPage.elements].reverse().map((el) => {
                    const active = selectedIds.includes(el.id);
                    return (
                      <div
                        key={el.id}
                        onClick={(e) => {
                          if (e.shiftKey) {
                            setSelectedIds((prev) =>
                              prev.includes(el.id)
                                ? prev.filter((id) => id !== el.id)
                                : [...prev, el.id]
                            );
                          } else {
                            setSelectedIds([el.id]);
                          }
                        }}
                        className={`px-2 py-1.5 border flex items-center justify-between gap-1 text-[11px] cursor-pointer ${
                          active
                            ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8] font-semibold'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate flex-1">{el.name}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateElement(el.id, (curr) => ({ ...curr, visible: !curr.visible }));
                          }}
                          className="p-0.5 text-slate-500 hover:text-[#111827] cursor-pointer"
                        >
                          {el.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateElement(el.id, (curr) => ({ ...curr, locked: !curr.locked }));
                          }}
                          className="p-0.5 text-slate-500 hover:text-[#111827] cursor-pointer"
                        >
                          {el.locked ? <Lock className="h-3.5 w-3.5 text-amber-600" /> : <Unlock className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        )}

        {/* CENTER INTERACTIVE CANVAS STAGE */}
        <main
          ref={viewportRef}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          onPointerLeave={() => emitDesignCursor(null, null, false)}
          onPointerDown={(e) => {
            setEditingTextId(null);
            setShowSizeMenu(false);
            setShowExportModal(false);
            setShowAlignMenu(false);
            setShowAutoFitMenu(false);
            if (canvasRef.current && e.button === 0) {
              const rect = canvasRef.current.getBoundingClientRect();
              const startX = (e.clientX - rect.left) / zoom;
              const startY = (e.clientY - rect.top) / zoom;
              marqueeRef.current = {
                pointerId: e.pointerId,
                startX,
                startY,
                currX: startX,
                currY: startY,
                additive: e.shiftKey,
                baseIds: e.shiftKey ? selectedIds : [],
              };
            } else {
              setSelectedIds([]);
            }
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFilesSelected(e.dataTransfer.files);
          }}
          className="relative flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-auto p-6"
        >
          <div
            style={{
              width: `${doc.width * zoom}px`,
              height: `${doc.height * zoom}px`,
            }}
            className="relative shrink-0 bg-white shadow-[0_18px_56px_rgba(15,23,42,0.22)] ring-1 ring-slate-300"
          >
            <canvas
              ref={canvasRef}
              style={{ width: `${doc.width * zoom}px`, height: `${doc.height * zoom}px` }}
              className="block"
            />

            {/* Interactive Hit Targets */}
            {currentPage.elements.map((el) => {
              if (!el.visible) return null;
              const isInSelection = selectedIds.includes(el.id);
              const isSingleSelected = selectedIds.length === 1 && el.id === selectedIds[0];
              const isEditing = el.id === editingTextId && el.type === 'text';
              return (
                <div
                  key={el.id}
                  style={{
                    left: `${el.x * zoom}px`,
                    top: `${el.y * zoom}px`,
                    width: `${el.width * zoom}px`,
                    height: `${el.height * zoom}px`,
                    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                  }}
                  onPointerDown={(e) => startElementDrag('move', el, e)}
                  onDoubleClick={(e) => {
                    if (el.type === 'text' && !el.locked) {
                      e.stopPropagation();
                      setSelectedIds([el.id]);
                      setEditingTextId(el.id);
                    }
                  }}
                  className={`absolute ${el.locked ? 'cursor-not-allowed' : 'cursor-move'} ${
                    isSingleSelected
                      ? 'ring-2 ring-[#2563EB]'
                      : isInSelection
                      ? 'ring-1 ring-[#2563EB]'
                      : 'hover:ring-1 hover:ring-[#93C5FD]'
                  }`}
                >
                  {isEditing && el.type === 'text' && (
                    <textarea
                      autoFocus
                      value={el.text}
                      onChange={(e) =>
                        updateElement(el.id, (curr) => ({ ...(curr as DesignTextElement), text: e.target.value }), false)
                      }
                      onBlur={() => setEditingTextId(null)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      className="w-full h-full resize-none bg-white/95 border border-[#2563EB] p-1 text-sm text-[#111827] outline-none"
                    />
                  )}

                  {isSingleSelected && !el.locked && !isEditing && (
                    <>
                      {/* 4 Corner Resize Handles */}
                      {(
                        [
                          { h: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                          { h: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                          { h: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                          { h: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                        ] as const
                      ).map(({ h, cls }) => (
                        <div
                          key={h}
                          onPointerDown={(e) => startElementDrag(h, el, e)}
                          className={`absolute h-3 w-3 bg-white border-2 border-[#2563EB] ${cls}`}
                        />
                      ))}

                      {/* Rotation Handle */}
                      <div
                        onPointerDown={(e) => startElementDrag('rotate', el, e)}
                        title="Xoay"
                        className="absolute -top-7 left-1/2 -translate-x-1/2 h-5 w-5 rounded-full bg-[#2563EB] border-2 border-white shadow flex items-center justify-center cursor-grab"
                      >
                        <RotateCw className="h-2.5 w-2.5 text-white" />
                      </div>
                    </>
                  )}
                </div>
              );
            })}

            {/* Multi-Selection Group Bounding Box */}
            {selectionBounds && (
              <div
                style={{
                  left: `${selectionBounds.minX * zoom}px`,
                  top: `${selectionBounds.minY * zoom}px`,
                  width: `${selectionBounds.width * zoom}px`,
                  height: `${selectionBounds.height * zoom}px`,
                }}
                className="pointer-events-none absolute border border-dashed border-[#2563EB] bg-[#2563EB]/[0.03]"
              >
                <span className="absolute -top-5 left-0 px-1.5 py-0.5 bg-[#2563EB] text-white font-mono-tech text-[9.5px] font-bold tabular-nums leading-none">
                  {selectedEls.length}
                </span>
              </div>
            )}

            {/* Marquee Selection Rectangle */}
            {marquee && (
              <div
                style={{
                  left: `${Math.min(marquee.startX, marquee.currX) * zoom}px`,
                  top: `${Math.min(marquee.startY, marquee.currY) * zoom}px`,
                  width: `${Math.abs(marquee.currX - marquee.startX) * zoom}px`,
                  height: `${Math.abs(marquee.currY - marquee.startY) * zoom}px`,
                }}
                className="pointer-events-none absolute border border-[#2563EB] bg-[#2563EB]/10"
              />
            )}

            {/* Smart Snap Guide Lines */}
            {snapGuides.map((g, idx) =>
              g.axis === 'x' ? (
                <div
                  key={idx}
                  style={{ left: `${g.pos * zoom}px` }}
                  className="pointer-events-none absolute inset-y-0 w-px bg-[#2563EB]"
                />
              ) : (
                <div
                  key={idx}
                  style={{ top: `${g.pos * zoom}px` }}
                  className="pointer-events-none absolute inset-x-0 h-px bg-[#2563EB]"
                />
              )
            )}
          </div>

          {/* Live Viewers Badge (matches Anva Studio) */}
          {(liveViewers.length > 0 || Boolean(onSendLiveChat)) && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5"
            >
              <div className="flex items-center gap-1.5">
                {isLoggedIn && (
                  <span
                    data-testid="anva-design-designer-level"
                    className={`h-8 px-2 border shadow-sm inline-flex items-center font-mono-tech text-[11px] font-bold tabular-nums ${pillSurface}`}
                  >
                    LV.{computeLevelProgress(selfXp).level}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowViewerPopover((v) => !v)}
                  className={`h-8 px-2.5 border shadow-sm flex items-center gap-2 text-xs cursor-pointer ${pillSurface}`}
                >
                  <Users className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span className="font-mono-tech font-semibold tabular-nums">{liveViewers.length}</span>
                  <span className="text-slate-500">đang xem</span>
                </button>
              </div>
              {showViewerPopover && (
                <div className={`w-56 border shadow-lg p-2 space-y-1.5 ${surface}`}>
                  <div className="flex items-center justify-between border-b border-slate-200 pb-1 text-[11px] font-semibold">
                    <span>Khán giả live ({liveViewers.length})</span>
                    <button type="button" onClick={() => setShowViewerPopover(false)}>
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {liveViewers.length === 0 ? (
                    <p className="text-[11px] text-slate-500">Chưa có ai xem phiên thiết kế này.</p>
                  ) : (
                    <div className="max-h-36 overflow-y-auto space-y-1">
                      {liveViewers.map((v) => {
                        const chibi = getChibiById(v.avatarId);
                        return (
                          <div key={v.userId} className="flex items-center gap-2 px-1.5 py-1 bg-slate-500/10">
                            <img src={chibi.image} alt={v.name} className="h-5 w-5 object-contain shrink-0" />
                            <span className="text-xs font-medium truncate">
                              {v.name}
                              {v.username ? <span className="text-[10px] text-slate-400"> @{v.username}</span> : null}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Ephemeral Live Chat Bubbles (AGENTS.md Section 3 compliant) */}
          {(liveViewers.length > 0 || liveMessages.length > 0 || Boolean(onSendLiveChat)) &&
            (liveChatHidden ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setLiveChatHidden(false)}
                className={`absolute left-3 bottom-3 z-20 h-8 px-2.5 border shadow-md flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${pillSurface}`}
              >
                <MessageCircle className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>Hiện chat</span>
              </button>
            ) : (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute left-3 bottom-3 z-20 w-[min(280px,calc(100%-24px))] pointer-events-none flex flex-col items-start gap-1.5"
              >
                {showLiveChatBubbles && liveMessages.length > 0 && (
                  <div className="pointer-events-auto w-full max-h-40 overflow-y-auto flex flex-col items-start gap-1.5 pr-1">
                    {liveMessages.slice(-8).map((msg) => {
                      if (msg.isSystem) {
                        return (
                          <div
                            key={msg.id}
                            className="max-w-full border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] text-slate-600 flex items-center gap-1.5"
                          >
                            <Eye className="h-3 w-3 text-[#2563EB] shrink-0" />
                            <span className="truncate font-medium">{msg.text}</span>
                          </div>
                        );
                      }
                      const isSelf = msg.userId === selfId;
                      const customBg = msg.isNotri ? msg.notriStyle?.chatBubbleBgColor ?? null : null;
                      const customDark = customBg ? isHexColorDark(customBg) : false;
                      return (
                        <div
                          key={msg.id}
                          style={
                            customBg
                              ? {
                                  backgroundColor: customBg,
                                  borderColor: customDark ? 'rgba(255,255,255,0.22)' : '#CBD5E1',
                                  color: customDark ? '#FFFFFF' : '#111827',
                                }
                              : undefined
                          }
                          className={`max-w-full border px-2.5 py-1.5 shadow-sm backdrop-blur-sm text-xs ${
                            customBg
                              ? ''
                              : isSelf
                              ? 'bg-[#EFF6FF]/95 border-[#93C5FD] text-[#111827]'
                              : 'bg-white/95 border-slate-200 text-[#111827]'
                          }`}
                        >
                          <div
                            className={`text-[10.5px] font-bold mb-0.5 ${
                              msg.isNotri && msg.notriStyle
                                ? 'anva-gradient-text-flow'
                                : isSelf
                                ? 'text-[#1D4ED8]'
                                : customDark
                                ? 'text-slate-100'
                                : 'text-[#111827]'
                            }`}
                            style={
                              msg.isNotri && msg.notriStyle
                                ? {
                                    ...buildGradientTextInlineStyle(
                                      msg.notriStyle.nameGradientFrom,
                                      msg.notriStyle.nameGradientTo
                                    ),
                                    fontFamily: getNotriNameFontFamily(msg.notriStyle.nameFontFamily),
                                  }
                                : undefined
                            }
                          >
                            {msg.userName}
                            {isSelf ? ' · Designer' : ''}
                          </div>
                          <p className="leading-snug break-words">{msg.text}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
                {onSendLiveChat && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const cleaned = liveChatDraft.trim();
                      if (!cleaned || spamCooldownSeconds > 0) return;
                      onSendLiveChat(cleaned);
                      setLiveChatDraft('');
                      setShowLiveChatBubbles(true);
                    }}
                    className={`pointer-events-auto w-full flex items-center gap-1 border shadow-md px-1.5 py-1 ${pillSurface}`}
                  >
                    <button
                      type="button"
                      onClick={() => setShowLiveChatBubbles((v) => !v)}
                      className="h-7 px-1 flex items-center gap-0.5 cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#2563EB]" />
                      {showLiveChatBubbles ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLiveChatHidden(true)}
                      title="Ẩn chat live"
                      className="h-7 w-7 flex items-center justify-center text-slate-500 cursor-pointer"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="text"
                      value={liveChatDraft}
                      onChange={(e) => setLiveChatDraft(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      maxLength={240}
                      placeholder="Trả lời người xem live..."
                      className="flex-1 min-w-0 bg-transparent text-xs outline-none px-1"
                    />
                    <button
                      type="submit"
                      disabled={!liveChatDraft.trim() || spamCooldownSeconds > 0}
                      className="h-7 w-7 bg-[#2563EB] text-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}
              </div>
            ))}

          {toast && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 bg-white/95 border border-slate-300 shadow-lg text-xs font-semibold text-[#111827]">
              {toast}
            </div>
          )}
        </main>
      </div>

      {/* ============================================================
          BOTTOM PAGE / SLIDE BAR & ZOOM CONTROLS
         ============================================================ */}
      <footer className={`h-11 shrink-0 px-3 border-t flex items-center justify-between gap-2 z-20 ${surface}`}>
        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {doc.pages.map((p, idx) => (
            <div key={p.id} className="flex items-center">
              <button
                type="button"
                onClick={() => {
                  setCurrentPageIdx(idx);
                  setSelectedIds([]);
                  setEditingTextId(null);
                }}
                className={`h-7 px-2.5 border text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  idx === currentPageIdx
                    ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                    : 'border-slate-200 hover:bg-slate-100'
                }`}
              >
                {p.name}
              </button>
            </div>
          ))}
          <button
            type="button"
            data-testid="anva-design-add-page-btn"
            onClick={() => {
              const nextPg: DesignPage = {
                id: createDesignId('pg'),
                name: `Trang ${doc.pages.length + 1}`,
                background: { kind: 'solid', color: '#FFFFFF' },
                elements: [],
              };
              commitDoc((prev) => ({ ...prev, pages: [...prev.pages, nextPg] }), true);
              setCurrentPageIdx(doc.pages.length);
              setSelectedIds([]);
            }}
            className="h-7 px-2 border border-dashed border-slate-400 text-[11px] font-semibold flex items-center gap-1 hover:border-[#2563EB] hover:text-[#2563EB] cursor-pointer"
          >
            <Plus className="h-3 w-3" /> Thêm trang
          </button>
          {doc.pages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                commitDoc(
                  (prev) => ({
                    ...prev,
                    pages: prev.pages.filter((_, i) => i !== currentPageIdx),
                  }),
                  true
                );
                setCurrentPageIdx((i) => Math.max(0, i - 1));
                setSelectedIds([]);
              }}
              title="Xóa trang hiện tại"
              className="h-7 w-7 border border-rose-200 text-rose-500 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px]">
          <input
            type="range"
            min={25}
            max={180}
            value={Math.round(zoom * 100)}
            onChange={(e) => setZoom(Number(e.target.value) / 100)}
            className="w-20 accent-[#2563EB]"
          />
          <span className="font-mono-tech font-semibold tabular-nums w-10 text-right">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => fitCanvasToViewport()}
            title="Căn vừa màn hình"
            className="h-7 w-7 border border-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </footer>

      {/* ============================================================
          FULLSCREEN SLIDE PRESENTER OVERLAY
         ============================================================ */}
      {presenting && (
        <div
          data-testid="anva-design-presenter"
          className="fixed inset-0 z-[9600] bg-slate-950 flex items-center justify-center p-6"
        >
          <canvas
            ref={presenterCanvasRef}
            className="max-w-full max-h-full shadow-2xl"
          />
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-white/95 border border-slate-200 px-3 py-1.5 flex items-center gap-3 shadow-xl">
            <button
              type="button"
              disabled={currentPageIdx === 0}
              onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
              className="h-7 w-7 border border-slate-200 flex items-center justify-center disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono-tech text-xs font-bold text-[#111827] tabular-nums">
              {currentPageIdx + 1} / {doc.pages.length}
            </span>
            <button
              type="button"
              disabled={currentPageIdx >= doc.pages.length - 1}
              onClick={() => setCurrentPageIdx((i) => Math.min(doc.pages.length - 1, i + 1))}
              className="h-7 w-7 border border-slate-200 flex items-center justify-center disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPresenting(false)}
              className="h-7 px-2.5 bg-[#111827] text-white text-xs font-semibold cursor-pointer"
            >
              Thoát (ESC)
            </button>
          </div>
        </div>
      )}
      {/* Canva-Style Multi-Format Export Modal (PNG / JPG / WebP / ZIP / PDF / PPTX / JSON) */}
      <DesignExportModal
        open={showExportModal}
        doc={doc}
        currentPageIdx={currentPageIdx}
        imageCache={imageCacheRef.current}
        darkTheme={darkTheme}
        onClose={() => setShowExportModal(false)}
        onExportComplete={notify}
        onInsertToBoard={handleInsertToBoard}
        onOpenProjectJson={() => jsonInputRef.current?.click()}
      />
    </div>
  );
};
