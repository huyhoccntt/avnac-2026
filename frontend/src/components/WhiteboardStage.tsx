import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Heart, ImagePlus, Lock, PenTool, ShieldCheck, Trash2 } from 'lucide-react';
import { resolveBoardTextFont } from '../data/boardFonts';
import { CHIBI_ROSTER, getAllCharacterSpriteUrls, getChibiById } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import {
  BarrierZoneItem,
  BoardImageItem,
  CameraState,
  CharacterLayerMode,
  ChatMessage,
  ChibiUser,
  ConnectorKind,
  CustomShapePresetId,
  GeometricShapeKind,
  ImageInteractionState,
  InfoCenterNotice,
  MarkerBlendMode,
  ObjectLayerBand,
  ReactionBurst,
  ShapeItem,
  ShapeStrokeStyle,
  StrokeGroupModerationState,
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
  buildCustomShapeFromWorldPoints,
  CUSTOM_SHAPE_PRESETS,
  getCustomShapePoints,
} from '../utils/customShapes';
import { getBoardImageMaskStyle } from '../utils/imageMasks';
import { ANVA_CONFIG } from '../config/anvaConfig';
import {
  canEditElement,
  canModerateBoardImage,
  canModerateElement,
} from '../utils/boardPermissions';
import {
  checkRectRestrictedPlacement,
  clampRectToWorld,
  resolveCharacterLayerOffset,
  resolveObjectZIndex,
} from '../utils/boardSyncLogic';
import {
  checkAndTriggerBarrierReveal,
  computeBoundingBoxGap,
  doesEraserOverlapAnyDrawStroke,
  doesStrokeIntersectCircle,
  findOverlappingEraserStrokes,
  getCombinedStrokesBounds,
  getStrokeBounds,
  getStrokeGroupMembers,
  syncTextEmptyTimestamp,
  translateStrokePoints,
} from '../utils/stage3ToolsLogic';
import { adjustSizeByWheel } from '../utils/proStudioLogic';
import {
  getHeartBlueHex,
  isChibiNearImage,
  resolveHeartBlueTier,
} from '../utils/stage4ImageLogic';
import { buildWorldTransformString, clamp, MAX_ZOOM, MIN_ZOOM, screenToWorld } from '../utils/cameraMath';
import {
  extractPrimaryHex,
  gradientAngleToSvgCoords,
  isGradientColor,
  parseLinearGradient,
} from '../utils/colorStyles';
import { getCachedTransparentSpriteUrl, getTransparentSpriteUrl } from '../utils/spriteCutout';
import { ProtectedImageCanvas } from './ProtectedImageCanvas';
import {
  ActiveStrokePathBuilder,
  buildHighlighterSvgPath,
  buildRibbonSvgPath,
  computeEffectivePressure,
  hitTestStroke,
  smoothStrokePoint,
  StylusConfig,
} from '../utils/stylusEngine';
import {
  computeBoundaryGlitchIntensity,
  computeDepthZIndex,
  findNearestWalkablePoint,
  INFO_CENTER_OBSTACLES,
  isCoordinateWalkable,
} from '../utils/worldCollision';
import {
  ActiveCoupleEvent,
  CoupleProximityEngineState,
  createInitialCoupleProximityState,
  getCoupleInteractionMeta,
  stepCoupleProximityState,
} from '../utils/coupleInteractions';
import { COUPLE_EMBRACE_SPRITE } from '../data/chibiRoster';
import type { WorldSpatialStore } from '../utils/worldSpatialStore';
import { BoardSignageStructures } from './BoardSignageStructures';
import { HuyNpcStation } from './HuyNpcStation';
import { PandemoniumPortal } from './PandemoniumPortal';
import { VipShopNpc } from './VipShopNpc';
import type { RefluxEntryIntent, RefluxLiveSummary } from '../game/drunkenRefluxTypes';
import type { ShapeToolDefaults, TextToolDefaults } from './CanvaObjectToolbar';
import { ChibiAnimeActor } from './ChibiAnimeActor';
import { ExpeditionRiftPortal } from './ExpeditionRiftPortal';
import { SpatialRiftPortal } from './SpatialRiftPortal';
import {
  EXPEDITION_RIFT_PORTAL_X,
  EXPEDITION_RIFT_PORTAL_Y,
  RIFT_PORTAL_X,
  RIFT_PORTAL_Y,
  RIFT_PROXIMITY_RADIUS,
  RIFT_RETURN_DEFAULT_X,
  RIFT_RETURN_DEFAULT_Y,
  RIFT_RETURN_MAX_X,
  RIFT_RETURN_MAX_Y,
  RIFT_RETURN_MIN_X,
  RIFT_RETURN_MIN_Y,
} from '../types/rift';

export type SelectedObjectRef = { kind: 'text' | 'image' | 'shape' | 'barrier' | 'stroke'; id: string } | null;

type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se' | 'e' | 'w';

interface WhiteboardStageProps {
  infoCenter?: InfoCenterNotice | null;
  canEditInfoCenter?: boolean;
  onOpenEditInfoCenter?: () => void;
  refluxLiveSummary?: RefluxLiveSummary | null;
  onOpenRefluxArena?: (intent: RefluxEntryIntent) => void;
  onOpenPlayerMenu?: (userId: string, x: number, y: number) => void;
  tool: ToolMode;
  activeShapeKind: GeometricShapeKind;
  activeCustomShapePreset?: CustomShapePresetId;
  markerBlendMode?: MarkerBlendMode;
  activeConnectorKind: ConnectorKind;
  activeTextFont: TextFontId;
  textDefaults: TextToolDefaults;
  shapeDefaults: ShapeToolDefaults;
  activeLayerBand: ObjectLayerBand;
  characterLayerMode: CharacterLayerMode;
  isTopBarVisible?: boolean;
  isPublicRoom?: boolean;
  onEnterSpatialRift?: (returnPos: { x: number; y: number }) => void;
  obstacles?: readonly WorldObstacle[];
  color: string;
  penOpacity: number;
  strokeWidth: number;
  eraserSize: number;
  onEraserSizeChange?: (size: number) => void;
  onSpectateProUser?: (userId: string) => void;
  showRemoteCursors: boolean;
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
  canModerate: boolean;
  isAdmin?: boolean;
  editGrantId: string | null;
  onDoubleSelect: (ref: NonNullable<SelectedObjectRef>) => void;
  onRequestDelete: (ref: NonNullable<SelectedObjectRef>) => void;
  spatialStore: WorldSpatialStore;
  isTeacherSelf: boolean;
  targetedUserId: string | null;
  selectedActorId: string | null;
  selectedObjectRef: SelectedObjectRef;
  onSelectObjectRef: (ref: SelectedObjectRef) => void;
  teleportingIds: ReadonlySet<string>;
  castingSummonIds: ReadonlySet<string>;
  easterCelebrations?: Record<string, { eggId: string; xpReward: number; at: number }>;
  activeChatBubbles: Record<string, ChatMessage>;
  reactions: ReactionBurst[];
  walkTarget: { x: number; y: number; id?: number } | null;
  onCameraChange: (next: Partial<CameraState>, immediate?: boolean) => void;
  onCommitStroke: (stroke: StrokeItem) => void;
  onDeleteStroke: (strokeId: string) => void;
  onBatchDeleteStrokes: (strokeIds: string[]) => void;
  onUpdateStroke: (stroke: StrokeItem) => void;
  onBatchUpdateStrokes: (strokes: StrokeItem[]) => void;
  onUpsertText: (item: TextItem) => void;
  onDeleteText: (id: string) => void;
  onEditingTextIdChange?: (id: string | null) => void;
  onUpsertImage: (item: BoardImageItem) => void;
  onDeleteImage: (id: string) => void;
  imageInteractions: Record<string, ImageInteractionState>;
  strokeGroupModerations: Record<string, StrokeGroupModerationState>;
  onToggleImageHeart: (imageId: string) => void;
  onToggleImageDeleteVote: (imageId: string) => void;
  onToggleStrokeGroupDeleteVote: (groupId: string) => void;
  onOpenImageReport: (image: BoardImageItem) => void;
  onEditProArtwork?: (image: BoardImageItem) => void;
  onUpsertShape: (item: ShapeItem) => void;
  onDeleteShape: (id: string) => void;
  onUpsertBarrier: (item: BarrierZoneItem) => void;
  onDeleteBarrier: (id: string) => void;
  onBeginTransformHistory?: () => void;
  onBlockedZoneNotice?: (ownerName: string) => void;
  onSelectTool?: (nextTool: ToolMode) => void;
  onImportLocalImage?: (file: File, worldPos?: { x: number; y: number }) => void;
  onShowToast?: (message: string) => void;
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
  tag: string;
  isSelected: boolean;
}> = React.memo(({ tag, isSelected }) => {
  return (
    <div
      aria-hidden="true"
      data-object-tag={tag}
      data-oneshot-frame="false"
      className={`pointer-events-none absolute -inset-[1px] border animate-object-frame-periodic ${isSelected ? 'border-[#2563EB]/85' : 'border-[#2563EB]/45'}`}
    >
      <span className="absolute -top-[1px] -left-[1px] h-3 w-3 border-t-2 border-l-2 border-[#2563EB]" />
      <span className="absolute -top-[1px] -right-[1px] h-3 w-3 border-t-2 border-r-2 border-[#2563EB]" />
      <span className="absolute -bottom-[1px] -left-[1px] h-3 w-3 border-b-2 border-l-2 border-[#2563EB]" />
      <span className="absolute -bottom-[1px] -right-[1px] h-3 w-3 border-b-2 border-r-2 border-[#2563EB]" />
      <span className="absolute -top-[6px] left-3 max-w-48 truncate px-1.5 bg-[#FAFBFC] font-mono-tech text-[8px] font-semibold tracking-[0.26em] text-[#2563EB]/85 uppercase leading-none">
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

/** Path strings of committed strokes, rebuilt only when a stroke's points or width change. */
const strokePathCache = new WeakMap<StrokeItem['points'], { key: string; d: string }>();

function cachedStrokePath(s: StrokeItem, kind: 'ribbon' | 'line'): string {
  const pts = s.points;
  if (!pts || pts.length === 0) return '';
  const first = pts[0];
  const last = pts[pts.length - 1];
  const key = `${kind}|${pts.length}|${first.x},${first.y}|${last.x},${last.y}|${s.baseWidth}`;
  const hit = strokePathCache.get(pts);
  if (hit && hit.key === key) return hit.d;
  const d =
    kind === 'line'
      ? buildHighlighterSvgPath(pts)
      : buildRibbonSvgPath(pts, s.baseWidth);
  strokePathCache.set(pts, { key, d });
  return d;
}

const EMPTY_ERASERS: StrokeItem[] = [];

const HEART_BADGE_NORMAL_HIDE_MS = 30_000;
const HEART_BADGE_POPULAR_HIDE_MS = 120_000;
const HEART_POPULAR_THRESHOLD = 50;

/** Clear mouse silhouette with right button highlighted in Anva Blue. */
const RightClickMouseIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 20 24" fill="none" className={className} aria-hidden="true">
    <rect x="2" y="1.5" width="16" height="21" rx="8" stroke="currentColor" strokeWidth="1.6" />
    <path d="M10 1.5V10.5H18V9.5C18 5.08 14.42 1.5 10 1.5Z" fill="#2563EB" />
    <line x1="10" y1="1.5" x2="10" y2="10.5" stroke="currentColor" strokeWidth="1.4" />
    <line x1="2" y1="10.5" x2="18" y2="10.5" stroke="currentColor" strokeWidth="1.4" />
    <rect x="9" y="4.5" width="2" height="3.5" rx="1" fill="#FFFFFF" stroke="currentColor" strokeWidth="0.9" />
  </svg>
);

const ScrollMouseIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 20 24" fill="none" className={className} aria-hidden="true">
    <rect x="2" y="1.5" width="16" height="21" rx="8" stroke="currentColor" strokeWidth="1.6" />
    <line x1="2" y1="10.5" x2="18" y2="10.5" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
    <rect x="8.6" y="4.2" width="2.8" height="4.4" rx="1.4" fill="#2563EB" />
  </svg>
);

const CommittedStrokePath: React.FC<{
  stroke: StrokeItem;
  hasMask: boolean;
  overrideStrokeOpacity?: number;
}> = React.memo(({ stroke: s, hasMask, overrideStrokeOpacity }) => {
  if (s.tool === 'eraser' || s.points.length === 0) return null;
  const paint = isGradientColor(s.color) ? `url(#stroke-grad-${s.id})` : s.color;
  const maskAttr = hasMask ? `url(#stroke-mask-${s.id})` : undefined;
  if (s.tool === 'highlighter') {
    const d = cachedStrokePath(s, 'line');
    if (!d) return null;
    return (
      <path
        d={d}
        fill="none"
        stroke={paint}
        strokeWidth={s.baseWidth * 2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={overrideStrokeOpacity ?? s.opacity}
        mask={maskAttr}
        data-pixel-masked={hasMask ? 'true' : undefined}
      />
    );
  }
  const d = cachedStrokePath(s, 'ribbon');
  if (!d) return null;
  return (
    <path
      d={d}
      fill={paint}
      fillOpacity={s.opacity}
      mask={maskAttr}
      data-pixel-masked={hasMask ? 'true' : undefined}
    />
  );
});
CommittedStrokePath.displayName = 'CommittedStrokePath';

const StrokeEraserMask: React.FC<{
  strokeId: string;
  bounds: NonNullable<ReturnType<typeof getStrokeBounds>>;
  committedErasers: StrokeItem[];
  activeEraser: StrokeItem | null;
}> = React.memo(({ strokeId, bounds, committedErasers, activeEraser }) => {
  const pad = 6;
  const renderEraser = (e: StrokeItem) => {
    const w = Math.max(1, e.baseWidth);
    if (e.points.length === 1) {
      return (
        <circle
          key={`em_${strokeId}_${e.id}`}
          cx={e.points[0].x}
          cy={e.points[0].y}
          r={Math.max(0.5, w / 2)}
          fill="black"
        />
      );
    }
    const d = cachedStrokePath(e, 'line');
    if (!d) return null;
    return (
      <path
        key={`em_${strokeId}_${e.id}`}
        d={d}
        fill="none"
        stroke="black"
        strokeWidth={w}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  };

  return (
    <mask
      id={`stroke-mask-${strokeId}`}
      maskUnits="userSpaceOnUse"
      x={bounds.minX - pad}
      y={bounds.minY - pad}
      width={bounds.width + pad * 2}
      height={bounds.height + pad * 2}
    >
      <rect
        x={bounds.minX - pad}
        y={bounds.minY - pad}
        width={bounds.width + pad * 2}
        height={bounds.height + pad * 2}
        fill="white"
      />
      {committedErasers.map(renderEraser)}
      {activeEraser ? renderEraser(activeEraser) : null}
    </mask>
  );
});
StrokeEraserMask.displayName = 'StrokeEraserMask';

/**
 * Memoized Resolution-Independent Vector SVG Stroke Layer with Gradient Ink
 * and Per-Author Pixel-by-Pixel Eraser Masking.
 * Separates committed masks from live active-eraser hits so dragging the eraser only
 * updates masks of strokes whose bounding box is actually touched.
 */
const CommittedVectorStrokes: React.FC<{
  strokes: StrokeItem[];
  activeEraserStroke?: StrokeItem | null;
}> = React.memo(({ strokes, activeEraserStroke }) => {
  // Base committed masks: recomputed ONLY when `strokes` changes, never during live eraser drag
  const baseStrokeMasks = useMemo(() => {
    const map = new Map<
      string,
      { bounds: NonNullable<ReturnType<typeof getStrokeBounds>>; erasers: StrokeItem[] }
    >();
    for (let i = 0; i < strokes.length; i++) {
      const s = strokes[i];
      if (s.tool === 'eraser' || s.points.length === 0) continue;
      const erasers = findOverlappingEraserStrokes(s, i, strokes, null);
      if (erasers.length > 0) {
        const bounds = getStrokeBounds(s);
        if (bounds) {
          map.set(s.id, { bounds, erasers });
        }
      }
    }
    return map;
  }, [strokes]);

  // Fast bounding-box pass ONLY for the live active eraser (uses cached stroke bounds)
  const activeEraserHits = useMemo(() => {
    if (
      !activeEraserStroke ||
      activeEraserStroke.tool !== 'eraser' ||
      activeEraserStroke.points.length === 0
    ) {
      return null;
    }
    const eraserBounds = getStrokeBounds(activeEraserStroke);
    if (!eraserBounds) return null;
    const hits = new Map<string, NonNullable<ReturnType<typeof getStrokeBounds>>>();
    for (let i = 0; i < strokes.length; i++) {
      const s = strokes[i];
      if (s.tool === 'eraser' || s.points.length === 0) continue;
      if (s.authorId !== activeEraserStroke.authorId) continue;
      const sb = getStrokeBounds(s);
      if (sb && computeBoundingBoxGap(sb, eraserBounds) === 0) {
        hits.set(s.id, sb);
      }
    }
    return hits.size > 0 ? hits : null;
  }, [strokes, activeEraserStroke]);

  // Gradient <defs>: recomputed ONLY when `strokes` changes
  const gradientDefs = useMemo(
    () =>
      strokes
        .filter((s) => s.tool !== 'eraser' && isGradientColor(s.color))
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
        }),
    [strokes]
  );

  const maskIds = useMemo(() => {
    if (!activeEraserHits) return Array.from(baseStrokeMasks.keys());
    const ids = new Set<string>(baseStrokeMasks.keys());
    for (const id of activeEraserHits.keys()) ids.add(id);
    return Array.from(ids);
  }, [baseStrokeMasks, activeEraserHits]);

  const { uniformMarkerGroups, regularStrokes } = useMemo(() => {
    const groupMap = new Map<string, { key: string; opacity: number; items: StrokeItem[] }>();
    const regular: StrokeItem[] = [];
    for (const s of strokes) {
      if (s.tool === 'eraser' || s.points.length === 0) continue;
      if (s.tool === 'highlighter' && s.markerBlendMode === 'uniform') {
        const key = `${s.color}|${s.opacity.toFixed(3)}`;
        let group = groupMap.get(key);
        if (!group) {
          group = { key, opacity: s.opacity, items: [] };
          groupMap.set(key, group);
        }
        group.items.push(s);
      } else {
        regular.push(s);
      }
    }
    return {
      uniformMarkerGroups: Array.from(groupMap.values()),
      regularStrokes: regular,
    };
  }, [strokes]);

  return (
    <>
      <defs>
        {gradientDefs}
        {maskIds.map((strokeId) => {
          const base = baseStrokeMasks.get(strokeId);
          const activeBounds = activeEraserHits?.get(strokeId);
          const bounds = base?.bounds ?? activeBounds;
          if (!bounds) return null;
          return (
            <StrokeEraserMask
              key={`sm_${strokeId}`}
              strokeId={strokeId}
              bounds={bounds}
              committedErasers={base ? base.erasers : EMPTY_ERASERS}
              activeEraser={activeBounds && activeEraserStroke ? activeEraserStroke : null}
            />
          );
        })}
      </defs>
      {uniformMarkerGroups.map((group) => (
        <g key={`umg_${group.key}`} opacity={group.opacity} data-marker-uniform="true">
          {group.items.map((s) => {
            const hasMask = baseStrokeMasks.has(s.id) || Boolean(activeEraserHits?.has(s.id));
            return (
              <CommittedStrokePath
                key={s.id}
                stroke={s}
                hasMask={hasMask}
                overrideStrokeOpacity={1}
              />
            );
          })}
        </g>
      ))}
      {regularStrokes.map((s) => {
        const hasMask = baseStrokeMasks.has(s.id) || Boolean(activeEraserHits?.has(s.id));
        return <CommittedStrokePath key={s.id} stroke={s} hasMask={hasMask} />;
      })}
    </>
  );
});
CommittedVectorStrokes.displayName = 'CommittedVectorStrokes';

export const WhiteboardStage: React.FC<WhiteboardStageProps> = React.memo(({
  infoCenter = null,
  canEditInfoCenter = false,
  onOpenEditInfoCenter,
  refluxLiveSummary = null,
  onOpenRefluxArena,
  tool,
  activeShapeKind,
  activeCustomShapePreset = 'freeform',
  markerBlendMode = 'layered',
  activeConnectorKind,
  activeTextFont,
  textDefaults,
  shapeDefaults,
  activeLayerBand,
  characterLayerMode,
  isTopBarVisible = false,
  isPublicRoom = true,
  onEnterSpatialRift,
  obstacles = INFO_CENTER_OBSTACLES,
  color,
  penOpacity,
  strokeWidth,
  eraserSize,
  onEraserSizeChange,
  onSpectateProUser,
  showRemoteCursors,
  stylusConfig,
  camera,
  strokes,
  texts,
  images,
  shapes,
  barriers,
  users,
  selfId,
  canModerate,
  isAdmin = false,
  editGrantId,
  onDoubleSelect,
  onRequestDelete,
  selfName,
  spatialStore,
  isTeacherSelf,
  targetedUserId,
  selectedActorId,
  selectedObjectRef,
  onSelectObjectRef,
  teleportingIds,
  castingSummonIds,
  easterCelebrations,
  activeChatBubbles,
  reactions,
  walkTarget,
  onCameraChange,
  onCommitStroke,
  onDeleteStroke,
  onBatchDeleteStrokes,
  onUpdateStroke,
  onBatchUpdateStrokes,
  onUpsertText,
  onDeleteText,
  onEditingTextIdChange,
  onUpsertImage,
  onDeleteImage,
  imageInteractions,
  strokeGroupModerations,
  onToggleImageHeart,
  onToggleImageDeleteVote,
  onToggleStrokeGroupDeleteVote,
  onOpenImageReport,
  onEditProArtwork,
  onUpsertShape,
  onDeleteShape,
  onUpsertBarrier,
  onDeleteBarrier,
  onBeginTransformHistory,
  onBlockedZoneNotice,
  onSelectTool,
  onImportLocalImage,
  onShowToast,
  onWalkTo,
  onSelectActor,
  onOpenPlayerMenu,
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

  // Stage 4: Image inspection controls, heart voters popover, chibi proximity & countdown ticker
  const [inspectedImageId, setInspectedImageId] = useState<string | null>(null);
  const [openHeartPopoverId, setOpenHeartPopoverId] = useState<string | null>(null);
  const [hoveredImageId, setHoveredImageId] = useState<string | null>(null);
  const [nearbyImageIds, setNearbyImageIds] = useState<Set<string>>(() => new Set());
  const [anyNearbyImageIds, setAnyNearbyImageIds] = useState<Set<string>>(() => new Set());
  const [heartVisibilityTick, setHeartVisibilityTick] = useState<number>(() => Date.now());
  const [countdownTick, setCountdownTick] = useState<number>(() => Date.now());
  const heartShownAtRef = useRef<Map<string, number>>(new Map());
  const prevHeartCountsRef = useRef<Map<string, number>>(new Map());

  // Direct drag-and-drop image upload overlay state
  const fileDragDepthRef = useRef(0);
  const [isFileDragOver, setIsFileDragOver] = useState(false);

  // Freeform Custom Shape drawing state
  const customShapeFreehandRef = useRef<Array<{ x: number; y: number }> | null>(null);
  const [customShapeFreehandPreview, setCustomShapeFreehandPreview] = useState<
    Array<{ x: number; y: number }> | null
  >(null);

  // Auto-switch to Walk ("Bàn chân") when user clicks empty ground multiple times
  const emptyGroundTapRef = useRef<{
    count: number;
    lastAt: number;
    downClientX: number;
    downClientY: number;
    downWorldX: number;
    downWorldY: number;
    pending: boolean;
  }>({
    count: 0,
    lastAt: 0,
    downClientX: 0,
    downClientY: 0,
    downWorldX: 0,
    downWorldY: 0,
    pending: false,
  });

  useEffect(() => {
    const now = Date.now();
    const activeIds = new Set<string>();
    for (const im of images) {
      activeIds.add(im.id);
      if (!heartShownAtRef.current.has(im.id)) {
        heartShownAtRef.current.set(im.id, now);
      }
      const count = imageInteractions[im.id]?.hearts?.length ?? 0;
      const prev = prevHeartCountsRef.current.get(im.id);
      if (prev !== undefined && prev !== count) {
        heartShownAtRef.current.set(im.id, now);
      }
      prevHeartCountsRef.current.set(im.id, count);
    }
    for (const id of Array.from(heartShownAtRef.current.keys())) {
      if (!activeIds.has(id)) {
        heartShownAtRef.current.delete(id);
        prevHeartCountsRef.current.delete(id);
      }
    }
  }, [images, imageInteractions]);

  useEffect(() => {
    if (images.length === 0) return;
    const timer = window.setInterval(() => {
      setHeartVisibilityTick(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [images.length]);

  const [hintsFaded, setHintsFaded] = useState(false);

  useEffect(() => {
    setHintsFaded(false);
    const timer = window.setTimeout(() => {
      setHintsFaded(true);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser' || tool === 'barrier') {
      setInspectedImageId(null);
      setOpenHeartPopoverId(null);
    }
  }, [tool]);

  useEffect(() => {
    if (inspectedImageId && !images.some((im) => im.id === inspectedImageId)) {
      setInspectedImageId(null);
    }
    if (openHeartPopoverId && !images.some((im) => im.id === openHeartPopoverId)) {
      setOpenHeartPopoverId(null);
    }
  }, [images, inspectedImageId, openHeartPopoverId]);

  const hasActiveDeleteCountdown = useMemo(
    () =>
      Object.values(imageInteractions).some((st) => st.deleteCountdownEndsAt !== null) ||
      Object.values(strokeGroupModerations).some((st) => st.deleteCountdownEndsAt !== null),
    [imageInteractions, strokeGroupModerations]
  );

  useEffect(() => {
    if (!hasActiveDeleteCountdown) return;
    setCountdownTick(Date.now());
    const timer = window.setInterval(() => {
      setCountdownTick(Date.now());
    }, 500);
    return () => window.clearInterval(timer);
  }, [hasActiveDeleteCountdown]);

  const imagesRef = useRef(images);
  imagesRef.current = images;
  const usersForProximityRef = useRef(users);
  usersForProximityRef.current = users;

  // Secret Spatial Rift proximity tracker (Public rooms only — zero re-renders when far away)
  const [riftProximity, setRiftProximity] = useState(0);
  const [riftDialogOpen, setRiftDialogOpen] = useState(false);
  const [expeditionRiftProximity, setExpeditionRiftProximity] = useState(0);
  const [expeditionRiftDialogOpen, setExpeditionRiftDialogOpen] = useState(false);

  useEffect(() => {
    if (!isPublicRoom) {
      setRiftProximity(0);
      setRiftDialogOpen(false);
      setExpeditionRiftProximity(0);
      setExpeditionRiftDialogOpen(false);
      return;
    }
    const checkRift = () => {
      const selfPos = spatialStore.getActorPosition(selfId);
      if (!selfPos) return;
      const dist = Math.hypot(selfPos.x - RIFT_PORTAL_X, selfPos.y - RIFT_PORTAL_Y);
      const raw = dist >= RIFT_PROXIMITY_RADIUS ? 0 : 1 - dist / RIFT_PROXIMITY_RADIUS;
      const quantized = Math.round(raw * 20) / 20;
      setRiftProximity((prev) => (prev === quantized ? prev : quantized));
      if (dist > 640) {
        setRiftDialogOpen((prev) => (prev ? false : prev));
      }

      const expDist = Math.hypot(
        selfPos.x - EXPEDITION_RIFT_PORTAL_X,
        selfPos.y - EXPEDITION_RIFT_PORTAL_Y
      );
      const expRaw =
        expDist >= RIFT_PROXIMITY_RADIUS ? 0 : 1 - expDist / RIFT_PROXIMITY_RADIUS;
      const expQuantized = Math.round(expRaw * 20) / 20;
      setExpeditionRiftProximity((prev) => (prev === expQuantized ? prev : expQuantized));
      if (expDist > 640) {
        setExpeditionRiftDialogOpen((prev) => (prev ? false : prev));
      }
    };
    checkRift();
    const timer = window.setInterval(checkRift, 140);
    return () => window.clearInterval(timer);
  }, [isPublicRoom, selfId, spatialStore]);

  useEffect(() => {
    if (images.length === 0) {
      setNearbyImageIds((prev) => (prev.size === 0 ? prev : new Set()));
      setAnyNearbyImageIds((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }
    const checkProximity = () => {
      const now = Date.now();
      const selfPos = spatialStore.getActorPosition(selfId);
      const nextSelf = new Set<string>();
      const nextAny = new Set<string>();

      const actorPositions: Array<{ x: number; y: number }> = [];
      if (selfPos) actorPositions.push(selfPos);
      for (const u of usersForProximityRef.current) {
        if (u.id === selfId) continue;
        const p = spatialStore.getActorPosition(u.id);
        if (p) actorPositions.push(p);
      }

      for (const im of imagesRef.current) {
        if (selfPos && isChibiNearImage(selfPos.x, selfPos.y, im)) {
          nextSelf.add(im.id);
          nextAny.add(im.id);
          heartShownAtRef.current.set(im.id, now);
          continue;
        }
        for (const p of actorPositions) {
          if (isChibiNearImage(p.x, p.y, im)) {
            nextAny.add(im.id);
            heartShownAtRef.current.set(im.id, now);
            break;
          }
        }
      }

      setNearbyImageIds((prev) => {
        if (prev.size === nextSelf.size && Array.from(prev).every((id) => nextSelf.has(id))) {
          return prev;
        }
        return nextSelf;
      });
      setAnyNearbyImageIds((prev) => {
        if (prev.size === nextAny.size && Array.from(prev).every((id) => nextAny.has(id))) {
          return prev;
        }
        return nextAny;
      });
    };
    checkProximity();
    const timer = window.setInterval(checkProximity, 220);
    return () => window.clearInterval(timer);
  }, [images.length, selfId, spatialStore]);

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
  const [editingTextShapeId, setEditingTextShapeId] = useState<string | null>(null);
  const [cutoutSprites, setCutoutSprites] = useState<Record<string, string>>({});
  const cutoutLoadedRef = useRef<Set<string>>(new Set());
  const [isSpaceHeld, setIsSpaceHeld] = useState(false);
  const [isPanDragging, setIsPanDragging] = useState(false);
  const [blockedClickMarker, setBlockedClickMarker] = useState<{ x: number; y: number; key: number } | null>(null);
  const [restrictedWarning, setRestrictedWarning] = useState<{
    message: string;
    reason: 'out-of-bounds' | 'barrier';
    barrierId?: string;
    key: number;
  } | null>(null);
  const restrictedWarnTimerRef = useRef<number | null>(null);

  const triggerRestrictedWarning = useCallback(
    (reason: 'out-of-bounds' | 'barrier', barrierId?: string, customMsg?: string, persistMs = 2400) => {
      if (restrictedWarnTimerRef.current) {
        window.clearTimeout(restrictedWarnTimerRef.current);
        restrictedWarnTimerRef.current = null;
      }
      const message =
        customMsg ??
        (reason === 'out-of-bounds'
          ? t(
              'Không thể di chuyển vào vùng ngoài phạm vi 5000×5000 (vùng bị khóa).',
              'Cannot move outside the 5000×5000 world bounds (restricted zone).'
            )
          : t(
              'Không thể di chuyển vật thể vào vùng kết giới đang bị khóa.',
              'Cannot move object or image into a locked barrier zone.'
            ));
      const key = Date.now();
      setRestrictedWarning({ message, reason, barrierId, key });
      if (persistMs > 0) {
        restrictedWarnTimerRef.current = window.setTimeout(() => {
          setRestrictedWarning((curr) => (curr && curr.key === key ? null : curr));
          restrictedWarnTimerRef.current = null;
        }, persistMs);
      }
    },
    [t]
  );

  useEffect(() => {
    return () => {
      if (restrictedWarnTimerRef.current) {
        window.clearTimeout(restrictedWarnTimerRef.current);
      }
    };
  }, []);

  // Stage 3: Smart Barrier Reveal (hidden by default; reveals briefly on stranger proximity/contact with >=60s cooldown)
  const barrierRevealCooldownRef = useRef<Map<string, number>>(new Map());
  const [revealedBarrierUntil, setRevealedBarrierUntil] = useState<Record<string, number>>({});
  const barriersLatestRef = useRef(barriers);
  barriersLatestRef.current = barriers;

  const activateBarrierReveal = useCallback((barrierId: string, nowMs: number) => {
    const expiresAt = nowMs + ANVA_CONFIG.roomTools.barrierRevealDurationMs;
    setRevealedBarrierUntil((prev) => ({ ...prev, [barrierId]: expiresAt }));
    window.setTimeout(() => {
      setRevealedBarrierUntil((prev) => {
        if (!prev[barrierId] || prev[barrierId] > Date.now()) return prev;
        const next = { ...prev };
        delete next[barrierId];
        return next;
      });
    }, ANVA_CONFIG.roomTools.barrierRevealDurationMs + 80);
  }, []);

  // Poll stranger chibi proximity to barriers (350ms) so barriers flash briefly when approached
  useEffect(() => {
    if (barriers.length === 0) return;
    const id = window.setInterval(() => {
      const nowMs = Date.now();
      const liveBarriers = barriersLatestRef.current;
      const liveUsers = usersLatestRef.current;
      for (const bar of liveBarriers) {
        for (const u of liveUsers) {
          if (u.id === bar.authorId) continue;
          const pos = spatialStore.getActorPosition(u.id) ?? u;
          if (
            checkAndTriggerBarrierReveal(
              bar,
              u.id,
              pos.x,
              pos.y,
              nowMs,
              barrierRevealCooldownRef.current
            )
          ) {
            activateBarrierReveal(bar.id, nowMs);
          }
        }
      }
    }, 350);
    return () => window.clearInterval(id);
  }, [activateBarrierReveal, barriers.length, spatialStore]);

  // Notify parent whenever editingTextId changes (used by empty text auto-delete guard)
  useEffect(() => {
    onEditingTextIdChange?.(editingTextId);
  }, [editingTextId, onEditingTextIdChange]);

  // Focus text editor automatically on enter edit mode
  useEffect(() => {
    if (!editingTextId && !editingTextShapeId) return;
    const raf = window.requestAnimationFrame(() => {
      const el = textEditorRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // ignore
        }
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [editingTextId, editingTextShapeId]);

  const activeStrokeRef = useRef<StrokeItem | null>(null);
  const activeStrokeRafRef = useRef<number | null>(null);
  const activeEraserStrokeRef = useRef<StrokeItem | null>(null);
  const eraserPreviewRafRef = useRef<number | null>(null);
  const eraserCursorRef = useRef<HTMLDivElement | null>(null);
  const stageRectRef = useRef<DOMRect | null>(null);
  const isDrawingRef = useRef(false);
  const isErasingRef = useRef(false);
  const [activeEraserPreview, setActiveEraserPreview] = useState<StrokeItem | null>(null);
  const [eraserWheelBadge, setEraserWheelBadge] = useState<number | null>(null);
  const eraserWheelBadgeTimerRef = useRef<number | null>(null);

  const updateEraserCursorDom = useCallback((x: number, y: number, visible: boolean) => {
    const el = eraserCursorRef.current;
    if (!el) return;
    if (!visible) {
      el.style.opacity = '0';
      return;
    }
    el.style.opacity = '1';
    el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
  }, []);

  const scheduleEraserPreviewSync = useCallback(() => {
    if (eraserPreviewRafRef.current !== null) return;
    eraserPreviewRafRef.current = window.requestAnimationFrame(() => {
      eraserPreviewRafRef.current = null;
      const curr = activeEraserStrokeRef.current;
      setActiveEraserPreview(curr ? { ...curr, points: [...curr.points] } : null);
    });
  }, []);

  useEffect(() => {
    if (tool !== 'eraser') {
      updateEraserCursorDom(0, 0, false);
      activeEraserStrokeRef.current = null;
      setActiveEraserPreview(null);
      setEraserWheelBadge(null);
    }
  }, [tool, updateEraserCursorDom]);

  useEffect(() => {
    return () => {
      if (activeStrokeRafRef.current !== null) {
        window.cancelAnimationFrame(activeStrokeRafRef.current);
      }
      if (eraserPreviewRafRef.current !== null) {
        window.cancelAnimationFrame(eraserPreviewRafRef.current);
      }
      if (eraserWheelBadgeTimerRef.current !== null) {
        window.clearTimeout(eraserWheelBadgeTimerRef.current);
      }
    };
  }, []);

  const panDragRef = useRef<{
    startX: number;
    startY: number;
    camX: number;
    camY: number;
  } | null>(null);
  const itemDragRef = useRef<{
    kind: 'text' | 'image' | 'shape' | 'barrier' | 'stroke';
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
  const strokeGroupDragOrigRef = useRef<Array<{ id: string; points: StrokePoint[] }> | null>(null);
  const activeShapeDraftRef = useRef<ShapeItem | null>(null);
  const [shapeDraftPreview, setShapeDraftPreview] = useState<ShapeItem | null>(null);
  const activeBarrierDraftRef = useRef<BarrierZoneItem | null>(null);
  const [barrierDraftPreview, setBarrierDraftPreview] = useState<BarrierZoneItem | null>(null);

  // Selected stroke group members & combined bounding box (for auto-grouped strokes)
  const selectedStrokeGroup = useMemo(() => {
    if (selectedObjectRef?.kind !== 'stroke') return [];
    return getStrokeGroupMembers(strokes, selectedObjectRef.id);
  }, [selectedObjectRef, strokes]);

  const selectedStrokeGroupBounds = useMemo(
    () => (selectedStrokeGroup.length > 0 ? getCombinedStrokesBounds(selectedStrokeGroup) : null),
    [selectedStrokeGroup]
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      stageRectRef.current = rect;
      setViewport({ width: rect.width || 1440, height: rect.height || 900 });
      onStageViewportResize(rect.width || 1440, rect.height || 900);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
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

    if (activeAvatarIdsKey.includes('tieu_dat') || activeAvatarIdsKey.includes('main_nu')) {
      needed.add(COUPLE_EMBRACE_SPRITE);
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

  // Secret Tiêu Dật ❤️ Main Nữ couple proximity engine:
  // ONLY triggers when Tiêu Dật ('tieu_dat') and Main Nữ ('main_nu') stand close together for ~1 minute (60s)
  const coupleEngineRef = useRef<CoupleProximityEngineState>(createInitialCoupleProximityState());
  const usersLatestRef = useRef(users);
  usersLatestRef.current = users;
  const [activeCoupleEvent, setActiveCoupleEvent] = useState<ActiveCoupleEvent | null>(null);

  useEffect(() => {
    const hasTieuDat = users.some((u) => u.avatarId === 'tieu_dat');
    const hasMainNu = users.some((u) => u.avatarId === 'main_nu');
    if (!hasTieuDat || !hasMainNu) {
      coupleEngineRef.current = createInitialCoupleProximityState();
      setActiveCoupleEvent(null);
      return;
    }

    const tickMs = 500;
    const id = window.setInterval(() => {
      const snapshots = usersLatestRef.current.map((u) => {
        const live = spatialStore.getActorPosition(u.id);
        return {
          id: u.id,
          avatarId: u.avatarId,
          x: live ? live.x : u.x,
          y: live ? live.y : u.y,
          isMoving: live ? live.isMoving : u.isMoving,
        };
      });
      const nextState = stepCoupleProximityState(
        coupleEngineRef.current,
        snapshots,
        tickMs / 1000,
        Date.now(),
        Math.random()
      );
      coupleEngineRef.current = nextState;
      setActiveCoupleEvent((prev) => {
        const next = nextState.activeEvent;
        if (!prev && !next) return prev;
        if (
          prev &&
          next &&
          prev.pairKey === next.pairKey &&
          prev.interactionId === next.interactionId &&
          prev.startedAt === next.startedAt &&
          Math.abs(prev.midpointX - next.midpointX) < 1 &&
          Math.abs(prev.midpointY - next.midpointY) < 1
        ) {
          return prev;
        }
        return next;
      });
    }, tickMs);

    return () => window.clearInterval(id);
  }, [activeAvatarIdsKey, spatialStore]);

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
          if (canEditElement(matchedText.authorId, selfId, matchedText.id, editGrantId, isAdmin)) {
            onDeleteText(selectedId);
            onSelectObjectRef(null);
          } else if (canModerate) {
            onRequestDelete({ kind: 'text', id: selectedId });
          }
          return;
        }
        const matchedImg = images.find((im) => im.id === selectedId);
        if (matchedImg) {
          if (canEditElement(matchedImg.authorId, selfId, matchedImg.id, editGrantId, isAdmin)) {
            onDeleteImage(selectedId);
            onSelectObjectRef(null);
          } else if (canModerate) {
            onRequestDelete({ kind: 'image', id: selectedId });
          }
          return;
        }
        const matchedShape = shapes.find((sh) => sh.id === selectedId);
        if (matchedShape) {
          if (canEditElement(matchedShape.authorId, selfId, matchedShape.id, editGrantId, isAdmin)) {
            onDeleteShape(selectedId);
            onSelectObjectRef(null);
          } else if (canModerate) {
            onRequestDelete({ kind: 'shape', id: selectedId });
          }
          return;
        }
        const matchedBarrier = barriers.find((b) => b.id === selectedId);
        if (matchedBarrier) {
          if (canEditElement(matchedBarrier.authorId, selfId, matchedBarrier.id, editGrantId, isAdmin)) {
            onDeleteBarrier(selectedId);
            onSelectObjectRef(null);
          } else if (canModerate) {
            onRequestDelete({ kind: 'barrier', id: selectedId });
          }
          return;
        }
        if (selectedObjectRef?.kind === 'stroke') {
          const allGroupMembers = getStrokeGroupMembers(strokes, selectedId);
          const groupMembers = allGroupMembers.filter((s) =>
            canEditElement(s.authorId, selfId, s.id, editGrantId, isAdmin)
          );
          if (groupMembers.length > 0) {
            onBatchDeleteStrokes(groupMembers.map((s) => s.id));
            onSelectObjectRef(null);
          } else if (canModerate && allGroupMembers.length > 0) {
            onRequestDelete({ kind: 'stroke', id: selectedId });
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
    canModerate,
    editGrantId,
    editingTextId,
    images,
    isAdmin,
    onBatchDeleteStrokes,
    onDeleteBarrier,
    onDeleteImage,
    onDeleteShape,
    onDeleteText,
    onRequestDelete,
    onSelectObjectRef,
    selectedId,
    selectedObjectRef,
    selfId,
    shapes,
    strokes,
    texts,
  ]);

  const activeStrokePathBuilderRef = useRef(new ActiveStrokePathBuilder());
  const activeStrokeBuilderIdRef = useRef<string | null>(null);

  const updateActiveStrokeSvg = useCallback((stroke: StrokeItem | null) => {
    const pathEl = activeStrokePathRef.current;
    if (!pathEl) return;
    if (!stroke || stroke.points.length === 0) {
      activeStrokeBuilderIdRef.current = null;
      pathEl.setAttribute('d', '');
      return;
    }

    const strokeKind = stroke.tool === 'highlighter' ? 'highlighter' : 'pen';
    if (activeStrokeBuilderIdRef.current !== stroke.id) {
      activeStrokeBuilderIdRef.current = stroke.id;
      activeStrokePathBuilderRef.current.reset(strokeKind, stroke.baseWidth);
      const paint = isGradientColor(stroke.color) ? 'url(#active-stroke-grad)' : stroke.color;
      if (strokeKind === 'highlighter') {
        pathEl.setAttribute('fill', 'none');
        pathEl.setAttribute('stroke', paint);
        pathEl.setAttribute('stroke-width', String(stroke.baseWidth * 2.6));
        pathEl.setAttribute('stroke-linecap', 'round');
        pathEl.setAttribute('stroke-linejoin', 'round');
        pathEl.setAttribute('stroke-opacity', String(stroke.opacity));
        pathEl.removeAttribute('fill-opacity');
      } else {
        pathEl.setAttribute('fill', paint);
        pathEl.setAttribute('fill-opacity', String(stroke.opacity));
        pathEl.setAttribute('stroke', 'none');
      }
    }

    pathEl.setAttribute('d', activeStrokePathBuilderRef.current.update(stroke.points));
  }, []);

  useEffect(() => {
    updateActiveStrokeSvg(activeStrokeRef.current);
  }, [strokes, updateActiveStrokeSvg]);

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const liveCam = spatialStore.getLiveCamera() ?? camera;
      const rect = stageRectRef.current ?? stageRef.current?.getBoundingClientRect() ?? null;
      if (!rect) return { x: liveCam.x, y: liveCam.y };
      stageRectRef.current = rect;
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

  // Native non-passive wheel listener: resizes pixel eraser down to 1px when Eraser tool is active,
  // or smoothly zooms the world canvas otherwise (without triggering passive listener warnings).
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (tool === 'eraser' && !e.ctrlKey && !e.metaKey && onEraserSizeChange) {
        const nextSize = adjustSizeByWheel(
          eraserSize,
          e.deltaY,
          ANVA_CONFIG.roomTools.eraserMinSize,
          ANVA_CONFIG.roomTools.eraserMaxSize
        );
        if (nextSize !== eraserSize) {
          onEraserSizeChange(nextSize);
        }
        setEraserWheelBadge(nextSize);
        if (eraserWheelBadgeTimerRef.current !== null) {
          window.clearTimeout(eraserWheelBadgeTimerRef.current);
        }
        eraserWheelBadgeTimerRef.current = window.setTimeout(() => {
          setEraserWheelBadge(null);
        }, 1100);
        return;
      }
      const liveCam = spatialStore.getLiveCamera() ?? camera;
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      const nextZoom = clamp(liveCam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
      onCameraChange({ zoom: nextZoom }, true);
    };
    stageEl.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => {
      stageEl.removeEventListener('wheel', onNativeWheel);
    };
  }, [tool, eraserSize, onEraserSizeChange, spatialStore, camera, onCameraChange]);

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

    if (targetEl.closest('[data-rift-portal="true"], [data-image-control="true"], button, input, textarea')) {
      return;
    }

    const isDrawOrOverlayTool =
      tool === 'pen' ||
      tool === 'highlighter' ||
      tool === 'eraser' ||
      tool === 'text' ||
      tool === 'rect' ||
      tool === 'arrow' ||
      tool === 'barrier' ||
      tool === 'walk';

    if (!isDrawOrOverlayTool && targetEl.closest('[data-board-interactive="true"]')) {
      return;
    }

    if ((tool === 'select' || tool === 'walk') && e.button === 0) {
      const pt = toWorld(e.clientX, e.clientY);
      const stroke = [...strokes].reverse().find((item) =>
        item.tool !== 'eraser' &&
        canModerateElement(item.authorId, selfId, canModerate, isAdmin) &&
        hitTestStroke(item.points, pt.x, pt.y, 12));
      if (stroke) {
        if (tool === 'walk') return;
        onSelectObjectRef({ kind: 'stroke', id: stroke.id });
        const groupMembers = getStrokeGroupMembers(strokes, stroke.id).filter((m) =>
          canEditElement(m.authorId, selfId, m.id, editGrantId, isAdmin)
        );
        if (groupMembers.length > 0) {
          strokeGroupDragOrigRef.current = groupMembers.map((m) => ({
            id: m.id,
            points: m.points.map((point) => ({ ...point })),
          }));
          e.currentTarget.setPointerCapture(e.pointerId);
          itemDragRef.current = {
            kind: 'stroke', mode: 'move', id: stroke.id, startClientX: e.clientX, startClientY: e.clientY,
            startWorldX: pt.x, startWorldY: pt.y, origX: pt.x, origY: pt.y, origW: 0, origH: 0,
            hasMoved: false, historyPushed: false,
          };
        }
        return;
      }
    }

    const clickedImageEl = targetEl.closest<HTMLElement>('[data-board-kind="image"]');
    if (clickedImageEl && e.detail >= 2 && !['pen', 'highlighter', 'eraser'].includes(tool)) {
      return;
    }

    const wasEditingText = editingTextId !== null;
    const wasEditingTextShape = editingTextShapeId !== null;
    const hadSelection = Boolean(selectedId || inspectedImageId || openHeartPopoverId);
    onSelectObjectRef(null);
    setInspectedImageId(null);
    setOpenHeartPopoverId(null);
    setEditingTextId(null);
    setEditingTextShapeId(null);
    onSelectActor(null);

    if ((tool === 'text' && wasEditingText) || wasEditingTextShape) {
      emptyGroundTapRef.current.pending = false;
      onSelectTool?.('select');
      return;
    }

    const pt = toWorld(e.clientX, e.clientY);

    // Track repeated empty-ground clicks so clicking empty ground 3x auto-switches to Walk ("Bàn chân")
    if (
      e.button === 0 &&
      !isSpaceHeld &&
      tool !== 'walk' &&
      tool !== 'text' &&
      !wasEditingText &&
      !wasEditingTextShape &&
      !hadSelection &&
      !clickedImageEl
    ) {
      emptyGroundTapRef.current.pending = true;
      emptyGroundTapRef.current.downClientX = e.clientX;
      emptyGroundTapRef.current.downClientY = e.clientY;
      emptyGroundTapRef.current.downWorldX = pt.x;
      emptyGroundTapRef.current.downWorldY = pt.y;
    } else {
      emptyGroundTapRef.current.pending = false;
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

    const executeWalkToWorld = (dest: { x: number; y: number }) => {
      const isOutOfWorld =
        dest.x < 60 || dest.x > WORLD_WIDTH - 60 || dest.y < 60 || dest.y > WORLD_HEIGHT - 60;
      if (isOutOfWorld) {
        const key = Date.now();
        setBlockedClickMarker({ x: Math.round(dest.x), y: Math.round(dest.y), key });
        window.setTimeout(() => {
          setBlockedClickMarker((curr) => (curr && curr.key === key ? null : curr));
        }, 720);
        triggerRestrictedWarning(
          'out-of-bounds',
          undefined,
          t(
            'Vùng ngoài phạm vi 5000×5000 bị hạn chế, nhân vật không thể đi vào.',
            'Area outside 5000×5000 is restricted — characters cannot enter.'
          )
        );
        return;
      }
      const walkable = isCoordinateWalkable(dest.x, dest.y, obstacles);
      if (!walkable) {
        const key = Date.now();
        setBlockedClickMarker({ x: Math.round(dest.x), y: Math.round(dest.y), key });
        window.setTimeout(() => {
          setBlockedClickMarker((curr) => (curr && curr.key === key ? null : curr));
        }, 720);
      }
      const safeDest = findNearestWalkablePoint(dest.x, dest.y, obstacles);
      onWalkTo(safeDest.x, safeDest.y);
    };

    if (tool === 'walk') {
      executeWalkToWorld(pt);
      return;
    }

    if (tool === 'text') {
      const restricted = checkRectRestrictedPlacement(pt.x - 10, pt.y - 14, 280, 64, barriers, users, { selfId });
      if (restricted.blocked && restricted.reason) {
        triggerRestrictedWarning(restricted.reason, restricted.barrierId);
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
        emptySince: Date.now(),
        fontSize: textDefaults.fontSize,
        fontFamily: activeTextFont,
        fontWeight: textDefaults.fontWeight,
        fontStyle: textDefaults.fontStyle,
        align: textDefaults.align,
        color: color === '#EAB308' ? '#111827' : color,
        background: textDefaults.background ?? 'none',
        backgroundColor: textDefaults.backgroundColor,
        borderEnabled: Boolean(textDefaults.borderEnabled),
        borderColor: textDefaults.borderColor,
        borderWidth: textDefaults.borderWidth ?? 2,
        shadowEnabled: Boolean(textDefaults.shadowEnabled),
        opacity: 1,
        zIndex: 18,
        layerBand: activeLayerBand,
      };
      onUpsertText(newText);
      onSelectObjectRef({ kind: 'text', id });
      setEditingTextId(id);
      return;
    }

    if (tool === 'barrier') {
      // Barrier creation is temporarily locked to NOTRI / NOTRI Pro users
      return;
    }

    if (tool === 'rect' || tool === 'arrow') {
      const restricted = checkRectRestrictedPlacement(pt.x, pt.y, 4, 4, barriers, users, { selfId });
      if (restricted.blocked && restricted.reason) {
        triggerRestrictedWarning(restricted.reason, restricted.barrierId);
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      if (tool === 'rect' && activeShapeKind === 'custom' && activeCustomShapePreset === 'freeform') {
        const startPt = { x: clamp(pt.x, 0, WORLD_WIDTH), y: clamp(pt.y, 0, WORLD_HEIGHT) };
        customShapeFreehandRef.current = [startPt];
        setCustomShapeFreehandPreview([startPt]);
        return;
      }
      const presetPoints =
        tool === 'rect' && activeShapeKind === 'custom' && activeCustomShapePreset !== 'freeform'
          ? CUSTOM_SHAPE_PRESETS[activeCustomShapePreset].points.map((p) => ({ ...p }))
          : undefined;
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
        customPoints: presetPoints,
        opacity: penOpacity,
        zIndex: 14,
        layerBand: activeLayerBand,
      };
      activeShapeDraftRef.current = draft;
      setShapeDraftPreview(draft);
      return;
    }

    if (tool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isErasingRef.current = true;
      const clampedX = clamp(pt.x, 0, WORLD_WIDTH);
      const clampedY = clamp(pt.y, 0, WORLD_HEIGHT);
      updateEraserCursorDom(clampedX, clampedY, true);
      const eraserStroke: StrokeItem = {
        id: `ers_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        authorId: selfId,
        authorName: selfName,
        tool: 'eraser',
        color: '#000000',
        baseWidth: Math.max(1, eraserSize),
        opacity: 1,
        layerBand: activeLayerBand,
        points: [
          {
            x: clampedX,
            y: clampedY,
            pressure: 0.5,
            timestamp: e.timeStamp,
          },
        ],
        isPenInput: e.pointerType === 'pen',
      };
      activeEraserStrokeRef.current = eraserStroke;
      setActiveEraserPreview({ ...eraserStroke, points: [...eraserStroke.points] });
      return;
    }

    if (tool === 'pen' || tool === 'highlighter') {
      const restricted = checkRectRestrictedPlacement(pt.x - 4, pt.y - 4, 8, 8, barriers, users, { selfId });
      if (restricted.blocked && restricted.reason) {
        triggerRestrictedWarning(restricted.reason, restricted.barrierId);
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
        markerBlendMode: tool === 'highlighter' ? markerBlendMode : undefined,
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

    if (tool === 'eraser') {
      updateEraserCursorDom(pt.x, pt.y, true);
    }

    // Stranger pointer proximity check -> reveals hidden barrier briefly with >= 60s cooldown
    if (barriers.length > 0 && !panDragRef.current) {
      const nowMs = Date.now();
      for (const bar of barriers) {
        if (bar.authorId === selfId) continue;
        if (
          checkAndTriggerBarrierReveal(
            bar,
            selfId,
            pt.x,
            pt.y,
            nowMs,
            barrierRevealCooldownRef.current
          )
        ) {
          activateBarrierReveal(bar.id, nowMs);
        }
      }
    }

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

      if (drag.kind === 'stroke') {
        const groupOrig = strokeGroupDragOrigRef.current;
        if (!groupOrig || groupOrig.length === 0) return;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const entry of groupOrig) {
          for (const p of entry.points) {
            minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
            maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
          }
        }
        const dx = clamp(dwx, -minX, WORLD_WIDTH - maxX);
        const dy = clamp(dwy, -minY, WORLD_HEIGHT - maxY);
        const movedStrokes: StrokeItem[] = [];
        for (const entry of groupOrig) {
          const cur = strokes.find((item) => item.id === entry.id);
          if (!cur || !canEditElement(cur.authorId, selfId, cur.id, editGrantId, isAdmin)) continue;
          movedStrokes.push({
            ...cur,
            points: translateStrokePoints(entry.points, dx, dy),
          });
        }
        if (movedStrokes.length === 1) {
          onUpdateStroke(movedStrokes[0]);
        } else if (movedStrokes.length > 1) {
          onBatchUpdateStrokes(movedStrokes);
        }
        return;
      }

      // Helper computing raw 4-corner free resize bounds BEFORE clamping so out-of-bounds is detected
      const computeRawCornerRect = (minW: number, minH: number) => {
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

        return { x: Math.round(nextX), y: Math.round(nextY), width: Math.round(nextW), height: Math.round(nextH) };
      };

      if (drag.kind === 'text') {
        const found = texts.find((t) => t.id === drag.id);
        if (found && canEditElement(found.authorId, selfId, found.id, editGrantId, isAdmin)) {
          if (drag.mode === 'move') {
            const rawX = Math.round(drag.origX + dwx);
            const rawY = Math.round(drag.origY + dwy);
            const rawH = Math.max(48, found.fontSize * 2);
            const check = checkRectRestrictedPlacement(rawX, rawY, found.width, rawH, barriers, users, { selfId });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason, check.barrierId);
              return;
            }
            onUpsertText({ ...found, x: rawX, y: rawY });
          } else if (handle === 'e' || handle === 'w') {
            const rawRect = computeRawCornerRect(120, 48);
            const check = checkRectRestrictedPlacement(rawRect.x, rawRect.y, rawRect.width, rawRect.height, barriers, users, { selfId });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason, check.barrierId);
              return;
            }
            onUpsertText({ ...found, x: rawRect.x, width: rawRect.width });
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
            const nextX = Math.round(handle === 'nw' || handle === 'sw' ? drag.origX + (drag.origW - nextW) : drag.origX);
            const nextY = Math.round(handle === 'nw' || handle === 'ne' ? drag.origY + (drag.origH - nextH) : drag.origY);

            const check = checkRectRestrictedPlacement(nextX, nextY, nextW, nextH, barriers, users, { selfId });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason, check.barrierId);
              return;
            }
            onUpsertText({
              ...found,
              x: nextX,
              y: nextY,
              width: nextW,
              fontSize: nextFontSize,
            });
          }
        }
      } else if (drag.kind === 'image') {
        const found = images.find((im) => im.id === drag.id);
        if (found && canEditElement(found.authorId, selfId, found.id, editGrantId, isAdmin)) {
          if (drag.mode === 'move') {
            const rawX = Math.round(drag.origX + dwx);
            const rawY = Math.round(drag.origY + dwy);
            const check = checkRectRestrictedPlacement(rawX, rawY, found.width, found.height, barriers, users, { selfId });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason, check.barrierId);
              return;
            }
            onUpsertImage({ ...found, x: rawX, y: rawY });
          } else {
            const aspect = drag.origH / Math.max(1, drag.origW);
            const signX = handle === 'ne' || handle === 'se' ? 1 : -1;
            const nextW = Math.max(48, Math.round(drag.origW + signX * dwx));
            const nextH = Math.max(36, Math.round(nextW * aspect));
            const nextX = Math.round(handle === 'nw' || handle === 'sw' ? drag.origX + (drag.origW - nextW) : drag.origX);
            const nextY = Math.round(handle === 'nw' || handle === 'ne' ? drag.origY + (drag.origH - nextH) : drag.origY);
            const check = checkRectRestrictedPlacement(nextX, nextY, nextW, nextH, barriers, users, { selfId });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason, check.barrierId);
              return;
            }
            onUpsertImage({ ...found, x: nextX, y: nextY, width: nextW, height: nextH });
          }
        }
      } else if (drag.kind === 'shape') {
        const found = shapes.find((sh) => sh.id === drag.id);
        if (found && canEditElement(found.authorId, selfId, found.id, editGrantId, isAdmin)) {
          if (drag.mode === 'move') {
            const rawX = Math.round(drag.origX + dwx);
            const rawY = Math.round(drag.origY + dwy);
            const rawW = Math.abs(found.width);
            const rawH = Math.abs(found.height);
            const check = checkRectRestrictedPlacement(rawX, rawY, rawW, rawH, barriers, users, { selfId });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason, check.barrierId);
              return;
            }
            onUpsertShape({ ...found, x: rawX, y: rawY });
          } else {
            const rawRect = computeRawCornerRect(44, 44);
            const check = checkRectRestrictedPlacement(rawRect.x, rawRect.y, rawRect.width, rawRect.height, barriers, users, { selfId });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason, check.barrierId);
              return;
            }
            onUpsertShape({ ...found, ...rawRect });
          }
        }
      } else if (drag.kind === 'barrier') {
        const found = barriers.find((b) => b.id === drag.id);
        if (found && canEditElement(found.authorId, selfId, found.id, editGrantId, isAdmin)) {
          if (drag.mode === 'move') {
            const rawX = Math.round(drag.origX + dwx);
            const rawY = Math.round(drag.origY + dwy);
            const check = checkRectRestrictedPlacement(rawX, rawY, found.width, found.height, barriers, users, {
              ignoreBarriers: true,
            });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason);
              return;
            }
            onUpsertBarrier({ ...found, x: rawX, y: rawY });
          } else {
            const rawRect = computeRawCornerRect(80, 64);
            const check = checkRectRestrictedPlacement(rawRect.x, rawRect.y, rawRect.width, rawRect.height, barriers, users, {
              ignoreBarriers: true,
            });
            if (check.blocked && check.reason) {
              triggerRestrictedWarning(check.reason);
              return;
            }
            onUpsertBarrier({ ...found, ...rawRect });
          }
        }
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

    if (customShapeFreehandRef.current) {
      const cx = clamp(pt.x, 0, WORLD_WIDTH);
      const cy = clamp(pt.y, 0, WORLD_HEIGHT);
      const pts = customShapeFreehandRef.current;
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(cx - prev.x, cy - prev.y) >= 4) {
        pts.push({ x: cx, y: cy });
        setCustomShapeFreehandPreview([...pts]);
      }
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

    if (isErasingRef.current && activeEraserStrokeRef.current) {
      const nativeEvent = e.nativeEvent as PointerEvent;
      const coalesced =
        typeof nativeEvent.getCoalescedEvents === 'function'
          ? nativeEvent.getCoalescedEvents()
          : [nativeEvent];
      const events = coalesced.length > 0 ? coalesced : [nativeEvent];
      const eraserStroke = activeEraserStrokeRef.current;
      const minSpacing = Math.max(0.45, Math.min(1.2, eraserSize * 0.35));
      let added = false;

      for (const ev of events) {
        const rawPt = toWorld(ev.clientX, ev.clientY);
        const cx = clamp(rawPt.x, 0, WORLD_WIDTH);
        const cy = clamp(rawPt.y, 0, WORLD_HEIGHT);
        const prev = eraserStroke.points[eraserStroke.points.length - 1];
        if (prev && Math.hypot(cx - prev.x, cy - prev.y) < minSpacing) continue;
        eraserStroke.points.push({
          x: cx,
          y: cy,
          pressure: 0.5,
          timestamp: ev.timeStamp,
        });
        added = true;
      }
      if (added) {
        scheduleEraserPreviewSync();
      }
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
      let latestPressure = 0;
      let latestPointerType = nativeEvent.pointerType;
      let addedPoint = false;
      for (const ev of events) {
        const rawPt = toWorld(ev.clientX, ev.clientY);
        const wpt = {
          x: clamp(rawPt.x, 0, WORLD_WIDTH),
          y: clamp(rawPt.y, 0, WORLD_HEIGHT),
        };
        if (
          rawPt.x < 0 ||
          rawPt.x > WORLD_WIDTH ||
          rawPt.y < 0 ||
          rawPt.y > WORLD_HEIGHT
        ) {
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
        latestPressure = pressure;
        latestPointerType = ev.pointerType;
        addedPoint = true;
      }
      if (addedPoint) {
        onStylusTelemetry(latestPressure, latestPointerType);
        if (activeStrokeRafRef.current === null) {
          activeStrokeRafRef.current = window.requestAnimationFrame(() => {
            activeStrokeRafRef.current = null;
            if (activeStrokeRef.current) {
              updateActiveStrokeSvg(activeStrokeRef.current);
            }
          });
        }
      }
    }
  };

  const handleStagePointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    const finishedDrag = itemDragRef.current;
    panDragRef.current = null;
    setIsPanDragging(false);
    itemDragRef.current = null;
    strokeGroupDragOrigRef.current = null;

    // Evaluate repeated empty-ground tap auto-switch to Walk ("Bàn chân")
    let autoSwitchedToWalk = false;
    const tapState = emptyGroundTapRef.current;
    if (tapState.pending) {
      tapState.pending = false;
      const moveDist = e
        ? Math.hypot(e.clientX - tapState.downClientX, e.clientY - tapState.downClientY)
        : 999;
      if (moveDist <= 8) {
        const now = Date.now();
        tapState.count = now - tapState.lastAt <= 2600 ? tapState.count + 1 : 1;
        tapState.lastAt = now;
        if (tapState.count >= 3 && onSelectTool) {
          tapState.count = 0;
          autoSwitchedToWalk = true;
          onSelectTool('walk');
          const destX = tapState.downWorldX;
          const destY = tapState.downWorldY;
          const isOutOfWorld =
            destX < 60 || destX > WORLD_WIDTH - 60 || destY < 60 || destY > WORLD_HEIGHT - 60;
          if (!isOutOfWorld) {
            const safeDest = findNearestWalkablePoint(destX, destY, obstacles);
            onWalkTo(safeDest.x, safeDest.y);
          }
          onShowToast?.(
            t('Đã tự chuyển sang chế độ Bàn chân (Đi bộ)', 'Auto-switched to Walk mode')
          );
        }
      } else {
        tapState.count = 0;
      }
    }

    if (customShapeFreehandRef.current) {
      const pts = customShapeFreehandRef.current;
      customShapeFreehandRef.current = null;
      setCustomShapeFreehandPreview(null);
      if (!autoSwitchedToWalk && pts.length >= 3) {
        const built = buildCustomShapeFromWorldPoints(pts);
        if (built) {
          const restricted = checkRectRestrictedPlacement(
            built.x,
            built.y,
            built.width,
            built.height,
            barriers,
            users,
            { selfId }
          );
          if (restricted.blocked && restricted.reason) {
            triggerRestrictedWarning(restricted.reason, restricted.barrierId);
          } else {
            const clamped = clampRectToWorld(
              built.x,
              built.y,
              Math.max(44, built.width),
              Math.max(44, built.height),
              WORLD_WIDTH,
              WORLD_HEIGHT,
              44
            );
            const id = `shp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            onUpsertShape({
              id,
              authorId: selfId,
              authorName: selfName,
              kind: 'custom',
              ...clamped,
              color,
              fillMode: shapeDefaults.fillMode,
              fillColor: shapeDefaults.fillColor,
              strokeWidth: shapeDefaults.strokeWidth,
              strokeStyle: shapeDefaults.strokeStyle,
              customPoints: built.customPoints,
              opacity: penOpacity,
              zIndex: 14,
              layerBand: activeLayerBand,
            });
            onSelectObjectRef({ kind: 'shape', id });
          }
        }
      }
    }

    if (isErasingRef.current) {
      isErasingRef.current = false;
      const finishedEraser = activeEraserStrokeRef.current;
      activeEraserStrokeRef.current = null;
      setActiveEraserPreview(null);
      if (finishedEraser && finishedEraser.points.length >= 1) {
        if (isAdmin) {
          const radius = Math.max(4, finishedEraser.baseWidth / 2);
          const otherHitIds = strokes
            .filter(
              (s) =>
                s.tool !== 'eraser' &&
                s.authorId !== selfId &&
                finishedEraser.points.some((pt) => doesStrokeIntersectCircle(s, pt.x, pt.y, radius))
            )
            .map((s) => s.id);
          if (otherHitIds.length > 0) {
            onBatchDeleteStrokes(otherHitIds);
          }
        }
        if (
          doesEraserOverlapAnyDrawStroke(
            finishedEraser,
            strokes,
            (s) => s.authorId === selfId && canEditElement(s.authorId, selfId, s.id, editGrantId, isAdmin)
          )
        ) {
          onCommitStroke(finishedEraser);
        }
      }
    }

    if (finishedDrag && finishedDrag.kind === 'text' && finishedDrag.mode === 'move' && !finishedDrag.hasMoved) {
      const matched = texts.find((t) => t.id === finishedDrag.id);
      if (matched && canEditElement(matched.authorId, selfId, matched.id, editGrantId, isAdmin)) {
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
        const normX = d.width < 0 ? d.x + d.width : d.x;
        const normY = d.height < 0 ? d.y + d.height : d.y;
        const normW = Math.max(44, absW);
        const normH = Math.max(44, absH);
        const restricted = checkRectRestrictedPlacement(normX, normY, normW, normH, barriers, users, { selfId });
        if (restricted.blocked && restricted.reason) {
          triggerRestrictedWarning(restricted.reason, restricted.barrierId);
        } else if (d.kind === 'arrow' || d.kind === 'line') {
          onUpsertShape(d);
          onSelectObjectRef({ kind: 'shape', id: d.id });
        } else {
          const clamped = clampRectToWorld(
            normX,
            normY,
            normW,
            normH,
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
      if (activeStrokeRafRef.current !== null) {
        window.cancelAnimationFrame(activeStrokeRafRef.current);
        activeStrokeRafRef.current = null;
      }
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      updateActiveStrokeSvg(null);
      if (finished.points.length >= 1 && !autoSwitchedToWalk) {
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
    if (!canEditElement(authorId, selfId, id, editGrantId, isAdmin)) {
      if (canModerate) {
        onSelectObjectRef({ kind, id });
        return;
      }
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
    : tool === 'eraser'
    ? 'cursor-none'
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
      onDoubleClickCapture={(e) => {
        if ((e.target as Element).closest('[data-image-control="true"]')) return;
        const target = (e.target as Element).closest<HTMLElement>('[data-board-kind][data-board-id]');
        if (target && target.dataset.boardKind === 'image' && !['pen', 'highlighter', 'eraser'].includes(tool)) {
          const imageId = target.dataset.boardId!;
          setInspectedImageId(imageId);
          setOpenHeartPopoverId(null);
          const item = images.find((entry) => entry.id === imageId);
          if (item && canModerateElement(item.authorId, selfId, canModerate, isAdmin)) {
            e.preventDefault();
            e.stopPropagation();
            if (isAdmin) {
              onSelectObjectRef({ kind: 'image', id: imageId });
            } else {
              onDoubleSelect({ kind: 'image', id: imageId });
            }
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (['pen', 'highlighter', 'eraser', 'hand'].includes(tool)) return;
        let ref: NonNullable<SelectedObjectRef> | null = null;
        if (target) {
          const kind = target.dataset.boardKind as NonNullable<SelectedObjectRef>['kind'];
          const id = target.dataset.boardId!;
          if (kind === 'image') {
            const imgItem = images.find((entry) => entry.id === id);
            if (imgItem && canModerateBoardImage(imgItem, selfId, canModerate, isAdmin, canModerate)) {
              ref = { kind, id };
            }
          } else {
            const item = [...texts, ...shapes, ...barriers].find((entry) => entry.id === id);
            if (item && canModerateElement(item.authorId, selfId, canModerate, isAdmin)) ref = { kind, id };
          }
        } else if (!(e.target as Element).closest('[data-board-interactive="true"]')) {
          const pt = toWorld(e.clientX, e.clientY);
          const stroke = [...strokes].reverse().find((entry) => entry.tool !== 'eraser' && canModerateElement(entry.authorId, selfId, canModerate, isAdmin) && hitTestStroke(entry.points, pt.x, pt.y, 12));
          if (stroke) ref = { kind: 'stroke', id: stroke.id };
        }
        if (!ref) return;
        if (
          tool === 'select' &&
          selectedId === ref.id &&
          ref.kind === 'text' &&
          canEditElement(texts.find((item) => item.id === ref!.id)?.authorId, selfId, ref.id, editGrantId, isAdmin)
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onDoubleSelect(ref);
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDragEnter={(e) => {
        if (!onImportLocalImage) return;
        if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
        e.preventDefault();
        fileDragDepthRef.current += 1;
        setIsFileDragOver(true);
      }}
      onDragOver={(e) => {
        if (!onImportLocalImage) return;
        if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!isFileDragOver) setIsFileDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!onImportLocalImage) return;
        if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
        e.preventDefault();
        fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
        if (fileDragDepthRef.current === 0) {
          setIsFileDragOver(false);
        }
      }}
      onDrop={(e) => {
        if (!onImportLocalImage) return;
        if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
        e.preventDefault();
        fileDragDepthRef.current = 0;
        setIsFileDragOver(false);
        const rawFiles = Array.from(e.dataTransfer.files ?? []);
        const imageFiles = rawFiles.filter(
          (f) =>
            f.type.startsWith('image/') ||
            /\.(png|jpe?g|webp|gif)$/i.test(f.name || '')
        );
        if (imageFiles.length === 0) return;
        const dropPt = toWorld(e.clientX, e.clientY);
        imageFiles.slice(0, 5).forEach((file, idx) => {
          onImportLocalImage(file, {
            x: clamp(dropPt.x + idx * 28, 80, WORLD_WIDTH - 80),
            y: clamp(dropPt.y + idx * 28, 80, WORLD_HEIGHT - 80),
          });
        });
      }}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      onPointerLeave={() => {
        if (tool === 'eraser' && !isErasingRef.current) {
          updateEraserCursorDom(0, 0, false);
        }
      }}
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
        <BoardSignageStructures
          infoCenter={infoCenter}
          canEditInfoCenter={canEditInfoCenter}
          onOpenEditInfoCenter={onOpenEditInfoCenter}
        />
        <HuyNpcStation />
        <VipShopNpc />
        <PandemoniumPortal
          liveSummary={refluxLiveSummary}
          onEnter={onOpenRefluxArena}
        />

        {/* Secret Spatial Rift at bottom-right corner border (Public rooms only, stealth glitch hint) */}
        {isPublicRoom && onEnterSpatialRift && (
          <SpatialRiftPortal
            proximity={riftProximity}
            dialogOpen={riftDialogOpen}
            onToggleDialog={() => setRiftDialogOpen((prev) => !prev)}
            onConfirmEnter={() => {
              setRiftDialogOpen(false);
              const pos = spatialStore.getActorPosition(selfId);
              onEnterSpatialRift({
                x: pos
                  ? Math.max(RIFT_RETURN_MIN_X, Math.min(RIFT_RETURN_MAX_X, Math.round(pos.x)))
                  : RIFT_RETURN_DEFAULT_X,
                y: pos
                  ? Math.max(RIFT_RETURN_MIN_Y, Math.min(RIFT_RETURN_MAX_Y, Math.round(pos.y)))
                  : RIFT_RETURN_DEFAULT_Y,
              });
            }}
            onDecline={() => setRiftDialogOpen(false)}
          />
        )}

        {/* Secret RIFT Expedition Protocol Spatial Rift along bottom border 5/6 (Public rooms only) */}
        {isPublicRoom && (
          <ExpeditionRiftPortal
            proximity={expeditionRiftProximity}
            dialogOpen={expeditionRiftDialogOpen}
            onToggleDialog={() => setExpeditionRiftDialogOpen((prev) => !prev)}
            onCloseDialog={() => setExpeditionRiftDialogOpen(false)}
          />
        )}

        {/* Explicit Manual-Only Barrier Zones ("Kết giới" — Hidden by default; reveals briefly on stranger proximity with 60s cooldown) */}
        {allBarriers.map((bar) => {
          const normX = bar.width < 0 ? bar.x + bar.width : bar.x;
          const normY = bar.height < 0 ? bar.y + bar.height : bar.y;
          const normW = Math.max(8, Math.abs(bar.width));
          const normH = Math.max(8, Math.abs(bar.height));
          const isDraft = barrierDraftPreview?.id === bar.id;
          const isSelected = selectedId === bar.id;
          const isAlerted = restrictedWarning?.reason === 'barrier' && restrictedWarning.barrierId === bar.id;
          const isStrangerRevealed = Boolean(revealedBarrierUntil[bar.id] && revealedBarrierUntil[bar.id] > Date.now());
          const canDel = canEditElement(bar.authorId, selfId, bar.id, editGrantId, isAdmin);
          const canSeeAsModerator = isAdmin || (canModerate && (tool === 'select' || tool === 'eraser' || isSelected));
          const isOwnerToolVisible =
            (canDel || canModerate) &&
            (tool === 'barrier' || tool === 'select' || tool === 'eraser' || isSelected || isDraft || isAdmin);
          const isVisuallyShown = isDraft || isSelected || isAlerted || isStrangerRevealed || isOwnerToolVisible || canSeeAsModerator;
          const computedOpacity = isDraft || isSelected || isAlerted || isStrangerRevealed
            ? bar.opacity ?? 1
            : isOwnerToolVisible || canSeeAsModerator
            ? Math.min(0.55, bar.opacity ?? 1)
            : 0;
          const barInteractive =
            (canDel || canModerate) &&
            (tool === 'select' || tool === 'eraser' || tool === 'barrier' || isSelected);
          const barColor = isAlerted ? '#DC2626' : bar.color || '#2563EB';
          const ownerName =
            users.find((u) => u.id === bar.authorId)?.name || bar.authorName || t('Thành viên', 'Member');

          return (
            <div
              key={bar.id}
              data-board-kind="barrier" data-board-id={bar.id}
              data-testid={`barrier-zone-${bar.id}`}
              data-barrier-visible={isVisuallyShown ? 'true' : 'false'}
              data-barrier-revealed={isStrangerRevealed ? 'true' : 'false'}
              data-barrier-alert={isAlerted ? 'true' : undefined}
              data-board-interactive={barInteractive ? 'true' : undefined}
              data-board-object-owned={canDel ? 'true' : undefined}
              style={{
                left: normX,
                top: normY,
                width: normW,
                height: normH,
                opacity: computedOpacity,
                pointerEvents: barInteractive ? 'auto' : 'none',
                zIndex: bar.zIndex ?? 6,
                borderColor: isAlerted ? '#DC2626' : `${barColor}66`,
                backgroundColor: isAlerted ? 'rgba(220, 38, 38, 0.14)' : `${barColor}0D`,
                backgroundImage: `repeating-linear-gradient(-45deg, ${barColor}${isAlerted ? '24' : '12'} 0, ${barColor}${isAlerted ? '24' : '12'} 6px, transparent 6px, transparent 16px)`,
              }}
              onPointerDown={(e) => {
                if (!barInteractive) return;
                if (tool === 'pen' || tool === 'highlighter' || tool === 'walk' || tool === 'text' || tool === 'rect' || tool === 'arrow') {
                  return;
                }
                if (tool === 'eraser') {
                  e.stopPropagation();
                  if (canDel) onDeleteBarrier(bar.id);
                  else if (canModerate) onRequestDelete({ kind: 'barrier', id: bar.id });
                  return;
                }
                startItemDrag(e, 'barrier', 'move', bar.id, bar.authorId, normX, normY, normW, normH);
              }}
              className={`absolute transition-opacity duration-300 ${
                isAlerted
                  ? 'ring-2 ring-red-600 shadow-lg'
                  : isStrangerRevealed
                  ? 'ring-2 ring-[#2563EB]/75 shadow-lg'
                  : isSelected && (canDel || canModerate)
                  ? 'ring-2 ring-[#2563EB]/75'
                  : ''
              } ${barInteractive && (tool === 'select' || tool === 'barrier') ? 'cursor-move' : ''}`}
            >
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 border border-dashed" style={{ borderColor: barColor }}>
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

              {/* Barrier Owner Tag + Quick Admin/Owner Delete Action */}
              <div
                className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-white border font-mono-tech text-[9.5px] font-bold tracking-[0.14em] uppercase flex items-center gap-1 whitespace-nowrap shadow-xs"
                style={{ borderColor: barColor, color: barColor }}
              >
                <Lock className="h-2.5 w-2.5 shrink-0" />
                <span>{t('KẾT GIỚI', 'BARRIER')} · {ownerName}</span>
                {(isAdmin || (barInteractive && (canDel || canModerate))) && (
                  <button
                    type="button"
                    data-testid={`barrier-delete-btn-${bar.id}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canDel) onDeleteBarrier(bar.id);
                      else onRequestDelete({ kind: 'barrier', id: bar.id });
                    }}
                    aria-label={t(`Xóa kết giới của ${ownerName}`, `Delete ${ownerName}'s barrier`)}
                    title={t('Xóa kết giới', 'Delete barrier')}
                    className="pointer-events-auto ml-1 h-4 w-4 rounded-xs bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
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
              const canDel = canEditElement(conn.authorId, selfId, conn.id, editGrantId, isAdmin);
              const strokePaint = isGradientColor(conn.color)
                ? `url(#conn-grad-${conn.id})`
                : conn.color || '#2563EB';
              const sWidth = conn.strokeWidth ?? 3.5;
              const dashArray = strokeStyleToDashArray(conn.strokeStyle, sWidth);

              return (
                <g key={conn.id} data-shape-kind={conn.kind} data-board-kind="shape" data-board-id={conn.id}>
                  <g className="animate-object-frame-periodic" pointerEvents="none" aria-hidden="true">
                    <rect x={Math.min(x1, x2) - 3} y={Math.min(y1, y2) - 3} width={Math.max(6, Math.abs(x2 - x1) + 6)} height={Math.max(6, Math.abs(y2 - y1) + 6)} fill="none" stroke="#2563EB" strokeWidth={1} />
                    <text x={Math.min(x1, x2) + 4} y={Math.min(y1, y2) - 7} fill="#2563EB" fontSize={9}>{conn.kind.toUpperCase()}</text>
                  </g>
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
                      if (
                        tool === 'pen' ||
                        tool === 'highlighter' ||
                        tool === 'text' ||
                        tool === 'rect' ||
                        tool === 'arrow' ||
                        tool === 'walk' ||
                        tool === 'barrier'
                      ) {
                        return;
                      }
                      e.stopPropagation();
                      if (!canDel) {
                        if (canModerate) {
                          if (tool === 'eraser') onRequestDelete({ kind: 'shape', id: conn.id });
                          else onSelectObjectRef({ kind: 'shape', id: conn.id });
                          return;
                        }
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
            const canDel =
              canEditElement(conn.authorId, selfId, conn.id, editGrantId, isAdmin) || canModerate;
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
                      onRequestDelete({ kind: 'shape', id: conn.id });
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
          const isInspected = inspectedImageId === im.id;
          const showControls = isSelected || isInspected;
          const canDel = canEditElement(im.authorId, selfId, im.id, editGrantId, isAdmin);
          return (
            <div
              key={im.id}
              data-board-kind="image" data-board-id={im.id}
              data-board-interactive="true"
              data-board-object-owned={canDel ? 'true' : undefined}
              data-image-inspected={showControls ? 'true' : 'false'}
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
                  : isInspected && !isSelected
                  ? '1.5px solid #2563EB'
                  : undefined,
                boxShadow: im.shadowEnabled
                  ? '0 14px 32px rgba(15, 23, 42, 0.24)'
                  : undefined,
              }}
              onMouseEnter={() => {
                setHoveredImageId(im.id);
                heartShownAtRef.current.set(im.id, Date.now());
              }}
              onMouseLeave={() => {
                setHoveredImageId((curr) => (curr === im.id ? null : curr));
              }}
              onPointerDown={(e) => {
                if ((e.target as Element).closest('[data-image-control="true"]')) return;
                if (
                  tool === 'pen' ||
                  tool === 'highlighter' ||
                  tool === 'eraser' ||
                  tool === 'text' ||
                  tool === 'rect' ||
                  tool === 'arrow' ||
                  tool === 'walk' ||
                  tool === 'barrier'
                ) {
                  return;
                }
                if (tool === 'select') {
                  setInspectedImageId(im.id);
                  if (!canDel) {
                    e.stopPropagation();
                    onSelectObjectRef(canModerate ? { kind: 'image', id: im.id } : null);
                    return;
                  }
                }
                startItemDrag(e, 'image', 'move', im.id, im.authorId, im.x, im.y, im.width, im.height);
              }}
              onDoubleClick={(e) => {
                if (
                  im.isProArtwork === true &&
                  im.authorId === selfId &&
                  onEditProArtwork &&
                  (tool === 'select' || tool === 'hand')
                ) {
                  e.stopPropagation();
                  onEditProArtwork(im);
                }
              }}
              className="absolute group bg-white/95"
            >
              <TechnicalObjectFrame
                tag={(() => {
                  const authorTag =
                    im.authorHandle ||
                    (im.authorName ? `@${im.authorName.replace(/^@+/, '')}` : '@Khách');
                  if (im.isProArtwork) {
                    return im.expiresAt ? `PRO · ${authorTag} · 24h` : `PRO · ${authorTag}`;
                  }
                  return im.expiresAt ? `${authorTag} · 24h` : authorTag;
                })()}
                isSelected={isSelected}
              />
              <div
                className="w-full h-full p-1 pointer-events-none select-none"
                style={getBoardImageMaskStyle(im.mask)}
              >
                <ProtectedImageCanvas
                  src={im.src}
                  alt={im.name}
                  widthHint={Math.max(16, im.width - 8)}
                  heightHint={Math.max(16, im.height - 8)}
                  borderRadius={im.borderRadius ? Math.max(0, im.borderRadius - 2) : undefined}
                />
              </div>
              {isSelected && canDel && (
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
            const canDel = canEditElement(sh.authorId, selfId, sh.id, editGrantId, isAdmin);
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
                  data-board-kind="shape" data-board-id={sh.id}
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
                    if (
                      tool === 'pen' ||
                      tool === 'highlighter' ||
                      tool === 'text' ||
                      tool === 'rect' ||
                      tool === 'arrow' ||
                      tool === 'walk' ||
                      tool === 'barrier'
                    ) {
                      return;
                    }
                    if (tool === 'eraser') {
                      e.stopPropagation();
                      if (canDel) onDeleteShape(sh.id);
                      else if (canModerate) onRequestDelete({ kind: 'shape', id: sh.id });
                      return;
                    }
                    startItemDrag(e, 'shape', 'move', sh.id, sh.authorId, normX, normY, normW, normH);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!sh.textStyle || !canDel) return;
                    onSelectObjectRef({ kind: 'shape', id: sh.id });
                    setEditingTextShapeId(sh.id);
                  }}
                  className={`absolute ${isSelected && canDel ? 'ring-1 ring-[#2563EB]/75' : ''}`}
                >
                  <TechnicalObjectFrame tag={sh.kind} isSelected={isSelected} />
                  {sh.textStyle && (
                    editingTextShapeId === sh.id && canDel ? (
                      <textarea
                        ref={textEditorRef}
                        data-testid={`board-text-shape-editor-${sh.id}`}
                        aria-label={t('Chỉnh sửa chữ trong lớp hình', 'Edit text in shape layer')}
                        value={sh.text ?? ''}
                        rows={Math.max(1, (sh.text ?? '').split('\n').length)}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Escape') {
                            setEditingTextShapeId(null);
                            onSelectTool?.('select');
                          }
                        }}
                        onChange={(e) => onUpsertShape({ ...sh, text: e.target.value })}
                        onBlur={() => {
                          setEditingTextShapeId(null);
                          onSelectTool?.('select');
                        }}
                        style={{
                          fontSize: sh.textStyle.fontSize,
                          fontFamily: resolveBoardTextFont(sh.textStyle.fontFamily).cssFamily,
                          fontWeight: sh.textStyle.fontWeight,
                          fontStyle: sh.textStyle.fontStyle,
                          textAlign: sh.textStyle.align,
                          color: sh.textStyle.color,
                          background: sh.textStyle.background === 'custom'
                            ? sh.textStyle.backgroundColor
                            : sh.textStyle.background === 'none'
                            ? 'transparent'
                            : sh.textStyle.background === 'yellow'
                            ? '#FEF08A'
                            : sh.textStyle.background === 'blue'
                            ? '#EFF6FF'
                            : sh.textStyle.background === 'dark'
                            ? '#111827'
                            : '#FFFFFF',
                        }}
                        className="relative z-10 h-full w-full resize-none px-3 py-2 leading-snug focus:outline-none"
                      />
                    ) : (
                      (() => {
                        const ts = sh.textStyle!;
                        const shapeTextContent = sh.text || t('Nhấp đúp để nhập chữ', 'Double-click to edit text');
                        const hasGradFill = Boolean(sh.text && isGradientColor(ts.color));
                        const hasOutline = Boolean(sh.text && ts.borderEnabled && (ts.borderWidth ?? 2) > 0);
                        const outlineColor = ts.borderColor || '#2563EB';
                        const outlinePx = Math.max(1, Math.min(12, ts.borderWidth ?? 2));
                        const hasGradOutline = hasOutline && isGradientColor(outlineColor);
                        return (
                          <div
                            data-testid={`board-text-shape-${sh.id}`}
                            style={{
                              fontSize: ts.fontSize,
                              fontFamily: resolveBoardTextFont(ts.fontFamily).cssFamily,
                              fontWeight: ts.fontWeight,
                              fontStyle: ts.fontStyle,
                              textAlign: ts.align,
                              background:
                                ts.background === 'custom'
                                  ? ts.backgroundColor
                                  : ts.background === 'none'
                                  ? 'transparent'
                                  : ts.background === 'yellow'
                                  ? '#FEF08A'
                                  : ts.background === 'blue'
                                  ? '#EFF6FF'
                                  : ts.background === 'dark'
                                  ? '#111827'
                                  : '#FFFFFF',
                              borderRadius: ts.borderRadius ? `${ts.borderRadius}px` : undefined,
                            }}
                            className="relative z-10 flex h-full w-full items-center whitespace-pre-wrap break-words px-3 py-2 leading-snug"
                          >
                            <div
                              className="relative w-full"
                              style={{
                                filter: ts.shadowEnabled
                                  ? 'drop-shadow(0 3px 8px rgba(15, 23, 42, 0.36))'
                                  : undefined,
                              }}
                            >
                              {hasOutline && (
                                <span
                                  aria-hidden="true"
                                  data-testid={`board-text-shape-outline-${sh.id}`}
                                  className="pointer-events-none select-none absolute inset-0 whitespace-pre-wrap break-words leading-snug"
                                  style={
                                    hasGradOutline
                                      ? {
                                          backgroundImage: outlineColor,
                                          WebkitBackgroundClip: 'text',
                                          backgroundClip: 'text',
                                          color: 'transparent',
                                          WebkitTextFillColor: 'transparent',
                                          WebkitTextStroke: `${outlinePx * 2}px transparent`,
                                          paintOrder: 'stroke fill',
                                        }
                                      : {
                                          color: outlineColor,
                                          WebkitTextStroke: `${outlinePx * 2}px ${outlineColor}`,
                                          paintOrder: 'stroke fill',
                                        }
                                  }
                                >
                                  {shapeTextContent}
                                </span>
                              )}
                              <span
                                className="relative z-[1] block whitespace-pre-wrap break-words leading-snug"
                                style={
                                  hasGradFill
                                    ? {
                                        backgroundImage: ts.color,
                                        WebkitBackgroundClip: 'text',
                                        backgroundClip: 'text',
                                        WebkitTextFillColor: 'transparent',
                                      }
                                    : { color: sh.text ? ts.color : '#94A3B8' }
                                }
                              >
                                {shapeTextContent}
                              </span>
                            </div>
                          </div>
                        );
                      })()
                    )
                  )}
                  {!sh.textStyle && (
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
                    {sh.kind === 'custom' && (
                      <polygon
                        points={getCustomShapePoints(sh.customPoints)
                          .map((p) => `${p.x},${p.y}`)
                          .join(' ')}
                        fill={svgFill}
                        stroke={svgStroke}
                        strokeWidth={strokeThick}
                        strokeDasharray={dashArray}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>
                  )}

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
                  data-board-kind="shape" data-board-id={sh.id}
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
                  if (
                    tool === 'pen' ||
                    tool === 'highlighter' ||
                    tool === 'text' ||
                    tool === 'rect' ||
                    tool === 'arrow' ||
                    tool === 'walk' ||
                    tool === 'barrier'
                  ) {
                    return;
                  }
                  startItemDrag(e, 'shape', 'move', sh.id, sh.authorId, sh.x, sh.y, sh.width, sh.height);
                }}
                className={`absolute p-3 flex flex-col ${isSelected && canDel ? 'ring-1 ring-[#2563EB]/80' : ''}`}
              >
                <TechnicalObjectFrame tag={sh.kind} isSelected={isSelected} />
                <textarea
                  value={sh.text ?? ''}
                  readOnly={!canDel}
                  placeholder={t('Nhập nội dung...', 'Type here...')}
                  onPointerDown={(e) => e.stopPropagation()}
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
          <CommittedVectorStrokes strokes={strokes} activeEraserStroke={activeEraserPreview} />
          <path ref={activeStrokePathRef} d="" />
          {customShapeFreehandPreview && customShapeFreehandPreview.length >= 2 && (
            <g data-testid="custom-shape-freehand-preview">
              <polygon
                points={customShapeFreehandPreview.map((p) => `${p.x},${p.y}`).join(' ')}
                fill={
                  shapeDefaults.fillMode === 'none'
                    ? 'none'
                    : isGradientColor(shapeDefaults.fillColor)
                    ? 'rgba(37,99,235,0.16)'
                    : shapeDefaults.fillColor
                }
                fillOpacity={0.35}
                stroke={isGradientColor(color) ? '#2563EB' : color}
                strokeWidth={Math.max(1.5, shapeDefaults.strokeWidth || 2)}
                strokeDasharray="6 4"
                strokeLinejoin="round"
              />
            </g>
          )}
        </svg>

        {/* Stage 3: Unified Selection Bounding Box for Auto-Grouped Strokes + Community Vote-Delete */}
        {selectedStrokeGroupBounds && selectedStrokeGroup.length > 0 && (() => {
          const canDeleteGroup =
            canModerate ||
            selectedStrokeGroup.some((s) =>
              canEditElement(s.authorId, selfId, s.id, editGrantId, isAdmin)
            );
          const groupId =
            selectedStrokeGroup[0].groupId || `grp_${selectedStrokeGroup[0].id}`;
          const groupMod = strokeGroupModerations[groupId];
          const isSelfVotedDelete = Boolean(groupMod?.deleteVoterIds?.includes(selfId));
          const deleteVoteCount =
            groupMod?.deleteVoteCount ?? groupMod?.deleteVoterIds?.length ?? 0;
          const deleteVotePct = Math.round((groupMod?.deleteVoteRatio ?? 0) * 100);
          const countdownRemainingSec =
            groupMod?.deleteCountdownEndsAt != null
              ? Math.max(0, Math.ceil((groupMod.deleteCountdownEndsAt - countdownTick) / 1000))
              : null;
          const pad = 8;
          return (
            <div
              data-testid="selected-stroke-group-box"
              data-group-id={groupId}
              data-group-count={selectedStrokeGroup.length}
              data-board-interactive="true"
              className={`absolute pointer-events-none border-2 border-dashed z-[25] ${
                countdownRemainingSec !== null
                  ? 'border-red-500 bg-red-500/5'
                  : 'border-[#2563EB] bg-[#2563EB]/5'
              }`}
              style={{
                left: selectedStrokeGroupBounds.minX - pad,
                top: selectedStrokeGroupBounds.minY - pad,
                width: selectedStrokeGroupBounds.width + pad * 2,
                height: selectedStrokeGroupBounds.height + pad * 2,
              }}
            >
              <div className="absolute -top-7 left-0 flex items-center gap-1 pointer-events-auto">
                <span className="px-1.5 py-0.5 bg-[#2563EB] text-white font-mono-tech text-[9.5px] font-bold uppercase whitespace-nowrap shadow-sm">
                  {selectedStrokeGroup.length > 1
                    ? t(`NHÓM · ${selectedStrokeGroup.length} NÉT`, `GROUP · ${selectedStrokeGroup.length} STROKES`)
                    : t('NÉT VẼ', 'STROKE')}
                </span>
                {canDeleteGroup && (
                  <button
                    type="button"
                    data-testid="stroke-group-delete-btn"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      const ids = selectedStrokeGroup
                        .filter((s) => canEditElement(s.authorId, selfId, s.id, editGrantId, isAdmin))
                        .map((s) => s.id);
                      if (ids.length > 0) {
                        onBatchDeleteStrokes(ids);
                        onSelectObjectRef(null);
                      } else if (canModerate && selectedStrokeGroup[0]) {
                        onRequestDelete({ kind: 'stroke', id: selectedStrokeGroup[0].id });
                      }
                    }}
                    aria-label={t('Xóa nhóm nét đã chọn', 'Delete selected stroke group')}
                    title={t('Xóa nhóm nét (Delete)', 'Delete stroke group (Delete)')}
                    className="h-5 w-5 flex items-center justify-center bg-white border border-red-200 text-red-600 hover:bg-red-600 hover:text-white shadow-sm transition-colors"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  data-testid="stroke-group-delete-vote-btn"
                  data-delete-voted={isSelfVotedDelete ? 'true' : 'false'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleStrokeGroupDeleteVote(groupId);
                  }}
                  aria-pressed={isSelfVotedDelete}
                  aria-label={
                    isSelfVotedDelete
                      ? t('Rút phiếu xóa nhóm nét vẽ', 'Withdraw delete vote for stroke group')
                      : t('Bình chọn xóa nhóm nét vẽ', 'Vote to delete stroke group')
                  }
                  title={
                    isSelfVotedDelete
                      ? t('Bấm để rút phiếu xóa nhóm nét', 'Click to withdraw delete vote')
                      : t(
                          'Bình chọn xóa nhóm nét vẽ (cần >=3 người, >70% để xóa sau 60s · NOTRI = 2 phiếu)',
                          'Vote to delete stroke group (>=3 members, >70% deletes after 60s · NOTRI = 2 votes)'
                        )
                  }
                  className={`h-5 px-1.5 flex items-center gap-1 border shadow-sm text-[10px] font-semibold transition-colors tabular-nums whitespace-nowrap ${
                    isSelfVotedDelete
                      ? 'bg-red-600 border-red-700 text-white hover:bg-red-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-300 hover:bg-red-50'
                  }`}
                >
                  <Trash2 className="h-3 w-3 shrink-0" />
                  <span>
                    {deleteVoteCount > 0 ? `${deleteVotePct}%` : t('Vote xóa', 'Vote')}
                  </span>
                </button>
                {countdownRemainingSec !== null && (
                  <span
                    data-testid="stroke-group-delete-countdown"
                    className="h-5 px-1.5 bg-red-600 text-white font-mono-tech text-[10px] font-bold flex items-center whitespace-nowrap shadow-sm tabular-nums"
                  >
                    {t(`Xóa sau ${countdownRemainingSec}s`, `Deletes in ${countdownRemainingSec}s`)}
                  </span>
                )}
              </div>
            </div>
          );
        })()}

        {/* Zero-Re-Render Pixel-by-Pixel Eraser Brush Ring Indicator (accurate down to 1px) */}
        <div
          ref={eraserCursorRef}
          data-testid="eraser-cursor-ring"
          data-eraser-size={eraserSize}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 will-change-transform rounded-full border-[1.5px] border-[#111827] bg-white/30 shadow-[0_0_0_1px_rgba(255,255,255,0.9)] z-[2950]"
          style={{
            width: Math.max(4, eraserSize),
            height: Math.max(4, eraserSize),
            opacity: 0,
            display: tool === 'eraser' ? 'block' : 'none',
          }}
        />

        {/* Canva-Style Collaborative Rich Text Boxes (Categorized Fonts, Gradient Text, 4-Corner Diagonal Scaling) */}
        {texts.map((item) => {
          const isSelected = selectedId === item.id;
          const canEdit = canEditElement(item.authorId, selfId, item.id, editGrantId, isAdmin);
          const isEditing = editingTextId === item.id && canEdit;
          const fontOption = resolveBoardTextFont(item.fontFamily);
          const fontClass = fontOption.className;
          const hasGradientText = isGradientColor(item.color);
          const hasTextOutline = Boolean(item.borderEnabled && (item.borderWidth ?? 2) > 0);
          const outlineColor = item.borderColor || '#2563EB';
          const outlinePx = Math.max(1, Math.min(12, item.borderWidth ?? 2));
          const hasGradientOutline = hasTextOutline && isGradientColor(outlineColor);
          const resolvedZ = resolveObjectZIndex(item.zIndex ?? 18, item.layerBand);
          const approxHeight = Math.max(48, item.fontSize * 2.1);

          return (
            <div
              key={item.id}
              data-board-kind="text" data-board-id={item.id}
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
                boxShadow:
                  item.background !== 'none'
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
                setEditingTextId(item.id);
              }}
              className={`absolute px-3 py-2 transition-shadow ${TEXT_BG_STYLES[item.background] ?? ''} ${
                isSelected && canEdit ? 'ring-1 ring-[#2563EB]/80' : ''
              }`}
            >
              <TechnicalObjectFrame tag="TEXT" isSelected={isSelected} />

              {isEditing ? (
                <textarea
                  ref={textEditorRef}
                  data-testid="board-text-editor"
                  aria-label={t('Chỉnh sửa nội dung chữ trên bảng', 'Edit board text')}
                  placeholder={t('Nhập nội dung', 'Type text')}
                  value={item.text}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Escape') {
                      setEditingTextId(null);
                      onSelectTool?.('select');
                    }
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    onUpsertText({
                      ...item,
                      text: nextVal,
                      emptySince: syncTextEmptyTimestamp(nextVal, item.emptySince, Date.now()),
                    });
                  }}
                  onBlur={() => {
                    setEditingTextId(null);
                    onSelectTool?.('select');
                  }}
                  rows={Math.max(1, (item.text || '').split('\n').length)}
                  style={{
                    fontSize: item.fontSize,
                    fontFamily: fontOption.cssFamily,
                    color: hasGradientText ? extractPrimaryHex(item.color, '#2563EB') : item.color,
                    textAlign: item.align,
                    WebkitTextStroke: hasTextOutline
                      ? `${outlinePx}px ${extractPrimaryHex(outlineColor, '#2563EB')}`
                      : undefined,
                    paintOrder: hasTextOutline ? 'stroke fill' : undefined,
                    filter: item.shadowEnabled
                      ? 'drop-shadow(0 2px 6px rgba(15, 23, 42, 0.32))'
                      : undefined,
                  }}
                  className={`w-full resize-none bg-transparent leading-snug select-text focus:outline-none placeholder:text-slate-400 ${fontClass} ${
                    item.fontWeight === 'bold' ? 'font-bold' : 'font-normal'
                  } ${item.fontStyle === 'italic' ? 'italic' : ''}`}
                />
              ) : (
                <div
                  onPointerDown={(e) => {
                    if (
                      tool === 'pen' ||
                      tool === 'highlighter' ||
                      tool === 'text' ||
                      tool === 'rect' ||
                      tool === 'arrow' ||
                      tool === 'walk' ||
                      tool === 'barrier'
                    ) {
                      return;
                    }
                    if (tool === 'eraser') {
                      e.stopPropagation();
                      if (canEdit) onDeleteText(item.id);
                      else if (canModerate) onRequestDelete({ kind: 'text', id: item.id });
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
                  style={{
                    fontSize: item.fontSize,
                    fontFamily: fontOption.cssFamily,
                    textAlign: item.align,
                    filter: item.shadowEnabled
                      ? 'drop-shadow(0 3px 8px rgba(15, 23, 42, 0.36))'
                      : undefined,
                  }}
                  className={`relative whitespace-pre-wrap break-words leading-snug min-h-[1.4em] ${
                    canEdit ? 'cursor-text' : 'cursor-default'
                  } ${fontClass} ${
                    item.fontWeight === 'bold' ? 'font-bold' : 'font-normal'
                  } ${item.fontStyle === 'italic' ? 'italic' : ''}`}
                >
                  {hasTextOutline && item.text && (
                    <span
                      aria-hidden="true"
                      data-testid={`board-text-outline-${item.id}`}
                      className="pointer-events-none select-none absolute inset-0 whitespace-pre-wrap break-words leading-snug"
                      style={
                        hasGradientOutline
                          ? {
                              backgroundImage: outlineColor,
                              WebkitBackgroundClip: 'text',
                              backgroundClip: 'text',
                              color: 'transparent',
                              WebkitTextFillColor: 'transparent',
                              WebkitTextStroke: `${outlinePx * 2}px transparent`,
                              paintOrder: 'stroke fill',
                            }
                          : {
                              color: outlineColor,
                              WebkitTextStroke: `${outlinePx * 2}px ${outlineColor}`,
                              paintOrder: 'stroke fill',
                            }
                      }
                    >
                      {item.text}
                    </span>
                  )}
                  <span
                    className="relative z-[1] block whitespace-pre-wrap break-words leading-snug"
                    style={
                      hasGradientText && item.text
                        ? {
                            backgroundImage: item.color,
                            WebkitBackgroundClip: 'text',
                            backgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                          }
                        : {
                            color: item.text ? item.color : '#94A3B8',
                          }
                    }
                  >
                    {item.text || t('Nhập nội dung', 'Type text')}
                  </span>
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

        {/* Remote Collaborator Cursors (Strictly mutual opt-in — hidden by default) */}
        {showRemoteCursors &&
          users
            .filter((u) => u.id !== selfId)
            .map((u) => (
              <div
                key={`cursor_${u.id}`}
                data-testid={`remote-cursor-${u.id}`}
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

        {/* 2.5D Y-Sorted Anime Chibi & Bean Companions (Respects Character Layer Mode; hides users currently inside Spatial Rift) */}
        {users
          .filter((u) => !u.inRift)
          .map((u) => {
          const isCouplePartner =
            activeCoupleEvent &&
            (activeCoupleEvent.maleUserId === u.id || activeCoupleEvent.femaleUserId === u.id);
          const partnerId = isCouplePartner
            ? activeCoupleEvent.maleUserId === u.id
              ? activeCoupleEvent.femaleUserId
              : activeCoupleEvent.maleUserId
            : null;
          const partnerLive = partnerId
            ? spatialStore.getActorPosition(partnerId) ?? users.find((p) => p.id === partnerId)
            : null;
          return (
            <ChibiAnimeActor
              onOpenPlayerMenu={onOpenPlayerMenu}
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
              easterCelebration={easterCelebrations?.[u.id] ?? null}
              activeChatBubble={activeChatBubbles[u.id] ?? null}
              activeCoupleEvent={isCouplePartner ? activeCoupleEvent : null}
              couplePartnerX={partnerLive ? partnerLive.x : null}
              onSelectActor={(id) => onSelectActor(selectedActorId === id ? null : id)}
              onToggleTarget={onToggleTargetUser}
              onSpectateProUser={onSpectateProUser}
            />
          );
        })}

        {/* Secret Tiêu Dật ❤️ Main Nữ Romantic Midpoint Interaction FX */}
        {activeCoupleEvent && (() => {
          const meta = getCoupleInteractionMeta(activeCoupleEvent.interactionId);
          const coupleArtSrc =
            cutoutSprites[COUPLE_EMBRACE_SPRITE] ??
            getCachedTransparentSpriteUrl(COUPLE_EMBRACE_SPRITE) ??
            COUPLE_EMBRACE_SPRITE;
          return (
            <div
              key={`${activeCoupleEvent.pairKey}_${activeCoupleEvent.startedAt}`}
              data-testid="secret-couple-fx"
              data-couple-interaction={activeCoupleEvent.interactionId}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 flex flex-col items-center"
              style={{
                transform: `translate3d(${activeCoupleEvent.midpointX}px, ${activeCoupleEvent.midpointY - 12}px, 0) translate(-50%, -100%)`,
                zIndex: Math.max(10, computeDepthZIndex(activeCoupleEvent.midpointY) + characterLayerOffset + 40),
              }}
            >
              {/* Secret poetic label floating gently above the couple */}
              <div
                className="animate-couple-fx-float mb-2 px-2.5 py-0.5 bg-white/95 border border-indigo-200 shadow-md flex items-center gap-1.5 whitespace-nowrap"
                style={{ color: meta.accentColor }}
              >
                <span className="text-[11px] font-display font-bold tracking-tight">
                  ✦ {t(meta.labelVi, meta.labelEn)}
                </span>
              </div>

              {/* Dedicated 2D Chibi Couple Vignette during Warm Embrace / Forehead Kiss */}
              {meta.showsCoupleIllustration ? (
                <div className="animate-couple-vignette-pop relative w-28 h-28 flex items-center justify-center">
                  <div
                    className="absolute inset-1 rounded-full blur-md opacity-45"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(244,114,182,0.55) 0%, rgba(129,140,248,0.4) 65%, transparent 100%)',
                    }}
                  />
                  <img
                    src={coupleArtSrc}
                    alt=""
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="relative z-10 w-24 h-24 object-contain drop-shadow-[0_6px_14px_rgba(79,70,229,0.28)]"
                  />
                </div>
              ) : (
                /* Romantic SVG center VFX tailored to each of the other 5 secret animations */
                <div className="animate-couple-fx-float relative w-32 h-20 flex items-center justify-center">
                  {activeCoupleEvent.interactionId === 'coupleIrisGift' ? (
                    <svg width="52" height="52" viewBox="0 0 52 52" fill="none" className="animate-couple-iris-drift">
                      <path d="M26 7C31 13 31 20 26 26C21 20 21 13 26 7Z" fill="#6366F1" stroke="#1E1B4B" strokeWidth="2" />
                      <path d="M26 26C19 22 12 24 11 30C17 32 22 30 26 26Z" fill="#818CF8" stroke="#1E1B4B" strokeWidth="2" />
                      <path d="M26 26C33 22 40 24 41 30C35 32 30 30 26 26Z" fill="#818CF8" stroke="#1E1B4B" strokeWidth="2" />
                      <path d="M26 26V45" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" />
                      <circle cx="40" cy="14" r="3" fill="#FDE047" />
                      <circle cx="13" cy="16" r="2.2" fill="#F472B6" />
                    </svg>
                  ) : activeCoupleEvent.interactionId === 'coupleHoldHands' ? (
                    <svg width="88" height="36" viewBox="0 0 88 36" fill="none">
                      <path
                        d="M8 22C22 10 34 26 44 16C54 26 66 10 80 22"
                        stroke="#F472B6"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeDasharray="4 4"
                      />
                      <path
                        d="M44 26S35 20.5 35 15.2C35 12.6 37 10.8 39.4 10.8C41 10.8 42.6 11.7 44 13.1C45.4 11.7 47 10.8 48.6 10.8C51 10.8 53 12.6 53 15.2C53 20.5 44 26 44 26Z"
                        fill="#FB7185"
                        stroke="#2D2424"
                        strokeWidth="1.8"
                      />
                    </svg>
                  ) : (
                    <svg width="72" height="44" viewBox="0 0 72 44" fill="none">
                      <path
                        d="M36 33S25 25.8 25 18.8C25 15.5 27.6 13 30.8 13C32.8 13 34.7 14.1 36 15.8C37.3 14.1 39.2 13 41.2 13C44.4 13 47 15.5 47 18.8C47 25.8 36 33 36 33Z"
                        fill={meta.accentColor}
                        stroke="#2D2424"
                        strokeWidth="2"
                      />
                      <path d="M14 14L16 18L20 20L16 22L14 26L12 22L8 20L12 18L14 14Z" fill="#FDE047" />
                      <path d="M58 10L59.8 13.5L63.5 15.2L59.8 17L58 20.5L56.2 17L52.5 15.2L56.2 13.5L58 10Z" fill="#A5B4FC" />
                    </svg>
                  )}
                </div>
              )}

              {/* Swirling ground glow ring uniting both characters */}
              <div
                className="w-36 h-7 rounded-full border border-indigo-300/65 opacity-75"
                style={{
                  background:
                    'radial-gradient(ellipse at 50% 50%, rgba(244,114,182,0.28) 0%, rgba(129,140,248,0.22) 55%, rgba(255,255,255,0) 100%)',
                }}
              />
            </div>
          );
        })()}

        {/* Stage 4 Image Interaction HUD Layer (always above Chibis & Info Center plinths, zero occlusion) */}
        {images.map((im) => {
          const isSelected = selectedId === im.id;
          const isInspected = inspectedImageId === im.id;
          const showControls = isSelected || isInspected;
          const interaction = imageInteractions[im.id];
          const hearts = interaction?.hearts ?? [];
          const heartCount = hearts.length;
          const isSelfHearted = hearts.some((h) => h.userId === selfId);
          const isImmune = Boolean(interaction?.isImmune);
          const heartTier = resolveHeartBlueTier(heartCount, isSelfHearted, isImmune);
          const heartHex = getHeartBlueHex(heartTier);
          const deleteVoterIds = interaction?.deleteVoterIds ?? [];
          const deleteVoteCount = interaction?.deleteVoteCount ?? deleteVoterIds.length;
          const isSelfVotedDelete = deleteVoterIds.includes(selfId);
          const deleteVotePct =
            interaction && interaction.roomMemberCount > 0
              ? Math.round(interaction.deleteVoteRatio * 100)
              : 0;
          const countdownEndsAt = interaction?.deleteCountdownEndsAt ?? null;
          const countdownSec =
            countdownEndsAt !== null
              ? Math.max(0, Math.ceil((countdownEndsAt - countdownTick) / 1000))
              : null;
          const isSelfReported = Boolean(interaction?.reportedByIds?.includes(selfId));
          const isHeartPopoverOpen = openHeartPopoverId === im.id;
          const isChibiNearby = nearbyImageIds.has(im.id);
          const isAnyChibiNearby = anyNearbyImageIds.has(im.id);
          const isHovered = hoveredImageId === im.id;
          const heartShownAt = heartShownAtRef.current.get(im.id) ?? heartVisibilityTick;
          const heartHideDurationMs =
            heartCount >= HEART_POPULAR_THRESHOLD
              ? HEART_BADGE_POPULAR_HIDE_MS
              : HEART_BADGE_NORMAL_HIDE_MS;
          const showHeartBadge =
            isAnyChibiNearby ||
            showControls ||
            isHeartPopoverOpen ||
            isHovered ||
            heartVisibilityTick - heartShownAt < heartHideDurationMs;
          const showDeleteVoteBtn = showControls || deleteVoteCount > 0 || countdownSec !== null;

          const heartBadgeStyle: React.CSSProperties =
            heartTier === 'immune'
              ? {
                  backgroundColor: heartHex,
                  borderColor: heartHex,
                  color: '#FFFFFF',
                }
              : heartTier === 'active'
              ? {
                  backgroundColor: 'rgba(239, 246, 255, 0.96)',
                  borderColor: heartHex,
                  color: heartHex,
                }
              : {
                  backgroundColor: 'rgba(255, 255, 255, 0.94)',
                  borderColor: 'rgba(96, 165, 250, 0.6)',
                  color: heartHex,
                };

          return (
            <div
              key={`img_hud_${im.id}`}
              style={{
                left: im.x,
                top: im.y,
                width: im.width,
                height: im.height,
                zIndex: isHeartPopoverOpen ? 6400 : 6200,
              }}
              className="absolute pointer-events-none"
            >
              {/* Active 60s Delete-Vote Countdown Banner */}
              {countdownSec !== null && (
                <div
                  data-image-control="true"
                  data-testid={`image-delete-countdown-${im.id}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-2 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-600 text-white text-[11px] font-semibold shadow-lg whitespace-nowrap tabular-nums"
                >
                  <Trash2 className="w-3 h-3 shrink-0" />
                  <span>
                    {t(`Xóa ảnh sau ${countdownSec}s`, `Deleting in ${countdownSec}s`)}
                  </span>
                </div>
              )}

              {/* Author-Only Quick Action: Click to Continue Drawing Exported Pro Artwork */}
              {im.isProArtwork === true && im.authorId === selfId && onEditProArtwork && (
                <button
                  type="button"
                  data-image-control="true"
                  data-testid={`pro-artwork-continue-${im.id}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditProArtwork(im);
                  }}
                  title={t('Bấm để mở lại Anva Studio và vẽ tiếp tranh này', 'Click to reopen this artwork in Anva Studio')}
                  aria-label={t(`Vẽ tiếp tranh Anva Studio ${im.name || ''}`.trim(), `Continue drawing Anva Studio artwork ${im.name || ''}`.trim())}
                  className="pointer-events-auto absolute right-2 top-2 h-7 px-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white border border-[#1D4ED8] shadow-md flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors"
                >
                  <PenTool className="w-3 h-3 shrink-0" />
                  <span>{t('Vẽ tiếp', 'Continue')}</span>
                </button>
              )}

              {/* Admin / Private Host Quick Delete Button on Inspected/Selected Image */}
              {(isAdmin || canModerate) && showControls && im.authorId !== selfId && (
                <button
                  type="button"
                  data-image-control="true"
                  data-testid={`image-mod-delete-btn-${im.id}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isAdmin) onDeleteImage(im.id);
                    else onRequestDelete({ kind: 'image', id: im.id });
                  }}
                  aria-label={t(`Xóa hình ảnh ${im.name || ''}`.trim(), `Delete image ${im.name || ''}`.trim())}
                  title={
                    isAdmin
                      ? t('Xóa hình ảnh (Quản trị viên)', 'Delete image (Admin)')
                      : t('Xóa hình ảnh (Chủ phòng riêng)', 'Delete image (Private Room Host)')
                  }
                  className="pointer-events-auto absolute left-2 top-2 h-7 px-2 bg-red-600 hover:bg-red-700 text-white border border-red-700 rounded-md shadow-md flex items-center gap-1 text-[11px] font-semibold transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('Xóa', 'Delete')}</span>
                </button>
              )}

              {/* Chibi Proximity Floating Heart Action */}
              {isChibiNearby && (
                <button
                  type="button"
                  data-image-control="true"
                  data-testid={`image-proximity-heart-${im.id}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleImageHeart(im.id);
                  }}
                  aria-label={
                    isSelfHearted
                      ? t(`Bỏ thả tim ${im.name || 'hình ảnh'}`, `Remove heart from ${im.name || 'image'}`)
                      : t(`Thả tim ${im.name || 'hình ảnh'}`, `Heart ${im.name || 'image'}`)
                  }
                  style={{
                    borderColor: heartHex,
                    color: heartTier === 'immune' ? '#FFFFFF' : heartHex,
                    backgroundColor: heartTier === 'immune' ? heartHex : 'rgba(255, 255, 255, 0.97)',
                  }}
                  className="pointer-events-auto absolute left-1/2 -translate-x-1/2 -bottom-9 h-7 px-2.5 rounded-md border shadow-md flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap transition-transform hover:scale-105"
                >
                  <Heart
                    className="w-3.5 h-3.5 shrink-0"
                    fill={isSelfHearted || isImmune ? 'currentColor' : 'none'}
                  />
                  <span>
                    {isSelfHearted ? t('Đã thả tim', 'Hearted') : t('Thả tim', 'Heart')}
                  </span>
                </button>
              )}

              {/* Bottom-Left Controls: Auto-Hiding 3-Shade Anva Blue Heart Counter (30s / 120s for >=50 hearts; reappears when anyone approaches) + Delete Vote Button */}
              <div
                data-image-control="true"
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute left-2 bottom-2 flex items-center gap-1.5"
              >
                <div
                  className={`relative transition-opacity duration-300 ${
                    showHeartBadge ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <div
                    data-testid={`image-heart-badge-${im.id}`}
                    data-heart-tier={heartTier}
                    data-heart-hex={heartHex}
                    data-heart-visible={showHeartBadge ? 'true' : 'false'}
                    style={heartBadgeStyle}
                    className="h-7 rounded-md border shadow-sm flex items-center overflow-hidden backdrop-blur-xs transition-colors"
                  >
                    <button
                      type="button"
                      data-testid={`image-heart-toggle-${im.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        heartShownAtRef.current.set(im.id, Date.now());
                        onToggleImageHeart(im.id);
                      }}
                      aria-label={
                        isSelfHearted
                          ? t(`Bỏ thả tim ảnh ${im.name || ''}`.trim(), `Unheart image ${im.name || ''}`.trim())
                          : t(`Thả tim ảnh ${im.name || ''}`.trim(), `Heart image ${im.name || ''}`.trim())
                      }
                      aria-pressed={isSelfHearted}
                      title={
                        isImmune
                          ? t('Ảnh phổ biến (>=50% tim) — Miễn nhiễm xóa', 'Popular image (>=50% hearts) — Delete immune')
                          : isSelfHearted
                          ? t('Bấm để bỏ thả tim', 'Click to remove heart')
                          : t('Thả tim cho hình ảnh', 'Heart this image')
                      }
                      className="h-full pl-2 pr-1.5 flex items-center justify-center hover:opacity-85 transition-opacity"
                    >
                      <Heart
                        className="w-3.5 h-3.5 shrink-0"
                        fill={isSelfHearted || heartTier === 'immune' ? 'currentColor' : 'none'}
                      />
                    </button>
                    <button
                      type="button"
                      data-testid={`image-heart-count-${im.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenHeartPopoverId((prev) => (prev === im.id ? null : im.id));
                      }}
                      aria-label={t(
                        `Xem danh sách ${heartCount} người đã thả tim`,
                        `View ${heartCount} members who hearted`
                      )}
                      aria-expanded={isHeartPopoverOpen}
                      className={`h-full pr-2 pl-1 text-[11px] font-semibold tabular-nums flex items-center gap-1 border-l ${
                        heartTier === 'immune'
                          ? 'border-white/25 hover:bg-white/10'
                          : 'border-slate-200/70 hover:bg-blue-50/70'
                      }`}
                    >
                      <span>{heartCount}</span>
                      {isImmune && <ShieldCheck className="w-3 h-3 shrink-0" />}
                    </button>
                  </div>

                  {/* Heart Voters Popover */}
                  {isHeartPopoverOpen && (
                    <div
                      data-testid={`image-heart-popover-${im.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute left-0 bottom-full mb-1.5 w-56 bg-white border border-slate-200 rounded-lg shadow-2xl p-2.5 text-left text-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-100">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {t('Lượt thả tim', 'Hearts')}
                        </span>
                        <span
                          className="text-[11px] font-bold tabular-nums"
                          style={{ color: heartHex }}
                        >
                          {heartCount}
                        </span>
                      </div>
                      {isImmune && (
                        <div className="mb-2 px-2 py-1 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[10px] font-medium text-[#1D4ED8] flex items-center gap-1 whitespace-nowrap">
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                          <span>
                            {t('Miễn nhiễm xóa (>=50% phòng)', 'Delete-immune (>=50% room)')}
                          </span>
                        </div>
                      )}
                      {hearts.length === 0 ? (
                        <p className="text-[11px] text-slate-400">
                          {t('Chưa có ai thả tim ảnh này.', 'No hearts yet.')}
                        </p>
                      ) : (
                        <ul className="max-h-32 overflow-y-auto space-y-1">
                          {hearts.map((entry) => (
                            <li
                              key={entry.userId}
                              className="text-[11px] text-slate-700 flex items-center gap-1.5 truncate"
                            >
                              <Heart
                                className="w-2.5 h-2.5 shrink-0"
                                style={{ color: heartHex }}
                                fill={heartHex}
                              />
                              <span className="truncate">{entry.userName}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                {/* Delete Vote Button (visible when inspected/selected or active votes) */}
                {showDeleteVoteBtn && (
                  <button
                    type="button"
                    data-testid={`image-delete-vote-btn-${im.id}`}
                    data-delete-voted={isSelfVotedDelete ? 'true' : 'false'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleImageDeleteVote(im.id);
                    }}
                    aria-label={
                      isSelfVotedDelete
                        ? t(`Rút phiếu xóa ảnh ${im.name || ''}`.trim(), `Withdraw delete vote for ${im.name || ''}`.trim())
                        : t(`Bình chọn xóa ảnh ${im.name || ''}`.trim(), `Vote to delete image ${im.name || ''}`.trim())
                    }
                    aria-pressed={isSelfVotedDelete}
                    title={
                      isImmune
                        ? t('Ảnh đang được miễn nhiễm xóa (>=50% thả tim)', 'Image is delete-immune (>=50% hearts)')
                        : isSelfVotedDelete
                        ? t('Bấm để rút phiếu xóa ảnh', 'Click to withdraw delete vote')
                        : t('Bình chọn xóa ảnh (cần >=3 người, >70% để xóa sau 60s · NOTRI = 2 phiếu)', 'Vote to delete image (>=3 members, >70% deletes after 60s · NOTRI = 2 votes)')
                    }
                    className={`h-7 px-2 rounded-md border shadow-sm flex items-center gap-1 text-[11px] font-semibold transition-colors tabular-nums ${
                      isImmune
                        ? 'bg-slate-100/95 border-slate-200 text-slate-400 hover:bg-slate-100'
                        : isSelfVotedDelete
                        ? 'bg-red-600 border-red-700 text-white hover:bg-red-700'
                        : 'bg-white/95 border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-300 hover:bg-red-50'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    {deleteVoteCount > 0 && <span>{deleteVotePct}%</span>}
                  </button>
                )}
              </div>

              {/* Bottom-Right Control: Abuse Report Warning Triangle (visible on inspect/select) */}
              {showControls && (
                <button
                  type="button"
                  data-image-control="true"
                  data-testid={`image-report-btn-${im.id}`}
                  data-reported={isSelfReported ? 'true' : 'false'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenImageReport(im);
                  }}
                  aria-label={t(`Báo cáo hình ảnh ${im.name || ''}`.trim(), `Report image ${im.name || ''}`.trim())}
                  title={
                    isSelfReported
                      ? t('Bạn đã báo cáo hình ảnh này', 'You already reported this image')
                      : t('Báo cáo hình ảnh vi phạm', 'Report inappropriate image')
                  }
                  className={`pointer-events-auto absolute right-2 bottom-2 h-7 w-7 rounded-md border shadow-sm flex items-center justify-center transition-colors ${
                    isSelfReported
                      ? 'bg-amber-500 border-amber-600 text-white'
                      : 'bg-white/95 border-amber-200 text-amber-600 hover:bg-amber-50 hover:border-amber-400'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Vivid Red Warning Banner when dragging/placing objects into Barrier Zones or Outside 5000x5000 */}
      {restrictedWarning && (
        <div
          role="alert"
          data-testid="restricted-zone-warning"
          className="pointer-events-none fixed top-[116px] left-1/2 -translate-x-1/2 z-50 bg-[#DC2626] text-white border border-red-800 px-4 py-2 shadow-2xl flex items-center gap-2 text-xs font-semibold"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#FEF08A]" />
          <span>{restrictedWarning.message}</span>
        </div>
      )}

      {/* Pixel Eraser Scroll-Wheel Resize Feedback */}
      {eraserWheelBadge !== null && (
        <div
          data-testid="normal-eraser-wheel-badge"
          className="pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-40 bg-[#111827] text-white border border-slate-700 px-3 py-1.5 shadow-lg text-xs font-mono-tech font-bold tabular-nums"
        >
          {t(`Tẩy pixel: ${eraserWheelBadge}px`, `Pixel eraser: ${eraserWheelBadge}px`)}
        </div>
      )}

      {/* Endfield Crimson-Red Spatial Rift Proximity Atmosphere Overlay */}
      {isPublicRoom && riftProximity > 0.04 && (
        <div
          data-testid="rift-proximity-red-overlay"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[21] transition-opacity duration-200"
          style={{ opacity: Math.min(0.95, riftProximity) }}
        >
          {/* Left-weighted Endfield crimson anomaly vignette */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 55% 75% at 0% 50%, rgba(220, 38, 38, 0.34) 0%, rgba(239, 68, 68, 0.14) 38%, rgba(15, 23, 42, 0.06) 72%, transparent 100%)',
            }}
          />
          {/* Perimeter subtle crimson tactical edge glow */}
          <div
            className="absolute inset-0"
            style={{
              boxShadow: 'inset 0 0 90px rgba(220, 38, 38, 0.36)',
            }}
          />
          {/* Crisp Endfield Left-Edge Crimson Anomaly Rail */}
          <div className="absolute inset-y-14 left-0 w-1.5 bg-gradient-to-b from-transparent via-[#DC2626] to-transparent opacity-85" />
          <div className="absolute top-16 left-4 flex items-center gap-2">
            <span className="h-3 w-3 border-t-2 border-l-2 border-[#DC2626]" />
            <span className="h-2 w-2 rotate-45 bg-[#DC2626] animate-pulse" />
          </div>
          <div className="absolute bottom-4 left-4 flex items-center gap-2">
            <span className="h-3 w-3 border-b-2 border-l-2 border-[#DC2626]" />
            <span className="h-1 w-6 bg-[#DC2626]/80" />
          </div>
        </div>
      )}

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

      {/* Drag-and-Drop Image Upload Overlay */}
      {isFileDragOver && (
        <div
          data-testid="board-image-drop-overlay"
          className="pointer-events-none fixed inset-0 z-50 bg-[#2563EB]/10 backdrop-blur-[2px] flex items-center justify-center p-6"
        >
          <div className="bg-white/98 border-2 border-dashed border-[#2563EB] shadow-2xl px-8 py-6 flex flex-col items-center gap-2 text-center">
            <div className="h-12 w-12 bg-blue-50 border border-blue-200 text-[#2563EB] flex items-center justify-center">
              <ImagePlus className="h-6 w-6" />
            </div>
            <p className="font-display text-sm font-bold text-[#111827]">
              {t('Thả ảnh vào đây để dán lên bảng', 'Drop image here to place on board')}
            </p>
            <p className="text-xs text-slate-500">
              {t(
                'Hỗ trợ PNG, JPG, WEBP, GIF — ảnh được mã hóa tự động khi tải lên',
                'Supports PNG, JPG, WEBP, GIF — encrypted automatically on upload'
              )}
            </p>
          </div>
        </div>
      )}

      {/* Outer Board Spatial Controls Hint with Right-Click Mouse Icon (auto-fades after 8s) */}
      <div
        data-testid="spatial-controls-hint"
        aria-hidden={hintsFaded}
        className={`pointer-events-none fixed right-3 top-16 z-25 items-center gap-2.5 bg-white/95 border border-slate-200 px-3 py-1.5 text-[11px] text-slate-700 font-mono-tech shadow-xs transition-opacity duration-700 ${
          hintsFaded ? 'opacity-0' : 'opacity-100'
        } ${selectedObjectRef || isTopBarVisible ? 'hidden 2xl:flex' : 'hidden md:flex'}`}
      >
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <RightClickMouseIcon className="h-4 w-3.5 text-[#111827] shrink-0" />
          <span className="font-semibold text-[#111827]">
            {t('Giữ chuột phải kéo:', 'Right-drag:')}
          </span>
          <span className="text-slate-600">{t('Kéo màn hình', 'Pan')}</span>
        </span>
        <span aria-hidden="true" className="text-slate-300">|</span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <ScrollMouseIcon className="h-4 w-3.5 text-[#111827] shrink-0" />
          <span className="text-slate-600">{t('Thu phóng', 'Zoom')}</span>
        </span>
        <span aria-hidden="true" className="text-slate-300">|</span>
        <span className="whitespace-nowrap text-slate-600">
          {t('WASD / Click đất 3×: Đi bộ', 'WASD / 3× ground click: Walk')}
        </span>
      </div>

      {/* Compact Right-Click Mouse Shortcut Chip when Top Bar is active on smaller desktop screens (auto-fades) */}
      {(selectedObjectRef || isTopBarVisible) && (
        <div
          data-testid="spatial-right-click-chip"
          aria-hidden={hintsFaded}
          className={`pointer-events-none fixed right-3 top-16 z-25 hidden lg:flex 2xl:hidden items-center gap-1.5 bg-white/95 border border-slate-200 px-2.5 py-1 text-[10.5px] text-slate-700 font-mono-tech shadow-xs transition-opacity duration-700 ${
            hintsFaded ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <RightClickMouseIcon className="h-3.5 w-3 text-[#111827] shrink-0" />
          <span className="whitespace-nowrap">{t('Chuột phải: Kéo bảng', 'Right-drag: Pan')}</span>
        </div>
      )}

      {/* Compact Mobile Touch Hint (auto-fades after 8s) */}
      <div
        data-testid="spatial-mobile-hint"
        aria-hidden={hintsFaded}
        className={`pointer-events-none fixed left-1/2 -translate-x-1/2 top-15 z-25 md:hidden flex items-center gap-1.5 rounded-full bg-white/92 border border-slate-200 px-3 py-1 text-[10.5px] text-slate-700 font-mono-tech shadow-xs whitespace-nowrap transition-opacity duration-700 ${
          hintsFaded ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span>{t('Chạm đất: Đi bộ · 2 ngón: Thu phóng', 'Tap ground: Walk · Pinch: Zoom')}</span>
      </div>
    </div>
  );
});

WhiteboardStage.displayName = 'WhiteboardStage';
