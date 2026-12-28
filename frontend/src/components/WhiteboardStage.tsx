import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import { resolveBoardTextFont } from '../data/boardFonts';
import { CHIBI_ROSTER, getAllCharacterSpriteUrls, getChibiById } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import {
  AuthorDrawingZone,
  BarrierZoneItem,
  BoardImageItem,
  CameraState,
  CharacterLayerMode,
  ChatMessage,
  ChibiUser,
  ConnectorKind,
  GeometricShapeKind,
  ObjectLayerBand,
  ReactionBurst,
  ShapeItem,
  ShapeStrokeStyle,
  StrokeItem,
  StrokePoint,
  TextFontId,
  TextItem,
  ToolMode,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WorldObstacle,
} from '../types/board';
import {
  canUserDeleteElement,
  canUserManageImageLayer,
  canUserMoveStroke,
} from '../utils/boardPermissions';
import {
  clampRectToWorld,
  computeAuthorDrawingZones,
  computeBarrierProtectedZones,
  findBlockingAuthorZone,
  resolveCharacterLayerOffset,
  resolveObjectZIndex,
} from '../utils/boardSyncLogic';
import { buildWorldTransformString, clamp, MAX_ZOOM, MIN_ZOOM, screenToWorld } from '../utils/cameraMath';
import {
  extractPrimaryHex,
  gradientAngleToSvgCoords,
  isGradientColor,
  parseLinearGradient,
} from '../utils/colorStyles';
import { getCachedTransparentSpriteUrl, getTransparentSpriteUrl } from '../utils/spriteCutout';
import {
  buildHighlighterSvgPath,
  buildRibbonSvgPath,
  computeEffectivePressure,
  hitTestStroke,
  smoothStrokePoint,
  StylusConfig,
} from '../utils/stylusEngine';
import {
  computeBoundaryGlitchIntensity,
  findNearestWalkablePoint,
  INFO_CENTER_OBSTACLES,
  isCoordinateWalkable,
} from '../utils/worldCollision';
import type { WorldSpatialStore } from '../utils/worldSpatialStore';
import { BoardSignageStructures } from './BoardSignageStructures';
import type { ShapeToolDefaults, TextToolDefaults } from './CanvaObjectToolbar';
import { ChibiAnimeActor } from './ChibiAnimeActor';

export type SelectedObjectRef = { kind: 'text' | 'image' | 'shape' | 'barrier'; id: string } | null;

type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se' | 'e' | 'w';

interface WhiteboardStageProps {
  tool: ToolMode;
  activeShapeKind: GeometricShapeKind;
  activeConnectorKind: ConnectorKind;
  activeTextFont: TextFontId;
  textDefaults: TextToolDefaults;
  shapeDefaults: ShapeToolDefaults;
  activeLayerBand: ObjectLayerBand;
  characterLayerMode: CharacterLayerMode;
  isTopBarVisible?: boolean;
  obstacles?: readonly WorldObstacle[];
  color: string;
  penOpacity: number;
  strokeWidth: number;
  stylusConfig: StylusConfig;
  camera: CameraState;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers: BarrierZoneItem[];
  users: ChibiUser[];
  selfId: string;
  selfName: string;
  spatialStore: WorldSpatialStore;
  isTeacherSelf: boolean;
  targetedUserId: string | null;
  selectedActorId: string | null;
  selectedObjectRef: SelectedObjectRef;
  onSelectObjectRef: (ref: SelectedObjectRef) => void;
  teleportingIds: ReadonlySet<string>;
  castingSummonIds: ReadonlySet<string>;
  activeChatBubbles: Record<string, ChatMessage>;
  reactions: ReactionBurst[];
  walkTarget: { x: number; y: number; id?: number } | null;
  onCameraChange: (next: Partial<CameraState>, immediate?: boolean) => void;
  onCommitStroke: (stroke: StrokeItem) => void;
  onDeleteStroke: (strokeId: string) => void;
  onMoveStroke?: (strokeId: string, dx: number, dy: number) => void;
  onUpsertText: (item: TextItem) => void;
  onDeleteText: (id: string) => void;
  onUpsertImage: (item: BoardImageItem) => void;
  onDeleteImage: (id: string) => void;
  onUpsertShape: (item: ShapeItem) => void;
  onDeleteShape: (id: string) => void;
  onUpsertBarrier: (item: BarrierZoneItem) => void;
  onDeleteBarrier: (id: string) => void;
  onBeginTransformHistory?: () => void;
  onBlockedZoneNotice?: (ownerName: string) => void;
  onWalkTo: (x: number, y: number) => void;
  onSelectActor: (userId: string | null) => void;
  onToggleTargetUser: (userId: string) => void;
  onCursorMove: (x: number, y: number) => void;
  onStylusTelemetry: (pressure: number, pointerType: string) => void;
  onStageViewportResize: (w: number, h: number) => void;
}

const TEXT_BG_STYLES: Record<TextItem['background'], string> = {
  none: 'bg-transparent',
  white: 'bg-white/95',
  yellow: 'bg-[#FEF08A]/95',
  blue: 'bg-[#EFF6FF]/95',
  dark: 'bg-[#111827]/95',
  custom: '',
};

function strokeStyleToDashArray(style: ShapeStrokeStyle | undefined, strokeWidth: number): string | undefined {
  if (!style || style === 'solid') return undefined;
  const w = Math.max(1.5, strokeWidth);
  if (style === 'dashed') return `${Math.round(w * 3.2)} ${Math.round(w * 2.2)}`;
  if (style === 'dotted') return `${Math.round(w * 0.9)} ${Math.round(w * 2.1)}`;
  return undefined;
}

/**
 * Cohesive ANVA Info Center-inspired technical frame for board objects.
 */
const TechnicalObjectFrame: React.FC<{
  tag: 'IMG' | 'TEXT' | 'SHAPE';
  isSelected: boolean;
}> = React.memo(({ tag, isSelected }) => {
  const isOneShot = tag === 'SHAPE' || tag === 'TEXT';
  return (
    <div
      aria-hidden="true"
      data-object-tag={tag}
      data-oneshot-frame={isOneShot ? 'true' : 'false'}
      className={`pointer-events-none absolute -inset-[1px] border transition-colors ${
        isOneShot
          ? 'border-[#2563EB]/45 animate-object-frame-once'
          : isSelected
          ? 'border-[#2563EB]/85'
          : 'border-[#2563EB]/30'
      }`}
    >
      <span className="absolute -top-[1px] -left-[1px] h-3 w-3 border-t-2 border-l-2 border-[#2563EB]" />
      <span className="absolute -top-[1px] -right-[1px] h-3 w-3 border-t-2 border-r-2 border-[#2563EB]" />
      <span className="absolute -bottom-[1px] -left-[1px] h-3 w-3 border-b-2 border-l-2 border-[#2563EB]" />
      <span className="absolute -bottom-[1px] -right-[1px] h-3 w-3 border-b-2 border-r-2 border-[#2563EB]" />
      <span className="absolute -top-[6px] left-3 px-1.5 bg-[#FAFBFC] font-mono-tech text-[8px] font-semibold tracking-[0.26em] text-[#2563EB]/85 uppercase leading-none">
        {tag}
      </span>
    </div>
  );
});
TechnicalObjectFrame.displayName = 'TechnicalObjectFrame';

/**
 * Renders 4 diagonal corner resize handles (NW, NE, SW, SE) for Canva/PowerPoint-style diagonal scaling.
 */
const DiagonalResizeHandles: React.FC<{
  onStartHandle: (e: React.PointerEvent, handle: ResizeHandle) => void;
  showSideHandles?: boolean;
  accentColor?: string;
}> = ({ onStartHandle, showSideHandles = false, accentColor = '#2563EB' }) => (
  <>
    <div
      data-resize-handle="nw"
      onPointerDown={(e) => onStartHandle(e, 'nw')}
      style={{ backgroundColor: accentColor }}
      className="absolute -top-1.5 -left-1.5 h-3.5 w-3.5 border-2 border-white shadow-sm cursor-nwse-resize z-20"
    />
    <div
      data-resize-handle="ne"
      onPointerDown={(e) => onStartHandle(e, 'ne')}
      style={{ backgroundColor: accentColor }}
      className="absolute -top-1.5 -right-1.5 h-3.5 w-3.5 border-2 border-white shadow-sm cursor-nesw-resize z-20"
    />
    <div
      data-resize-handle="sw"
      onPointerDown={(e) => onStartHandle(e, 'sw')}
      style={{ backgroundColor: accentColor }}
      className="absolute -bottom-1.5 -left-1.5 h-3.5 w-3.5 border-2 border-white shadow-sm cursor-nesw-resize z-20"
    />
    <div
      data-resize-handle="se"
      onPointerDown={(e) => onStartHandle(e, 'se')}
      style={{ backgroundColor: accentColor }}
      className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 border-2 border-white shadow-sm cursor-nwse-resize z-20"
    />
    {showSideHandles && (
      <>
        <div
          data-resize-handle="w"
          onPointerDown={(e) => onStartHandle(e, 'w')}
          style={{ backgroundColor: accentColor }}
          className="absolute top-1/2 -left-1.5 -translate-y-1/2 h-5 w-2 border border-white cursor-ew-resize z-20"
        />
        <div
          data-resize-handle="e"
          onPointerDown={(e) => onStartHandle(e, 'e')}
          style={{ backgroundColor: accentColor }}
          className="absolute top-1/2 -right-1.5 -translate-y-1/2 h-5 w-2 border border-white cursor-ew-resize z-20"
        />
      </>
    )}
  </>
);

/**
 * Memoized Resolution-Independent Vector SVG Stroke Layer with Gradient Ink support.
 */
const CommittedVectorStrokes: React.FC<{ strokes: StrokeItem[] }> = React.memo(({ strokes }) => (
  <>
    <defs>
      {strokes
        .filter((s) => isGradientColor(s.color))
        .map((s) => {
          const parsed = parseLinearGradient(s.color);
          const coords = gradientAngleToSvgCoords(parsed.angle);
          return (
            <linearGradient
              key={`sg_${s.id}`}
              id={`stroke-grad-${s.id}`}
              x1={coords.x1}
              y1={coords.y1}
              x2={coords.x2}
              y2={coords.y2}
            >
              <stop offset="0%" stopColor={parsed.color1} />
              <stop offset="100%" stopColor={parsed.color2} />
            </linearGradient>
          );
        })}
    </defs>
    {strokes.map((s) => {
      if (s.points.length === 0) return null;
      const paint = isGradientColor(s.color) ? `url(#stroke-grad-${s.id})` : s.color;
      if (s.tool === 'highlighter') {
        const d = buildHighlighterSvgPath(s.points);
        if (!d) return null;
        return (
          <path
            key={s.id}
            d={d}
            fill="none"
            stroke={paint}
            strokeWidth={s.baseWidth * 2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={s.opacity}
          />
        );
      }
      const d = buildRibbonSvgPath(s.points, s.baseWidth);
      if (!d) return null;
      return <path key={s.id} d={d} fill={paint} fillOpacity={s.opacity} />;
    })}
  </>
));
CommittedVectorStrokes.displayName = 'CommittedVectorStrokes';

export const WhiteboardStage: React.FC<WhiteboardStageProps> = React.memo(({
  tool,
  activeShapeKind,
  activeConnectorKind,
  activeTextFont,
  textDefaults,
  shapeDefaults,
  activeLayerBand,
  characterLayerMode,
  isTopBarVisible = false,
  obstacles = INFO_CENTER_OBSTACLES,
  color,
  penOpacity,
  strokeWidth,
  stylusConfig,
  camera,
  strokes,
  texts,
  images,
  shapes,
  barriers,
  users,
  selfId,
  selfName,
  spatialStore,
  isTeacherSelf,
  targetedUserId,
  selectedActorId,
  selectedObjectRef,
  onSelectObjectRef,
  teleportingIds,
  castingSummonIds,
  activeChatBubbles,
  reactions,
  walkTarget,
  onCameraChange,
  onCommitStroke,
  onDeleteStroke,
  onMoveStroke,
  onUpsertText,
  onDeleteText,
  onUpsertImage,
  onDeleteImage,
  onUpsertShape,
  onDeleteShape,
  onUpsertBarrier,
  onDeleteBarrier,
  onBeginTransformHistory,
  onBlockedZoneNotice,
  onWalkTo,
  onSelectActor,
  onToggleTargetUser,
  onCursorMove,
  onStylusTelemetry,
  onStageViewportResize,
}) => {
  const { t } = useLanguage();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const worldContainerRef = useRef<HTMLDivElement | null>(null);
  const activeStrokePathRef = useRef<SVGPathElement | null>(null);
  const textEditorRef = useRef<HTMLTextAreaElement | null>(null);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });
  const selectedId = selectedObjectRef?.id ?? null;

  const characterLayerOffset = resolveCharacterLayerOffset(characterLayerMode);

  // Sync character layer offset into imperative 60fps spatial store
  useEffect(() => {
    spatialStore.setCharacterLayerOffset(characterLayerOffset);
  }, [characterLayerOffset, spatialStore]);

  useEffect(() => {
    spatialStore.registerCameraViewport(
      worldContainerRef.current,
      stageRef.current,
      spatialStore.getLiveCamera() ?? camera,
      viewport.width,
      viewport.height
    );
    return () => {
      spatialStore.registerCameraViewport(null, null);
    };
  }, [spatialStore, viewport.width, viewport.height]);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const editOpenedAtRef = useRef<number>(0);
  const enterTextEdit = useCallback((id: string) => {
    editOpenedAtRef.current = Date.now();
    setEditingTextId(id);
  }, []);
  const [cutoutSprites, setCutoutSprites] = useState<Record<string, string>>({});
  const cutoutLoadedRef = useRef<Set<string>>(new Set());
  const [isSpaceHeld, setIsSpaceHeld] = useState(false);
  const [isPanDragging, setIsPanDragging] = useState(false);
  const [blockedClickMarker, setBlockedClickMarker] = useState<{ x: number; y: number; key: number } | null>(null);

  // Automatic personal drawing zones + Explicit user-drawn Barrier Zones ("Kết giới")
  const authorZones: AuthorDrawingZone[] = useMemo(
    () => computeAuthorDrawingZones(strokes, texts, images, shapes, users),
    [strokes, texts, images, shapes, users]
  );

  const protectedZones: AuthorDrawingZone[] = useMemo(
    () => [...authorZones, ...computeBarrierProtectedZones(barriers, users)],
    [authorZones, barriers, users]
  );

  // Focus text editor automatically on enter edit mode
  useEffect(() => {
    if (!editingTextId) return;
    const focusEditor = () => {
      const el = textEditorRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // ignore
        }
      }
    };
    const raf = window.requestAnimationFrame(focusEditor);
    const timer = window.setTimeout(focusEditor, 30);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [editingTextId]);

  const onlineUserIds = useMemo(() => users.map((u) => u.id), [users]);
  const activeStrokeRef = useRef<StrokeItem | null>(null);
  const strokeDragRef = useRef<{ strokeId: string; lastWorldX: number; lastWorldY: number } | null>(null);
  const isDrawingRef = useRef(false);
  const isErasingRef = useRef(false);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    camX: number;
    camY: number;
  } | null>(null);
  const itemDragRef = useRef<{
    kind: 'text' | 'image' | 'shape' | 'barrier';
    mode: 'move' | 'resize';
    handle?: ResizeHandle;
    id: string;
    startClientX: number;
    startClientY: number;
    startWorldX: number;
    startWorldY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origFontSize?: number;
    hasMoved: boolean;
    historyPushed: boolean;
  } | null>(null);
  const activeShapeDraftRef = useRef<ShapeItem | null>(null);
  const [shapeDraftPreview, setShapeDraftPreview] = useState<ShapeItem | null>(null);
  const activeBarrierDraftRef = useRef<BarrierZoneItem | null>(null);
  const [barrierDraftPreview, setBarrierDraftPreview] = useState<BarrierZoneItem | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setViewport({ width: rect.width || 1440, height: rect.height || 900 });
      onStageViewportResize(rect.width || 1440, rect.height || 900);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onStageViewportResize]);

  const activeAvatarIdsKey = Array.from(new Set(users.map((u) => u.avatarId)))
    .sort()
    .join(',');

  useEffect(() => {
    const needed = new Set<string>();
    CHIBI_ROSTER.forEach((char) => {
      getAllCharacterSpriteUrls(char).forEach((src) => needed.add(src));
    });
    if (activeAvatarIdsKey) {
      activeAvatarIdsKey.split(',').forEach((avatarId) => {
        const char = getChibiById(avatarId);
        getAllCharacterSpriteUrls(char).forEach((src) => needed.add(src));
      });
    }

    const immediateHits: Record<string, string> = {};
    needed.forEach((src) => {
      const cached = getCachedTransparentSpriteUrl(src);
      if (cached) {
        immediateHits[src] = cached;
        cutoutLoadedRef.current.add(src);
        return;
      }
      if (!cutoutLoadedRef.current.has(src)) {
        cutoutLoadedRef.current.add(src);
        getTransparentSpriteUrl(src).then((cutout) => {
          if (cutout !== src) {
            setCutoutSprites((prev) => (prev[src] === cutout ? prev : { ...prev, [src]: cutout }));
          } else {
            cutoutLoadedRef.current.delete(src);
          }
        });
      }
    });

    if (Object.keys(immediateHits).length > 0) {
      setCutoutSprites((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const [k, v] of Object.entries(immediateHits)) {
          if (next[k] !== v) {
            next[k] = v;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [activeAvatarIdsKey]);

  // Keyboard shortcuts (Space pan + Delete selected item)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsSpaceHeld(true);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !editingTextId) {
        const matchedText = texts.find((t) => t.id === selectedId);
        if (matchedText) {
          if (canUserDeleteElement(matchedText.authorId, selfId)) {
            onDeleteText(selectedId);
            onSelectObjectRef(null);
          }
          return;
        }
        const matchedImg = images.find((im) => im.id === selectedId);
        if (matchedImg) {
          if (canUserDeleteElement(matchedImg.authorId, selfId)) {
            onDeleteImage(selectedId);
            onSelectObjectRef(null);
          }
          return;
        }
        const matchedShape = shapes.find((sh) => sh.id === selectedId);
        if (matchedShape) {
          if (canUserDeleteElement(matchedShape.authorId, selfId)) {
            onDeleteShape(selectedId);
            onSelectObjectRef(null);
          }
          return;
        }
        const matchedBarrier = barriers.find((b) => b.id === selectedId);
        if (matchedBarrier) {
          if (canUserDeleteElement(matchedBarrier.authorId, selfId)) {
            onDeleteBarrier(selectedId);
            onSelectObjectRef(null);
          }
          return;
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setIsSpaceHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    barriers,
    editingTextId,
    images,
    onDeleteBarrier,
    onDeleteImage,
    onDeleteShape,
    onDeleteText,
    onSelectObjectRef,
    selectedId,
    selfId,
    shapes,
    texts,
  ]);

  const updateActiveStrokeSvg = useCallback((stroke: StrokeItem | null) => {
    const pathEl = activeStrokePathRef.current;
    if (!pathEl) return;
    if (!stroke || stroke.points.length === 0) {
      pathEl.setAttribute('d', '');
      return;
    }

    const paint = isGradientColor(stroke.color) ? 'url(#active-stroke-grad)' : stroke.color;

    if (stroke.tool === 'highlighter') {
      pathEl.setAttribute('d', buildHighlighterSvgPath(stroke.points));
      pathEl.setAttribute('fill', 'none');
      pathEl.setAttribute('stroke', paint);
      pathEl.setAttribute('stroke-width', String(stroke.baseWidth * 2.6));
      pathEl.setAttribute('stroke-linecap', 'round');
      pathEl.setAttribute('stroke-linejoin', 'round');
      pathEl.setAttribute('stroke-opacity', String(stroke.opacity));
      pathEl.removeAttribute('fill-opacity');
    } else {
      pathEl.setAttribute('d', buildRibbonSvgPath(stroke.points, stroke.baseWidth));
      pathEl.setAttribute('fill', paint);
      pathEl.setAttribute('fill-opacity', String(stroke.opacity));
      pathEl.setAttribute('stroke', 'none');
    }
  }, []);

  useEffect(() => {
    updateActiveStrokeSvg(activeStrokeRef.current);
  }, [strokes, updateActiveStrokeSvg]);

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const liveCam = spatialStore.getLiveCamera() ?? camera;
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return { x: liveCam.x, y: liveCam.y };
      return screenToWorld(
        clientX - rect.left,
        clientY - rect.top,
        rect.width,
        rect.height,
        liveCam
      );
    },
    [camera, spatialStore]
  );

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const liveCam = spatialStore.getLiveCamera() ?? camera;
    const factor = e.deltaY < 0 ? 1.09 : 0.92;
    const nextZoom = clamp(liveCam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    onCameraChange({ zoom: nextZoom }, true);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement;
    const isTextInput = targetEl.tagName === 'INPUT' || targetEl.tagName === 'TEXTAREA';

    if (e.button === 2 && targetEl.closest('[data-board-object-owned="true"]')) {
      e.preventDefault();
      return;
    }

    if (e.button === 2 && !isTextInput) {
      e.preventDefault();
      const liveCam = spatialStore.getLiveCamera() ?? camera;
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsPanDragging(true);
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        camX: liveCam.x,
        camY: liveCam.y,
      };
      return;
    }

    if (targetEl.closest('[data-board-interactive="true"]')) {
      return;
    }

    const wasEditingText = editingTextId !== null;
    onSelectObjectRef(null);
    setEditingTextId(null);
    onSelectActor(null);

    if (tool === 'text' && wasEditingText) {
      return;
    }

    if (e.button === 1 || isSpaceHeld || tool === 'hand') {
      const liveCam = spatialStore.getLiveCamera() ?? camera;
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsPanDragging(true);
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        camX: liveCam.x,
        camY: liveCam.y,
      };
      return;
    }

    const pt = toWorld(e.clientX, e.clientY);

    if (tool === 'walk') {
      const walkable = isCoordinateWalkable(pt.x, pt.y, obstacles);
      if (!walkable) {
        const key = Date.now();
        setBlockedClickMarker({ x: Math.round(pt.x), y: Math.round(pt.y), key });
        window.setTimeout(() => {
          setBlockedClickMarker((curr) => (curr && curr.key === key ? null : curr));
        }, 720);
      }
      const safeDest = findNearestWalkablePoint(pt.x, pt.y, obstacles);
      onWalkTo(safeDest.x, safeDest.y);
      return;
    }

    if (tool === 'text') {
      e.preventDefault();
      const blocked = findBlockingAuthorZone(pt.x - 10, pt.y - 14, 280, 64, selfId, protectedZones);
      if (blocked) {
        onBlockedZoneNotice?.(blocked.authorName);
        return;
      }
      const clamped = clampRectToWorld(pt.x - 10, pt.y - 14, 280, 64, WORLD_WIDTH, WORLD_HEIGHT);
      const id = `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newText: TextItem = {
        id,
        authorId: selfId,
        authorName: selfName,
        x: clamped.x,
        y: clamped.y,
        width: clamped.width,
        text: '',
        fontSize: textDefaults.fontSize,
        fontFamily: activeTextFont,
        fontWeight: textDefaults.fontWeight,
        fontStyle: textDefaults.fontStyle,
        align: textDefaults.align,
        color: color === '#EAB308' ? '#111827' : color,
        background: 'none',
        opacity: 1,
        zIndex: 18,
        layerBand: activeLayerBand,
      };
      onUpsertText(newText);
      onSelectObjectRef({ kind: 'text', id });
      enterTextEdit(id);
      return;
    }

    if (tool === 'barrier') {
      const blocked = findBlockingAuthorZone(pt.x, pt.y, 4, 4, selfId, protectedZones);
      if (blocked) {
        onBlockedZoneNotice?.(blocked.authorName);
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      const draft: BarrierZoneItem = {
        id: `bar_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        authorId: selfId,
        authorName: selfName,
        x: clamp(pt.x, 0, WORLD_WIDTH),
        y: clamp(pt.y, 0, WORLD_HEIGHT),
        width: 2,
        height: 2,
        color: isGradientColor(color) ? extractPrimaryHex(color, '#2563EB') : color === '#111827' ? '#2563EB' : color,
        opacity: 1,
        zIndex: 6,
      };
      activeBarrierDraftRef.current = draft;
      setBarrierDraftPreview(draft);
      return;
    }

    if (tool === 'rect' || tool === 'arrow') {
      const blocked = findBlockingAuthorZone(pt.x, pt.y, 4, 4, selfId, protectedZones);
      if (blocked) {
        onBlockedZoneNotice?.(blocked.authorName);
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      const draft: ShapeItem = {
        id: `shp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        authorId: selfId,
        authorName: selfName,
        kind: tool === 'rect' ? activeShapeKind : activeConnectorKind,
        x: clamp(pt.x, 0, WORLD_WIDTH),
        y: clamp(pt.y, 0, WORLD_HEIGHT),
        width: 2,
        height: 2,
        color,
        fillMode: tool === 'rect' ? shapeDefaults.fillMode : 'none',
        fillColor: tool === 'rect' ? shapeDefaults.fillColor : undefined,
        strokeWidth: tool === 'rect' ? shapeDefaults.strokeWidth : Math.max(2, shapeDefaults.strokeWidth || 3),
        strokeStyle: shapeDefaults.strokeStyle,
        opacity: penOpacity,
        zIndex: 14,
        layerBand: activeLayerBand,
      };
      activeShapeDraftRef.current = draft;
      setShapeDraftPreview(draft);
      return;
    }

    if (tool === 'select' && onMoveStroke) {
      const hitStroke = [...strokes]
        .reverse()
        .find(
          (s) =>
            canUserMoveStroke(s.authorId, selfId, onlineUserIds) &&
            hitTestStroke(s.points, pt.x, pt.y, 18)
        );
      if (hitStroke) {
        e.currentTarget.setPointerCapture(e.pointerId);
        onBeginTransformHistory?.();
        strokeDragRef.current = {
          strokeId: hitStroke.id,
          lastWorldX: pt.x,
          lastWorldY: pt.y,
        };
        return;
      }
    }

    if (tool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isErasingRef.current = true;
      const hit = strokes.find(
        (s) => canUserDeleteElement(s.authorId, selfId) && hitTestStroke(s.points, pt.x, pt.y, 18)
      );
      if (hit) onDeleteStroke(hit.id);
      return;
    }

    if (tool === 'pen' || tool === 'highlighter') {
      const blocked = findBlockingAuthorZone(pt.x - 4, pt.y - 4, 8, 8, selfId, protectedZones);
      if (blocked) {
        onBlockedZoneNotice?.(blocked.authorName);
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      const clampedX = clamp(pt.x, 0, WORLD_WIDTH);
      const clampedY = clamp(pt.y, 0, WORLD_HEIGHT);
      const pressure = computeEffectivePressure(
        e.pressure,
        e.pointerType,
        null,
        clampedX,
        clampedY,
        e.timeStamp,
        stylusConfig
      );
      onStylusTelemetry(pressure, e.pointerType);

      const firstPoint: StrokePoint = {
        x: clampedX,
        y: clampedY,
        pressure,
        tiltX: e.tiltX,
        tiltY: e.tiltY,
        timestamp: e.timeStamp,
      };
      const stroke: StrokeItem = {
        id: `str_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        authorId: selfId,
        authorName: selfName,
        tool,
        color,
        baseWidth: strokeWidth,
        opacity: tool === 'highlighter' ? Math.min(0.45, penOpacity * 0.45) : penOpacity,
        layerBand: activeLayerBand,
        points: [firstPoint],
        isPenInput: e.pointerType === 'pen',
      };
      activeStrokeRef.current = stroke;
      updateActiveStrokeSvg(stroke);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toWorld(e.clientX, e.clientY);
    onCursorMove(pt.x, pt.y);

    if (panDragRef.current) {
      const liveCam = spatialStore.getLiveCamera() ?? camera;
      const drag = panDragRef.current;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      onCameraChange(
        {
          x: drag.camX - dx / liveCam.zoom,
          y: drag.camY - dy / liveCam.zoom,
        },
        true
      );
      return;
    }

    if (itemDragRef.current) {
      const drag = itemDragRef.current;
      if (!drag.hasMoved) {
        const screenDist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
        if (screenDist < 4) return;
        drag.hasMoved = true;
        if (!drag.historyPushed) {
          drag.historyPushed = true;
          onBeginTransformHistory?.();
        }
      }

      const dwx = pt.x - drag.startWorldX;
      const dwy = pt.y - drag.startWorldY;
      const handle = drag.handle ?? 'se';

      // Helper computing diagonal 4-corner free resize bounds anchored on the opposite corner
      const computeCornerRect = (minW: number, minH: number) => {
        let nextX = drag.origX;
        let nextY = drag.origY;
        let nextW = drag.origW;
        let nextH = drag.origH;

        if (handle === 'se') {
          nextW = Math.max(minW, drag.origW + dwx);
          nextH = Math.max(minH, drag.origH + dwy);
        } else if (handle === 'sw') {
          nextW = Math.max(minW, drag.origW - dwx);
          nextX = drag.origX + (drag.origW - nextW);
          nextH = Math.max(minH, drag.origH + dwy);
        } else if (handle === 'ne') {
          nextW = Math.max(minW, drag.origW + dwx);
          nextH = Math.max(minH, drag.origH - dwy);
          nextY = drag.origY + (drag.origH - nextH);
        } else if (handle === 'nw') {
          nextW = Math.max(minW, drag.origW - dwx);
          nextX = drag.origX + (drag.origW - nextW);
          nextH = Math.max(minH, drag.origH - dwy);
          nextY = drag.origY + (drag.origH - nextH);
        } else if (handle === 'e') {
          nextW = Math.max(minW, drag.origW + dwx);
        } else if (handle === 'w') {
          nextW = Math.max(minW, drag.origW - dwx);
          nextX = drag.origX + (drag.origW - nextW);
        }

        return clampRectToWorld(nextX, nextY, nextW, nextH, WORLD_WIDTH, WORLD_HEIGHT, Math.min(minW, minH));
      };

      if (drag.kind === 'text') {
        const found = texts.find((t) => t.id === drag.id);
        if (found && canUserDeleteElement(found.authorId, selfId)) {
          if (drag.mode === 'move') {
            const clamped = clampRectToWorld(
              drag.origX + dwx,
              drag.origY + dwy,
              found.width,
              Math.max(48, found.fontSize * 2),
              WORLD_WIDTH,
              WORLD_HEIGHT
            );
            onUpsertText({ ...found, x: clamped.x, y: clamped.y });
          } else if (handle === 'e' || handle === 'w') {
            const rect = computeCornerRect(120, 48);
            onUpsertText({ ...found, x: rect.x, width: rect.width });
          } else {
            // Diagonal corner scaling (Canva style): scales BOTH box width and fontSize proportionally!
            const signX = handle === 'ne' || handle === 'se' ? 1 : -1;
            const signY = handle === 'sw' || handle === 'se' ? 1 : -1;
            const scaleX = (drag.origW + signX * dwx) / Math.max(80, drag.origW);
            const scaleY = (drag.origH + signY * dwy) / Math.max(48, drag.origH);
            const rawScale = (scaleX + scaleY) / 2;
            const scale = clamp(rawScale, 0.4, 4.0);

            const baseFont = drag.origFontSize ?? found.fontSize;
            const nextFontSize = clamp(Math.round(baseFont * scale), 12, 96);
            const nextW = Math.max(120, Math.round(drag.origW * scale));
            const nextH = Math.max(48, Math.round(drag.origH * scale));
            const nextX = handle === 'nw' || handle === 'sw' ? drag.origX + (drag.origW - nextW) : drag.origX;
            const nextY = handle === 'nw' || handle === 'ne' ? drag.origY + (drag.origH - nextH) : drag.origY;

            const clamped = clampRectToWorld(nextX, nextY, nextW, nextH, WORLD_WIDTH, WORLD_HEIGHT, 48);
            onUpsertText({
              ...found,
              x: clamped.x,
              y: clamped.y,
              width: clamped.width,
              fontSize: nextFontSize,
            });
          }
        }
      } else if (drag.kind === 'image') {
        const found = images.find((im) => im.id === drag.id);
        if (found && canUserManageImageLayer(found.authorId, selfId, onlineUserIds)) {
          if (drag.mode === 'move') {
            const clamped = clampRectToWorld(
              drag.origX + dwx,
              drag.origY + dwy,
              found.width,
              found.height,
              WORLD_WIDTH,
              WORLD_HEIGHT,
              100
            );
            onUpsertImage({ ...found, ...clamped });
          } else {
            const aspect = drag.origH / Math.max(1, drag.origW);
            const signX = handle === 'ne' || handle === 'se' ? 1 : -1;
            const nextW = Math.max(100, Math.round(drag.origW + signX * dwx));
            const nextH = Math.max(80, Math.round(nextW * aspect));
            const nextX = handle === 'nw' || handle === 'sw' ? drag.origX + (drag.origW - nextW) : drag.origX;
            const nextY = handle === 'nw' || handle === 'ne' ? drag.origY + (drag.origH - nextH) : drag.origY;
            const clamped = clampRectToWorld(nextX, nextY, nextW, nextH, WORLD_WIDTH, WORLD_HEIGHT, 80);
            onUpsertImage({ ...found, ...clamped });
          }
        }
      } else if (drag.kind === 'shape') {
        const found = shapes.find((sh) => sh.id === drag.id);
        if (found && canUserDeleteElement(found.authorId, selfId)) {
          if (drag.mode === 'move') {
            const clamped = clampRectToWorld(
              drag.origX + dwx,
              drag.origY + dwy,
              Math.abs(found.width),
              Math.abs(found.height),
              WORLD_WIDTH,
              WORLD_HEIGHT,
              40
            );
            onUpsertShape({ ...found, ...clamped });
          } else {
            const clamped = computeCornerRect(44, 44);
            onUpsertShape({ ...found, ...clamped });
          }
        }
      } else if (drag.kind === 'barrier') {
        const found = barriers.find((b) => b.id === drag.id);
        if (found && canUserDeleteElement(found.authorId, selfId)) {
          if (drag.mode === 'move') {
            const clamped = clampRectToWorld(
              drag.origX + dwx,
              drag.origY + dwy,
              found.width,
              found.height,
              WORLD_WIDTH,
              WORLD_HEIGHT,
              80
            );
            onUpsertBarrier({ ...found, ...clamped });
          } else {
            const clamped = computeCornerRect(80, 64);
            onUpsertBarrier({ ...found, ...clamped });
          }
        }
      }
      return;
    }

    if (strokeDragRef.current && onMoveStroke) {
      const dx = pt.x - strokeDragRef.current.lastWorldX;
      const dy = pt.y - strokeDragRef.current.lastWorldY;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        strokeDragRef.current.lastWorldX = pt.x;
        strokeDragRef.current.lastWorldY = pt.y;
        onMoveStroke(strokeDragRef.current.strokeId, dx, dy);
      }
      return;
    }

    if (activeBarrierDraftRef.current) {
      const d = activeBarrierDraftRef.current;
      const cx = clamp(pt.x, 0, WORLD_WIDTH);
      const cy = clamp(pt.y, 0, WORLD_HEIGHT);
      const updated: BarrierZoneItem = {
        ...d,
        width: cx - d.x,
        height: cy - d.y,
      };
      activeBarrierDraftRef.current = updated;
      setBarrierDraftPreview(updated);
      return;
    }

    if (activeShapeDraftRef.current) {
      const d = activeShapeDraftRef.current;
      const cx = clamp(pt.x, 0, WORLD_WIDTH);
      const cy = clamp(pt.y, 0, WORLD_HEIGHT);
      const updated: ShapeItem = {
        ...d,
        width: cx - d.x,
        height: cy - d.y,
      };
      activeShapeDraftRef.current = updated;
      setShapeDraftPreview(updated);
      return;
    }

    if (isErasingRef.current) {
      const hit = strokes.find(
        (s) => canUserDeleteElement(s.authorId, selfId) && hitTestStroke(s.points, pt.x, pt.y, 18)
      );
      if (hit) onDeleteStroke(hit.id);
      return;
    }

    if (isDrawingRef.current && activeStrokeRef.current) {
      const nativeEvent = e.nativeEvent as PointerEvent;
      const coalesced =
        typeof nativeEvent.getCoalescedEvents === 'function'
          ? nativeEvent.getCoalescedEvents()
          : [nativeEvent];
      const events = coalesced.length > 0 ? coalesced : [nativeEvent];

      const stroke = activeStrokeRef.current;
      for (const ev of events) {
        const rawPt = toWorld(ev.clientX, ev.clientY);
        const wpt = {
          x: clamp(rawPt.x, 0, WORLD_WIDTH),
          y: clamp(rawPt.y, 0, WORLD_HEIGHT),
        };
        if (findBlockingAuthorZone(wpt.x - 2, wpt.y - 2, 4, 4, selfId, protectedZones)) {
          continue;
        }
        const prev = stroke.points[stroke.points.length - 1] ?? null;
        if (prev && Math.hypot(wpt.x - prev.x, wpt.y - prev.y) < 1.2) continue;

        const pressure = computeEffectivePressure(
          ev.pressure,
          ev.pointerType,
          prev,
          wpt.x,
          wpt.y,
          ev.timeStamp,
          stylusConfig
        );
        const smoothed = smoothStrokePoint(
          prev,
          wpt.x,
          wpt.y,
          pressure,
          ev.timeStamp,
          stylusConfig.smoothing,
          ev.tiltX,
          ev.tiltY
        );
        stroke.points.push(smoothed);
        onStylusTelemetry(pressure, ev.pointerType);
      }
      updateActiveStrokeSvg(stroke);
    }
  };

  const handleStagePointerUp = () => {
    const finishedDrag = itemDragRef.current;
    panDragRef.current = null;
    setIsPanDragging(false);
    itemDragRef.current = null;
    strokeDragRef.current = null;
    isErasingRef.current = false;

    if (finishedDrag && finishedDrag.kind === 'text' && finishedDrag.mode === 'move' && !finishedDrag.hasMoved) {
      const matched = texts.find((t) => t.id === finishedDrag.id);
      if (matched && canUserDeleteElement(matched.authorId, selfId)) {
        setEditingTextId(matched.id);
      }
    }

    if (activeBarrierDraftRef.current) {
      const d = activeBarrierDraftRef.current;
      activeBarrierDraftRef.current = null;
      setBarrierDraftPreview(null);
      const absW = Math.abs(d.width);
      const absH = Math.abs(d.height);
      if (absW > 20 || absH > 20) {
        const clamped = clampRectToWorld(
          d.width < 0 ? d.x + d.width : d.x,
          d.height < 0 ? d.y + d.height : d.y,
          Math.max(100, absW),
          Math.max(80, absH),
          WORLD_WIDTH,
          WORLD_HEIGHT,
          80
        );
        onUpsertBarrier({
          ...d,
          ...clamped,
        });
        onSelectObjectRef({ kind: 'barrier', id: d.id });
      }
    }

    if (activeShapeDraftRef.current) {
      const d = activeShapeDraftRef.current;
      activeShapeDraftRef.current = null;
      setShapeDraftPreview(null);
      const absW = Math.abs(d.width);
      const absH = Math.abs(d.height);
      if (absW > 14 || absH > 14) {
        if (d.kind === 'arrow' || d.kind === 'line') {
          onUpsertShape(d);
          onSelectObjectRef({ kind: 'shape', id: d.id });
        } else {
          const clamped = clampRectToWorld(
            d.width < 0 ? d.x + d.width : d.x,
            d.height < 0 ? d.y + d.height : d.y,
            Math.max(44, absW),
            Math.max(44, absH),
            WORLD_WIDTH,
            WORLD_HEIGHT,
            44
          );
          onUpsertShape({
            ...d,
            ...clamped,
          });
          onSelectObjectRef({ kind: 'shape', id: d.id });
        }
      }
    }

    if (isDrawingRef.current && activeStrokeRef.current) {
      isDrawingRef.current = false;
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      updateActiveStrokeSvg(null);
      if (finished.points.length >= 1) {
        onCommitStroke(finished);
      }
      onStylusTelemetry(0, finished.isPenInput ? 'pen' : 'mouse');
    }
  };

  const startItemDrag = (
    e: React.PointerEvent,
    kind: 'text' | 'image' | 'shape' | 'barrier',
    mode: 'move' | 'resize',
    id: string,
    authorId: string,
    origX: number,
    origY: number,
    origW: number,
    origH: number,
    handle?: ResizeHandle,
    origFontSize?: number
  ) => {
    e.stopPropagation();
    const canInteract =
      kind === 'image'
        ? canUserManageImageLayer(authorId, selfId, onlineUserIds)
        : canUserDeleteElement(authorId, selfId);
    if (!canInteract) {
      const owner = users.find((u) => u.id === authorId)?.name || 'người khác';
      onBlockedZoneNotice?.(owner);
      return;
    }

    if (e.button === 2) {
      e.preventDefault();
      onSelectObjectRef({ kind, id });
      return;
    }

    const pt = toWorld(e.clientX, e.clientY);
    onSelectObjectRef({ kind, id });
    stageRef.current?.setPointerCapture(e.pointerId);
    itemDragRef.current = {
      kind,
      mode,
      handle,
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWorldX: pt.x,
      startWorldY: pt.y,
      origX,
      origY,
      origW,
      origH,
      origFontSize,
      hasMoved: false,
      historyPushed: false,
    };
  };

  const worldTransform = useMemo(() => {
    const liveCam = spatialStore.getLiveCamera() ?? camera;
    return buildWorldTransformString(liveCam, viewport.width, viewport.height);
  }, [camera, spatialStore, viewport.height, viewport.width]);

  const stageCursorClass = isPanDragging
    ? 'cursor-grabbing'
    : isSpaceHeld || tool === 'hand'
    ? 'cursor-grab active:cursor-grabbing'
    : tool === 'pen' || tool === 'highlighter' || tool === 'barrier' || tool === 'rect' || tool === 'arrow'
    ? 'cursor-crosshair'
    : tool === 'walk'
    ? 'cursor-pointer'
    : tool === 'text'
    ? 'cursor-text'
    : 'cursor-default';

  const allShapes = shapeDraftPreview ? [...shapes, shapeDraftPreview] : shapes;
  const allBarriers = barrierDraftPreview ? [...barriers, barrierDraftPreview] : barriers;
  const liveCameraSnap = spatialStore.getLiveCamera() ?? camera;
  const selfLivePos = spatialStore.getActorPosition(selfId);
  const cameraGlitch = computeBoundaryGlitchIntensity(
    liveCameraSnap.x,
    liveCameraSnap.y,
    WORLD_WIDTH,
    WORLD_HEIGHT
  );
  const selfGlitch = selfLivePos
    ? computeBoundaryGlitchIntensity(selfLivePos.x, selfLivePos.y, WORLD_WIDTH, WORLD_HEIGHT)
    : 0;
  const boundaryGlitchIntensity = Math.max(cameraGlitch, selfGlitch);

  const activeStrokeGrad = isGradientColor(color) ? parseLinearGradient(color) : null;
  const activeStrokeGradCoords = activeStrokeGrad
    ? gradientAngleToSvgCoords(activeStrokeGrad.angle)
    : null;

  return (
    <div
      ref={stageRef}
      data-testid="whiteboard-stage"
      data-camera-preset={liveCameraSnap.preset}
      data-camera-x={Math.round(liveCameraSnap.x)}
      data-camera-y={Math.round(liveCameraSnap.y)}
      data-stroke-count={strokes.length}
      data-text-count={texts.length}
      data-barrier-count={barriers.length}
      data-character-layer={characterLayerMode}
      data-boundary-glitch={boundaryGlitchIntensity.toFixed(2)}
      onWheel={handleWheel}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      className={`relative w-full h-full overflow-hidden glitch-fog-surface select-none touch-none ${stageCursorClass}`}
    >
      <div
        ref={worldContainerRef}
        className="absolute top-0 left-0 origin-top-left"
        style={{
          width: WORLD_WIDTH,
          height: WORLD_HEIGHT,
          transform: worldTransform,
        }}
      >
        {/* Crisp Endfield Matte White Technical Board Surface (5000x5000 bounded perimeter) */}
        <div
          data-testid="glitch-fog-perimeter"
          className="absolute inset-0 bg-[#FAFBFC] border-4 border-[#111827] ring-8 ring-[#2563EB]/25"
          style={{
            contain: 'strict',
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(37,99,235,0.10) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.10) 1px, transparent 1px)',
            backgroundSize: '64px 64px, 64px 64px, 320px 320px, 320px 320px',
          }}
        >
          <div className="absolute top-0 left-0 h-2.5 w-64 bg-[#FACC15]" />
          <div className="absolute top-0 left-64 h-2.5 w-32 bg-[#2563EB]" />
          <div className="absolute bottom-0 right-0 h-2.5 w-64 bg-[#FACC15]" />

          <div className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-[#2563EB]/14 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#2563EB]/14 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#2563EB]/14 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#2563EB]/14 to-transparent" />
        </div>

        {/* Architectural Info Center Station */}
        <BoardSignageStructures />

        {/* Automatic Locked Personal Drawing Zones */}
        {authorZones.map((zone) => (
          <div
            key={`zone_${zone.authorId}`}
            data-testid={`author-zone-${zone.authorId === selfId ? 'self' : zone.authorId}`}
            data-author-zone-name={zone.authorName}
            aria-hidden="true"
            className="animate-author-zone-pulse pointer-events-none absolute z-[4] border border-[#2563EB]/26"
            style={{
              left: zone.x,
              top: zone.y,
              width: zone.width,
              height: zone.height,
            }}
          >
            <span
              className="animate-plaza-corner absolute -top-[1px] -left-[1px] h-5 w-5 border-t-2 border-l-2 border-[#2563EB]"
              style={{ '--corner-dx': '-3px', '--corner-dy': '-3px' } as React.CSSProperties}
            />
            <span
              className="animate-plaza-corner absolute -top-[1px] -right-[1px] h-5 w-5 border-t-2 border-r-2 border-[#2563EB]"
              style={{ '--corner-dx': '3px', '--corner-dy': '-3px' } as React.CSSProperties}
            />
            <span
              className="animate-plaza-corner absolute -bottom-[1px] -left-[1px] h-5 w-5 border-b-2 border-l-2 border-[#2563EB]"
              style={{ '--corner-dx': '-3px', '--corner-dy': '3px' } as React.CSSProperties}
            />
            <span
              className="animate-plaza-corner absolute -bottom-[1px] -right-[1px] h-5 w-5 border-b-2 border-r-2 border-[#2563EB]"
              style={{ '--corner-dx': '3px', '--corner-dy': '3px' } as React.CSSProperties}
            />
            <div className="absolute -top-[7px] left-1/2 -translate-x-1/2 px-2.5 bg-[#FAFBFC] font-mono-tech text-[9.5px] font-semibold tracking-[0.22em] text-[#2563EB]/85 uppercase leading-none whitespace-nowrap">
              {zone.authorName}
            </div>
          </div>
        ))}

        {/* Explicit User-Drawn Barrier Zones ("Kết giới" — Protected No-Interference Areas) */}
        {allBarriers.map((bar) => {
          const normX = bar.width < 0 ? bar.x + bar.width : bar.x;
          const normY = bar.height < 0 ? bar.y + bar.height : bar.y;
          const normW = Math.max(8, Math.abs(bar.width));
          const normH = Math.max(8, Math.abs(bar.height));
          const isSelected = selectedId === bar.id;
          const canDel = canUserDeleteElement(bar.authorId, selfId);
          const barColor = bar.color || '#2563EB';
          const ownerName =
            users.find((u) => u.id === bar.authorId)?.name || bar.authorName || t('Thành viên', 'Member');

          return (
            <div
              key={bar.id}
              data-testid={`barrier-zone-${bar.id}`}
              data-board-interactive={tool === 'select' || tool === 'barrier' || tool === 'eraser' ? 'true' : undefined}
              data-board-object-owned={canDel ? 'true' : undefined}
              style={{
                left: normX,
                top: normY,
                width: normW,
                height: normH,
                opacity: bar.opacity ?? 1,
                zIndex: bar.zIndex ?? 6,
                borderColor: `${barColor}66`,
                backgroundColor: `${barColor}0D`,
                backgroundImage: `repeating-linear-gradient(-45deg, ${barColor}12 0, ${barColor}12 6px, transparent 6px, transparent 16px)`,
              }}
              onPointerDown={(e) => {
                if (tool === 'pen' || tool === 'highlighter' || tool === 'walk' || tool === 'text' || tool === 'rect' || tool === 'arrow') {
                  return;
                }
                if (tool === 'eraser') {
                  e.stopPropagation();
                  if (canDel) onDeleteBarrier(bar.id);
                  return;
                }
                startItemDrag(e, 'barrier', 'move', bar.id, bar.authorId, normX, normY, normW, normH);
              }}
              className={`absolute border border-dashed transition-shadow ${
                isSelected && canDel ? 'ring-2 ring-[#2563EB]/75' : ''
              } ${tool === 'select' || tool === 'barrier' ? 'cursor-move' : 'pointer-events-none'}`}
            >
              {/* 4 Corners Pulled Slightly Outward in 4 Directions */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-2 -left-2 h-5 w-5 border-t-[2.5px] border-l-[2.5px]"
                style={{ borderColor: barColor }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-2 -right-2 h-5 w-5 border-t-[2.5px] border-r-[2.5px]"
                style={{ borderColor: barColor }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-2 -left-2 h-5 w-5 border-b-[2.5px] border-l-[2.5px]"
                style={{ borderColor: barColor }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-2 -right-2 h-5 w-5 border-b-[2.5px] border-r-[2.5px]"
                style={{ borderColor: barColor }}
              />

              {/* Barrier Owner Tag */}
              <div
                className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-white border font-mono-tech text-[9.5px] font-bold tracking-[0.14em] uppercase flex items-center gap-1 whitespace-nowrap shadow-xs"
                style={{ borderColor: barColor, color: barColor }}
              >
                <Lock className="h-2.5 w-2.5 shrink-0" />
                <span>{t('KẾT GIỚI', 'BARRIER')} · {ownerName}</span>
              </div>

              {isSelected && canDel && (
                <DiagonalResizeHandles
                  accentColor={barColor}
                  onStartHandle={(e, handle) =>
                    startItemDrag(e, 'barrier', 'resize', bar.id, bar.authorId, normX, normY, normW, normH, handle)
                  }
                />
              )}
            </div>
          );
        })}

        {/* Vector Arrow & Straight Line Connectors SVG Overlay */}
        <svg
          width={WORLD_WIDTH}
          height={WORLD_HEIGHT}
          className="absolute inset-0 pointer-events-none z-[12]"
        >
          <defs>
            {allShapes
              .filter((sh) => (sh.kind === 'arrow' || sh.kind === 'line') && isGradientColor(sh.color))
              .map((conn) => {
                const parsed = parseLinearGradient(conn.color);
                const coords = gradientAngleToSvgCoords(parsed.angle);
                return (
                  <linearGradient
                    key={`cg_${conn.id}`}
                    id={`conn-grad-${conn.id}`}
                    x1={coords.x1}
                    y1={coords.y1}
                    x2={coords.x2}
                    y2={coords.y2}
                  >
                    <stop offset="0%" stopColor={parsed.color1} />
                    <stop offset="100%" stopColor={parsed.color2} />
                  </linearGradient>
                );
              })}
            {allShapes
              .filter((sh) => sh.kind === 'arrow')
              .map((arr) => {
                const headColor = isGradientColor(arr.color)
                  ? parseLinearGradient(arr.color).color2
                  : arr.color || '#2563EB';
                return (
                  <marker
                    key={`mk_${arr.id}`}
                    id={`arrowhead-${arr.id}`}
                    markerWidth="10"
                    markerHeight="7"
                    refX="8.5"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0, 10 3.5, 0 7" fill={headColor} />
                  </marker>
                );
              })}
          </defs>
          {allShapes
            .filter((sh) => sh.kind === 'arrow' || sh.kind === 'line')
            .map((conn) => {
              const isSelected = selectedId === conn.id;
              const x1 = conn.x;
              const y1 = conn.y;
              const x2 = conn.x + conn.width;
              const y2 = conn.y + conn.height;
              const canDel = canUserDeleteElement(conn.authorId, selfId);
              const strokePaint = isGradientColor(conn.color)
                ? `url(#conn-grad-${conn.id})`
                : conn.color || '#2563EB';
              const sWidth = conn.strokeWidth ?? 3.5;
              const dashArray = strokeStyleToDashArray(conn.strokeStyle, sWidth);

              return (
                <g key={conn.id} data-shape-kind={conn.kind}>
                  {isSelected && (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#FACC15"
                      strokeOpacity={0.55}
                      strokeWidth={sWidth + 6}
                      strokeLinecap="round"
                    />
                  )}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={strokePaint}
                    strokeOpacity={conn.opacity ?? 1}
                    strokeWidth={sWidth}
                    strokeDasharray={dashArray}
                    strokeLinecap="round"
                    markerEnd={conn.kind === 'arrow' ? `url(#arrowhead-${conn.id})` : undefined}
                  />
                  <line
                    data-board-interactive="true"
                    data-board-object-owned={canDel ? 'true' : undefined}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="transparent"
                    strokeWidth={20}
                    className="pointer-events-auto cursor-pointer"
                    onPointerDown={(e) => {
                      if (tool === 'pen' || tool === 'highlighter' || tool === 'walk' || tool === 'barrier') return;
                      e.stopPropagation();
                      if (!canDel) {
                        const owner = users.find((u) => u.id === conn.authorId)?.name || 'người khác';
                        onBlockedZoneNotice?.(owner);
                        return;
                      }
                      if (tool === 'eraser') {
                        onDeleteShape(conn.id);
                        return;
                      }
                      onSelectObjectRef({ kind: 'shape', id: conn.id });
                    }}
                  />
                </g>
              );
            })}
        </svg>

        {/* Floating Delete Action for Selected Vector Arrow / Line */}
        {allShapes
          .filter((sh) => (sh.kind === 'arrow' || sh.kind === 'line') && selectedId === sh.id)
          .map((conn) => {
            const canDel = canUserDeleteElement(conn.authorId, selfId);
            const midX = conn.x + conn.width / 2;
            const midY = conn.y + conn.height / 2;
            return (
              <div
                key={`conn_ctl_${conn.id}`}
                data-board-interactive="true"
                onPointerDown={(e) => e.stopPropagation()}
                style={{ left: midX, top: midY - 26 }}
                className="absolute -translate-x-1/2 z-30"
              >
                {canDel ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteShape(conn.id);
                      onSelectObjectRef(null);
                    }}
                    aria-label={conn.kind === 'arrow' ? t('Xóa mũi tên', 'Delete arrow') : t('Xóa đường thẳng', 'Delete line')}
                    className="h-7 px-2.5 bg-[#111827] text-white text-xs flex items-center gap-1 shadow-lg hover:bg-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('Xóa', 'Delete')}</span>
                  </button>
                ) : (
                  <span className="px-2 py-1 bg-slate-800/90 text-slate-200 text-[10px] font-medium">
                    {t('Đã khóa', 'Locked')}
                  </span>
                )}
              </div>
            );
          })}

        {/* Imported Board Images with 4-Corner Diagonal Resizing & Global Layer Z-Index */}
        {images.map((im) => {
          const isSelected = selectedId === im.id;
          const canManage = canUserManageImageLayer(im.authorId, selfId, onlineUserIds);
          return (
            <div
              key={im.id}
              data-board-interactive="true"
              data-board-object-owned={canManage ? 'true' : undefined}
              data-testid={`board-image-${im.id}`}
              style={{
                left: im.x,
                top: im.y,
                width: im.width,
                height: im.height,
                opacity: im.opacity ?? 1,
                zIndex: resolveObjectZIndex(im.zIndex ?? 13, im.layerBand),
                borderRadius: im.borderRadius ? `${im.borderRadius}px` : undefined,
                border: im.borderEnabled
                  ? `${im.borderWidth ?? 2.5}px solid ${im.borderColor || '#2563EB'}`
                  : undefined,
                boxShadow: im.shadowEnabled
                  ? '0 14px 32px rgba(15, 23, 42, 0.24)'
                  : undefined,
              }}
              onPointerDown={(e) => {
                if (tool === 'pen' || tool === 'highlighter' || tool === 'walk' || tool === 'barrier') return;
                startItemDrag(e, 'image', 'move', im.id, im.authorId, im.x, im.y, im.width, im.height);
              }}
              className="absolute group bg-white/95"
            >
              <TechnicalObjectFrame tag="IMG" isSelected={isSelected} />
              <img
                src={im.src}
                alt={im.name}
                referrerPolicy="no-referrer"
                draggable={false}
                style={{
                  borderRadius: im.borderRadius ? `${Math.max(0, im.borderRadius - 2)}px` : undefined,
                }}
                className="w-full h-full object-contain pointer-events-none select-none p-1"
              />
              {isSelected && canManage && (
                <DiagonalResizeHandles
                  onStartHandle={(e, handle) =>
                    startItemDrag(e, 'image', 'resize', im.id, im.authorId, im.x, im.y, im.width, im.height, handle)
                  }
                />
              )}
            </div>
          );
        })}

        {/* PowerPoint-Style Geometric Shapes (Fill / No Fill / Gradient, Border, Thickness, Dash, 4-Corner Diagonal Resize) */}
        {allShapes
          .filter((sh) => sh.kind !== 'arrow' && sh.kind !== 'line')
          .map((sh) => {
            const isSelected = selectedId === sh.id;
            const canDel = canUserDeleteElement(sh.authorId, selfId);
            const resolvedZ = resolveObjectZIndex(sh.zIndex ?? 14, sh.layerBand);

            if (sh.kind !== 'sticky') {
              const normX = sh.width < 0 ? sh.x + sh.width : sh.x;
              const normY = sh.height < 0 ? sh.y + sh.height : sh.y;
              const normW = Math.max(4, Math.abs(sh.width));
              const normH = Math.max(4, Math.abs(sh.height));

              const fillMode = sh.fillMode ?? (sh.fillColor ? (isGradientColor(sh.fillColor) ? 'gradient' : 'solid') : 'solid');
              const rawFillColor = sh.fillColor ?? 'rgba(255,255,255,0.35)';
              const hasGradFill = fillMode !== 'none' && isGradientColor(rawFillColor);
              const parsedFillGrad = hasGradFill ? parseLinearGradient(rawFillColor) : null;
              const fillGradCoords = parsedFillGrad ? gradientAngleToSvgCoords(parsedFillGrad.angle) : null;

              const svgFill =
                fillMode === 'none'
                  ? 'none'
                  : hasGradFill
                  ? `url(#shape-fill-${sh.id})`
                  : rawFillColor;

              const rawStrokeColor = sh.color || '#2563EB';
              const strokeThick = sh.strokeWidth ?? 2.5;
              const hasGradStroke = strokeThick > 0 && isGradientColor(rawStrokeColor);
              const parsedStrokeGrad = hasGradStroke ? parseLinearGradient(rawStrokeColor) : null;
              const strokeGradCoords = parsedStrokeGrad ? gradientAngleToSvgCoords(parsedStrokeGrad.angle) : null;
              const svgStroke =
                strokeThick === 0
                  ? 'none'
                  : hasGradStroke
                  ? `url(#shape-stroke-${sh.id})`
                  : rawStrokeColor;
              const dashArray = strokeStyleToDashArray(sh.strokeStyle, strokeThick);

              return (
                <div
                  key={sh.id}
                  data-testid={`board-shape-${sh.id}`}
                  data-board-interactive="true"
                  data-board-object-owned={canDel ? 'true' : undefined}
                  data-shape-kind={sh.kind}
                  data-shape-fill-mode={fillMode}
                  style={{
                    left: normX,
                    top: normY,
                    width: normW,
                    height: normH,
                    opacity: sh.opacity ?? 1,
                    zIndex: resolvedZ,
                    filter: sh.shadowEnabled
                      ? 'drop-shadow(0 10px 18px rgba(15, 23, 42, 0.24))'
                      : undefined,
                  }}
                  onPointerDown={(e) => {
                    if (tool === 'pen' || tool === 'highlighter' || tool === 'walk' || tool === 'barrier') return;
                    if (tool === 'eraser') {
                      e.stopPropagation();
                      if (canDel) onDeleteShape(sh.id);
                      return;
                    }
                    startItemDrag(e, 'shape', 'move', sh.id, sh.authorId, normX, normY, normW, normH);
                  }}
                  className={`absolute ${isSelected && canDel ? 'ring-1 ring-[#2563EB]/75' : ''}`}
                >
                  <TechnicalObjectFrame tag="SHAPE" isSelected={isSelected} />
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible pointer-events-none p-1"
                  >
                    <defs>
                      {parsedFillGrad && fillGradCoords && (
                        <linearGradient
                          id={`shape-fill-${sh.id}`}
                          x1={fillGradCoords.x1}
                          y1={fillGradCoords.y1}
                          x2={fillGradCoords.x2}
                          y2={fillGradCoords.y2}
                        >
                          <stop offset="0%" stopColor={parsedFillGrad.color1} />
                          <stop offset="100%" stopColor={parsedFillGrad.color2} />
                        </linearGradient>
                      )}
                      {parsedStrokeGrad && strokeGradCoords && (
                        <linearGradient
                          id={`shape-stroke-${sh.id}`}
                          x1={strokeGradCoords.x1}
                          y1={strokeGradCoords.y1}
                          x2={strokeGradCoords.x2}
                          y2={strokeGradCoords.y2}
                        >
                          <stop offset="0%" stopColor={parsedStrokeGrad.color1} />
                          <stop offset="100%" stopColor={parsedStrokeGrad.color2} />
                        </linearGradient>
                      )}
                    </defs>
                    {sh.kind === 'rect' && (
                      <rect
                        x="2"
                        y="2"
                        width="96"
                        height="96"
                        rx={sh.borderRadius ? Math.min(20, sh.borderRadius / 2) : 0}
                        fill={svgFill}
                        stroke={svgStroke}
                        strokeWidth={strokeThick}
                        strokeDasharray={dashArray}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {sh.kind === 'circle' && (
                      <ellipse
                        cx="50"
                        cy="50"
                        rx="48"
                        ry="48"
                        fill={svgFill}
                        stroke={svgStroke}
                        strokeWidth={strokeThick}
                        strokeDasharray={dashArray}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {sh.kind === 'triangle' && (
                      <polygon
                        points="50,3 97,97 3,97"
                        fill={svgFill}
                        stroke={svgStroke}
                        strokeWidth={strokeThick}
                        strokeDasharray={dashArray}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {sh.kind === 'diamond' && (
                      <polygon
                        points="50,2 98,50 50,98 2,50"
                        fill={svgFill}
                        stroke={svgStroke}
                        strokeWidth={strokeThick}
                        strokeDasharray={dashArray}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {sh.kind === 'star' && (
                      <polygon
                        points="50,3 63,36 98,38 71,60 80,95 50,75 20,95 29,60 2,38 37,36"
                        fill={svgFill}
                        stroke={svgStroke}
                        strokeWidth={strokeThick}
                        strokeDasharray={dashArray}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {sh.kind === 'hexagon' && (
                      <polygon
                        points="26,4 74,4 98,50 74,96 26,96 2,50"
                        fill={svgFill}
                        stroke={svgStroke}
                        strokeWidth={strokeThick}
                        strokeDasharray={dashArray}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>

                  {isSelected && canDel && (
                    <DiagonalResizeHandles
                      onStartHandle={(e, handle) =>
                        startItemDrag(
                          e,
                          'shape',
                          'resize',
                          sh.id,
                          sh.authorId,
                          normX,
                          normY,
                          normW,
                          normH,
                          handle
                        )
                      }
                    />
                  )}
                </div>
              );
            }

            // Legacy saved sticky notes remain readable if loaded from an older saved document
            return (
              <div
                key={sh.id}
                data-board-interactive="true"
                data-board-object-owned={canDel ? 'true' : undefined}
                style={{
                  left: sh.x,
                  top: sh.y,
                  width: sh.width,
                  minHeight: sh.height,
                  background: sh.color || '#FEF08A',
                  opacity: sh.opacity ?? 1,
                  zIndex: resolvedZ,
                  borderRadius: sh.borderRadius ? `${sh.borderRadius}px` : undefined,
                  border: sh.borderEnabled ? `2px solid ${sh.borderColor || '#111827'}` : undefined,
                  boxShadow: sh.shadowEnabled
                    ? '0 14px 28px rgba(15, 23, 42, 0.25)'
                    : '0 4px 10px rgba(15, 23, 42, 0.08)',
                }}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).tagName === 'TEXTAREA') return;
                  if (tool === 'pen' || tool === 'highlighter' || tool === 'walk' || tool === 'barrier') return;
                  startItemDrag(e, 'shape', 'move', sh.id, sh.authorId, sh.x, sh.y, sh.width, sh.height);
                }}
                className={`absolute p-3 flex flex-col ${isSelected && canDel ? 'ring-1 ring-[#2563EB]/80' : ''}`}
              >
                <TechnicalObjectFrame tag="SHAPE" isSelected={isSelected} />
                <textarea
                  value={sh.text ?? ''}
                  readOnly={!canDel}
                  placeholder={t('Nhập nội dung...', 'Type here...')}
                  onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                  onKeyUp={(e) => e.stopPropagation()}
                  onFocus={() => {
                    if (canDel) onSelectObjectRef({ kind: 'shape', id: sh.id });
                  }}
                  onChange={(e) => {
                    if (canDel) onUpsertShape({ ...sh, text: e.target.value });
                  }}
                  className="w-full flex-1 resize-none bg-transparent text-xs leading-relaxed font-medium text-[#111827] placeholder:text-slate-500/70 select-text focus:outline-none"
                  rows={4}
                />
              </div>
            );
          })}

        {/* Resolution-Independent Vector SVG Ink Layer (Supports Solid & Gradient Ink) */}
        <svg
          data-testid="vector-stroke-layer"
          width={WORLD_WIDTH}
          height={WORLD_HEIGHT}
          viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
          shapeRendering="geometricPrecision"
          className="absolute inset-0 pointer-events-none z-[11]"
        >
          {activeStrokeGrad && activeStrokeGradCoords && (
            <defs>
              <linearGradient
                id="active-stroke-grad"
                x1={activeStrokeGradCoords.x1}
                y1={activeStrokeGradCoords.y1}
                x2={activeStrokeGradCoords.x2}
                y2={activeStrokeGradCoords.y2}
              >
                <stop offset="0%" stopColor={activeStrokeGrad.color1} />
                <stop offset="100%" stopColor={activeStrokeGrad.color2} />
              </linearGradient>
            </defs>
          )}
          <CommittedVectorStrokes strokes={strokes} />
          <path ref={activeStrokePathRef} d="" />
        </svg>

        {/* Canva-Style Collaborative Rich Text Boxes (Categorized Fonts, Gradient Text, 4-Corner Diagonal Scaling) */}
        {texts.map((item) => {
          const isSelected = selectedId === item.id;
          const canEdit = canUserDeleteElement(item.authorId, selfId);
          const isEditing = editingTextId === item.id && canEdit;
          const fontOption = resolveBoardTextFont(item.fontFamily);
          const fontClass = fontOption.className;
          const hasGradientText = isGradientColor(item.color);
          const resolvedZ = resolveObjectZIndex(item.zIndex ?? 18, item.layerBand);
          const approxHeight = Math.max(48, item.fontSize * 2.1);

          return (
            <div
              key={item.id}
              data-board-interactive="true"
              data-board-object-owned={canEdit ? 'true' : undefined}
              data-testid={`board-text-${item.id}`}
              data-font-id={fontOption.id}
              style={{
                left: item.x,
                top: item.y,
                width: item.width,
                opacity: item.opacity ?? 1,
                zIndex: resolvedZ,
                background:
                  item.background === 'custom' && item.backgroundColor
                    ? item.backgroundColor
                    : undefined,
                borderRadius: item.borderRadius ? `${item.borderRadius}px` : undefined,
                border: item.borderEnabled
                  ? `${item.borderWidth ?? 2}px solid ${item.borderColor || '#2563EB'}`
                  : undefined,
                boxShadow: item.shadowEnabled
                  ? '0 12px 28px rgba(15, 23, 42, 0.2)'
                  : item.background !== 'none'
                  ? '0 2px 6px rgba(15, 23, 42, 0.06)'
                  : undefined,
              }}
              onContextMenu={(e) => {
                if (canEdit) {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectObjectRef({ kind: 'text', id: item.id });
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (!canEdit) return;
                onSelectObjectRef({ kind: 'text', id: item.id });
                enterTextEdit(item.id);
              }}
              className={`absolute px-3 py-2 transition-shadow ${TEXT_BG_STYLES[item.background] ?? ''} ${
                isSelected && canEdit ? 'ring-1 ring-[#2563EB]/80' : ''
              }`}
            >
              <TechnicalObjectFrame tag="TEXT" isSelected={isSelected} />

              {isEditing ? (
                <textarea
                  ref={textEditorRef}
                  autoFocus
                  data-testid="board-text-editor"
                  aria-label={t('Chỉnh sửa nội dung chữ trên bảng', 'Edit board text')}
                  placeholder={t('Nhập nội dung', 'Type text')}
                  value={item.text}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Escape') {
                      setEditingTextId(null);
                    }
                  }}
                  onKeyUp={(e) => e.stopPropagation()}
                  onChange={(e) => onUpsertText({ ...item, text: e.target.value })}
                  onBlur={() => {
                    if (Date.now() - editOpenedAtRef.current < 220) {
                      window.requestAnimationFrame(() => textEditorRef.current?.focus({ preventScroll: true }));
                      return;
                    }
                    setEditingTextId(null);
                  }}
                  rows={Math.max(1, (item.text || '').split('\n').length)}
                  style={{
                    fontSize: item.fontSize,
                    fontFamily: fontOption.cssFamily,
                    color: hasGradientText ? extractPrimaryHex(item.color, '#2563EB') : item.color,
                    textAlign: item.align,
                  }}
                  className={`w-full resize-none bg-transparent leading-snug select-text focus:outline-none placeholder:text-slate-400 ${fontClass} ${
                    item.fontWeight === 'bold' ? 'font-bold' : 'font-normal'
                  } ${item.fontStyle === 'italic' ? 'italic' : ''}`}
                />
              ) : (
                <div
                  onPointerDown={(e) => {
                    if (tool === 'pen' || tool === 'highlighter' || tool === 'walk' || tool === 'barrier') return;
                    if (tool === 'eraser') {
                      e.stopPropagation();
                      if (canEdit) onDeleteText(item.id);
                      return;
                    }
                    if (canEdit && (tool === 'text' || !item.text)) {
                      e.preventDefault();
                      e.stopPropagation();
                      onSelectObjectRef({ kind: 'text', id: item.id });
                      enterTextEdit(item.id);
                      return;
                    }
                    startItemDrag(
                      e,
                      'text',
                      'move',
                      item.id,
                      item.authorId,
                      item.x,
                      item.y,
                      item.width,
                      approxHeight,
                      undefined,
                      item.fontSize
                    );
                  }}
                  onClick={(e) => {
                    if (!canEdit) return;
                    if (tool === 'pen' || tool === 'highlighter' || tool === 'walk' || tool === 'barrier' || tool === 'eraser') return;
                    if (isSelected) {
                      e.stopPropagation();
                      enterTextEdit(item.id);
                    }
                  }}
                  style={
                    hasGradientText && item.text
                      ? {
                          fontSize: item.fontSize,
                          fontFamily: fontOption.cssFamily,
                          textAlign: item.align,
                          backgroundImage: item.color,
                          WebkitBackgroundClip: 'text',
                          backgroundClip: 'text',
                          WebkitTextFillColor: 'transparent',
                        }
                      : {
                          fontSize: item.fontSize,
                          fontFamily: fontOption.cssFamily,
                          color: item.text ? item.color : '#94A3B8',
                          textAlign: item.align,
                        }
                  }
                  className={`whitespace-pre-wrap break-words leading-snug min-h-[1.4em] ${
                    canEdit ? 'cursor-text' : 'cursor-default'
                  } ${fontClass} ${
                    item.fontWeight === 'bold' ? 'font-bold' : 'font-normal'
                  } ${item.fontStyle === 'italic' ? 'italic' : ''}`}
                >
                  {item.text || t('Nhập nội dung', 'Type text')}
                </div>
              )}

              {isSelected && canEdit && (
                <DiagonalResizeHandles
                  showSideHandles
                  onStartHandle={(e, handle) =>
                    startItemDrag(
                      e,
                      'text',
                      'resize',
                      item.id,
                      item.authorId,
                      item.x,
                      item.y,
                      item.width,
                      approxHeight,
                      handle,
                      item.fontSize
                    )
                  }
                />
              )}
            </div>
          );
        })}

        {/* Walk Destination Tactical Reticle */}
        {walkTarget && (
          <div
            key={walkTarget.id ?? `${walkTarget.x}_${walkTarget.y}`}
            data-testid="walk-target-waypoint"
            className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2 z-[14] h-11 w-11 flex items-center justify-center"
            style={{ left: walkTarget.x, top: walkTarget.y }}
          >
            <span
              aria-hidden="true"
              className="animate-walk-target-corner absolute top-1 left-1 h-3.5 w-3.5 border-t-2 border-l-2 border-[#2563EB]"
              style={{ '--wt-dx': '-12px', '--wt-dy': '-12px' } as React.CSSProperties}
            />
            <span
              aria-hidden="true"
              className="animate-walk-target-corner absolute top-1 right-1 h-3.5 w-3.5 border-t-2 border-r-2 border-[#2563EB]"
              style={{ '--wt-dx': '12px', '--wt-dy': '-12px' } as React.CSSProperties}
            />
            <span
              aria-hidden="true"
              className="animate-walk-target-corner absolute bottom-1 left-1 h-3.5 w-3.5 border-b-2 border-l-2 border-[#2563EB]"
              style={{ '--wt-dx': '-12px', '--wt-dy': '12px' } as React.CSSProperties}
            />
            <span
              aria-hidden="true"
              className="animate-walk-target-corner absolute bottom-1 right-1 h-3.5 w-3.5 border-b-2 border-r-2 border-[#2563EB]"
              style={{ '--wt-dx': '12px', '--wt-dy': '12px' } as React.CSSProperties}
            />
            <span aria-hidden="true" className="animate-walk-target-dot h-1.5 w-1.5 bg-[#2563EB]" />
          </div>
        )}

        {/* Blocked X:Y Coordinate Feedback Marker */}
        {blockedClickMarker && (
          <div
            data-testid="blocked-coord-marker"
            className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2 z-[2900]"
            style={{ left: blockedClickMarker.x, top: blockedClickMarker.y }}
          >
            <div className="flex flex-col items-center">
              <span className="px-1.5 py-0.5 bg-[#DC2626] text-white font-mono-tech text-[9px] font-bold tracking-wider uppercase shadow-md whitespace-nowrap">
                {t('KHÔNG THỂ ĐI VÀO', 'BLOCKED ZONE')}
              </span>
              <div className="mt-1 h-5 w-5 border-2 border-[#DC2626] bg-[#DC2626]/20 rotate-45 flex items-center justify-center">
                <span className="h-1.5 w-1.5 bg-[#DC2626]" />
              </div>
            </div>
          </div>
        )}

        {/* Remote Collaborator Cursors */}
        {users
          .filter((u) => u.id !== selfId)
          .map((u) => (
            <div
              key={`cursor_${u.id}`}
              ref={(el) => spatialStore.registerCursorElement(u.id, el)}
              className="absolute top-0 left-0 pointer-events-none will-change-transform"
              style={{
                zIndex: 3000,
                opacity: 0,
                transform: 'translate3d(0px, 0px, 0)',
              }}
            >
              <div className="h-3 w-3 bg-[#2563EB] border-2 border-white rotate-45 -translate-x-1/2 -translate-y-1/2" />
              <span className="ml-2 px-1.5 py-0.5 text-[10px] font-semibold bg-[#111827] text-white whitespace-nowrap">
                {u.name}
              </span>
            </div>
          ))}

        {/* 2.5D Y-Sorted Anime Chibi & Bean Companions (Respects Character Layer Mode) */}
        {users.map((u) => (
          <ChibiAnimeActor
            key={`chibi_${u.id}`}
            user={u}
            isSelf={u.id === selfId}
            spatialStore={spatialStore}
            cutoutSprites={cutoutSprites}
            userReactions={reactions.filter((r) => r.userId === u.id)}
            characterLayerOffset={characterLayerOffset}
            isTargeted={targetedUserId === u.id}
            isSelectedByTeacher={selectedActorId === u.id}
            canTeacherTarget={isTeacherSelf}
            isTeleporting={teleportingIds.has(u.id)}
            isCastingSummon={castingSummonIds.has(u.id)}
            activeChatBubble={activeChatBubbles[u.id] ?? null}
            onSelectActor={(id) => onSelectActor(selectedActorId === id ? null : id)}
            onToggleTarget={onToggleTargetUser}
          />
        ))}
      </div>

      {/* Dynamic Glitch Fog-of-War Boundary Overlay */}
      {boundaryGlitchIntensity > 0.04 && (
        <div
          data-testid="glitch-boundary-overlay"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20 transition-opacity duration-150"
          style={{ opacity: Math.min(0.92, boundaryGlitchIntensity * 0.95) }}
        >
          <div className="absolute inset-x-0 top-13 h-10 glitch-edge-band" />
          <div className="absolute inset-x-0 bottom-0 h-10 glitch-edge-band" />
          <div className="absolute inset-y-13 left-0 w-10 glitch-edge-band" />
          <div className="absolute inset-y-13 right-0 w-10 glitch-edge-band" />
          <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-white/92 border border-[#2563EB]/60 px-3 py-1 shadow-md flex items-center gap-2">
            <span className="h-2 w-2 bg-[#2563EB] animate-pulse" />
            <span className="font-mono-tech text-[10px] font-semibold tracking-[0.18em] text-[#111827] uppercase">
              {t(
                'SIGNAL GLITCH // GIỚI HẠN BẢN ĐỒ 5000×5000',
                'SIGNAL GLITCH // 5000×5000 WORLD BOUNDARY'
              )}
            </span>
          </div>
        </div>
      )}

      {/* Subtle Top-Right Spatial Hint (hidden when top-center Canva bar is visible) */}
      {!selectedObjectRef && !isTopBarVisible && (
        <div
          data-testid="spatial-controls-hint"
          className="pointer-events-none fixed right-3 top-16 hidden xl:flex items-center gap-2.5 bg-white/95 border border-slate-200 px-3 py-1.5 text-[11px] text-slate-600 font-mono-tech shadow-xs"
        >
          <span className="whitespace-nowrap">{t('WASD: Di chuyển', 'WASD: Move')}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            {t('Chuột phải kéo: Kéo màn hình', 'Right-drag: Pan screen')}
          </span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">{t('Cuộn chuột: Thu phóng', 'Scroll: Zoom')}</span>
        </div>
      )}
    </div>
  );
});

WhiteboardStage.displayName = 'WhiteboardStage';
